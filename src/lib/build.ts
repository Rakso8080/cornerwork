import type { AppState, Cue, Level, PlanBlock, SessionPlan, SessionType } from '../types.ts';
import {
  cueForCombination,
  defenseCue,
  describeNotation,
  roundCues,
  type Combination,
  type Focus,
} from '../data/combinations.ts';
import { CONDITIONING, type ConditioningWorkout } from '../data/conditioning.ts';
import { buildStrengthWorkout, type Exercise } from '../data/strength.ts';
import { programById, programDays, type Program, type ProgramDay } from '../data/programs.ts';
import type { FootworkDrill } from '../data/footwork.ts';
import { clamp, dayKey, daysBetween, uid } from './format.ts';

export const PREP_SECONDS = 8;

function prep(label = 'Get ready', sub = 'Find your stance. Breathe.'): PlanBlock {
  return {
    kind: 'prepare',
    seconds: PREP_SECONDS,
    label,
    sub,
    cues: [{ text: 'GET READY', detail: 'Wrap up, breathe out, find your stance', speech: 'Get ready' }],
  };
}

function restBlock(seconds: number, sub: string, nextUp?: string): PlanBlock {
  return {
    kind: 'rest',
    seconds,
    label: 'Rest',
    sub,
    cues: nextUp ? [{ text: 'REST', detail: `Next: ${nextUp}` }] : undefined,
  };
}

export interface BoxingOptions {
  rounds: number;
  workSec: number;
  restSec: number;
  level: Level;
  focus?: Focus | null;
  title?: string;
  type?: SessionType;
  summary?: string;
  programId?: string;
  programDay?: number;
  themes?: { name: string; focus: Focus | null; cue: string }[];
  exerciseName?: string;
}

export function makeBoxingPlan(opts: BoxingOptions): SessionPlan {
  const {
    rounds,
    workSec,
    restSec,
    level,
    focus = null,
    title = 'Boxing rounds',
    type = 'boxing',
    summary,
    programId,
    programDay,
    themes,
  } = opts;

  const roundsSafe = clamp(Math.round(rounds), 1, 20);
  const blocks: PlanBlock[] = [prep('Get ready', roundsSafe > 1 ? `${roundsSafe} rounds. First bell coming up.` : 'One round. Make it count.')];

  for (let r = 0; r < roundsSafe; r += 1) {
    const theme = themes?.[r % themes.length];
    const cueCount = clamp(Math.floor(workSec / 12), 3, 20);
    const cues = roundCues(level, theme?.focus ?? focus, cueCount);
    if (theme) {
      cues.unshift({
        text: theme.name.toUpperCase(),
        detail: theme.cue,
        speech: `${theme.name}. ${theme.cue}`,
      });
    }
    blocks.push({
      kind: 'work',
      seconds: workSec,
      label: `Round ${r + 1}`,
      sub: theme ? theme.name : focus ? `${focus} focus` : 'Free work',
      cues,
      cueEvery: workSec / cues.length,
      round: r + 1,
      totalRounds: roundsSafe,
    });
    if (r < roundsSafe - 1) {
      blocks.push(restBlock(restSec, 'Breathe through your nose. Shake the arms out.', `Round ${r + 2}`));
    }
  }

  return {
    id: uid('plan'),
    title,
    type,
    level,
    focus: focus ?? 'Boxing',
    rounds: roundsSafe,
    workSec,
    restSec,
    blocks,
    summary: summary ?? `${roundsSafe} × ${formatLen(workSec)} rounds with ${restSec}s rest.`,
    coachNote: 'Stay relaxed. Loose hands are fast hands.',
    programId,
    programDay,
  };
}

