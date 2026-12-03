import type {
  AppState,
  ChatMessage,
  CircleData,
  CircleNotification,
  CircleProfile,
  CircleRequest,
  ClassKind,
  ClassRsvp,
  ConversationData,
  ConversationMember,
  ConversationRole,
  ConversationStatus,
  ConversationSummary,
  CrewInvite,
  FriendClassPlan,
  GymPresence,
} from '../types.ts';
import { snapshotForState } from './share.ts';
import { t } from './i18n.ts';

/** Presence arrives as jsonb, so accept either the camel or snake field style. */
export function mapPresence(raw: Record<string, unknown>): GymPresence {
  return {
    userId: String(raw.userId ?? raw.user_id ?? ''),
    gym: String(raw.gym ?? ''),
    until: String(raw.until ?? ''),
    label: raw.label != null ? String(raw.label) : undefined,
    kind: raw.kind === 'class' || raw.kind === 'gym' ? raw.kind : 'manual',
    source: raw.source === 'calendar' ? 'calendar' : 'manual',
  };
}

/** What friends read: a calendar label, or "At <gym>" for older rows. */
export function presenceStatusLabel(entry: Pick<GymPresence, 'gym' | 'label'>): string {
  const label = entry.label?.trim();
  if (label) return label;
  const gym = entry.gym?.trim();
  if (!gym) return '';
  return /^at\s/i.test(gym) ? gym : t('At {place}', { place: gym });
}

/** Supabase rejects with plain objects, so read `message` before falling back. */
export function friendlyError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : String(error ?? t('Something went wrong.'));
  // The client aborts a request after 12 s, and an offline phone fails at once.
  if (/abort|timed out|timeout|failed to fetch|network ?error|load failed/i.test(message)) {
    return t('The Circle server did not answer in time. Check your connection, then try again.');
  }
  if (/email[_ ]not[_ ]confirmed/i.test(message)) {
    return t(
      'Confirm your email first: open the link in your inbox, then sign in. Tap "Resend email" below if it never arrived.',
    );
  }
  if (/anonymous/i.test(message) && /disabled|not enabled/i.test(message)) {
    return 'Anonymous sign-ins are disabled in Supabase. Enable Authentication → Providers → Anonymous, then retry.';
  }
  if (/could not find the function|does not exist|schema/i.test(message) && /function|relation/i.test(message)) {
    return 'The Circle database is not installed yet. Run supabase/social.sql, then supabase/chat.sql, in the Supabase SQL Editor.';
  }
  if (/row-level security|permission denied/i.test(message)) {
    return 'The Circle database permissions are not set up. Re-run supabase/social.sql.';
  }
  return message;
}

export function safeNumber(value: unknown, fallback = 0, max = 10000000): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return Math.min(max, Math.round(number));
}

export function safeString(value: unknown, max = 100): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

function safeAvatar(value: unknown): string | undefined {
  const avatar = safeString(value, 250000);
  if (!avatar) return undefined;
  return /^data:image\/(png|jpeg|webp|gif);base64,/i.test(avatar) || /^https:\/\//i.test(avatar)
    ? avatar
    : undefined;
}

const PROFILE_STAT_KEYS: [string, string][] = [
  ['level', 'level'],
  ['xp', 'xp'],
  ['streak', 'streak'],
  ['longest_streak', 'longestStreak'],
  ['sessions', 'sessions'],
  ['total_minutes', 'totalMinutes'],
  ['total_rounds', 'totalRounds'],
  ['week_minutes', 'weekMinutes'],
  ['week_days', 'weekDays'],
  ['last30', 'last30'],
];

