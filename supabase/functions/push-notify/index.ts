import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const WEBHOOK_SECRET = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:rakso8080@gmail.com';
const APP_ORIGIN = (Deno.env.get('APP_ORIGIN') ?? 'https://rakso8080.github.io/cornerwork').replace(/\/+$/, '');

type NotificationRecord = {
  id?: string;
  user_id?: string;
  actor_id?: string | null;
  type?: string;
  conversation_id?: string | null;
  event_id?: string | null;
};

type PushRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function rest<T>(path: string): Promise<T[]> {
  if (!SUPABASE_URL || !SERVICE_KEY) return [];
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
  });
  if (!response.ok) {
    console.error('SUPABASE_REST_ERROR', response.status, path);
    return [];
  }
  return (await response.json()) as T[];
}

async function profileName(userId?: string | null) {
  if (!userId) return 'Someone';
  const rows = await rest<{ display_name?: string }>(
    `cw_profiles?id=eq.${encodeURIComponent(userId)}&select=display_name`,
  );
  return rows[0]?.display_name?.trim() || 'Someone';
}

async function crewName(conversationId?: string | null) {
  if (!conversationId) return 'a crew';
  const rows = await rest<{ name?: string }>(
    `cw_crews?conversation_id=eq.${encodeURIComponent(conversationId)}&select=name`,
  );
  return rows[0]?.name?.trim() || 'a crew';
}

async function buildPayload(record: NotificationRecord) {
  const type = record.type ?? '';
  const actorName = await profileName(record.actor_id);

  if (type === 'message' && record.conversation_id) {
    const [conversation, lastMessage] = await Promise.all([
      rest<{ kind?: string }>(
        `cw_conversations?id=eq.${encodeURIComponent(record.conversation_id)}&select=kind`,
      ),
      rest<{ body?: string }>(
        `cw_messages?conversation_id=eq.${encodeURIComponent(record.conversation_id)}&deleted_at=is.null&select=body&order=created_at.desc&limit=1`,
      ),
    ]);
    const isCrew = conversation[0]?.kind === 'crew';
    const title = isCrew ? await crewName(record.conversation_id) : `New message from ${actorName}`;
    return {
      title,
      body: (lastMessage[0]?.body?.trim() || 'Sent you a message.').slice(0, 140),
      url: `${APP_ORIGIN}/#/chat/${record.conversation_id}`,
      tag: `cw-message-${record.conversation_id}`,
    };
  }

  if (type === 'test') {
    return {
      title: 'CORNERWORK test notification',
      body: 'If you can see this with the app closed, phone alerts are working.',
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-test-${record.id ?? Date.now()}`,
    };
  }

  if (type === 'nudge') {
    return {
      title: `${actorName} sent a nudge`,
      body: 'Time to get a session in this week.',
      url: `${APP_ORIGIN}/#/chat/${record.conversation_id ?? ''}`,
      tag: `cw-nudge-${record.conversation_id ?? record.id ?? Date.now()}`,
    };
  }

  if (type === 'pact' && record.conversation_id) {
    return {
      title: 'Weekly pact',
      body: 'The pact week closed. Open Circle to see how the crew did.',
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-pact-${record.conversation_id}`,
    };
  }

  if (type === 'digest') {
    return {
      title: 'Your morning Circle summary',
      body: 'Alerts were held during quiet hours. Open Circle to catch up.',
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-digest-${record.id ?? Date.now()}`,
    };
  }

  if (type === 'crew_reminder' && record.event_id) {
    const events = await rest<{ title?: string; starts_at?: string }>(
      `cw_crew_events?id=eq.${encodeURIComponent(record.event_id)}&select=title,starts_at`,
    );
    const event = events[0];
    const starts = event?.starts_at ? new Date(event.starts_at) : null;
    const hours = starts ? (starts.getTime() - Date.now()) / 3600000 : 24;
    return {
      title: hours <= 1.5 ? 'Crew session in about an hour' : 'Crew session tomorrow',
      body: event?.title
        ? `${event.title}${starts ? ` · ${starts.toLocaleString([], { hour: 'numeric', minute: '2-digit' })}` : ''}`
        : 'Your crew has a session coming up.',
      url: `${APP_ORIGIN}/#/crew/${record.conversation_id ?? ''}`,
      tag: `cw-crew-reminder-${record.event_id}`,
    };
  }

  if (type === 'friend_request') {
    return {
      title: 'New friend request',
      body: `${actorName} wants to join your Circle.`,
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-friend-request-${record.id ?? Date.now()}`,
    };
  }

  if (type === 'friend_accepted') {
    return {
      title: 'Friend added',
      body: `${actorName} accepted your Circle request.`,
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-friend-accepted-${record.id ?? Date.now()}`,
    };
  }

  if (type === 'crew_invite' || type === 'coach_invite') {
    const name = await crewName(record.conversation_id);
    return {
      title: type === 'coach_invite' ? 'Coach invite' : 'Crew invite',
      body: `${actorName} invited you to ${name}.`,
      url: `${APP_ORIGIN}/#/circle`,
      tag: `cw-crew-invite-${record.id ?? Date.now()}`,
    };
  }

  return null;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization') ?? '';
  const authorized =
    authorization === `Bearer ${SERVICE_KEY}` ||
    (Boolean(WEBHOOK_SECRET) && authorization === `Bearer ${WEBHOOK_SECRET}`);
  if (!SERVICE_KEY || !authorized) {
    return json({ error: 'Unauthorized' }, 401);
  }
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return json({ error: 'Push keys are not configured' }, 500);
  }

  let body: { type?: string; table?: string; record?: NotificationRecord };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  if (body.type !== 'INSERT' || body.table !== 'cw_notifications' || !body.record?.user_id) {
    return json({ skipped: true });
  }

  const payload = await buildPayload(body.record);
  if (!payload) return json({ skipped: true });

  const subscriptions = await rest<PushRow>(
    `cw_push_subscriptions?user_id=eq.${encodeURIComponent(body.record.user_id)}&select=endpoint,p256dh,auth`,
  );
  if (!subscriptions.length) return json({ sent: 0, reason: 'no-subscriptions' });

  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  let sent = 0;
  const stale: string[] = [];
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload),
          { TTL: 3600, urgency: 'high' },
        );
        sent += 1;
      } catch (error) {
        const status =
          typeof error === 'object' && error && 'statusCode' in error
            ? Number((error as { statusCode?: number }).statusCode)
            : 0;
        console.error('PUSH_SEND_ERROR', status || 'unknown');
        if (status === 404 || status === 410) stale.push(subscription.endpoint);
      }
    }),
  );

  if (stale.length) {
    await Promise.all(
      stale.map((endpoint) =>
        fetch(
          `${SUPABASE_URL}/rest/v1/cw_push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
          {
            method: 'DELETE',
            headers: {
              apikey: SERVICE_KEY,
              Authorization: `Bearer ${SERVICE_KEY}`,
            },
          },
        ).catch(() => undefined),
      ),
    );
  }

  return json({ sent, removed: stale.length });
});
