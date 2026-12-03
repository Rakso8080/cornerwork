import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Location } from '../lib/router.ts';
import type { CircleNotification, ConversationSummary, Lang } from '../types.ts';
import { useStore } from '../lib/store.tsx';
import { useSocial } from '../lib/social.tsx';
import { computeStats } from '../lib/stats.ts';
import { LANG_OPTIONS, t, tr, useT } from '../lib/i18n.ts';
import { calendarEventTitle, classReminderBody, dueClassReminder } from '../lib/classes.ts';
import { dayKey } from '../lib/format.ts';
import { shouldRemind } from '../lib/reminders.ts';
import { buildStamp, remoteBuild } from '../lib/version.ts';
import { IconBell, IconCalendar, IconChat, IconChart, IconFlame, IconGlove, IconHome, IconSearch, IconUser, IconUsers } from './Icons.tsx';

// Programs stays in the sidebar but not the phone tab bar: five tabs is the
// limit that still reads at a glance, and Programs is one tap from Home/Train.
// English keys, translated at render: evaluating t() here would freeze the
// labels at import time and leave them in the wrong language after a switch.
const NAV = [
  { key: 'home', label: 'Home', icon: IconHome },
  { key: 'train', label: 'Train', icon: IconGlove },
  { key: 'circle', label: 'Circle', icon: IconUsers },
  { key: 'programs', label: 'Programs', icon: IconCalendar, desktopOnly: true },
  { key: 'meals', label: 'Food', icon: IconFlame, desktopOnly: true },
  { key: 'progress', label: 'Progress', icon: IconChart },
  { key: 'profile', label: 'Profile', icon: IconUser },
];

const TAB_NAV = NAV.filter((item) => !item.desktopOnly);

