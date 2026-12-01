import type { CustomBlock, CustomWorkout, SessionPlan } from '../types.ts';
import { clamp, uid } from './format.ts';
import { PREP_SECONDS } from './build.ts';

export const MAX_BLOCKS = 40;
export const MIN_BLOCK_SEC = 5;
export const MAX_BLOCK_SEC = 900;
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 20;

export function blockRounds(block: CustomBlock): number {
  return clamp(Math.round(block.rounds ?? 1), MIN_ROUNDS, MAX_ROUNDS);
}

export function blockRest(block: CustomBlock): number {
  return clamp(Math.round(block.restSec ?? 0), 0, MAX_BLOCK_SEC);
}

export function blockSeconds(block: CustomBlock): number {
  return block.seconds * blockRounds(block) + blockRest(block) * Math.max(0, blockRounds(block) - 1);
}

function cleanReps(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const reps = value.trim().slice(0, 16);
  return reps || undefined;
}

export function blankBlock(label = 'Work', seconds = 60, rounds = 1, restSec = 0): CustomBlock {
  return {
    id: uid('cb'),
    label,
    seconds: clamp(Math.round(seconds), MIN_BLOCK_SEC, MAX_BLOCK_SEC),
    rounds: clamp(Math.round(rounds), MIN_ROUNDS, MAX_ROUNDS),
    restSec: clamp(Math.round(restSec), 0, MAX_BLOCK_SEC),
  };
}

export function blankWorkout(): CustomWorkout {
  return {
    id: uid('custom'),
    name: '',
    note: '',
    blocks: [blankBlock('Exercise', 120, 3, 30)],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function workoutSharePayload(workout: CustomWorkout) {
  return {
    name: workout.name,
    note: workout.note,
    blocks: workout.blocks.map((block) => ({
      label: block.label,
      seconds: block.seconds,
      rounds: blockRounds(block),
      restSec: blockRest(block),
      reps: cleanReps(block.reps),
      exerciseId: block.exerciseId,
      hint: block.hint,
    })),
  };
}

/** Validate a workout that arrived in a private chat before saving it locally. */
export function workoutFromPayload(value: unknown): CustomWorkout | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { name?: unknown; note?: unknown; blocks?: unknown };
  if (!Array.isArray(raw.blocks) || raw.blocks.length === 0) return null;

  const blocks: CustomBlock[] = [];
  for (const item of raw.blocks.slice(0, MAX_BLOCKS)) {
    if (!item || typeof item !== 'object') continue;
    const block = item as Record<string, unknown>;
    const seconds = Number(block.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0) continue;
    const label = typeof block.label === 'string' ? block.label.trim().slice(0, 28) : 'Exercise';
    const reps = cleanReps(block.reps);
    const exerciseId = typeof block.exerciseId === 'string' ? block.exerciseId.slice(0, 40) : undefined;
    blocks.push({
      ...blankBlock(
        label || 'Exercise',
        seconds,
        Number(block.rounds) || 1,
        Number(block.restSec) || 0,
      ),
      ...(reps ? { reps } : {}),
      ...(exerciseId ? { exerciseId } : {}),
    });
  }
  if (blocks.length === 0) return null;

  const now = new Date().toISOString();
  return {
    id: uid('custom'),
    name:
      (typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '') || 'Shared workout',
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 120) : '',
    blocks,
    createdAt: now,
    updatedAt: now,
  };
}

export function workoutSeconds(workout: CustomWorkout): number {
  return workout.blocks.reduce(
    (n, b, index) =>
      n +
      b.seconds * blockRounds(b) +
      blockRest(b) * Math.max(0, blockRounds(b) - 1) +
      (index < workout.blocks.length - 1 ? blockRest(b) : 0),
    0,
  );
}

function isRest(block: CustomBlock) {
  const label = block.label.toLowerCase();
  return label === 'rest' || label.startsWith('rest ');
}

/** Set-based work should open the strength logger; timed circuits stay conditioning. */
export function customWorkoutType(workout: CustomWorkout): SessionPlan['type'] {
  const work = workout.blocks.filter((block) => !isRest(block));
  if (!work.length) return 'conditioning';
  const setBased = work.filter((block) => block.exerciseId || block.reps).length;
  return setBased * 2 >= work.length ? 'strength' : 'conditioning';
}

