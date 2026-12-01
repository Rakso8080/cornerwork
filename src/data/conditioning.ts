import type { Equipment, Level } from '../types.ts';

export interface ConditioningExercise {
  name: string;
  detail: string;
}

export interface ConditioningWorkout {
  id: string;
  name: string;
  tagline: string;
  type: string;
  level: Level;
  intensity: 'Moderate' | 'Hard' | 'Very hard';
  equipment: Equipment[];
  workSec: number;
  restSec: number;
  circuits: number;
  exercises: ConditioningExercise[];
  note: string;
  scaling: { easier: string; harder: string };
}

export const CONDITIONING: ConditioningWorkout[] = [
  {
    id: 'first-bell',
    name: 'First Bell',
    tagline: 'Get moving without getting buried.',
    type: 'Bodyweight intervals',
    level: 'Beginner',
    intensity: 'Moderate',
    equipment: ['none'],
    workSec: 30,
    restSec: 30,
    circuits: 2,
    exercises: [
      { name: 'March in place', detail: 'Loose arms, breathe through the nose' },
      { name: 'Bodyweight squat', detail: 'Slow and controlled, full range' },
      { name: 'Incline push-up', detail: 'Hands on a chair or bench' },
      { name: 'Step back', detail: 'Boxing stance, rear foot first, keep guard up' },
      { name: 'High knees', detail: 'Light, quick feet' },
      { name: 'Shadowbox jab', detail: 'Snap it out, return to guard' },
    ],
    note: 'Start easy. The goal is to finish every interval with the same technique you started with.',
    scaling: { easier: 'Take the full 30 seconds of rest and halve the work.', harder: 'Add a third circuit.' },
  },
  {
    id: 'boxing-hiit',
    name: 'Boxing HIIT',
    tagline: 'Punch-heavy intervals built for a real round.',
    type: 'HIIT',
    level: 'Intermediate',
    intensity: 'Hard',
    equipment: ['none'],
    workSec: 40,
    restSec: 20,
    circuits: 2,
    exercises: [
      { name: 'Fast jab–cross', detail: 'Non-stop, light hands, chin down' },
      { name: 'Squat jumps', detail: 'Land soft, reset each rep' },
      { name: 'Shadowbox hooks', detail: 'Rotate the hips, keep the guard' },
      { name: 'Mountain climbers', detail: 'Hips low, quick knees' },
      { name: 'Slip & counter', detail: 'Slip, slip, cross — stay in stance' },
      { name: 'High knees', detail: 'Drive the arms' },
      { name: 'Push-ups', detail: 'Stop 2 reps before failure' },
      { name: 'Freestyle shadowbox', detail: 'Everything you have, clean technique' },
    ],
    note: 'Work hard but stay technical. If your hands drop, slow down before you stop.',
    scaling: { easier: '30 seconds work, 30 rest.', harder: '45 work / 15 rest, add a third circuit.' },
  },
  {
    id: 'tabata',
    name: 'Tabata Burner',
    tagline: 'Four minutes, no hiding.',
    type: 'Tabata',
    level: 'Advanced',
    intensity: 'Very hard',
    equipment: ['none'],
    workSec: 20,
    restSec: 10,
    circuits: 2,
    exercises: [
      { name: 'Squat jumps', detail: 'Max effort, soft landings' },
      { name: 'Push-ups', detail: 'Full range, no sagging hips' },
      { name: 'High knees', detail: 'Sprint on the spot' },
      { name: 'Shadowbox flurry', detail: 'Six-punch bursts, reset the guard' },
    ],
    note: 'Tabata is meant to be brutal. Two circuits is plenty — do not stack four.',
    scaling: { easier: 'Two rounds per exercise instead of eight.', harder: 'Add a third circuit only if you are conditioned.' },
  },
  {
    id: 'rope',
    name: 'Rope Rounds',
    tagline: 'The cheapest conditioning tool in boxing.',
    type: 'Jump rope',
    level: 'Intermediate',
    intensity: 'Hard',
    equipment: ['jump-rope'],
    workSec: 60,
    restSec: 30,
    circuits: 2,
    exercises: [
      { name: 'Basic bounce', detail: 'Wrists, not arms. Stay on the balls of your feet' },
      { name: 'Alternate steps', detail: 'Light and rhythmic' },
      { name: 'High knees', detail: 'Knees to hip height' },
      { name: 'Boxer skip', detail: 'Shift weight side to side' },
      { name: 'Double-unders', detail: 'Or fast singles if doubles are not there yet' },
    ],
    note: 'If you trip, get straight back in — the clock does not stop for anyone.',
    scaling: { easier: '45 seconds work, 45 rest, no rope (march).', harder: '90 seconds work, 30 rest.' },
  },
  {
    id: 'sprints',
    name: 'Roadwork Intervals',
    tagline: 'Classic fighter roadwork, scaled to your level.',
    type: 'Sprint intervals',
    level: 'Advanced',
    intensity: 'Very hard',
    equipment: ['none'],
    workSec: 30,
    restSec: 90,
    circuits: 6,
    exercises: [
      { name: 'Sprint', detail: '80–90% effort, not a full-out race' },
      { name: 'Walk back', detail: 'Full recovery before the next rep' },
    ],
    note: 'Warm up for at least five minutes first. Stop the session if your hamstrings or calves tighten.',
    scaling: { easier: '15 seconds hard, 90 seconds walk, 6 reps.', harder: 'Keep 6 reps but extend to 45 seconds hard.' },
  },
  {
    id: 'bodyweight-circuit',
    name: 'No-Equipment Circuit',
    tagline: 'Strength endurance for the late rounds.',
    type: 'Circuit',
    level: 'Beginner',
    intensity: 'Moderate',
    equipment: ['none'],
    workSec: 45,
    restSec: 15,
    circuits: 3,
    exercises: [
      { name: 'Bodyweight squat', detail: 'Steady tempo' },
      { name: 'Push-up', detail: 'Incline if needed' },
      { name: 'Reverse lunge', detail: 'Alternate legs' },
      { name: 'Plank shoulder taps', detail: 'Hips still' },
      { name: 'Glute bridge', detail: 'Squeeze at the top' },
      { name: 'Shadowbox freestyle', detail: 'Light, fast, technical' },
    ],
    note: 'Move continuously but keep your form. Rest is short on purpose.',
    scaling: { easier: '30 work / 30 rest, two circuits.', harder: '60 work / 15 rest, three circuits.' },
  },
  {
    id: 'aerobic',
    name: 'Aerobic Base',
    tagline: 'The engine work that makes hard rounds feel easier.',
    type: 'Aerobic endurance',
    level: 'Beginner',
    intensity: 'Moderate',
    equipment: ['none'],
    workSec: 300,
    restSec: 60,
    circuits: 4,
    exercises: [
      { name: 'Brisk walk or easy jog', detail: 'Nose breathing, conversational pace' },
      { name: 'Easy shadowbox', detail: 'Continuous, light, relaxed shoulders' },
      { name: 'Brisk walk or easy jog', detail: 'Keep the same pace' },
      { name: 'Easy footwork', detail: 'Move in stance, stay loose' },
    ],
    note: 'This should feel almost too easy. That is the point — it builds the base everything else sits on.',
    scaling: { easier: 'Three 4-minute blocks.', harder: 'Six 5-minute blocks.' },
  },
  {
    id: 'finisher',
    name: 'Fight Camp Finisher',
    tagline: 'Six minutes to empty the tank.',
    type: 'Finisher',
    level: 'Intermediate',
    intensity: 'Very hard',
    equipment: ['none'],
    workSec: 30,
    restSec: 15,
    circuits: 3,
    exercises: [
      { name: 'Burpee', detail: 'Step back if you need to' },
      { name: 'Shadowbox flurry', detail: 'Six punches, move' },
      { name: 'Jump squat', detail: 'Soft landings' },
      { name: 'Plank', detail: 'Brace hard' },
    ],
    note: 'Use this at the end of a session, not instead of one. Two circuits is enough on tired legs.',
    scaling: { easier: '20 work / 20 rest, two circuits.', harder: '45 work / 15 rest, three circuits.' },
  },
  {
    id: 'bag-rounds',
    name: 'Bag Rounds',
    tagline: 'Five rounds on the heavy bag with structured work.',
    type: 'Boxing circuit',
    level: 'Intermediate',
    intensity: 'Hard',
    equipment: ['boxing-bag'],
    workSec: 180,
    restSec: 60,
    circuits: 5,
    exercises: [
      { name: 'Round 1 — Jab only', detail: 'Range, rhythm, snap it back' },
      { name: 'Round 2 — One-two', detail: 'Turn the hip, move after every combination' },
      { name: 'Round 3 — Hooks', detail: 'Lead and rear, short arcs, pivot out' },
      { name: 'Round 4 — Body & head', detail: 'Change levels, keep your hands up' },
      { name: 'Round 5 — Freestyle', detail: 'Everything, 20-second bursts, 10 seconds movement' },
    ],
    note: 'Wrap your hands. Never punch a bag with bare, unwrapped hands.',
    scaling: { easier: 'Three rounds of two minutes.', harder: 'Six rounds of three minutes.' },
  },
];

export function conditioningById(id: string): ConditioningWorkout | undefined {
  return CONDITIONING.find((c) => c.id === id);
}
