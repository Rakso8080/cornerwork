import { useMemo, useState } from 'react';
import { t } from '../lib/i18n.ts';
import { QRCodeSVG } from 'qrcode.react';
import type { CustomBlock, CustomWorkout } from '../types.ts';
import { useStore } from '../lib/store.tsx';
import { launch } from '../lib/start.ts';
import {
  MAX_BLOCKS,
  MAX_BLOCK_SEC,
  MAX_ROUNDS,
  MIN_BLOCK_SEC,
  MIN_ROUNDS,
  blankBlock,
  blockRest,
  blockRounds,
  blankWorkout,
  customPlan,
  customWorkoutTemplates,
  customWorkoutType,
  workoutSeconds,
} from '../lib/custom.ts';
import { workoutLink, decodeWorkout } from '../lib/share.ts';
import { Modal, PageHead, SectionHead } from '../components/ui.tsx';
import {
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconGlove,
  IconPlay,
  IconPlus,
  IconQr,
  IconSparkle,
  IconTimer,
  IconTrash,
} from '../components/Icons.tsx';

function duration(workout: CustomWorkout) {
  const total = workoutSeconds(workout);
  const min = Math.floor(total / 60);
  const sec = total % 60;
  if (min === 0) return `${sec}s`;
  return sec ? `${min}m ${sec}s` : `${min} min`;
}

function shortDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec ? `${min}:${String(sec).padStart(2, '0')}` : `${min}m`;
}

