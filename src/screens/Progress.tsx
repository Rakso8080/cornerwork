import { useMemo, useState } from 'react';
import type { LoggedSet, SessionRecord, SessionType } from '../types';
import {
  ACHIEVEMENTS,
  bestLifts,
  computeStats,
  strengthVolume,
  weeklySetsByCategory,
  type BestLift,
} from '../lib/stats';
import { useStore } from '../lib/store';
import { attendanceInsight } from '../lib/classes';
import { addDays, clock, relativeDate, shortDate, startOfWeek } from '../lib/format';
import { Chip, Modal, PageHead, ProgressBar, Ring, SectionHead, Segmented, Stepper } from '../components/ui';
import { IconBolt, IconDumbbell, IconGlove, IconMobility, IconTarget, IconTimer } from '../components/Icons';
import LiftProgress from '../components/LiftProgress';

const TYPE_META: Record<SessionType, { label: string; icon: typeof IconGlove }> = {
  boxing: { label: 'Boxing', icon: IconGlove },
  shadowboxing: { label: 'Shadowboxing', icon: IconMobility },
  combinations: { label: 'Combinations', icon: IconTarget },
  conditioning: { label: 'Conditioning', icon: IconBolt },
  strength: { label: 'Strength', icon: IconDumbbell },
  recovery: { label: 'Recovery', icon: IconMobility },
};

const MIX_TYPES: SessionType[] = ['boxing', 'shadowboxing', 'combinations', 'conditioning', 'strength', 'recovery'];

const PROGRESS_TABS = ['Overview', 'Strength', 'History'] as const;
type ProgressTab = (typeof PROGRESS_TABS)[number];

function describeLoggedSet(set: LoggedSet): string {
  if (set.skipped) return 'skipped';
  const work = set.reps !== undefined ? `${set.reps}` : set.seconds !== undefined ? `${set.seconds}s` : '';
  if (set.weight) return work ? `${set.weight} ${set.unit} × ${work}` : `${set.weight} ${set.unit}`;
  if (!work) return 'bodyweight';
  return set.reps !== undefined ? `${work} reps` : work;
}

function groupLoggedSets(sets: LoggedSet[]): { name: string; sets: LoggedSet[] }[] {
  const groups: { name: string; sets: LoggedSet[] }[] = [];
  for (const set of sets) {
    const group = groups.find((item) => item.name === set.name);
    if (group) group.sets.push(set);
    else groups.push({ name: set.name, sets: [set] });
  }
  return groups;
}

