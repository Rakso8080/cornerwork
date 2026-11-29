import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createClient, type RealtimeChannel, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppState,
  ChatMessage,
  CircleData,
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
  CrewRecap,
  GymPresence,
} from '../types';
import { useStore } from './store';
import { snapshotForState } from './share';
import { getOrCreatePushSubscription } from './push';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
const VOICE_BUCKET = 'cw-voice';
const VOICE_MAX_BYTES = 8 * 1024 * 1024;
const VOICE_MAX_SECONDS = 120;

export const socialConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const client: SupabaseClient | null = socialConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

let sessionPromise: Promise<Session | null> | null = null;

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? 'Something went wrong.');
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

function safeNumber(value: unknown, fallback = 0, max = 10000000): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return Math.min(max, Math.round(number));
}

function safeString(value: unknown, max = 100): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

function safeAvatar(value: unknown): string | undefined {
  const avatar = safeString(value, 250000);
  if (!avatar) return undefined;
  return /^data:image\/(png|jpeg|webp|gif);base64,/i.test(avatar) || /^https:\/\//i.test(avatar)
    ? avatar
    : undefined;
}

function mapProfile(raw: Record<string, unknown>): CircleProfile {
  const last30 = Array.isArray(raw.last30)
    ? raw.last30.slice(-30).map((value) => safeNumber(value, 0, 1440))
    : [];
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
  };
}

