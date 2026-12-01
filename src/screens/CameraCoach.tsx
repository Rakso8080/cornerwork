import { t, tr } from '../lib/i18n.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { CameraDrill, Landmark } from '../lib/camera.ts';
import {
  CAMERA_DRILLS,
  bodyFrame,
  drillById,
  guardPercent,
  newCounter,
  newShadow,
  punchRate,
  smoothLandmarks,
  stepCounter,
  stepShadow,
} from '../lib/camera.ts';
import { POSE_CONNECTIONS, loadPoseLandmarker } from '../lib/pose.ts';
import { coachAudio } from '../lib/audio.ts';
import { useStore } from '../lib/store.tsx';
import { sessionMinutes, uid, xpFor } from '../lib/format.ts';
import { PUNCHES } from '../data/combinations.ts';
import {
  PAD_DIFFICULTY,
  padAccuracy,
  pickCombo,
  sideForToken,
  slipVerdict,
  tokenSpeech,
  type PadCombo,
  type PadDifficulty,
  type PadSide,
} from '../lib/pads.ts';
import { hasSeen, markSeen } from '../lib/tutorial.ts';
import MotionFigure from '../components/MotionFigure.tsx';
import TechniqueFigure from '../components/TechniqueFigure.tsx';
import Confetti from '../components/Confetti.tsx';
import { Chip, Modal, Stepper } from '../components/ui.tsx';
import {
  IconArrowRight,
  IconCamera,
  IconCheck,
  IconClose,
  IconGlove,
  IconPlay,
  IconShield,
  IconTimer,
} from '../components/Icons.tsx';
import type { SessionRecord, Stance } from '../types.ts';

export interface CameraResult {
  drill: CameraDrill;
  target: number;
  reps: number;
  skipped: number;
  punches: number;
  slips: number;
  guard: number;
  /** Milliseconds of tracked pose; zero means nothing was measured. */
  trackedMs: number;
  durationSec: number;
  completed: boolean;
  /** Pad game — targets hit before they landed. */
  padHits?: number;
  /** Pad game — targets that landed or slips that went the wrong way. */
  padMisses?: number;
  combos?: number;
  bestStreak?: number;
  difficulty?: PadDifficulty;
  /** Punches whose hand returned inside the 0.7 s guard window. */
  guardReturns?: number;
  guardReturnAttempts?: number;
  /** Average timing of pad hits inside the legal window, 0–100. */
  padTiming?: number;
}

function errorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return t('No usable camera was found on this device.');
  }
  if (name === 'NotReadableError') {
    return 'The camera is already in use by another app. Close it and try again.';
  }
  if (error instanceof Error && error.message) return error.message;
  return t('The camera could not start. Check permissions and try again.');
}

const DIFFICULTIES: PadDifficulty[] = ['Easy', 'Normal', 'Fast', 'Elite'];

