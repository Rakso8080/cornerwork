import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Location } from '../lib/router';
import type { CircleNotification, ConversationSummary } from '../types';
import { useStore } from '../lib/store';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { calendarEventTitle, classReminderBody, dueClassReminder } from '../lib/classes';
import { buildStamp, remoteBuild } from '../lib/version';
import { IconBell, IconCalendar, IconChat, IconChart, IconFlame, IconGlove, IconHome, IconSearch, IconUser, IconUsers } from './Icons';

// Programs stays in the sidebar but not the phone tab bar: five tabs is the
// limit that still reads at a glance, and Programs is one tap from Home/Train.
const NAV = [
  { key: 'home', label: 'Home', icon: IconHome },
  { key: 'train', label: 'Train', icon: IconGlove },
  { key: 'circle', label: 'Circle', icon: IconUsers },
  { key: 'programs', label: 'Programs', icon: IconCalendar, desktopOnly: true },
  { key: 'progress', label: 'Progress', icon: IconChart },
  { key: 'profile', label: 'Profile', icon: IconUser },
];

const TAB_NAV = NAV.filter((item) => !item.desktopOnly);

interface InAppNotice {
  key: string;
  title: string;
  body: string;
  path: string;
}

function notificationNotice(notification: CircleNotification): InAppNotice | null {
  switch (notification.type) {
    case 'friend_request':
      return {
        key: notification.id,
        title: 'New friend request',
        body: `${notification.actorName || 'Someone'} wants to join your Circle.`,
        path: 'circle',
      };
    case 'friend_accepted':
      return {
        key: notification.id,
        title: 'Friend added',
        body: `${notification.actorName || 'Someone'} accepted your Circle request.`,
        path: 'circle',
      };
    case 'crew_invite':
      return {
        key: notification.id,
        title: 'Crew invite',
        body: `${notification.actorName || 'Someone'} invited you to a crew.`,
        path: 'circle',
      };
    case 'coach_invite':
      return {
        key: notification.id,
        title: 'Coach invite',
        body: `${notification.actorName || 'Someone'} invited you to coach a crew.`,
        path: 'circle',
      };
    case 'pact':
      return {
        key: notification.id,
        title: 'Weekly pact',
        body: 'The pact week closed. See how the crew did — a count, not a ranking.',
        path: 'circle',
      };
    case 'class_rsvp':
      return {
        key: notification.id,
        title: 'Class plan shared',
        body: `${notification.actorName || 'A friend'} updated a class or gym plan.`,
        path: 'week/calendar',
      };
    case 'class_reminder':
      return {
        key: notification.id,
        title: 'Class soon',
        body: 'A class you said you are going to starts soon. Open the calendar for the time and place.',
        path: 'week/calendar',
      };
    case 'digest':
      return {
        key: notification.id,
        title: 'Your morning Circle summary',
        body: 'Alerts were held during quiet hours. Open Circle to catch up.',
        path: 'circle',
      };
    default:
      return null;
  }
}

function isActive(location: Location, key: string) {
  if (key === 'train') {
    return ['train', 'boxing', 'combos', 'strength', 'conditioning', 'techniques', 'technique', 'footwork', 'week'].includes(location.name);
  }
  if (key === 'programs') return ['programs', 'program'].includes(location.name);
  if (key === 'circle') return ['circle', 'chat', 'crew'].includes(location.name);
  return location.name === key;
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`wordmark${compact ? ' is-compact' : ''}`} aria-label="Cornerwork">
      <span className="wordmark-mark" aria-hidden>
        <svg viewBox="0 0 32 32" width="26" height="26">
          <circle cx="16" cy="16" r="11.5" fill="none" stroke="var(--line-2)" strokeWidth="2.6" />
          <path d="M16 4.5a11.5 11.5 0 0 1 8.1 19.6" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="16" cy="16" r="5.4" fill="none" stroke="var(--text)" strokeWidth="2.2" />
          <path d="M16 12.6v4l3 1.8" fill="none" stroke="var(--text)" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
      <span className="wordmark-text display">
        CORNER<span className="wordmark-accent">WORK</span>
      </span>
    </span>
  );
}