export function customWorkoutTemplates(): { id: string; name: string; note: string; blocks: CustomBlock[] }[] {
  return [
    {
      id: 'tpl-intervals',
      name: '3 × 3 minute rounds',
      note: 'A clean boxing session: three rounds, one minute rest.',
      blocks: [blankBlock('Boxing round', 180, 3, 60)],
    },
    {
      id: 'tpl-circuit',
      name: 'Bodyweight circuit',
      note: 'Five movements, forty seconds on, twenty off, three times through.',
      blocks: [
        blankBlock('Push-ups', 40, 3, 20),
        blankBlock('Squats', 40, 3, 20),
        blankBlock('Plank', 40, 3, 20),
        blankBlock('Reverse lunges', 40, 3, 20),
        blankBlock('Mountain climbers', 40, 3, 20),
      ],
    },
    {
      id: 'tpl-finisher',
      name: 'Six-minute finisher',
      note: 'Short, sharp, no equipment. End a session with it or run it alone.',
      blocks: [
        blankBlock('Jab–cross', 30, 2, 15),
        blankBlock('Shadowbox', 30, 2, 15),
        blankBlock('Squat jumps', 30, 2, 15),
      ],
    },
  ];
}

/** Turn a saved custom workout into something the session player understands. */
export function customPlan(workout: CustomWorkout, type: SessionPlan['type'] = 'conditioning'): SessionPlan {
  const exercises = workout.blocks.length ? workout.blocks : [blankBlock('Work', 60)];
  const expanded: SessionPlan['blocks'] = [];

  exercises.forEach((block, exerciseIndex) => {
    const rounds = blockRounds(block);
    const rest = blockRest(block);
    const restLabel = isRest(block);

    const reps = cleanReps(block.reps);

    for (let round = 0; round < rounds; round += 1) {
      expanded.push({
        kind: restLabel ? 'rest' : 'work',
        seconds: block.seconds,
        label: block.label || 'Work',
        sub: restLabel
          ? 'Breathe. Shake it out.'
          : reps
            ? `${reps} reps${rounds > 1 ? ` · Set ${round + 1} of ${rounds}` : ''}`
            : `${block.seconds}s${rounds > 1 ? ` · round ${round + 1} of ${rounds}` : ''}`,
        ...(reps ? { reps } : {}),
        ...(block.exerciseId ? { exerciseId: block.exerciseId } : {}),
        cues: [
          {
            text: restLabel ? 'REST' : (block.label || 'WORK').toUpperCase(),
            detail: restLabel
              ? 'Recover'
              : reps
                ? `${reps} reps${rounds > 1 ? ` · Set ${round + 1} of ${rounds}` : ''}`
                : rounds > 1
                  ? `Round ${round + 1} of ${rounds}`
                  : 'Stay sharp',
            speech: restLabel ? 'Rest' : block.label || 'Work',
          },
        ],
      });

      const hasNextRound = round < rounds - 1;
      const hasNextExercise = exerciseIndex < exercises.length - 1;
      if (rest > 0 && (hasNextRound || hasNextExercise)) {
        expanded.push({
          kind: 'rest',
          seconds: rest,
          label: 'Rest',
          sub: 'Breathe. Next round is coming.',
          cues: [{ text: 'REST', detail: `${rest}s`, speech: 'Rest' }],
        });
      }
    }
  });

  const total = workoutSeconds(workout);
  const workBlocks = exercises.filter((block) => !isRest(block));
  const totalRounds = workBlocks.reduce((sum, block) => sum + blockRounds(block), 0);
  const averageWork = workBlocks.length
    ? Math.round(workBlocks.reduce((sum, block) => sum + block.seconds, 0) / workBlocks.length)
    : 60;
  const restTotal = exercises.reduce(
    (sum, block, index) =>
      sum +
      blockRest(block) * Math.max(0, blockRounds(block) - 1) +
      (index < exercises.length - 1 ? blockRest(block) : 0),
    0,
  );
  const restCount = exercises.reduce(
    (sum, block, index) =>
      sum +
      (blockRest(block) > 0 ? Math.max(0, blockRounds(block) - 1) + (index < exercises.length - 1 ? 1 : 0) : 0),
    0,
  );

  return {
    id: uid('plan'),
    title: workout.name.trim() || 'Custom workout',
    type,
    level: 'Intermediate',
    focus: 'Custom',
    rounds: Math.max(1, totalRounds),
    workSec: averageWork,
    restSec: restCount ? Math.round(restTotal / restCount) : 0,
    blocks: [
      {
        kind: 'prepare',
        seconds: PREP_SECONDS,
        label: 'Get ready',
        sub: `${exercises.length} exercises · ${Math.max(1, totalRounds)} rounds · ${Math.max(1, Math.round(total / 60))} min.`,
        cues: [{ text: 'GET READY', detail: 'Set your space. First exercise is next.', speech: 'Get ready' }],
      },
      ...expanded,
    ],
    summary: `${exercises.length} exercises · ${Math.max(1, totalRounds)} rounds · about ${Math.max(1, Math.round(total / 60))} min.`,
    coachNote: workout.note || 'Your own session. Adjust it any time.',
  };
}
