import { useEffect, useMemo, useRef, useState } from 'react';
import type { Achievement, NewPr } from '../lib/stats';
import { computeStats, earnedAchievements, lastExerciseSession, newPrExercises } from '../lib/stats';
import type { LoggedSet, SessionRecord, SessionPlan } from '../types';
import { clockMs, sessionMinutes, uid, xpFor } from '../lib/format';
import { useSessionEngine } from '../lib/engine';
import { clearResume, readResume, writeResume } from '../lib/resume';
import { coachAudio } from '../lib/audio';
import { getActivePlan, clearActivePlan } from '../lib/plan';
import { useStore } from '../lib/store';
import { Modal } from '../components/ui';
import Confetti from '../components/Confetti';
import {
  IconCheck,
  IconClose,
  IconMinus,
  IconPause,
  IconPlay,
  IconPlus,
  IconSkip,
  IconSound,
} from '../components/Icons';

const BOXING_TYPES = new Set(['boxing', 'shadowboxing', 'combinations']);


interface SummaryData {
  record: SessionRecord;
  xp: number;
  streak: number;
  newAchievements: Achievement[];
  prs: NewPr[];
  early: boolean;
}

function statusLabel(plan: SessionPlan, kind: string, round?: number) {
  if (kind === 'prepare') return 'GET READY';
  if (kind === 'rest') return 'REST';
  if (BOXING_TYPES.has(plan.type)) return round ? `ROUND ${round} OF ${plan.rounds}` : 'WORK';
  return 'WORK';
}

interface SetDraft {
  weight: number;
  reps: number;
  seconds: number;
  timed: boolean;
  unit: 'kg' | 'lb';
}

function repsFromSub(sub?: string): number {
  const match = /(\d+)/.exec(sub ?? '');
  return match ? Number(match[1]) : 0;
}

function setNumberFromSub(sub?: string): number {
  const match = /Set (\d+) of/.exec(sub ?? '');
  return match ? Number(match[1]) : 1;
}

function describeSet(set: LoggedSet): string {
  if (set.skipped) return 'Skipped';
  const work = set.reps !== undefined ? `${set.reps}` : set.seconds !== undefined ? `${set.seconds}s` : '';
  if (set.weight) return work ? `${set.weight} ${set.unit} × ${work}` : `${set.weight} ${set.unit}`;
  if (!work) return 'Bodyweight';
  return set.reps !== undefined ? `${work} reps` : work;
}

function roundWeight(value: number): number {
  return Math.round(value * 100) / 100;
}

export default function Session({ navigate }: { navigate: (path: string) => void }) {
  const [plan] = useState<SessionPlan | null>(() => getActivePlan());
  if (!plan) {
    return (
      <div className="player">
        <div className="player-missing">
          <p className="display">No session loaded.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
            Back to home
          </button>
        </div>
      </div>
    );
  }
  return <Player plan={plan} navigate={navigate} />;
}

