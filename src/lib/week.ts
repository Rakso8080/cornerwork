import type {
  AppState,
  Equipment,
  Level,
  SessionPlan,
  WeekDayPlan,
  WeekDayType,
  WeekGoal,
  WeekPlan,
} from '../types.ts';
import { makeBoxingPlan, makeConditioningByMinutes, makeFootworkPlan, makeRecoveryPlan, makeShadowboxPlan, makeStrengthPlan } from './build.ts';
import { buildStrengthWorkout } from '../data/strength.ts';
import { FOOTWORK_DRILLS, footworkById } from '../data/footwork.ts';
import { clamp, uid } from './format.ts';

export const WEEK_GOALS: WeekGoal[] = ['Boxing technique', 'Fight fitness', 'Strength & power', 'All-round'];

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface WeekPlanInput {
  goal: WeekGoal;
  level: Level;
  minutes: number;
  days: number[];
  equipment: Equipment[];
}

const TEMPLATES: Record<WeekGoal, Exclude<WeekDayType, 'rest'>[]> = {
  'Boxing technique': ['boxing', 'footwork', 'combinations', 'conditioning', 'boxing', 'strength', 'recovery'],
  'Fight fitness': ['conditioning', 'boxing', 'strength', 'footwork', 'conditioning', 'boxing', 'recovery'],
  'Strength & power': ['strength', 'boxing', 'strength', 'conditioning', 'footwork', 'strength', 'recovery'],
  'All-round': ['boxing', 'strength', 'footwork', 'conditioning', 'combinations', 'recovery', 'boxing'],
};

const BOXING_DAYS = [
  { title: 'Technique rounds', detail: 'Jab, cross and the return to guard. Slow enough to be clean.' },
  { title: 'Power rounds', detail: 'Turn the hip into the cross. Keep the chin behind the shoulder.' },
  { title: 'Range & exits', detail: 'Enter, land, leave. Every combination ends with a step or an angle.' },
  { title: 'Speed rounds', detail: 'Short bursts, loose hands, no tension in the shoulders.' },
];

const COMBO_DAYS = [
  { title: 'The one-two-three', detail: 'Jab, cross, lead hook — one rhythm, then reset.' },
  { title: 'Counter combinations', detail: 'Slip, roll or pivot first, then answer with two punches.' },
  { title: 'Body & head', detail: 'Change levels with the knees, not the waist. Come back up behind the guard.' },
];

const CONDITIONING_DAYS = [
  { title: 'Engine rounds', detail: 'Punch-heavy intervals. Stay relaxed when the pace rises.' },
  { title: 'Interval burner', detail: 'Hard work, full recovery. Quality before exhaustion.' },
  { title: 'Conditioning circuit', detail: 'Continuous movement, short rests, clean form.' },
];

export function goalFromProfile(goal: string): WeekGoal {
  const value = goal.toLowerCase();
  if (value.includes('lose') || value.includes('conditioning') || value.includes('fit')) return 'Fight fitness';
  if (value.includes('muscle') || value.includes('strength')) return 'Strength & power';
  if (value.includes('technique') || value.includes('boxing')) return 'Boxing technique';
  return 'All-round';
}

export function defaultTrainingDays(count: number): number[] {
  const patterns: Record<number, number[]> = {
    1: [2],
    2: [1, 4],
    3: [0, 2, 4],
    4: [0, 1, 3, 5],
    5: [0, 1, 2, 4, 6],
    6: [0, 1, 2, 3, 5, 6],
  };
  return patterns[clamp(Math.round(count), 1, 6)] ?? [0, 2, 4];
}

export function todayWeekday(): number {
  return (new Date().getDay() + 6) % 7;
}

