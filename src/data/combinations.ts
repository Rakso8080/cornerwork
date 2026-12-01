import type { Cue, Level } from '../types.ts';

export interface PunchInfo {
  name: string;
  hand: 'Lead' | 'Rear';
  short: string;
  speech: string;
}

export const PUNCHES: Record<string, PunchInfo> = {
  '1': { name: 'Jab', hand: 'Lead', short: 'straight, lead hand', speech: 'jab' },
  '2': { name: 'Cross', hand: 'Rear', short: 'straight, rear hand', speech: 'cross' },
  '3': { name: 'Lead hook', hand: 'Lead', short: 'hook, lead hand', speech: 'lead hook' },
  '4': { name: 'Rear hook', hand: 'Rear', short: 'hook, rear hand', speech: 'rear hook' },
  '5': { name: 'Lead uppercut', hand: 'Lead', short: 'uppercut, lead hand', speech: 'lead uppercut' },
  '6': { name: 'Rear uppercut', hand: 'Rear', short: 'uppercut, rear hand', speech: 'rear uppercut' },
};

export const DEFENSE: Record<string, { label: string; speech: string; detail: string }> = {
  SLIPL: { label: 'Slip L', speech: 'slip left', detail: 'Slip outside, eyes on target, counter coming' },
  SLIPR: { label: 'Slip R', speech: 'slip right', detail: 'Roll under to the right, stay in range' },
  ROLL: { label: 'Roll', speech: 'roll', detail: 'Bend the knees, roll under the hook' },
  STEP: { label: 'Step back', speech: 'step back', detail: 'Rear foot first, reset at range' },
  PIVOT: { label: 'Pivot', speech: 'pivot', detail: 'Turn off the centre line, stay in stance' },
  GUARD: { label: 'Guard', speech: 'guard up', detail: 'Hands at the cheekbones, chin down' },
};

export type Focus = 'Power' | 'Speed' | 'Defense' | 'Body' | 'Footwork' | 'Counter';

export interface Combination {
  id: string;
  notation: string;
  level: Level;
  focus: Focus[];
  instructions: string;
  movement: string;
}

