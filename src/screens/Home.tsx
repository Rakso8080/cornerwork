import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store.tsx';
import { useSocial } from '../lib/social.tsx';
import { computeStats, weekDots } from '../lib/stats.ts';
import { makeRecoveryPlan, planMinutes, recommendedPlan } from '../lib/build.ts';
import { lightenPlan, readiness } from '../lib/readiness.ts';
import { launch } from '../lib/start.ts';
import { dayKey, todayLabel } from '../lib/format.ts';
import { localeFor, t, tr, useT } from '../lib/i18n.ts';
import type { CalendarEvent, FriendClassPlan } from '../types.ts';
import {
  calendarEventTitle,
  classMinutes,
  classSessionRecord,
  classWhenLabel,
  currentTrainingStatus,
  eventStartsAt,
  friendsAt,
  nextClassEvent,
  pendingClassCheckin,
  xpForClass,
} from '../lib/classes.ts';
import { dayTotals, targetsFor, weightInUnit } from '../lib/nutrition.ts';
import { lastRepeatable, repeatPlan } from '../lib/repeat.ts';
import { presenceStatusLabel } from '../lib/socialMaps.ts';
import { friendsTrainingNow } from '../lib/presenceSync.ts';
import Avatar from './circle/Avatar.tsx';
import { Chip, ProgressBar, Ring, SectionHead } from '../components/ui.tsx';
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
} from '../components/Icons.tsx';

const QUICK = [
  { key: 'shadow', title: 'Shadowboxing', sub: 'Guided rounds', icon: IconGlove, to: 'boxing/shadow' },
  { key: 'bag', title: 'Heavy bag', sub: 'Rounds on the bag', icon: IconBag, to: 'boxing/bag' },
  { key: 'strength', title: 'Strength', sub: 'Full body', icon: IconDumbbell, to: 'strength' },
  { key: 'conditioning', title: 'Conditioning', sub: 'Intervals & circuits', icon: IconBolt, to: 'conditioning' },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return t('Good morning');
  if (hour < 17) return t('Good afternoon');
  return t('Good evening');
}