export default function CameraCoach({
  navigate,
  back,
  initialDrill,
}: {
  navigate: (path: string) => void;
  back: () => void;
  initialDrill?: string;
}) {
  const { state, logSession } = useStore();
  const [drill, setDrill] = useState<CameraDrill>(() => drillById(initialDrill));
  const [target, setTarget] = useState(drill.target);
  const [stage, setStage] = useState<'setup' | 'live' | 'done'>('setup');
  const [result, setResult] = useState<CameraResult | null>(null);
  const [xp, setXp] = useState(0);
  const [difficulty, setDifficulty] = useState<PadDifficulty>(() => (hasSeen('pad-intro') ? 'Normal' : 'Easy'));
  const [introOpen, setIntroOpen] = useState(false);
  const [demoNum, setDemoNum] = useState('1');
  const [cuePreview, setCuePreview] = useState(false);
  const stance: Stance = state.athlete?.stance ?? 'Orthodox';

  useEffect(() => {
    if (drill.mode === 'pads' && !hasSeen('pad-intro')) setIntroOpen(true);
  }, [drill.id, drill.mode]);

  useEffect(() => {
    if (!cuePreview) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCuePreview(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [cuePreview]);

  const choose = (next: CameraDrill) => {
    setDrill(next);
    setTarget(next.target);
  };

  const finish = (cameraResult: CameraResult) => {
    const durationSec = Math.max(1, cameraResult.durationSec);
    const isPads = cameraResult.drill.mode === 'pads';
    const returnPct = cameraResult.guardReturnAttempts
      ? Math.round(((cameraResult.guardReturns ?? 0) / cameraResult.guardReturnAttempts) * 100)
      : null;
    const notes =
      cameraResult.drill.mode === 'reps'
        ? `Camera session · ${cameraResult.reps} of ${cameraResult.target} reps counted${
            cameraResult.skipped ? ` · ${cameraResult.skipped} skipped` : ''
          }. Counted on-device from 3D joint angles.`
        : isPads
          ? `Virtual pads (${cameraResult.difficulty ?? 'Normal'}) · ${cameraResult.padHits ?? 0} targets hit · ${
              cameraResult.padMisses ?? 0
            } taken · ${cameraResult.combos ?? 0} combinations · best streak ${
              cameraResult.bestStreak ?? 0
            }. Counted on-device from wrist and head movement. Hand order checked; technique not judged.${
              returnPct === null ? '' : ` Guard returned within 0.7s on ${returnPct}% of punches.`
            }`
          : `Camera session · ${cameraResult.punches} punches · ${cameraResult.slips} slips · hands up ${cameraResult.guard}% of the round.${
              returnPct === null ? '' : ` Guard returned within 0.7s on ${returnPct}% of punches.`
            } Counted on-device from wrist and head movement.`;
    const record: SessionRecord = {
      id: uid('session'),
      planId: `camera:${cameraResult.drill.id}`,
      title: cameraResult.drill.name,
      type: cameraResult.drill.mode === 'reps' ? 'strength' : 'shadowboxing',
      startedAt: new Date(Date.now() - durationSec * 1000).toISOString(),
      endedAt: new Date().toISOString(),
      durationSec,
      rounds: 0,
      workSec: durationSec,
      exercises: [cameraResult.drill.name],
      level: state.profile.experience,
      focus: 'Camera',
      notes,
      source: 'camera',
      reps: cameraResult.reps,
      skipped: cameraResult.skipped,
      punches: cameraResult.drill.mode === 'reps' ? undefined : cameraResult.punches,
    };
    logSession(record);
    setResult(cameraResult);
    setXp(xpFor(sessionMinutes(durationSec), 0, 1));
    setStage('done');
    coachAudio.complete();
    coachAudio.speak(t('Session complete. Good work.'));
  };

  if (stage === 'live') {
    return (
      <LiveCamera
        drill={drill}
        target={target}
        difficulty={difficulty}
        stance={stance}
        onCancel={() => setStage('setup')}
        onFinish={finish}
      />
    );
  }

  if (stage === 'done' && result) {
    const isPads = result.drill.mode === 'pads';
    return (
      <div className="camera-screen">
        <Confetti />
        <div className="camera-done">
          <span className="eyebrow accent-text">{t('Camera session saved')}</span>
          <h1 className="display camera-done-title">
            {result.drill.mode === 'reps' ? (result.completed ? t('Target met.') : t('Honest stop.')) : t('Round saved.')}
          </h1>
          <p className="muted small">{result.drill.name}</p>

          <div className="camera-result-grid">
            {result.drill.mode === 'reps' ? (
              <>
                <div>
                  <span className="display">{result.reps}</span>
                  <span className="tiny muted">{t('reps counted')}</span>
                </div>
                <div>
                  <span className="display">{result.target}</span>
                  <span className="tiny muted">{t('target')}</span>
                </div>
                <div>
                  <span className="display">{result.skipped}</span>
                  <span className="tiny muted">{t('skipped')}</span>
                </div>
                <div>
                  <span className="display">+{xp}</span>
                  <span className="tiny muted">XP</span>
                </div>
              </>
            ) : isPads ? (
              <>
                <div>
                  <span className="display">{result.padHits ?? 0}</span>
                  <span className="tiny muted">{t('pads hit')}</span>
                </div>
                <div>
                  <span className="display">{result.padMisses ?? 0}</span>
                  <span className="tiny muted">{t('taken')}</span>
                </div>
                <div>
                  <span className="display">{result.bestStreak ?? 0}</span>
                  <span className="tiny muted">{t('best streak')}</span>
                </div>
                <div>
                  <span className="display">{result.combos ?? 0}</span>
                  <span className="tiny muted">{t('combos')}</span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="display">{result.durationSec}</span>
                  <span className="tiny muted">{t('seconds')}</span>
                </div>
                <div>
                  <span className="display">{result.punches}</span>
                  <span className="tiny muted">{t('punches')}</span>
                </div>
                <div>
                  <span className="display">{result.slips}</span>
                  <span className="tiny muted">{t('slips')}</span>
                </div>
                <div>
                  <span className="display">{result.trackedMs > 600 ? `${result.guard}%` : '—'}</span>
                  <span className="tiny muted">{t('hands up')}</span>
                </div>
              </>
                        )}
          </div>

          {result.drill.mode !== 'reps' && (result.guardReturnAttempts ?? 0) > 0 && (
            <div className="camera-precision">
              <div>
                <span className="display">
                  {Math.round(((result.guardReturns ?? 0) / (result.guardReturnAttempts ?? 1)) * 100)}%
                </span>
                <span className="tiny muted">{t('guard returned')}</span>
              </div>
              {isPads && result.padTiming !== undefined && (
                <div>
                  <span className="display">{result.padTiming}%</span>
                  <span className="tiny muted">{t('timing')}</span>
                </div>
              )}
            </div>
          )}

          {isPads && (
            <p className="notice">
              <strong>
                {result.padHits || result.padMisses
                  ? `${padAccuracy(result.padHits ?? 0, result.padMisses ?? 0)}% of targets.`
                  : t('No targets counted.')}
              </strong>{' '}
              {t('The camera checks which hand arrives and which way your head moves. It cannot tell a hook from a straight, so the win is rhythm and the correct hand — not a technique score.')}
            </p>
          )}
          {result.drill.mode === 'reps' && result.skipped > 0 && (
            <p className="notice">
              <strong>{t("Saved as skipped.")}</strong> {result.skipped} reps were not completed. That is recorded in your
              history — the app will not pretend you did them.
            </p>
          )}
          {result.drill.mode === 'shadow' && result.trackedMs > 600 && result.guard < 70 && (
            <p className="notice">
              <strong>{t("Measured, not judged.")}</strong> Your hands were below shoulder height for part of the round. Camera
              counting sees hands, not technique — use it as a reminder, not a coach.
            </p>
          )}

          <div className="camera-done-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => {
                setResult(null);
                setStage('setup');
              }}
            >
              {t("Run it again")}
            </button>
            {isPads && (
              <button type="button" className="btn btn-ghost" onClick={() => navigate('basics')}>
                Learn the numbers <IconArrowRight size={15} />
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => navigate('progress')}>
              View progress <IconArrowRight size={15} />
            </button>
            <button type="button" className="btn btn-ghost" onClick={back}>
              Done
            </button>
          </div>

          <p className="tiny muted center">
            {t("Everything ran on this device. No video or pose data is uploaded, stored or reviewed.")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="camera-head">
        <button type="button" className="back-btn" onClick={back}>
          {t('Back')}
        </button>
      </div>
      <header className="page-head">
        <span className="eyebrow">{t('Camera coach')}</span>
        <h1 className="display">{t('Counted, not guessed.')}</h1>
        <p className="page-sub">
          {t('Point your phone at yourself and the app counts the reps it can see. On-device only — nothing is uploaded.')}
        </p>
      </header>

      <section>
        <span className="eyebrow">{t('Choose a drill')}</span>
        <div className="camera-drills">
          {CAMERA_DRILLS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`camera-drill${drill.id === d.id ? ' is-on' : ''}`}
              onClick={() => choose(d)}
              aria-pressed={drill.id === d.id}
            >
              <span className="camera-drill-art">
                {d.mode !== 'reps' ? (
                  <span className="pad-art" aria-hidden>
                    <span />
                    <span />
                  </span>
                ) : (
                  <MotionFigure exerciseId={d.id} compact speed={1.2} />
                )}
              </span>
              <span className="camera-drill-text">
                <span className="mini-title">{d.name}</span>
                <span className="tiny muted block">{tr(d.tag)}</span>
              </span>
              {drill.id === d.id && <IconCheck size={16} />}
            </button>
          ))}
        </div>
      </section>

      <section className="card camera-demo">
        <div className="row-between">
          <span className="eyebrow">{t('Watch the movement')}</span>
          <span className="chip chip-static">{t('looping')}</span>
        </div>
        {drill.mode === 'reps' ? (
          <MotionFigure exerciseId={drill.id} label={drill.name} />
        ) : (
          <>
            <div className="chip-wrap mt-12">
              {['1', '2', '3'].map((num) => (
                <Chip key={num} active={demoNum === num} onClick={() => setDemoNum(num)}>
                  {num} · {PUNCHES[num].name}
                </Chip>
              ))}
            </div>
            <TechniqueFigure
              demo={demoNum === '2' ? 'cross' : demoNum === '3' ? 'hook' : 'jab'}
              level={state.profile.experience}
            />
          </>
        )}
        <p className="tiny muted">{drill.line}</p>
      </section>

      {drill.mode === 'pads' && (
        <section className="card pad-guide">
          <div className="row-between">
            <span className="eyebrow">{t('Pad work · how it works')}</span>
            <span className="chip chip-static">{tr(difficulty)}</span>
          </div>
          <ol className="pad-guide-steps">
            <li>
              <span className="pad-guide-num display">1</span>
              <span>
                <strong>{t("A pad slides toward you.")}</strong> Punch it with the matching hand before it reaches you.
              </span>
            </li>
            <li>
              <span className="pad-guide-num display">2</span>
              <span>
                <strong>{t("The callout is a real combination.")}</strong> 1–2–3 means jab, cross, lead hook — hit the pads in
                that order.
              </span>
            </li>
            <li>
              <span className="pad-guide-num display">3</span>
              <span>
                <strong>{t("One half turns green, the other red.")}</strong> Slip your head into the green. Slip the wrong way
                and you take the shot: red flash, lost point.
              </span>
            </li>
          </ol>
          <p className="tiny muted pad-guide-note">{t("Each hand must come back to guard before it can score again, so a held-out arm will not double count. Hitting as the pad fully arrives scores the best timing.")}</p>
          <div className="pad-number-strip">
            <span><b>1</b> jab</span>
            <span><b>2</b> cross</span>
            <span><b>3</b> lead hook</span>
            <span><b>4</b> rear hook</span>
            <span><b>5</b> lead uppercut</span>
            <span><b>6</b> rear uppercut</span>
          </div>
          <div className="chip-wrap">
            {DIFFICULTIES.map((level) => (
              <Chip key={level} active={difficulty === level} onClick={() => setDifficulty(level)}>
                {tr(level)}
              </Chip>
            ))}
          </div>
          <p className="tiny muted">{tr(PAD_DIFFICULTY[difficulty].note)}</p>
          <div className="slip-demo-wrap">
            <span className="eyebrow">{t('What the slip cue looks like')}</span>
            <div className="slip-demo" aria-hidden>
              <div className="slip-demo-side is-safe">
                <span>←</span>
                <b>{t("SAFE")}</b>
                <small>{t('move here')}</small>
              </div>
              <div className="slip-demo-side is-danger">
                <span>✕</span>
                <b>{t("HIT")}</b>
                <small>{t('wrong side')}</small>
              </div>
              <span className="slip-demo-head" />
            </div>
            <p className="tiny muted">{t("If the call is “slip left”, the left half turns green and the right half turns red.")}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCuePreview(true)}>
              {t("Preview the full-screen cue")}
            </button>
          </div>
          <div className="pad-guide-links">
            <button type="button" className="text-link" onClick={() => navigate('basics')}>
              New to the numbers? The 2-minute guide <IconArrowRight size={14} />
            </button>
            <button type="button" className="text-link" onClick={() => setIntroOpen(true)}>
              {t("Show the 3-step intro again")}
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="camera-setup">
          <span className="eyebrow">{t('Target')}</span>
          <Stepper
            label={drill.mode !== 'reps' ? t('Round length') : t('Reps')}
            value={target}
            display={drill.mode !== 'reps' ? `${target}s` : `${target}`}
            onChange={setTarget}
            min={drill.mode !== 'reps' ? 30 : 1}
            max={drill.mode !== 'reps' ? 300 : 50}
            step={drill.mode !== 'reps' ? 15 : 1}
          />
        </div>
        <div className="camera-how">
          <div>
            <span className="eyebrow">{t('Set up')}</span>
            <p className="small">{drill.setup}</p>
          </div>
          <div>
            <span className="eyebrow">{t('Form')}</span>
            <p className="small">{drill.line}</p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          onClick={() => {
            coachAudio.unlock();
            if (drill.mode === 'pads') markSeen('pad-intro');
            setStage('live');
          }}
        >
          <IconCamera size={17} /> {t('Start camera session')}
        </button>
        <p className="tiny muted center mt-12">{t("The pose runtime and model (about 20 MB) download the first time, then stay cached. Use Wi-Fi for the first camera session if you can.")}</p>
      </section>

      <section className="card camera-limits">
        <span className="eyebrow">{t('What it can and cannot do')}</span>
        <p className="small muted">{t("It measures 3D joint angles, hand speed and where your head is relative to your hips. That is enough to count clean reps, punches and pads. It cannot judge your balance, your intent or whether a hook was technically a hook. If a set is skipped, the app records it as skipped.")}</p>
        <button type="button" className="text-link" onClick={() => navigate('strength')}>
          {t('Strength exercises instead')} <IconArrowRight size={14} />
        </button>
      </section>

      <section className="camera-privacy">
        <IconShield size={16} />
        <span className="tiny muted">
          {t("Video stays in this tab. Pose is computed on your device and discarded frame by frame.")}
        </span>
      </section>

      {cuePreview && createPortal(
        <div className="cue-preview" role="dialog" aria-modal="true" aria-label={t('Slip cue preview')}>
          <span className="eyebrow cue-preview-label">{t('Example · slip left')}</span>
          <div className="slip-zone slip-left">
            <span className="slip-zone-tag">{t("SAFE")}</span>
            <span className="slip-zone-arrow" aria-hidden>
              ←
            </span>
            <span className="display slip-zone-title">{t("SLIP LEFT")}</span>
            <span className="slip-zone-sub">{t("Move your head into the green")}</span>
          </div>
          <div className="slip-danger slip-right" aria-hidden>
            <span className="slip-danger-x">✕</span>
            <span className="display slip-danger-title">{t("HIT")}</span>
            <span className="slip-danger-sub">{t('wrong side')}</span>
          </div>
          <button type="button" className="btn btn-primary cue-preview-close" onClick={() => setCuePreview(false)}>
            {t('Got it')}
          </button>
        </div>,
        document.body,
      )}

      <Modal
        open={introOpen && drill.mode === 'pads'}
        onClose={() => {
          markSeen('pad-intro');
          setIntroOpen(false);
        }}
        title={t('Pads: the 20-second version')}
        footer={
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              markSeen('pad-intro');
              setDifficulty('Easy');
              setIntroOpen(false);
            }}
          >
            {t("Got it — use Easy")}
          </button>
        }
      >
        <div className="pad-intro">
          <p className="small">
            The numbers are the language. <strong>1</strong> is your jab (lead hand), <strong>2</strong> is your cross
            (rear hand), <strong>3</strong> is your lead hook.
          </p>
          <div className="pad-intro-call">
            {['1', '2', '3'].map((token) => (
              <span key={token} className="pad-intro-token">
                <span className="display">{token}</span>
                <small>{PUNCHES[token].name}</small>
              </span>
            ))}
          </div>
          <ul className="pad-intro-list">
            <li>{t("A pad slides in. Hit it with the hand printed on the pad.")}</li>
            <li>{t("Complete the combination in order. The dots show which punch is next.")}</li>
            <li>
                            A green half means <strong>{t('slip that way')}</strong> — the other half turns red. Do it before the window
              closes. Wrong way or too slow = you get hit.
            </li>
          </ul>
          <p className="tiny muted">
            {t("Camera checks hand order and head direction. It cannot see the difference between a hook and a straight.")}
          </p>
          <button type="button" className="text-link" onClick={() => navigate('basics')}>
            Open the full numbers guide <IconArrowRight size={14} />
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ── Live session ─────────────────────────────────────────────────────────── */

type PadView =
  | {
      kind: 'pad';
      side: PadSide;
      combo: PadCombo;
      step: number;
      token: string;
      approachMs: number;
      hot: boolean;
      key: number;
    }
  | { kind: 'defence'; side: PadSide; key: number; demo?: boolean }
  | { kind: 'miss'; text: string; key: number };

interface PadRuntime {
  phase: 'idle' | 'pad' | 'pause' | 'defence' | 'demo';
  combo: PadCombo | null;
  step: number;
  spawnAt: number;
  approachMs: number;
  deadline: number;
  nextAt: number;
  nextKind: 'advance' | 'defence' | 'combo';
  defenceSide: PadSide;
  defenceBase: number;
  defencePeak: number;
  defenceEnds: number;
  demoEnds: number;
  lastCombo: string;
  stats: {
    hits: number;
    misses: number;
    combos: number;
    streak: number;
    best: number;
    slipsGood: number;
    timingSum: number;
    timingCount: number;
  };
}

function newPadRuntime(): PadRuntime {
  return {
    phase: 'idle',
    combo: null,
    step: 0,
    spawnAt: 0,
    approachMs: 0,
    deadline: 0,
    nextAt: 0,
    nextKind: 'combo',
    defenceSide: 'left',
    defenceBase: 0,
    defencePeak: 0,
    defenceEnds: 0,
    demoEnds: 0,
    lastCombo: '',
    stats: { hits: 0, misses: 0, combos: 0, streak: 0, best: 0, slipsGood: 0, timingSum: 0, timingCount: 0 },
  };
}

function LiveCamera({
  drill,
  target,
  difficulty,
  stance,
  onFinish,
  onCancel,
}: {
  drill: CameraDrill;
  target: number;
  difficulty: PadDifficulty;
  stance: Stance;
  onFinish: (result: CameraResult) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'starting' | 'loading' | 'live' | 'error'>('starting');
  const [error, setError] = useState('');
  const [armed, setArmed] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [reps, setReps] = useState(0);
  const [punches, setPunches] = useState(0);
  const [slips, setSlips] = useState(0);
  const [guard, setGuard] = useState(100);
  const [remaining, setRemaining] = useState(drill.mode === 'reps' ? 0 : target);
  const [hint, setHint] = useState('Step into frame.');
  const [noPose, setNoPose] = useState(true);
  const [framing, setFraming] = useState<'far' | 'good' | 'close'>('good');
  const [flash, setFlash] = useState(0);
  const [impact, setImpact] = useState(0);
  const [padView, setPadView] = useState<PadView | null>(null);
  const [padStats, setPadStats] = useState({ hits: 0, misses: 0, combos: 0, streak: 0, best: 0 });

  const startedAt = useRef(Date.now());
  const armedRef = useRef(false);
  const countdown = useRef({ active: false, start: 0, stage: 3, firedGo: false });
  const counter = useRef(newCounter());
  const shadow = useRef(newShadow());
  const pad = useRef<PadRuntime>(newPadRuntime());
  const padKey = useRef(0);
  const slipRef = useRef(0);
  const noPoseRef = useRef(true);
  const framingRef = useRef<'far' | 'good' | 'close'>('good');
  const smoothed = useRef<Landmark[] | null>(null);
  const finishRef = useRef<(completed: boolean, forceSkip?: number) => void>(() => {});
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finished = useRef(false);
  const switchingDelegate = useRef(false);
  const lastSeen = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let ticker = 0;

    const stop = () => {
      cancelAnimationFrame(raf);
      window.clearInterval(ticker);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };

    const syncPadStats = () => {
      const s = pad.current.stats;
      setPadStats({ hits: s.hits, misses: s.misses, combos: s.combos, streak: s.streak, best: s.best });
    };

    const beginPad = (now: number) => {
      const r = pad.current;
      const combo = r.combo;
      if (!combo) return;
      const token = combo.tokens[r.step];
      const side = sideForToken(token, stance);
      const cfg = PAD_DIFFICULTY[difficulty];
      const baseApproach = cfg.approachMs;
      // The first pad of a combination gets the full read. The rest come in
      // faster, so 1–2–3 actually feels like a combination instead of three
      // separate singles. Elite follow-ups are about 200 ms.
      const approachMs =
        r.step === 0 ? baseApproach : Math.max(200, Math.round(baseApproach * cfg.followUp));
      r.phase = 'pad';
      r.spawnAt = now;
      r.approachMs = approachMs;
      r.deadline = now + approachMs;
      padKey.current += 1;
      setPadView({
        kind: 'pad',
        side,
        combo,
        step: r.step,
        token,
        approachMs,
        hot: false,
        key: padKey.current,
      });
      setHint(`Hit the ${side} pad with your ${side} hand.`);
      coachAudio.speak(tokenSpeech(token));
    };

    const beginDefence = (now: number) => {
      const r = pad.current;
      const side: PadSide = Math.random() < 0.5 ? 'left' : 'right';
      r.phase = 'defence';
      r.defenceSide = side;
      r.defenceBase = slipRef.current;
      r.defencePeak = 0;
      r.defenceEnds = now + PAD_DIFFICULTY[difficulty].slipWindowMs;
      padKey.current += 1;
      setPadView({ kind: 'defence', side, key: padKey.current });
      setHint(`Slip ${side} — move your head into the green.`);
      coachAudio.speak(`slip ${side}`);
    };

    /** A non-scoring example of the green/red cue, shown once at the start. */
    const beginSlipDemo = (now: number) => {
      const r = pad.current;
      const side: PadSide = 'left';
      r.phase = 'demo';
      r.defenceSide = side;
      r.defenceBase = slipRef.current;
      r.defencePeak = 0;
      r.demoEnds = now + 3400;
      padKey.current += 1;
      setPadView({ kind: 'defence', side, key: padKey.current, demo: true });
      setHint(t('This is a slip cue: green is safe, red is a hit.'));
      coachAudio.speak('slip left. Move into the green.');
    };

    const beginCombo = (now: number) => {
      const r = pad.current;
      const combo = pickCombo(difficulty, r.lastCombo);
      r.combo = combo;
      r.lastCombo = combo.notation;
      r.step = 0;
      beginPad(now);
    };

    const advance = (now: number) => {
      const r = pad.current;
      if (r.combo && r.step < r.combo.tokens.length) {
        beginPad(now);
        return;
      }
      r.phase = 'pause';
      r.nextAt = now + 450;
      r.nextKind = 'defence';
    };

    const missPad = (now: number, text = 'PAD LANDED') => {
      const r = pad.current;
      r.stats.misses += 1;
      r.stats.streak = 0;
      r.phase = 'pause';
      r.nextAt = now + 1100;
      r.nextKind = 'combo';
      padKey.current += 1;
      setPadView({ kind: 'miss', text, key: padKey.current });
      setHint(t('That one landed. Reset your guard.'));
      setImpact(Date.now());
      setFlash(Date.now());
      coachAudio.impact();
      coachAudio.haptic([40, 40, 40]);
      syncPadStats();
    };

    const hitPad = (now: number) => {
      const r = pad.current;
      const combo = r.combo;
      if (!combo) return;
      // Perfect timing is when the pad has fully arrived (its deadline);
      // early or late contact inside the legal window still scores less.
      const tolerance = Math.max(450, r.approachMs * 0.4);
      r.stats.timingSum += Math.max(0, Math.min(1, 1 - Math.abs(now - r.deadline) / tolerance));
      r.stats.timingCount += 1;
      r.stats.hits += 1;
      r.stats.streak += 1;
      r.stats.best = Math.max(r.stats.best, r.stats.streak);
      r.step += 1;
      if (r.step >= combo.tokens.length) {
        r.stats.combos += 1;
        setHint(t('Combination complete. Now the return — slip it.'));
      } else {
        setHint(`Good. Next: ${PUNCHES[combo.tokens[r.step]]?.name ?? 'next'}.`);
      }
      setPadView((view) => (view && view.kind === 'pad' ? { ...view, hot: true } : view));
      setFlash(Date.now());
      coachAudio.padHit();
      coachAudio.haptic(14);
      r.phase = 'pause';
      r.nextAt = now + (difficulty === 'Elite' ? 60 : difficulty === 'Fast' ? 100 : 150);
      r.nextKind = 'advance';
      syncPadStats();
    };

    const finishDefence = (now: number, good: boolean) => {
      const r = pad.current;
      if (good) {
        r.stats.slipsGood += 1;
        r.stats.streak += 1;
        r.stats.best = Math.max(r.stats.best, r.stats.streak);
        setHint(t('Slipped it. Next combination.'));
        setPadView(null);
        coachAudio.haptic([10, 25, 10]);
      } else {
        r.stats.misses += 1;
        r.stats.streak = 0;
        setHint(t('That one landed. Reset your guard.'));
        padKey.current += 1;
        setPadView({ kind: 'miss', text: 'HIT TAKEN', key: padKey.current });
        setImpact(Date.now());
        setFlash(Date.now());
        coachAudio.impact();
        coachAudio.haptic([45, 45, 45]);
      }
      r.phase = 'pause';
      r.nextAt = now + 800;
      r.nextKind = 'combo';
      syncPadStats();
    };

    const handlePadPunch = (now: number, punchSide: 'left' | 'right' | null) => {
      const r = pad.current;
      if (r.phase !== 'pad' || !r.combo) return;
      const cfg = PAD_DIFFICULTY[difficulty];
      const inWindow = now >= r.spawnAt + r.approachMs * cfg.hitFrom && now <= r.deadline + 300;
      if (!inWindow) return;
      const expected = sideForToken(r.combo.tokens[r.step], stance);
      if (punchSide === expected) {
        hitPad(now);
      } else if (punchSide) {
        setHint(`Wrong hand — this pad is your ${expected} hand.`);
      }
    };

    finishRef.current = (completed: boolean, forceSkip?: number) => {
      if (finished.current) return;
      finished.current = true;
      const durationSec = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
      const s = pad.current.stats;
      const result: CameraResult = {
        drill,
        target,
        reps: counter.current.count,
        skipped: drill.mode === 'reps' ? (forceSkip ?? Math.max(0, target - counter.current.count)) : 0,
        punches: shadow.current.punches,
        slips: shadow.current.slips,
        guard: guardPercent(shadow.current),
        trackedMs: shadow.current.trackedMs,
        durationSec,
        completed,
        padHits: s.hits,
        padMisses: s.misses,
        combos: s.combos,
        bestStreak: s.best,
        difficulty,
        guardReturns: shadow.current.guardReturns,
        guardReturnAttempts: shadow.current.guardReturnAttempts,
        padTiming: s.timingCount ? Math.round((s.timingSum / s.timingCount) * 100) : undefined,
      };
      stop();
      onFinishRef.current(result);
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(t('This browser cannot open the camera. Try Safari on iOS or Chrome on Android.'));
        }
        // Shadowboxing and pads face the athlete; floor drills are better with the rear camera.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: drill.mode === 'reps' ? 'environment' : 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setPhase('loading');
        const landmarker = await loadPoseLandmarker();
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        startedAt.current = Date.now();
        lastSeen.current = Date.now();
        setPhase('live');

        const draw = (landmarks: Landmark[]) => {
          const canvas = canvasRef.current;
          const videoEl = videoRef.current;
          if (!canvas || !videoEl) return;
          const box = canvas.getBoundingClientRect();
          const dpr = Math.min(1.5, window.devicePixelRatio || 1);
          const width = Math.round(box.width * dpr);
          const height = Math.round(box.height * dpr);
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, width, height);

          const vw = videoEl.videoWidth || 960;
          const vh = videoEl.videoHeight || 720;
          const scale = Math.max(width / vw, height / vh);
          const offsetX = (width - vw * scale) / 2;
          const offsetY = (height - vh * scale) / 2;
          const px = (x: number) => x * vw * scale + offsetX;
          const py = (y: number) => y * vh * scale + offsetY;

          ctx.lineCap = 'round';
          ctx.lineWidth = 3 * dpr;
          // Canvas cannot read a CSS variable, so the skeleton follows the
          // accent the athlete picked instead of the red the app shipped with.
          ctx.strokeStyle =
            getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff3b23';
          ctx.globalAlpha = 0.92;
          for (const [a, b] of POSE_CONNECTIONS) {
            const pa = landmarks[a];
            const pb = landmarks[b];
            if (!pa || !pb) continue;
            if ((pa.visibility ?? 1) < 0.3 || (pb.visibility ?? 1) < 0.3) continue;
            ctx.beginPath();
            ctx.moveTo(px(pa.x), py(pa.y));
            ctx.lineTo(px(pb.x), py(pb.y));
            ctx.stroke();
          }

          ctx.globalAlpha = 1;
          ctx.fillStyle = '#ffffff';
          for (const lm of landmarks) {
            if ((lm.visibility ?? 1) < 0.3) continue;
            ctx.beginPath();
            ctx.arc(px(lm.x), py(lm.y), 3.2 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
        };

        const loop = () => {
          if (cancelled || finished.current) return;
          raf = requestAnimationFrame(loop);
          const videoEl = videoRef.current;
          const landmarkerNow = landmarkerRef.current;
          if (!videoEl || !landmarkerNow || videoEl.readyState < 2) return;
          let landmarks: Landmark[] = [];
          let world: Landmark[] | undefined;
          try {
            const out = landmarkerNow.detectForVideo(videoEl, performance.now());
            landmarks = (out.landmarks?.[0] ?? []) as Landmark[];
            world = out.worldLandmarks?.[0] as Landmark[] | undefined;
          } catch {
            // The GPU delegate can abort on some browsers. Retry once on CPU.
            if (!switchingDelegate.current && !cancelled) {
              switchingDelegate.current = true;
              const old = landmarkerRef.current;
              landmarkerRef.current = null;
              try {
                old?.close();
              } catch {
                /* already gone */
              }
              setHint(t('Switching to the on-device CPU tracker…'));
              void loadPoseLandmarker('CPU')
                .then((next) => {
                  if (!cancelled && !finished.current) landmarkerRef.current = next;
                  else next.close();
                })
                .catch(() => {
                  if (!cancelled) {
                    setPhase('error');
                    setError(t('The on-device tracker could not start. Check your connection for the first load, then try again.'));
                  }
                });
            }
            return;
          }
          if (!landmarks.length) {
            noPoseRef.current = true;
            if (Date.now() - lastSeen.current > 1200) {
              setNoPose(true);
              setHint('Step back until the camera can see your head, shoulders and hips.');
            }
            return;
          }
          lastSeen.current = Date.now();
          noPoseRef.current = false;
          setNoPose(false);

          // One smoothed stream for both the overlay and the maths: it removes
          // the small frame-to-frame jitter without lagging a real punch.
          const smooth = smoothLandmarks(smoothed.current, landmarks, 0.62);
          smoothed.current = smooth;
          draw(smooth);

          const aspect = (videoEl.videoWidth || 1) / (videoEl.videoHeight || 1);
          const frame = bodyFrame(smooth, aspect, world);
          if (!frame) return;
          // Punch speed comes from the unsmoothed frame; the overlay and the
          // slip peak stay smoothed so they do not shimmer. The smoothed slip
          // offset is carried across so a punch does not fake a head movement.
          const rawFrame = bodyFrame(landmarks, aspect, world);
          const motionFrame = rawFrame ? { ...rawFrame, slipOffset: frame.slipOffset } : frame;
          if (frame.framing !== framingRef.current) {
            framingRef.current = frame.framing;
            setFraming(frame.framing);
          }
          slipRef.current = frame.slipOffset;
          if (pad.current.phase === 'defence' || pad.current.phase === 'demo') {
            const delta = frame.slipOffset - pad.current.defenceBase;
            if (Math.abs(delta) > Math.abs(pad.current.defencePeak)) pad.current.defencePeak = delta;
          }

          const canArm = drill.mode !== 'reps' || (frame.fullBody && frame.framing === 'good');
          if (!armedRef.current && !countdown.current.active && canArm) {
            countdown.current = { active: true, start: performance.now(), stage: 3, firedGo: false };
            setCount(3);
            setHint('Get ready.');
            coachAudio.countdown(3);
            coachAudio.haptic(12);
          }

          if (drill.mode === 'reps') {
            if (!frame.fullBody) {
              setHint(t('Step back until your feet are in frame.'));
              return;
            }
            if (frame.framing === 'far') {
              setHint(t('Move closer — you are too far away to measure the angle.'));
              return;
            }
            if (frame.framing === 'close') {
              setHint(t('Step back a little — the camera is too close.'));
              return;
            }
            if (!armedRef.current) return;
            const update = stepCounter(drill.id, counter.current, frame);
            counter.current = update.counter;
            setHint(update.hint);
            if (update.rep) {
              setReps(update.counter.count);
              coachAudio.haptic(22);
              setFlash(Date.now());
              if (update.counter.count >= target) finishRef.current(true);
            }
            return;
          }

          if (!armedRef.current) return;
          const update = stepShadow(shadow.current, motionFrame, performance.now());
          shadow.current = update.tracker;
          setGuard(guardPercent(update.tracker));

          if (drill.mode === 'pads') {
            setPunches(update.tracker.punches);
            if (update.punch) {
              setFlash(Date.now());
              handlePadPunch(performance.now(), update.punchSide);
            }
            return;
          }

          setHint(update.hint);
          if (update.punch) {
            setPunches(update.tracker.punches);
            coachAudio.haptic(18);
            setFlash(Date.now());
          }
          if (update.slip) {
            setSlips(update.tracker.slips);
            coachAudio.haptic([12, 30, 12]);
          }
        };

        raf = requestAnimationFrame(loop);
        ticker = window.setInterval(() => {
          if (finished.current) return;
          const now = performance.now();

          // 3–2–1, then one bell exactly as the round starts. The round clock
          // and the pads do not begin until GO.
          const cd = countdown.current;
          if (cd.active) {
            if (noPoseRef.current && cd.stage > 0) {
              cd.start += 120;
              return;
            }
            const cdElapsed = now - cd.start;
            const stage = cdElapsed < 800 ? 3 : cdElapsed < 1600 ? 2 : cdElapsed < 2400 ? 1 : 0;
            if (stage !== cd.stage) {
              cd.stage = stage;
              setCount(stage);
              if (stage > 0) {
                coachAudio.countdown(stage);
                coachAudio.haptic(10);
              }
            }
            if (stage === 0 && !cd.firedGo) {
              cd.firedGo = true;
              armedRef.current = true;
              startedAt.current = Date.now();
              setArmed(true);
              coachAudio.startBell();
              coachAudio.haptic([18, 40, 18]);
              if (drill.mode === 'pads') beginSlipDemo(now);
            }
            if (cdElapsed >= 3000) {
              cd.active = false;
              setCount(null);
            }
            if (cdElapsed < 3000) return;
          }

          if (drill.mode !== 'reps' && !armedRef.current) return;
          const elapsed = Math.round((Date.now() - startedAt.current) / 1000);
          if (drill.mode !== 'reps') {
            const left = Math.max(0, target - elapsed);
            setRemaining(left);
            if (left <= 0) {
              finishRef.current(true);
              return;
            }
          } else {
            setRemaining(elapsed);
          }

          if (drill.mode !== 'pads') return;
          const r = pad.current;

          if (r.phase === 'demo') {
            if (noPoseRef.current) {
              r.demoEnds = Math.max(r.demoEnds, now + 700);
              return;
            }
            if (slipVerdict(r.defenceSide, r.defencePeak) === true) {
              setHint('That’s it. Green side is safe.');
              r.demoEnds = Math.min(r.demoEnds, now + 700);
            }
            if (now >= r.demoEnds) {
              setPadView(null);
              beginCombo(now);
            }
            return;
          }

          // If the athlete steps out of frame, hold the pad instead of robbing
          // them of the point. The round clock keeps running.
          if (noPoseRef.current) {
            if (r.phase === 'pad') r.deadline = Math.max(r.deadline, now + 700);
            if (r.phase === 'defence') r.defenceEnds = Math.max(r.defenceEnds, now + 700);
            return;
          }

          if (r.phase === 'pause' && now >= r.nextAt) {
            if (r.nextKind === 'advance') advance(now);
            else if (r.nextKind === 'defence') beginDefence(now);
            else beginCombo(now);
            return;
          }

          if (r.phase === 'pad') {
            const cfg = PAD_DIFFICULTY[difficulty];
            const hot = now >= r.spawnAt + r.approachMs * cfg.hitFrom && now <= r.deadline + 260;
            setPadView((view) => (view && view.kind === 'pad' && view.hot !== hot ? { ...view, hot } : view));
            if (now > r.deadline + 280) missPad(now);
            return;
          }

          if (r.phase === 'defence') {
            const verdict = slipVerdict(r.defenceSide, r.defencePeak);
            if (verdict !== null) {
              finishDefence(now, verdict);
              return;
            }
            if (now >= r.defenceEnds) finishDefence(now, false);
          }
        }, 120);
      } catch (err) {
        if (cancelled) return;
        setPhase('error');
        setError(errorMessage(err));
      }
    };

    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [drill, target, difficulty, stance]);

  useEffect(() => {
    // Pause the camera when the screen is locked; resume cleanly on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') lastSeen.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // A locked screen stops the video feed, so hold the screen awake while live.
  useEffect(() => {
    type WakeLock = { release: () => Promise<void>; released: boolean };
    let lock: WakeLock | null = null;
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLock> } };
    const request = async () => {
      try {
        if (!nav.wakeLock) return;
        const next = await nav.wakeLock.request('screen');
        if (cancelled) void next.release();
        else lock = next;
      } catch {
        /* wake lock is a bonus */
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock && !lock.released) void lock.release();
    };
  }, []);

  const timed = drill.mode !== 'reps';
  const elapsed = timed ? Math.max(0, target - remaining) : remaining;
  const progress = timed ? (elapsed / target) * 100 : (reps / target) * 100;
  const rate = useMemo(() => punchRate(shadow.current), [punches]);
  const trackLabel = noPose ? t('NO BODY') : framing === 'far' && (!armed || drill.mode === 'reps') ? t('MOVE CLOSER') : t('TRACKING');
  const activePad = padView?.kind === 'pad' ? padView : null;

  if (phase === 'error') {
    return (
      <div className="camera-screen">
        <div className="camera-done">
          <span className="eyebrow">{t("Camera unavailable")}</span>
          <h1 className="display camera-done-title">{t("No camera, no problem.")}</h1>
          <p className="small muted">{error}</p>
          <div className="camera-done-actions">
            <button type="button" className="btn btn-primary" onClick={onCancel}>
              {t('Try again')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              {t("Back to drills")}
            </button>
          </div>
          <p className="tiny muted">
            {t("You can still run this work on the timer: strength sessions and boxing rounds never need the camera.")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`camera-live${timed ? ' is-mirrored' : ''}`}>
      <video ref={videoRef} className="camera-video" playsInline muted autoPlay />
      <canvas ref={canvasRef} className="camera-overlay" aria-hidden />
      <div className="camera-vignette" aria-hidden />

      {impact > 0 && <div key={impact} className="camera-impact" aria-hidden />}

      <header className="camera-live-top">
        <button type="button" className="camera-round-btn" aria-label={t('Close camera')} onClick={onCancel}>
          <IconClose size={19} />
        </button>
        <div className="camera-live-title">
          <span className="eyebrow">{drill.name}</span>
          <span className="tiny muted">{timed ? `${target}s round` : `Target ${target}`}</span>
        </div>
        <span
          className={`camera-live-dot${phase === 'live' && !noPose ? ' is-on' : ''}`}
          aria-label={phase === 'live' ? (noPose ? t('No body detected') : t('Tracking')) : t('Loading')}
        >
          {phase === 'live' ? trackLabel : t('LOADING')}
        </span>
      </header>

      {phase !== 'live' && (
        <div className="camera-loading">
          <span className="camera-spinner" aria-hidden />
          <p className="display">{phase === 'loading' ? t('Waking up the coach.') : t('Opening the camera.')}</p>
          <p className="tiny muted">
            {phase === 'loading'
              ? t('Loading the on-device pose model. The first time is the slowest — it is about 20 MB.')
              : t('Your browser will ask for camera permission.')}
          </p>
        </div>
      )}

      {phase === 'live' && !armed && count === null && (
        <div className="camera-ready">
          <span className="camera-ready-ring" aria-hidden />
          <p className="display">{t("Step into frame.")}</p>
          <p className="tiny muted">
            {drill.mode === 'reps'
              ? t('The round starts when the camera can see your whole body. Nothing is counted before then.')
              : t('The round starts when the camera can see your shoulders and hips. Nothing is counted before then.')}
          </p>
        </div>
      )}

      {count !== null && phase === 'live' && (
        <div className="camera-countdown" aria-live="assertive">
          <span key={count} className={`camera-countdown-num display${count === 0 ? ' is-go' : ''}`}>
            {count > 0 ? count : 'GO'}
          </span>
          <span className="eyebrow">{count > 0 ? 'Get ready' : 'Work'}</span>
        </div>
      )}

      {noPose && phase === 'live' && armed && (
        <div className="camera-nopose">
          <IconCamera size={18} />
          <span>{t("No body detected — step back into frame.")}</span>
        </div>
      )}

      {drill.mode === 'pads' && phase === 'live' && (
        <>
          <div className="pad-hud" aria-live="polite">
            <span className="eyebrow">
              {padView?.kind === 'defence' ? t('Defence') : padView?.kind === 'miss' ? t('Reset') : t('Combination')}
            </span>
            <span className="display pad-hud-call">
              {padView?.kind === 'pad'
                ? padView.combo.notation.replace(/-/g, '–')
                : padView?.kind === 'defence'
                  ? `SLIP ${padView.side.toUpperCase()}`
                  : t('GUARD UP')}
            </span>
            {padView?.kind === 'pad' && (
              <span className="pad-dots" aria-label={`Punch ${padView.step + 1} of ${padView.combo.tokens.length}`}>
                {padView.combo.tokens.map((token, index) => (
                  <span
                    key={`${token}-${index}`}
                    className={`pad-dot${index < padView.step ? ' is-done' : ''}${index === padView.step ? ' is-now' : ''}`}
                  >
                    {token}
                  </span>
                ))}
              </span>
            )}
          </div>

          <div className="pad-stage" aria-hidden>
            <div className={`pad-slot pad-slot-left${activePad?.side === 'left' ? ' is-live' : ''}`}>
              {activePad?.side === 'left' && (
                <span
                  key={activePad.key}
                  className={`pad-target${activePad.hot ? ' is-hot' : ''}`}
                  style={{ animationDuration: `${activePad.approachMs}ms` }}
                >
                  <span className="pad-face">
                    <span className="pad-letter">L</span>
                    <span className="pad-word">{t("LEFT")}</span>
                  </span>
                </span>
              )}
            </div>
            <div className={`pad-slot pad-slot-right${activePad?.side === 'right' ? ' is-live' : ''}`}>
              {activePad?.side === 'right' && (
                <span
                  key={activePad.key}
                  className={`pad-target${activePad.hot ? ' is-hot' : ''}`}
                  style={{ animationDuration: `${activePad.approachMs}ms` }}
                >
                  <span className="pad-face">
                    <span className="pad-letter">R</span>
                    <span className="pad-word">{t("RIGHT")}</span>
                  </span>
                </span>
              )}
            </div>
            {padView?.kind === 'miss' && (
              <div key={padView.key} className="pad-miss display">
                {padView.text}
              </div>
            )}
          </div>

          {padView?.kind === 'defence' && (
            <>
              <div key={padView.key} className={`slip-zone slip-${padView.side}`}>
                <span className="slip-zone-tag">{padView.demo ? t('EXAMPLE') : 'SAFE'}</span>
                <span className="slip-zone-arrow" aria-hidden>
                  {padView.side === 'left' ? '←' : '→'}
                </span>
                <span className="display slip-zone-title">SLIP {padView.side.toUpperCase()}</span>
                <span className="slip-zone-sub">
                  {padView.demo ? t('Green is safe. Red is a hit.') : 'Move your head into the green'}
                </span>
              </div>
              <div
                className={`slip-danger slip-${padView.side === 'left' ? 'right' : 'left'}`}
                aria-hidden
              >
                <span className="slip-danger-x">✕</span>
                <span className="display slip-danger-title">{padView.demo ? t('HIT') : t("DON'T")}</span>
                <span className="slip-danger-sub">{t('wrong side')}</span>
              </div>
            </>
          )}

        </>
      )}

      <div className={`camera-count${Date.now() - flash < 240 ? ' is-flash' : ''}`}>
        <span className="camera-count-big display">
          {drill.mode === 'pads' ? padStats.hits : timed ? punches : reps}
        </span>
        <span className="camera-count-label">
          {drill.mode === 'pads'
            ? `pads hit · ${remaining}s left`
            : timed
              ? `punches · ${remaining}s left`
              : `of ${target} reps`}
        </span>
      </div>

      <div className="camera-metrics">
        {drill.mode === 'pads' ? (
          <>
            <div>
              <IconCheck size={15} />
              <span className="display">{padStats.combos}</span>
              <span className="tiny muted">{t('combos')}</span>
            </div>
            <div>
              <IconShield size={15} />
              <span className="display">{padStats.streak}</span>
              <span className="tiny muted">{t('streak')}</span>
            </div>
            <div>
              <IconTimer size={15} />
              <span className="display">{remaining}s</span>
              <span className="tiny muted">{t('left')}</span>
            </div>
          </>
        ) : timed ? (
          <>
            <div>
              <IconGlove size={15} />
              <span className="display">{punches}</span>
              <span className="tiny muted">{t('punches')}</span>
            </div>
            <div>
              <IconShield size={15} />
              <span className="display">{guard}%</span>
              <span className="tiny muted">{t('hands up')}</span>
            </div>
            <div>
              <IconTimer size={15} />
              <span className="display">{remaining}s</span>
              <span className="tiny muted">{t('left · {rate}/min', { rate })}</span>
            </div>
          </>
        ) : (
          <>
            <div>
              <IconCheck size={15} />
              <span className="display">{Math.max(0, target - reps)}</span>
              <span className="tiny muted">{t('to go')}</span>
            </div>
            <div>
              <IconTimer size={15} />
              <span className="display">
                {Math.floor(elapsed / 60)}:{(elapsed % 60).toString().padStart(2, '0')}
              </span>
              <span className="tiny muted">{t('time')}</span>
            </div>
            <div>
              <IconCheck size={15} />
              <span className="display">{target}</span>
              <span className="tiny muted">{t('target')}</span>
            </div>
          </>
        )}
      </div>

      <div className="camera-progress" aria-hidden>
        <span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
      </div>

      <p className="camera-hint">{hint}</p>
      {!timed && (
        <span className="sr-only" aria-live="polite">
          {reps} of {target} reps
        </span>
      )}

      <footer className="camera-controls">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() =>
            finishRef.current(false, drill.mode === 'reps' ? Math.max(1, target - counter.current.count) : undefined)
          }
        >
          Skip {timed ? 'round' : 'set'}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => finishRef.current(false)}>
          <IconPlay size={15} /> Finish & save
        </button>
      </footer>

      <span className="sr-only" aria-live="polite">
        {drill.mode === 'pads' ? `${padStats.hits} pads hit, ${padStats.misses} taken` : `${slips} slips`}
      </span>
    </div>
  );
}
