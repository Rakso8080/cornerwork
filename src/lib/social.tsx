import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { type RealtimeChannel, type Session } from '@supabase/supabase-js';
import { socialClient as client, socialConfigured } from './supabaseClient.ts';
import { circleInviteLink, extractFriendCode } from './socialLinks.ts';
import {
  friendlyError,
  mapCircle,
  mapConversation,
  mapConversationData,
  mapFriendClassPlan,
  mapInvite,
  mapMessage,
  mapNotification,
  mapPresence,
  mapProfile,
  mapRequest,
  profilePayload,
  safeNumber,
  safeString,
} from './socialMaps.ts';
import type { AlertResult, SocialValue } from './socialTypes.ts';
import { presenceSyncAction, publishPresenceStatus, type PresenceShare } from './presenceSync.ts';

export { circleInviteLink, extractFriendCode, socialConfigured };
export type { AlertResult };

import type {
  AppState,
  ChatMessage,
  CircleData,
  ClassKind,
  ClassRsvp,
  CircleNotification,
  CircleProfile,
  CircleRequest,
  ConversationData,
  ConversationMember,
  ConversationRole,
  ConversationStatus,
  ConversationSummary,
  CrewEvent,
  CrewInvite,
  CrewPlan,
  CrewPoll,
  CrewRecap,
  FriendClassPlan,
  GymPresence,
  MessageSearchHit,
  NotificationPrefs,
  OwnerInbox,
  PendingMessage,
  PlanTally,
  WeeklyPact,
} from '../types.ts';
import { putVoice, takeVoice } from './voiceOutbox.ts';
import { readChat, saveChat } from './chatCache.ts';
import { useStore } from './store.tsx';
import { snapshotForState } from './share.ts';
import { getOrCreatePushSubscription } from './push.ts';
import { enqueueClassPlan, readClassOutbox, removeClassPlan } from './classOutbox.ts';
import { clearMuteSnooze, expiredMuteSnoozed } from './muteSnooze.ts';
import { t } from './i18n.ts';

const VOICE_BUCKET = 'cw-voice';
const VOICE_MAX_BYTES = 8 * 1024 * 1024;
const VOICE_MAX_SECONDS = 120;
const DEFAULT_PREFS: NotificationPrefs = {
  messages: true,
  nudges: true,
  reminders: true,
  quietFrom: null,
  quietTo: null,
};
const OUTBOX_KEY = 'cornerwork-outbox-v1';
const TYPING_WINDOW = 5000;
const NETWORK_ERROR = /fetch|network|load failed|timeout|offline/i;

function readOutbox(): PendingMessage[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PendingMessage =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as PendingMessage).id === 'string' &&
              typeof (item as PendingMessage).conversationId === 'string' &&
              typeof (item as PendingMessage).body === 'string',
          ),
      )
      .slice(-20);
  } catch {
    return [];
  }
}

function writeOutbox(items: PendingMessage[]) {
  try {
    if (!items.length) localStorage.removeItem(OUTBOX_KEY);
    else localStorage.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-20)));
  } catch {
    /* a full or blocked storage must not break sending */
  }
}

let sessionPromise: Promise<Session | null> | null = null;

const SocialContext = createContext<SocialValue | null>(null);

