import { useState } from 'react';
import { getLang, t } from '../lib/i18n.ts';
import type { ParsedBlock, ParsedWorkout } from '../lib/parse-plan.ts';
import { mergeParsedWorkouts, parsePlanText, parsedToWorkout, planTypeFor } from '../lib/parse-plan.ts';
import { aiConfigured, generatePlan, getAiSettings } from '../lib/ai.ts';
import { useStore } from '../lib/store.tsx';
import { MAX_BLOCKS, MAX_ROUNDS, MIN_BLOCK_SEC, MIN_ROUNDS, customPlan } from '../lib/custom.ts';
import { launch } from '../lib/start.ts';
import { clamp } from '../lib/format.ts';
import { PageHead } from '../components/ui.tsx';
import { IconArrowRight, IconCheck, IconPlay, IconSparkle, IconTrash } from '../components/Icons.tsx';

const SAMPLE = `Push day
Bench press 4x6
Incline dumbbell press 3x10
Lat pulldown 3x12
Lateral raise 3x15
Rope pushdown 3x12
Rest 90s between sets`;

function shortDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${min}:${String(rest).padStart(2, '0')}` : `${min}m`;
}

export default function ImportPlan({
  navigate,
  back,
}: {
  navigate: (path: string) => void;
  back: () => void;
}) {
  const { state, saveCustomWorkout } = useStore();
  const [text, setText] = useState('');
  const [workouts, setWorkouts] = useState<ParsedWorkout[]>([]);
  const [busy, setBusy] = useState<'read' | 'ai' | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const canUseAi = aiConfigured();

  const readLocally = () => {
    setError('');
    setSaved('');
    if (!text.trim()) {
      setError(t('Paste a workout first.'));
      return;
    }
    setBusy('read');
    const parsed = parsePlanText(text);
    setBusy(null);
    if (!parsed.length) {
      setWorkouts([]);
      setError(t('No exercises found. Put one exercise per line, like “Bench press 4x6”.'));
      return;
    }
    setWorkouts(mergeParsedWorkouts(parsed));
  };

  const writeWithAi = async () => {
    setError('');
    setSaved('');
    if (!text.trim()) {
      setError(t('Paste a workout first.'));
      return;
    }
    setBusy('ai');
    try {
      const parsed = await generatePlan(
        text,
        {
          level: state.profile.experience,
          equipment: state.profile.equipment,
          goal: state.profile.goal,
          limitations: state.profile.limitations,
          minutes: state.profile.duration,
        },
        getLang(),
      );
      setWorkouts(mergeParsedWorkouts(parsed));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('The AI request failed.'));
    } finally {
      setBusy(null);
    }
  };

  const patchWorkout = (index: number, patch: Partial<ParsedWorkout>) => {
    setWorkouts((list) => list.map((workout, i) => (i === index ? { ...workout, ...patch } : workout)));
    setSaved('');
  };

  const patchBlock = (workoutIndex: number, blockIndex: number, patch: Partial<ParsedBlock>) => {
    setWorkouts((list) =>
      list.map((workout, i) =>
        i === workoutIndex
          ? { ...workout, blocks: workout.blocks.map((block, j) => (j === blockIndex ? { ...block, ...patch } : block)) }
          : workout,
      ),
    );
    setSaved('');
  };

  const removeBlock = (workoutIndex: number, blockIndex: number) => {
    setWorkouts((list) =>
      list.map((workout, i) =>
        i === workoutIndex ? { ...workout, blocks: workout.blocks.filter((_, j) => j !== blockIndex) } : workout,
      ),
    );
    setSaved('');
  };

  const save = (startFirst: boolean) => {
    const ready = workouts.filter((workout) => workout.blocks.length);
    if (!ready.length) {
      setError(t('Nothing to save yet. Read the text locally first.'));
      return;
    }
    const built = ready.map(parsedToWorkout);
    built.forEach(saveCustomWorkout);
    if (startFirst) {
      launch(customPlan(built[0], planTypeFor(ready[0])), navigate);
      return;
    }
    setSaved(`Saved ${built.length} workout${built.length === 1 ? '' : 's'} to My workouts.`);
  };

  const usedAi = workouts.some((workout) => workout.source === 'ai');

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('Import')}
        title={t('Paste a workout.')}
        sub={t('Paste a workout or plan from Notes. Sets and reps become a session you can edit, save and start. Nothing is uploaded unless you use AI.')}
        onBack={back}
      />

      <section className="card">
        <label className="field">
          <span className="eyebrow">{t('Your text')}</span>
          <textarea
            className="input textarea import-text"
            rows={8}
            maxLength={8000}
            placeholder={SAMPLE}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setSaved('');
            }}
          />
        </label>

        <div className="combo-actions">
          <button type="button" className="btn btn-primary" onClick={readLocally} disabled={busy !== null}>
            {busy === 'read' ? t('Reading…') : t('Read locally')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void writeWithAi()}
            disabled={busy !== null || !canUseAi}
          >
            <IconSparkle size={15} /> {busy === 'ai' ? t('Writing…') : t('Write with AI')}
          </button>
        </div>

        {!canUseAi && (
          <p className="tiny muted mt-12">
            {t('AI needs a key on this device. Add one in')}{' '}
            <button type="button" className="text-link" onClick={() => navigate('profile')}>
              {t('Profile')}
            </button>{' '}
            {t('→ AI plan writer. Reading the text works without it.')}
          </p>
        )}
        {canUseAi && getAiSettings() && (
          <p className="tiny muted mt-12">
            {t("Reading happens on this device. “Write with AI” uses your saved key, model and base URL.")}
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <div className="install-state mt-12">
            <IconCheck size={17} />
            <p className="small">{saved}</p>
          </div>
        )}
        {saved && (
          <button type="button" className="text-link mt-8" onClick={() => navigate('custom')}>
            Open My workouts <IconArrowRight size={13} />
          </button>
        )}
      </section>

      {workouts.length > 0 && (
        <section>
          <div className="row-between">
            <span className="eyebrow">
              {workouts.length} session{workouts.length === 1 ? '' : 's'} · {usedAi ? 'AI' : 'read locally'}
            </span>
            <span className="tiny muted">{t('Edit anything before saving')}</span>
          </div>

          <div className="stack mt-12">
            {workouts.map((workout, workoutIndex) => (
              <div key={`${workout.name}-${workoutIndex}`} className="card import-session">
                <div className="import-session-head">
                  <span className="builder-index display">{String(workoutIndex + 1).padStart(2, '0')}</span>
                  <input
                    className="input builder-label"
                    value={workout.name}
                    maxLength={40}
                    aria-label={`Session ${workoutIndex + 1} name`}
                    onChange={(event) => patchWorkout(workoutIndex, { name: event.target.value })}
                  />
                </div>

                <div className="stack">
                  {workout.blocks.map((block, blockIndex) => (
                    <div key={`${block.label}-${blockIndex}`} className="import-block">
                      <div className="builder-block-head">
                        <input
                          className="input builder-label"
                          value={block.label}
                          maxLength={28}
                          aria-label={`Exercise ${blockIndex + 1} name`}
                          onChange={(event) => patchBlock(workoutIndex, blockIndex, { label: event.target.value })}
                        />
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${block.label || 'exercise'}`}
                          onClick={() => removeBlock(workoutIndex, blockIndex)}
                        >
                          <IconTrash size={16} />
                        </button>
                      </div>

                      <p className="tiny muted">
                        {block.reps ? `${block.sets} × ${block.reps}` : `${block.sets} round${block.sets === 1 ? '' : 's'}`}
                        {' · '}
                        {block.exerciseId ? 'matched to the library' : 'kept as written'}
                      </p>
                      {block.hint && /\b\d+\s*(?:kg|lbs?)\b|@/i.test(block.hint) && (
                        <p className="tiny muted">Kept from your text: {block.hint}</p>
                      )}

                      <div className="import-controls">
                        <div className="import-control">
                          <span className="eyebrow">{t('Work')}</span>
                          <div className="import-steppers">
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Decrease work time for ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, {
                                  seconds: clamp(block.seconds - 15, MIN_BLOCK_SEC, 900),
                                })
                              }
                            >
                              −15
                            </button>
                            <span className="import-value">{shortDuration(block.seconds)}</span>
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Increase work time for ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, {
                                  seconds: clamp(block.seconds + 15, MIN_BLOCK_SEC, 900),
                                })
                              }
                            >
                              +15
                            </button>
                          </div>
                        </div>

                        <div className="import-control">
                          <span className="eyebrow">{t('Sets')}</span>
                          <div className="import-steppers">
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Remove a set of ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, {
                                  sets: clamp(block.sets - 1, MIN_ROUNDS, MAX_ROUNDS),
                                })
                              }
                            >
                              −
                            </button>
                            <span className="import-value">×{block.sets}</span>
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Add a set of ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, {
                                  sets: clamp(block.sets + 1, MIN_ROUNDS, MAX_ROUNDS),
                                })
                              }
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="import-control">
                          <span className="eyebrow">{t('Reps')}</span>
                          <input
                            className="input import-reps-input"
                            value={block.reps ?? ''}
                            maxLength={16}
                            placeholder={t('Timed')}
                            aria-label={`Reps per set for ${block.label}`}
                            onChange={(event) =>
                              patchBlock(workoutIndex, blockIndex, {
                                reps: event.target.value || undefined,
                              })
                            }
                            onBlur={(event) =>
                              patchBlock(workoutIndex, blockIndex, {
                                reps: event.target.value.trim() || undefined,
                              })
                            }
                          />
                        </div>

                        <div className="import-control">
                          <span className="eyebrow">{t('Rest')}</span>
                          <div className="import-steppers">
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Decrease rest for ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, { restSec: clamp(block.restSec - 15, 0, 300) })
                              }
                            >
                              −15
                            </button>
                            <span className="import-value">{block.restSec ? shortDuration(block.restSec) : 'None'}</span>
                            <button
                              type="button"
                              className="stepper-btn"
                              aria-label={`Increase rest for ${block.label}`}
                              onClick={() =>
                                patchBlock(workoutIndex, blockIndex, { restSec: clamp(block.restSec + 15, 0, 300) })
                              }
                            >
                              +15
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {workout.blocks.length >= MAX_BLOCKS && (
                  <p className="tiny muted">Only the first {MAX_BLOCKS} exercises fit in one workout.</p>
                )}
                {workout.note && <p className="tiny muted">{workout.note}</p>}
              </div>
            ))}
          </div>

          <div className="builder-actions mt-16">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => save(true)}>
              <IconPlay size={16} /> Save &amp; start first
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => save(false)}>
              Save all {workouts.length > 1 ? `(${workouts.length})` : ''}
            </button>
          </div>
        </section>
      )}

      {!workouts.length && (
        <section className="card empty-builder">
          <span className="empty-icon">
            <IconSparkle size={24} />
          </span>
          <p className="display">{t('One line per exercise.')}</p>
          <p className="small muted">
            “Bench press 4x6”, “Leg press 3 sets of 12”, “Bench press 60 kg 3×8”, “Treadmill 20 min”. Headings like
            “Push day” or “Day 2” split it into separate workouts. Sets and reps are kept, and weights stay on the line
            for reference.
          </p>
        </section>
      )}
    </div>
  );
}
