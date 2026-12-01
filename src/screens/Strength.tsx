import { useMemo, useState } from 'react';
import { t, tr } from '../lib/i18n.ts';
import type { Equipment, Level, SessionRecord } from '../types.ts';
import type { Exercise, StrengthCategory } from '../data/strength.ts';
import {
  EQUIPMENT_LABELS,
  EXERCISES,
  STRENGTH_CATEGORIES,
  available,
  buildStrengthWorkout,
  exerciseAliases,
  strengthPool,
} from '../data/strength.ts';
import { useStore } from '../lib/store.tsx';
import { lastExerciseSession } from '../lib/stats.ts';
import { acheAreas, exerciseFitsAches } from '../lib/aches.ts';
import { relativeDate, minutes } from '../lib/format.ts';
import { makeStrengthPlan, planMinutes } from '../lib/build.ts';
import { launch } from '../lib/start.ts';
import { Chip, Modal, PageHead, Segmented } from '../components/ui.tsx';
import MotionFigure from '../components/MotionFigure.tsx';
import LiftProgress from '../components/LiftProgress.tsx';
import { platesPerSide, suggestNextLoad, warmupSets } from '../lib/training.ts';
import {
  IconArrowRight,
  IconCamera,
  IconChevronRight,
  IconDumbbell,
  IconPlay,
  IconSearch,
  IconShuffle,
} from '../components/Icons.tsx';

const CAMERA_DRILL_FOR: Record<string, string> = {
  'push-up': 'push-up',
  'incline-push-up': 'push-up',
  'plyo-pushup': 'push-up',
  'bodyweight-squat': 'squat',
  'goblet-squat': 'squat',
  'back-squat': 'squat',
  'front-squat': 'squat',
  'leg-press': 'squat',
  'jump-squat': 'jump-squat',
  'box-jump': 'jump-squat',
  'pull-up': 'pull-up',
  'chin-up': 'pull-up',
};

const CATEGORIES = ['Full body', 'Upper body', 'Lower body', 'Core', 'Explosive'] as const;
const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Advanced'];
const SLUG_TO_CATEGORY: Record<string, StrengthCategory | 'Full body'> = {
  upper: 'Upper body',
  lower: 'Lower body',
  core: 'Core',
  explosive: 'Explosive',
  'full-body': 'Full body',
};

const EQUIPMENT_OPTIONS: Equipment[] = [
  'none',
  'dumbbells',
  'barbell',
  'bench',
  'machines',
  'cable',
  'pullup-bar',
  'kettlebell',
  'medicine-ball',
  'bands',
  'full-gym',
];

function label(equipment: Equipment) {
  return EQUIPMENT_LABELS[equipment];
}

/** "Last time 3 × 8 @ 60 kg · 4 days ago" from sets the athlete actually logged. */
function lastLiftLine(sessions: SessionRecord[], exerciseId: string): string | null {
  const last = lastExerciseSession(sessions, exerciseId);
  if (!last) return null;
  const done = last.sets.filter((set) => !set.skipped);
  const reference = done[done.length - 1];
  if (!reference) return null;
  const work =
    reference.reps !== undefined
      ? `${reference.reps}`
      : reference.seconds !== undefined
        ? `${reference.seconds}s`
        : '';
  if (!work) return null;
  const load = reference.weight ? ` @ ${reference.weight} ${reference.unit}` : ' · bodyweight';
  return `Last time ${done.length} × ${work}${load} · ${relativeDate(last.session.startedAt)}`;
}

