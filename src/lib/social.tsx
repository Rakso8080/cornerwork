import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppState,
  CircleData,
  CircleNotification,
  CircleProfile,
  CircleRequest,
} from '../types';
import { useStore } from './store';
import { snapshotForState } from './share';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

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
    return 'The Circle database is not installed yet. Run supabase/social.sql in the Supabase SQL Editor.';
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
  return {
    id: String(raw.id ?? ''),
    type: raw.type === 'friend_accepted' ? 'friend_accepted' : 'friend_request',
    actorId:
      raw.actorId != null || raw.actor_id != null ? String(raw.actorId ?? raw.actor_id) : undefined,
    actorName: String(raw.actorName ?? raw.actor_name ?? 'Athlete').slice(0, 40),
    friendshipId:
      raw.friendshipId != null || raw.friendship_id != null
        ? String(raw.friendshipId ?? raw.friendship_id)
        : undefined,
    read: Boolean(raw.read),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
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
  error: string;
  refresh: () => Promise<void>;
  addFriend: (input: string) => Promise<{ ok: boolean; message: string }>;
  respond: (friendshipId: string, accept: boolean) => Promise<{ ok: boolean; message: string }>;
  removeFriend: (friendshipId: string) => Promise<{ ok: boolean; message: string }>;
  markRead: () => Promise<void>;
  enableAlerts: () => Promise<NotificationPermission | 'unsupported'>;
}

const SocialContext = createContext<SocialValue | null>(null);

export function SocialProvider({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<CircleData | null>(null);
  const [loading, setLoading] = useState(socialConfigured);
  const [error, setError] = useState('');
  const loadedOnce = useRef(false);
  const lastUnread = useRef(0);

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

  const refresh = useCallback(async () => {
    if (!client || !session) return;
    const { data: result, error: rpcError } = await client.rpc('cw_get_circle');
    if (rpcError) throw new Error(friendlyError(rpcError));
    const next = mapCircle(result);
    setData(next);
    setError('');

    if (
      loadedOnce.current &&
      next.unread > lastUnread.current &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.visibilityState !== 'visible'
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

  const enableAlerts = useCallback(async (): Promise<NotificationPermission | 'unsupported'> => {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }, []);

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
      error,
      refresh,
      addFriend,
      respond,
      removeFriend,
      markRead,
      enableAlerts,
    }),
    [addFriend, enableAlerts, error, loading, markRead, refresh, removeFriend, respond, session, data],
  );

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial(): SocialValue {
  const value = useContext(SocialContext);
  if (!value) throw new Error('useSocial must be used inside SocialProvider');
  return value;
}
