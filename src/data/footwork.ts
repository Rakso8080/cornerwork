import type { Level } from '../types.ts';

/**
 * Footwork is taught as a small number of repeatable shapes, not as a list of
 * tips. Every drill maps to a top-down animation in FootworkFigure so the feet
 * can be copied rather than imagined.
 */
export type FootworkPattern = 'step-drag' | 'shuffle' | 'pivot' | 'l-step' | 'switch' | 'angle-out';

export interface FootworkDrill {
  id: string;
  name: string;
  tag: string;
  level: Level;
  seconds: number;
  pattern: FootworkPattern;
  why: string;
  cue: string;
  steps: string[];
  /** Short words called on a beat during the timed drill. */
  cadence: string[];
  cameraLine: string;
}

export const FOOTWORK_DRILLS: FootworkDrill[] = [
  {
    id: 'step-drag',
    name: 'Step & drag',
    tag: 'Range',
    level: 'Beginner',
    seconds: 60,
    pattern: 'step-drag',
    why: 'This is how you enter and leave range without falling over your own feet. The lead foot asks the question; the rear foot answers it.',
    cue: 'Lead first. Rear follows the same distance. Never cross.',
    cadence: ['LEAD', 'REAR', 'SET', 'LEAD', 'REAR', 'RESET'],
    steps: [
      'Start in your stance: lead foot forward, rear heel light, knees soft.',
      'Push off the rear foot and let the lead foot step straight forward, only as far as you can stay balanced.',
      'Bring the rear foot the same distance — do not let the stance get long and narrow.',
      'Reverse it: rear foot steps back first, then the lead follows. Stay on the balls of your feet.',
    ],
    cameraLine: 'Move in and out in stance. If your feet click together, the step was too big.',
  },
  {
    id: 'shuffle',
    name: 'Lateral shuffle',
    tag: 'Defence',
    level: 'Beginner',
    seconds: 60,
    pattern: 'shuffle',
    why: 'A slip is only as good as the step underneath it. This teaches you to move off the centre line while keeping your base and your eyes on the target.',
    cue: 'Push with the near foot. Slide the far foot. Never cross.',
    cadence: ['PUSH', 'SLIDE', 'SET', 'PUSH', 'SLIDE', 'RESET'],
    steps: [
      'From your stance, push off the foot on the side you are moving away from.',
      'The lead foot slides first; the rear foot follows the same distance.',
      'Keep your head over your hips and your hands where they were. Do not lean.',
      'Go two steps one way, two the other. Reset your stance every time.',
    ],
    cameraLine: 'Small steps. The feet stay under you — no hopping, no crossing.',
  },
  {
    id: 'pivot',
    name: 'Pivot out',
    tag: 'Angle',
    level: 'Intermediate',
    seconds: 60,
    pattern: 'pivot',
    why: 'A pivot takes you off the line of a punch and puts you at an angle to hit back. It is the most useful footwork in a real exchange.',
    cue: 'Rear heel up, turn off the line, eyes stay on the target.',
    cadence: ['HEEL UP', 'TURN', 'PLANT', 'RESET'],
    steps: [
      'Lift the rear heel and pivot on the ball of the rear foot.',
      'Let the lead foot turn with you — do not let it stay planted and twist your knee.',
      'Turn about 45 degrees, not 90. You want an angle, not a new address.',
      'Reset to your stance before you throw. Never punch while still spinning.',
    ],
    cameraLine: 'Pivot on the ball of the rear foot. The knee follows the toes.',
  },
  {
    id: 'l-step',
    name: 'L-step',
    tag: 'Angle',
    level: 'Intermediate',
    seconds: 60,
    pattern: 'l-step',
    why: 'The L-step moves you forward and sideways at once. It turns a straight combination into an attack from a new angle instead of a race backwards.',
    cue: 'Lead steps up. Rear steps across. Make a right angle.',
    cadence: ['LEAD UP', 'REAR ACROSS', 'SET', 'RESET'],
    steps: [
      'Lead foot steps forward and slightly to the outside.',
      'Rear foot steps across at an angle, closing the distance without crossing.',
      'You should finish in a stance, not with your feet in a line.',
      'Reset, then repeat to the other side. Keep the steps short enough to punch off.',
    ],
    cameraLine: 'Forward, then across. If the rear foot lands behind the lead, the angle is gone.',
  },
  {
    id: 'switch',
    name: 'Switch step',
    tag: 'Advanced',
    level: 'Advanced',
    seconds: 45,
    pattern: 'switch',
    why: 'The switch changes your lead hand without a wind-up. Boxers use it to turn a defensive moment into a southpaw angle in one beat.',
    cue: 'Low, quick, both feet — then reset. No jumping.',
    cadence: ['LOAD', 'SWITCH', 'LAND', 'RESET'],
    steps: [
      'Dip slightly and pick up both feet at the same time, staying low.',
      'The rear foot replaces the lead; the lead replaces the rear. Land in a stance.',
      'Keep your guard up and your head off the centre line while you switch.',
      'Reset immediately. A switch that leaves you square is worse than not switching.',
    ],
    cameraLine: 'Both feet move in one beat. Land in stance, never in a line.',
  },
  {
    id: 'angle-out',
    name: 'Angle out after 1–2',
    tag: 'Combination',
    level: 'Intermediate',
    seconds: 90,
    pattern: 'angle-out',
    why: 'Most beginners throw and then stand there. This drill connects the punch to the exit so the combination ends with an angle, not an invitation.',
    cue: 'Throw 1–2, pivot out, reset. Feet before hands on the way out.',
    cadence: ['1–2', 'PIVOT', 'RESET', '1–2', 'PIVOT', 'RESET'],
    steps: [
      'Throw a jab and a cross with a small step-in on the jab.',
      'As the cross lands, pick up the rear heel and pivot out to your lead side.',
      'The lead foot turns with you; the rear foot finishes the angle.',
      'Reset your stance and guard before the next combination.',
    ],
    cameraLine: 'Punch, pivot, reset. The exit is part of the combination.',
  },
];

export function footworkById(id: string | undefined): FootworkDrill {
  return FOOTWORK_DRILLS.find((d) => d.id === id) ?? FOOTWORK_DRILLS[0];
}
