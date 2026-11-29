import type { Equipment, Level } from '../types';

export type StrengthCategory = 'Upper body' | 'Lower body' | 'Core' | 'Explosive';

export interface Exercise {
  id: string;
  name: string;
  category: StrengthCategory;
  level: Level;
  equipment: Equipment[];
  muscles: string[];
  sets: number;
  reps: string;
  restSec: number;
  workSec: number;
  how: string[];
  safety?: string;
  alt: string;
}

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  none: 'Bodyweight',
  dumbbells: 'Dumbbells',
  barbell: 'Barbell',
  'pullup-bar': 'Pull-up bar',
  'boxing-bag': 'Heavy bag',
  'jump-rope': 'Jump rope',
  kettlebell: 'Kettlebell',
  'medicine-ball': 'Medicine ball',
  bands: 'Resistance bands',
  bench: 'Bench',
  'full-gym': 'Full gym',
};

const FULL_GYM: Equipment[] = [
  'dumbbells',
  'barbell',
  'bench',
  'pullup-bar',
  'kettlebell',
  'medicine-ball',
  'bands',
  'jump-rope',
];

export function available(profileEquipment: Equipment[], exercise: Exercise): boolean {
  const owned = new Set<Equipment>(profileEquipment);
  if (owned.has('full-gym')) {
    return exercise.equipment.every((e) => e === 'none' || FULL_GYM.includes(e));
  }
  return exercise.equipment.every((e) => e === 'none' || owned.has(e));
}

const LEVEL_ORDER: Record<Level, number> = { Beginner: 0, Intermediate: 1, Advanced: 2 };