export default function Layout({
  children,
  location,
  navigate,
}: {
  children: ReactNode;
  location: Location;
  navigate: (path: string) => void;
}) {
  const { state } = useStore();
  const { configured, session, conversations, notifications, crewInvites, conversationsLoading } = useSocial();
  const stats = computeStats(state);
  const messageUnread = conversations.reduce((sum, conversation) => sum + conversation.unread, 0);
  // Circle is for requests and invites; messages carry their own count in the topbar.
  const circleBadge =
    notifications.filter((notification) => !notification.read && notification.type !== 'message').length +
    crewInvites.length;

  const [notice, setNotice] = useState<InAppNotice | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);
  const noticeTimer = useRef<number | null>(null);
  const knownNotifications = useRef<Set<string> | null>(null);
  const knownUnread = useRef<Map<string, number> | null>(null);

  const hideNotice = useCallback(() => {
    if (noticeTimer.current !== null) {
      window.clearTimeout(noticeTimer.current);
      noticeTimer.current = null;
    }
    setNotice(null);
  }, []);

  const showNotice = useCallback(
    (next: InAppNotice) => {
      hideNotice();
      setNotice(next);
      noticeTimer.current = window.setTimeout(() => {
        setNotice(null);
        noticeTimer.current = null;
      }, 7000);
    },
    [hideNotice],
  );

  useEffect(() => () => hideNotice(), [hideNotice]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let cancelled = false;
    const check = async () => {
      const remote = await remoteBuild();
      if (!cancelled && remote && remote !== buildStamp) setUpdateReady(true);
    };
    void check();
    const timer = window.setInterval(() => void check(), 10 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!configured || !session) return;
    if (!knownNotifications.current) {
      knownNotifications.current = new Set(notifications.map((notification) => notification.id));
      return;
    }
    const known = knownNotifications.current;
    const fresh = notifications.find((notification) => !notification.read && !known.has(notification.id));
    for (const notification of notifications) known.add(notification.id);
    if (!fresh || location.name === 'circle') return;
    const next = notificationNotice(fresh);
    if (next) showNotice(next);
  }, [configured, location.name, notifications, session, showNotice]);

  // Class and gym reminders run while the app is open. The .ics download is the
  // one that survives a closed tab, so both paths stay available.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const classReminder = useMemo(
    () => dueClassReminder(state.calendar, new Date(clock)),
    [state.calendar, clock],
  );

  useEffect(() => {
    if (!classReminder) return;
    const key = `cornerwork.classReminder.${classReminder.id}.${classReminder.date}.${classReminder.start ?? ''}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      /* storage blocked: the in-app notice still appears once */
    }
    const title = `${calendarEventTitle(classReminder)} soon`;
    const body = classReminderBody(classReminder) || 'Your class is coming up.';
    showNotice({ key, title, body, path: 'week/calendar' });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, tag: key });
      } catch {
        /* the in-app notice already covers it */
      }
    }
  }, [classReminder, showNotice]);

  useEffect(() => {
    if (!configured || !session || conversationsLoading) return;
    if (!knownUnread.current) {
      knownUnread.current = new Map(conversations.map((conversation) => [conversation.id, conversation.unread]));
      return;
    }
    const known = knownUnread.current;
    let fresh: ConversationSummary | null = null;
    for (const conversation of conversations) {
      const previous = known.get(conversation.id) ?? 0;
      if (conversation.unread > previous && conversation.lastMessage) fresh = conversation;
      known.set(conversation.id, conversation.unread);
    }
    if (!fresh?.lastMessage) return;
    if (location.name === 'chat' && location.param === fresh.id) return;
    showNotice({
      key: `message-${fresh.lastMessage.id}`,
      title: fresh.kind === 'crew' ? fresh.title : `New message from ${fresh.title}`,
      body: fresh.lastMessage.body || 'Sent you a message.',
      path: `chat/${fresh.id}`,
    });
  }, [configured, conversations, conversationsLoading, location.name, location.param, session, showNotice]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Wordmark />
          <span className="tiny muted">Your corner, everywhere.</span>
        </div>
        <nav className="sidebar-nav" aria-label="Primary">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(location, item.key);
            const count = item.key === 'circle' ? circleBadge : 0;
            return (
              <button
                key={item.key}
                type="button"
                className={`nav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
                aria-label={count ? `${item.label}, ${count} unread` : undefined}
              >
                <Icon size={20} />
                <span>{item.label}</span>
                {count > 0 && <span className="nav-badge">{count > 9 ? '9+' : count}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-streak">
            <IconFlame size={18} />
            <div>
              <span className="display sidebar-streak-value">{stats.streak}</span>
              <span className="tiny muted">day streak</span>
            </div>
          </div>
          <div className="sidebar-level">
            <span className="eyebrow">Level {stats.level.index} · {stats.level.name}</span>
            <div className="bar">
              <span className="bar-fill accent" style={{ width: `${Math.round(stats.level.progress * 100)}%` }} />
            </div>
            <span className="tiny muted">{stats.xp} XP</span>
          </div>
        </div>
      </aside>

      <div className="main">
        {updateReady && !dismissedUpdate && (
          <div className="update-banner" role="status">
            <span>A newer CORNERWORK build is ready.</span>
            <span className="update-banner-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
                Reload
              </button>
              <button
                type="button"
                className="text-link"
                onClick={() => setDismissedUpdate(true)}
              >
                Later
              </button>
            </span>
          </div>
        )}
        <header className="topbar">
          <button type="button" className="topbar-brand" onClick={() => navigate('home')} aria-label="Cornerwork home">
            <Wordmark compact />
          </button>
          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              aria-label="Find anything"
              title="Find anything"
              onClick={() => navigate('find')}
            >
              <IconSearch size={19} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={messageUnread ? `Messages, ${messageUnread} unread` : 'Messages'}
              title="Messages"
              onClick={() => navigate('circle/chats')}
            >
              <span className="bottomnav-icon">
                <IconChat size={19} />
                {messageUnread > 0 && (
                  <span className="bottomnav-badge">{messageUnread > 9 ? '9+' : messageUnread}</span>
                )}
              </span>
            </button>
            <span className="streak-pill">
              <IconFlame size={15} />
              {stats.streak}
            </span>
          </div>
        </header>

        <main className="page">{children}</main>

        {notice && (
          <div className="inapp-notice" role="status" aria-live="polite">
            <span className="inapp-notice-icon" aria-hidden>
              <IconBell size={17} />
            </span>
            <button
              type="button"
              className="inapp-notice-main"
              onClick={() => {
                navigate(notice.path);
                hideNotice();
              }}
            >
              <span className="inapp-notice-title">{notice.title}</span>
              <span className="inapp-notice-body">{notice.body}</span>
            </button>
            <button
              type="button"
              className="inapp-notice-close"
              aria-label="Dismiss notification"
              onClick={hideNotice}
            >
              ×
            </button>
          </div>
        )}

        <nav className="bottomnav" aria-label="Primary">
          {TAB_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(location, item.key);
            const count = item.key === 'circle' ? circleBadge : 0;
            return (
              <button
                key={item.key}
                type="button"
                className={`bottomnav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
                aria-label={count ? `${item.label}, ${count} unread` : undefined}
              >
                <span className="bottomnav-icon">
                  <Icon size={21} />
                  {count > 0 && <span className="bottomnav-badge">{count > 9 ? '9+' : count}</span>}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
