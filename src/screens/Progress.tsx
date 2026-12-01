import { useMemo, useState } from 'react';
import type { LoggedSet, SessionRecord, SessionType } from '../types.ts';
import {
  ACHIEVEMENTS,
  bestLifts,
  computeStats,
  strengthVolume,
  weeklySetsByCategory,
  type BestLift,
} from '../lib/stats.ts';
import { useStore } from '../lib/store.tsx';
import { t, tr, useT, localeFor } from '../lib/i18n.ts';
import { attendanceInsight } from '../lib/classes.ts';
import { kgToLb, lbToKg, targetsFor, weekNutrition, weightFromUnit, weightInUnit } from '../lib/nutrition.ts';
import { latestWeight, upsertWeight, weightChange, weightSeries } from '../lib/weights.ts';

import { addDays, clock, dayKey, minutes, relativeDate, shortDate, startOfWeek } from '../lib/format.ts';
import { Chip, Modal, PageHead, ProgressBar, Ring, SectionHead, Segmented, Stepper } from '../components/ui.tsx';
import { IconBolt, IconDumbbell, IconGlove, IconMobility, IconTarget, IconTimer } from '../components/Icons.tsx';
import LiftProgress from '../components/LiftProgress.tsx';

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
  const [weightDraft, setWeightDraft] = useState('');
  useT();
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
  const food = useMemo(() => weekNutrition(state.meals), [state.meals]);
  const foodTarget = useMemo(() => targetsFor(state.nutrition), [state.nutrition]);

  const recapText = [
    t('Last 7 days: {sessions} sessions · {minutes} min · {rounds} rounds', {
      sessions: weekRecap.sessions,
      minutes: weekRecap.minutes,
      rounds: weekRecap.rounds,
    }),
    t('This month: {sessions} sessions · {minutes} min · ~{kcal} kcal (estimate)', {
      sessions: stats.thisMonth.sessions,
      minutes: stats.thisMonth.minutes,
      kcal: stats.thisMonth.kcal,
    }),
    t('Goal: {days} days and {minutes} min a week', {
      days: state.goals.weeklyDays,
      minutes: state.goals.weeklyMinutes,
    }),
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
  const maxMonth = Math.max(1, ...stats.monthly.map((m) => m.minutes));
  const monthDelta =
    stats.lastMonth.minutes > 0
      ? Math.round(((stats.thisMonth.minutes - stats.lastMonth.minutes) / stats.lastMonth.minutes) * 100)
      : null;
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
  // One number in the unit the athlete picked; the other unit's sets are converted.
  const volumeUnit = state.settings.weightUnit ?? 'kg';
  const volumeFigure =
    volumeUnit === 'lb'
      ? Math.round(volume.lb + kgToLb(volume.kg))
      : Math.round(volume.kg + lbToKg(volume.lb));
  const volumeLabel = volumeFigure > 0 ? `${volumeFigure.toLocaleString()} ${volumeUnit}` : '';

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Progress')}
        title={t('Proof of work.')}
        sub={t('Everything here comes from sessions you actually completed. No estimates, no invented numbers.')}
      />

      <Segmented options={PROGRESS_TABS} value={tab} onChange={setTab} />

      {tab === 'Overview' && (
        <>
      <section className="card level-card">
        <div className="level-row">
          <Ring progress={stats.level.progress} size={92} stroke={6}>
            <span className="display level-big">{stats.level.index}</span>
            <span className="tiny muted">{t('LVL')}</span>
          </Ring>
          <div className="level-info">
            <span className="eyebrow">{t('Current level')}</span>
            <p className="display level-name">{stats.level.name}</p>
            <p className="tiny muted">
              {stats.level.next ? t('{xp} XP · {rest} to next', { xp: stats.xp, rest: stats.level.toNext }) : t('{xp} XP · top level', { xp: stats.xp })}
            </p>
            <p className="tiny muted">{t('Long sessions pay more a minute — the second hour is worth double.')}</p>
            <ProgressBar value={Math.round(stats.level.progress * 100)} max={100} />
          </div>
        </div>
        <div className="insight-row">
          <span>
            <strong>{stats.monthSessions}</strong>{' '}
            {t(stats.monthSessions === 1 ? 'session this month' : 'sessions this month')}
          </span>
          <span>
            <strong>{boxingMonth}</strong>{' '}
            {t(boxingMonth === 1 ? 'boxing session' : 'boxing sessions')}
          </span>
          {delta !== null && (
            <span className={delta >= 0 ? 'is-good' : 'is-warn-text'}>
              {delta >= 0 ? '+' : ''}
              {t('{delta}% training time vs previous 30 days', { delta })}
            </span>
          )}
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('Monthly summary')} />
        <div className="insight-row">
          <span>
            <strong>{stats.thisMonth.sessions}</strong>{' '}
            {t(stats.thisMonth.sessions === 1 ? 'session' : 'sessions')}
          </span>
          <span>
            <strong>{stats.thisMonth.minutes}</strong> {t('min')}
          </span>
          <span>
            <strong>{stats.thisMonth.rounds}</strong> {t('rounds')}
          </span>
          <span>
            <strong>{stats.thisMonth.days}</strong> {t(stats.thisMonth.days === 1 ? 'training day' : 'training days')}
          </span>
        </div>
        <div className="goal-rows">
          <div className="goal-row">
            <span className="tiny muted">{t('Estimated calories')}</span>
            <span className="small">
              {t('{kcal} kcal · estimate', { kcal: stats.thisMonth.kcal.toLocaleString(localeFor()) })}
            </span>
          </div>
        </div>
        {monthDelta !== null && (
          <p className={`tiny ${monthDelta >= 0 ? 'is-good' : 'is-warn-text'}`}>
            {t('{delta}% vs last month', { delta: monthDelta > 0 ? `+${monthDelta}` : monthDelta })}
          </p>
        )}
        <span className="eyebrow block mt-16">{t('Last 6 months')}</span>
        <div className="mix mt-8">
          {stats.monthly.map((month) => (
            <div className="mix-row" key={month.key}>
              <span className="mix-label">{month.label}</span>
              <span className="mix-track" aria-hidden>
                <span
                  className="mix-fill"
                  style={{ width: `${month.minutes ? Math.max(4, Math.round((month.minutes / maxMonth) * 100)) : 0}%` }}
                />
              </span>
              <span className="mix-count tiny muted">
                {t('{minutes} min · {kcal} kcal', {
                  minutes: month.minutes,
                  kcal: month.kcal.toLocaleString(localeFor()),
                })}
              </span>
            </div>
          ))}
        </div>
        <p className="tiny muted mt-12">
          {t('Calories are estimated from a MET value per session type at a 75 kg reference weight, not measured. Read it as a rough trend.')}
        </p>
      </section>

      <section className="card">
        <SectionHead title={t('Body weight')} />
        {(() => {
          const series = weightSeries(state.weights, 90);
          const latest = latestWeight(state.weights);
          const change = weightChange(state.weights, 28);
          const unit = state.settings.weightUnit;
          const shown = latest ? weightInUnit(latest.kg, unit) : null;
          const points = series.map((entry) => entry.kg);
          const min = Math.min(...points);
          const max = Math.max(...points);
          const span = Math.max(0.5, max - min);
          const path = series
            .map((entry, index) => {
              const x = series.length === 1 ? 50 : (index / (series.length - 1)) * 100;
              const y = 30 - ((entry.kg - min) / span) * 26 - 2;
              return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <>
              <div className="weight-row">
                <span className="display weight-now">
                  {shown === null ? '—' : shown}
                  <em>{unit}</em>
                </span>
                <span className="tiny muted">
                  {change === null
                    ? t('Log a second reading to see the trend.')
                    : change === 0
                      ? t('Steady over the last 28 days.')
                      : t('{delta} {unit} over 28 days', {
                          delta: `${change > 0 ? '+' : ''}${weightInUnit(Math.abs(change), unit) * (change < 0 ? -1 : 1)}`,
                          unit,
                        })}
                </span>
              </div>
              {series.length > 1 && (
                <svg className="weight-spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={t('Weight trend')}>
                  <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
                </svg>
              )}
              <div className="combo-actions">
                <input
                  className="input"
                  inputMode="decimal"
                  aria-label={t('Weight today')}
                  placeholder={shown === null ? (unit === 'lb' ? '165' : '75') : String(shown)}
                  value={weightDraft}
                  onChange={(event) => setWeightDraft(event.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const value = Number(weightDraft.replace(',', '.'));
                    if (!(value > 0)) return;
                    const kg = weightFromUnit(value, unit);
                    // The nutrition targets follow the newest reading.
                    update({
                      weights: upsertWeight(state.weights, dayKey(), kg),
                      nutrition: { ...state.nutrition, weightKg: kg },
                    });
                    setWeightDraft('');
                  }}
                >
                  {t('Log weight')}
                </button>
              </div>
              <p className="tiny muted">
                {t('Saved on this device. The first reading sets the baseline; nutrition targets follow the latest one.')}
              </p>
            </>
          );
        })()}
      </section>

      <section className="card">
        <SectionHead title={t('Last 7 days')} action={t('Copy summary')} onAction={() => void copyRecap()} />
        <div className="insight-row">
          <span>
            <strong>{weekRecap.sessions}</strong> {t(weekRecap.sessions === 1 ? 'session' : 'sessions')}
          </span>
          <span>
            <strong>{weekRecap.minutes}</strong> {t('min')}
          </span>
          <span>
            <strong>{weekRecap.rounds}</strong> {t('rounds')}
          </span>
        </div>
        <p className="tiny muted">
          {t('Weekly goal: {days} days and {minutes} min.', {
            days: state.goals.weeklyDays,
            minutes: state.goals.weeklyMinutes,
          })}{' '}
          {weekRecap.sessions === 0 ? t('Nothing logged yet this week — one short session still counts.') : t('Keep the sessions steady rather than long.')}
        </p>
        {recapStatus === 'copied' && (
          <p className="tiny accent-text" role="status">
            {t("Summary copied to the clipboard.")}
          </p>
        )}
        {recapStatus === 'failed' && (
          <div role="status">
            <p className="tiny muted">{t("Copying was blocked by the browser. Select the text below and copy it.")}</p>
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
        <SectionHead title={t('Classes & gym')} action={t('Open calendar')} onAction={() => navigate('week/calendar')} />
        {classInsight.attended === 0 ? (
          <p className="small muted">{t("No classes checked in yet. Add your weekly class in the calendar and tap “I was there” after it — it counts as a session, keeps the streak and earns XP.")}</p>
        ) : (
          <>
            <div className="insight-row">
              <span>
                <strong>{classInsight.last30}</strong> {t('in the last 30 days')}
              </span>
              <span>
                <strong>{classInsight.minutes}</strong> {t('class minutes')}
              </span>
              <span>
                <strong>{classInsight.streakWeeks}</strong>{' '}
                {tr(classInsight.streakWeeks === 1 ? 'week' : 'weeks')} {t('in a row')}
              </span>
            </div>
            <p className="tiny muted">
              {classInsight.showRate !== null
                ? t('You showed up to {rate}% of the classes you said you would attend.', { rate: classInsight.showRate })
                : t('Answer “I’m going” on a class to see your show-up rate.')}
              {classInsight.topPlace ? ` Most often at ${classInsight.topPlace}.` : ''}
              {classInsight.topCoach ? ` Coach ${classInsight.topCoach} sees you a lot.` : ''}
              {classInsight.upcoming > 0 ? ` ${classInsight.upcoming} coming up.` : ''}
            </p>
          </>
        )}
      </section>

      <div className="stat-grid">
        <div className="stat-box">
          <span className="eyebrow">{t("Total sessions")}</span>
          <span className="display stat-big">{stats.count}</span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">{t("Training time")}</span>
          <span className="display stat-big">
            {Math.floor(stats.totalMinutes / 60)}
            <span className="stat-unit">h</span> {stats.totalMinutes % 60}
            <span className="stat-unit">m</span>
          </span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">{t("Boxing rounds")}</span>
          <span className="display stat-big">{stats.totalRounds}</span>
        </div>
        <div className="stat-box">
          <span className="eyebrow">{t("Current streak")}</span>
          <span className="display stat-big">{stats.streak}</span>
        </div>
      </div>

      <section className="card">
        <SectionHead title={t('Training mix')} />
        {stats.count === 0 ? (
          <p className="small muted">{t("Your mix appears after your first session — every type you train shows its share here.")}</p>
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
        <SectionHead title={t('Weekly load')} />
        <div className="chart" role="img" aria-label={t("Training minutes over the last eight weeks")}>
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
            <span className="tiny muted">{t("Weekly goal")}</span>
            <span className="small">
              {stats.weekMinutes} / {minutes(state.goals.weeklyMinutes)}
            </span>
          </div>
          <ProgressBar value={stats.weekMinutes} max={state.goals.weeklyMinutes} />
        </div>
      </section>

      <section className="card">
        <SectionHead title={t('Last 30 days')} />
        <div className="heat" aria-label={t("Daily training over the last 30 days")}>
          {stats.last30.map((d) => (
            <span
              key={d.date}
              className={`heat-cell${d.minutes > 0 ? ' is-on' : ''}${d.minutes >= 40 ? ' is-hard' : ''}`}
              title={`${shortDate(d.date)} · ${minutes(d.minutes)}`}
            />
          ))}
        </div>
        <p className="tiny muted mt-12">
          {t(
            stats.last30.filter((d) => d.minutes > 0).length === 1
              ? '{count} training day in the last 30. Consistency compounds.'
              : '{count} training days in the last 30. Consistency compounds.',
            { count: stats.last30.filter((d) => d.minutes > 0).length },
          )}
        </p>
      </section>

      <section className="card">
        <SectionHead title={t('Goals')} />
        <Stepper
          label={t('Training days per week')}
          value={state.goals.weeklyDays}
          onChange={(v) => setGoals({ weeklyDays: v })}
          min={1}
          max={7}
        />
        <div className="divider" />
        <Stepper
          label={t('Minutes per week')}
          value={state.goals.weeklyMinutes}
          display={`${state.goals.weeklyMinutes}`}
          onChange={(v) => setGoals({ weeklyMinutes: v })}
          min={30}
          max={600}
          step={15}
        />
        <div className="divider" />
        <Stepper
          label={t('Boxing rounds per week')}
          value={state.goals.weeklyRounds}
          display={`${state.goals.weeklyRounds}`}
          onChange={(v) => setGoals({ weeklyRounds: v })}
          min={3}
          max={120}
          step={3}
        />
        <p className="tiny muted mt-12">
          {t("Goals are targets, not debts. If you are consistently missing them, lower the number before you add pressure.")}
        </p>
      </section>

        </>
      )}

      {tab === 'History' && (
        <>
      <section>
        <SectionHead title={t('Personal records')} />
        <div className="pr-grid">
          <div className="pr">
            <span className="eyebrow">{t("Longest session")}</span>
            <span className="display pr-value">{minutes(stats.prLongestMin)}</span>
          </div>
          <div className="pr">
            <span className="eyebrow">{t("Most rounds")}</span>
            <span className="display pr-value">{stats.prRounds}</span>
          </div>
          <div className="pr">
            <span className="eyebrow">{t("Best week")}</span>
            <span className="display pr-value">{minutes(stats.bestWeekMinutes)}</span>
          </div>
          <div className="pr">
            <span className="eyebrow">{t("Longest streak")}</span>
            <span className="display pr-value">{t('{count} days', { count: stats.longestStreak })}</span>
          </div>
        </div>
      </section>

      <section>
        <SectionHead
          title={t('Achievements · {earned}/{total}', { earned: earned.size, total: ACHIEVEMENTS.length })}
        />
        <div className="achievement-grid">
          {ACHIEVEMENTS.map((a) => {
            const isEarned = earned.has(a.id);
            return (
              <div key={a.id} className={`achievement${isEarned ? ' is-earned' : ''}`}>
                <span className="achievement-dot">
                  {isEarned ? <IconGlove size={16} /> : <IconTarget size={16} />}
                </span>
                <span className="achievement-name">{tr(a.name)}</span>
                <span className="tiny muted block">{tr(a.description)}</span>
                <span className="tiny achievement-tier">{tr(a.tier)}</span>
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
              <SectionHead title={t('Strength')} />
              <p className="small muted">{t("No sets logged yet. Run a strength session and log a few sets — best sets, estimated maxes and weekly sets per muscle group appear here.")}</p>
            </section>
          )}
      {(volumeLabel || lifts.length > 0) && (
        <section className="card strength-card">
          <SectionHead title={t('Strength')} />
          {volumeLabel ? (
            <div className="strength-volume">
              <span className="eyebrow">{t("Lifted this week")}</span>
              <p className="display strength-total">{volumeLabel}</p>
            </div>
          ) : weeklySets.length === 0 ? (
            <p className="small muted">{t("No sets logged this week yet.")}</p>
          ) : null}
          {weeklySets.length > 0 && (
            <div className="strength-volume">
              <span className="eyebrow">{t("Sets this week · per muscle group")}</span>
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
              <span className="eyebrow block mt-16">{t("Movements")}</span>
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
          <p className="tiny muted mt-12">{t("Best sets you logged. Tap one to see its trend.")}</p>
        </section>
      )}
        </>
      )}

      {tab === 'History' && (
        <>
      <section>
        <SectionHead title={t("Training history")} />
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
                    {s.rounds > 0 ? ` · ${s.rounds} ${s.rounds === 1 ? 'round' : t('rounds')}` : ''}
                  </span>
                  {s.exercises.length > 0 && (
                    <span className="tiny muted block history-exercises">
                      {s.exercises.slice(0, 4).join(' · ')}
                      {s.exercises.length > 4 ? ' …' : ''}
                    </span>
                  )}
                  {s.source === 'camera' ? (
                    <span className="tiny muted block">
                      {t('Camera counted')}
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
              <p className="display">{t("No rounds logged yet.")}</p>
              <p className="small muted">{t("Your first session will appear here the moment you finish it.")}</p>
              <button type="button" className="btn btn-primary" onClick={() => navigate('train')}>
                {t('Go train')}
              </button>
            </div>
          )}
        </div>
        {filteredSessions.length > 8 && (
          <button type="button" className="btn btn-ghost btn-block mt-12" onClick={() => setShowAll((v) => !v)}>
            {showAll ? t('Show less') : `Show all ${filteredSessions.length} sessions`}
          </button>
        )}
      </section>

        </>
      )}

      {tab === 'Overview' && (
        <>
      <section className="card">
        <SectionHead title={t('Nutrition')} action={t('Open food log')} onAction={() => navigate('meals')} />
        {food.daysLogged === 0 ? (
          <p className="small muted">
            {t('No meals logged in the last week. A food log here tracks calories and protein against your own target — nothing is sent anywhere.')}
          </p>
        ) : (
          <>
            <div className="insight-row">
              <span>
                <strong>{food.averageKcal}</strong> {t('kcal a day')}
              </span>
              <span>
                <strong>{foodTarget.kcal}</strong> {t('kcal target')}
              </span>
              <span>
                <strong>{food.averageProtein} g</strong> {t('protein a day')}
              </span>
            </div>
            <p className="tiny muted">
              {t(
                food.daysLogged === 1
                  ? 'Average over {days} logged day. Training calories are not added back to the target.'
                  : 'Average over {days} logged days. Training calories are not added back to the target.',
                { days: food.daysLogged },
              )}
            </p>
          </>
        )}
      </section>

      <section className="card recovery-card">
        <span className="eyebrow">{t("Recovery")}</span>
        <p className="small">
          <IconTimer size={15} />{' '}
          {t(
            'Rest is where the adaptation happens. If you have trained hard for several days and feel flat, take the mobility day.',
          )}
        </p>
        <button type="button" className="text-link" onClick={() => navigate('train')}>
          {t("Open recovery flow →")}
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
              {t("Close")}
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
                <span className="tiny muted">{t("When")}</span>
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
                <span className="tiny muted">{t("Type")}</span>
                <span className="small">{(TYPE_META[detail.type] ?? TYPE_META.boxing).label}</span>
              </div>
              <div className="goal-row">
                <span className="tiny muted">{t("Duration")}</span>
                <span className="small">{clock(detail.durationSec)}</span>
              </div>
              {detail.rounds > 0 && (
                <div className="goal-row">
                  <span className="tiny muted">{t("Rounds")}</span>
                  <span className="small">{detail.rounds}</span>
                </div>
              )}
              <div className="goal-row">
                <span className="tiny muted">{t("Level")}</span>
                <span className="small">
                  {detail.level}
                  {detail.focus ? ` · ${detail.focus}` : ''}
                </span>
              </div>
              {detail.source === 'camera' && (
                <div className="goal-row">
                  <span className="tiny muted">{t("Camera counted")}</span>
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
                <span className="eyebrow">{t("Sets logged")}</span>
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
                <span className="eyebrow">{t("Work")}</span>
                <ul className="detail-list">
                  {detail.exercises.map((exercise) => (
                    <li key={exercise}>{exercise}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <label className="field">
              <span className="eyebrow">{t("Session note")}</span>
              <textarea
                className="input textarea"
                rows={4}
                placeholder={t("What worked? What felt off? What will you fix next time?")}
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
              />
            </label>
            <p className="tiny muted">{t("Saving an empty note clears the one stored with this session.")}</p>
          </>
        )}
      </Modal>

      <Modal
        open={liftDetail !== null}
        onClose={() => setLiftDetail(null)}
        title={liftDetail?.name ?? t('Movement')}
        footer={
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setLiftDetail(null)}>
            {t("Close")}
          </button>
        }
      >
        {liftDetail && <LiftProgress sessions={state.sessions} exerciseId={liftDetail.exerciseId} />}
      </Modal>
    </div>
  );
}
