import type { CustomBlock, CustomWorkout, SessionPlan } from '../types';
import { clamp, uid } from './format';
import { PREP_SECONDS } from './build';

export const MAX_BLOCKS = 40;
export const MIN_BLOCK_SEC = 5;
export const MAX_BLOCK_SEC = 900;

export function blankBlock(label = 'Work', seconds = 60): CustomBlock {
  return { id: uid('cb'), label, seconds: clamp(Math.round(seconds), MIN_BLOCK_SEC, MAX_BLOCK_SEC) };
}

export function blankWorkout(): CustomWorkout {
  return {
    id: uid('custom'),
    name: '',
    note: '',
    blocks: [blankBlock('Round 1', 180), blankBlock('Rest', 60), blankBlock('Round 2', 180)],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function workoutSeconds(workout: CustomWorkout): number {
  return workout.blocks.reduce((n, b) => n + b.seconds, 0);
}

export function customWorkoutTemplates(): { id: string; name: string; note: string; blocks: CustomBlock[] }[] {
  return [
    {
      id: 'tpl-intervals',
      name: '3 × 3 minute rounds',
      note: 'A clean boxing session: three rounds, one minute rest.',
      blocks: [
        blankBlock('Round 1', 180),
        blankBlock('Rest', 60),
        blankBlock('Round 2', 180),
        blankBlock('Rest', 60),
        blankBlock('Round 3', 180),
      ],
    },
    {
      id: 'tpl-circuit',
      name: 'Bodyweight circuit',
      note: 'Five movements, forty seconds on, twenty off, three times through.',
      blocks: [
        blankBlock('Push-ups', 40),
        blankBlock('Squats', 40),
        blankBlock('Plank', 40),
        blankBlock('Reverse lunges', 40),
        blankBlock('Mountain climbers', 40),
      ],
    },
    {
      id: 'tpl-finisher',
      name: 'Six-minute finisher',
      note: 'Short, sharp, no equipment. End a session with it or run it alone.',
      blocks: [
        blankBlock('Jab–cross', 30),
        blankBlock('Shadowbox', 30),
        blankBlock('Squat jumps', 30),
        blankBlock('Rest', 30),
      ],
    },
  ];
}

/** Turn a saved custom workout into something the session player understands. */
export function customPlan(workout: CustomWorkout): SessionPlan {
  const blocks = workout.blocks.length ? workout.blocks : [blankBlock('Work', 60)];
  const workBlocks = blocks.filter((b) => b.label.toLowerCase() !== 'rest');
  const total = workoutSeconds(workout);
  return {
    id: uid('plan'),
    title: workout.name.trim() || 'Custom workout',
    type: 'conditioning',
    level: 'Intermediate',
    focus: 'Custom',
    rounds: workBlocks.length,
    workSec: Math.round(total / Math.max(1, blocks.length)),
    restSec: 0,
    blocks: [
      {
        kind: 'prepare',
        seconds: PREP_SECONDS,
        label: 'Get ready',
        sub: `${blocks.length} blocks · ${Math.max(1, Math.round(total / 60))} min. Your workout, your rules.`,
        cues: [{ text: 'GET READY', detail: 'Set your space. First block is next.', speech: 'Get ready' }],
      },
      ...blocks.map((b) => {
        const isRest = b.label.toLowerCase() === 'rest' || b.label.toLowerCase().startsWith('rest ');
        return {
          kind: isRest ? ('rest' as const) : ('work' as const),
          seconds: b.seconds,
          label: b.label || 'Work',
          sub: b.hint || (isRest ? 'Breathe. Shake it out.' : `${b.seconds}s · custom block`),
          cues: [
            {
              text: (b.label || 'WORK').toUpperCase(),
              detail: b.hint || (isRest ? 'Recover' : 'Stay sharp'),
              speech: b.label || 'Work',
            },
          ],
        };
      }),
    ],
    summary: `${blocks.length} blocks · about ${Math.max(1, Math.round(total / 60))} min.`,
    coachNote: workout.note || 'Your own session. Adjust it any time.',
  };
}