export default function Strength({
  navigate,
  back,
  initialCategory,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialCategory?: string;
}) {
  const { state } = useStore();
  const [level, setLevel] = useState<Level>(state.profile.experience);
  const [equipment, setEquipment] = useState<Equipment[]>(state.profile.equipment);
  const [category, setCategory] = useState<StrengthCategory | 'Full body'>(
    (initialCategory && SLUG_TO_CATEGORY[initialCategory]) || 'Full body',
  );
  const areas = useMemo(() => acheAreas(state.aches), [state.aches]);
  const [exercises, setExercises] = useState<Exercise[]>(() =>
    buildStrengthWorkout(
      state.profile.experience,
      state.profile.equipment,
      'Full body',
      5,
      (exercise) => exerciseFitsAches(exercise.muscles, areas),
    ),
  );
  const hiddenByAche = useMemo(
    () =>
      EXERCISES.filter((exercise) => available(state.profile.equipment, exercise)).filter(
        (exercise) => !exerciseFitsAches(exercise.muscles, areas),
      ).length,
    [areas, state.profile.equipment],
  );
  const [detail, setDetail] = useState<Exercise | null>(null);
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<StrengthCategory | 'All'>('All');
  const [view, setView] = useState<'Build' | 'Library'>('Build');

  const regenerate = (nextLevel = level, nextEquipment = equipment, nextCategory = category) => {
    setExercises(
      buildStrengthWorkout(nextLevel, nextEquipment, nextCategory, 5, (exercise) =>
        exerciseFitsAches(exercise.muscles, areas),
      ),
    );
  };

  const toggleEquipment = (eq: Equipment) => {
    const next = eq === 'none'
      ? ['none' as Equipment]
      : equipment.includes(eq)
        ? equipment.filter((e) => e !== eq).length
          ? equipment.filter((e) => e !== eq && e !== 'none')
          : ['none' as Equipment]
        : [...equipment.filter((e) => e !== 'none'), eq];
    setEquipment(next);
    regenerate(level, next);
  };

  const swap = (index: number) => {
    const pool = strengthPool(level, equipment).filter(
      (e) => !exercises.some((x) => x.id === e.id) && exerciseFitsAches(e.muscles, areas),
    );
    if (!pool.length) return;
    const replacement = pool[Math.floor(Math.random() * pool.length)];
    setExercises((list) => list.map((e, i) => (i === index ? replacement : e)));
  };

  const totals = useMemo(() => {
    const sets = exercises.reduce((n, e) => n + e.sets, 0);
    const plan = makeStrengthPlan(exercises, level);
    return { sets, minutes: planMinutes(plan) };
  }, [exercises, level]);

  const availableCount = useMemo(
    () => EXERCISES.filter((exercise) => available(equipment, exercise)).length,
    [equipment],
  );

  const lastLines = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const exercise of exercises) map.set(exercise.id, lastLiftLine(state.sessions, exercise.id));
    return map;
  }, [exercises, state.sessions]);

  const detailLast = detail ? lastLiftLine(state.sessions, detail.id) : null;

  // What the last session earned: a step up once every set hit eight reps.
  const nextLoads = useMemo(() => {
    const map = new Map<string, ReturnType<typeof suggestNextLoad>>();
    for (const exercise of exercises) map.set(exercise.id, suggestNextLoad(state.sessions, exercise.id));
    return map;
  }, [exercises, state.sessions]);
  const detailSuggestion = detail ? suggestNextLoad(state.sessions, detail.id) : null;
  const detailPlates = detailSuggestion ? platesPerSide(detailSuggestion.weight, detailSuggestion.unit) : null;
  const detailWarmups = detailSuggestion ? warmupSets(detailSuggestion.weight, detailSuggestion.unit) : [];

  const equipmentSummary =
    !equipment.length || equipment.includes('none')
      ? t('Bodyweight only')
      : equipment.filter((item) => item !== 'none').map((item) => tr(label(item))).join(' + ');

  const library = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return EXERCISES.filter((exercise) => available(equipment, exercise))
      .filter((exercise) => exerciseFitsAches(exercise.muscles, areas))
      .filter((exercise) => libraryCategory === 'All' || exercise.category === libraryCategory)
      .filter((exercise) => {
        if (!needle) return true;
        return (
          exercise.name.toLowerCase().includes(needle) ||
          exercise.muscles.some((muscle) => muscle.toLowerCase().includes(needle)) ||
          exerciseAliases(exercise).some((alias) => alias.includes(needle))
        );
      })
      .slice(0, 80);
  }, [equipment, libraryCategory, query, areas]);

  const start = () => {
    const plan = makeStrengthPlan(exercises, level, category === 'Full body' ? 'Full body strength' : `${category} strength`);
    launch(plan, navigate);
  };

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Strength')}
        title={t('Build the engine.')}
        sub={t('Strong legs, a braced core and a back that holds your posture in round ten.')}
        onBack={back}
      />

      <Segmented options={['Build', 'Library'] as const} value={view} onChange={setView} />

      {areas.length > 0 && (
        <p className="notice">
          Sparing your {areas.join(' and ')} today — {hiddenByAche} exercises are hidden while the niggle settles.
          Update it in Profile → Body.
        </p>
      )}

      {view === 'Build' && (
        <>
      <div className="card">
        <span className="eyebrow">{t('Session setup')}</span>
        <div className="chip-wrap mt-12">
          {CATEGORIES.map((c) => (
            <Chip
              key={c}
              active={category === c}
              onClick={() => {
                setCategory(c);
                regenerate(level, equipment, c);
              }}
            >
              {tr(c)}
            </Chip>
          ))}
        </div>

        <div className="setup-divider" />

        <Segmented
          options={LEVELS}
          value={level}
          onChange={(l) => {
            setLevel(l);
            regenerate(l, equipment, category);
          }}
        />

        <div className="setup-divider" />

        <button type="button" className="setup-equipment" onClick={() => setEquipmentOpen(true)}>
          <IconDumbbell size={18} />
          <span className="list-main">
            <span className="mini-title">{t('Equipment')}</span>
            <span className="tiny muted block">
              {equipmentSummary} · {t('{count} movements', { count: availableCount })}
            </span>
          </span>
          <IconChevronRight size={16} />
        </button>
      </div>

      <section>
        <div className="row-between">
          <span className="eyebrow">{t('{category} session', { category: tr(category) })}</span>
          <span className="tiny muted">
            {t('{count} exercises · {sets} sets · ~{minutes} min', {
              count: exercises.length,
              sets: totals.sets,
              minutes: totals.minutes,
            })}
          </span>
        </div>
        <div className="stack mt-12">
          {exercises.map((ex, i) => (
            <div key={`${ex.id}-${i}`} className="exercise-row card">
              <button type="button" className="exercise-main" onClick={() => setDetail(ex)}>
                <span className="exercise-thumb">
                  <MotionFigure exerciseId={ex.id} compact speed={1 + i * 0.04} />
                </span>
                <span className="list-main">
                  <span className="mini-title">{ex.name}</span>
                  <span className="tiny muted block">
                    {ex.sets} × {ex.reps} · {t('{count}s rest', { count: ex.restSec })} ·{' '}
                    {ex.equipment.map((item) => tr(label(item))).join(' + ')}
                  </span>
                  {lastLines.get(ex.id) && (
                    <span className="tiny last-lift block">{lastLines.get(ex.id)}</span>
                  )}
                  {nextLoads.get(ex.id) && (
                    <span className="tiny accent-text block">
                      {nextLoads.get(ex.id)!.reason === 'progress'
                        ? t('Next: {weight} {unit} — every set cleared eight reps.', {
                            weight: nextLoads.get(ex.id)!.weight,
                            unit: nextLoads.get(ex.id)!.unit,
                          })
                        : t('Next: hold {weight} {unit} and own every rep.', {
                            weight: nextLoads.get(ex.id)!.weight,
                            unit: nextLoads.get(ex.id)!.unit,
                          })}
                    </span>
                  )}
                </span>
              </button>
              <button type="button" className="icon-btn" aria-label={t('Swap {name}', { name: ex.name })} onClick={() => swap(i)}>
                <IconShuffle size={17} />
              </button>
            </div>
          ))}
          {!exercises.length && (
            <p className="muted small">{t('No exercises match that equipment. Add something or switch to bodyweight.')}</p>
          )}
        </div>
      </section>

      <div className="session-summary strength-summary card">
        <div className="summary-row">
          <div>
            <span className="eyebrow">{t('Ready to lift')}</span>
            <p className="display summary-value">{minutes(totals.minutes)}</p>
          </div>
          <div className="summary-meta">
            <span>
              <IconDumbbell size={15} /> {t('{count} sets', { count: totals.sets })}
            </span>
            <span>{tr(level)}</span>
          </div>
        </div>
        <div className="combo-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={!exercises.length}>
            <IconPlay size={16} /> {t('Start session')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => regenerate()}>
            <IconShuffle size={16} /> {t('Shuffle')}
          </button>
        </div>
        <p className="tiny muted mt-12">
          {t("The timer gives each set a window. Finish your reps with clean form, then use the rest.")}
        </p>
      </div>
        </>
      )}

      {view === 'Library' && (
      <section>
        <div className="row-between">
          <span className="eyebrow">Exercise library · {availableCount}</span>
          {library.length !== availableCount && <span className="tiny muted">{library.length} shown</span>}
        </div>
        <div className="library-search mt-12">
          <IconSearch size={16} />
          <input
            type="search"
            value={query}
            placeholder={t('Search bench, cable, hamstrings…')}
            aria-label={t('Search the exercise library')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="chip-wrap mt-8">
          <Chip active={libraryCategory === 'All'} onClick={() => setLibraryCategory('All')}>
            All
          </Chip>
          {STRENGTH_CATEGORIES.map((c) => (
            <Chip key={c} active={libraryCategory === c} onClick={() => setLibraryCategory(c)}>
              {tr(c)}
            </Chip>
          ))}
        </div>
        <div className="stack mt-12">
          {library.map((ex) => (
            <button key={ex.id} type="button" className="list-card" onClick={() => setDetail(ex)}>
              <span className="list-main">
                <span className="mini-title">{ex.name}</span>
                <span className="tiny muted block">
                  {ex.category} · {ex.equipment.map(label).join(' + ')} · {ex.muscles.slice(0, 3).join(', ')}
                </span>
              </span>
              <IconArrowRight size={16} />
            </button>
          ))}
          {!library.length && (
            <p className="muted small">{t('No movements match that search with your equipment.')}</p>
          )}
        </div>
      </section>
      )}

      <Modal
        open={equipmentOpen}
        onClose={() => setEquipmentOpen(false)}
        title={t('What do you have?')}
        footer={
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setEquipmentOpen(false)}>
            Done
          </button>
        }
      >
        <p className="small muted">
          {t("The session and the library only use what you pick here. Bodyweight is always included.")}
        </p>
        <div className="chip-wrap mt-12">
          {EQUIPMENT_OPTIONS.map((eq) => (
            <Chip key={eq} active={equipment.includes(eq)} onClick={() => toggleEquipment(eq)}>
              {label(eq)}
            </Chip>
          ))}
        </div>
        <p className="tiny muted mt-16">{t('{count} movements available with this setup.', { count: availableCount })}</p>
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.name ?? ''}
        footer={
          detail && (
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setDetail(null)}>
              {t("Close")}
            </button>
          )
        }
      >
        {detail && (
          <div className="stack">
            <MotionFigure exerciseId={detail.id} label={detail.name} />
            <div className="chip-wrap">
              <span className="chip chip-static">{detail.category}</span>
              <span className="chip chip-static">{detail.level}</span>
              {detail.equipment.map((e) => (
                <span key={e} className="chip chip-static">
                  {label(e)}
                </span>
              ))}
            </div>
            <div className="detail-grid">
              <div>
                <span className="eyebrow">{t('Sets')}</span>
                <p className="display detail-value">{detail.sets}</p>
              </div>
              <div>
                <span className="eyebrow">{t('Reps')}</span>
                <p className="display detail-value">{detail.reps}</p>
              </div>
              <div>
                <span className="eyebrow">{t('Rest')}</span>
                <p className="display detail-value">{detail.restSec}s</p>
              </div>
            </div>
            {detailLast && (
              <p className="notice last-lift-note">{detailLast}. Your next set starts at that weight.</p>
            )}
            {detailSuggestion && (
              <div className="field">
                <span className="eyebrow">{t('On the bar')}</span>
                <p className="small">
                  {detailSuggestion.reason === 'progress'
                    ? t('{weight} {unit} — up {step} from last time, because every set cleared eight reps.', {
                        weight: detailSuggestion.weight,
                        unit: detailSuggestion.unit,
                        step: Math.round((detailSuggestion.weight - detailSuggestion.from) * 10) / 10,
                      })
                    : t('{weight} {unit} again. Add reps before you add plates.', {
                        weight: detailSuggestion.weight,
                        unit: detailSuggestion.unit,
                      })}
                </p>
                {detailPlates && detailPlates.perSide.length > 0 && (
                  <p className="tiny muted">
                    {t('{bar} {unit} bar + {plates} per side{left}', {
                      bar: detailPlates.bar,
                      unit: detailPlates.unit,
                      plates: detailPlates.perSide.join(' + '),
                      left: detailPlates.left > 0 ? t(' · {left} {unit} not reachable with these plates', { left: detailPlates.left, unit: detailPlates.unit }) : '',
                    })}
                  </p>
                )}
                {detailWarmups.length > 0 && (
                  <p className="tiny muted">
                    {t('Warm-up: {sets} {unit}', { sets: detailWarmups.join(' · '), unit: detailSuggestion.unit })}
                  </p>
                )}
              </div>
            )}
            <div>
              <span className="eyebrow">{t('Your progress')}</span>
              <LiftProgress sessions={state.sessions} exerciseId={detail.id} />
            </div>
            <div>
              <span className="eyebrow">{t('How')}</span>
              <ol className="step-list">
                {detail.how.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ol>
            </div>
            <div>
              <span className="eyebrow">{t('Muscles')}</span>
              <p className="small">{detail.muscles.join(' · ')}</p>
            </div>
            {detail.safety && (
              <p className="notice">
                <strong>{t('Safety.')}</strong> {detail.safety}
              </p>
            )}
            <p className="small muted">
              Easier alternative: <strong className="text">{detail.alt}</strong>
            </p>
            {CAMERA_DRILL_FOR[detail.id] && (
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => navigate(`camera/${CAMERA_DRILL_FOR[detail.id]}`)}
              >
                <IconCamera size={16} /> Count my reps with the camera
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