export const EXERCISES: Exercise[] = [
  // ── Upper body ──────────────────────────────────────────────────────────────
  {
    id: 'push-up',
    name: 'Push-up',
    category: 'Upper body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Chest', 'Triceps', 'Front delts', 'Core'],
    sets: 3,
    reps: '8–15',
    restSec: 60,
    workSec: 40,
    how: [
      'Hands just outside shoulder width, body in one straight line from head to heels.',
      'Lower your chest to a fist\'s height above the floor, elbows at about 45 degrees.',
      'Push the floor away and lock out without letting the hips sag.',
    ],
    safety: 'Drop to an incline or your knees before your form breaks.',
    alt: 'Incline push-up',
  },
  {
    id: 'incline-push-up',
    name: 'Incline push-up',
    category: 'Upper body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Chest', 'Triceps', 'Front delts'],
    sets: 3,
    reps: '10–15',
    restSec: 60,
    workSec: 40,
    how: [
      'Place your hands on a bench, table or wall; the higher the hands, the easier.',
      'Keep a straight line from head to heels and lower under control.',
      'Press away, exhale at the top, keep the ribs down.',
    ],
    alt: 'Push-up',
  },
  {
    id: 'bench-press',
    name: 'Bench press',
    category: 'Upper body',
    level: 'Intermediate',
    equipment: ['barbell', 'bench'],
    muscles: ['Chest', 'Triceps', 'Front delts'],
    sets: 4,
    reps: '5–8',
    restSec: 120,
    workSec: 50,
    how: [
      'Feet planted, shoulder blades pulled back and down, slight arch.',
      'Lower the bar to mid-chest with the elbows under the wrists.',
      'Press back over the shoulders without flaring the elbows out wide.',
    ],
    safety: 'Use safeties or a spotter. Never train to failure alone under a bar.',
    alt: 'Dumbbell floor press',
  },
  {
    id: 'db-floor-press',
    name: 'Dumbbell floor press',
    category: 'Upper body',
    level: 'Beginner',
    equipment: ['dumbbells'],
    muscles: ['Chest', 'Triceps'],
    sets: 3,
    reps: '8–12',
    restSec: 90,
    workSec: 45,
    how: [
      'Lie on the floor with knees bent, one dumbbell in each hand.',
      'Press up to lockout, then lower until the triceps touch the floor.',
      'Pause briefly at the bottom before the next rep.',
    ],
    alt: 'Push-up',
  },
  {
    id: 'shoulder-press',
    name: 'Dumbbell shoulder press',
    category: 'Upper body',
    level: 'Intermediate',
    equipment: ['dumbbells'],
    muscles: ['Shoulders', 'Triceps', 'Upper chest'],
    sets: 3,
    reps: '8–10',
    restSec: 90,
    workSec: 45,
    how: [
      'Sit or stand tall with dumbbells at shoulder height, palms forward.',
      'Press overhead until the arms are straight, ribs staying down.',
      'Lower with control back to shoulder height.',
    ],
    safety: 'Do not lean back to force the press — use lighter weight.',
    alt: 'Pike push-up',
  },
  {
    id: 'pike-pushup',
    name: 'Pike push-up',
    category: 'Upper body',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Shoulders', 'Triceps', 'Upper chest'],
    sets: 3,
    reps: '6–12',
    restSec: 75,
    workSec: 40,
    how: [
      'From a push-up position, walk your feet in and lift the hips high.',
      'Lower the crown of your head towards the floor between your hands.',
      'Press back up, keeping the hips high throughout.',
    ],
    alt: 'Shoulder press',
  },
  {
    id: 'pull-up',
    name: 'Pull-up',
    category: 'Upper body',
    level: 'Advanced',
    equipment: ['pullup-bar'],
    muscles: ['Back', 'Biceps', 'Grip'],
    sets: 4,
    reps: '3–8',
    restSec: 120,
    workSec: 45,
    how: [
      'Hang with an active grip, shoulders slightly engaged.',
      'Pull your chest towards the bar, elbows driving down.',
      'Lower all the way to a straight arm without swinging.',
    ],
    safety: 'Skip if you have shoulder pain. Use a band or jump into an eccentric if needed.',
    alt: 'Inverted row',
  },
  {
    id: 'inverted-row',
    name: 'Inverted row',
    category: 'Upper body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Back', 'Biceps', 'Rear delts'],
    sets: 3,
    reps: '8–12',
    restSec: 75,
    workSec: 45,
    how: [
      'Lie under a sturdy bar or table edge and grip it with straight arms.',
      'Pull your chest up to the bar, squeezing the shoulder blades.',
      'Lower under control, keeping the hips in line.',
    ],
    safety: 'Check the bar is stable before you load it.',
    alt: 'Dumbbell row',
  },
  {
    id: 'db-row',
    name: 'One-arm dumbbell row',
    category: 'Upper body',
    level: 'Beginner',
    equipment: ['dumbbells'],
    muscles: ['Back', 'Biceps', 'Rear delts'],
    sets: 3,
    reps: '10–12 each side',
    restSec: 75,
    workSec: 50,
    how: [
      'Support one hand on a bench, back flat and hips square.',
      'Row the dumbbell to your hip, elbow close to the body.',
      'Lower slowly until the arm is straight, then switch sides.',
    ],
    alt: 'Inverted row',
  },
  {
    id: 'barbell-row',
    name: 'Barbell row',
    category: 'Upper body',
    level: 'Intermediate',
    equipment: ['barbell'],
    muscles: ['Back', 'Biceps', 'Posterior delts'],
    sets: 4,
    reps: '6–10',
    restSec: 120,
    workSec: 50,
    how: [
      'Hinge forward to about 45 degrees with a flat back.',
      'Pull the bar to your lower ribs, elbows travelling back.',
      'Lower under control without straightening the torso.',
    ],
    safety: 'Keep the spine neutral. If your lower back rounds, reduce the load.',
    alt: 'One-arm dumbbell row',
  },

  // ── Lower body ──────────────────────────────────────────────────────────────
  {
    id: 'bodyweight-squat',
    name: 'Bodyweight squat',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Core'],
    sets: 3,
    reps: '15–20',
    restSec: 60,
    workSec: 45,
    how: [
      'Feet shoulder-width apart, toes slightly out.',
      'Sit down and back, knees tracking over the toes.',
      'Drive through the whole foot to stand tall.',
    ],
    safety: 'Only go as deep as you can keep your heels down and back neutral.',
    alt: 'Goblet squat',
  },
  {
    id: 'goblet-squat',
    name: 'Goblet squat',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['dumbbells'],
    muscles: ['Quads', 'Glutes', 'Core'],
    sets: 4,
    reps: '8–12',
    restSec: 90,
    workSec: 50,
    how: [
      'Hold one dumbbell or kettlebell at the chest, elbows tucked in.',
      'Squat down between your knees, chest tall.',
      'Stand up hard, squeezing the glutes at the top.',
    ],
    alt: 'Bodyweight squat',
  },
  {
    id: 'back-squat',
    name: 'Back squat',
    category: 'Lower body',
    level: 'Advanced',
    equipment: ['barbell'],
    muscles: ['Quads', 'Glutes', 'Adductors', 'Core'],
    sets: 4,
    reps: '5–6',
    restSec: 150,
    workSec: 60,
    how: [
      'Bar on the upper back, feet shoulder-width, brace the core.',
      'Descend with control until the hips are below the knees if mobility allows.',
      'Drive up through the floor and finish tall without leaning forward.',
    ],
    safety: 'Use a rack and safeties. Learn the movement with a coach or light load first.',
    alt: 'Goblet squat',
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Hamstrings'],
    sets: 3,
    reps: '8–10 each leg',
    restSec: 75,
    workSec: 50,
    how: [
      'Stand tall, step one foot back and lower the rear knee towards the floor.',
      'Keep the front shin near vertical and the torso upright.',
      'Push through the front foot to return to standing.',
    ],
    alt: 'Split squat',
  },
  {
    id: 'walking-lunge',
    name: 'Walking lunge',
    category: 'Lower body',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Balance'],
    sets: 3,
    reps: '10–12 each leg',
    restSec: 90,
    workSec: 55,
    how: [
      'Step forward into a lunge, both knees at roughly 90 degrees.',
      'Drive up and bring the rear leg through into the next step.',
      'Stay tall and keep the front knee tracking over the toes.',
    ],
    alt: 'Reverse lunge',
  },
  {
    id: 'split-squat',
    name: 'Split squat',
    category: 'Lower body',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Hip stability'],
    sets: 3,
    reps: '8–12 each leg',
    restSec: 75,
    workSec: 50,
    how: [
      'Set the feet in a long stance and lower the rear knee towards the floor.',
      'Keep the weight through the front foot and the torso upright.',
      'Press up without letting the front knee cave in.',
    ],
    alt: 'Reverse lunge',
  },
  {
    id: 'db-rdl',
    name: 'Dumbbell Romanian deadlift',
    category: 'Lower body',
    level: 'Intermediate',
    equipment: ['dumbbells'],
    muscles: ['Hamstrings', 'Glutes', 'Lower back'],
    sets: 3,
    reps: '8–12',
    restSec: 90,
    workSec: 50,
    how: [
      'Hold the dumbbells at the thighs, knees softly bent.',
      'Push the hips back and lower the weights along the legs, back flat.',
      'Stop when you feel a strong hamstring stretch, then drive the hips forward.',
    ],
    safety: 'Range over load. Stop if you feel it in your lower back rather than your hamstrings.',
    alt: 'Glute bridge',
  },
  {
    id: 'barbell-rdl',
    name: 'Barbell Romanian deadlift',
    category: 'Lower body',
    level: 'Advanced',
    equipment: ['barbell'],
    muscles: ['Hamstrings', 'Glutes', 'Erectors'],
    sets: 4,
    reps: '5–8',
    restSec: 150,
    workSec: 55,
    how: [
      'Stand tall with the bar at the hips and a flat back.',
      'Hinge at the hips, dragging the bar along the legs.',
      'Drive the hips through to lock out, glutes tight.',
    ],
    safety: 'Keep the bar close and the spine neutral. This is not a range-of-motion contest.',
    alt: 'Dumbbell Romanian deadlift',
  },
  {
    id: 'glute-bridge',
    name: 'Glute bridge',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Glutes', 'Hamstrings', 'Core'],
    sets: 3,
    reps: '12–15',
    restSec: 60,
    workSec: 40,
    how: [
      'Lie on your back, knees bent, feet flat and close to the hips.',
      'Drive through the heels and lift the hips until the body is straight.',
      'Squeeze the glutes at the top for a second, then lower.',
    ],
    alt: 'Hip thrust (loaded)',
  },
  {
    id: 'step-up',
    name: 'Step-up',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Balance'],
    sets: 3,
    reps: '8–10 each leg',
    restSec: 60,
    workSec: 45,
    how: [
      'Use a bench or sturdy step at knee height.',
      'Drive through the top foot to stand tall on the step.',
      'Lower slowly with control — do not drop off.',
    ],
    safety: 'Use something stable that will not slide or tip.',
    alt: 'Split squat',
  },
  {
    id: 'calf-raise',
    name: 'Calf raise',
    category: 'Lower body',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Calves', 'Ankles'],
    sets: 3,
    reps: '15–20',
    restSec: 45,
    workSec: 35,
    how: [
      'Stand tall, optionally with the balls of your feet on a step.',
      'Rise onto the toes as high as you can and pause.',
      'Lower slowly until you feel a stretch in the calves.',
    ],
    alt: 'Single-leg calf raise',
  },

  // ── Core ────────────────────────────────────────────────────────────────────
  {
    id: 'plank',
    name: 'Plank',
    category: 'Core',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Abs', 'Obliques', 'Shoulders'],
    sets: 3,
    reps: '30–45 sec',
    restSec: 45,
    workSec: 35,
    how: [
      'Forearms under the shoulders, body in one straight line.',
      'Brace as if bracing for a punch — ribs down, glutes tight.',
      'Breathe steadily; do not hold your breath.',
    ],
    safety: 'Stop the set when the hips sag rather than pushing through poor position.',
    alt: 'Dead bug',
  },
  {
    id: 'side-plank',
    name: 'Side plank',
    category: 'Core',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Obliques', 'Hips', 'Shoulders'],
    sets: 2,
    reps: '20–30 sec each side',
    restSec: 45,
    workSec: 35,
    how: [
      'Lie on one side, elbow under the shoulder, feet stacked.',
      'Lift the hips until the body is a straight line.',
      'Hold, then switch sides after the set.',
    ],
    alt: 'Plank',
  },
  {
    id: 'dead-bug',
    name: 'Dead bug',
    category: 'Core',
    level: 'Beginner',
    equipment: ['none'],
    muscles: ['Deep core', 'Hip flexors'],
    sets: 3,
    reps: '8–10 each side',
    restSec: 45,
    workSec: 40,
    how: [
      'Lie on your back with arms up and knees at 90 degrees.',
      'Press the lower back gently into the floor.',
      'Extend the opposite arm and leg slowly, then return and switch.',
    ],
    alt: 'Hollow hold',
  },
  {
    id: 'hollow-hold',
    name: 'Hollow hold',
    category: 'Core',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Abs', 'Hip flexors'],
    sets: 3,
    reps: '20–30 sec',
    restSec: 45,
    workSec: 30,
    how: [
      'Lie on your back, lower back pressed to the floor.',
      'Lift the shoulders and legs a few inches off the floor.',
      'Hold the shape while breathing, arms by the ears or across the chest.',
    ],
    safety: 'If your lower back lifts off the floor, raise the legs higher.',
    alt: 'Dead bug',
  },
  {
    id: 'leg-raise',
    name: 'Leg raise',
    category: 'Core',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Lower abs', 'Hip flexors'],
    sets: 3,
    reps: '10–15',
    restSec: 60,
    workSec: 40,
    how: [
      'Lie flat, hands by the hips or under the glutes.',
      'Lift the legs to 90 degrees with the lower back down.',
      'Lower slowly and stop before the back arches.',
    ],
    alt: 'Dead bug',
  },
  {
    id: 'russian-twist',
    name: 'Russian twist',
    category: 'Core',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Obliques', 'Abs'],
    sets: 3,
    reps: '12–16 each side',
    restSec: 45,
    workSec: 40,
    how: [
      'Sit with knees bent, torso leaned back slightly and chest tall.',
      'Rotate the ribcage side to side, hands together or holding a weight.',
      'Keep the movement from the torso, not the arms.',
    ],
    safety: 'Skip if you have lower back pain; use slow, controlled range.',
    alt: 'Pallof press',
  },
  {
    id: 'pallof-press',
    name: 'Pallof press',
    category: 'Core',
    level: 'Intermediate',
    equipment: ['bands'],
    muscles: ['Obliques', 'Deep core'],
    sets: 3,
    reps: '10 each side',
    restSec: 60,
    workSec: 45,
    how: [
      'Anchor a band at chest height and stand side-on.',
      'Hold the band at your chest and press it straight out.',
      'Resist the rotation, hold for a beat, and return.',
    ],
    alt: 'Russian twist',
  },

  // ── Explosive ───────────────────────────────────────────────────────────────
  {
    id: 'jump-squat',
    name: 'Jump squat',
    category: 'Explosive',
    level: 'Intermediate',
    equipment: ['none'],
    muscles: ['Quads', 'Glutes', 'Calves'],
    sets: 4,
    reps: '5–8',
    restSec: 90,
    workSec: 30,
    how: [
      'Start in a quarter squat with the chest tall.',
      'Explode up, extending the hips and ankles fully.',
      'Land softly on the mid-foot and absorb into the next rep.',
    ],
    safety: 'Quality over quantity. Stop when jump height drops.',
    alt: 'Bodyweight squat (fast tempo)',
  },
  {
    id: 'plyo-pushup',
    name: 'Plyometric push-up',
    category: 'Explosive',
    level: 'Advanced',
    equipment: ['none'],
    muscles: ['Chest', 'Triceps', 'Shoulders'],
    sets: 3,
    reps: '4–6',
    restSec: 120,
    workSec: 30,
    how: [
      'Set up in a strong push-up position.',
      'Lower and press explosively so the hands leave the floor.',
      'Land with soft elbows and reset before the next rep.',
    ],
    safety: 'Only if you can do 15 strict push-ups. Use a mat, not a hard floor.',
    alt: 'Push-up (fast tempo)',
  },
  {
    id: 'med-ball-slam',
    name: 'Medicine ball slam',
    category: 'Explosive',
    level: 'Intermediate',
    equipment: ['medicine-ball'],
    muscles: ['Core', 'Lats', 'Shoulders'],
    sets: 3,
    reps: '8–10',
    restSec: 90,
    workSec: 30,
    how: [
      'Hold the ball overhead with the ribs down.',
      'Slam it into the floor as hard as you can, hinging at the hips.',
      'Pick it up safely and reset before the next rep.',
    ],
    safety: 'Use a non-bouncing slam ball. Keep the back flat as you pick it up.',
    alt: 'Russian twist',
  },
  {
    id: 'rotational-throw',
    name: 'Rotational medicine ball throw',
    category: 'Explosive',
    level: 'Advanced',
    equipment: ['medicine-ball'],
    muscles: ['Obliques', 'Hips', 'Shoulders'],
    sets: 3,
    reps: '5 each side',
    restSec: 90,
    workSec: 35,
    how: [
      'Stand side-on to a wall with the ball at the hip.',
      'Rotate through the hips and throw the ball into the wall.',
      'Catch or collect it and reset, then repeat on the other side.',
    ],
    safety: 'Use a soft ball and a clear wall. Do not twist through a stationary hip.',
    alt: 'Pallof press',
  },
  {
    id: 'kb-swing',
    name: 'Kettlebell swing',
    category: 'Explosive',
    level: 'Intermediate',
    equipment: ['kettlebell'],
    muscles: ['Glutes', 'Hamstrings', 'Core'],
    sets: 4,
    reps: '10–15',
    restSec: 90,
    workSec: 40,
    how: [
      'Hinge and hike the bell back between your legs.',
      'Snap the hips forward so the bell floats to chest height.',
      'Let it swing back as you hinge, keeping the arms relaxed.',
    ],
    safety: 'It is a hip hinge, not a squat. Keep the back flat and stop if your form fades.',
    alt: 'Glute bridge',
  },
  {
    id: 'broad-jump',
    name: 'Broad jump',
    category: 'Explosive',
    level: 'Advanced',
    equipment: ['none'],
    muscles: ['Glutes', 'Quads', 'Calves'],
    sets: 4,
    reps: '3–5',
    restSec: 120,
    workSec: 30,
    how: [
      'Stand with feet hip-width, arms back.',
      'Jump forward as far as you can, landing softly on both feet.',
      'Walk back and reset fully before the next jump.',
    ],
    safety: 'Land with bent knees. Skip on hard surfaces or if your knees are sore.',
    alt: 'Jump squat',
  },
];

