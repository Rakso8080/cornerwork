import type { ReactNode } from 'react';
import type { Location } from '../lib/router';
import { useStore } from '../lib/store';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { IconBell, IconCalendar, IconChart, IconFlame, IconGlove, IconHome, IconUser } from './Icons';

const NAV = [
  { key: 'home', label: 'Home', icon: IconHome },
  { key: 'train', label: 'Train', icon: IconGlove },
  { key: 'programs', label: 'Programs', icon: IconCalendar },
  { key: 'progress', label: 'Progress', icon: IconChart },
  { key: 'profile', label: 'Profile', icon: IconUser },
];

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
  const { configured, session, unread, conversations, notifications, crewInvites } = useSocial();
  const stats = computeStats(state);
  const requestUnread = notifications.filter(
    (notification) => !notification.read && (notification.type === 'friend_request' || notification.type === 'crew_invite' || notification.type === 'coach_invite'),
  ).length;
  const messageUnread = conversations.reduce((sum, conversation) => sum + conversation.unread, 0);
  const badge = Math.max(unread, requestUnread + messageUnread + crewInvites.length);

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
            return (
              <button
                key={item.key}
                type="button"
                className={`nav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={20} />
                <span>{item.label}</span>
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
        <header className="topbar">
          <button type="button" className="topbar-brand" onClick={() => navigate('home')} aria-label="Cornerwork home">
            <Wordmark compact />
          </button>
          <div className="topbar-right">
            <span className="streak-pill">
              <IconFlame size={15} />
              {stats.streak}
            </span>
            {configured && session && (
              <button
                type="button"
                className="icon-btn topbar-notify"
                aria-label={badge ? `Circle, ${badge} unread` : 'Circle'}
                onClick={() => navigate('circle')}
              >
                <IconBell size={19} />
                {badge > 0 && <span className="notify-dot">{badge > 9 ? '9+' : badge}</span>}
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Profile" onClick={() => navigate('profile')}>
              <IconUser size={19} />
            </button>
          </div>
        </header>

        <main className="page">{children}</main>

        <nav className="bottomnav" aria-label="Primary">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(location, item.key);
            return (
              <button
                key={item.key}
                type="button"
                className={`bottomnav-item${active ? ' is-on' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={21} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