export default function Progress({
  navigate,
  initialTab,
}: {
  navigate: (path: string) => void;
  initialTab?: string;
}) {
  const { state, setGoals, update } = useStore();
  const stats = useMemo(() => computeStats(state), [state]);
  const [recapStatus, setRecapStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const weekRecap = useMemo(() => {
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const week = state.sessions.filter((session) => new Date(session.startedAt).getTime() >= since);
    return {
      sessions: week.length,
      minutes: Math.round(week.reduce((sum, session) => sum + session.durationSec, 0) / 60),
      rounds: week.reduce((sum, session) => sum + session.rounds, 0),
    };
  }, [state.sessions]);

  const classInsight = useMemo(() => attendanceInsight(state.calendar), [state.calendar]);

  const recapText = [
    `Last 7 days: ${weekRecap.sessions} sessions · ${weekRecap.minutes} min · ${weekRecap.rounds} rounds`,
    `Goal: ${state.goals.weeklyDays} days and ${state.goals.weeklyMinutes} min a week`,
    `Level ${stats.level.index} · ${stats.count} sessions logged`,
  ].join('\n');

  const copyRecap = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(recapText);
      copied = true;
    } catch {
      copied = false;
    }
    if (!copied) {
      // Some browsers block the async clipboard without a fresh user gesture;
      // the old selection-based copy still goes through.
      try {
        const area = document.createElement('textarea');
        area.value = recapText;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        copied = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        copied = false;
      }
    }
    setRecapStatus(copied ? 'copied' : 'failed');
    window.setTimeout(() => setRecapStatus('idle'), 4000);
  };
  const [showAll, setShowAll] = useState(false);
  const [detail, setDetail] = useState<SessionRecord | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [liftDetail, setLiftDetail] = useState<BestLift | null>(null);
  const [showAllLifts, setShowAllLifts] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'All' | SessionType>('All');
  const [tab, setTab] = useState<ProgressTab>(
    initialTab === 'strength' ? 'Strength' : initialTab === 'history' ? 'History' : 'Overview',
  );

  const openSession = (session: SessionRecord) => {
    setDetail(session);
    setNoteDraft(session.notes ?? '');
  };

  const saveNote = () => {
    if (!detail) return;
    const note = noteDraft.trim();
    update({
      sessions: state.sessions.map((s) => (s.id === detail.id ? { ...s, notes: note || undefined } : s)),
    });
    setDetail(null);
  };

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
  const volume = useMemo(() => strengthVolume(state.sessions, startOfWeek()), [state.sessions]);
  const lifts = useMemo(() => bestLifts(state.sessions, 100), [state.sessions]);
  const weeklySets = useMemo(() => weeklySetsByCategory(state.sessions, startOfWeek()), [state.sessions]);
  const trainedTypes = MIX_TYPES.filter((type) => (stats.byType[type] ?? 0) > 0);
  const filteredSessions =
    historyFilter === 'All' ? stats.sessions : stats.sessions.filter((s) => s.type === historyFilter);
  const visibleSessions = showAll ? filteredSessions : filteredSessions.slice(0, 8);
  const visibleLifts = showAllLifts ? lifts : lifts.slice(0, 6);
  const historyLabel = historyFilter === 'All' ? '' : ` ${TYPE_META[historyFilter].label}`;
  const volumeLabel = [
    volume.kg > 0 ? `${volume.kg.toLocaleString()} kg` : '',
    volume.lb > 0 ? `${volume.lb.toLocaleString()} lb` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="screen">
      <PageHead
        eyebrow="Progress"
        title="Proof of work."
        sub="Everything here comes from sessions you actually completed. No estimates, no invented numbers."
      />

      <Segmented options={PROGRESS_TABS} value={tab} onChange={setTab} />

      {tab === 'Overview' && (
        <>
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

      <section className="card">
        <SectionHead title="Last 7 days" action="Copy summary" onAction={() => void copyRecap()} />
        <div className="insight-row">
          <span>
            <strong>{weekRecap.sessions}</strong> sessions
          </span>
          <span>
            <strong>{weekRecap.minutes}</strong> min
          </span>
          <span>
            <strong>{weekRecap.rounds}</strong> rounds
          </span>
        </div>
        <p className="tiny muted">
          Weekly goal: {state.goals.weeklyDays} days and {state.goals.weeklyMinutes} min.{' '}
          {weekRecap.sessions === 0 ? 'Nothing logged yet this week — one short session still counts.' : 'Keep the sessions steady rather than long.'}
        </p>
        {recapStatus === 'copied' && (
          <p className="tiny accent-text" role="status">
            Summary copied to the clipboard.
          </p>
        )}
        {recapStatus === 'failed' && (
          <div role="status">
            <p className="tiny muted">Copying was blocked by the browser. Select the text below and copy it.</p>
            <textarea
              className="input mt-12"
              readOnly
              rows={3}
              value={recapText}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        )}
      </section>

      <section className="card">
        <SectionHead title="Classes & gym" action="Open calendar" onAction={() => navigate('week/calendar')} />
        {classInsight.attended === 0 ? (
          <p className="small muted">
            No classes checked in yet. Add your weekly class in the calendar and tap “I was there” after it — it
            counts as a session, keeps the streak and earns XP.
          </p>
        ) : (
          <>
            <div className="insight-row">
              <span>
                <strong>{classInsight.last30}</strong> in the last 30 days
              </span>
              <span>
                <strong>{classInsight.minutes}</strong> class minutes
              </span>
              <span>
                <strong>{classInsight.streakWeeks}</strong>{' '}
                {classInsight.streakWeeks === 1 ? 'week' : 'weeks'} in a row
              </span>
            </div>
            <p className="tiny muted">
              {classInsight.showRate !== null
                ? `You showed up to ${classInsight.showRate}% of the classes you said you would attend.`
                : 'Answer “I’m going” on a class to see your show-up rate.'}
              {classInsight.topPlace ? ` Most often at ${classInsight.topPlace}.` : ''}
              {classInsight.topCoach ? ` Coach ${classInsight.topCoach} sees you a lot.` : ''}
              {classInsight.upcoming > 0 ? ` ${classInsight.upcoming} coming up.` : ''}
            </p>
          </>
        )}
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
        <SectionHead title="Training mix" />
        {stats.count === 0 ? (
          <p className="small muted">Your mix appears after your first session — every type you train shows its share here.</p>
        ) : (
          <div className="mix">
            {MIX_TYPES.map((type) => {
              const meta = TYPE_META[type];
              const Icon = meta.icon;
              const count = stats.byType[type] ?? 0;
              const share = Math.round((count / stats.count) * 100);
              return (
                <div className="mix-row" key={type}>
                  <span className="mix-icon" aria-hidden>
                    <Icon size={15} />
                  </span>
                  <span className="mix-label">{meta.label}</span>
                  <span className="mix-track" aria-hidden>
                    <span className="mix-fill" style={{ width: `${count ? Math.max(4, share) : 0}%` }} />
                  </span>
                  <span className="mix-count tiny muted">
                    {count} · {share}%
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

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

        </>
      )}

      {tab === 'History' && (
        <>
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

        </>
      )}

      {tab === 'Strength' && (
        <>
          {!volumeLabel && lifts.length === 0 && (
            <section className="card">
              <SectionHead title="Strength" />
              <p className="small muted">
                No sets logged yet. Run a strength session and log a few sets — best sets, estimated maxes and weekly
                sets per muscle group appear here.
              </p>
            </section>
          )}
      {(volumeLabel || lifts.length > 0) && (
        <section className="card strength-card">
          <SectionHead title="Strength" />
          {volumeLabel ? (
            <div className="strength-volume">
              <span className="eyebrow">Lifted this week</span>
              <p className="display strength-total">{volumeLabel}</p>
            </div>
          ) : weeklySets.length === 0 ? (
            <p className="small muted">No sets logged this week yet.</p>
          ) : null}
          {weeklySets.length > 0 && (
            <div className="strength-volume">
              <span className="eyebrow">Sets this week · per muscle group</span>
              <div className="mix mt-8">
                {weeklySets.map((row) => (
                  <div className="mix-row" key={row.category}>
                    <span className="mix-label">{row.category}</span>
                    <span className="mix-track" aria-hidden>
                      <span
                        className="mix-fill"
                        style={{ width: `${Math.min(100, Math.round((row.sets / 20) * 100))}%` }}
                      />
                    </span>
                    <span className="mix-count tiny muted">{row.sets} / 10–20</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {lifts.length > 0 && (
            <>
              <span className="eyebrow block mt-16">Movements</span>
              <div className="lift-list">
                {visibleLifts.map((lift) => (
                  <button
                    type="button"
                    className="lift-row"
                    key={lift.exerciseId}
                    onClick={() => setLiftDetail(lift)}
                  >
                    <span className="list-main">
                      <span className="mini-title">{lift.name}</span>
                      <span className="tiny muted block">{relativeDate(lift.at)}</span>
                    </span>
                    <span className="lift-best">
                      <span className="lift-weight">
                        {lift.set.weight ? `${lift.set.weight} ${lift.set.unit}` : 'BW'}
                      </span>
                      <span className="tiny muted block">
                        {lift.set.reps
                          ? `${lift.set.reps} reps`
                          : lift.set.seconds
                            ? `${lift.set.seconds}s`
                            : 'best set'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {!showAllLifts && lifts.length > 6 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-block mt-12"
                  onClick={() => setShowAllLifts(true)}
                >
                  Show all {lifts.length} movements
                </button>
              )}
            </>
          )}
          <p className="tiny muted mt-12">Best sets you logged. Tap one to see its trend.</p>
        </section>
      )}
        </>
      )}

      {tab === 'History' && (
        <>
      <section>
        <SectionHead title="Training history" />
        {trainedTypes.length > 1 && (
          <div className="chip-wrap mt-8">
            <Chip
              active={historyFilter === 'All'}
              onClick={() => {
                setHistoryFilter('All');
                setShowAll(false);
              }}
            >
              All
            </Chip>
            {trainedTypes.map((type) => (
              <Chip
                key={type}
                active={historyFilter === type}
                onClick={() => {
                  setHistoryFilter(type);
                  setShowAll(false);
                }}
              >
                {TYPE_META[type].label}
              </Chip>
            ))}
          </div>
        )}
        <div className="stack">
          {visibleSessions.map((s) => {
            const meta = TYPE_META[s.type] ?? TYPE_META.boxing;
            const Icon = meta.icon;
            return (
              <button
                key={s.id}
                type="button"
                className="history-row"
                onClick={() => openSession(s)}
              >
                <span className="train-icon sm">
                  <Icon size={18} />
                </span>
                <span className="history-main">
                  <span className="history-top">
                    <span className="mini-title">{s.title}</span>
                    <span className="tiny muted">{relativeDate(s.startedAt)}</span>
                  </span>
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
                </span>
              </button>
            );
          })}
          {stats.sessions.length > 0 && !filteredSessions.length && (
            <p className="small muted">No{historyLabel} sessions yet.</p>
          )}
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
        {filteredSessions.length > 8 && (
          <button type="button" className="btn btn-ghost btn-block mt-12" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show less' : `Show all ${filteredSessions.length} sessions`}
          </button>
        )}
      </section>

        </>
      )}

      {tab === 'Overview' && (
        <>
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
        </>
      )}

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? detail.title : 'Session'}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setDetail(null)}>
              Close
            </button>
            <button type="button" className="btn btn-primary" onClick={saveNote} disabled={!detail}>
              Save note
            </button>
          </div>
        }
      >
        {detail && (
          <>
            <div className="goal-rows">
              <div className="goal-row">
                <span className="tiny muted">When</span>
                <span className="small">
                  {new Date(detail.startedAt).toLocaleString(undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="goal-row">
                <span className="tiny muted">Type</span>
                <span className="small">{(TYPE_META[detail.type] ?? TYPE_META.boxing).label}</span>
              </div>
              <div className="goal-row">
                <span className="tiny muted">Duration</span>
                <span className="small">{clock(detail.durationSec)}</span>
              </div>
              {detail.rounds > 0 && (
                <div className="goal-row">
                  <span className="tiny muted">Rounds</span>
                  <span className="small">{detail.rounds}</span>
                </div>
              )}
              <div className="goal-row">
                <span className="tiny muted">Level</span>
                <span className="small">
                  {detail.level}
                  {detail.focus ? ` · ${detail.focus}` : ''}
                </span>
              </div>
              {detail.source === 'camera' && (
                <div className="goal-row">
                  <span className="tiny muted">Camera counted</span>
                  <span className="small">
                    {[detail.reps ? `${detail.reps} reps` : '', detail.punches ? `${detail.punches} punches` : '', detail.skipped ? `${detail.skipped} skipped` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
            </div>

            {detail.sets?.length ? (
              <div>
                <span className="eyebrow">Sets logged</span>
                <div className="logged-sets">
                  {groupLoggedSets(detail.sets).map((group) => (
                    <div className="logged-set-row" key={group.name}>
                      <span className="small">{group.name}</span>
                      <span className="tiny muted">{group.sets.map(describeLoggedSet).join(' · ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : detail.exercises.length > 0 ? (
              <div>
                <span className="eyebrow">Work</span>
                <ul className="detail-list">
                  {detail.exercises.map((exercise) => (
                    <li key={exercise}>{exercise}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <label className="field">
              <span className="eyebrow">Session note</span>
              <textarea
                className="input textarea"
                rows={4}
                placeholder="What worked? What felt off? What will you fix next time?"
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
              />
            </label>
            <p className="tiny muted">Saving an empty note clears the one stored with this session.</p>
          </>
        )}
      </Modal>

      <Modal
        open={liftDetail !== null}
        onClose={() => setLiftDetail(null)}
        title={liftDetail?.name ?? 'Movement'}
        footer={
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setLiftDetail(null)}>
            Close
          </button>
        }
      >
        {liftDetail && <LiftProgress sessions={state.sessions} exerciseId={liftDetail.exerciseId} />}
      </Modal>
    </div>
  );
}