function Player({ plan, navigate }: { plan: SessionPlan; navigate: (path: string) => void }) {
  const { state, logSession, update, setSettings } = useStore();
  const resume = useMemo(() => readResume(plan.id), [plan.id]);
  const engine = useSessionEngine(
    plan,
    resume
      ? { index: resume.index, remainingMs: resume.remainingMs, elapsedMs: resume.elapsedMs, paused: true }
      : null,
  );
  const blk = engine.block;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [notes, setNotes] = useState('');
  const [savedNote, setSavedNote] = useState(false);
  const logged = useRef(false);
  const statsBefore = useRef(computeStats(state));
  const spoken = useRef<Set<string>>(new Set());
  const warned = useRef<number>(-1);
  const counted = useRef<Set<string>>(new Set());
  const lastBlock = useRef<number>(-1);
  const drafts = useRef<Map<number, SetDraft>>(new Map());
  const loggedRef = useRef<Map<number, LoggedSet>>(new Map(resume?.loggedSets ?? []));
  const [draft, setDraft] = useState<SetDraft | null>(null);
  const [loggedMap, setLoggedMap] = useState<Map<number, LoggedSet>>(new Map(resume?.loggedSets ?? []));
  const [rpe, setRpe] = useState<number | null>(null);
  const [resumedNotice, setResumedNotice] = useState(Boolean(resume));

  // Keep a compact snapshot of the round and logged sets so a kill, reload or
  // accidental back navigation does not throw the session away.
  useEffect(() => {
    if (summary || engine.done) return;
    const id = window.setTimeout(() => {
      writeResume({
        planId: plan.id,
        index: engine.index,
        remainingMs: engine.remainingMs,
        elapsedMs: engine.elapsedMs,
        loggedSets: [...loggedRef.current.entries()],
        savedAt: new Date().toISOString(),
      });
    }, 600);
    return () => window.clearTimeout(id);
  }, [plan.id, summary, engine.index, engine.remainingMs, engine.elapsedMs, engine.done]);

  const boxingish = BOXING_TYPES.has(plan.type);
  const isStrength = plan.type === 'strength';
  const remainingSec = Math.max(0, Math.ceil(engine.remainingMs / 1000));
  const blockElapsed = Math.max(0, blk.seconds * 1000 - engine.remainingMs);
  const cueEvery = blk.cueEvery ?? blk.seconds;
  const cues = blk.cues ?? [];
  const cueIndex = cues.length
    ? Math.min(cues.length - 1, Math.floor(blockElapsed / 1000 / Math.max(1, cueEvery)))
    : 0;
  const cue = cues[cueIndex];
  const blockProgress = blk.seconds > 0 ? Math.min(1, blockElapsed / (blk.seconds * 1000)) : 0;
  const totalProgress = engine.totalMs > 0 ? Math.min(1, engine.elapsedMs / engine.totalMs) : 0;
  const nextBlock = plan.blocks[engine.index + 1];

  const patchDraft = (patch: Partial<SetDraft>) => {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      drafts.current.set(engine.index, next);
      return next;
    });
  };

  const logCurrentSet = (skipped: boolean) => {
    const block = plan.blocks[engine.index];
    if (!block || block.kind !== 'work' || !draft) return;
    const loggedSet: LoggedSet = {
      exerciseId: block.exerciseId,
      name: block.label,
      setIndex: setNumberFromSub(block.sub),
      unit: draft.unit,
      ...(skipped
        ? { skipped: true }
        : draft.timed
          ? { ...(draft.weight > 0 ? { weight: draft.weight } : {}), seconds: draft.seconds }
          : { ...(draft.weight > 0 ? { weight: draft.weight } : {}), reps: draft.reps }),
    };
    const next = new Map(loggedRef.current);
    next.set(engine.index, loggedSet);
    loggedRef.current = next;
    setLoggedMap(next);
  };

  const clearCurrentSet = () => {
    const next = new Map(loggedRef.current);
    next.delete(engine.index);
    loggedRef.current = next;
    setLoggedMap(next);
  };

  const finish = (early: boolean) => {
    if (logged.current) return;
    logged.current = true;
    clearResume();
    const durationSec = Math.max(1, Math.round(engine.elapsedMs / 1000));
    const finishedWork = plan.blocks
      .slice(0, early ? engine.index : plan.blocks.length)
      .filter((b) => b.kind === 'work');
    const exercises = [...new Set(plan.blocks.filter((b) => b.kind === 'work').map((b) => b.label))];
    const setLog = [...loggedRef.current.entries()].sort((a, b) => a[0] - b[0]).map(([, set]) => set);
    const record: SessionRecord = {
      id: uid('session'),
      planId: plan.id,
      title: plan.title,
      type: plan.type,
      startedAt: new Date(Date.now() - durationSec * 1000).toISOString(),
      endedAt: new Date().toISOString(),
      durationSec,
      rounds: boxingish ? (early ? Math.max(0, finishedWork.length) : plan.rounds) : 0,
      workSec: plan.workSec,
      exercises,
      ...(setLog.length ? { sets: setLog } : {}),
      level: plan.level,
      focus: plan.focus,
      programId: plan.programId,
      programDay: plan.programDay,
    };
    logSession(record);
    coachAudio.complete();
    coachAudio.speak('Workout complete. Good work.');
    const statsAfter = computeStats({ ...state, sessions: [record, ...state.sessions] });
    const beforeIds = new Set(statsBefore.current ? earnedAchievements(statsBefore.current).map((a) => a.id) : []);
    const newAchievements = earnedAchievements(statsAfter).filter((a) => !beforeIds.has(a.id));
    setSummary({
      record,
      xp: xpFor(sessionMinutes(durationSec), record.rounds, 1),
      streak: statsAfter.streak,
      newAchievements,
      prs: newPrExercises(state.sessions, [record, ...state.sessions], record.id),
      early,
    });
  };

  // Log automatically when the final block runs out.
  useEffect(() => {
    if (engine.done && !summary) finish(false);
  });

  // Announce each phase change: bell, "round one", "rest", exercise name.
  useEffect(() => {
    if (engine.done || engine.paused) return;
    const key = `block:${engine.index}`;
    if (spoken.current.has(key)) return;
    spoken.current.add(key);
    if (lastBlock.current === engine.index) return;
    lastBlock.current = engine.index;
    const b = plan.blocks[engine.index];
    if (!b) return;
    if (b.kind === 'prepare') {
      coachAudio.speak('Get ready.');
    } else if (b.kind === 'rest') {
      coachAudio.rest();
      coachAudio.haptic(60);
      coachAudio.speak('Rest.');
    } else {
      coachAudio.roundStart();
      coachAudio.haptic([50, 70, 50]);
      coachAudio.speak(boxingish && b.round ? `Round ${b.round}.` : b.label);
    }
  }, [engine.index, engine.paused, engine.done, plan.blocks, boxingish]);

  // Speak the rolling combination cues.
  useEffect(() => {
    if (engine.paused || engine.done || blk.kind !== 'work' || cueIndex <= 0) return;
    const key = `cue:${engine.index}:${cueIndex}`;
    if (spoken.current.has(key)) return;
    spoken.current.add(key);
    if (cue?.speech) coachAudio.speak(cue.speech);
  }, [cueIndex, engine.index, engine.paused, engine.done, blk.kind, cue]);

  // Count the last three seconds of the prepare block in, then the round bell
  // lands on the first work second.
  useEffect(() => {
    if (engine.paused || engine.done || blk.kind !== 'prepare') return;
    if (remainingSec < 1 || remainingSec > 3) return;
    const key = `${engine.index}:${remainingSec}`;
    if (counted.current.has(key)) return;
    counted.current.add(key);
    coachAudio.countdown(remainingSec);
    coachAudio.haptic(10);
  }, [remainingSec, engine.index, engine.paused, engine.done, blk.kind]);

  // Ten-second warning, once per block.
  useEffect(() => {
    if (engine.paused || engine.done || blk.kind === 'prepare') return;
    if (remainingSec <= 10 && remainingSec >= 8 && warned.current !== engine.index) {
      warned.current = engine.index;
      coachAudio.warning();
      coachAudio.haptic(30);
    }
  }, [remainingSec, engine.index, engine.paused, engine.done, blk.kind]);

  // Prepare the set logger for each strength work block. Values live in a ref
  // keyed by block, so pausing, skipping and coming back keeps what was typed.
  useEffect(() => {
    if (!isStrength) return;
    const block = plan.blocks[engine.index];
    if (!block || block.kind !== 'work') {
      setDraft(null);
      return;
    }
    const existing = drafts.current.get(engine.index);
    if (existing) {
      setDraft(existing);
      return;
    }
    const last = block.exerciseId ? lastExerciseSession(state.sessions, block.exerciseId) : null;
    const lastSet = last ? [...last.sets].reverse().find((set) => !set.skipped) : undefined;
    // An earlier set of the same movement in this session wins over history, so
    // set two starts where set one finished.
    const earlier = [...drafts.current.entries()]
      .filter(([index]) => index !== engine.index && plan.blocks[index]?.exerciseId === block.exerciseId)
      .sort((a, b) => b[0] - a[0])[0]?.[1];
    const timed = !block.reps && /\bsec\b/i.test(block.sub ?? '');
    const prescription = repsFromSub(block.reps) || repsFromSub(block.sub);
    const next: SetDraft = {
      weight: earlier?.weight ?? lastSet?.weight ?? 0,
      unit: earlier?.unit ?? lastSet?.unit ?? state.settings.weightUnit,
      reps: timed ? 0 : (earlier?.reps ?? prescription),
      seconds: timed ? (earlier?.seconds ?? prescription) : 0,
      timed,
    };
    drafts.current.set(engine.index, next);
    setDraft(next);
  }, [engine.index, isStrength, plan.blocks, state.sessions, state.settings.weightUnit]);

  // Keep the screen awake when the platform allows it.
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

  // Keyboard: space to pause, arrow to skip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        engine.paused ? engine.resume() : engine.pause();
      }
      if (e.code === 'ArrowRight') engine.skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine]);

  const leave = () => {
    clearActivePlan();
    coachAudio.stopSpeech();
    navigate('home');
  };

  const saveNote = () => {
    if (!summary) return;
    update({
      sessions: state.sessions.map((s) => (s.id === summary.record.id ? { ...s, notes: notes.trim() } : s)),
    });
    setSavedNote(true);
  };

  const roundPips = useMemo(() => {
    if (!boxingish) return [];
    return Array.from({ length: Math.min(plan.rounds, 16) }, (_, i) => i + 1);
  }, [boxingish, plan.rounds]);

  if (summary) {
    return (
      <div className="summary-screen">
        <Confetti />
        <div className="summary-inner">
          <span className="eyebrow accent-text">Session complete{summary.early ? ' · ended early' : ''}</span>
          <h1 className="display summary-title">Work done.</h1>
          <p className="muted summary-sub">{plan.title}</p>

          <div className="summary-stats">
            <div className="summary-stat">
              <span className="display">
                {summary.record.durationSec < 60 ? summary.record.durationSec : sessionMinutes(summary.record.durationSec)}
              </span>
              <span className="tiny muted">{summary.record.durationSec < 60 ? 'seconds' : 'minutes'}</span>
            </div>
            {boxingish ? (
              <div className="summary-stat">
                <span className="display">{summary.record.rounds}</span>
                <span className="tiny muted">rounds</span>
              </div>
            ) : (
              <div className="summary-stat">
                <span className="display">{summary.record.exercises.length}</span>
                <span className="tiny muted">movements</span>
              </div>
            )}
            <div className="summary-stat">
              <span className="display">+{summary.xp}</span>
              <span className="tiny muted">XP</span>
            </div>
            <div className="summary-stat">
              <span className="display">{summary.streak}</span>
              <span className="tiny muted">day streak</span>
            </div>
          </div>

          {summary.newAchievements.length > 0 && (
            <div className="summary-achievements">
              <span className="eyebrow">New achievement{summary.newAchievements.length > 1 ? 's' : ''}</span>
              <div className="stack mt-12">
                {summary.newAchievements.map((a) => (
                  <div key={a.id} className="achievement-unlock">
                    <IconCheck size={16} />
                    <span>
                      <strong>{a.name}</strong>
                      <span className="tiny muted block">{a.description}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {summary.prs.length > 0 && (
            <p className="notice">
              <span>
                <strong>New PR · </strong>
                {summary.prs.map((pr) => `${pr.name} ${pr.value} ${pr.unit} est.`).join(' · ')}
              </span>
            </p>
          )}

          <div className="notes-block">
            <label className="eyebrow" htmlFor="session-notes">
              Session notes
            </label>
            <textarea
              id="session-notes"
              className="input textarea"
              rows={3}
              placeholder="What worked? What felt off? What will you fix next time?"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setSavedNote(false);
              }}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={saveNote}>
              {savedNote ? 'Note saved' : 'Save note'}
            </button>
          </div>

          <div className="notes-block">
            <span className="eyebrow">Effort · 1 easy, 10 everything</span>
            <div className="chip-wrap">
              {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`chip${rpe === value ? ' is-on' : ''}`}
                  aria-pressed={rpe === value}
                  onClick={() => {
                    setRpe(value);
                    update({
                      sessions: state.sessions.map((session) =>
                        session.id === summary.record.id ? { ...session, rpe: value } : session,
                      ),
                    });
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
            <p className="tiny muted">Saved to this session so progress can compare effort with volume.</p>
          </div>

          <div className="summary-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={leave}>
              Done
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                clearActivePlan();
                navigate('progress');
              }}
            >
              View progress
            </button>
          </div>

          <p className="tiny muted center summary-foot">
            Training volume and technique quality matter more than finishing every rep. Stop if something hurts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`player is-${blk.kind}${isStrength ? ' is-strength' : ''}${engine.paused ? ' is-paused' : ''}`}>
      <div className="player-glow" aria-hidden />
      {resumedNotice && (
        <button type="button" className="notice player-resume" onClick={() => setResumedNotice(false)}>
          Resumed · {blk.round ? `round ${blk.round} of ${plan.rounds}` : `block ${engine.index + 1} of ${engine.totalBlocks}`} · press play to continue
        </button>
      )}
      <header className="player-top">
        <button
          type="button"
          className="player-icon-btn"
          aria-label="End session"
          onClick={() => {
            engine.pause();
            setConfirmEnd(true);
          }}
        >
          <IconClose size={20} />
        </button>
        <div className="player-title-wrap">
          <span className="eyebrow player-title">{plan.title}</span>
          <div className="player-overall">
            <span className="player-overall-fill" style={{ width: `${Math.round(totalProgress * 100)}%` }} />
          </div>
        </div>
        <button
          type="button"
          className="player-icon-btn"
          aria-label={state.settings.sound ? 'Mute sounds' : 'Enable sounds'}
          aria-pressed={state.settings.sound}
          onClick={() => setSettings({ sound: !state.settings.sound })}
        >
          <IconSound size={19} />
          {!state.settings.sound && <span className="player-muted-strike" aria-hidden />}
        </button>
      </header>

      {blk.kind === 'prepare' && remainingSec > 0 && remainingSec <= 3 && (
        <div className="player-countdown" aria-hidden>
          <span key={remainingSec} className="display">{remainingSec}</span>
        </div>
      )}

      <div className="player-body">
        <div className="player-status-row">
          <span className={`player-status is-${blk.kind}`}>{statusLabel(plan, blk.kind, blk.round)}</span>
        </div>

        {!boxingish && blk.kind === 'work' && <p className="player-action display">{blk.label}</p>}

        <div className={`player-time display${remainingSec <= 10 && blk.kind !== 'prepare' ? ' is-warning' : ''}`}>
          {clockMs(engine.remainingMs)}
        </div>

        <div className="player-bar" aria-hidden>
          <span className={`player-bar-fill${blk.kind === 'rest' ? ' is-rest' : ''}`} style={{ width: `${Math.round(blockProgress * 100)}%` }} />
        </div>

        {boxingish && blk.kind === 'work' && (
          <div className="player-cue" key={`${engine.index}-${cueIndex}`}>
            <span className="player-cue-main display">{cue?.text ?? blk.label}</span>
            {cue?.detail && <span className="player-cue-detail">{cue.detail}</span>}
          </div>
        )}

        {!boxingish && blk.kind === 'work' && <p className="player-sub">{blk.sub}</p>}

        {isStrength && blk.kind === 'work' && draft && (() => {
          const loggedHere = loggedMap.get(engine.index);
          if (loggedHere) {
            return (
              <div className="setlog is-logged">
                <span className="setlog-mark">Logged</span>
                <span className="setlog-summary">{describeSet(loggedHere)}</span>
                <button type="button" className="text-link" onClick={clearCurrentSet}>
                  Change
                </button>
              </div>
            );
          }
          const step = draft.unit === 'kg' ? 2.5 : 5;
          const target = blk.sub ? blk.sub.split(' · ')[0] : '';
          return (
            <div className="setlog">
              <div className="setlog-head">
                <span className="setlog-target">
                  Set {setNumberFromSub(blk.sub)}
                  {target ? ` · target ${target}` : ''}
                </span>
                <div className="setlog-units" role="group" aria-label="Weight unit">
                  {(['kg', 'lb'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      className={`setlog-unit${draft.unit === unit ? ' is-on' : ''}`}
                      aria-pressed={draft.unit === unit}
                      onClick={() => {
                        patchDraft({ unit });
                        setSettings({ weightUnit: unit });
                      }}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setlog-row">
                <span className="setlog-label">Weight</span>
                <div className="setlog-step">
                  <button
                    type="button"
                    className="setlog-btn"
                    aria-label="Decrease weight"
                    onClick={() => patchDraft({ weight: Math.max(0, roundWeight(draft.weight - step)) })}
                  >
                    <IconMinus size={16} />
                  </button>
                  <span className="setlog-weight">
                    <input
                      className="setlog-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      step={step}
                      value={draft.weight || ''}
                      placeholder="BW"
                      aria-label={`Weight in ${draft.unit}`}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        patchDraft({
                          weight: Number.isFinite(value) ? Math.min(500, Math.max(0, value)) : 0,
                        });
                      }}
                    />
                    <span className="setlog-unit-suffix">{draft.unit}</span>
                  </span>
                  <button
                    type="button"
                    className="setlog-btn"
                    aria-label="Increase weight"
                    onClick={() => patchDraft({ weight: Math.min(500, roundWeight(draft.weight + step)) })}
                  >
                    <IconPlus size={16} />
                  </button>
                  <button
                    type="button"
                    className="setlog-bw"
                    aria-label="Log this set as bodyweight"
                    onClick={() => patchDraft({ weight: 0 })}
                  >
                    BW
                  </button>
                </div>
              </div>
              <div className="setlog-row">
                <span className="setlog-label">{draft.timed ? 'Seconds' : 'Reps'}</span>
                <div className="setlog-step">
                  <button
                    type="button"
                    className="setlog-btn"
                    aria-label={draft.timed ? 'Decrease seconds' : 'Decrease reps'}
                    onClick={() =>
                      patchDraft(
                        draft.timed
                          ? { seconds: Math.max(0, draft.seconds - 5) }
                          : { reps: Math.max(0, draft.reps - 1) },
                      )
                    }
                  >
                    <IconMinus size={16} />
                  </button>
                  <span className="setlog-value display">{draft.timed ? draft.seconds : draft.reps}</span>
                  <button
                    type="button"
                    className="setlog-btn"
                    aria-label={draft.timed ? 'Increase seconds' : 'Increase reps'}
                    onClick={() =>
                      patchDraft(
                        draft.timed
                          ? { seconds: Math.min(600, draft.seconds + 5) }
                          : { reps: Math.min(200, draft.reps + 1) },
                      )
                    }
                  >
                    <IconPlus size={16} />
                  </button>
                </div>
              </div>
              <div className="setlog-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => logCurrentSet(false)}>
                  Log set
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => logCurrentSet(true)}>
                  Skip
                </button>
              </div>
            </div>
          );
        })()}

        {blk.kind === 'rest' && <p className="player-sub">Breathe through your nose. Stay loose.</p>}
        {blk.kind === 'prepare' && <p className="player-sub">{blk.sub}</p>}

        {boxingish && roundPips.length > 0 && (
          <div className="player-pips" aria-hidden>
            {roundPips.map((n) => (
              <span
                key={n}
                className={`player-pip${blk.round && n < blk.round ? ' is-done' : ''}${blk.round === n ? ' is-on' : ''}`}
              />
            ))}
          </div>
        )}

        <div className="player-next">
          {nextBlock ? (
            <>
              <span className="eyebrow">Up next</span>
              <span className="player-next-text">
                {nextBlock.label}
                {nextBlock.kind === 'rest' ? ` · ${nextBlock.seconds}s rest` : nextBlock.sub ? ` · ${nextBlock.sub}` : ''}
              </span>
            </>
          ) : (
            <span className="player-next-text">Last block. Finish strong.</span>
          )}
        </div>
      </div>

      <footer className="player-controls">
        <button type="button" className="player-ctl" onClick={engine.skip} aria-label="Skip block">
          <IconSkip size={22} />
          <span>Skip</span>
        </button>
        <button
          type="button"
          className="player-ctl player-ctl-main"
          onClick={() => (engine.paused ? engine.resume() : engine.pause())}
          aria-label={engine.paused ? 'Resume' : 'Pause'}
        >
          {engine.paused ? <IconPlay size={30} /> : <IconPause size={30} />}
        </button>
        <button
          type="button"
          className="player-ctl"
          onClick={() => {
            engine.pause();
            setConfirmEnd(true);
          }}
          aria-label="End workout"
        >
          <IconClose size={22} />
          <span>End</span>
        </button>
      </footer>

      {engine.paused && !confirmEnd && (
        <div className="player-paused">
          <span className="eyebrow">Paused</span>
          <p className="display">Take a breath.</p>
          <button type="button" className="btn btn-primary" onClick={engine.resume}>
            <IconPlay size={15} /> Continue
          </button>
        </div>
      )}

      <Modal
        open={confirmEnd}
        onClose={() => {
          setConfirmEnd(false);
          engine.resume();
        }}
        title="End this session?"
        footer={
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setConfirmEnd(false);
                engine.resume();
              }}
            >
              Keep training
            </button>
            <button type="button" className="btn btn-primary" onClick={() => finish(true)}>
              End & save
            </button>
          </div>
        }
      >
        <p className="small muted">
          You have trained for {clockMs(engine.elapsedMs)}. Finished blocks are saved to your history with the time you
          put in — nothing is lost.
        </p>
        {plan.coachNote && <p className="small muted mt-12">{plan.coachNote}</p>}
      </Modal>

      <span className="sr-only" aria-live="polite">
        {statusLabel(plan, blk.kind, blk.round)} {remainingSec} seconds
      </span>
      {plan.coachNote && <span className="sr-only">{plan.coachNote}</span>}
    </div>
  );
}
