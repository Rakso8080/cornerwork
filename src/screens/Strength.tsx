import { useMemo, useState } from 'react';
import type { Equipment, Level } from '../types';
import type { Exercise, StrengthCategory } from '../data/strength';
import { EQUIPMENT_LABELS, EXERCISES, available, buildStrengthWorkout, strengthPool } from '../data/strength';
import { useStore } from '../lib/store';
import { makeStrengthPlan, planMinutes } from '../lib/build';
import { launch } from '../lib/start';
import { Chip, Modal, PageHead, Segmented } from '../components/ui';
import MotionFigure from '../components/MotionFigure';
import { IconArrowRight, IconCamera, IconDumbbell, IconPlay, IconShuffle } from '../components/Icons';

const CAMERA_DRILL_FOR: Record<string, string> = {
  'push-up': 'push-up',
  'incline-push-up': 'push-up',
  'plyo-pushup': 'push-up',
  'bodyweight-squat': 'squat',
  'goblet-squat': 'squat',
  'back-squat': 'squat',
  'jump-squat': 'jump-squat',
  'pull-up': 'pull-up',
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

function label(eq: Equipment) {
  return EQUIPMENT_LABELS[eq];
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
  const [exercises, setExercises] = useState<Exercise[]>(() =>
    buildStrengthWorkout(state.profile.experience, state.profile.equipment, 'Full body', 5),
  );
  const [detail, setDetail] = useState<Exercise | null>(null);

  const regenerate = (nextLevel = level, nextEquipment = equipment, nextCategory = category) => {
    setExercises(buildStrengthWorkout(nextLevel, nextEquipment, nextCategory, 5));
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
    const pool = strengthPool(level, equipment).filter((e) => !exercises.some((x) => x.id === e.id));
    if (!pool.length) return;
    const replacement = pool[Math.floor(Math.random() * pool.length)];
    setExercises((list) => list.map((e, i) => (i === index ? replacement : e)));
  };

  const totals = useMemo(() => {
    const sets = exercises.reduce((n, e) => n + e.sets, 0);
    const plan = makeStrengthPlan(exercises, level);
    return { sets, minutes: planMinutes(plan) };
  }, [exercises, level]);

  const start = () => {
    const plan = makeStrengthPlan(exercises, level, category === 'Full body' ? 'Full body strength' : `${category} strength`);
    launch(plan, navigate);
  };

  const equipmentOptions: Equipment[] = ['none', 'dumbbells', 'barbell', 'pullup-bar', 'kettlebell', 'medicine-ball', 'bands', 'full-gym'];

  return (
    <div className="screen">
      <PageHead
        eyebrow="Strength"
        title="Build the engine."
        sub="Strong legs, a braced core and a back that holds your posture in round ten."
        onBack={back}
      />

      <div className="card">
        <span className="eyebrow">Focus</span>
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
              {c}
            </Chip>
          ))}
        </div>
        <div className="mt-16">
          <span className="eyebrow">Level</span>
          <div className="mt-8">
            <Segmented
              options={LEVELS}
              value={level}
              onChange={(l) => {
                setLevel(l);
                regenerate(l, equipment, category);
              }}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <span className="eyebrow">What you have</span>
        <div className="chip-wrap mt-12">
          {equipmentOptions.map((eq) => (
            <Chip key={eq} active={equipment.includes(eq)} onClick={() => toggleEquipment(eq)}>
              {label(eq)}
            </Chip>
          ))}
        </div>
      </div>

      <section>
        <div className="row-between">
          <span className="eyebrow">{category} session</span>
          <span className="tiny muted">
            {exercises.length} exercises · {totals.sets} sets · ~{totals.minutes} min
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
                    {ex.sets} × {ex.reps} · {ex.restSec}s rest · {ex.equipment.map(label).join(' + ')}
                  </span>
                </span>
              </button>
              <button type="button" className="icon-btn" aria-label={`Swap ${ex.name}`} onClick={() => swap(i)}>
                <IconShuffle size={17} />
              </button>
            </div>
          ))}
          {!exercises.length && (
            <p className="muted small">No exercises match that equipment. Add something or switch to bodyweight.</p>
          )}
        </div>
      </section>

      <div className="session-summary card">
        <div className="summary-row">
          <div>
            <span className="eyebrow">Ready to lift</span>
            <p className="display summary-value">{totals.minutes} min</p>
          </div>
          <div className="summary-meta">
            <span>
              <IconDumbbell size={15} /> {totals.sets} sets
            </span>
            <span>{level}</span>
          </div>
        </div>
        <div className="combo-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={!exercises.length}>
            <IconPlay size={16} /> Start session
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => regenerate()}>
            <IconShuffle size={16} /> Shuffle
          </button>
        </div>
        <p className="tiny muted mt-12">
          The timer gives each set a window. Finish your reps with clean form, then use the rest.
        </p>
      </div>

      <section>
        <span className="eyebrow">Exercise library · {EXERCISES.length} movements</span>
        <div className="stack mt-12">
          {EXERCISES.filter((e) => available(equipment, e) && e.level === 'Beginner')
            .slice(0, 4)
            .map((e) => (
              <button key={e.id} type="button" className="list-card" onClick={() => setDetail(e)}>
                <span className="list-main">
                  <span className="mini-title">{e.name}</span>
                  <span className="tiny muted block">
                    {e.category} · {e.muscles.slice(0, 3).join(', ')}
                  </span>
                </span>
                <IconArrowRight size={16} />
              </button>
            ))}
        </div>
      </section>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.name ?? ''}
        footer={
          detail && (
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setDetail(null)}>
              Close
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
                <span className="eyebrow">Sets</span>
                <p className="display detail-value">{detail.sets}</p>
              </div>
              <div>
                <span className="eyebrow">Reps</span>
                <p className="display detail-value">{detail.reps}</p>
              </div>
              <div>
                <span className="eyebrow">Rest</span>
                <p className="display detail-value">{detail.restSec}s</p>
              </div>
            </div>
            <div>
              <span className="eyebrow">How</span>
              <ol className="step-list">
                {detail.how.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ol>
            </div>
            <div>
              <span className="eyebrow">Muscles</span>
              <p className="small">{detail.muscles.join(' · ')}</p>
            </div>
            {detail.safety && (
              <p className="notice">
                <strong>Safety.</strong> {detail.safety}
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