export function generateWeekPlan(input: WeekPlanInput): WeekPlan {
  const days = [...new Set(input.days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  const usableDays = days.length ? days : defaultTrainingDays(3);
  const template = TEMPLATES[input.goal];
  const schedule: WeekDayPlan[] = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    type: 'rest',
    title: 'Rest',
    detail: 'Walk, stretch, eat well, sleep. Recovery is where the work sticks.',
    focus: 'Recovery',
    minutes: 0,
  }));

  usableDays.forEach((weekday, index) => {
    let type = template[index % template.length];
    // A two- or three-day week should be training, not a week of recovery.
    if (type === 'recovery' && usableDays.length < 4) type = 'boxing';
    const minutes = type === 'recovery' ? Math.min(20, input.minutes) : input.minutes;
    const boxing = BOXING_DAYS[index % BOXING_DAYS.length];
    const combo = COMBO_DAYS[index % COMBO_DAYS.length];
    const conditioning = CONDITIONING_DAYS[index % CONDITIONING_DAYS.length];
    const footwork = FOOTWORK_DRILLS[index % FOOTWORK_DRILLS.length];

    let title = boxing.title;
    let detail = boxing.detail;
    let focus = 'Technique';
    let drill: string | undefined;
    if (type === 'combinations') {
      title = combo.title;
      detail = combo.detail;
      focus = 'Combinations';
    } else if (type === 'conditioning') {
      title = conditioning.title;
      detail = conditioning.detail;
      focus = 'Conditioning';
    } else if (type === 'strength') {
      title = 'Full-body strength';
      detail = 'Squat, hinge, push, pull, brace. Leave two reps in the tank.';
      focus = 'Strength';
    } else if (type === 'footwork') {
      title = `Footwork · ${footwork.name}`;
      detail = footwork.cue;
      focus = 'Footwork';
      drill = footwork.id;
    } else if (type === 'recovery') {
      title = 'Active recovery';
      detail = 'Easy movement, mobility and breathing. Do not turn it into another workout.';
      focus = 'Recovery';
    } else if (type === 'shadowboxing') {
      title = 'Guided shadowboxing';
      detail = 'Rounds with cues. Rhythm, breathing and clean exits.';
      focus = 'Shadowboxing';
    }

    schedule[weekday] = { weekday, type, title, detail, focus, minutes, drill };
  });

  const total = schedule.reduce((sum, day) => sum + day.minutes, 0);
  return {
    id: uid('week'),
    createdAt: new Date().toISOString(),
    goal: input.goal,
    level: input.level,
    minutes: input.minutes,
    days: usableDays,
    schedule,
    note: `${usableDays.length} training days · about ${total} min · ${input.goal}. Rest days are deliberate, not missed sessions.`,
  };
}

export function buildWeekSession(day: WeekDayPlan, plan: WeekPlan, state: AppState): SessionPlan {
  const level = plan.level;
  const equipment = state.profile.equipment;
  let session: SessionPlan;

  switch (day.type) {
    case 'footwork': {
      const rounds = clamp(Math.round(day.minutes / 3), 2, 14);
      const workSec = clamp(Math.round((day.minutes * 60 - 60) / rounds) - 30, 45, 180);
      session = makeFootworkPlan(footworkById(day.drill), rounds, workSec);
      break;
    }
    case 'conditioning':
      session = makeConditioningByMinutes(day.minutes, level, equipment);
      break;
    case 'strength': {
      const exercises = buildStrengthWorkout(level, equipment, 'Full body', 5);
      session = makeStrengthPlan(exercises, level, day.title);
      break;
    }
    case 'recovery':
      session = makeRecoveryPlan();
      break;
    case 'shadowboxing':
      session = makeShadowboxPlan(day.minutes, level);
      break;
    case 'combinations': {
      const rounds = clamp(Math.round((day.minutes * 60 - 60) / 195), 2, 12);
      session = makeBoxingPlan({
        rounds,
        workSec: 150,
        restSec: 45,
        level,
        type: 'combinations',
        focus: 'Counter',
        title: day.title,
        summary: day.detail,
      });
      break;
    }
    case 'boxing':
    default: {
      const rounds = clamp(Math.round((day.minutes * 60 - 60) / 225), 2, 15);
      session = makeBoxingPlan({
        rounds,
        workSec: 180,
        restSec: 45,
        level,
        focus: 'Power',
        title: day.title,
        summary: day.detail,
      });
      break;
    }
  }

  session.title = day.title;
  session.summary = `${day.minutes} min · ${day.detail}`;
  session.coachNote = `Week plan · ${plan.goal} · ${day.focus}. If you are sore or short on time, take the recovery day instead — do not stack hard days.`;
  return session;
}

export function weekTotals(plan: WeekPlan): { sessions: number; minutes: number; rest: number } {
  return {
    sessions: plan.schedule.filter((d) => d.type !== 'rest').length,
    minutes: plan.schedule.reduce((sum, d) => sum + d.minutes, 0),
    rest: plan.schedule.filter((d) => d.type === 'rest').length,
  };
}