export const COMBINATIONS: Combination[] = [
  {
    id: 'c-1-2',
    notation: '1-2',
    level: 'Beginner',
    focus: ['Speed', 'Power'],
    instructions: 'The one-two: a snapping jab to find the range, then the cross straight down the middle.',
    movement: 'Small step in with the jab, settle your weight, then turn the hip into the cross.',
  },
  {
    id: 'c-1-1-2',
    notation: '1-1-2',
    level: 'Beginner',
    focus: ['Speed'],
    instructions: 'Double jab to close the distance and blind the guard, then the cross behind it.',
    movement: 'Step in on the first jab, keep the second short, drive off the rear foot for the cross.',
  },
  {
    id: 'c-1-2-3',
    notation: '1-2-3',
    level: 'Beginner',
    focus: ['Power', 'Counter'],
    instructions: 'The classic three: jab, cross, then the lead hook swinging around the guard.',
    movement: 'The cross turns your hip; the hook continues that rotation. Pivot the lead foot.',
  },
  {
    id: 'c-2-3-2',
    notation: '2-3-2',
    level: 'Beginner',
    focus: ['Power'],
    instructions: 'Cross, lead hook, cross. A heavy three-punch sequence that keeps the pressure on.',
    movement: 'Stay planted and rotate through the hips. Do not drift forward past your base.',
  },
  {
    id: 'c-1-3-2',
    notation: '1-3-2',
    level: 'Beginner',
    focus: ['Counter'],
    instructions: 'Jab to occupy the guard, hook around it, then the cross through the opening.',
    movement: 'Angle the lead foot slightly on the hook so the cross has room to travel.',
  },
  {
    id: 'c-3-2',
    notation: '3-2',
    level: 'Beginner',
    focus: ['Power'],
    instructions: 'Lead hook followed by the cross — a short, sharp combination for mid range.',
    movement: 'Turn the lead hip on the hook, then let the rear hip finish the job on the cross.',
  },
  {
    id: 'c-1-2-slip',
    notation: '1-2-SLIPL',
    level: 'Beginner',
    focus: ['Defense', 'Counter'],
    instructions: 'Punch, punch, then slip outside the counter you know is coming back.',
    movement: 'Slip with the knees, stay in range, eyes on the target and hands high.',
  },
  {
    id: 'c-1-2-3-2',
    notation: '1-2-3-2',
    level: 'Intermediate',
    focus: ['Power', 'Counter'],
    instructions: 'The four-punch staple: jab, cross, hook, cross.',
    movement: 'The second cross lands as the hook pulls the guard open. Pivot out afterwards.',
  },
  {
    id: 'c-1-2-5-2',
    notation: '1-2-5-2',
    level: 'Intermediate',
    focus: ['Body', 'Power'],
    instructions: 'Jab, cross, lead uppercut up the middle, then the cross over the top.',
    movement: 'Dip at the knees for the uppercut, drive up, then turn back into the cross.',
  },
  {
    id: 'c-3-2-3',
    notation: '3-2-3',
    level: 'Intermediate',
    focus: ['Power'],
    instructions: 'Hook, cross, hook — alternating hands around a tight guard.',
    movement: 'Keep the feet set, rotate the torso and let the hands follow the hips.',
  },
  {
    id: 'c-1-2-3-roll-2',
    notation: '1-2-3-ROLL-2',
    level: 'Intermediate',
    focus: ['Defense', 'Power'],
    instructions: 'Three punches, roll under the counter hook, come up with the cross.',
    movement: 'Roll down and across after the hook, then drive up into the cross.',
  },
  {
    id: 'c-1-6-3-2',
    notation: '1-6-3-2',
    level: 'Intermediate',
    focus: ['Body', 'Counter'],
    instructions: 'Jab to the head, rear uppercut to the body, lead hook, cross.',
    movement: 'Change levels on the uppercut, then come back up for the hook and cross.',
  },
  {
    id: 'c-5-2-3',
    notation: '5-2-3',
    level: 'Intermediate',
    focus: ['Body', 'Power'],
    instructions: 'Lead uppercut, cross, lead hook — all from close range.',
    movement: 'Short steps only. Keep your forehead near the opponent\'s shoulder.',
  },
  {
    id: 'c-1-2-slip-2-3',
    notation: '1-2-SLIPL-2-3',
    level: 'Intermediate',
    focus: ['Defense', 'Counter'],
    instructions: 'Jab, cross, slip outside, then cross and hook off the slip.',
    movement: 'The slip loads the rear hand. Come back up with your weight already turning.',
  },
  {
    id: 'c-3-3-2',
    notation: '3-3-2',
    level: 'Intermediate',
    focus: ['Body', 'Power'],
    instructions: 'Double lead hook — head then body — finished with the cross.',
    movement: 'Same arc, different height. Do not reset between the two hooks.',
  },
  {
    id: 'c-2-3-2-pivot',
    notation: '2-3-2-PIVOT',
    level: 'Intermediate',
    focus: ['Footwork', 'Power'],
    instructions: 'A heavy three, then pivot off the centre line before the counter arrives.',
    movement: 'Plant the lead foot on the last cross and swing the rear foot around.',
  },
  {
    id: 'c-6-3-2',
    notation: '6-3-2',
    level: 'Intermediate',
    focus: ['Body', 'Counter'],
    instructions: 'Rear uppercut through the middle, lead hook, cross.',
    movement: 'Stay low through the uppercut, then rise into the hook and cross.',
  },
  {
    id: 'c-4-3-2',
    notation: '4-3-2',
    level: 'Intermediate',
    focus: ['Power'],
    instructions: 'Rear hook, lead hook, cross. Short punches at close range.',
    movement: 'Feet set, rotate hard, and keep the lead hand at your chin between shots.',
  },
  {
    id: 'c-1-2-3-2-3',
    notation: '1-2-3-2-3',
    level: 'Advanced',
    focus: ['Power', 'Speed'],
    instructions: 'A five-punch barrage built on the one-two-three, finished with the hook.',
    movement: 'Keep your base under you; do not chase the punches forward.',
  },
  {
    id: 'c-1-2-5-3-2',
    notation: '1-2-5-3-2',
    level: 'Advanced',
    focus: ['Body', 'Power'],
    instructions: 'Change levels twice: head, head, uppercut, hook, cross.',
    movement: 'Dip only at the knees. Recover posture before the hook.',
  },
  {
    id: 'c-1-2-3-5-2',
    notation: '1-2-3-5-2',
    level: 'Advanced',
    focus: ['Power'],
    instructions: 'The classic long combination: jab, cross, hook, uppercut, cross.',
    movement: 'Stay balanced after the hook so the uppercut can drive from the floor.',
  },
  {
    id: 'c-3-2-5-3-2',
    notation: '3-2-5-3-2',
    level: 'Advanced',
    focus: ['Power', 'Body'],
    instructions: 'Hook, cross, uppercut, hook, cross — five punches without a pause.',
    movement: 'Rotate through the hips on every shot and keep your chin behind the shoulder.',
  },
  {
    id: 'c-1-2-6-3-2',
    notation: '1-2-6-3-2',
    level: 'Advanced',
    focus: ['Counter', 'Body'],
    instructions: 'Jab, cross, rear uppercut, lead hook, cross — a close-range finisher.',
    movement: 'Step in on the jab and stay inside. Small feet, tight punches.',
  },
  {
    id: 'c-1-1-2-5-2',
    notation: '1-1-2-5-2',
    level: 'Advanced',
    focus: ['Speed', 'Body'],
    instructions: 'Double jab, cross, lead uppercut, cross — pressure without a reset.',
    movement: 'Walk them down with the jabs, then sit down on the last cross.',
  },
  {
    id: 'c-2-3-2-slip-2-3',
    notation: '2-3-2-SLIPR-2-3',
    level: 'Advanced',
    focus: ['Defense', 'Counter'],
    instructions: 'Three punches, slip inside, then two more off the slip.',
    movement: 'Slip to the rear-hand side, stay low, and turn the hip into the cross immediately.',
  },
  {
    id: 'c-1-2-roll-2-3-2',
    notation: '1-2-ROLL-2-3-2',
    level: 'Advanced',
    focus: ['Defense', 'Power'],
    instructions: 'Jab, cross, roll under the counter, then cross, hook, cross.',
    movement: 'Roll down and across, come up on the outside, and keep the pressure on.',
  },
  {
    id: 'c-4-3-4-2',
    notation: '4-3-4-2',
    level: 'Advanced',
    focus: ['Power', 'Body'],
    instructions: 'Alternating hooks in close, finished with the rear cross.',
    movement: 'Stay in the pocket with your forehead tucked. Rotate, do not swing.',
  },
  {
    id: 'c-5-3-5-2',
    notation: '5-3-5-2',
    level: 'Advanced',
    focus: ['Body', 'Counter'],
    instructions: 'Lead uppercut, lead hook, lead uppercut, cross — same hand, three angles.',
    movement: 'Change height on every punch and keep the rear hand at your chin.',
  },
];