export function mapProfile(raw: Record<string, unknown>): CircleProfile {
  const last30 = Array.isArray(raw.last30)
    ? raw.last30.slice(-30).map((value) => safeNumber(value, 0, 1440))
    : [];
  // A row synced by an older schema has no summary columns at all. Keeping
  // that distinct from real zeroes lets the friend sheet show "not shared"
  // instead of inventing a quiet athlete.
  const statsShared = PROFILE_STAT_KEYS.every(([snake, camel]) => snake in raw || camel in raw);
  return {
    id: String(raw.id ?? ''),
    friendshipId: (raw.friendshipId ?? raw.friendship_id) as string | undefined,
    name: String(raw.display_name ?? raw.name ?? 'Athlete').slice(0, 40),
    gym: safeString(raw.gym, 60),
    location: safeString(raw.location, 60),
    stance: safeString(raw.stance, 20),
    weightClass: safeString(raw.weight_class, 30),
    tagline: safeString(raw.tagline, 80),
    avatar: safeAvatar(raw.avatar),
    level: safeNumber(raw.level, 1, 99),
    levelName: String(raw.level_name ?? raw.levelName ?? 'Rookie').slice(0, 30),
    xp: safeNumber(raw.xp, 0, 999999),
    streak: safeNumber(raw.streak, 0, 3650),
    longestStreak: safeNumber(raw.longest_streak ?? raw.longestStreak, 0, 3650),
    sessions: safeNumber(raw.sessions, 0, 100000),
    totalMinutes: safeNumber(raw.total_minutes ?? raw.totalMinutes, 0, 10000000),
    totalRounds: safeNumber(raw.total_rounds ?? raw.totalRounds, 0, 1000000),
    weekMinutes: safeNumber(raw.week_minutes ?? raw.weekMinutes, 0, 100000),
    weekDays: safeNumber(raw.week_days ?? raw.weekDays, 0, 7),
    last30,
    updatedAt: String(raw.updated_at ?? raw.updatedAt ?? new Date().toISOString()),
    friendCode: safeString(raw.friend_code ?? raw.friendCode, 6),
    statsShared,
  };
}