// Two-letter codes keep the switcher narrow enough for the phone topbar.
const LANG_CODE: Record<Lang, string> = { en: 'EN', nb: 'NB', fa: 'فا' };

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
        title: t('New friend request'),
        body: t('{name} wants to join your Circle.', { name: notification.actorName || t('Someone') }),
        path: 'circle',
      };
    case 'friend_accepted':
      return {
        key: notification.id,
        title: t('Friend added'),
        body: t('{name} accepted your Circle request.', { name: notification.actorName || t('Someone') }),
        path: 'circle',
      };
    case 'crew_invite':
      return {
        key: notification.id,
        title: t('Crew invite'),
        body: t('{name} invited you to a crew.', { name: notification.actorName || t('Someone') }),
        path: 'circle',
      };
    case 'coach_invite':
      return {
        key: notification.id,
        title: t('Coach invite'),
        body: t('{name} invited you to coach a crew.', { name: notification.actorName || t('Someone') }),
        path: 'circle',
      };
    case 'pact':
      return {
        key: notification.id,
        title: t('Weekly pact'),
        body: t('The pact week closed. See how the crew did — a count, not a ranking.'),
        path: 'circle',
      };
    case 'class_rsvp':
      return {
        key: notification.id,
        title: t('Class plan shared'),
        body: t('{name} updated a class or gym plan.', { name: notification.actorName || t('A friend') }),
        path: 'week/calendar',
      };
    case 'class_reminder':
      return {
        key: notification.id,
        title: t('Class soon'),
        body: t('A class you said you are going to starts soon. Open the calendar for the time and place.'),
        path: 'week/calendar',
      };
    case 'digest':
      return {
        key: notification.id,
        title: t('Your morning Circle summary'),
        body: t('Alerts were held during quiet hours. Open Circle to catch up.'),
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

/**
 * Language picker: two-letter code on a button, three languages in a small
 * list. It sits in the phone topbar and in the desktop sidebar footer so the
 * choice is always one tap away, never buried in Profile.
 */
function LangPicker() {
  const { state, setSettings } = useStore();
  const active = state.settings.language ?? 'en';
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeLabel = LANG_OPTIONS.find((option) => option.value === active)?.label ?? 'English';

  return (
    <div className="lang-pick" ref={wrap}>
      <button
        type="button"
        className={`icon-btn lang-btn${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('Language: {name}', { name: activeLabel })}
        title={t('Language')}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="lang-code">{LANG_CODE[active]}</span>
      </button>
      {open && (
        <div className="lang-menu" role="listbox" aria-label={t('Language')}>
          {LANG_OPTIONS.map((option) => {
            const on = option.value === active;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={on}
                className={`lang-option${on ? ' is-on' : ''}`}
                lang={option.value}
                onClick={() => {
                  setSettings({ language: option.value });
                  setOpen(false);
                }}
              >
                <span>{option.label}</span>
                {on && (
                  <span className="lang-check" aria-hidden>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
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
  // The switcher lives here, so the shell itself has to re-render on a language
  // change instead of waiting for the next navigation.
  useT();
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
    const title = t('{title} soon', { title: calendarEventTitle(classReminder) });
    const body = classReminderBody(classReminder) || t('Your class is coming up.');
    showNotice({ key, title, body, path: 'week/calendar' });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, tag: key });
      } catch {
        /* the in-app notice already covers it */
      }
    }
  }, [classReminder, showNotice]);

  // The daily nudge is on-device: it fires while the app is open, respecting the
  // chosen days, the chosen time and whether a session is already logged.
  const reminder = state.reminder;
  useEffect(() => {
    if (!reminder?.enabled) return;
    const now = new Date(clock);
    if (!shouldRemind(reminder, state.sessions, now)) return;
    const key = `cornerwork.trainReminder.${dayKey(now)}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      /* storage blocked: the in-app notice still appears once */
    }
    const title = t('Your corner is waiting');
    const body = t('No session logged today. Even six rounds count.');
    showNotice({ key, title, body, path: 'train' });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, tag: key });
      } catch {
        /* the in-app notice already covers it */
      }
    }
  }, [clock, reminder, state.sessions, showNotice]);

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
      title: fresh.kind === 'crew' ? fresh.title : t('New message from {name}', { name: fresh.title }),
      body: fresh.lastMessage.body || t('Sent you a message.'),
      path: `chat/${fresh.id}`,
    });
  }, [configured, conversations, conversationsLoading, location.name, location.param, session, showNotice]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Wordmark />
          <span className="tiny muted">{t('Your corner, everywhere.')}</span>
        </div>
        <nav className="sidebar-nav" aria-label={t('Primary')}>
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(location, item.key);
            const count = item.key === 'circle' ? circleBadge : 0;
            const label = tr(item.label);
            return (
              <button
                key={item.key}
                type="button"
                className={`nav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
                aria-label={count ? t('{label}, {count} unread', { label, count }) : undefined}
              >
                <Icon size={20} />
                <span>{label}</span>
                {count > 0 && <span className="nav-badge">{count > 9 ? '9+' : count}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <LangPicker />
          <div className="sidebar-streak">
            <IconFlame size={18} />
            <div>
              <span className="display sidebar-streak-value">{stats.streak}</span>
              <span className="tiny muted">{t('day streak')}</span>
            </div>
          </div>
          <div className="sidebar-level">
            <span className="eyebrow">{t('Level {index} · {name}', { index: stats.level.index, name: stats.level.name })}</span>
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
            <span>{t('A newer CORNERWORK build is ready.')}</span>
            <span className="update-banner-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
                {t('Reload')}
              </button>
              <button
                type="button"
                className="text-link"
                onClick={() => setDismissedUpdate(true)}
              >
                {t('Later')}
              </button>
            </span>
          </div>
        )}
        <header className="topbar">
          <button type="button" className="topbar-brand" onClick={() => navigate('home')} aria-label={t('Cornerwork home')}>
            <Wordmark compact />
          </button>
          <div className="topbar-right">
            <LangPicker />
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Find anything')}
              title={t('Find anything')}
              onClick={() => navigate('find')}
            >
              <IconSearch size={19} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={messageUnread ? t('Messages, {count} unread', { count: messageUnread }) : t('Messages')}
              title={t('Messages')}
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
              aria-label={t('Dismiss notification')}
              onClick={hideNotice}
            >
              ×
            </button>
          </div>
        )}

        <nav className="bottomnav" aria-label={t('Primary')}>
          {TAB_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(location, item.key);
            const count = item.key === 'circle' ? circleBadge : 0;
            const label = tr(item.label);
            return (
              <button
                key={item.key}
                type="button"
                className={`bottomnav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
                aria-label={count ? t('{label}, {count} unread', { label, count }) : undefined}
              >
                <span className="bottomnav-icon">
                  <Icon size={21} />
                  {count > 0 && <span className="bottomnav-badge">{count > 9 ? '9+' : count}</span>}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