export function SocialProvider({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<CircleData | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [crewInvites, setCrewInvites] = useState<CrewInvite[]>([]);
  const [online, setOnline] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<PendingMessage[]>(readOutbox);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [gymPresence, setGymPresence] = useState<GymPresence[]>([]);
  const gymPresenceRef = useRef<GymPresence[]>([]);
  const [presenceShare, setPresenceShare] = useState<PresenceShare>({ state: 'idle' });
  const [presenceRetry, setPresenceRetry] = useState(0);
  // Survives the effect restarting (a calendar edit, a retry), so the same
  // class is not republished on every keystroke in the calendar.
  const publishedPresenceRef = useRef<string | null>(null);
  const [typingEntries, setTypingEntries] = useState<
    Record<string, { conversationId: string; name: string; at: number }>
  >({});
  const pendingRef = useRef(pending);
  const flushing = useRef(false);
  const lastTypingSent = useRef<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(socialConfigured);
  const [conversationsLoading, setConversationsLoading] = useState(socialConfigured);
  const [chatError, setChatError] = useState('');
  const [classPlanIssue, setClassPlanIssue] = useState('');
  const [error, setError] = useState('');
  const loadedOnce = useRef(false);
  const lastUnread = useRef(0);
  const pushReady = useRef(false);

  useEffect(() => {
    if (!client) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    if (!sessionPromise) {
      sessionPromise = (async () => {
        const { data: current } = await client.auth.getSession();
        if (current.session) return current.session;
        const { data: anonymous, error: authError } = await client.auth.signInAnonymously();
        if (authError) throw authError;
        return anonymous.session;
      })();
    }
    sessionPromise
      .then((next) => {
        if (!cancelled) {
          setSession(next);
          setLoading(false);
        }
      })
      .catch((authError) => {
        sessionPromise = null;
        if (!cancelled) {
          setError(friendlyError(authError));
          setLoading(false);
        }
      });

    const { data: subscription } = client.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (!cancelled) setSession(next);
    });
    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const refreshConversations = useCallback(async () => {
    if (!client || !session) return;
    const { data: result, error: rpcError } = await client.rpc('cw_get_conversations');
    if (rpcError) {
      setChatError(friendlyError(rpcError));
      setConversations([]);
      setCrewInvites([]);
      setConversationsLoading(false);
      return;
    }
    const value = (result ?? {}) as Record<string, unknown>;
    setConversations(
      Array.isArray(value.conversations)
        ? value.conversations
            .map((row) => mapConversation(row as Record<string, unknown>))
            .filter((row): row is ConversationSummary => Boolean(row))
        : [],
    );
    setCrewInvites(
      Array.isArray(value.invites)
        ? value.invites.map((row) => mapInvite(row as Record<string, unknown>)).filter((row): row is CrewInvite => Boolean(row))
        : [],
    );
    setChatError('');
    setConversationsLoading(false);
  }, [session]);

  const refresh = useCallback(async () => {
    if (!client || !session) return;
    const [circleResult, conversationResult] = await Promise.all([
      client.rpc('cw_get_circle'),
      client.rpc('cw_get_conversations'),
    ]);
    if (circleResult.error) throw new Error(friendlyError(circleResult.error));
    const result = circleResult.data;
    const next = mapCircle(result);
    setData(next);
    setError('');

    if (conversationResult.error) {
      setChatError(friendlyError(conversationResult.error));
      setConversations([]);
      setCrewInvites([]);
    } else {
      const conversationValue = (conversationResult.data ?? {}) as Record<string, unknown>;
      setConversations(
        Array.isArray(conversationValue.conversations)
          ? conversationValue.conversations
              .map((row) => mapConversation(row as Record<string, unknown>))
              .filter((row): row is ConversationSummary => Boolean(row))
          : [],
      );
      setCrewInvites(
        Array.isArray(conversationValue.invites)
          ? conversationValue.invites
              .map((row) => mapInvite(row as Record<string, unknown>))
              .filter((row): row is CrewInvite => Boolean(row))
          : [],
      );
      setChatError('');
    }
    setConversationsLoading(false);

    if (
      loadedOnce.current &&
      next.unread > lastUnread.current &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.visibilityState !== 'visible' &&
      !pushReady.current
    ) {
      const latest = next.notifications.find((n) => !n.read);
      if (latest) {
        try {
          new Notification('CORNERWORK Circle', {
            body:
              latest.type === 'friend_accepted'
                ? `${latest.actorName} accepted your friend request.`
                : `${latest.actorName || 'Someone'} wants to join your Circle.`,
            icon: new URL('icons/icon-192.png', window.location.href).href,
            tag: latest.id,
          });
        } catch {
          /* some browsers expose Notification but refuse constructing one */
        }
      }
    }
    lastUnread.current = next.unread;
    loadedOnce.current = true;
  }, [session]);

  const sync = useCallback(async () => {
    if (!client || !session) return;
    const { error: rpcError } = await client.rpc('cw_sync_profile', { p_profile: profilePayload(state) });
    if (rpcError) throw new Error(friendlyError(rpcError));
    await refresh();
  }, [session, state, refresh]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      void sync().catch((syncError) => setError(friendlyError(syncError)));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [session, sync]);

  useEffect(() => {
    if (!session) return;
    void refresh().catch((fetchError) => setError(friendlyError(fetchError)));
    const timer = window.setInterval(() => {
      void refresh().catch(() => {
        /* a failed poll is not worth interrupting the app */
      });
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh().catch(() => {
          /* ignore a background refresh failure */
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [session, refresh]);

  useEffect(() => {
    if (!client || !session) return;
    const channel = client
      .channel(`cw-notifications-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'cw_notifications',
          filter: `user_id=eq.${session.user.id}`,
        },
        () => {
          void refresh().catch(() => {
            /* polling is the fallback */
          });
        },
      )
      .subscribe();
    return () => {
      if (client) void client.removeChannel(channel);
    };
  }, [session, refresh]);

  useEffect(() => {
    if (!client || !session) return;
    const channel = client
      .channel(`cw-messages-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'cw_messages',
        },
        () => {
          void refreshConversations().catch(() => {
            /* polling is the fallback */
          });
        },
      )
      .subscribe();
    return () => {
      if (client) void client.removeChannel(channel);
    };
  }, [session, refreshConversations]);

  // Online status rides on the private conversation channel: only people in the
  // chat can see who is connected, and closing the app clears it immediately.
  const myId = session?.user.id;
  const presenceIds = useMemo(
    () =>
      conversations
        .filter((conversation) =>
          conversation.members.some((member) => member.id === myId && member.status === 'active'),
        )
        .map((conversation) => conversation.id)
        .sort()
        .join(','),
    [conversations, myId],
  );
  const presenceChannels = useRef<Map<string, RealtimeChannel>>(new Map());

  useEffect(() => {
    if (!client || !session) return;
    const me = session.user.id;
    const wanted = presenceIds ? presenceIds.split(',') : [];
    const wantedSet = new Set(wanted);

    const publish = () => {
      const next: Record<string, boolean> = {};
      for (const channel of presenceChannels.current.values()) {
        for (const key of Object.keys(channel.presenceState())) {
          if (key !== me) next[key] = true;
        }
      }
      setOnline(next);
    };

    for (const [id, channel] of [...presenceChannels.current]) {
      if (wantedSet.has(id)) continue;
      presenceChannels.current.delete(id);
      void client.removeChannel(channel);
    }

    for (const id of wanted) {
      if (presenceChannels.current.has(id)) continue;
      const channel = client.channel(`cw-online-${id}`, {
        config: { presence: { key: me }, broadcast: { self: false } },
      });
      channel.on('presence', { event: 'sync' }, publish);
      channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
        const value = payload as { userId?: string; name?: string } | null;
        if (!value?.userId || value.userId === me) return;
        setTypingEntries((current) => ({
          ...current,
          [`${id}:${value.userId}`]: {
            conversationId: id,
            name: String(value.name ?? 'Someone').slice(0, 40),
            at: Date.now(),
          },
        }));
      });
      channel.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        void channel.track({ at: new Date().toISOString() });
        publish();
      });
      presenceChannels.current.set(id, channel);
    }
    publish();
  }, [presenceIds, session]);

  useEffect(() => {
    const channels = presenceChannels.current;
    return () => {
      presenceChannels.current = new Map();
      setOnline({});
      if (!client) return;
      for (const channel of channels.values()) void client.removeChannel(channel);
    };
  }, [myId]);

  const isOnline = useCallback(
    (userId?: string | null) => Boolean(userId && online[userId]),
    [online],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTypingEntries((current) => {
        const now = Date.now();
        const next: typeof current = {};
        let changed = false;
        for (const [key, entry] of Object.entries(current)) {
          if (now - entry.at < TYPING_WINDOW) next[key] = entry;
          else changed = true;
        }
        return changed ? next : current;
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  const notifyTyping = useCallback(
    (conversationId: string) => {
      const channel = presenceChannels.current.get(conversationId);
      if (!channel || !session) return;
      const last = lastTypingSent.current.get(conversationId) ?? 0;
      if (Date.now() - last < 2500) return;
      lastTypingSent.current.set(conversationId, Date.now());
      void channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: session.user.id, name: data?.me?.name ?? 'Someone' },
      });
    },
    [data?.me?.name, session],
  );

  const typingIn = useCallback(
    (conversationId: string) => {
      const now = Date.now();
      return Object.values(typingEntries)
        .filter((entry) => entry.conversationId === conversationId && now - entry.at < TYPING_WINDOW)
        .map((entry) => entry.name);
    },
    [typingEntries],
  );

  useEffect(() => {
    pendingRef.current = pending;
    writeOutbox(pending);
  }, [pending]);

  const addFriend = useCallback(
    async (input: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const code = extractFriendCode(input);
      if (!code) return { ok: false, message: t('Enter the six-character friend code, or paste their invite link.') };
      const { data: result, error: rpcError } = await client.rpc('cw_send_friend_request', { p_code: code });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; name?: string };
      await refresh().catch(() => undefined);
      switch (value.status) {
        case 'sent':
          return { ok: true, message: `Request sent to ${value.name || 'your friend'}.` };
        case 'already_friends':
          return { ok: true, message: `${value.name || 'They'} is already in your Circle.` };
        case 'already_sent':
          return { ok: true, message: `You already sent ${value.name || 'them'} a request.` };
        case 'incoming':
          return { ok: true, message: `${value.name || 'They'} already asked you — accept the request below.` };
        case 'self':
          return { ok: false, message: t('That is your own code.') };
        case 'not_found':
          return { ok: false, message: t('No one has that code. Check the six characters and try again.') };
        default:
          return { ok: false, message: t('That request could not be sent.') };
      }
    },
    [refresh, session],
  );

  const respond = useCallback(
    async (friendshipId: string, accept: boolean) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_respond_friend_request', {
        p_friendship: friendshipId,
        p_accept: accept,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      await refresh().catch(() => undefined);
      if (value.status === 'accepted') return { ok: true, message: t('Friend added. Your cards are connected.') };
      if (value.status === 'declined') return { ok: true, message: t('Request declined.') };
      return { ok: false, message: t('That request is no longer waiting.') };
    },
    [refresh, session],
  );

  const removeFriend = useCallback(
    async (friendshipId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_remove_friend', {
        p_friendship: friendshipId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      await refresh().catch(() => undefined);
      return value.status === 'removed'
        ? { ok: true, message: t('Removed from your Circle.') }
        : { ok: false, message: t('That friend could not be removed.') };
    },
    [refresh, session],
  );

  const openDirect = useCallback(
    async (peerId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_open_direct', { p_peer: peerId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; conversationId?: string };
      if (value.status === 'ok' && value.conversationId) {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: '', conversationId: value.conversationId };
      }
      if (value.status === 'blocked') return { ok: false, message: t('This chat is blocked.') };
      if (value.status === 'not_friends') return { ok: false, message: t('You can only chat with accepted friends.') };
      return { ok: false, message: t('That chat could not be opened.') };
    },
    [refreshConversations, session],
  );

  const loadConversation = useCallback(
    async (id: string, before: string | null = null) => {
      if (!client || !session) return null;
      try {
        const [{ data: result, error: rpcError }, { data: readRows }] = await Promise.all([
          client.rpc('cw_get_conversation', { p_conversation: id, p_before: before }),
          client
            .from('cw_conversation_members')
            .select('user_id,last_read_at')
            .eq('conversation_id', id),
        ]);
        if (rpcError) throw new Error(friendlyError(rpcError));
        const mapped = mapConversationData(result);
        if (!mapped) return null;
        const reads = new Map<string, string>();
        for (const row of (readRows ?? []) as Record<string, unknown>[]) {
          const userId = String(row.user_id ?? '');
          const readAt = row.last_read_at;
          if (userId && typeof readAt === 'string') reads.set(userId, readAt);
        }
        const next: ConversationData = {
          ...mapped,
          members: mapped.members.map((member) =>
            reads.has(member.id) ? { ...member, lastReadAt: reads.get(member.id) } : member,
          ),
        };
        if (!before) void saveChat(id, next);
        return next;
      } catch (loadError) {
        if (before) throw loadError;
        const cached = await readChat(id);
        if (!cached) throw loadError;
        return { ...cached.data, cachedAt: cached.savedAt };
      }
    },
    [session],
  );

  const enqueueMessage = useCallback(
    (
      conversationId: string,
      body: string,
      kind: PendingMessage['kind'],
      payload: Record<string, unknown>,
    ) => {
      setPending((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          conversationId,
          body,
          kind,
          payload,
          createdAt: new Date().toISOString(),
        },
      ]);
    },
    [],
  );

  const flushOutbox = useCallback(async () => {
    if (!client || !session || flushing.current) return;
    if (!pendingRef.current.length || !navigator.onLine) return;
    flushing.current = true;
    try {
      for (const item of [...pendingRef.current]) {
        if (item.kind === 'voice') {
          const blob = await takeVoice(item.id).catch(() => null);
          if (!blob) {
            setPending((current) => current.filter((entry) => entry.id !== item.id));
            continue;
          }
          const mime = blob.type || 'audio/webm';
          const extension = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
          const path = `${item.conversationId}/${session.user.id}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await client.storage.from(VOICE_BUCKET).upload(path, blob, {
            contentType: mime,
            upsert: false,
          });
          if (uploadError) {
            if (NETWORK_ERROR.test(uploadError.message)) {
              await putVoice(item.id, blob).catch(() => undefined);
              return;
            }
            setPending((current) => current.filter((entry) => entry.id !== item.id));
            continue;
          }
          const duration = typeof item.payload.duration === 'number' ? item.payload.duration : 1;
          const { error: voiceError } = await client.rpc('cw_send_message', {
            p_conversation: item.conversationId,
            p_body: t('Voice note'),
            p_kind: 'voice',
            p_payload: {
              voice: {
                path,
                duration,
                mime,
                size: blob.size,
                expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              },
            },
          });
          if (voiceError && NETWORK_ERROR.test(voiceError.message)) {
            await putVoice(item.id, blob).catch(() => undefined);
            return;
          }
          setPending((current) => current.filter((entry) => entry.id !== item.id));
          continue;
        }

        const { error: rpcError } = await client.rpc('cw_send_message', {
          p_conversation: item.conversationId,
          p_body: item.body,
          p_kind: item.kind,
          p_payload: item.payload,
        });
        if (rpcError && NETWORK_ERROR.test(rpcError.message)) return;
        setPending((current) => current.filter((entry) => entry.id !== item.id));
      }
      await refreshConversations().catch(() => undefined);
    } finally {
      flushing.current = false;
    }
  }, [refreshConversations, session]);

  useEffect(() => {
    if (!pending.length) return;
    void flushOutbox();
    const timer = window.setInterval(() => void flushOutbox(), 15000);
    const retry = () => void flushOutbox();
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [flushOutbox, pending.length]);

  const sendMessage = useCallback(
    async (
      conversationId: string,
      body: string,
      kind: 'text' | 'workout' | 'plan' | 'voice' = 'text',
      payload: Record<string, unknown> = {},
    ) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      if (!navigator.onLine) {
        if (kind === 'voice') return { ok: false, message: t('You are offline. Voice notes need a connection.') };
        enqueueMessage(conversationId, body, kind, payload);
        return { ok: true, message: t('Saved. It sends when you are back online.'), queued: true };
      }
      const { data: result, error: rpcError } = await client.rpc('cw_send_message', {
        p_conversation: conversationId,
        p_body: body,
        p_kind: kind,
        p_payload: payload,
      });
      if (rpcError) {
        if (NETWORK_ERROR.test(rpcError.message)) {
          if (kind === 'voice') return { ok: false, message: t('The voice note could not be sent. Try again.') };
          enqueueMessage(conversationId, body, kind, payload);
          return { ok: true, message: t('Saved. It sends when you are back online.'), queued: true };
        }
        return { ok: false, message: friendlyError(rpcError) };
      }
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'sent') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: '' };
      }
      if (value.status === 'empty') return { ok: false, message: t('Write a message first.') };
      if (value.status === 'blocked') return { ok: false, message: t('This chat is blocked.') };
      if (value.status === 'not_found') return { ok: false, message: t('You are not in this conversation.') };
      return { ok: false, message: t('That message could not be sent.') };
    },
    [enqueueMessage, refreshConversations, session],
  );

  const loadPact = useCallback(
    async (conversationId: string): Promise<WeeklyPact | null> => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_pact', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      return {
        weekStart: String(value.weekStart ?? ''),
        targetDays: safeNumber(value.targetDays, 3, 7),
        note: safeString(value.note, 80),
        createdByName: String(value.createdByName ?? 'Athlete').slice(0, 40),
        members: safeNumber(value.members, 0, 100),
        onTrack: safeNumber(value.onTrack, 0, 100),
      };
    },
    [session],
  );

  const setPact = useCallback(
    async (conversationId: string, targetDays: number, note = '') => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_pact', {
        p_conversation: conversationId,
        p_target_days: Math.max(1, Math.min(7, Math.round(targetDays))),
        p_note: note.trim() || null,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      return value.status === 'saved'
        ? { ok: true, message: t('Weekly pact saved.') }
        : { ok: false, message: t('That pact could not be saved.') };
    },
    [session],
  );

  const clearPact = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { error: rpcError } = await client.rpc('cw_clear_pact', { p_conversation: conversationId });
      return rpcError
        ? { ok: false, message: friendlyError(rpcError) }
        : { ok: true, message: t('Pact cleared.') };
    },
    [session],
  );

  const sendNudge = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_send_nudge', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'sent') return { ok: true, message: t('Nudge sent. One per half hour, so it stays friendly.') };
      if (value.status === 'throttled') {
        return { ok: false, message: t('You already nudged this chat in the last half hour.') };
      }
      if (value.status === 'nobody') return { ok: false, message: t('No one else to nudge right now.') };
      return { ok: false, message: t('That nudge could not be sent.') };
    },
    [session],
  );

  const loadPlanTally = useCallback(
    async (conversationId: string): Promise<PlanTally | null> => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_plan_tally', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      return {
        weekStart: String(value.weekStart ?? ''),
        done: safeNumber(value.done, 0, 100),
        members: safeNumber(value.members, 0, 100),
        mine: Boolean(value.mine),
        hasPlan: Boolean(value.hasPlan),
      };
    },
    [session],
  );

  const setPlanDone = useCallback(
    async (conversationId: string, done: boolean) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { error: rpcError } = await client.rpc('cw_set_plan_done', {
        p_conversation: conversationId,
        p_done: done,
      });
      return rpcError
        ? { ok: false, message: friendlyError(rpcError) }
        : { ok: true, message: done ? t('Marked as done this week.') : t('Marked as not done.') };
    },
    [session],
  );

  const searchMessages = useCallback(
    async (query: string): Promise<MessageSearchHit[]> => {
      if (!client || !session) return [];
      const trimmed = query.trim();
      if (trimmed.length < 2) return [];
      const { data: result, error: rpcError } = await client.rpc('cw_search_messages', {
        p_query: trimmed,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      return Array.isArray(value.messages)
        ? (value.messages as Record<string, unknown>[])
            .map((row) => ({
              id: String(row.id ?? ''),
              conversationId: String(row.conversationId ?? ''),
              senderName: String(row.senderName ?? 'Athlete').slice(0, 40),
              body: String(row.body ?? '').slice(0, 300),
              createdAt: String(row.createdAt ?? new Date().toISOString()),
            }))
            .filter((row) => row.id && row.conversationId)
        : [];
    },
    [session],
  );

  const loadOwnerReports = useCallback(async (): Promise<OwnerInbox> => {
    if (!client || !session) return { status: 'unclaimed', reports: [] };
    const { data: result, error: rpcError } = await client.rpc('cw_get_reports');
    if (rpcError) return { status: 'error', reports: [] };
    const value = (result ?? {}) as Record<string, unknown>;
    const status = ['ok', 'unclaimed', 'not_owner'].includes(String(value.status))
      ? (String(value.status) as OwnerInbox['status'])
      : 'error';
    return {
      status,
      reports: Array.isArray(value.reports)
        ? (value.reports as Record<string, unknown>[])
            .map((row) => ({
              id: String(row.id ?? ''),
              reporterName: String(row.reporterName ?? 'Athlete').slice(0, 40),
              targetName: String(row.targetName ?? 'Athlete').slice(0, 40),
              reason: String(row.reason ?? 'other').slice(0, 30),
              details: safeString(row.details, 300),
              status: String(row.status ?? 'open').slice(0, 20),
              createdAt: String(row.createdAt ?? new Date().toISOString()),
            }))
            .filter((row) => row.id)
        : [],
    };
  }, [session]);

  const claimOwner = useCallback(async () => {
    if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
    const { data: result, error: rpcError } = await client.rpc('cw_claim_owner');
    if (rpcError) return { ok: false, message: friendlyError(rpcError) };
    const value = (result ?? {}) as { status?: string };
    if (value.status === 'claimed' || value.status === 'already') {
      return { ok: true, message: t('This device can review reports.') };
    }
    return { ok: false, message: t('Another device already reviews reports.') };
  }, [session]);

  const deleteCircleData = useCallback(async () => {
    if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
    for (const conversation of conversations) {
      try {
        const { data: files } = await client.storage
          .from(VOICE_BUCKET)
          .list(`${conversation.id}/${session.user.id}`, { limit: 100 });
        const paths = (files ?? [])
          .map((file) => `${conversation.id}/${session.user.id}/${file.name}`)
          .filter(Boolean);
        if (paths.length) await client.storage.from(VOICE_BUCKET).remove(paths);
      } catch {
        /* audio cleanup is best effort; the messages go with the profile */
      }
    }
    const { error: rpcError } = await client.rpc('cw_delete_my_data');
    if (rpcError) return { ok: false, message: friendlyError(rpcError) };
    setPending([]);
    writeOutbox([]);
    setOnline({});
    await client.auth.signOut();
    await client.auth.signInAnonymously();
    return {
      ok: true,
      message: t('Your Circle data is deleted. This device now has a fresh, empty Circle identity.'),
    };
  }, [conversations, session]);

  const queueVoiceNote = useCallback(
    async (conversationId: string, blob: Blob, durationSeconds: number) => {
      const id = crypto.randomUUID();
      try {
        await putVoice(id, blob);
      } catch {
        return false;
      }
      setPending((current) => [
        ...current,
        {
          id,
          conversationId,
          body: t('Voice note'),
          kind: 'voice',
          payload: {
            duration: Math.max(1, Math.min(VOICE_MAX_SECONDS, Math.round(durationSeconds))),
            mime: blob.type || 'audio/webm',
            size: blob.size,
          },
          createdAt: new Date().toISOString(),
        },
      ]);
      return true;
    },
    [],
  );

  const sendVoiceNote = useCallback(
    async (conversationId: string, blob: Blob, durationSeconds: number) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      if (blob.size === 0) return { ok: false, message: t('The recording was empty. Try again.') };
      if (blob.size > VOICE_MAX_BYTES) return { ok: false, message: t('That voice note is too large. Keep it under 8 MB.') };
      if (!navigator.onLine) {
        const queued = await queueVoiceNote(conversationId, blob, durationSeconds);
        return queued
          ? { ok: true, queued: true, message: t('Saved. The voice note sends when you are back online.') }
          : { ok: false, message: t('You are offline and the recording could not be stored.') };
      }
      const duration = Math.max(1, Math.min(VOICE_MAX_SECONDS, Math.round(durationSeconds)));
      const mime = blob.type || 'audio/webm';
      const extension = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const path = `${conversationId}/${session.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await client.storage.from(VOICE_BUCKET).upload(path, blob, {
        contentType: mime,
        upsert: false,
      });
      if (uploadError) {
        if (NETWORK_ERROR.test(uploadError.message)) {
          const queued = await queueVoiceNote(conversationId, blob, durationSeconds);
          if (queued) {
            return { ok: true, queued: true, message: t('Saved. The voice note sends when you are back online.') };
          }
        }
        return { ok: false, message: friendlyError(uploadError) };
      }

      const result = await sendMessage(conversationId, t('Voice note'), 'voice', {
        voice: {
          path,
          duration,
          mime,
          size: blob.size,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });
      if (!result.ok) {
        await client.storage.from(VOICE_BUCKET).remove([path]).catch(() => undefined);
      }
      return result;
    },
    [queueVoiceNote, sendMessage, session],
  );

  const voiceUrl = useCallback(
    async (path: string) => {
      if (!client || !session) return { error: t('Your Circle is still starting up.') };
      if (!path) return { error: t('This voice note is unavailable.') };
      const { data: signed, error: signError } = await client.storage
        .from(VOICE_BUCKET)
        .createSignedUrl(path, 3600);
      if (signError || !signed?.signedUrl) {
        return { error: signError ? friendlyError(signError) : 'This voice note could not be opened.' };
      }
      return { url: signed.signedUrl };
    },
    [session],
  );

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return;
      await client.rpc('cw_mark_conversation_read', { p_conversation: conversationId });
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId ? { ...conversation, unread: 0 } : conversation,
        ),
      );
    },
    [session],
  );

  const setConversationMuted = useCallback(
    async (conversationId: string, muted: boolean) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_conversation_muted', {
        p_conversation: conversationId,
        p_muted: muted,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status !== 'updated') return { ok: false, message: t('That setting could not be changed.') };
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId ? { ...conversation, muted } : conversation,
        ),
      );
      return { ok: true, message: muted ? t('Alerts muted for this chat.') : t('Alerts turned back on.') };
    },
    [session],
  );

  // A snooze mutes on the server too, so the mute is lifted once it runs out.
  useEffect(() => {
    if (!client || !session || !conversations.length) return;
    for (const conversation of conversations) {
      if (!expiredMuteSnoozed(conversation.id)) continue;
      void setConversationMuted(conversation.id, false).then((result) => {
        if (result.ok) clearMuteSnooze(conversation.id);
      });
    }
  }, [session, conversations, setConversationMuted]);

  const loadFriendClassPlans = useCallback(async (): Promise<FriendClassPlan[]> => {
    if (!client || !session) return [];
    const { data: result, error: rpcError } = await client.rpc('cw_get_friend_class_plans');
    if (rpcError) {
      if (/could not find the function|schema cache|does not exist/i.test(rpcError.message)) {
        setClassPlanIssue(
          t("Friends’ class plans need a one-time server update. Run supabase/class-rsvp.sql in Supabase, then reload the app."),
        );
      }
      return [];
    }
    if (!Array.isArray(result)) return [];
    return result
      .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
      .map(mapFriendClassPlan)
      .filter((plan) => plan.userId && plan.title && plan.startsAt);
  }, [session]);

  const setClassPlan = useCallback(
    async (plan: {
      key: string;
      title: string;
      kind: ClassKind;
      startsAt: string;
      location?: string;
      status: ClassRsvp;
      attended: boolean;
      reminderMin?: number;
    }) => {
      if (!client || !session) {
        return { ok: false, message: t('Sign in to your Circle to share this with friends.') };
      }
      const { error: rpcError } = await client.rpc('cw_set_class_plan', {
        p_key: plan.key,
        p_title: plan.title,
        p_kind: plan.kind,
        p_starts_at: plan.startsAt,
        p_location: plan.location?.trim() || null,
        p_status: plan.status,
        p_attended: plan.attended,
        p_reminder_min: plan.reminderMin || null,
      });
      if (rpcError) {
        if (NETWORK_ERROR.test(rpcError.message)) {
          enqueueClassPlan({ ...plan, location: plan.location?.trim() || undefined });
          return { ok: true, message: t('Saved. It shares when you are back online.') };
        }
        if (/could not find the function|schema cache|does not exist/i.test(rpcError.message)) {
          setClassPlanIssue(
            'Class sharing is saved on this phone only until the server update is applied. Run supabase/class-rsvp.sql in Supabase, then reload.',
          );
          return { ok: false, message: t('Class sharing needs the latest Circle update on the server.') };
        }
        return { ok: false, message: friendlyError(rpcError) };
      }
      removeClassPlan(plan.key);
      setClassPlanIssue('');
      return { ok: true, message: '' };
    },
    [session],
  );

  // Answers given offline are sent as soon as the connection and session allow.
  useEffect(() => {
    if (!client || !session) return;
    let cancelled = false;
    const flush = async () => {
      for (const item of readClassOutbox()) {
        if (cancelled) return;
        const result = await setClassPlan(item);
        if (!result.ok) return;
      }
    };
    void flush();
    window.addEventListener('online', flush);
    return () => {
      cancelled = true;
      window.removeEventListener('online', flush);
    };
  }, [session, setClassPlan]);

  const clearClassPlan = useCallback(
    async (key: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      removeClassPlan(key);
      const { error: rpcError } = await client.rpc('cw_clear_class_plan', { p_key: key });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      return { ok: true, message: '' };
    },
    [session],
  );

  const loadCrewEvents = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return [];
      const { data: result, error: rpcError } = await client.rpc('cw_get_crew_events', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      return Array.isArray(result) ? (result as CrewEvent[]) : [];
    },
    [session],
  );

  const createCrewEvent = useCallback(
    async (conversationId: string, title: string, startsAt: string, location?: string, repeatWeeks = 0) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_create_crew_event', {
        p_conversation: conversationId,
        p_title: title,
        p_starts_at: startsAt,
        p_location: location ?? null,
        p_repeat_weeks: Math.max(0, Math.min(4, Math.round(repeatWeeks))),
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; count?: number };
      if (value.status === 'created') {
        return {
          ok: true,
          message:
            repeatWeeks > 0
              ? `Session added weekly for ${value.count ?? repeatWeeks + 1} weeks.`
              : t('Session added to the crew board.'),
        };
      }
      if (value.status === 'invalid_title') return { ok: false, message: t('Give the session a title.') };
      if (value.status === 'invalid_time') return { ok: false, message: t('Choose a time in the future.') };
      return { ok: false, message: t('That session could not be added.') };
    },
    [session],
  );

  const setCrewRsvp = useCallback(
    async (eventId: string, status: 'in' | 'maybe' | 'out') => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_crew_rsvp', {
        p_event: eventId,
        p_status: status,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'updated') return { ok: true, message: '' };
      return { ok: false, message: t('That RSVP could not be saved.') };
    },
    [session],
  );

  const setEventCheckin = useCallback(
    async (eventId: string, went: boolean, note = '', photoPath = '') => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_event_checkin', {
        p_event: eventId,
        p_went: went,
        p_note: note.trim() || null,
        p_photo_path: photoPath.trim() || null,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'saved') return { ok: true, message: went ? t('Logged as went.') : t('Logged as missed.') };
      if (value.status === 'too_early') {
        return { ok: false, message: t('You can check in once the session has started.') };
      }
      return { ok: false, message: t('That check-in could not be saved.') };
    },
    [session],
  );

  const updateCrewEvent = useCallback(
    async (eventId: string, title: string, startsAt: string, location?: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_update_crew_event', {
        p_event: eventId,
        p_title: title,
        p_starts_at: startsAt,
        p_location: location ?? null,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'updated') return { ok: true, message: t('Session updated.') };
      if (value.status === 'not_leader') return { ok: false, message: t('Only the owner or a coach can change a session.') };
      if (value.status === 'invalid_time') return { ok: false, message: t('Choose a time in the future.') };
      return { ok: false, message: t('That session could not be updated.') };
    },
    [session],
  );

  const cancelCrewEvent = useCallback(
    async (eventId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_cancel_crew_event', {
        p_event: eventId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'cancelled') return { ok: true, message: t('Session cancelled and reminders stopped.') };
      if (value.status === 'not_leader') return { ok: false, message: t('Only the owner or a coach can cancel a session.') };
      return { ok: false, message: t('That session could not be cancelled.') };
    },
    [session],
  );

  const replyCheckin = useCallback(
    async (eventId: string, userId: string, note: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_reply_checkin', {
        p_event: eventId,
        p_user: userId,
        p_note: note,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'saved') return { ok: true, message: t('Reply sent to the check-in.') };
      if (value.status === 'not_leader') return { ok: false, message: t('Only the owner or a coach can reply.') };
      if (value.status === 'empty') return { ok: false, message: t('Write a short reply.') };
      return { ok: false, message: t('That reply could not be saved.') };
    },
    [session],
  );

  const loadPoll = useCallback(
    async (conversationId: string): Promise<CrewPoll | null> => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_poll', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      const options = Array.isArray(value.options)
        ? (value.options as Record<string, unknown>[]).map((option) => ({
            id: String(option.id ?? ''),
            label: String(option.label ?? '').slice(0, 40),
            startsAt: typeof option.startsAt === 'string' ? option.startsAt : undefined,
            votes: typeof option.votes === 'number' ? option.votes : 0,
            mine: Boolean(option.mine),
          }))
        : [];
      return {
        id: String(value.id ?? ''),
        question: String(value.question ?? t('When can you train?')).slice(0, 80),
        createdBy: String(value.createdBy ?? ''),
        createdByName: String(value.createdByName ?? 'Athlete').slice(0, 40),
        options,
      };
    },
    [session],
  );

  const createPoll = useCallback(
    async (conversationId: string, question: string, options: { label: string; startsAt?: string }[]) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      if (options.length < 2) return { ok: false, message: t('Add at least two options.') };
      const { data: result, error: rpcError } = await client.rpc('cw_create_poll', {
        p_conversation: conversationId,
        p_question: question,
        p_options: options,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'created') return { ok: true, message: t('Poll opened for the crew.') };
      if (value.status === 'invalid_options') return { ok: false, message: t('Add at least two time options.') };
      return { ok: false, message: t('That poll could not be created.') };
    },
    [session],
  );

  const votePoll = useCallback(
    async (optionId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_vote_poll', { p_option: optionId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'voted' || value.status === 'removed') return { ok: true, message: '' };
      if (value.status === 'closed') return { ok: false, message: t('That poll is closed.') };
      return { ok: false, message: t('That vote could not be saved.') };
    },
    [session],
  );

  const closePoll = useCallback(
    async (pollId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_close_poll', { p_poll: pollId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      return value.status === 'closed'
        ? { ok: true, message: t('Poll closed.') }
        : { ok: false, message: t('That poll could not be closed.') };
    },
    [session],
  );

  const uploadSessionPhoto = useCallback(
    async (conversationId: string, file: File) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      if (!file.type.startsWith('image/')) return { ok: false, message: t('Choose a photo.') };
      if (file.size > 5 * 1024 * 1024) return { ok: false, message: t('Keep the photo under 5 MB.') };
      const extension = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg';
      const path = `${conversationId}/${session.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await client.storage.from('cw-session').upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploadError) return { ok: false, message: friendlyError(uploadError) };
      return { ok: true, message: t('Photo attached to your check-in.'), path };
    },
    [session],
  );

  const sessionPhotoUrl = useCallback(
    async (path: string) => {
      if (!client || !session) return { error: t('Your Circle is still starting up.') };
      const { data: signed, error } = await client.storage.from('cw-session').createSignedUrl(path, 3600);
      if (error || !signed?.signedUrl) {
        return { error: error ? friendlyError(error) : 'That photo could not be opened.' };
      }
      return { url: signed.signedUrl };
    },
    [session],
  );

  const editMessage = useCallback(
    async (messageId: string, body: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const trimmed = body.trim();
      if (!trimmed) return { ok: false, message: t('A message cannot be empty.') };
      const { data: result, error: rpcError } = await client.rpc('cw_edit_message', {
        p_message: messageId,
        p_body: trimmed,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'edited') return { ok: true, message: t('Message updated.') };
      if (value.status === 'too_late') return { ok: false, message: t('Messages can be edited for 24 hours.') };
      if (value.status === 'empty') return { ok: false, message: t('A message cannot be empty.') };
      return { ok: false, message: t('That message could not be edited.') };
    },
    [session],
  );

  const loadMessageEdits = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return {};
      const { data: result, error: rpcError } = await client.rpc('cw_get_edited_messages', {
        p_conversation: conversationId,
      });
      if (rpcError) return {};
      const rows = Array.isArray(result) ? (result as { id?: string; editedAt?: string }[]) : [];
      const map: Record<string, string> = {};
      for (const row of rows) {
        if (row.id && row.editedAt) map[row.id] = row.editedAt;
      }
      return map;
    },
    [session],
  );

  const loadPreviousCrewPlan = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_previous_crew_plan', {
        p_conversation: conversationId,
      });
      if (rpcError) return null;
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      return {
        title: String(value.title ?? ''),
        payload: (value.payload ?? {}) as Record<string, unknown>,
      };
    },
    [session],
  );

  const loadNotificationPrefs = useCallback(async (): Promise<NotificationPrefs> => {
    if (!client || !session) return DEFAULT_PREFS;
    const { data: result, error: rpcError } = await client.rpc('cw_get_notification_prefs');
    if (rpcError) return DEFAULT_PREFS;
    const value = (result ?? {}) as Record<string, unknown>;
    return {
      messages: value.messages !== false,
      nudges: value.nudges !== false,
      reminders: value.reminders !== false,
      quietFrom: typeof value.quietFrom === 'number' ? value.quietFrom : null,
      quietTo: typeof value.quietTo === 'number' ? value.quietTo : null,
    };
  }, [session]);

  const saveNotificationPrefs = useCallback(
    async (prefs: NotificationPrefs) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { error: rpcError } = await client.rpc('cw_set_notification_prefs', {
        p_prefs: {
          messages: prefs.messages,
          nudges: prefs.nudges,
          reminders: prefs.reminders,
          quietFrom: prefs.quietFrom,
          quietTo: prefs.quietTo,
          utcOffset: -new Date().getTimezoneOffset(),
        },
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      return { ok: true, message: t('Alert settings saved.') };
    },
    [session],
  );

  const resetPassword = useCallback(async (email: string) => {
    if (!client) return { ok: false, message: t('Your Circle is still starting up.') };
    const normalized = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalized)) return { ok: false, message: t('Enter the email you saved.') };
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await client.auth.resetPasswordForEmail(normalized, { redirectTo });
    if (error) return { ok: false, message: friendlyError(error) };
    return { ok: true, message: t('Check your inbox for the reset link, then set a new password here.') };
  }, []);

  const changePassword = useCallback(async (password: string) => {
    if (!client) return { ok: false, message: t('Your Circle is still starting up.') };
    if (password.length < 8) return { ok: false, message: t('Use at least 8 characters.') };
    const { error } = await client.auth.updateUser({ password });
    if (error) return { ok: false, message: friendlyError(error) };
    setPasswordRecovery(false);
    return { ok: true, message: t('Password updated. Use it the next time you sign in.') };
  }, []);

  const loadCrewPlan = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_crew_plan', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      return value as unknown as CrewPlan;
    },
    [session],
  );

  const setCrewPlan = useCallback(
    async (conversationId: string, title: string, payload: Record<string, unknown>) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_crew_plan', {
        p_conversation: conversationId,
        p_title: title,
        p_payload: payload,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'saved') return { ok: true, message: t('Weekly plan shared with the crew.') };
      if (value.status === 'not_leader') return { ok: false, message: t('Only the owner or a coach can set the weekly plan.') };
      if (value.status === 'invalid_title') return { ok: false, message: t('Give the plan a title.') };
      return { ok: false, message: t('That plan could not be saved.') };
    },
    [session],
  );

  const clearCrewPlan = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_clear_crew_plan', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'cleared') return { ok: true, message: t('Weekly plan cleared.') };
      return { ok: false, message: t('Only the owner or a coach can clear the weekly plan.') };
    },
    [session],
  );

  const loadCrewRecap = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return null;
      const { data: result, error: rpcError } = await client.rpc('cw_get_crew_recap', {
        p_conversation: conversationId,
      });
      if (rpcError) throw new Error(friendlyError(rpcError));
      const value = (result ?? {}) as Record<string, unknown>;
      if (value.status !== 'ok') return null;
      return value as unknown as CrewRecap;
    },
    [session],
  );

  const loadPresence = useCallback(async () => {
    if (!client || !session) return [];
    const { data: result, error: rpcError } = await client.rpc('cw_get_presence');
    if (rpcError) throw new Error(friendlyError(rpcError));
    return Array.isArray(result)
      ? (result as Record<string, unknown>[])
          .map((row) => mapPresence(row))
          .filter((entry) => entry.userId)
      : [];
  }, [session]);

  useEffect(() => {
    if (!client || !session) return;
    let cancelled = false;
    const pull = async () => {
      try {
        const rows = await loadPresence();
        if (!cancelled) setGymPresence(rows);
      } catch {
        /* presence is optional */
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadPresence, session]);

  const gymFor = useCallback(
    (userId?: string | null) => {
      if (!userId) return null;
      return gymPresence.find((entry) => entry.userId === userId) ?? null;
    },
    [gymPresence],
  );

  const setPresence = useCallback(
    async (
      gym: string,
      minutes: number,
      options?: {
        label?: string;
        kind?: 'manual' | 'class' | 'gym';
        source?: 'manual' | 'calendar';
        until?: string;
      },
    ) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const fromCalendar = options?.source === 'calendar';
      // A manual check-in keeps the two-argument call, so a database that has
      // not run the status migration yet keeps working exactly as before.
      const { error: rpcError } = fromCalendar
        ? await client.rpc('cw_set_presence', {
            p_gym: gym || null,
            p_minutes: minutes,
            p_label: options?.label ?? null,
            p_kind: options?.kind ?? 'class',
            p_source: 'calendar',
            p_until: options?.until ?? null,
          })
        : await client.rpc('cw_set_presence', {
            p_gym: gym || null,
            p_minutes: minutes,
          });
      return rpcError
        ? { ok: false, message: friendlyError(rpcError) }
        : {
            ok: true,
            message: fromCalendar
              ? t('Your Circle can see what you are training.')
              : t('Your Circle can see you are at the gym.'),
          };
    },
    [session],
  );

  const clearPresence = useCallback(async () => {
    if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
    const { error: rpcError } = await client.rpc('cw_clear_presence');
    return rpcError
      ? { ok: false, message: friendlyError(rpcError) }
      : { ok: true, message: t('Presence turned off.') };
  }, [session]);

  useEffect(() => {
    gymPresenceRef.current = gymPresence;
  }, [gymPresence]);

  // A shared class or gym session can publish a status on its own. A manual
  // check-in wins until it expires, and the row is cleared when the entry ends
  // or the setting is turned off.
  useEffect(() => {
    if (!client || !session) return;
    if (!state.settings.shareTrainingStatus) {
      setPresenceShare({ state: 'idle' });
      return;
    }
    const active = client;
    const myId = session.user.id;
    let cancelled = false;
    let busy = false;

    const sync = async () => {
      if (busy || cancelled) return;
      const mine = gymPresenceRef.current.find((entry) => entry.userId === myId) ?? null;
      const action = presenceSyncAction({
        calendar: state.calendar,
        mine,
        publishedKey: publishedPresenceRef.current,
        now: new Date(),
      });
      if (action.type === 'none') return;
      busy = true;
      if (action.type === 'clear') {
        const result = await clearPresence();
        busy = false;
        if (cancelled) return;
        if (!result.ok) {
          setPresenceShare({ state: 'failed', message: result.message });
          return;
        }
        publishedPresenceRef.current = null;
        setPresenceShare({ state: 'idle' });
        return;
      }
      const attempt = await publishPresenceStatus(
        action,
        async (status, minutes) => {
          const { error } = await active.rpc('cw_set_presence', {
            p_gym: status.place || null,
            p_minutes: minutes,
            p_label: status.label,
            p_kind: status.kind,
            p_source: 'calendar',
            p_until: status.endsAt,
          });
          return { error: error?.message ?? null };
        },
        (raw) => {
          // Usually a database that has not run the status migration; saying so
          // beats leaving the switch on while nothing is shared.
          const missing = /could not find the function|does not exist|schema cache|PGRST202/i.test(raw);
          return missing
            ? t('Calendar status needs the server update: run supabase/presence-crew-qr.sql once.')
            : friendlyError(raw);
        },
      );
      busy = false;
      if (cancelled) return;
      if (attempt.state.state === 'failed') {
        setPresenceShare(attempt.state);
        return;
      }
      publishedPresenceRef.current = attempt.key;
      setPresenceShare({ state: 'shared' });
      try {
        const rows = await loadPresence();
        if (!cancelled) setGymPresence(rows);
      } catch {
        /* the next pull picks it up */
      }
    };

    // Read first, so a manual check-in made on another device is never
    // overwritten just because this load has not pulled it yet.
    void (async () => {
      try {
        const rows = await loadPresence();
        if (cancelled) return;
        gymPresenceRef.current = rows;
        setGymPresence(rows);
      } catch {
        /* presence is optional */
      }
      await sync();
    })();
    const timer = window.setInterval(() => void sync(), 60_000);
    // A phone that lost signal in a basement gym publishes the moment it is
    // back, instead of waiting for the next minute.
    const onOnline = () => void sync();
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [clearPresence, client, loadPresence, presenceRetry, session, state.calendar, state.settings.shareTrainingStatus]);

  // Turning the setting off removes only a row this feature published.
  useEffect(() => {
    if (!client || !session || state.settings.shareTrainingStatus) return;
    publishedPresenceRef.current = null;
    const mine = gymPresenceRef.current.find((entry) => entry.userId === session.user.id);
    if (mine?.source === 'calendar') void clearPresence();
  }, [clearPresence, client, session, state.settings.shareTrainingStatus]);

  const retryPresenceShare = useCallback(() => {
    publishedPresenceRef.current = null;
    setPresenceShare({ state: 'pending' });
    setPresenceRetry((value) => value + 1);
  }, []);

  const getCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_get_crew_code', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; code?: string; expiresAt?: string };
      if (value.status === 'ok' && value.code) {
        return { ok: true, message: '', code: value.code, expiresAt: value.expiresAt };
      }
      if (value.status === 'inactive') {
        return { ok: false, message: t('This crew QR has expired or was revoked. Generate a new one.') };
      }
      return { ok: false, message: t('Only the crew owner can share the crew QR.') };
    },
    [session],
  );

  const rotateCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_rotate_crew_code', {
        p_conversation: conversationId,
        p_hours: 24,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; code?: string; expiresAt?: string };
      if (value.status === 'rotated' && value.code) {
        return { ok: true, message: t('New 24-hour crew QR generated.'), code: value.code, expiresAt: value.expiresAt };
      }
      return { ok: false, message: t('Only the crew owner can rotate the crew QR.') };
    },
    [session],
  );

  const revokeCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_revoke_crew_code', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'revoked') return { ok: true, message: t('Crew QR revoked. It cannot be used anymore.') };
      return { ok: false, message: t('Only the crew owner can revoke the crew QR.') };
    },
    [session],
  );

  const joinCrewCode = useCallback(
    async (code: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_join_crew_by_code', {
        p_code: code.trim().toUpperCase(),
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; conversationId?: string };
      if ((value.status === 'joined' || value.status === 'already_member') && value.conversationId) {
        await refreshConversations().catch(() => undefined);
        return {
          ok: true,
          message: value.status === 'joined' ? t('Joined the crew.') : t('You are already in this crew.'),
          conversationId: value.conversationId,
        };
      }
      if (value.status === 'full') return { ok: false, message: t('That crew is full.') };
      if (value.status === 'expired') return { ok: false, message: t('That crew QR expired or was revoked. Ask the owner for a new one.') };
      if (value.status === 'not_found') return { ok: false, message: t('That crew QR is no longer valid.') };
      if (value.status === 'blocked') return { ok: false, message: t('That crew cannot be joined from this account.') };
      return { ok: false, message: t('That crew could not be joined.') };
    },
    [refreshConversations, session],
  );

  const saveAccount = useCallback(
    async (email: string, password: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const normalized = email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(normalized)) return { ok: false, message: t('Enter a valid email address.') };
      if (password.length < 8) return { ok: false, message: t('Use at least 8 characters for your password.') };
      const { error: updateError } = await client.auth.updateUser({ email: normalized, password });
      if (updateError) return { ok: false, message: friendlyError(updateError) };
      return {
        ok: true,
        message: t('Account saved. Check your email to confirm it, then sign in with this email and password on your other phone.'),
      };
    },
    [session],
  );

  const signInAccount = useCallback(
    async (email: string, password: string) => {
      if (!client) return { ok: false, message: t('Your Circle is still starting up.') };
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) return { ok: false, message: t('Enter your email and password.') };
      const { error: signInError } = await client.auth.signInWithPassword({ email: normalized, password });
      if (signInError) return { ok: false, message: friendlyError(signInError) };
      return { ok: true, message: t('Signed in. Your Circle is now on this device.') };
    },
    [],
  );

  /**
   * Sends the confirmation link again for an account saved from this device.
   * The app creates accounts by adding an email to the anonymous user, so the
   * pending confirmation is an email change rather than a fresh signup.
   */
  const resendConfirmation = useCallback(async (email: string) => {
    if (!client) return { ok: false, message: t('Your Circle is still starting up.') };
    const normalized = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalized)) return { ok: false, message: t('Enter the email you saved.') };
    const { error: resendError } = await client.auth.resend({ type: 'email_change', email: normalized });
    if (resendError) return { ok: false, message: friendlyError(resendError) };
    return { ok: true, message: t('Confirmation email sent. Open the link, then sign in here.') };
  }, []);

  const createCrew = useCallback(
    async (input: { name: string; description?: string; gym?: string; memberIds: string[] }) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_create_crew', {
        p_name: input.name,
        p_description: input.description ?? null,
        p_gym: input.gym ?? null,
        p_member_ids: input.memberIds,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; conversationId?: string };
      if (value.status === 'created' && value.conversationId) {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: t('Crew created. Invites are waiting for your friends.'), conversationId: value.conversationId };
      }
      if (value.status === 'too_many') return { ok: false, message: t('A crew can have at most 8 people.') };
      if (value.status === 'not_friends') return { ok: false, message: t('You can only add accepted friends.') };
      if (value.status === 'blocked') return { ok: false, message: t('One of those people is blocked.') };
      if (value.status === 'invalid_name') return { ok: false, message: t('Give the crew a name.') };
      return { ok: false, message: t('That crew could not be created.') };
    },
    [refreshConversations, session],
  );

  const answerCrewInvite = useCallback(
    async (conversationId: string, accept: boolean) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { error: rpcError } = await client.rpc(
        accept ? 'cw_accept_crew_invite' : 'cw_decline_crew_invite',
        { p_conversation: conversationId },
      );
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      await refreshConversations().catch(() => undefined);
      return { ok: true, message: accept ? t('Crew joined.') : t('Invite declined.') };
    },
    [refreshConversations, session],
  );

  const acceptCrewInvite = useCallback(
    (conversationId: string) => answerCrewInvite(conversationId, true),
    [answerCrewInvite],
  );
  const declineCrewInvite = useCallback(
    (conversationId: string) => answerCrewInvite(conversationId, false),
    [answerCrewInvite],
  );

  const inviteCrewMember = useCallback(
    async (conversationId: string, userId: string, role: 'member' | 'coach' = 'member') => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_invite_crew_member', {
        p_conversation: conversationId,
        p_user: userId,
        p_role: role,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'invited') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: role === 'coach' ? t('Coach invite sent.') : t('Invite sent.') };
      }
      if (value.status === 'too_many') return { ok: false, message: t('This crew is full.') };
      if (value.status === 'already_member') return { ok: false, message: t('They are already in this crew.') };
      if (value.status === 'already_invited') return { ok: false, message: t('They already have an invite.') };
      if (value.status === 'not_owner') return { ok: false, message: t('Only the crew owner can invite.') };
      if (value.status === 'not_friends') return { ok: false, message: t('You can only invite accepted friends.') };
      if (value.status === 'blocked') return { ok: false, message: t('That person is blocked.') };
      return { ok: false, message: t('That invite could not be sent.') };
    },
    [refreshConversations, session],
  );

  const removeCrewMember = useCallback(
    async (conversationId: string, userId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_remove_crew_member', {
        p_conversation: conversationId,
        p_user: userId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'removed') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: t('Member removed.') };
      }
      if (value.status === 'not_owner') return { ok: false, message: t('Only the crew owner can remove people.') };
      return { ok: false, message: t('That member could not be removed.') };
    },
    [refreshConversations, session],
  );

  const leaveCrew = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_leave_crew', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'left' || value.status === 'deleted') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: value.status === 'deleted' ? t('Crew deleted.') : t('You left the crew.') };
      }
      return { ok: false, message: t('That crew could not be left.') };
    },
    [refreshConversations, session],
  );

  const setCrewRole = useCallback(
    async (conversationId: string, userId: string, role: 'member' | 'coach') => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_set_member_role', {
        p_conversation: conversationId,
        p_user: userId,
        p_role: role,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'updated') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: role === 'coach' ? t('Coach role added.') : t('Coach role removed.') };
      }
      if (value.status === 'not_friends') return { ok: false, message: t('A coach must be your accepted friend.') };
      if (value.status === 'not_owner') return { ok: false, message: t('Only the owner can change roles.') };
      return { ok: false, message: t('That role could not be changed.') };
    },
    [refreshConversations, session],
  );

  const blockUser = useCallback(
    async (userId: string) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { error: rpcError } = await client.rpc('cw_block_user', { p_target: userId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      await refresh().catch(() => undefined);
      return { ok: true, message: t('Blocked. Your direct chat was removed, and you left any crew you shared.') };
    },
    [refresh, session],
  );

  const reportUser = useCallback(
    async (userId: string, reason: string, details = '', context: Record<string, unknown> = {}) => {
      if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
      const { data: result, error: rpcError } = await client.rpc('cw_report_user', {
        p_target: userId,
        p_reason: reason,
        p_details: details || null,
        p_context: { source: 'circle', ...context },
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      return value.status === 'reported'
        ? { ok: true, message: t('Report sent. Blocking is still the fastest way to stop contact.') }
        : { ok: false, message: t('That report could not be sent.') };
    },
    [session],
  );

  const rotateCode = useCallback(async () => {
    if (!client || !session) return { ok: false, message: t('Your Circle is still starting up.') };
    const { data: result, error: rpcError } = await client.rpc('cw_rotate_friend_code');
    if (rpcError) return { ok: false, message: friendlyError(rpcError) };
    const value = (result ?? {}) as { status?: string; code?: string };
    if (value.status === 'rotated' && value.code) {
      await refresh().catch(() => undefined);
      return { ok: true, message: t('New code ready. The old code no longer works.'), code: value.code };
    }
    return { ok: false, message: t('That code could not be rotated.') };
  }, [refresh, session]);

  const markRead = useCallback(async () => {
    if (!client || !session) return;
    await client.rpc('cw_mark_notifications_read');
    setData((current) =>
      current
        ? {
            ...current,
            unread: 0,
            notifications: current.notifications.map((notification) => ({ ...notification, read: true })),
          }
        : current,
    );
    lastUnread.current = 0;
  }, [session]);

  const registerPush = useCallback(async () => {
    if (!client || !session) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    try {
      const subscription = await getOrCreatePushSubscription();
      if (!subscription) return false;
      const { error: saveError } = await client.from('cw_push_subscriptions').upsert(
        {
          user_id: session.user.id,
          endpoint: subscription.endpoint,
          p256dh: subscription.p256dh,
          auth: subscription.auth,
          user_agent: navigator.userAgent.slice(0, 300),
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      );
      pushReady.current = !saveError;
      return !saveError;
    } catch {
      pushReady.current = false;
      return false;
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      void registerPush();
    }
  }, [registerPush, session]);

  const enableAlerts = useCallback(async (): Promise<AlertResult> => {
    if (typeof Notification === 'undefined') return { permission: 'unsupported', subscribed: false };
    let permission = Notification.permission;
    if (permission !== 'granted') {
      try {
        permission = await Notification.requestPermission();
      } catch {
        permission = Notification.permission;
      }
    }
    const subscribed = permission === 'granted' ? await registerPush() : false;
    return { permission, subscribed };
  }, [registerPush]);

  const value = useMemo<SocialValue>(
    () => ({
      configured: socialConfigured,
      loading,
      session,
      me: data?.me ?? null,
      friends: data?.friends ?? [],
      incoming: data?.incoming ?? [],
      outgoing: data?.outgoing ?? [],
      notifications: data?.notifications ?? [],
      unread: data?.unread ?? 0,
      conversations,
      crewInvites,
      conversationsLoading,
      online,
      isOnline,
      typingIn,
      notifyTyping,
      pending,
      flushOutbox,
      loadPact,
      setPact,
      clearPact,
      sendNudge,
      loadPlanTally,
      setPlanDone,
      searchMessages,
      loadFriendClassPlans,
      setClassPlan,
      clearClassPlan,
      loadOwnerReports,
      claimOwner,
      deleteCircleData,
      updateCrewEvent,
      cancelCrewEvent,
      replyCheckin,
      loadPoll,
      createPoll,
      votePoll,
      closePoll,
      uploadSessionPhoto,
      sessionPhotoUrl,
      gymPresence,
      gymFor,
      presenceShare,
      retryPresenceShare,
      setEventCheckin,
      editMessage,
      loadMessageEdits,
      loadPreviousCrewPlan,
      loadNotificationPrefs,
      saveNotificationPrefs,
      resetPassword,
      changePassword,
      passwordRecovery,
      chatError,
      classPlanIssue,
      error,
      refresh,
      loadConversation,
      openDirect,
      sendMessage,
      sendVoiceNote,
      voiceUrl,
      markConversationRead,
      createCrew,
      acceptCrewInvite,
      declineCrewInvite,
      inviteCrewMember,
      removeCrewMember,
      leaveCrew,
      setCrewRole,
      blockUser,
      reportUser,
      rotateCode,
      addFriend,
      respond,
      removeFriend,
      markRead,
      enableAlerts,
      accountEmail: session?.user.email ?? undefined,
      accountPendingEmail: session?.user.new_email ?? undefined,
      loadCrewEvents,
      createCrewEvent,
      setCrewRsvp,
      loadCrewPlan,
      setCrewPlan,
      clearCrewPlan,
      loadCrewRecap,
      loadPresence,
      setPresence,
      clearPresence,
      getCrewCode,
      rotateCrewCode,
      revokeCrewCode,
      joinCrewCode,
      setConversationMuted,
      saveAccount,
      signInAccount,
      resendConfirmation,
    }),
    [
      acceptCrewInvite,
      addFriend,
      blockUser,
      chatError,
      conversations,
      conversationsLoading,
      createCrew,
      crewInvites,
      data,
      declineCrewInvite,
      enableAlerts,
      error,
      changePassword,
      claimOwner,
      clearPact,
      deleteCircleData,
      cancelCrewEvent,
      closePoll,
      createPoll,
      editMessage,
      flushOutbox,
      gymFor,
      gymPresence,
      presenceShare,
      retryPresenceShare,
      loadPoll,
      replyCheckin,
      sessionPhotoUrl,
      updateCrewEvent,
      uploadSessionPhoto,
      votePoll,
      loadMessageEdits,
      loadNotificationPrefs,
      loadPreviousCrewPlan,
      passwordRecovery,
      resetPassword,
      saveNotificationPrefs,
      setEventCheckin,
      inviteCrewMember,
      isOnline,
      leaveCrew,
      loadOwnerReports,
      loadPact,
      loadPlanTally,
      notifyTyping,
      pending,
      searchMessages,
      loadFriendClassPlans,
      setClassPlan,
      clearClassPlan,
      sendNudge,
      setPact,
      setPlanDone,
      typingIn,
      loadConversation,
      loading,
      loadCrewEvents,
      createCrewEvent,
      setCrewRsvp,
      loadCrewPlan,
      setCrewPlan,
      clearCrewPlan,
      loadCrewRecap,
      loadPresence,
      setPresence,
      clearPresence,
      getCrewCode,
      rotateCrewCode,
      revokeCrewCode,
      joinCrewCode,
      markConversationRead,
      markRead,
      online,
      openDirect,
      refresh,
      removeCrewMember,
      removeFriend,
      reportUser,
      respond,
      rotateCode,
      saveAccount,
      sendMessage,
      sendVoiceNote,
      voiceUrl,
      session,
      setConversationMuted,
      setCrewRole,
      signInAccount,
      resendConfirmation,
      classPlanIssue,
    ],
  );

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial(): SocialValue {
  const value = useContext(SocialContext);
  if (!value) throw new Error('useSocial must be used inside SocialProvider');
  return value;
}
