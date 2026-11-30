import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { makeRecoveryPlan, planMinutes, recommendedPlan } from '../lib/build';
import { lightenPlan, readiness } from '../lib/readiness';
import { launch } from '../lib/start';
import { dayKey, todayLabel } from '../lib/format';
import type { CalendarEvent } from '../types';
import {
  calendarEventTitle,
  classMinutes,
  classSessionRecord,
  classWhenLabel,
  eventStartsAt,
  nextClassEvent,
  pendingClassCheckin,
  xpForClass,
} from '../lib/classes';
import { Chip, ProgressBar, Ring, SectionHead } from '../components/ui';
import {
  IconArrowRight,
  IconBag,
  IconBolt,
  IconChat,
  IconDumbbell,
  IconFlame,
  IconGlove,
  IconPlay,
  IconSparkle,
} from '../components/Icons';

const QUICK = [
  { key: 'shadow', title: 'Shadowboxing', sub: 'Guided rounds', icon: IconGlove, to: 'boxing/shadow' },
  { key: 'bag', title: 'Heavy bag', sub: 'Rounds on the bag', icon: IconBag, to: 'boxing/bag' },
  { key: 'strength', title: 'Strength', sub: 'Full body', icon: IconDumbbell, to: 'strength' },
  { key: 'conditioning', title: 'Conditioning', sub: 'Intervals & circuits', icon: IconBolt, to: 'conditioning' },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, addCheckin, logSession, updateCalendarEvent } = useStore();
  const social = useSocial();
  const { conversations } = social;
  const stats = useMemo(() => computeStats(state), [state]);
  const pick = useMemo(() => recommendedPlan(state), [state]);
  const today = dayKey();
  const checkin = state.checkins.find((c) => c.date === today);
  const minutes = planMinutes(pick.plan);
  const ready = readiness(state);
  const firstName = state.profile.name?.trim();
  const unreadChats = conversations.filter((conversation) => conversation.unread > 0);
  const messageUnread = unreadChats.reduce((total, conversation) => total + conversation.unread, 0);
  const latestChat = [...unreadChats].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )[0];

  const check = (energy: number, soreness: number, stress: number) => {
    addCheckin({ date: today, energy, soreness, stress });
  };

  const pending = useMemo(() => pendingClassCheckin(state.calendar), [state.calendar]);
  const next = useMemo(() => nextClassEvent(state.calendar), [state.calendar]);
  const [classNotice, setClassNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const shareClass = (event: CalendarEvent, status: 'going' | 'not-going', attended: boolean) => {
    if (!social.configured || !social.session || event.shared === false) {
      if (social.configured && social.session && event.shared === false) void social.clearClassPlan(event.id);
      return;
    }
    const start = eventStartsAt(event) ?? new Date();
    void social.setClassPlan({
      key: event.id,
      title: calendarEventTitle(event),
      kind: event.type === 'gym' ? 'gym' : 'class',
      startsAt: start.toISOString(),
      location: event.location,
      status,
      attended,
      reminderMin: event.reminderMin,
    });
  };

  const markAttended = (event: CalendarEvent) => {
    if (event.attendedAt) return;
    const record = classSessionRecord(event, state.profile.experience);
    const xp = xpForClass(classMinutes(event));
    const attendedAt = new Date().toISOString();
    const calendar = state.calendar.map((entry) =>
      entry.id === event.id
        ? { ...entry, attendedAt, rsvp: 'going' as const, xpEarned: xp, sessionId: record.id }
        : entry,
    );
    const before = computeStats(state);
    const after = computeStats({ ...state, sessions: [record, ...state.sessions], calendar });
    logSession(record);
    updateCalendarEvent(event.id, { attendedAt, rsvp: 'going', xpEarned: xp, sessionId: record.id });
    setClassNotice({
      tone: 'ok',
      text:
        after.level.index > before.level.index
          ? `Checked in · +${xp} XP · Level up: ${after.level.name}`
          : `Checked in · +${xp} XP. It counts as a session now.`,
    });
    shareClass(event, 'going', true);
  };

  const dismissClass = (event: CalendarEvent) => {
    updateCalendarEvent(event.id, { checkinDismissed: true });
    setClassNotice({ tone: 'ok', text: 'No problem. It stays on the calendar, just without a check-in.' });
  };

  const answerClass = (event: CalendarEvent, status: 'going' | 'not-going') => {
    updateCalendarEvent(event.id, { rsvp: status });
    shareClass(event, status, Boolean(event.attendedAt));
  };

  return (
    <div className="screen home">
      <header className="home-greet">
        <div>
          <span className="eyebrow">{todayLabel()}</span>
          <h1 className="display home-title">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}.
          </h1>
          <p className="muted small">Your corner is ready. Let&apos;s get to work.</p>
        </div>
        <button type="button" className="level-ring" onClick={() => navigate('progress')} aria-label="View progress">
          <Ring progress={stats.level.progress} size={70} stroke={5}>
            <span className="display ring-level">{stats.level.index}</span>
            <span className="tiny muted">LVL</span>
          </Ring>
        </button>
      </header>

      <section className="hero">
        <span className="hero-glow" aria-hidden />
        <div className="hero-top">
          <span className="eyebrow accent-text">{pick.kicker}</span>
          <span className="hero-badge">
            <IconSparkle size={13} /> Picked for you
          </span>
        </div>
        <h2 className="display hero-title">{pick.plan.title}</h2>
        <p className="hero-sub">{pick.plan.summary}</p>
        <div className="hero-meta">
          <span>{minutes} min</span>
          <span>
            <IconBolt size={15} /> {pick.plan.level}
          </span>
          <span>{pick.plan.focus}</span>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => launch(pick.plan, navigate)}>
            <IconPlay size={16} /> Start workout
          </button>
          {ready.tone === 'steady' && ready.hasCheckin && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => launch(lightenPlan(pick.plan), navigate)}
            >
              Start lighter
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => navigate('train')}>
            Change
          </button>
        </div>
        <p className="hero-why">{pick.reason}</p>
        <p className={`tiny ${ready.tone === 'light' ? 'accent-text' : 'muted'}`}>
          {ready.label} · {ready.note}
        </p>
      </section>

      {pending ? (
        <section className="card home-class-card">
          <span className="eyebrow accent-text">Did you make it?</span>
          <p className="display home-class-title">{calendarEventTitle(pending)}</p>
          <p className="small muted">
            {classWhenLabel(pending)}
            {pending.location ? ` · ${pending.location}` : ''}
          </p>
          <div className="home-class-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => markAttended(pending)}>
              I was there · +{xpForClass(classMinutes(pending))} XP
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => dismissClass(pending)}>
              Not this time
            </button>
            <button type="button" className="text-link" onClick={() => navigate('week/calendar')}>
              My calendar
            </button>
          </div>
          <p className="tiny muted">Checking in adds it to your sessions, streak and XP.</p>
        </section>
      ) : next ? (
        <section className="card home-class-card">
          <div className="home-class-top">
            <div>
              <span className="eyebrow accent-text">
                {next.type === 'gym' ? 'Next gym' : 'Next class'} · {classWhenLabel(next)}
              </span>
              <p className="display home-class-title">{calendarEventTitle(next)}</p>
              <p className="tiny muted">
                {[next.location, next.coach ? `Coach ${next.coach}` : ''].filter(Boolean).join(' · ') || 'No place set'}
              </p>
            </div>
            <button type="button" className="text-link" onClick={() => navigate('week/calendar')}>
              Calendar
            </button>
          </div>
          <div className="chip-wrap mt-12">
            <Chip active={next.rsvp === 'going'} onClick={() => answerClass(next, 'going')}>
              I&apos;m going
            </Chip>
            <Chip active={next.rsvp === 'not-going'} onClick={() => answerClass(next, 'not-going')}>
              I&apos;m not coming
            </Chip>
          </div>
        </section>
      ) : null}

      {classNotice && (
        <p className={classNotice.tone === 'ok' ? 'notice' : 'form-error'} role="status">
          {classNotice.text}
        </p>
      )}

      {latestChat && (
        <section>
          <button type="button" className="list-card" onClick={() => navigate(`chat/${latestChat.id}`)}>
            <span className="train-icon sm">
              <IconChat size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">Messages · {messageUnread} unread</span>
              <span className="tiny muted block">
                {latestChat.title}
                {latestChat.lastMessage ? `: ${latestChat.lastMessage.body}` : ''}
              </span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </section>
      )}

      <section>
        <SectionHead title="Quick start" action="All training" onAction={() => navigate('train')} />
        <div className="quick-grid">
          {QUICK.map((q) => {
            const Icon = q.icon;
            return (
              <button key={q.key} type="button" className="quick" onClick={() => navigate(q.to)}>
                <span className="quick-icon">
                  <Icon size={20} />
                </span>
                <span className="quick-title">{q.title}</span>
                <span className="quick-sub">{q.sub}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card today-card">
        <div className="today-goal">
          <div className="goal-head">
            <div>
              <span className="eyebrow">Weekly goal</span>
              <p className="goal-title display">
                {stats.weekDays}/{state.goals.weeklyDays} training days
              </p>
            </div>
            <span className="goal-pct display">
              {Math.min(100, Math.round((stats.weekDays / Math.max(1, state.goals.weeklyDays)) * 100))}%
            </span>
          </div>
          <ProgressBar value={stats.weekDays} max={state.goals.weeklyDays} />
          <div className="today-stats">
            <span>
              <span className="display">{stats.streak}</span>
              <span className="tiny muted">streak</span>
            </span>
            <span>
              <span className="display">
                {stats.weekMinutes}
                <em>/{state.goals.weeklyMinutes}</em>
              </span>
              <span className="tiny muted">min</span>
            </span>
            <span>
              <span className="display">
                {stats.weekRounds}
                <em>/{state.goals.weeklyRounds}</em>
              </span>
              <span className="tiny muted">rounds</span>
            </span>
            <span>
              <span className="display">{stats.count}</span>
              <span className="tiny muted">sessions</span>
            </span>
          </div>
        </div>

        <div className="today-recovery">
          <div className="checkin-head">
            <div>
              <span className="eyebrow">Recovery check-in</span>
              <p className="small">
                {checkin
                  ? 'Logged for today. The pick above took it into account.'
                  : 'How do you feel right now? It changes today’s pick.'}
              </p>
            </div>
            <IconFlame size={18} />
          </div>
          <div className="checkin-options">
            <button
              type="button"
              className={`chip${checkin && checkin.energy >= 4 ? ' is-on' : ''}`}
              onClick={() => check(5, 1, 2)}
            >
              Fresh
            </button>
            <button
              type="button"
              className={`chip${checkin && checkin.energy === 3 ? ' is-on' : ''}`}
              onClick={() => check(3, 3, 3)}
            >
              Normal
            </button>
            <button
              type="button"
              className={`chip${checkin && checkin.soreness >= 4 ? ' is-on' : ''}`}
              onClick={() => check(1, 5, 5)}
            >
              Wrecked
            </button>
          </div>
          {checkin && (checkin.soreness >= 4 || checkin.energy <= 2) && (
            <button type="button" className="text-link" onClick={() => launch(makeRecoveryPlan(), navigate)}>
              Start the recovery flow instead →
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