function mapRequest(raw: Record<string, unknown>): CircleRequest {
  return {
    friendshipId: String(raw.friendshipId ?? raw.friendship_id ?? ''),
    profile: mapProfile(raw),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function mapNotification(raw: Record<string, unknown>): CircleNotification {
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

function mapMember(raw: Record<string, unknown>): ConversationMember {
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

function mapConversation(raw: Record<string, unknown>): ConversationSummary | null {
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

function mapInvite(raw: Record<string, unknown>): CrewInvite | null {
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

function mapMessage(raw: Record<string, unknown>): ChatMessage | null {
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

function mapConversationData(raw: unknown): ConversationData | null {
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

function mapCircle(raw: unknown): CircleData {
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

function profilePayload(state: AppState) {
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

export function extractFriendCode(input: string): string | null {
  const value = input.trim().toUpperCase();
  if (/^[A-Z2-9]{6}$/.test(value)) return value;
  const link = value.match(/#\/CIRCLE\/([A-Z2-9]{6})/);
  if (link) return link[1];
  const tail = value.match(/(?:^|[^A-Z2-9])([A-Z2-9]{6})(?:[^A-Z2-9]|$)/);
  return tail ? tail[1] : null;
}

export function circleInviteLink(code: string): string {
  let path = window.location.pathname.replace(/index\.html?$/i, '');
  if (!path.endsWith('/')) path += '/';
  return `${window.location.origin}${path}#/circle/${code}`;
}

export interface AlertResult {
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

interface SocialValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  me: CircleProfile | null;
  friends: CircleProfile[];
  incoming: CircleRequest[];
  outgoing: CircleRequest[];
  notifications: CircleNotification[];
  unread: number;
  conversations: ConversationSummary[];
  crewInvites: CrewInvite[];
  conversationsLoading: boolean;
  /** Members currently in a shared private chat, by user id. */
  online: Record<string, boolean>;
  isOnline: (userId?: string | null) => boolean;
  chatError: string;
  error: string;
  refresh: () => Promise<void>;
  loadConversation: (id: string) => Promise<ConversationData | null>;
  openDirect: (peerId: string) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  sendMessage: (
    conversationId: string,
    body: string,
    kind?: 'text' | 'workout' | 'plan' | 'voice',
    payload?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
  sendVoiceNote: (
    conversationId: string,
    blob: Blob,
    durationSeconds: number,
  ) => Promise<{ ok: boolean; message: string }>;
  voiceUrl: (path: string) => Promise<{ url?: string; error?: string }>;
  markConversationRead: (conversationId: string) => Promise<void>;
  loadCrewEvents: (conversationId: string) => Promise<CrewEvent[]>;
  createCrewEvent: (
    conversationId: string,
    title: string,
    startsAt: string,
    location?: string,
  ) => Promise<{ ok: boolean; message: string }>;
  setCrewRsvp: (eventId: string, status: 'in' | 'maybe' | 'out') => Promise<{ ok: boolean; message: string }>;
  loadCrewPlan: (conversationId: string) => Promise<CrewPlan | null>;
  setCrewPlan: (
    conversationId: string,
    title: string,
    payload: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
  clearCrewPlan: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  loadCrewRecap: (conversationId: string) => Promise<CrewRecap | null>;
  loadPresence: () => Promise<GymPresence[]>;
  setPresence: (gym: string, minutes: number) => Promise<{ ok: boolean; message: string }>;
  clearPresence: () => Promise<{ ok: boolean; message: string }>;
  getCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string; code?: string; expiresAt?: string }>;
  rotateCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string; code?: string; expiresAt?: string }>;
  revokeCrewCode: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  joinCrewCode: (code: string) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  createCrew: (input: {
    name: string;
    description?: string;
    gym?: string;
    memberIds: string[];
  }) => Promise<{ ok: boolean; message: string; conversationId?: string }>;
  acceptCrewInvite: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  declineCrewInvite: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  inviteCrewMember: (conversationId: string, userId: string, role?: 'member' | 'coach') => Promise<{ ok: boolean; message: string }>;
  removeCrewMember: (conversationId: string, userId: string) => Promise<{ ok: boolean; message: string }>;
  leaveCrew: (conversationId: string) => Promise<{ ok: boolean; message: string }>;
  setCrewRole: (conversationId: string, userId: string, role: 'member' | 'coach') => Promise<{ ok: boolean; message: string }>;
  blockUser: (userId: string) => Promise<{ ok: boolean; message: string }>;
  reportUser: (userId: string, reason: string, details?: string) => Promise<{ ok: boolean; message: string }>;
  rotateCode: () => Promise<{ ok: boolean; message: string; code?: string }>;
  addFriend: (input: string) => Promise<{ ok: boolean; message: string }>;
  respond: (friendshipId: string, accept: boolean) => Promise<{ ok: boolean; message: string }>;
  removeFriend: (friendshipId: string) => Promise<{ ok: boolean; message: string }>;
  markRead: () => Promise<void>;
  enableAlerts: () => Promise<AlertResult>;
  setConversationMuted: (conversationId: string, muted: boolean) => Promise<{ ok: boolean; message: string }>;
  accountEmail?: string;
  accountPendingEmail?: string;
  saveAccount: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  signInAccount: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
}

const SocialContext = createContext<SocialValue | null>(null);

export function SocialProvider({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<CircleData | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [crewInvites, setCrewInvites] = useState<CrewInvite[]>([]);
  const [online, setOnline] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(socialConfigured);
  const [conversationsLoading, setConversationsLoading] = useState(socialConfigured);
  const [chatError, setChatError] = useState('');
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

    const { data: subscription } = client.auth.onAuthStateChange((_event, next) => {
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
      void client.removeChannel(channel);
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
      void client.removeChannel(channel);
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
        config: { presence: { key: me } },
      });
      channel.on('presence', { event: 'sync' }, publish);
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

  const addFriend = useCallback(
    async (input: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const code = extractFriendCode(input);
      if (!code) return { ok: false, message: 'Enter the six-character friend code, or paste their invite link.' };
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
          return { ok: false, message: 'That is your own code.' };
        case 'not_found':
          return { ok: false, message: 'No one has that code. Check the six characters and try again.' };
        default:
          return { ok: false, message: 'That request could not be sent.' };
      }
    },
    [refresh, session],
  );

  const respond = useCallback(
    async (friendshipId: string, accept: boolean) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_respond_friend_request', {
        p_friendship: friendshipId,
        p_accept: accept,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      await refresh().catch(() => undefined);
      if (value.status === 'accepted') return { ok: true, message: 'Friend added. Your cards are connected.' };
      if (value.status === 'declined') return { ok: true, message: 'Request declined.' };
      return { ok: false, message: 'That request is no longer waiting.' };
    },
    [refresh, session],
  );

  const removeFriend = useCallback(
    async (friendshipId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_remove_friend', {
        p_friendship: friendshipId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      await refresh().catch(() => undefined);
      return value.status === 'removed'
        ? { ok: true, message: 'Removed from your Circle.' }
        : { ok: false, message: 'That friend could not be removed.' };
    },
    [refresh, session],
  );

  const openDirect = useCallback(
    async (peerId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_open_direct', { p_peer: peerId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; conversationId?: string };
      if (value.status === 'ok' && value.conversationId) {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: '', conversationId: value.conversationId };
      }
      if (value.status === 'blocked') return { ok: false, message: 'This chat is blocked.' };
      if (value.status === 'not_friends') return { ok: false, message: 'You can only chat with accepted friends.' };
      return { ok: false, message: 'That chat could not be opened.' };
    },
    [refreshConversations, session],
  );

  const loadConversation = useCallback(
    async (id: string) => {
      if (!client || !session) return null;
      const [{ data: result, error: rpcError }, { data: readRows }] = await Promise.all([
        client.rpc('cw_get_conversation', { p_conversation: id, p_before: null }),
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
      return {
        ...mapped,
        members: mapped.members.map((member) =>
          reads.has(member.id) ? { ...member, lastReadAt: reads.get(member.id) } : member,
        ),
      };
    },
    [session],
  );

  const sendMessage = useCallback(
    async (
      conversationId: string,
      body: string,
      kind: 'text' | 'workout' | 'plan' | 'voice' = 'text',
      payload: Record<string, unknown> = {},
    ) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_send_message', {
        p_conversation: conversationId,
        p_body: body,
        p_kind: kind,
        p_payload: payload,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'sent') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: '' };
      }
      if (value.status === 'empty') return { ok: false, message: 'Write a message first.' };
      if (value.status === 'blocked') return { ok: false, message: 'This chat is blocked.' };
      if (value.status === 'not_found') return { ok: false, message: 'You are not in this conversation.' };
      return { ok: false, message: 'That message could not be sent.' };
    },
    [refreshConversations, session],
  );

  const sendVoiceNote = useCallback(
    async (conversationId: string, blob: Blob, durationSeconds: number) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      if (blob.size === 0) return { ok: false, message: 'The recording was empty. Try again.' };
      if (blob.size > VOICE_MAX_BYTES) return { ok: false, message: 'That voice note is too large. Keep it under 8 MB.' };
      const duration = Math.max(1, Math.min(VOICE_MAX_SECONDS, Math.round(durationSeconds)));
      const mime = blob.type || 'audio/webm';
      const extension = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const path = `${conversationId}/${session.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await client.storage.from(VOICE_BUCKET).upload(path, blob, {
        contentType: mime,
        upsert: false,
      });
      if (uploadError) return { ok: false, message: friendlyError(uploadError) };

      const result = await sendMessage(conversationId, 'Voice note', 'voice', {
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
    [sendMessage, session],
  );

  const voiceUrl = useCallback(
    async (path: string) => {
      if (!client || !session) return { error: 'Your Circle is still starting up.' };
      if (!path) return { error: 'This voice note is unavailable.' };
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
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_set_conversation_muted', {
        p_conversation: conversationId,
        p_muted: muted,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status !== 'updated') return { ok: false, message: 'That setting could not be changed.' };
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId ? { ...conversation, muted } : conversation,
        ),
      );
      return { ok: true, message: muted ? 'Alerts muted for this chat.' : 'Alerts turned back on.' };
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
    async (conversationId: string, title: string, startsAt: string, location?: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_create_crew_event', {
        p_conversation: conversationId,
        p_title: title,
        p_starts_at: startsAt,
        p_location: location ?? null,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'created') return { ok: true, message: 'Session added to the crew board.' };
      if (value.status === 'invalid_title') return { ok: false, message: 'Give the session a title.' };
      if (value.status === 'invalid_time') return { ok: false, message: 'Choose a time in the future.' };
      return { ok: false, message: 'That session could not be added.' };
    },
    [session],
  );

  const setCrewRsvp = useCallback(
    async (eventId: string, status: 'in' | 'maybe' | 'out') => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_set_crew_rsvp', {
        p_event: eventId,
        p_status: status,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'updated') return { ok: true, message: '' };
      return { ok: false, message: 'That RSVP could not be saved.' };
    },
    [session],
  );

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
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_set_crew_plan', {
        p_conversation: conversationId,
        p_title: title,
        p_payload: payload,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'saved') return { ok: true, message: 'Weekly plan shared with the crew.' };
      if (value.status === 'not_leader') return { ok: false, message: 'Only the owner or a coach can set the weekly plan.' };
      if (value.status === 'invalid_title') return { ok: false, message: 'Give the plan a title.' };
      return { ok: false, message: 'That plan could not be saved.' };
    },
    [session],
  );

  const clearCrewPlan = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_clear_crew_plan', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'cleared') return { ok: true, message: 'Weekly plan cleared.' };
      return { ok: false, message: 'Only the owner or a coach can clear the weekly plan.' };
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
    return Array.isArray(result) ? (result as GymPresence[]) : [];
  }, [session]);

  const setPresence = useCallback(
    async (gym: string, minutes: number) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { error: rpcError } = await client.rpc('cw_set_presence', {
        p_gym: gym || null,
        p_minutes: minutes,
      });
      return rpcError
        ? { ok: false, message: friendlyError(rpcError) }
        : { ok: true, message: 'Your Circle can see you are at the gym.' };
    },
    [session],
  );

  const clearPresence = useCallback(async () => {
    if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
    const { error: rpcError } = await client.rpc('cw_clear_presence');
    return rpcError
      ? { ok: false, message: friendlyError(rpcError) }
      : { ok: true, message: 'Presence turned off.' };
  }, [session]);

  const getCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_get_crew_code', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; code?: string; expiresAt?: string };
      if (value.status === 'ok' && value.code) {
        return { ok: true, message: '', code: value.code, expiresAt: value.expiresAt };
      }
      if (value.status === 'inactive') {
        return { ok: false, message: 'This crew QR has expired or was revoked. Generate a new one.' };
      }
      return { ok: false, message: 'Only the crew owner can share the crew QR.' };
    },
    [session],
  );

  const rotateCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_rotate_crew_code', {
        p_conversation: conversationId,
        p_hours: 24,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; code?: string; expiresAt?: string };
      if (value.status === 'rotated' && value.code) {
        return { ok: true, message: 'New 24-hour crew QR generated.', code: value.code, expiresAt: value.expiresAt };
      }
      return { ok: false, message: 'Only the crew owner can rotate the crew QR.' };
    },
    [session],
  );

  const revokeCrewCode = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_revoke_crew_code', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'revoked') return { ok: true, message: 'Crew QR revoked. It cannot be used anymore.' };
      return { ok: false, message: 'Only the crew owner can revoke the crew QR.' };
    },
    [session],
  );

  const joinCrewCode = useCallback(
    async (code: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_join_crew_by_code', {
        p_code: code.trim().toUpperCase(),
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string; conversationId?: string };
      if ((value.status === 'joined' || value.status === 'already_member') && value.conversationId) {
        await refreshConversations().catch(() => undefined);
        return {
          ok: true,
          message: value.status === 'joined' ? 'Joined the crew.' : 'You are already in this crew.',
          conversationId: value.conversationId,
        };
      }
      if (value.status === 'full') return { ok: false, message: 'That crew is full.' };
      if (value.status === 'expired') return { ok: false, message: 'That crew QR expired or was revoked. Ask the owner for a new one.' };
      if (value.status === 'not_found') return { ok: false, message: 'That crew QR is no longer valid.' };
      if (value.status === 'blocked') return { ok: false, message: 'That crew cannot be joined from this account.' };
      return { ok: false, message: 'That crew could not be joined.' };
    },
    [refreshConversations, session],
  );

  const saveAccount = useCallback(
    async (email: string, password: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const normalized = email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(normalized)) return { ok: false, message: 'Enter a valid email address.' };
      if (password.length < 8) return { ok: false, message: 'Use at least 8 characters for your password.' };
      const { error: updateError } = await client.auth.updateUser({ email: normalized, password });
      if (updateError) return { ok: false, message: friendlyError(updateError) };
      return {
        ok: true,
        message: 'Account saved. Check your email to confirm it, then sign in with this email and password on your other phone.',
      };
    },
    [session],
  );

  const signInAccount = useCallback(
    async (email: string, password: string) => {
      if (!client) return { ok: false, message: 'Your Circle is still starting up.' };
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) return { ok: false, message: 'Enter your email and password.' };
      const { error: signInError } = await client.auth.signInWithPassword({ email: normalized, password });
      if (signInError) return { ok: false, message: friendlyError(signInError) };
      return { ok: true, message: 'Signed in. Your Circle is now on this device.' };
    },
    [],
  );

  const createCrew = useCallback(
    async (input: { name: string; description?: string; gym?: string; memberIds: string[] }) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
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
        return { ok: true, message: 'Crew created. Invites are waiting for your friends.', conversationId: value.conversationId };
      }
      if (value.status === 'too_many') return { ok: false, message: 'A crew can have at most 8 people.' };
      if (value.status === 'not_friends') return { ok: false, message: 'You can only add accepted friends.' };
      if (value.status === 'blocked') return { ok: false, message: 'One of those people is blocked.' };
      if (value.status === 'invalid_name') return { ok: false, message: 'Give the crew a name.' };
      return { ok: false, message: 'That crew could not be created.' };
    },
    [refreshConversations, session],
  );

  const answerCrewInvite = useCallback(
    async (conversationId: string, accept: boolean) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { error: rpcError } = await client.rpc(
        accept ? 'cw_accept_crew_invite' : 'cw_decline_crew_invite',
        { p_conversation: conversationId },
      );
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      await refreshConversations().catch(() => undefined);
      return { ok: true, message: accept ? 'Crew joined.' : 'Invite declined.' };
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
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_invite_crew_member', {
        p_conversation: conversationId,
        p_user: userId,
        p_role: role,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'invited') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: role === 'coach' ? 'Coach invite sent.' : 'Invite sent.' };
      }
      if (value.status === 'too_many') return { ok: false, message: 'This crew is full.' };
      if (value.status === 'already_member') return { ok: false, message: 'They are already in this crew.' };
      if (value.status === 'already_invited') return { ok: false, message: 'They already have an invite.' };
      if (value.status === 'not_owner') return { ok: false, message: 'Only the crew owner can invite.' };
      if (value.status === 'not_friends') return { ok: false, message: 'You can only invite accepted friends.' };
      if (value.status === 'blocked') return { ok: false, message: 'That person is blocked.' };
      return { ok: false, message: 'That invite could not be sent.' };
    },
    [refreshConversations, session],
  );

  const removeCrewMember = useCallback(
    async (conversationId: string, userId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_remove_crew_member', {
        p_conversation: conversationId,
        p_user: userId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'removed') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: 'Member removed.' };
      }
      if (value.status === 'not_owner') return { ok: false, message: 'Only the crew owner can remove people.' };
      return { ok: false, message: 'That member could not be removed.' };
    },
    [refreshConversations, session],
  );

  const leaveCrew = useCallback(
    async (conversationId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_leave_crew', {
        p_conversation: conversationId,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'left' || value.status === 'deleted') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: value.status === 'deleted' ? 'Crew deleted.' : 'You left the crew.' };
      }
      return { ok: false, message: 'That crew could not be left.' };
    },
    [refreshConversations, session],
  );

  const setCrewRole = useCallback(
    async (conversationId: string, userId: string, role: 'member' | 'coach') => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_set_member_role', {
        p_conversation: conversationId,
        p_user: userId,
        p_role: role,
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      if (value.status === 'updated') {
        await refreshConversations().catch(() => undefined);
        return { ok: true, message: role === 'coach' ? 'Coach role added.' : 'Coach role removed.' };
      }
      if (value.status === 'not_friends') return { ok: false, message: 'A coach must be your accepted friend.' };
      if (value.status === 'not_owner') return { ok: false, message: 'Only the owner can change roles.' };
      return { ok: false, message: 'That role could not be changed.' };
    },
    [refreshConversations, session],
  );

  const blockUser = useCallback(
    async (userId: string) => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { error: rpcError } = await client.rpc('cw_block_user', { p_target: userId });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      await refresh().catch(() => undefined);
      return { ok: true, message: 'Blocked. Your direct chat was removed, and you left any crew you shared.' };
    },
    [refresh, session],
  );

  const reportUser = useCallback(
    async (userId: string, reason: string, details = '') => {
      if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
      const { data: result, error: rpcError } = await client.rpc('cw_report_user', {
        p_target: userId,
        p_reason: reason,
        p_details: details || null,
        p_context: { source: 'circle' },
      });
      if (rpcError) return { ok: false, message: friendlyError(rpcError) };
      const value = (result ?? {}) as { status?: string };
      return value.status === 'reported'
        ? { ok: true, message: 'Report sent. Blocking is still the fastest way to stop contact.' }
        : { ok: false, message: 'That report could not be sent.' };
    },
    [session],
  );

  const rotateCode = useCallback(async () => {
    if (!client || !session) return { ok: false, message: 'Your Circle is still starting up.' };
    const { data: result, error: rpcError } = await client.rpc('cw_rotate_friend_code');
    if (rpcError) return { ok: false, message: friendlyError(rpcError) };
    const value = (result ?? {}) as { status?: string; code?: string };
    if (value.status === 'rotated' && value.code) {
      await refresh().catch(() => undefined);
      return { ok: true, message: 'New code ready. The old code no longer works.', code: value.code };
    }
    return { ok: false, message: 'That code could not be rotated.' };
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
      chatError,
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
      inviteCrewMember,
      isOnline,
      leaveCrew,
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
    ],
  );

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial(): SocialValue {
  const value = useContext(SocialContext);
  if (!value) throw new Error('useSocial must be used inside SocialProvider');
  return value;
}
