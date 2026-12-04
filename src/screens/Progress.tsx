import { useEffect, useMemo, useState } from 'react';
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

import { addDays, clock, dayKey, minutes, relativeDate, shortDate, startOfWeek, uid } from '../lib/format.ts';
import { Chip, Modal, PageHead, ProgressBar, Ring, SectionHead, Segmented, Stepper } from '../components/ui.tsx';
import {
  IconBolt,
  IconCamera,
  IconDumbbell,
  IconGlove,
  IconMobility,
  IconTarget,
  IconTimer,
  IconTrash,
} from '../components/Icons.tsx';
import LiftProgress from '../components/LiftProgress.tsx';
import { MANUAL_TYPES, manualSessionRecord } from '../lib/manualSession.ts';
import {
  MEASUREMENT_FIELDS,
  latestMeasurement,
  measurementChange,
  upsertMeasurement,
  type MeasurementField,
} from '../lib/measurements.ts';
import {
  deletePhoto,
  importPhotoBackup,
  listPhotos,
  photoBackupJson,
  photosSupported,
  savePhoto,
  type ProgressPhoto,
} from '../lib/photos.ts';
import { fileToMealPhoto } from '../lib/image.ts';
import {
  goalPercent,
  periodGoal,
  periodPace,
  periodRecap,
  periodRecapText,
  type PeriodKind,
} from '../lib/periods.ts';

const TYPE_META: Record<SessionType, { label: string; icon: typeof IconGlove }> = {
  boxing: { label: 'Boxing', icon: IconGlove },
  shadowboxing: { label: 'Shadowboxing', icon: IconMobility },
  combinations: { label: 'Combinations', icon: IconTarget },
  conditioning: { label: 'Conditioning', icon: IconBolt },
  strength: { label: 'Strength', icon: IconDumbbell },
  recovery: { label: 'Recovery', icon: IconMobility },
  sparring: { label: 'Sparring', icon: IconTarget },
};

const MIX_TYPES: SessionType[] = [
  'boxing',
  'sparring',
  'shadowboxing',
  'combinations',
  'conditioning',
  'strength',
  'recovery',
];

const PROGRESS_TABS = ['Overview', 'Strength', 'Body', 'History'] as const;

const RECAP_KINDS = ['Month', 'Year'] as const;
type RecapKind = (typeof RECAP_KINDS)[number];