export const FOCUS_TAGS: Focus[] = ['Power', 'Speed', 'Defense', 'Body', 'Footwork', 'Counter'];

export function punchName(token: string): string {
  return PUNCHES[token]?.name ?? DEFENSE[token]?.label ?? token;
}

/** Human-readable list: "Jab · Cross · Slip L" */
export function describeNotation(notation: string): string {
  return notation.split('-').map(punchName).join(' · ');
}

export function isDefenseToken(token: string): boolean {
  return Boolean(DEFENSE[token]);
}

/** Spoken version for the voice coach: "one, two, slip left" */
export function speechFor(notation: string): string {
  return notation
    .split('-')
    .map((t) => (DEFENSE[t] ? DEFENSE[t].speech : PUNCHES[t]?.speech ?? t))
    .join(', ');
}

export function cueForCombination(combo: Combination): Cue {
  return {
    text: combo.notation.replace(/-/g, '–'),
    detail: describeNotation(combo.notation),
    speech: speechFor(combo.notation),
  };
}

export function defenseCue(token: string): Cue {
  const d = DEFENSE[token];
  return { text: d.label.toUpperCase(), detail: d.detail, speech: d.speech };
}

export function combosFor(level: Level, focus?: Focus | null): Combination[] {
  const order: Record<Level, number> = { Beginner: 0, Intermediate: 1, Advanced: 2 };
  return COMBINATIONS.filter((c) => {
    const levelOk = order[c.level] <= order[level];
    const focusOk = !focus || c.focus.includes(focus);
    return levelOk && focusOk;
  });
}

/** Generate a physically sensible random combination from the curated pool. */
export function randomCombination(level: Level, focus?: Focus | null): Combination {
  const pool = combosFor(level, focus);
  const usable = pool.length ? pool : COMBINATIONS;
  if (level === 'Advanced') return usable[Math.floor(Math.random() * usable.length)];
  // For beginners, favour the shortest two- and three-punch options.
  const short = usable.filter((c) => c.notation.split('-').length <= 3);
  const list = short.length ? short : usable;
  return list[Math.floor(Math.random() * list.length)];
}

/** Build a shuffled cue list for a round: combinations interleaved with defence and movement. */
export function roundCues(level: Level, focus: Focus | null, count: number): Cue[] {
  const cues: Cue[] = [];
  const defences = focus === 'Defense' ? ['SLIPL', 'SLIPR', 'ROLL', 'STEP', 'PIVOT'] : ['SLIPL', 'SLIPR', 'STEP'];
  const movement = ['Move your feet', 'Circle out', 'Reset your stance', 'Breathe', 'Angle off'];
  for (let i = 0; i < count; i += 1) {
    if (i > 0 && i % 4 === 3) {
      cues.push(defenseCue(defences[Math.floor(Math.random() * defences.length)]));
    } else if (i > 0 && i % 5 === 4) {
      cues.push({ text: movement[Math.floor(Math.random() * movement.length)].toUpperCase(), detail: 'Stay light, keep your guard up', speech: 'move' });
    } else {
      cues.push(cueForCombination(randomCombination(level, focus)));
    }
  }
  return cues;
}
