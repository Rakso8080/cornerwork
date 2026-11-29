import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { useSocial } from '../lib/social';
import { computeStats } from '../lib/stats';
import { makeRecoveryPlan, planMinutes, recommendedPlan } from '../lib/build';
import { programById, programDays } from '../data/programs';
import { launch } from '../lib/start';
import { dayKey, todayLabel } from '../lib/format';
import { ProgressBar, Ring, SectionHead } from '../components/ui';
import {
  IconArrowRight,
  IconBag,
  IconBolt,
  IconCalendar,
  IconCamera,
  IconDumbbell,
  IconFlame,
  IconGlove,
  IconPlay,
  IconSparkle,
  IconTimer,
  IconUsers,
} from '../components/Icons';

const QUICK = [
  { key: 'shadow', title: 'Shadowboxing', sub: 'Guided rounds', icon: IconGlove, to: 'boxing/shadow' },
  { key: 'bag', title: 'Heavy bag', sub: 'Rounds on the bag', icon: IconBag, to: 'boxing/bag' },
  { key: 'conditioning', title: 'Conditioning', sub: 'Intervals & circuits', icon: IconBolt, to: 'conditioning' },
  { key: 'strength', title: 'Strength', sub: 'Full body', icon: IconDumbbell, to: 'strength' },
  { key: 'custom', title: 'My workouts', sub: 'Built by you', icon: IconTimer, to: 'custom' },
  { key: 'camera', title: 'Camera coach', sub: 'Counts your reps', icon: IconCamera, to: 'camera' },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, addCheckin } = useStore();
  const { configured: circleConfigured, friends, incoming } = useSocial();
  const stats = useMemo(() => computeStats(state), [state]);
  const pick = useMemo(() => recommendedPlan(state), [state]);
  const program = state.program ? programById(state.program.id) : undefined;
  const programDayCount = program ? programDays(program).length : 0;
  const programDone = program
    ? new Set(
        state.sessions
          .filter((s) => s.programId === program.id && s.programDay)
          .map((s) => `${s.programId}:${s.programDay}`),
      ).size
    : 0;
  const today = dayKey();
  const checkin = state.checkins.find((c) => c.date === today);
  const minutes = planMinutes(pick.plan);
  const firstName = state.profile.name?.trim();
  const friendLabel = friends.length === 1 ? 'friend' : 'friends';
  const requestLabel = incoming.length === 1 ? 'request' : 'requests';
  const circleSubtitle =
    circleConfigured && friends.length
      ? `${friends.length} ${friendLabel}` +
        (incoming.length ? ` · ${incoming.length} ${requestLabel}` : ' · see their progress')
      : state.rivals.length
        ? `${state.rivals.length} saved ${state.rivals.length === 1 ? 'card' : 'cards'} · add a friend code for live progress`
        : "Add a friend by code and see each other's progress";

  const check = (energy: number, soreness: number, stress: number) => {
    addCheckin({ date: today, energy, soreness, stress });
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
          <span>
            <IconTimer size={15} /> {minutes} min
          </span>
          <span>
            <IconBolt size={15} /> {pick.plan.level}
          </span>
          <span>{pick.plan.focus}</span>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => launch(pick.plan, navigate)}>
            <IconPlay size={16} /> Start workout
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('train')}>
            Change
          </button>
        </div>
        <p className="hero-why">{pick.reason}</p>
      </section>

      <div className="stat-strip">
        <div className="stat-strip-item">
          <IconFlame size={17} />
          <span className="display">{stats.streak}</span>
          <span className="tiny muted">day streak</span>
        </div>
        <div className="stat-strip-item">
          <span className="display">{stats.weekMinutes}</span>
          <span className="tiny muted">min this week</span>
        </div>
        <div className="stat-strip-item">
          <span className="display">{stats.count}</span>
          <span className="tiny muted">sessions</span>
        </div>
        <div className="stat-strip-item">
          <span className="display">{stats.totalRounds}</span>
          <span className="tiny muted">rounds</span>
        </div>
      </div>

      <section className="card goal-card">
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
        <div className="goal-rows">
          <div className="goal-row">
            <span className="tiny muted">Minutes</span>
            <span className="small">
              {stats.weekMinutes} / {state.goals.weeklyMinutes}
            </span>
          </div>
          <div className="goal-row">
            <span className="tiny muted">Rounds</span>
            <span className="small">
              {stats.weekRounds} / {state.goals.weeklyRounds}
            </span>
          </div>
        </div>
      </section>

      <button type="button" className="card circle-strip" onClick={() => navigate('circle')}>
        <span className="circle-strip-icon">
          <IconUsers size={18} />
        </span>
        <span className="list-main">
          <span className="mini-title">Your circle</span>
          <span className="tiny muted block">{circleSubtitle}</span>
        </span>
        <IconArrowRight size={17} />
      </button>

      <button type="button" className="card week-strip" onClick={() => navigate('week')}>
        <span className="train-icon sm">
          <IconCalendar size={18} />
        </span>
        <span className="list-main">
          <span className="mini-title">{state.weekPlan ? 'This week is planned' : 'Plan your week'}</span>
          <span className="tiny muted block">
            {state.weekPlan
              ? `${state.weekPlan.schedule.filter((d) => d.type !== 'rest').length} sessions · ${state.weekPlan.minutes} min each · ${state.weekPlan.goal}`
              : 'Pick your days, time and goal; add classes and gym days'}
          </span>
        </span>
        <IconArrowRight size={17} />
      </button>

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

      <section>
        <SectionHead title="Your training plan" action="Programs" onAction={() => navigate('programs')} />
        {program ? (
          <div className="card plan-card">
            <div className="plan-top">
              <div>
                <span className="eyebrow">Active program</span>
                <h3 className="plan-name">{program.name}</h3>
              </div>
              <span className="chip chip-static">
                {programDone}/{programDayCount} days
              </span>
            </div>
            <ProgressBar value={programDone} max={programDayCount} />
            <p className="small muted plan-next">
              Next: <strong className="text">{programDays(program)[Math.min(programDone, programDayCount - 1)]?.title}</strong>
            </p>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate(`program/${program.id}`)}>
              Open plan <IconArrowRight size={16} />
            </button>
          </div>
        ) : (
          <button type="button" className="card plan-empty" onClick={() => navigate('programs')}>
            <span className="quick-icon">
              <IconGlove size={20} />
            </span>
            <span>
              <span className="plan-name">Start a structured plan</span>
              <span className="tiny muted block">4 weeks, one clear session at a time. Beginner to advanced.</span>
            </span>
            <IconArrowRight size={18} />
          </button>
        )}
      </section>

      <section className="card checkin-card">
        <div className="checkin-head">
          <div>
            <span className="eyebrow">Recovery check-in</span>
            <p className="small">
              {checkin
                ? 'Logged for today. The recommendation above took it into account.'
                : 'How do you feel right now? It changes today’s suggestion.'}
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
      </section>

      <section className="home-footer-note">
        <span className="eyebrow">Today&apos;s focus</span>
        <p className="small muted">
          Technique first, power second. Keep your hands up when you get tired — that is the rep that counts.
        </p>
      </section>
    </div>
  );
}