function formatLen(seconds: number): string {
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds}s`;
}

const SHADOW_THEMES: Record<string, { name: string; focus: Focus | null; cue: string }> = {
  'Warm-up': { name: 'Warm-up', focus: null, cue: 'Light movement. Loose shoulders. Find your rhythm.' },
  Technique: { name: 'Technique', focus: null, cue: 'Clean punches. Move after every combination.' },
  Defence: { name: 'Defence', focus: 'Defense', cue: 'Slip, roll, counter. Stay in range.' },
  Speed: { name: 'Speed', focus: 'Speed', cue: 'Fast hands, short bursts, no tension.' },
  Power: { name: 'Power', focus: 'Power', cue: 'Sit down on your shots. Turn the hip.' },
  Finisher: { name: 'Finisher', focus: 'Speed', cue: 'Empty the tank. Keep your technique.' },
  Footwork: { name: 'Footwork', focus: 'Footwork', cue: 'Move first, punch second. Never cross your feet.' },
};

export function shadowboxThemes(rounds: number) {
  const base = ['Warm-up', 'Technique', 'Footwork', 'Defence', 'Speed', 'Power'];
  if (rounds <= 1) return [SHADOW_THEMES['Warm-up']];
  if (rounds === 2) return [SHADOW_THEMES['Warm-up'], SHADOW_THEMES.Technique];
  const interior = Array.from({ length: rounds - 1 }, (_, i) => SHADOW_THEMES[base[i % base.length]]);
  return [...interior, SHADOW_THEMES.Finisher];
}

export function makeShadowboxPlan(minutes: number, level: Level = 'Beginner', workSec = 120, restSec = 30): SessionPlan {
  const rounds = clamp(Math.round((minutes * 60) / (workSec + restSec)), 2, 16);
  return makeBoxingPlan({
    rounds,
    workSec,
    restSec,
    level,
    title: `Shadowboxing · ${minutes} min`,
    type: 'shadowboxing',
    summary: `A ${minutes}-minute guided shadowbox: ${rounds} rounds of ${formatLen(workSec)} with ${restSec}s rest.`,
    themes: shadowboxThemes(rounds),
  });
}

export function makeFootworkPlan(drill: FootworkDrill, rounds = 3, workSec = drill.seconds): SessionPlan {
  const count = clamp(Math.round(rounds), 1, 14);
  const seconds = clamp(Math.round(workSec), 30, 240);
  const blocks: PlanBlock[] = [
    prep('Get ready', `${drill.name} · find your stance, feet live, hands up.`),
  ];
  // A cadence, not a lecture. The big text calls the next beat while the
  // detail cycles through the technical points, so the feet keep moving.
  const cadence = drill.cadence?.length ? drill.cadence : ['SET', 'MOVE', 'RESET'];
  const beats = Math.max(4, Math.floor(seconds / 2.5));
  const cues: Cue[] = Array.from({ length: beats }, (_, i) => ({
    text: cadence[i % cadence.length],
    detail: drill.steps[i % drill.steps.length],
    speech: cadence[i % cadence.length],
  }));

  for (let r = 0; r < count; r += 1) {
    blocks.push({
      kind: 'work',
      seconds,
      label: drill.name,
      sub: `${drill.cue} · Round ${r + 1}/${count}`,
      cues,
      cueEvery: seconds / cues.length,
      round: r + 1,
      totalRounds: count,
    });
    if (r < count - 1) blocks.push(restBlock(30, 'Shake the legs out. Stay on the balls of your feet.', drill.name));
  }

  return {
    id: uid('plan'),
    title: `Footwork · ${drill.name}`,
    type: 'shadowboxing',
    level: drill.level,
    focus: 'Footwork',
    rounds: count,
    workSec: seconds,
    restSec: 30,
    blocks,
    summary: `${count} × ${formatLen(seconds)} rounds · ${drill.name} · 30s rest.`,
    coachNote: drill.cue,
  };
}

export function makeConditioningPlan(workout: ConditioningWorkout, circuits = workout.circuits): SessionPlan {
  const circuitCount = clamp(Math.round(circuits), 1, 8);
  const blocks: PlanBlock[] = [prep('Get ready', `${circuitCount} ${circuitCount === 1 ? 'circuit' : 'circuits'} · ${formatLen(workout.workSec)} work / ${formatLen(workout.restSec)} rest`)];
  for (let c = 0; c < circuitCount; c += 1) {
    workout.exercises.forEach((ex, i) => {
      blocks.push({
        kind: 'work',
        seconds: workout.workSec,
        label: ex.name,
        sub: `${ex.detail} · Circuit ${c + 1}/${circuitCount}`,
        cues: [{ text: ex.name.toUpperCase(), detail: ex.detail, speech: ex.name }],
      });
      const isLast = c === circuitCount - 1 && i === workout.exercises.length - 1;
      if (!isLast) {
        const next = workout.exercises[(i + 1) % workout.exercises.length];
        blocks.push(restBlock(workout.restSec, 'Keep moving gently. Breathe.', next.name));
      }
    });
  }
  const totalSec = blocks.reduce((n, b) => n + b.seconds, 0);
  return {
    id: uid('plan'),
    title: workout.name,
    type: 'conditioning',
    level: workout.level,
    focus: workout.type,
    rounds: circuitCount,
    workSec: workout.workSec,
    restSec: workout.restSec,
    blocks,
    summary: `${circuitCount} × circuits · ${workout.exercises.length} movements · about ${Math.round(totalSec / 60)} min.`,
    coachNote: workout.note,
  };
}

export function makeStrengthPlan(exercises: Exercise[], level: Level, title = 'Strength session'): SessionPlan {
  const blocks: PlanBlock[] = [prep('Get ready', 'Set up your space and your weights.')];
  exercises.forEach((ex, i) => {
    for (let set = 1; set <= ex.sets; set += 1) {
      blocks.push({
        kind: 'work',
        seconds: ex.workSec,
        label: ex.name,
        sub: `${ex.reps} reps · Set ${set} of ${ex.sets}`,
        exerciseId: ex.id,
        cues: [
          {
            text: ex.name.toUpperCase(),
            detail: `${ex.reps} reps${ex.sets > 1 ? ` · set ${set}/${ex.sets}` : ''}`,
            speech: ex.name,
          },
        ],
      });
      const lastOfExercise = set === ex.sets;
      const lastOfAll = i === exercises.length - 1 && lastOfExercise;
      if (!lastOfAll) {
        const next = lastOfExercise ? exercises[i + 1] : ex;
        blocks.push(
          restBlock(
            ex.restSec,
            lastOfExercise ? 'Reset the weight, get set for the next movement.' : 'Breathe. Stay loose.',
            next.name,
          ),
        );
      }
    }
  });
  const totalSec = blocks.reduce((n, b) => n + b.seconds, 0);
  return {
    id: uid('plan'),
    title,
    type: 'strength',
    level,
    focus: exercises[0]?.category ?? 'Strength',
    rounds: 0,
    workSec: 0,
    restSec: 0,
    blocks,
    summary: `${exercises.length} exercises · ${exercises.reduce((n, e) => n + e.sets, 0)} sets · about ${Math.round(totalSec / 60)} min.`,
    coachNote: 'Leave two reps in the tank on every set. Technique first, always.',
  };
}

/**
 * A short guided lesson through the boxing numbering system: each number is
 * taught on its own, then built into the combinations people actually call.
 */
export function makeBasicsPlan(level: Level = 'Beginner'): SessionPlan {
  const steps: { notation: string; detail: string; speech: string; seconds: number }[] = [
    { notation: '1', detail: 'Jab — lead hand, straight out and straight back. The rangefinder.', speech: 'one, jab', seconds: 40 },
    { notation: '2', detail: 'Cross — rear hand, turn the hip. The power punch down the middle.', speech: 'two, cross', seconds: 40 },
    { notation: '3', detail: 'Lead hook — lead hand swings around the guard, elbow at shoulder height.', speech: 'three, lead hook', seconds: 40 },
    { notation: '1-2', detail: 'Jab to find the range, cross behind it. The first combination every coach calls.', speech: 'one, two', seconds: 45 },
    { notation: '1-2-3', detail: 'Add the lead hook. Your hips keep turning from the cross into the hook.', speech: 'one, two, three', seconds: 45 },
    { notation: '1-2-3-2', detail: 'Finish back down the middle with the cross. Four punches, one rhythm.', speech: 'one, two, three, two', seconds: 50 },
  ];
  const blocks: PlanBlock[] = [
    prep('The numbers', 'Six short steps. Say the numbers out loud as you throw them.'),
  ];
  steps.forEach((step, index) => {
    blocks.push({
      kind: 'work',
      seconds: step.seconds,
      label: step.notation.replace(/-/g, '–'),
      sub: step.detail,
      cues: [
        { text: step.notation.replace(/-/g, '–'), detail: step.detail, speech: step.speech },
        { text: step.notation.replace(/-/g, '–'), detail: 'Keep the hands returning to the cheekbones.', speech: step.speech },
      ],
      cueEvery: step.seconds / 2,
    });
    if (index < steps.length - 1) blocks.push(restBlock(15, 'Shake it out. Next number.', steps[index + 1].notation));
  });
  return {
    id: uid('plan'),
    title: 'The numbers · boxing basics',
    type: 'combinations',
    level,
    focus: 'Technique',
    rounds: 0,
    workSec: 45,
    restSec: 15,
    blocks,
    summary: 'A six-step lesson: 1, 2, 3, then 1–2, 1–2–3 and 1–2–3–2. About six minutes.',
    coachNote: 'Numbers are a language. Once you can hear “1–2–3” and throw it without thinking, you can learn any combination a coach calls.',
  };
}

export function makeRecoveryPlan(): SessionPlan {
  const movements = [
    { name: 'Neck release', detail: 'Slow half-circles. Never roll the head backwards.' },
    { name: 'Shoulder circles', detail: 'Big, easy circles. Let the arms hang heavy.' },
    { name: 'Cat–cow', detail: 'Move with the breath, one vertebra at a time.' },
    { name: 'Hip flexor stretch', detail: 'Half-kneel, tuck the pelvis, breathe.' },
    { name: 'Hamstring stretch', detail: 'Hinge with a flat back, soften the knee.' },
    { name: 'Ankle rocks', detail: 'Knees over toes, heels down.' },
    { name: 'Easy march', detail: 'Light movement, shake everything out.' },
    { name: 'Box breathing', detail: 'In for 4, hold 4, out for 4, hold 4.' },
  ];
  const blocks: PlanBlock[] = [prep('Recovery flow', 'Move slowly. Nothing should hurt.')];
  movements.forEach((m, i) => {
    blocks.push({
      kind: 'work',
      seconds: 45,
      label: m.name,
      sub: m.detail,
      cues: [{ text: m.name.toUpperCase(), detail: m.detail, speech: m.name }],
    });
    if (i < movements.length - 1) blocks.push(restBlock(10, 'Transition slowly.', movements[i + 1].name));
  });
  return {
    id: uid('plan'),
    title: 'Recovery flow',
    type: 'recovery',
    level: 'Beginner',
    focus: 'Mobility',
    rounds: 0,
    workSec: 45,
    restSec: 10,
    blocks,
    summary: 'Eight gentle mobility movements, under seven minutes.',
    coachNote: 'Recovery is training. Stop if anything sharpens into pain.',
  };
}

export function makeComboPlan(combo: Combination, level: Level, rounds = 3, workSec = 150, restSec = 45): SessionPlan {
  const blocks: PlanBlock[] = [
    prep('Get ready', `${combo.notation.replace(/-/g, '–')} · ${describeNotation(combo.notation)}`),
  ];
  const perRound = clamp(Math.floor(workSec / 10), 3, 18);
  for (let r = 0; r < rounds; r += 1) {
    const cues: Cue[] = [];
    for (let i = 0; i < perRound; i += 1) {
      if (i > 0 && i % 4 === 3) {
        cues.push(defenseCue(['SLIPL', 'SLIPR', 'ROLL', 'PIVOT'][r % 4]));
      } else if (i > 0 && i % 5 === 4) {
        cues.push({ text: 'MOVE', detail: 'Reset the angle, then throw it again', speech: 'move' });
      } else {
        cues.push(cueForCombination(combo));
      }
    }
    blocks.push({
      kind: 'work',
      seconds: workSec,
      label: `Round ${r + 1}`,
      sub: combo.notation.replace(/-/g, '–'),
      cues,
      cueEvery: workSec / cues.length,
      round: r + 1,
      totalRounds: rounds,
    });
    if (r < rounds - 1) blocks.push(restBlock(restSec, 'Breathe. Rehearse it in your head.', `Round ${r + 2}`));
  }
  return {
    id: uid('plan'),
    title: `Drill · ${combo.notation.replace(/-/g, '–')}`,
    type: 'combinations',
    level,
    focus: 'Combinations',
    rounds,
    workSec,
    restSec,
    blocks,
    summary: `${rounds} rounds of ${combo.notation.replace(/-/g, '–')} — ${describeNotation(combo.notation)}.`,
    coachNote: combo.movement,
  };
}

export function makeConditioningByMinutes(minutes: number, level: Level, equipment: string[] = ['none']): SessionPlan {
  const levelOrder = { Beginner: 0, Intermediate: 1, Advanced: 2 } as const;
  const candidates = CONDITIONING.filter(
    (c) => levelOrder[c.level] <= levelOrder[level] && (c.equipment.includes('none') || c.equipment.some((e) => equipment.includes(e))),
  );
  const pool = candidates.length ? candidates : CONDITIONING.slice(0, 3);
  const duration = (c: ConditioningWorkout, circuits = c.circuits) =>
    circuits * c.exercises.length * (c.workSec + c.restSec) / 60;
  const scored = pool
    .map((c) => ({
      workout: c,
      circuits: clamp(Math.round((minutes * 60) / (c.exercises.length * (c.workSec + c.restSec))), 1, 5),
      diff: 0,
    }))
    .map((x) => ({ ...x, diff: Math.abs(duration(x.workout, x.circuits) - minutes) }))
    .sort((a, b) => a.diff - b.diff);
  const best = scored[0];
  return makeConditioningPlan(best.workout, best.circuits);
}

export function makeProgramPlan(program: Program, dayIndex: number, state: AppState): SessionPlan {
  const days = programDays(program);
  const index = clamp(dayIndex, 0, days.length - 1);
  const day: ProgramDay = days[index];
  const profile = state.profile;
  const level = profile.experience;
  let plan: SessionPlan;

  switch (day.type) {
    case 'boxing': {
      const workSec = 180;
      const restSec = 60;
      const rounds = clamp(Math.round((day.minutes * 60) / (workSec + restSec)), 2, 12);
      plan = makeBoxingPlan({ rounds, workSec, restSec, level, title: day.title, summary: day.detail });
      break;
    }
    case 'shadowboxing':
      plan = makeShadowboxPlan(day.minutes, level);
      plan.title = day.title;
      plan.summary = day.detail;
      break;
    case 'conditioning':
      plan = makeConditioningByMinutes(day.minutes, level, profile.equipment);
      plan.title = day.title;
      plan.summary = `${plan.title}: ${plan.summary} ${day.detail}`;
      break;
    case 'strength': {
      const exercises = buildStrengthWorkout(level, profile.equipment, 'Full body', 5);
      plan = makeStrengthPlan(exercises, level, day.title);
      plan.summary = `${exercises.length} exercises · about ${day.minutes} min. ${day.detail}`;
      break;
    }
    case 'combinations': {
      plan = makeBoxingPlan({
        rounds: clamp(Math.round(day.minutes / 3), 2, 10),
        workSec: 150,
        restSec: 45,
        level,
        focus: 'Counter',
        title: day.title,
        type: 'combinations',
        summary: day.detail,
      });
      break;
    }
    case 'recovery':
    default:
      plan = makeRecoveryPlan();
      plan.title = day.title;
      plan.summary = day.detail;
      break;
  }

  plan.programId = program.id;
  plan.programDay = index + 1;
  plan.title = day.title;
  return plan;
}

export interface DailyPick {
  plan: SessionPlan;
  kicker: string;
  reason: string;
}

function minutesSince(iso: string): number {
  return daysBetween(iso, new Date());
}

/**
 * Deterministic, explainable daily recommendation. No fabricated AI claims:
 * it reads your plan, check-in, equipment and recent history and picks a session.
 */
export function recommendedPlan(state: AppState): DailyPick {
  const { profile, sessions, program } = state;
  const level = profile.experience;
  const today = dayKey();
  const checkin = state.checkins.find((c) => c.date === today);

  if (program) {
    const prog = programById(program.id);
    if (prog) {
      const done = sessions.filter((s) => s.programId === prog.id).length;
      const days = programDays(prog);
      const index = Math.min(done, days.length - 1);
      const plan = makeProgramPlan(prog, index, state);
      const finished = done >= days.length;
      return {
        plan,
        kicker: `${prog.name.toUpperCase()} · DAY ${index + 1}`,
        reason: finished
          ? 'You have finished this program — this is the final day again. Pick another program when you are ready.'
          : `Day ${index + 1} of ${days.length}: ${days[index].detail}`,
      };
    }
  }

  if (checkin && (checkin.soreness >= 4 || checkin.energy <= 2)) {
    return {
      plan: makeRecoveryPlan(),
      kicker: 'RECOVERY · PICKED FOR YOU',
      reason: 'You reported high soreness or low energy today. Mobility and easy movement is the training that helps most.',
    };
  }

  if (!sessions.length) {
    const plan = makeBoxingPlan({
      rounds: 3,
      workSec: 120,
      restSec: 45,
      level: 'Beginner',
      focus: null,
      title: 'First bell',
      type: 'boxing',
      summary: 'Three short rounds: jab, one-two, then put it together. No equipment needed.',
    });
    plan.id = uid('plan');
    return {
      plan,
      kicker: 'START HERE',
      reason: 'Your first session: three short rounds to learn the jab and the one-two. Nothing to buy, nothing to prove.',
    };
  }

  const last = sessions[0];
  const lastDays = minutesSince(last.startedAt);

  if (lastDays === 0 && last.type === 'conditioning') {
    const plan = makeBoxingPlan({
      rounds: clamp(Math.round(profile.duration / 4), 3, 8),
      workSec: 120,
      restSec: 45,
      level,
      focus: 'Speed',
      title: 'Technique rounds',
      summary: 'You put the engine to work today. Now keep the hands sharp.',
    });
    return {
      plan,
      kicker: 'TODAY’S TRAINING',
      reason: 'You already trained hard today, so this is skill work: light, fast rounds that will not bury you.',
    };
  }

  const rotation: Record<string, () => SessionPlan> = {
    boxing: () => {
      if (profile.hasBag || profile.equipment.includes('boxing-bag')) {
        const plan = makeBoxingPlan({
          rounds: 5,
          workSec: 180,
          restSec: 60,
          level,
          focus: 'Power',
          title: 'Heavy bag rounds',
          summary: 'Five three-minute rounds on the bag. Wrap your hands.',
        });
        return plan;
      }
      return makeShadowboxPlan(profile.duration, level);
    },
    shadowboxing: () => {
      const exercises = buildStrengthWorkout(level, profile.equipment, 'Full body', 4);
      return makeStrengthPlan(exercises, level, 'Strength for boxing');
    },
    strength: () => makeConditioningByMinutes(Math.min(24, profile.duration), level, profile.equipment),
    conditioning: () =>
      makeBoxingPlan({
        rounds: 3,
        workSec: 180,
        restSec: 60,
        level,
        focus: 'Defense',
        title: 'Defence rounds',
        summary: 'Three rounds with a defensive focus: guard, slip, counter.',
      }),
    combinations: () =>
      makeBoxingPlan({
        rounds: 4,
        workSec: 120,
        restSec: 45,
        level,
        focus: 'Power',
        title: 'Five-punch rounds',
        summary: 'Four rounds building combinations, then letting them go.',
      }),
    recovery: () =>
      makeShadowboxPlan(Math.min(15, profile.duration), level),
  };

  const key = last.type;
  const builder = rotation[key] ?? rotation.boxing;
  const plan = builder();
  return {
    plan,
    kicker: 'TODAY’S TRAINING',
    reason:
      key === 'strength'
        ? 'You lifted last time, so today is conditioning and movement. Strength plus engine is the whole job.'
        : 'Based on your last session and your goal, this is the most useful next step. Adjust anything below.',
  };
}

export function planMinutes(plan: SessionPlan): number {
  return Math.round(plan.blocks.reduce((n, b) => n + b.seconds, 0) / 60);
}
