import type { Level, SessionType } from '../types.ts';

export type ProgramSessionType = SessionType | 'recovery';

export interface ProgramDay {
  title: string;
  type: ProgramSessionType;
  minutes: number;
  detail: string;
}

export interface ProgramWeek {
  focus: string;
  sessions: ProgramDay[];
}

export interface Program {
  id: string;
  name: string;
  tagline: string;
  weeks: number;
  level: Level;
  focus: string[];
  description: string;
  schedule: ProgramWeek[];
  restNote: string;
}

const session = (title: string, type: ProgramSessionType, minutes: number, detail: string): ProgramDay => ({
  title,
  type,
  minutes,
  detail,
});

export const PROGRAMS: Program[] = [
  {
    id: 'beginner-boxing',
    name: 'Beginner Boxing',
    tagline: 'Four weeks from never thrown a punch to a real three-round session.',
    weeks: 4,
    level: 'Beginner',
    focus: ['Technique', 'Fundamentals', 'Conditioning'],
    description:
      'A patient introduction to boxing. You will learn the stance, guard, jab, cross, hook and the first combinations, with enough conditioning to finish a round without gasping. Three sessions a week, never on back-to-back days.',
    schedule: [
      {
        focus: 'Stance, guard, jab',
        sessions: [
          session('Stance & guard', 'boxing', 18, 'Learn the shape you will train from. No power, just positions and balance.'),
          session('The jab', 'boxing', 20, 'The most important punch in boxing. Range, rhythm, return to guard.'),
          session('Footwork basics', 'boxing', 18, 'Step in, step out, never cross your feet.'),
        ],
      },
      {
        focus: 'The one-two',
        sessions: [
          session('Jab–cross', 'boxing', 22, 'Turn the hip into the cross without lifting the rear heel early.'),
          session('Slip & guard', 'boxing', 20, 'Defence first: high guard, small slips, eyes on the target.'),
          session('First conditioning', 'conditioning', 16, 'Short bodyweight intervals to build a base.'),
        ],
      },
      {
        focus: 'Hooks & angles',
        sessions: [
          session('Lead hook', 'boxing', 24, 'Elbow up, pivot the foot, tight arc.'),
          session('Move after you punch', 'boxing', 22, 'Every combination ends with a step or an angle.'),
          session('Strength base', 'strength', 24, 'Squat, push, row, brace. Full-body basics.'),
        ],
      },
      {
        focus: 'Put it together',
        sessions: [
          session('Three-punch combinations', 'boxing', 26, 'Jab–cross–hook and friends, at controlled pace.'),
          session('Six rounds shadowboxing', 'boxing', 24, 'Rounds with cues, working on rhythm and breathing.'),
          session('Final bell test', 'boxing', 30, 'Six three-minute rounds. Same technique at the end as the start.'),
        ],
      },
    ],
    restNote: 'Rest at least one day between sessions. Sore is fine; sharp pain is not.',
  },
  {
    id: 'boxing-conditioning',
    name: 'Boxing Conditioning',
    tagline: 'Build the engine: more rounds, faster recovery, better work capacity.',
    weeks: 4,
    level: 'Intermediate',
    focus: ['Cardio', 'Work capacity', 'Speed'],
    description:
      'Four weeks of intervals, circuits and bag rounds designed to raise your ceiling. Two hard sessions and one easy aerobic session per week, so the hard days stay hard.',
    schedule: [
      {
        focus: 'Aerobic base',
        sessions: [
          session('Easy aerobic', 'conditioning', 20, 'Conversational pace. Build the base before you build the engine.'),
          session('Rope rounds', 'conditioning', 18, 'Jump rope intervals with a 1:1 work-to-rest ratio.'),
          session('Bodyweight circuit', 'conditioning', 20, 'Continuous movement, short rests, clean form.'),
        ],
      },
      {
        focus: 'Intervals',
        sessions: [
          session('Boxing HIIT', 'conditioning', 20, 'Forty seconds on, twenty off, punch-heavy.'),
          session('Roadwork intervals', 'conditioning', 20, 'Short sprints with full recovery.'),
          session('Strength & core', 'strength', 22, 'Keep the strength, keep the posture.'),
        ],
      },
      {
        focus: 'Work capacity',
        sessions: [
          session('Bag rounds', 'conditioning', 24, 'Five rounds with a specific job in each one.'),
          session('Shadowbox conditioning', 'shadowboxing', 24, 'Six rounds at a hard but sustainable pace.'),
          session('Rope & core', 'conditioning', 20, 'Rope intervals plus trunk work.'),
        ],
      },
      {
        focus: 'Peak week',
        sessions: [
          session('Tabata burner', 'conditioning', 16, 'Short, brutal, fully recovered afterwards.'),
          session('Fight camp finisher', 'conditioning', 12, 'Only after an easy aerobic warm-up.'),
          session('Conditioning test', 'boxing', 30, 'Ten rounds, three minutes each, one minute rest. Note how you feel in round ten.'),
        ],
      },
    ],
    restNote: 'Hard days should not be back to back. If your resting heart rate is unusually high, take the easy day.',
  },
  {
    id: 'boxing-skills',
    name: 'Boxing Skills',
    tagline: 'Technique, combinations, defence, footwork and timing.',
    weeks: 4,
    level: 'Intermediate',
    focus: ['Technique', 'Defence', 'Combinations'],
    description:
      'For the boxer who can throw the basics and wants them sharp. Rounds are built around specific combinations, defensive exits and counter timing — no conditioning for its own sake.',
    schedule: [
      {
        focus: 'Mechanics',
        sessions: [
          session('Jab mechanics', 'boxing', 20, 'Snap, return, no wind-up. Every punch starts and ends at the guard.'),
          session('Cross mechanics', 'boxing', 20, 'Hip rotation, rear heel, chin behind the shoulder.'),
          session('Guard & slip', 'boxing', 20, 'Defence as a position, not a reaction.'),
        ],
      },
      {
        focus: 'Combinations',
        sessions: [
          session('The one-two-three', 'combinations', 24, 'Build the three-punch rhythm until it is automatic.'),
          session('Hooks in close', 'boxing', 24, 'Lead and rear hooks without winding up.'),
          session('Defensive exits', 'boxing', 22, 'Every combination ends with a slip, roll, pivot or step.'),
        ],
      },
      {
        focus: 'Defence & counters',
        sessions: [
          session('Slip and counter', 'combinations', 24, 'Slip outside, cross back. Time it off the jab.'),
          session('Roll and uppercut', 'combinations', 24, 'Roll under the hook and come up through the middle.'),
          session('Angles & pivots', 'boxing', 24, 'Change the angle, then punch from the new one.'),
        ],
      },
      {
        focus: 'Timing',
        sessions: [
          session('Tempo rounds', 'shadowboxing', 26, 'Change speed every thirty seconds. Never the same rhythm twice.'),
          session('Counter drills', 'combinations', 26, 'One cue, one counter. No wasted motion.'),
          session('Ten-round test', 'boxing', 30, 'Ten rounds of shadowboxing with a single technical focus each round.'),
        ],
      },
    ],
    restNote: 'Skill work should never leave you wrecked. If you cannot hold technique, stop the round.',
  },
  {
    id: 'strength-boxing',
    name: 'Strength for Boxing',
    tagline: 'Strong, powerful, durable — without getting slow.',
    weeks: 4,
    level: 'Intermediate',
    focus: ['Strength', 'Power', 'Core'],
    description:
      'Two full-body strength sessions and one power session per week. Built around squat, hinge, push, pull and rotation — the qualities that hold your stance and make your punches land.',
    schedule: [
      {
        focus: 'Base',
        sessions: [
          session('Lower body', 'strength', 24, 'Squat pattern, lunge pattern, calves. Controlled tempo.'),
          session('Upper body', 'strength', 24, 'Push, pull, shoulders. Stop two reps short of failure.'),
          session('Core & brace', 'strength', 20, 'Anti-extension, anti-rotation, breathing.'),
        ],
      },
      {
        focus: 'Volume',
        sessions: [
          session('Full body', 'strength', 28, 'One lower, one push, one pull, one core. Three sets each.'),
          session('Posterior chain', 'strength', 26, 'Hinge, bridge, hamstrings. This is where power starts.'),
          session('Rotational core', 'strength', 22, 'Pallof press and twists. Resist, then rotate.'),
        ],
      },
      {
        focus: 'Power',
        sessions: [
          session('Explosive lower', 'strength', 24, 'Jump squats and broad jumps. Low reps, full recovery.'),
          session('Push & pull power', 'strength', 26, 'Fast concentric reps, never to failure.'),
          session('Rotational power', 'strength', 22, 'Medicine ball throws if you have a ball; otherwise fast twists.'),
        ],
      },
      {
        focus: 'Peak',
        sessions: [
          session('Full body strength', 'strength', 28, 'Heavier sets, fewer reps, perfect form.'),
          session('Power complex', 'strength', 24, 'Three explosive exercises, plenty of rest between sets.'),
          session('Strength test', 'strength', 24, 'Repeat week one and compare how it feels.'),
        ],
      },
    ],
    restNote: 'Strength work is only useful if you recover from it. Two hard sessions a week is plenty in camp.',
  },
  {
    id: 'thirty-day',
    name: '30-Day Boxing Challenge',
    tagline: 'One session a day for thirty days. No guesswork.',
    weeks: 5,
    level: 'Beginner',
    focus: ['Consistency', 'Fundamentals', 'Conditioning'],
    description:
      'A progressive daily challenge: technique days, conditioning days, strength days and planned recovery. Sessions are short by design so you can actually do all thirty.',
    schedule: [
      {
        focus: 'Week 1 — The basics',
        sessions: [
          session('Learn the jab', 'boxing', 15, 'Stance, guard, and a jab that comes straight back.'),
          session('Footwork', 'boxing', 18, 'Forward, back, lateral, never crossing your feet.'),
          session('Jab and cross', 'boxing', 20, 'The one-two, at controlled pace.'),
          session('Conditioning', 'conditioning', 15, 'First Bell intervals — finish fresh.'),
          session('Defence: guard & slip', 'boxing', 20, 'High guard, small slips, eyes open.'),
          session('Combination training', 'combinations', 24, 'Three-punch combinations with a defensive exit.'),
          session('Recovery', 'recovery', 15, 'Mobility, easy movement, breathe.'),
        ],
      },
      {
        focus: 'Week 2 — Adding tools',
        sessions: [
          session('Double jab', 'boxing', 20, 'Close the distance without dropping the rear hand.'),
          session('The lead hook', 'boxing', 24, 'Elbow up, pivot, tight arc.'),
          session('Strength base', 'strength', 25, 'Squat, push, row, plank. Three rounds.'),
          session('Speed rounds', 'boxing', 20, 'Thirty-second bursts, full recovery between.'),
          session('Slip and counter', 'combinations', 24, 'Slip outside and answer with the cross.'),
          session('Conditioning intervals', 'conditioning', 20, 'Boxing HIIT, two circuits.'),
          session('Recovery', 'recovery', 15, 'Hips, shoulders, easy walk.'),
        ],
      },
      {
        focus: 'Week 3 — Under pressure',
        sessions: [
          session('Body shots', 'combinations', 24, 'Change levels, hook the body, come back up.'),
          session('Angles & pivots', 'boxing', 24, 'Punch, pivot, punch again.'),
          session('Power combinations', 'combinations', 26, 'Four and five-punch sequences, feet set.'),
          session('Strength: legs', 'strength', 25, 'Lunges, bridges, calves. No grinding.'),
          session('Eight rounds', 'boxing', 24, 'Eight two-minute rounds with cues.'),
          session('Defence under pressure', 'boxing', 26, 'Guard, slip, roll — stay in range.'),
          session('Recovery', 'recovery', 15, 'Gentle mobility and a fatigue check-in.'),
        ],
      },
      {
        focus: 'Week 4 — Sharpening',
        sessions: [
          session('Conditioning circuit', 'conditioning', 22, 'Three rounds, minimal rest.'),
          session('Uppercuts', 'boxing', 24, 'Dip at the knees, drive up, keep the guard.'),
          session('Counter combinations', 'combinations', 28, 'Defence into offence, every time.'),
          session('Strength: full body', 'strength', 28, 'Lower, push, pull, core.'),
          session('Speed & tempo', 'shadowboxing', 24, 'Change rhythm every round.'),
          session('Ten rounds', 'boxing', 30, 'Ten three-minute rounds. Pace yourself.'),
          session('Recovery', 'recovery', 15, 'Light movement, stretch what is tight.'),
        ],
      },
      {
        focus: 'Final days',
        sessions: [
          session('Conditioning test', 'conditioning', 24, 'Repeat First Bell or Boxing HIIT and compare.'),
          session('Technique review', 'boxing', 24, 'Slow rounds. Fix one thing at a time.'),
          session('Final bell: twelve rounds', 'boxing', 36, 'Twelve rounds, one minute rest. You have earned this one.'),
        ],
      },
    ],
    restNote: 'The recovery days are part of the challenge, not a break from it. Skip training if you are ill or injured.',
  },
];

export function programById(id: string): Program | undefined {
  return PROGRAMS.find((p) => p.id === id);
}

export function programDays(program: Program): ProgramDay[] {
  return program.schedule.flatMap((w) => w.sessions);
}