export function mapRequest(raw: Record<string, unknown>): CircleRequest {
  return {
    friendshipId: String(raw.friendshipId ?? raw.friendship_id ?? ''),
    profile: mapProfile(raw),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

export function mapNotification(raw: Record<string, unknown>): CircleNotification {
  const types: CircleNotification['type'][] = [
    'friend_request',
    'friend_accepted',
    'crew_invite',
    'coach_invite',
    'message',
    'plan',
    'nudge',
    'pact',
    'crew_reminder',
    'class_rsvp',
    'class_reminder',
    'digest',
  ];
  const type = types.includes(raw.type as CircleNotification['type'])
    ? (raw.type as CircleNotification['type'])
    : 'friend_request';
  return {
    id: String(raw.id ?? ''),
    type,
    actorId:
      raw.actorId != null || raw.actor_id != null ? String(raw.actorId ?? raw.actor_id) : undefined,
    actorName: String(raw.actorName ?? raw.actor_name ?? 'Athlete').slice(0, 40),
    friendshipId:
      raw.friendshipId != null || raw.friendship_id != null
        ? String(raw.friendshipId ?? raw.friendship_id)
        : undefined,
    conversationId:
      raw.conversationId != null || raw.conversation_id != null
        ? String(raw.conversationId ?? raw.conversation_id)
        : undefined,
    read: Boolean(raw.read),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

export function mapMember(raw: Record<string, unknown>): ConversationMember {
  const role = ['owner', 'coach', 'member'].includes(String(raw.role))
    ? (raw.role as ConversationRole)
    : 'member';
  const status = ['active', 'invited', 'left', 'declined'].includes(String(raw.status))
    ? (raw.status as ConversationStatus)
    : 'active';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Athlete').slice(0, 40),
    avatar: safeAvatar(raw.avatar),
    role,
    status,
    lastReadAt:
      raw.lastReadAt != null || raw.last_read_at != null
        ? String(raw.lastReadAt ?? raw.last_read_at)
        : undefined,
  };
}

export function mapConversation(raw: Record<string, unknown>): ConversationSummary | null {
  const id = String(raw.id ?? '');
  if (!id) return null;
  const kind = raw.kind === 'crew' ? 'crew' : 'direct';
  const crewRaw = raw.crew && typeof raw.crew === 'object' ? (raw.crew as Record<string, unknown>) : null;
  const lastRaw =
    raw.lastMessage && typeof raw.lastMessage === 'object'
      ? (raw.lastMessage as Record<string, unknown>)
      : null;
  return {
    id,
    kind,
    title: String(raw.title ?? (kind === 'crew' ? 'Crew' : 'Friend')).slice(0, 60),
    peerId: raw.peerId ? String(raw.peerId) : undefined,
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? new Date().toISOString()),
    unread: safeNumber(raw.unread, 0, 9999),
    muted: Boolean(raw.muted),
    role: ['owner', 'coach', 'member'].includes(String(raw.role))
      ? (raw.role as ConversationRole)
      : 'member',
    crew: crewRaw
      ? {
          name: String(crewRaw.name ?? 'Crew').slice(0, 40),
          description: safeString(crewRaw.description, 200),
          gym: safeString(crewRaw.gym, 60),
        }
      : undefined,
    members: Array.isArray(raw.members)
      ? raw.members.map((row) => mapMember(row as Record<string, unknown>)).filter((member) => member.id)
      : [],
    lastMessage: lastRaw
      ? {
          id: String(lastRaw.id ?? ''),
          kind: ['text', 'workout', 'plan', 'clip', 'voice', 'system'].includes(String(lastRaw.kind))
            ? (lastRaw.kind as ChatMessage['kind'])
            : 'text',
          body: String(lastRaw.body ?? '').slice(0, 2000),
          senderName: safeString(lastRaw.senderName, 40),
          createdAt: String(lastRaw.createdAt ?? new Date().toISOString()),
        }
      : undefined,
  };
}

export function mapInvite(raw: Record<string, unknown>): CrewInvite | null {
  const conversationId = String(raw.conversationId ?? '');
  if (!conversationId) return null;
  return {
    conversationId,
    crewName: String(raw.crewName ?? 'Crew').slice(0, 40),
    description: safeString(raw.description, 200),
    gym: safeString(raw.gym, 60),
    role: raw.role === 'coach' ? 'coach' : 'member',
    invitedBy: String(raw.invitedBy ?? 'Someone').slice(0, 40),
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  };
}

export function mapMessage(raw: Record<string, unknown>): ChatMessage | null {
  const id = String(raw.id ?? '');
  if (!id) return null;
  return {
    id,
    conversationId: String(raw.conversationId ?? raw.conversation_id ?? ''),
    senderId: String(raw.senderId ?? raw.sender_id ?? ''),
    senderName: String(raw.senderName ?? raw.sender_name ?? 'Athlete').slice(0, 40),
    senderAvatar: safeAvatar(raw.senderAvatar ?? raw.sender_avatar),
    kind: ['text', 'workout', 'plan', 'clip', 'voice', 'system'].includes(String(raw.kind))
      ? (raw.kind as ChatMessage['kind'])
      : 'text',
    body: String(raw.body ?? '').slice(0, 2000),
    payload: raw.payload && typeof raw.payload === 'object' ? (raw.payload as Record<string, unknown>) : {},
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
    deletedAt:
      raw.deletedAt != null || raw.deleted_at != null ? String(raw.deletedAt ?? raw.deleted_at) : undefined,
  };
}

export function mapConversationData(raw: unknown): ConversationData | null {
  const value = (raw ?? {}) as Record<string, unknown>;
  if (value.status !== 'ok' || !value.conversation || typeof value.conversation !== 'object') return null;
  const conversation = value.conversation as Record<string, unknown>;
  const crewRaw =
    conversation.crew && typeof conversation.crew === 'object'
      ? (conversation.crew as Record<string, unknown>)
      : null;
  const id = String(conversation.id ?? '');
  if (!id) return null;
  return {
    conversation: {
      id,
      kind: conversation.kind === 'crew' ? 'crew' : 'direct',
      title: String(conversation.title ?? 'Conversation').slice(0, 60),
      peerId: conversation.peerId ? String(conversation.peerId) : undefined,
      myRole: ['owner', 'coach', 'member'].includes(String(conversation.myRole))
        ? (conversation.myRole as ConversationRole)
        : 'member',
      myStatus: ['active', 'invited', 'left', 'declined'].includes(String(conversation.myStatus))
        ? (conversation.myStatus as ConversationStatus)
        : 'active',
      muted: Boolean(conversation.muted),
      crew: crewRaw
        ? {
            name: String(crewRaw.name ?? 'Crew').slice(0, 40),
            description: safeString(crewRaw.description, 200),
            gym: safeString(crewRaw.gym, 60),
          }
        : undefined,
    },
    members: Array.isArray(value.members)
      ? value.members.map((row) => mapMember(row as Record<string, unknown>)).filter((member) => member.id)
      : [],
    invites: Array.isArray(value.invites)
      ? value.invites.map((row) => mapMember(row as Record<string, unknown>)).filter((member) => member.id)
      : [],
    messages: Array.isArray(value.messages)
      ? value.messages.map((row) => mapMessage(row as Record<string, unknown>)).filter((message): message is ChatMessage => Boolean(message))
      : [],
  };
}

export function mapCircle(raw: unknown): CircleData {
  const value = (raw ?? {}) as Record<string, unknown>;
  return {
    me: value.me && typeof value.me === 'object' ? mapProfile(value.me as Record<string, unknown>) : null,
    friends: Array.isArray(value.friends)
      ? value.friends.map((row) => mapProfile(row as Record<string, unknown>)).filter((p) => p.id)
      : [],
    incoming: Array.isArray(value.incoming)
      ? value.incoming.map((row) => mapRequest(row as Record<string, unknown>)).filter((r) => r.friendshipId)
      : [],
    outgoing: Array.isArray(value.outgoing)
      ? value.outgoing.map((row) => mapRequest(row as Record<string, unknown>)).filter((r) => r.friendshipId)
      : [],
    notifications: Array.isArray(value.notifications)
      ? value.notifications.map((row) => mapNotification(row as Record<string, unknown>)).filter((n) => n.id)
      : [],
    unread: safeNumber(value.unread, 0, 1000),
  };
}

/** The aggregate profile row sent to Supabase. Never includes sessions or notes. */
export function profilePayload(state: AppState) {
  const snapshot = snapshotForState(state);
  return {
    name: state.profile.name?.trim().slice(0, 40) || 'Athlete',
    gym: state.athlete.gym?.slice(0, 60) || '',
    location: state.athlete.location?.slice(0, 60) || '',
    stance: state.athlete.stance,
    weightClass: state.athlete.weightClass?.slice(0, 30) || '',
    tagline: state.athlete.tagline?.slice(0, 80) || '',
    avatar: state.athlete.avatar || '',
    level: snapshot.level,
    levelName: snapshot.levelName,
    xp: snapshot.xp,
    streak: snapshot.streak,
    longestStreak: snapshot.longestStreak,
    sessions: snapshot.sessions,
    totalMinutes: snapshot.totalMinutes,
    totalRounds: snapshot.totalRounds,
    weekMinutes: snapshot.weekMinutes,
    weekDays: snapshot.weekDays,
    last30: snapshot.last30,
  };
}

export function mapFriendClassPlan(raw: Record<string, unknown>): FriendClassPlan {
  return {
    userId: String(raw.userId ?? raw.user_id ?? ''),
    name: String(raw.name ?? 'Athlete').slice(0, 40),
    avatar: raw.avatar ? String(raw.avatar) : undefined,
    key: String(raw.key ?? raw.event_key ?? ''),
    title: String(raw.title ?? 'Training').slice(0, 80),
    kind: (raw.kind === 'gym' ? 'gym' : 'class') as ClassKind,
    startsAt: String(raw.startsAt ?? raw.starts_at ?? ''),
    location: raw.location ? String(raw.location).slice(0, 120) : undefined,
    status: (raw.status === 'not-going' ? 'not-going' : 'going') as ClassRsvp,
    attended: raw.attended === true,
  };
}