export default function CustomWorkouts({
  navigate,
  back,
  initialId,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialId?: string;
}) {
  const { state, saveCustomWorkout, deleteCustomWorkout } = useStore();
  const incoming = useMemo(() => (initialId ? decodeWorkout(initialId) : null), [initialId]);
  const existing = initialId && !incoming ? state.customWorkouts.find((w) => w.id === initialId) : undefined;
  const [draft, setDraft] = useState<CustomWorkout | null>(() => incoming ?? (initialId ? existing ?? blankWorkout() : null));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [shared, setShared] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareError, setShareError] = useState('');

  const total = useMemo(() => (draft ? workoutSeconds(draft) : 0), [draft]);

  const patch = (p: Partial<CustomWorkout>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    setSaved(false);
  };

  const patchBlock = (id: string, p: Partial<CustomBlock>) => {
    setDraft((d) => (d ? { ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...p } : b)) } : d));
    setSaved(false);
  };

  const move = (index: number, direction: -1 | 1) => {
    if (!draft) return;
    const target = index + direction;
    if (target < 0 || target >= draft.blocks.length) return;
    const blocks = [...draft.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    patch({ blocks });
  };

  const removeBlock = (id: string) => {
    if (!draft) return;
    patch({ blocks: draft.blocks.filter((b) => b.id !== id) });
  };

  const addBlock = (afterIndex?: number) => {
    if (!draft || draft.blocks.length >= MAX_BLOCKS) return;
    const block = blankBlock(t('Exercise'), 120, 3, 30);
    if (afterIndex === undefined) {
      patch({ blocks: [...draft.blocks, block] });
      return;
    }
    const blocks = [...draft.blocks];
    blocks.splice(afterIndex + 1, 0, block);
    patch({ blocks });
  };

  const save = (start: boolean) => {
    if (!draft) return;
    const workout: CustomWorkout = {
      ...draft,
      name: draft.name.trim() || t('Custom workout'),
    };
    saveCustomWorkout(workout);
    setDraft(workout);
    setSaved(true);
    if (start) launch(customPlan(workout, customWorkoutType(workout)), navigate);
  };

  const copyShareLink = async () => {
    if (!draft) return;
    setShareError('');
    try {
      await navigator.clipboard.writeText(workoutLink(draft));
      setShared(true);
    } catch {
      setShareError(t('Copying was blocked. Select the link and copy it manually.'));
    }
  };

  const shareLink = draft ? workoutLink(draft) : '';

  const applyTemplate = (templateId: string) => {
    const template = customWorkoutTemplates().find((t) => t.id === templateId);
    if (!template) return;
    setDraft({
      ...blankWorkout(),
      name: template.name,
      note: template.note,
      blocks: template.blocks,
    });
    setSaved(false);
  };

  if (draft) {
    return (
      <div className="screen">
        <PageHead
          eyebrow={t('Builder')}
          title={state.customWorkouts.some((w) => w.id === draft.id) ? t('Edit workout.') : t('New workout.')}
          sub={t('Your blocks, your clock. Add reps for strength work, or leave them blank for timed rounds.')}
          onBack={() => setDraft(null)}
        />

        {incoming && !saved && (
          <p className="notice">{t('Workout received. Save it to add it to My Workouts.')}</p>
        )}

        <section className="card">
          <label className="field">
            <span className="eyebrow">{t('Name')}</span>
            <input
              className="input"
              value={draft.name}
              maxLength={40}
              placeholder={t('e.g. Saturday bag work')}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="eyebrow">{t('Note to yourself (optional)')}</span>
            <input
              className="input"
              value={draft.note}
              maxLength={120}
              placeholder={t('Keep the jab long. Last round is all body.')}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </label>
          <div className="builder-total">
            <span className="display">{duration(draft)}</span>
            <span className="tiny muted">
              {draft.blocks.length} blocks · saved on this device
            </span>
          </div>
        </section>

        <section>
          <SectionHead title={t('Exercises')} />
          <div className="stack">
            {draft.blocks.map((block, index) => (
              <div key={block.id} className="builder-block card">
                <div className="builder-block-head">
                  <span className="builder-index display">{String(index + 1).padStart(2, '0')}</span>
                  <input
                    className="input builder-label"
                    value={block.label}
                    maxLength={28}
                    aria-label={`Block ${index + 1} label`}
                    onChange={(e) => patchBlock(block.id, { label: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn builder-order-btn"
                    aria-label={`${t('Move up')} ${block.label || t('Exercise')}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <IconArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn builder-order-btn"
                    aria-label={`${t('Move down')} ${block.label || t('Exercise')}`}
                    disabled={index === draft.blocks.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <IconArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${block.label || 'block'}`}
                    onClick={() => removeBlock(block.id)}
                  >
                    <IconTrash size={17} />
                  </button>
                </div>
                <div className="builder-control-block">
                  <span className="eyebrow">{t('Work per round')}</span>
                  <div className="builder-seconds">
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Decrease work time by 15 seconds')}
                      onClick={() => patchBlock(block.id, { seconds: Math.max(MIN_BLOCK_SEC, block.seconds - 15) })}
                    >
                      −15
                    </button>
                    <span className="display builder-sec-value">{shortDuration(block.seconds)}</span>
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Increase work time by 15 seconds')}
                      onClick={() => patchBlock(block.id, { seconds: Math.min(MAX_BLOCK_SEC, block.seconds + 15) })}
                    >
                      +15
                    </button>
                  </div>
                  <div className="builder-presets">
                    {[30, 60, 120, 180].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`chip${block.seconds === sec ? ' is-on' : ''}`}
                        onClick={() => patchBlock(block.id, { seconds: sec })}
                      >
                        {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="builder-control-block">
                  <span className="eyebrow">{t('Rounds')}</span>
                  <div className="builder-seconds">
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Remove one round')}
                      onClick={() =>
                        patchBlock(block.id, {
                          rounds: Math.max(MIN_ROUNDS, blockRounds(block) - 1),
                        })
                      }
                    >
                      −
                    </button>
                    <span className="display builder-sec-value">×{blockRounds(block)}</span>
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Add one round')}
                      onClick={() =>
                        patchBlock(block.id, {
                          rounds: Math.min(MAX_ROUNDS, blockRounds(block) + 1),
                        })
                      }
                    >
                      +
                    </button>
                  </div>
                  <div className="builder-presets">
                    {[1, 3, 5].map((rounds) => (
                      <button
                        key={rounds}
                        type="button"
                        className={`chip${blockRounds(block) === rounds ? ' is-on' : ''}`}
                        onClick={() => patchBlock(block.id, { rounds })}
                      >
                        {rounds}×
                      </button>
                    ))}
                  </div>
                </div>

                <div className="builder-control-block">
                  <span className="eyebrow">{t('Reps per set')}</span>
                  <input
                    className="input builder-reps"
                    value={block.reps ?? ''}
                    maxLength={16}
                    placeholder={t('Timed — no reps')}
                    aria-label={`Reps per set for ${block.label || 'block'}`}
                    onChange={(event) => patchBlock(block.id, { reps: event.target.value || undefined })}
                    onBlur={(event) => patchBlock(block.id, { reps: event.target.value.trim() || undefined })}
                  />
                  <div className="builder-presets">
                    {['5', '8', '10', '12'].map((reps) => (
                      <button
                        key={reps}
                        type="button"
                        className={`chip${block.reps === reps ? ' is-on' : ''}`}
                        onClick={() => patchBlock(block.id, { reps })}
                      >
                        {reps} reps
                      </button>
                    ))}
                    {block.reps && (
                      <button type="button" className="chip" onClick={() => patchBlock(block.id, { reps: undefined })}>
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="builder-control-block">
                  <span className="eyebrow">{t('Rest after each round')}</span>
                  <div className="builder-seconds">
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Decrease rest by 15 seconds')}
                      onClick={() => patchBlock(block.id, { restSec: Math.max(0, blockRest(block) - 15) })}
                    >
                      −15
                    </button>
                    <span className="display builder-sec-value">{blockRest(block) ? shortDuration(blockRest(block)) : 'None'}</span>
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label={t('Increase rest by 15 seconds')}
                      onClick={() => patchBlock(block.id, { restSec: Math.min(MAX_BLOCK_SEC, blockRest(block) + 15) })}
                    >
                      +15
                    </button>
                  </div>
                  <div className="builder-presets">
                    {[0, 30, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`chip${blockRest(block) === sec ? ' is-on' : ''}`}
                        onClick={() => patchBlock(block.id, { restSec: sec })}
                      >
                        {sec === 0 ? 'None' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="builder-move">
                  <button type="button" className="text-link" onClick={() => addBlock(index)}>
                    {t('Insert after')}
                  </button>
                </div>
              </div>
            ))}
            {!draft.blocks.length && (
              <div className="empty">
                <p className="display">{t('No blocks yet.')}</p>
                <p className="small muted">{t('Add an exercise, set its rounds, work time, reps and rest, then add the next one.')}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-block mt-12"
            onClick={() => addBlock()}
            disabled={draft.blocks.length >= MAX_BLOCKS}
          >
            <IconPlus size={15} /> Add exercise
          </button>
        </section>

        <section className="card">
          <SectionHead title={t('Quick fill')} />
          <p className="tiny muted">{t('Add a set of blocks in one tap, then adjust the times.')}</p>
          <div className="chip-wrap mt-12">
            <button
              type="button"
              className="chip"
              onClick={() =>
                patch({
                  blocks: [...draft.blocks, blankBlock('Intervals', 30, 2, 15)],
                })
              }
            >
              + 2 × 30s intervals
            </button>
            <button
              type="button"
              className="chip"
              onClick={() =>
                patch({
                  blocks: [...draft.blocks, blankBlock('Round', 180, 3, 60)],
                })
              }
            >
              + 3 × 3 min rounds
            </button>
            <button
              type="button"
              className="chip"
              onClick={() =>
                patch({
                  blocks: [
                    ...draft.blocks,
                    blankBlock('Push-ups', 40, 3, 20),
                    blankBlock('Squats', 40, 3, 20),
                    blankBlock('Plank', 40, 3, 20),
                  ],
                })
              }
            >
              + circuit
            </button>
          </div>
        </section>

        <div className="builder-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => save(true)} disabled={!draft.blocks.length}>
            <IconPlay size={16} />{t("Save & start")}</button>
          <button type="button" className="btn btn-ghost" onClick={() => save(false)} disabled={!draft.blocks.length}>
            {saved ? t('Saved') : t('Save only')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!draft.blocks.length}
            onClick={() => {
              setShareError('');
              setShared(false);
              setShareOpen(true);
            }}
          >
            <IconQr size={15} /> Share
          </button>
        </div>

        <Modal open={shareOpen} onClose={() => setShareOpen(false)} title={t('Share this workout')}>
          <p className="small muted">{t("Anyone with this link or QR can open the workout and save it into My Workouts. It does not need a Circle account.")}</p>
          <div className="qr-card mt-12">
            <div className="qr-code-wrap">
              <QRCodeSVG value={shareLink} size={214} bgColor="#ffffff" fgColor="#111111" />
            </div>
            <p className="display qr-code-label">{draft.name || t('Custom workout')}</p>
            <div className="circle-actions">
              <button type="button" className="btn btn-primary" onClick={() => void copyShareLink()}>
                {shared ? 'Link copied' : t('Copy workout link')}
              </button>
            </div>
            {shareError && <p className="form-error">{shareError}</p>}
          </div>
        </Modal>
        {state.customWorkouts.some((w) => w.id === draft.id) ? (
          <button
            type="button"
            className="text-link danger-link center-block"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              deleteCustomWorkout(draft.id);
              setDraft(null);
            }}
          >
            {confirmDelete ? t('Tap again to delete this workout') : t('Delete workout')}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="screen">
      <PageHead
        eyebrow={t('My workouts')}
        title={t('Built by you.')}
        sub={t('Save the sessions you actually repeat. They run on the same clock, with your names and your times.')}
        onBack={back}
      />

      <div className="builder-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => setDraft(blankWorkout())}>
          <IconPlus size={16} /> {t('New workout')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('import')}>
          <IconSparkle size={15} />{t("Paste a workout")}</button>
      </div>

      {state.customWorkouts.length > 0 ? (
        <section>
          <SectionHead title={`Saved · ${state.customWorkouts.length}`} />
          <div className="stack">
            {state.customWorkouts.map((w) => (
              <div key={w.id}>
              <div className="custom-row card">
                <button type="button" className="custom-main" onClick={() => setDraft(w)}>
                  <span className="builder-index display">{String(w.blocks.length).padStart(2, '0')}</span>
                  <span className="list-main">
                    <span className="mini-title">{w.name}</span>
                    <span className="tiny muted block">
                      {duration(w)} ·{' '}
                      {w.blocks
                        .map((b) => `${b.label} ×${blockRounds(b)}${b.reps ? ` · ${b.reps} reps` : ''}`)
                        .slice(0, 3)
                        .join(' · ')}
                      {w.blocks.length > 3 ? ' …' : ''}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => launch(customPlan(w, customWorkoutType(w)), navigate)}
                  aria-label={`Start ${w.name}`}
                >
                  <IconPlay size={14} /> Start
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete ${w.name}`}
                  aria-expanded={deleteId === w.id}
                  onClick={() => setDeleteId(deleteId === w.id ? null : w.id)}
                >
                  <IconTrash size={16} />
                </button>
              </div>
              {deleteId === w.id && (
                <div className="circle-actions mt-8">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      deleteCustomWorkout(w.id);
                      setDeleteId(null);
                    }}
                  >
                    Delete “{w.name}”
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteId(null)}>
                    Keep
                  </button>
                </div>
              )}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="card empty-builder">
          <span className="empty-icon">
            <IconTimer size={26} />
          </span>
          <p className="display">{t('Build your first session.')}</p>
          <p className="small muted">{t("Add each exercise once with its rounds, work time, reps and rest. The timer expands the whole session for you. Name it, save it, and it stays here.")}</p>
        </section>
      )}

      <section>
        <SectionHead title={t('Start from a template')} />
        <div className="stack">
          {customWorkoutTemplates().map((t) => (
            <button key={t.id} type="button" className="list-card" onClick={() => applyTemplate(t.id)}>
              <span className="train-icon sm">
                <IconGlove size={18} />
              </span>
              <span className="list-main">
                <span className="mini-title">{t.name}</span>
                <span className="tiny muted block">{t.note}</span>
              </span>
              <IconArrowRight size={16} />
            </button>
          ))}
        </div>
      </section>

      <p className="tiny muted center">
        {t("Custom workouts are stored in this browser with the rest of your training data. Export them from Profile.")}
      </p>
    </div>
  );
}