export const STRENGTH_CATEGORIES: StrengthCategory[] = ['Upper body', 'Lower body', 'Core', 'Explosive'];

export function exerciseById(id: string): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id);
}

export function strengthPool(level: Level, equipment: Equipment[], category?: StrengthCategory): Exercise[] {
  return EXERCISES.filter(
    (e) =>
      LEVEL_ORDER[e.level] <= LEVEL_ORDER[level] &&
      available(equipment, e) &&
      (!category || e.category === category),
  );
}

/** Balanced full-body pick: lower, upper push, upper pull, core, plus power for experienced lifters. */
export function buildStrengthWorkout(
  level: Level,
  equipment: Equipment[],
  category: StrengthCategory | 'Full body',
  count = 5,
): Exercise[] {
  const pick = (c: StrengthCategory) => {
    const pool = strengthPool(level, equipment, c);
    if (!pool.length) return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
  };
  if (category !== 'Full body') {
    const pool = strengthPool(level, equipment, category);
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, Math.min(count, shuffled.length));
  }
  const plan: StrengthCategory[] = ['Lower body', 'Upper body', 'Upper body', 'Core'];
  if (level !== 'Beginner') plan.push('Explosive');
  const chosen: Exercise[] = [];
  const used = new Set<string>();
  for (const cat of plan) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const e = pick(cat);
      if (e && !used.has(e.id)) {
        chosen.push(e);
        used.add(e.id);
        break;
      }
    }
    if (chosen.length >= count) break;
  }
  return chosen;
}