export default function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, addCheckin, logSession, updateCalendarEvent, setSettings } = useStore();
  useT();
  const social = useSocial();
  const { conversations } = social;
  const stats = useMemo(() => computeStats(state), [state]);
  const pick = useMemo(() => recommendedPlan(state), [state]);
  const today = dayKey();
  const checkin = state.checkins.find((c) => c.date === today);
  const minutes = planMinutes(pick.plan);
  const ready = readiness(state);
  const firstName = state.profile.name?.trim();
  const food = dayTotals(state.meals, today);
  const foodTarget = targetsFor(state.nutrition);
  const foodLeft = foodTarget.kcal - food.kcal;
  const unreadChats = conversations.filter((conversation) => conversation.unread > 0);
  const messageUnread = unreadChats.reduce((total, conversation) => total + conversation.unread, 0);
  // The newest conversation, read or not — a read reply should not make the card vanish.
  const latestChat = [...conversations].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )[0];

  const check = (energy: number, soreness: number, stress: number) => {
    addCheckin({ date: today, energy, soreness, stress });
  };

  const pending = useMemo(() => pendingClassCheckin(state.calendar), [state.calendar]);
  const live = useMemo(() => currentTrainingStatus(state.calendar), [state.calendar]);
  // Friends who published a training status that has not run out yet.
  const friendNow = useMemo(
    () => friendsTrainingNow(social.friends, social.gymPresence),
    [social.friends, social.gymPresence],
  );
  const next = useMemo(() => nextClassEvent(state.calendar), [state.calendar]);
  const [friendPlans, setFriendPlans] = useState<FriendClassPlan[]>([]);
  const nextFriends = useMemo(() => (next ? friendsAt(next, friendPlans) : []), [next, friendPlans]);

  useEffect(() => {
    if (!social.configured || !social.session) {
      setFriendPlans([]);
      return;
    }
    let cancelled = false;
    void social
      .loadFriendClassPlans()
      .then((plans) => {
        if (!cancelled) setFriendPlans(plans);
      })
      .catch(() => {
        /* friends are a bonus, never a blocker */
      });
    return () => {
      cancelled = true;
    };
    // Refreshing with the signed-in person is enough for a Home card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [social.configured, social.session?.user.id]);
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
          ? t('Checked in · +{xp} XP · Level up: {level}', { xp, level: after.level.name })
          : t('Checked in · +{xp} XP. It counts as a session now.', { xp }),
    });
    shareClass(event, 'going', true);
  };

  const dismissClass = (event: CalendarEvent) => {
    updateCalendarEvent(event.id, { checkinDismissed: true });
    setClassNotice({ tone: 'ok', text: t('No problem. It stays on the calendar, just without a check-in.') });
  };

  const answerClass = (event: CalendarEvent, status: 'going' | 'not-going') => {
    updateCalendarEvent(event.id, { rsvp: status });
    shareClass(event, status, Boolean(event.attendedAt));
  };

  const cards = state.settings.homeCards ?? [];
  const weightUnit = state.settings.weightUnit ?? 'kg';
  const repeatable = useMemo(() => lastRepeatable(state.sessions), [state.sessions]);
  const repeatablePlan = useMemo(() => (repeatable ? repeatPlan(repeatable) : null), [repeatable]);
  const week = useMemo(() => weekDots(state.sessions), [state.sessions]);

  return (
    <div className="screen home">
      <header className="home-greet">
        <div>
          <span className="eyebrow">{todayLabel()}</span>
          <h1 className="display home-title">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}.
          </h1>
          <p className="muted small">{t('Your corner is ready. Let’s get to work.')}</p>
        </div>
        <button type="button" className="level-ring" onClick={() => navigate('progress')} aria-label={t('View progress')}>
          <Ring progress={stats.level.progress} size={70} stroke={5}>
            <span className="display ring-level">{stats.level.index}</span>
            <span className="tiny muted">{t('LVL')}</span>
          </Ring>
        </button>
      </header>

      <section className="hero">
        <span className="hero-glow" aria-hidden />
        <div className="hero-top">
          <span className="eyebrow accent-text">
            {tr(pick.kicker).replace(' · DAY ', ` · ${tr('DAY')} `)}
          </span>
          <span className="hero-badge">
            <IconSparkle size={13} /> {t('Picked for you')}
          </span>
        </div>
        <h2 className="display hero-title">{pick.plan.title}</h2>
        <p className="hero-sub">{pick.plan.summary}</p>
        <div className="hero-meta">
          <span>
            {t('{count} min', { count: minutes })}
          </span>
          <span>
            <IconBolt size={15} /> {pick.plan.level}
          </span>
          <span>{pick.plan.focus}</span>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => launch(pick.plan, navigate)}>
            <IconPlay size={16} /> {t('Start workout')}
          </button>
          {ready.tone === 'steady' && ready.hasCheckin && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => launch(lightenPlan(pick.plan), navigate)}
            >
              {t('Start lighter')}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => navigate('train')}>
            {t('Change')}
          </button>
        </div>
        <p className="hero-why">{pick.reason}</p>
        <p className={`tiny ${ready.tone === 'light' ? 'accent-text' : 'muted'}`}>
          {ready.label} · {ready.note}
        </p>
      </section>

      {repeatable && repeatablePlan && (
        <section className="card repeat-card">
          <div className="repeat-top">
            <div>
              <span className="eyebrow">{t('Repeat last workout')}</span>
              <p className="display repeat-title">{tr(repeatable.title)}</p>
              <p className="tiny muted">
                {t('{count} rounds', { count: repeatablePlan.rounds })} ·{' '}
                {t('{count} min', { count: Math.max(1, Math.round(repeatable.durationSec / 60)) })}
                {repeatable.workWeightKg
                  ? ` · ${t('Working weight: {weight} {unit}', {
                      weight: weightInUnit(repeatable.workWeightKg, weightUnit),
                      unit: weightUnit,
                    })}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => launch(repeatablePlan, navigate)}
            >
              <IconPlay size={15} /> {t('Repeat last')}
            </button>
          </div>
        </section>
      )}

      {cards.includes('classes') && (pending ? (
        <section className="card home-class-card">
          <span className="eyebrow accent-text">{t('Did you make it?')}</span>
          <p className="display home-class-title">{calendarEventTitle(pending)}</p>
          <p className="small muted">
            {classWhenLabel(pending)}
            {pending.location ? ` · ${pending.location}` : ''}
          </p>
          <div className="home-class-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => markAttended(pending)}>
              {t('I was there · +{xp} XP', { xp: xpForClass(classMinutes(pending)) })}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => dismissClass(pending)}>
              {t('Not this time')}
            </button>
            <button type="button" className="text-link" onClick={() => navigate('week/calendar')}>
              {t('My calendar')}
            </button>
          </div>
          <p className="tiny muted">{t('Checking in adds it to your sessions, streak and XP.')}</p>
        </section>
      ) : next ? (
        <section className="card home-class-card">
          <div className="home-class-top">
            <div>
              <span className="eyebrow accent-text">
                {next.type === 'gym' ? t('Next gym') : t('Next class')} · {classWhenLabel(next)}
              </span>
              <p className="display home-class-title">{calendarEventTitle(next)}</p>
              <p className="tiny muted">
                {[next.location, next.coach ? t('Coach {name}', { name: next.coach }) : ''].filter(Boolean).join(' · ') ||
                  t('No place set')}
              </p>
            </div>
            <button type="button" className="text-link" onClick={() => navigate('week/calendar')}>
              {t('Calendar')}
            </button>
          </div>
          <div className="chip-wrap mt-12">
            <Chip active={next.rsvp === 'going'} onClick={() => answerClass(next, 'going')}>
              {t('I’m going')}
            </Chip>
            <Chip active={next.rsvp === 'not-going'} onClick={() => answerClass(next, 'not-going')}>
              {t('I’m not coming')}
            </Chip>
          </div>
          {nextFriends.length > 0 && (
            <p className="tiny accent-text mt-8">
              {t('{names} going too.', { names: nextFriends.map((friend) => friend.name).join(', ') })}
            </p>
          )}
        </section>
      ) : null)}

      {classNotice && (
        <p className={classNotice.tone === 'ok' ? 'notice' : 'form-error'} role="status">
          {classNotice.text}
        </p>
      )}

      {live && !state.settings.shareTrainingStatus && social.configured && social.session && (
        <p className="tiny muted">
          {t('You are in {status} right now.', { status: live.label })}{' '}
          <button type="button" className="text-link" onClick={() => setSettings({ shareTrainingStatus: true })}>
            {t('Share it with the Circle')}
          </button>
        </p>
      )}

      {friendNow.length > 0 && (
        <section className="card">
          <SectionHead title={t('Training now')} />
          <div className="presence-list">
            {friendNow.map(({ entry, friend }) => (
              <div className="presence-row" key={entry.userId}>
                <Avatar name={friend.name} avatar={friend.avatar} size={32} />
                <span className="list-main">
                  <span className="mini-title">{friend.name}</span>
                  <span className="tiny muted block">{presenceStatusLabel(entry)}</span>
                </span>
                <span className="tiny muted">
                  {new Date(entry.until).toLocaleTimeString(localeFor(), { hour: 'numeric', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {cards.includes('chat') && latestChat && (
        <section>
          <button type="button" className="list-card" onClick={() => navigate(`chat/${latestChat.id}`)}>
            <span className="train-icon sm">
              <IconChat size={18} />
            </span>
            <span className="list-main">
              <span className="mini-title">
                {messageUnread > 0 ? t('Messages · {count} unread', { count: messageUnread }) : t('Messages')}
              </span>
              <span className="tiny muted block">
                {latestChat.title}
                {latestChat.lastMessage ? `: ${latestChat.lastMessage.body}` : ''}
              </span>
            </span>
            <IconArrowRight size={16} />
          </button>
        </section>
      )}

      {cards.includes('quick') && (
      <section>
        <SectionHead title={t('Quick start')} action={t('All training')} onAction={() => navigate('train')} />
        <div className="quick-grid">
          {QUICK.map((q) => {
            const Icon = q.icon;
            return (
              <button key={q.key} type="button" className="quick" onClick={() => navigate(q.to)}>
                <span className="quick-icon">
                  <Icon size={20} />
                </span>
                <span className="quick-title">{tr(q.title)}</span>
                <span className="quick-sub">{tr(q.sub)}</span>
              </button>
            );
          })}
        </div>
      </section>
      )}

      {cards.includes('food') && (
      <section className="card">
        <SectionHead title={t('Food today')} action={t('Open food log')} onAction={() => navigate('meals')} />
        <div className="insight-row">
          <span>
            <strong>{food.kcal}</strong> {t('of {target} kcal', { target: foodTarget.kcal })}
          </span>
          <span className={foodLeft >= 0 ? 'is-good' : 'is-warn-text'}>
            <strong>{Math.abs(foodLeft)}</strong> {foodLeft >= 0 ? t('kcal left') : t('kcal over')}
          </span>
          <span>
            <strong>{food.protein} g</strong> {t('protein')}
          </span>
        </div>
        <ProgressBar value={food.kcal} max={foodTarget.kcal} />
        <button type="button" className="btn btn-ghost btn-block mt-12" onClick={() => navigate('meals')}>
          <IconFlame size={15} /> {t('Log a meal')}
        </button>
      </section>
      )}

      <section className="card today-card">
        <div className="today-goal">
          <div className="goal-head">
            <div>
              <span className="eyebrow">{t('Weekly goal')}</span>
              <p className="goal-title display">
                {t('{days}/{target} training days', { days: stats.weekDays, target: state.goals.weeklyDays })}
              </p>
            </div>
            <span className="goal-pct display">
              {Math.min(100, Math.round((stats.weekDays / Math.max(1, state.goals.weeklyDays)) * 100))}%
            </span>
          </div>
          <ProgressBar value={stats.weekDays} max={state.goals.weeklyDays} />
          <div className="week-dots" aria-label={t('This week')}>
            {week.map((day) => (
              <span
                key={day.date}
                className={`week-dot${day.trained ? ' is-on' : ''}${day.today ? ' is-today' : ''}`}
              >
                <span className="week-dot-day tiny muted">
                  {new Date(`${day.date}T12:00:00`).toLocaleDateString(localeFor(), { weekday: 'narrow' })}
                </span>
                <span className="week-dot-mark" aria-hidden />
              </span>
            ))}
          </div>
          <div className="today-stats">
            <span>
              <span className="display">{stats.streak}</span>
              <span className="tiny muted">{t('streak')}</span>
            </span>
            <span>
              <span className="display">
                {stats.weekMinutes}
                <em>/{state.goals.weeklyMinutes}</em>
              </span>
              <span className="tiny muted">{t('min')}</span>
            </span>
            <span>
              <span className="display">
                {stats.weekRounds}
                <em>/{state.goals.weeklyRounds}</em>
              </span>
              <span className="tiny muted">{t('rounds')}</span>
            </span>
            <span>
              <span className="display">{stats.count}</span>
              <span className="tiny muted">{t('sessions')}</span>
            </span>
          </div>
        </div>

        <div className="today-recovery">
          <div className="checkin-head">
            <div>
              <span className="eyebrow">{t('Recovery check-in')}</span>
              <p className="small">
                {checkin
                  ? t('Logged for today. The pick above took it into account.')
                  : t('How do you feel right now? It changes today’s pick.')}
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
              {t('Fresh')}
            </button>
            <button
              type="button"
              className={`chip${checkin && checkin.energy === 3 ? ' is-on' : ''}`}
              onClick={() => check(3, 3, 3)}
            >
              {t('Normal')}
            </button>
            <button
              type="button"
              className={`chip${checkin && checkin.soreness >= 4 ? ' is-on' : ''}`}
              onClick={() => check(1, 5, 5)}
            >
              {t('Wrecked')}
            </button>
          </div>
          {checkin && (checkin.soreness >= 4 || checkin.energy <= 2) && (
            <button type="button" className="text-link" onClick={() => launch(makeRecoveryPlan(), navigate)}>
              {t('Start the recovery flow instead →')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
