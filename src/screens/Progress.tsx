import { useMemo, useState } from 'react';
import type { SessionType } from '../types';
import { ACHIEVEMENTS, computeStats } from '../lib/stats';
import { useStore } from '../lib/store';
import { addDays, clock, relativeDate, shortDate } from '../lib/format';
import { PageHead, ProgressBar, Ring, SectionHead, Stepper } from '../components/ui';
import { IconBolt, IconDumbbell, IconGlove, IconMobility, IconTarget, IconTimer } from '../components/Icons';

const TYPE_META: Record<SessionType, { label: string; icon: typeof IconGlove }> = {
  boxing: { label: 'Boxing', icon: IconGlove },
  shadowboxing: { label: 'Shadowboxing', icon: IconMobility },
  combinations: { label: 'Combinations', icon: IconTarget },
  conditioning: { label: 'Conditioning', icon: IconBolt },
  strength: { label: 'Strength', icon: IconDumbbell },
  recovery: { label: 'Recovery', icon: IconMobility },
};

export default function Progress({ navigate }: { navigate: (path: string) => void }) {
  const { state, setGoals } = useStore();
  const stats = useMemo(() => computeStats(state), [state]);
  const [showAll, setShowAll] = useState(false);

  const previous30 = useMemo(() => {
    const from = addDays(new Date(), -59);
    const to = addDays(new Date(), -29);
    return state.sessions
      .filter((s) => {
        const d = new Date(s.startedAt);
        return d >= from && d < to;
      })
      .reduce((n, s) => n + s.durationSec / 60, 0);
  }, [state.sessions]);

  const delta =
    previous30 > 2 ? Math.round(((stats.monthMinutes - previous30) / previous30) * 100) : null;
  const maxWeek = Math.max(10, ...stats.weekly.map((w) => w.minutes));
  const earned = new Set(
    ACHIEVEMENTS.filter((a) => a.earned(stats)).map((a) => a.id),
  );
  const boxingMonth = state.sessions.filter((s) => {
    const d = new Date(s.startedAt);
    return d >= addDays(new Date(), -29) && ['boxing', 'shadowboxing', 'combinations'].includes(s.type);
  }).length;
  const visibleSessions = showAll ? stats.sessions : stats.sessions.slice(0, 8);

  return (
    <div className="screen">
      <PageHead
        eyebrow="Progress"
        title="Proof of work."
        sub="Everything here comes from sessions you actually completed. No estimates, no invented numbers."
      />

      <section className="card level-card">
        <div className="level-row">
          <Ring progress={stats.level.progress} size={92} stroke={6}>
            <span className="display level-big">{stats.level.index}</span>
            <span className="tiny muted">LEVEL</span>
          </Ring>
          <div className="level-info">
            <span className="eyebrow">Current level</span>
            <p className="display level-name">{stats.level.name}</p>
            <p className="tiny muted">
              {stats.xp} XP{stats.level.next ? ` · ${stats.level.toNext} to next` : ' · top level'}
            </p>
            <ProgressBar value={Math.round(stats.level.progress * 100)} max={100} />
          </div>
        </div>
        <div className="insight-row">
          <span>
            <strong>{stats.monthSessions}</strong> sessions this month
          </span>
          <span>
            <strong>{boxingMonth}</strong> boxing sessions
          </span>
          {delta !== null && (
            <span className={delta >= 0 ? 'is-good' : 'is-warn-text'}>
              {delta >= 0 ? '+' : ''}
              {delta}% training time vs previous 30 days
            </span>
          )}
        </div>
      </section>

      <div className="stat-grid">
        <div className="stat-box">
          <span className="eyebrow">Total sessions</span>
          <span className="display stat-big">{stats.count}</span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">Training time</span>
          <span className="display stat-big">
            {Math.floor(stats.totalMinutes / 60)}
            <span className="stat-unit">h</span> {stats.totalMinutes % 60}
            <span className="stat-unit">m</span>
          </span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">Boxing rounds</span>
          <span className="display stat-big">{stats.totalRounds}</span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">Current streak</span>
          <span className="display stat-big">{stats.streak}</span>
        </div>
      </div>

      <section className="card">
        <SectionHead title="Weekly load" />
        <div className="chart" role="img" aria-label="Training minutes over the last eight weeks">
          {stats.weekly.map((w) => (
            <div key={w.start} className="chart-col">
              <span className="chart-value tiny">{w.minutes > 0 ? w.minutes : ''}</span>
              <div className="chart-track">
                <span className="chart-bar" style={{ height: `${Math.max(3, (w.minutes / maxWeek) * 100)}%` }} />
              </div>
              <span className="chart-label tiny muted">{w.label}</span>
            </div>
          ))}
        </div>
        <div className="goal-rows">
          <div className="goal-row">
            <span className="tiny muted">Weekly goal</span>
            <span className="small">
              {stats.weekMinutes} / {state.goals.weeklyMinutes} min
            </span>
          </div>
          <ProgressBar value={stats.weekMinutes} max={state.goals.weeklyMinutes} />
        </div>
      </section>

      <section className="card">
        <SectionHead title="Last 30 days" />
        <div className="heat" aria-label="Daily training over the last 30 days">
          {stats.last30.map((d) => (
            <span
              key={d.date}
              className={`heat-cell${d.minutes > 0 ? ' is-on' : ''}${d.minutes >= 40 ? ' is-hard' : ''}`}
              title={`${shortDate(d.date)} · ${d.minutes} min`}
            />
          ))}
        </div>
        <p className="tiny muted mt-12">
          {stats.last30.filter((d) => d.minutes > 0).length} training days in the last 30. Consistency compounds.
        </p>
      </section>

      <section className="card">
        <SectionHead title="Goals" />
        <Stepper
          label="Training days per week"
          value={state.goals.weeklyDays}
          onChange={(v) => setGoals({ weeklyDays: v })}
          min={1}
          max={7}
        />
        <div className="divider" />
        <Stepper
          label="Minutes per week"
          value={state.goals.weeklyMinutes}
          display={`${state.goals.weeklyMinutes}`}
          onChange={(v) => setGoals({ weeklyMinutes: v })}
          min={30}
          max={600}
          step={15}
        />
        <div className="divider" />
        <Stepper
          label="Boxing rounds per week"
          value={state.goals.weeklyRounds}
          display={`${state.goals.weeklyRounds}`}
          onChange={(v) => setGoals({ weeklyRounds: v })}
          min={3}
          max={120}
          step={3}
        />
        <p className="tiny muted mt-12">
          Goals are targets, not debts. If you are consistently missing them, lower the number before you add pressure.
        </p>
      </section>

      <section>
        <SectionHead title="Personal records" />
        <div className="pr-grid">
          <div className="pr">
            <span className="eyebrow">Longest session</span>
            <span className="display pr-value">{stats.prLongestMin} min</span>
          </div>
          <div className="pr">
            <span className="eyebrow">Most rounds</span>
            <span className="display pr-value">{stats.prRounds}</span>
          </div>
          <div className="pr">
            <span className="eyebrow">Best week</span>
            <span className="display pr-value">{stats.bestWeekMinutes} min</span>
          </div>
          <div className="pr">
            <span className="eyebrow">Longest streak</span>
            <span className="display pr-value">{stats.longestStreak} days</span>
          </div>
        </div>
      </section>

      <section>
        <SectionHead title={`Achievements · ${earned.size}/${ACHIEVEMENTS.length}`} />
        <div className="achievement-grid">
          {ACHIEVEMENTS.map((a) => {
            const isEarned = earned.has(a.id);
            return (
              <div key={a.id} className={`achievement${isEarned ? ' is-earned' : ''}`}>
                <span className="achievement-dot">
                  {isEarned ? <IconGlove size={16} /> : <IconTarget size={16} />}
                </span>
                <span className="achievement-name">{a.name}</span>
                <span className="tiny muted block">{a.description}</span>
                <span className="tiny achievement-tier">{a.tier}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHead title="Training history" />
        <div className="stack">
          {visibleSessions.map((s) => {
            const meta = TYPE_META[s.type] ?? TYPE_META.boxing;
            const Icon = meta.icon;
            return (
              <div key={s.id} className="history-row">
                <span className="train-icon sm">
                  <Icon size={18} />
                </span>
                <div className="history-main">
                  <div className="history-top">
                    <span className="mini-title">{s.title}</span>
                    <span className="tiny muted">{relativeDate(s.startedAt)}</span>
                  </div>
                  <span className="tiny muted block">
                    {meta.label} · {clock(s.durationSec)}
                    {s.rounds > 0 ? ` · ${s.rounds} ${s.rounds === 1 ? 'round' : 'rounds'}` : ''}
                  </span>
                  {s.exercises.length > 0 && (
                    <span className="tiny muted block history-exercises">
                      {s.exercises.slice(0, 4).join(' · ')}
                      {s.exercises.length > 4 ? ' …' : ''}
                    </span>
                  )}
                  {s.source === 'camera' ? (
                    <span className="tiny muted block">
                      Camera counted
                      {s.reps ? ` · ${s.reps} reps` : ''}
                      {s.punches ? ` · ${s.punches} punches` : ''}
                      {s.skipped ? ` · ${s.skipped} skipped` : ''}
                    </span>
                  ) : s.notes ? (
                    <span className="tiny history-note block">“{s.notes}”</span>
                  ) : null}
                </div>
              </div>
            );
          })}
          {!stats.sessions.length && (
            <div className="empty">
              <p className="display">No rounds logged yet.</p>
              <p className="small muted">Your first session will appear here the moment you finish it.</p>
              <button type="button" className="btn btn-primary" onClick={() => navigate('train')}>
                Go train
              </button>
            </div>
          )}
        </div>
        {stats.sessions.length > 8 && (
          <button type="button" className="btn btn-ghost btn-block mt-12" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show less' : `Show all ${stats.sessions.length} sessions`}
          </button>
        )}
      </section>

      <section className="card recovery-card">
        <span className="eyebrow">Recovery</span>
        <p className="small">
          <IconTimer size={15} /> Rest is where the adaptation happens. If you have trained hard for several days and
          feel flat, take the mobility day.
        </p>
        <button type="button" className="text-link" onClick={() => navigate('train')}>
          Open recovery flow →
        </button>
      </section>
    </div>
  );
}