const FIELD_LABELS: Record<MeasurementField, string> = {
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  arm: 'Arm',
  thigh: 'Thigh',
};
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
  const { state, setGoals, update, logSession } = useStore();
  const [weightDraft, setWeightDraft] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({
    type: 'boxing' as SessionType,
    date: dayKey(),
    minutes: '30',
    rounds: '0',
    partner: '',
    notes: '',
  });
  const [logNotice, setLogNotice] = useState('');
  const [measureDraft, setMeasureDraft] = useState<Record<MeasurementField, string>>({
    chest: '',
    waist: '',
    hips: '',
    arm: '',
    thigh: '',
  });
  const [measureNotice, setMeasureNotice] = useState('');
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [photoError, setPhotoError] = useState('');
  const [photoView, setPhotoView] = useState<ProgressPhoto | null>(null);
  useT();
  const stats = useMemo(() => computeStats(state), [state]);
  const [recapStatus, setRecapStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [recapKind, setRecapKind] = useState<RecapKind>('Month');
  const [periodCopy, setPeriodCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const periodKind: PeriodKind = recapKind === 'Year' ? 'year' : 'month';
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
  const periodRecapData = useMemo(
    () => periodRecap(periodKind, new Date(), state.sessions, state.weights, state.measurements),
    [periodKind, state.sessions, state.weights, state.measurements],
  );
  const periodTarget = useMemo(() => periodGoal(periodKind, state.goals), [periodKind, state.goals]);
  const periodPaceData = useMemo(
    () => periodPace(periodRecapData.range, periodRecapData.totals.sessions, periodTarget.sessions),
    [periodRecapData.range, periodRecapData.totals.sessions, periodTarget.sessions],
  );
  const weightUnit = state.settings.weightUnit ?? 'kg';
  const periodText = periodRecapText(periodRecapData, periodTarget, weightUnit);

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

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Some browsers block the async clipboard without a fresh user gesture;
      // the old selection-based copy still goes through.
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(area);
        return copied;
      } catch {
        return false;
      }
    }
  };

  const copyRecap = async () => {
    const copied = await copyText(recapText);
    setRecapStatus(copied ? 'copied' : 'failed');
    window.setTimeout(() => setRecapStatus('idle'), 4000);
  };

  const copyPeriodRecap = async () => {
    const copied = await copyText(periodText);
    setPeriodCopy(copied ? 'copied' : 'failed');
    window.setTimeout(() => setPeriodCopy('idle'), 4000);
  };
  const [showAll, setShowAll] = useState(false);
  const [detail, setDetail] = useState<SessionRecord | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [liftDetail, setLiftDetail] = useState<BestLift | null>(null);
  const [showAllLifts, setShowAllLifts] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'All' | SessionType>('All');
  const [tab, setTab] = useState<ProgressTab>(
    initialTab === 'strength'
      ? 'Strength'
      : initialTab === 'body'
        ? 'Body'
        : initialTab === 'history'
          ? 'History'
          : 'Overview',
  );

  useEffect(() => {
    if (!photosSupported()) return;
    let alive = true;
    void listPhotos()
      .then((list) => {
        if (alive) setPhotos(list);
      })
      .catch(() => {
        /* photos are a bonus; a blocked database must not break Progress */
      });
    return () => {
      alive = false;
    };
  }, []);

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
  const volumeUnit = weightUnit;
  const volumeFigure =
    volumeUnit === 'lb'
      ? Math.round(volume.lb + kgToLb(volume.kg))
      : Math.round(volume.kg + lbToKg(volume.lb));
  const volumeLabel = volumeFigure > 0 ? `${volumeFigure.toLocaleString()} ${volumeUnit}` : '';

  const saveMeasurements = () => {
    const values: Partial<Record<MeasurementField, number>> = {};
    let filled = false;
    for (const field of MEASUREMENT_FIELDS) {
      const raw = measureDraft[field].trim().replace(',', '.');
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) continue;
      values[field] = value;
      filled = true;
    }
    if (!filled) {
      setMeasureNotice(t('Add at least one measurement.'));
      return;
    }
    update({ measurements: upsertMeasurement(state.measurements, dayKey(), values) });
    setMeasureDraft({ chest: '', waist: '', hips: '', arm: '', thigh: '' });
    setMeasureNotice(t('Measurements saved.'));
  };

  const addPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await fileToMealPhoto(file, 1200);
      await savePhoto({ id: uid('photo'), date: dayKey(), dataUrl });
      setPhotos(await listPhotos());
      setPhotoError('');
    } catch (error) {
      setPhotoError(error instanceof Error ? tr(error.message) : t('That photo could not be used.'));
    }
  };

  const removePhoto = async (id: string) => {
    if (!window.confirm(t('Remove this photo?'))) return;
    try {
      await deletePhoto(id);
      setPhotos(await listPhotos());
      setPhotoView(null);
      setPhotoError('');
    } catch (error) {
      setPhotoError(error instanceof Error ? tr(error.message) : t('That photo could not be used.'));
    }
  };

  const exportPhotoBackup = async () => {
    try {
      const all = await listPhotos();
      if (!all.length) {
        setPhotoError(t('No photos to export yet.'));
        return;
      }
      const blob = new Blob([photoBackupJson(all)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cornerwork-photos-${dayKey()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setPhotoError('');
    } catch {
      setPhotoError(t('The photo backup could not be saved.'));
    }
  };

  const restorePhotoBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const restored = await importPhotoBackup(await file.text());
      if (!restored.ok) {
        setPhotoError(
          restored.reason === 'empty'
            ? t('That file has no photos in it.')
            : t('That file is not a CORNERWORK photo backup.'),
        );
        return;
      }
      setPhotos(await listPhotos());
      setPhotoError('');
    } catch {
      setPhotoError(t('That file is not a CORNERWORK photo backup.'));
    }
  };

  const saveManual = () => {
    const record = manualSessionRecord(
      {
        type: manual.type,
        date: manual.date,
        minutes: Number(manual.minutes.replace(',', '.')),
        rounds: Number(manual.rounds.replace(',', '.')),
        partner: manual.partner,
        notes: manual.notes,
      },
      state.profile.experience,
    );
    if (!record) {
      setLogNotice(t('Choose a type and at least one minute.'));
      return;
    }
    logSession(record);
    setManualOpen(false);
    setLogNotice(t('Session logged.'));
    setManual({ type: 'boxing', date: dayKey(), minutes: '30', rounds: '0', partner: '', notes: '' });
  };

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
        <SectionHead title={t('Recap')} action={t('Copy recap')} onAction={() => void copyPeriodRecap()} />
        <Segmented options={RECAP_KINDS} value={recapKind} onChange={setRecapKind} />
        <p className="eyebrow block mt-12">{periodRecapData.range.label}</p>
        <div className="insight-row mt-8">
          <span>
            <strong>{periodRecapData.totals.sessions}</strong>{' '}
            {t(periodRecapData.totals.sessions === 1 ? 'session' : 'sessions')}
          </span>
          <span>
            <strong>{periodRecapData.totals.minutes}</strong> {t('min')}
          </span>
          <span>
            <strong>{periodRecapData.totals.rounds}</strong> {t('rounds')}
          </span>
          <span>
            <strong>{periodRecapData.totals.days}</strong>{' '}
            {t(periodRecapData.totals.days === 1 ? 'training day' : 'training days')}
          </span>
        </div>
        <div className="goal-rows">
          <div className="goal-row">
            <span className="tiny muted">{t('Session goal')}</span>
            <span className="small">
              {periodRecapData.totals.sessions} / {periodTarget.sessions} ·{' '}
              {goalPercent(periodRecapData.totals.sessions, periodTarget.sessions)}%
            </span>
          </div>
          <ProgressBar value={periodRecapData.totals.sessions} max={periodTarget.sessions} />
          <div className="goal-row">
            <span className="tiny muted">{t('Minute goal')}</span>
            <span className="small">
              {periodRecapData.totals.minutes} / {periodTarget.minutes} ·{' '}
              {goalPercent(periodRecapData.totals.minutes, periodTarget.minutes)}%
            </span>
          </div>
          <ProgressBar value={periodRecapData.totals.minutes} max={periodTarget.minutes} />
        </div>
        {periodRecapData.sessionsChange !== null && (
          <p className={`tiny ${periodRecapData.sessionsChange >= 0 ? 'is-good' : 'is-warn-text'}`}>
            {recapKind === 'Month'
              ? t('Sessions {delta}% vs last month', {
                  delta: `${periodRecapData.sessionsChange >= 0 ? '+' : ''}${periodRecapData.sessionsChange}`,
                })
              : t('Sessions {delta}% vs last year', {
                  delta: `${periodRecapData.sessionsChange >= 0 ? '+' : ''}${periodRecapData.sessionsChange}`,
                })}
          </p>
        )}
        {periodPaceData && periodPaceData.expected > 0 && (
          <p className={`tiny ${periodPaceData.ahead ? 'is-good' : 'is-warn-text'}`}>
            {t('Pace: {done} of {expected} by today', {
              done: periodPaceData.done,
              expected: periodPaceData.expected,
            })}
          </p>
        )}
        {periodRecapData.load.avgKg !== null && periodRecapData.load.maxKg !== null && (
          <div className="goal-rows mt-12">
            <div className="goal-row">
              <span className="tiny muted">{t('Average working weight')}</span>
              <span className="small">
                {weightInUnit(periodRecapData.load.avgKg, weightUnit)} {weightUnit}
              </span>
            </div>
            <div className="goal-row">
              <span className="tiny muted">{t('Best working weight')}</span>
              <span className="small">
                {weightInUnit(periodRecapData.load.maxKg, weightUnit)} {weightUnit}
              </span>
            </div>
          </div>
        )}
        {(periodRecapData.body.weightKg !== null || periodRecapData.body.waistCm !== null) && (
          <div className="goal-rows mt-12">
            {periodRecapData.body.weightKg !== null && (
              <div className="goal-row">
                <span className="tiny muted">{t('Weight change')}</span>
                <span className="small">
                  {periodRecapData.body.weightKg > 0 ? '+' : ''}
                  {weightInUnit(periodRecapData.body.weightKg, weightUnit)} {weightUnit}
                </span>
              </div>
            )}
            {periodRecapData.body.waistCm !== null && (
              <div className="goal-row">
                <span className="tiny muted">{t('Waist change')}</span>
                <span className="small">
                  {periodRecapData.body.waistCm > 0 ? '+' : ''}
                  {periodRecapData.body.waistCm} cm
                </span>
              </div>
            )}
          </div>
        )}
        {periodRecapData.totals.sessions === 0 && (
          <p className="tiny muted mt-12">
            {t('No sessions in this period yet. The recap fills in as you train.')}
          </p>
        )}
        {periodCopy === 'copied' && (
          <p className="tiny accent-text" role="status">
            {t("Summary copied to the clipboard.")}
          </p>
        )}
        {periodCopy === 'failed' && (
          <div role="status">
            <p className="tiny muted">{t("Copying was blocked by the browser. Select the text below and copy it.")}</p>
            <textarea
              className="input mt-12"
              readOnly
              rows={4}
              value={periodText}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        )}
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

      <section className="card">
        <SectionHead title={t('Monthly and yearly goals')} />
        <Stepper
          label={t('Sessions per month')}
          value={state.goals.monthlySessions}
          onChange={(v) => setGoals({ monthlySessions: v })}
          min={1}
          max={80}
        />
        <div className="divider" />
        <Stepper
          label={t('Minutes per month')}
          value={state.goals.monthlyMinutes}
          display={`${state.goals.monthlyMinutes}`}
          onChange={(v) => setGoals({ monthlyMinutes: v })}
          min={30}
          max={6000}
          step={30}
        />
        <div className="divider" />
        <Stepper
          label={t('Sessions per year')}
          value={state.goals.yearlySessions}
          onChange={(v) => setGoals({ yearlySessions: v })}
          min={1}
          max={900}
          step={4}
        />
        <div className="divider" />
        <Stepper
          label={t('Minutes per year')}
          value={state.goals.yearlyMinutes}
          display={`${state.goals.yearlyMinutes}`}
          onChange={(v) => setGoals({ yearlyMinutes: v })}
          min={60}
          max={72000}
          step={60}
        />
        <p className="tiny muted mt-12">
          {t('The month and the year are checked against these targets.')}
        </p>
      </section>

        </>
      )}

      {tab === 'Body' && (
        <>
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
        <SectionHead title={t('Body measurements')} />
        {(() => {
          const latest = latestMeasurement(state.measurements);
          const waist = measurementChange(state.measurements, 'waist');
          return (
            <>
              {latest ? (
                <div className="goal-rows">
                  {MEASUREMENT_FIELDS.map((field) =>
                    latest[field] !== undefined ? (
                      <div className="goal-row" key={field}>
                        <span className="tiny muted">{tr(FIELD_LABELS[field])}</span>
                        <span className="small">{latest[field]} cm</span>
                      </div>
                    ) : null,
                  )}
                </div>
              ) : (
                <p className="small muted">{t('No measurements yet. Add one reading to start the trend.')}</p>
              )}
              {waist !== null && (
                <p className="tiny muted mt-8">
                  {t('Waist change over 28 days')}: {waist > 0 ? '+' : ''}
                  {waist} cm
                </p>
              )}
              <div className="measure-grid mt-12">
                {MEASUREMENT_FIELDS.map((field) => (
                  <label className="field" key={field}>
                    <span className="tiny muted">
                      {tr(FIELD_LABELS[field])} · cm
                    </span>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={measureDraft[field]}
                      onChange={(event) => setMeasureDraft({ ...measureDraft, [field]: event.target.value })}
                    />
                  </label>
                ))}
              </div>
              <button type="button" className="btn btn-primary btn-sm mt-12" onClick={saveMeasurements}>
                {t('Save measurements')}
              </button>
              {measureNotice && (
                <p className="tiny accent-text mt-8" role="status">
                  {measureNotice}
                </p>
              )}
              <p className="tiny muted mt-8">{t('Measurements stay on this device and travel in the backup file.')}</p>
            </>
          );
        })()}
      </section>

      <section className="card">
        <SectionHead title={t('Progress photos')} />
        <p className="small muted">{t('Photos stay on this device. They are not part of the backup file.')}</p>
        <div className="combo-actions mt-12">
          <label className="btn btn-ghost btn-sm">
            <IconCamera size={15} /> {t('Add photo')}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void addPhoto(file);
              }}
            />
          </label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportPhotoBackup()}>
            {t('Export photos')}
          </button>
          <label className="btn btn-ghost btn-sm">
            {t('Import photos')}
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void restorePhotoBackup(file);
              }}
            />
          </label>
        </div>
        <p className="tiny muted mt-8">
          {t('Photos travel in a photo backup file. Download one before you change phones.')}
        </p>
        {photoError && (
          <p className="form-error mt-8" role="status">
            {photoError}
          </p>
        )}
        {photos.length ? (
          <div className="photo-grid mt-12">
            {photos.map((photo) => (
              <button
                key={photo.id}
                type="button"
                className="photo-thumb"
                onClick={() => setPhotoView(photo)}
              >
                <img src={photo.dataUrl} alt={t('Photo')} loading="lazy" />
                <span className="tiny muted">{shortDate(photo.date)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="tiny muted mt-12">{t('No photos yet. One photo a month is enough to see the change.')}</p>
        )}
      </section>
        </>
      )}

      {tab === 'History' && (
        <>
      <section>
        <SectionHead title={t('Sparring log')} />
        {stats.sparringSessions === 0 ? (
          <p className="small muted">
            {t('No sparring logged yet. Log a session and choose Sparring to start the record.')}
          </p>
        ) : (
          <div className="insight-row">
            <span>
              <strong>{stats.sparringSessions}</strong> {t('sessions')}
            </span>
            <span>
              <strong>{stats.sparringRounds}</strong> {t('Rounds live')}
            </span>
            <span>
              <strong>{stats.sparringPartners}</strong> {t('Partners')}
            </span>
          </div>
        )}
      </section>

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
        <p className="tiny muted mt-12">{t('Planned rest days count as neutral, not missed.')}</p>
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
        <SectionHead
          title={t("Training history")}
          action={t('Log a session')}
          onAction={() => {
            setLogNotice('');
            setManualOpen(true);
          }}
        />
        {logNotice && (
          <p className="tiny accent-text mt-8" role="status">
            {logNotice}
          </p>
        )}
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
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setLogNotice('');
                  setManualOpen(true);
                }}
              >
                {t('Log a session')}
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
              {typeof detail.workWeightKg === 'number' && detail.workWeightKg > 0 && (
                <div className="goal-row">
                  <span className="tiny muted">{t('Working weight')}</span>
                  <span className="small">
                    {weightInUnit(detail.workWeightKg, weightUnit)} {weightUnit}
                  </span>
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
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title={t('Log a session')}
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setManualOpen(false)}>
              {t('Close')}
            </button>
            <button type="button" className="btn btn-primary" onClick={saveManual}>
              {t('Save')}
            </button>
          </div>
        }
      >
        <p className="small muted">{t('Log training you did away from the app.')}</p>
        <div className="field">
          <span className="eyebrow">{t('Type')}</span>
          <div className="chip-wrap">
            {MANUAL_TYPES.map((type) => (
              <Chip key={type} active={manual.type === type} onClick={() => setManual({ ...manual, type })}>
                {tr(TYPE_META[type].label)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="eyebrow">{t('Date')}</span>
          <input
            className="input"
            type="date"
            max={dayKey()}
            value={manual.date}
            onChange={(event) => setManual({ ...manual, date: event.target.value })}
          />
        </div>
        <div className="measure-grid">
          <label className="field">
            <span className="eyebrow">{t('Minutes')}</span>
            <input
              className="input"
              inputMode="numeric"
              value={manual.minutes}
              onChange={(event) => setManual({ ...manual, minutes: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="eyebrow">{t('Rounds')}</span>
            <input
              className="input"
              inputMode="numeric"
              value={manual.rounds}
              onChange={(event) => setManual({ ...manual, rounds: event.target.value })}
            />
          </label>
        </div>
        {manual.type === 'sparring' && (
          <label className="field">
            <span className="eyebrow">{t('Sparring partner')}</span>
            <input
              className="input"
              placeholder={t('Who did you work with?')}
              value={manual.partner}
              onChange={(event) => setManual({ ...manual, partner: event.target.value })}
            />
          </label>
        )}
        <label className="field">
          <span className="eyebrow">{t('Notes')}</span>
          <textarea
            className="input textarea"
            rows={3}
            value={manual.notes}
            onChange={(event) => setManual({ ...manual, notes: event.target.value })}
          />
        </label>
      </Modal>

      <Modal
        open={photoView !== null}
        onClose={() => setPhotoView(null)}
        title={t('Photo')}
        footer={
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => photoView && void removePhoto(photoView.id)}
            >
              <IconTrash size={14} /> {t('Delete photo')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setPhotoView(null)}>
              {t('Close')}
            </button>
          </div>
        }
      >
        {photoView && (
          <>
            <img className="photo-full" src={photoView.dataUrl} alt={t('Photo')} />
            <p className="tiny muted mt-8">{shortDate(photoView.date)}</p>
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
