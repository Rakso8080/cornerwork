import type { Level } from '../types.ts';

export type Demo =
  | 'jab'
  | 'cross'
  | 'hook'
  | 'uppercut'
  | 'slip'
  | 'roll'
  | 'guard'
  | 'footwork'
  | 'pivot';

export type TechniqueCategory = 'Punches' | 'Defense' | 'Footwork';

export interface Technique {
  id: string;
  name: string;
  category: TechniqueCategory;
  number?: number;
  level: Level;
  summary: string;
  steps: string[];
  mistakes: string[];
  tips: string[];
  cue: string;
  demo: Demo;
}

export const TECHNIQUES: Technique[] = [
  {
    id: 'jab',
    name: 'Jab',
    category: 'Punches',
    number: 1,
    level: 'Beginner',
    summary:
      'The lead-hand straight punch. Your rangefinder, your rhythm breaker, and the punch everything else is built on.',
    steps: [
      'Start in stance, gloves at cheekbone height, rear hand glued to your jaw.',
      'Push off the ball of the lead foot and extend the lead arm straight at the target.',
      'Keep the elbow soft at full extension and the fist turning over at the last moment.',
      'Snap the hand straight back to guard — the return is part of the punch.',
    ],
    mistakes: [
      'Dropping the rear hand to generate power.',
      'Winding up or pulling the shoulder back before throwing.',
      'Leaning the head forward past the lead knee.',
    ],
    tips: [
      'Think "reach, don\'t lunge" — the jab is a touch, not a shove.',
      'Breathe out sharply on every jab. Tension kills speed.',
      'A jab that returns faster than it left is a jab that keeps you safe.',
    ],
    cue: 'Jab. Snap it out, snap it back.',
    demo: 'jab',
  },
  {
    id: 'cross',
    name: 'Cross',
    category: 'Punches',
    number: 2,
    level: 'Beginner',
    summary:
      'The rear-hand straight. Your main power punch — the force comes from the floor, hips and rotation, never from the arm.',
    steps: [
      'From guard, pivot the rear heel outward as if squashing a bug.',
      'Drive the rear hip forward and let the shoulder follow.',
      'Extend the rear arm straight, fist turning over, chin tucked behind the lead shoulder.',
      'Recover to guard along the same line — do not drop the hand on the way back.',
    ],
    mistakes: [
      'Arm-punching without turning the hip and rear foot.',
      'Lifting the rear heel too early and losing balance.',
      'Leaving the chin up in the air at full extension.',
    ],
    tips: [
      'Imagine punching through the target, not at it.',
      'The rear foot and rear fist should finish at the same time.',
      'If your shoulders stay square, you are throwing an arm punch.',
    ],
    cue: 'Cross. Turn the hip, sit down on it.',
    demo: 'cross',
  },
  {
    id: 'lead-hook',
    name: 'Lead hook',
    category: 'Punches',
    number: 3,
    level: 'Intermediate',
    summary:
      'A short, circular power punch with the lead hand. Devastating at close range and the natural partner to the cross.',
    steps: [
      'Keep the lead elbow at roughly shoulder height, forearm parallel to the floor.',
      'Pivot the lead foot and hip into the punch — the arm does not swing.',
      'Turn the fist over so the knuckles face the target at impact.',
      'Return the hand to the same guard position without dropping the elbow.',
    ],
    mistakes: [
      'Winding the arm back like a baseball swing.',
      'Dropping the elbow below the target and slapping with the glove.',
      'Letting the rear hand drift away from the chin.',
    ],
    tips: [
      'Think of a door swinging on a hinge — the shoulder is the hinge.',
      'Keep the punch tight: the shorter the arc, the harder it lands.',
      'Hook the body and head on the same line so the target cannot read it.',
    ],
    cue: 'Lead hook. Elbow up, turn the hip.',
    demo: 'hook',
  },
  {
    id: 'rear-hook',
    name: 'Rear hook',
    category: 'Punches',
    number: 4,
    level: 'Intermediate',
    summary:
      'The rear-hand hook. Rarely the first punch, always a fight-ender when it lands behind a set-up.',
    steps: [
      'Shift weight onto the rear leg and pivot the rear foot inward.',
      'Keep the rear elbow high with the forearm level.',
      'Rotate the torso through the target, keeping the lead hand tight to the head.',
      'Recover immediately to guard and reset your feet.',
    ],
    mistakes: [
      'Loading it from too far out, where it becomes a wild swing.',
      'Spinning past the target with no base.',
      'Dropping the lead hand while the rear hand travels.',
    ],
    tips: [
      'Set it up with the jab or a feint — the rear hook is a short-range surprise.',
      'Your chest should finish facing the target, not the wall.',
      'If your feet are not set, throw the cross instead.',
    ],
    cue: 'Rear hook. Turn through it.',
    demo: 'hook',
  },
  {
    id: 'lead-uppercut',
    name: 'Lead uppercut',
    category: 'Punches',
    number: 5,
    level: 'Intermediate',
    summary:
      'A close-range punch that travels up the middle. Perfect when your opponent covers the head and leaves the body open.',
    steps: [
      'Dip slightly at the knees — not at the waist — and turn the lead shoulder down.',
      'Drive up through the legs and hip, keeping the elbow bent around 90 degrees.',
      'Land with the knuckles facing up, aiming through the chin or solar plexus.',
      'Return to guard without straightening the arm fully.',
    ],
    mistakes: [
      'Bending at the waist and losing posture.',
      'Swinging the arm wide instead of driving with the legs.',
      'Standing straight up and losing balance at the finish.',
    ],
    tips: [
      'Short punch, long drive: power comes from the floor.',
      'Keep the elbow in front of your ribs on the way up.',
      'Uppercuts start at the body, finish at the chin.',
    ],
    cue: 'Lead uppercut. Dip, drive up.',
    demo: 'uppercut',
  },
  {
    id: 'rear-uppercut',
    name: 'Rear uppercut',
    category: 'Punches',
    number: 6,
    level: 'Advanced',
    summary:
      'The rear-hand uppercut. A short, explosive punch from the back side, best used in combination at close range.',
    steps: [
      'Drop the rear shoulder a little and bend the rear knee.',
      'Explode upward through the rear leg and hip, keeping the elbow tight.',
      'Aim up through the target with the knuckles turned up.',
      'Reset the feet and guard before throwing anything else.',
    ],
    mistakes: [
      'Telegraphing by dropping the hand to the hip.',
      'Leaning forward, which smothers the punch.',
      'Throwing it from long range where it has no leverage.',
    ],
    tips: [
      'Only throw it when the lead hand has already occupied your opponent.',
      'Keep the lead hand high — you are unprotected while you drive up.',
      'Two uppercuts in a row are almost always a mistake.',
    ],
    cue: 'Rear uppercut. Stay tight.',
    demo: 'uppercut',
  },
  {
    id: 'feint',
    name: 'Feint',
    category: 'Punches',
    level: 'Beginner',
    summary:
      'A partial punch thrown to draw a reaction. You are not trying to land it — you are trying to make them move first.',
    steps: [
      'Start any punch: small shoulder turn, small step, small hand movement.',
      'Stop before committing your weight — no more than a third of the punch.',
      'Read the reaction: hands up, head off-line, counter coming.',
      'Answer the reaction with the punch that reaction opens.',
    ],
    mistakes: [
      'Feinting with a huge wind-up and losing your base.',
      'Feinting without a plan for the response.',
      'Doing it at the same rhythm every time.',
    ],
    tips: [
      'The jab is the best feint in boxing.',
      'Feint low, punch high. Feint high, punch low.',
      'A good feint costs almost no energy — keep it small.',
    ],
    cue: 'Feint. Make them move.',
    demo: 'jab',
  },
  {
    id: 'high-guard',
    name: 'High guard',
    category: 'Defense',
    level: 'Beginner',
    summary:
      'Your default defensive shape: gloves at the cheekbones, elbows tight, chin down, eyes on the target.',
    steps: [
      'Place the gloves against the cheekbones, thumbs pointing in.',
      'Tuck the elbows into the ribs to cover the body.',
      'Drop the chin slightly and look out over the top of the gloves.',
      'Keep breathing and keep the hands moving slightly — a still guard is a target.',
    ],
    mistakes: [
      'Holding the gloves too low or too far from the face.',
      'Flaring the elbows and opening the body.',
      'Tensing up so the shoulders burn out in a round.',
    ],
    tips: [
      'Your guard should be a position you can hold for three minutes.',
      'Between punches, hands come back to the cheekbones — not the chest.',
      'Watch through the gap, not over the top of your gloves.',
    ],
    cue: 'Hands up. Chin down.',
    demo: 'guard',
  },
  {
    id: 'slip',
    name: 'Slip',
    category: 'Defense',
    level: 'Beginner',
    summary:
      'Move your head just off the centre line so a straight punch misses, while staying in range to answer.',
    steps: [
      'Bend the knees slightly and rotate the torso — do not just lean the neck.',
      'Slip outside the opponent\'s lead hand: move the head a glove-width, no more.',
      'Keep your eyes on the target and your hands up throughout.',
      'Return to the centre balanced, ready to punch on the way back.',
    ],
    mistakes: [
      'Leaning from the waist and losing balance.',
      'Slip too far and take yourself out of range.',
      'Dropping the hands while the head moves.',
    ],
    tips: [
      'Small slip, big punch — the slip should set up your counter.',
      'Slip outside the jab, not into the cross.',
      'Your knees do the work; your neck stays relaxed.',
    ],
    cue: 'Slip. Small movement, eyes on target.',
    demo: 'slip',
  },
  {
    id: 'roll',
    name: 'Roll',
    category: 'Defense',
    level: 'Intermediate',
    summary:
      'A rolling bend at the knees and waist that takes your head under a hook and comes up on the other side.',
    steps: [
      'Bend the knees and rotate the torso down and across, like ducking under a low bar.',
      'Keep the gloves tight to your head and your eyes forward.',
      'Travel under the punch, not backwards away from it.',
      'Come up on the opposite side with your hands ready to counter.',
    ],
    mistakes: [
      'Bending straight over and losing sight of the opponent.',
      'Rolling too early or too late — timing is the whole technique.',
      'Standing up into a second punch.',
    ],
    tips: [
      'Roll under the hook, then immediately hook back.',
      'Think "down and across", never "down and back".',
      'The lower you go, the more energy it costs — use it sparingly.',
    ],
    cue: 'Roll under.',
    demo: 'roll',
  },
  {
    id: 'parry',
    name: 'Parry',
    category: 'Defense',
    level: 'Intermediate',
    summary:
      'A small redirect of an incoming straight punch with the lead hand, keeping your own hands in place to counter.',
    steps: [
      'Keep the guard shape — the parry is a tiny push, not a reach.',
      'Use the lead palm or glove to deflect the incoming jab across the centre line.',
      'Keep the rear hand at the jaw at all times.',
      'Counter immediately with the rear hand while the opponent\'s arm is out of position.',
    ],
    mistakes: [
      'Reaching out and leaving your own chin open.',
      'Parrying with a big sweeping motion.',
      'Parrying and not countering.',
    ],
    tips: [
      'A parry should be almost invisible.',
      'Deflect across your body, away from the centre line.',
      'Pair it with a cross — the parry is a set-up, not a finish.',
    ],
    cue: 'Parry and counter.',
    demo: 'guard',
  },
  {
    id: 'catch-block',
    name: 'Catch block',
    category: 'Defense',
    level: 'Beginner',
    summary:
      'Absorb a punch on the gloves or forearms when you cannot move — a reliable last line of defence.',
    steps: [
      'Tighten the guard and meet the punch with the glove, not with the face.',
      'Brace the forearms against the body for body shots.',
      'Keep the elbows close and the chin down.',
      'Answer back with a short punch as soon as the impact passes.',
    ],
    mistakes: [
      'Blocking with a loose, extended hand.',
      'Standing square and taking the shot on the arms repeatedly.',
      'Closing your eyes on impact.',
    ],
    tips: [
      'Blocking is a backup, not a plan — move your head when you can.',
      'Breathe out as you take the shot.',
      'A blocked punch still costs you — answer immediately.',
    ],
    cue: 'Catch it. Answer back.',
    demo: 'guard',
  },
  {
    id: 'step-back',
    name: 'Step back',
    category: 'Defense',
    level: 'Beginner',
    summary:
      'A clean retreat that keeps your stance and your guard intact — the simplest way out of trouble.',
    steps: [
      'Push off the front foot and step the rear foot back first.',
      'Keep the feet under your shoulders — never cross them.',
      'Stay in stance and keep the guard up as you move.',
      'Stop at punching range and reset, or pivot away.',
    ],
    mistakes: [
      'Jumping backwards with both feet at once.',
      'Dropping the hands as you retreat.',
      'Backing straight into the ropes over and over.',
    ],
    tips: [
      'Step back to reset, not to run.',
      'Angle off after two steps — never back straight up.',
      'Your rear foot moves first, always.',
    ],
    cue: 'Step back. Reset.',
    demo: 'footwork',
  },
  {
    id: 'stance',
    name: 'Stance',
    category: 'Footwork',
    level: 'Beginner',
    summary:
      'The foundation of everything. Balanced, bladed, and mobile — a stance you can punch and defend from.',
    steps: [
      'Stand with the lead foot forward, toes pointing roughly at the target.',
      'Place the rear foot back and slightly out, heel raised a little.',
      'Bend the knees slightly, weight centred between the feet.',
      'Keep the hands up, lead shoulder slightly forward, chin down.',
    ],
    mistakes: [
      'Standing too square and exposing the body.',
      'Feet too wide or too narrow to move.',
      'Standing tall with locked knees.',
    ],
    tips: [
      'You should be able to bounce, step and punch without adjusting.',
      'The rear heel is a spring, not a kickstand.',
      'Pick a stance you can hold for three minutes without thinking.',
    ],
    cue: 'Set your stance. Light on your feet.',
    demo: 'footwork',
  },
  {
    id: 'forward-back',
    name: 'Forward & back step',
    category: 'Footwork',
    level: 'Beginner',
    summary:
      'Move in and out of range without crossing your feet — the most-used footwork pattern in boxing.',
    steps: [
      'To move forward, step the lead foot first, then bring the rear foot up by the same distance.',
      'To move back, step the rear foot first, then the lead foot.',
      'Keep the feet the same distance apart at all times.',
      'Stay in stance with the guard up throughout the step.',
    ],
    mistakes: [
      'Crossing the feet and losing balance.',
      'Taking big lunging steps and getting caught mid-move.',
      'Standing still and only using the upper body.',
    ],
    tips: [
      'Small steps, many of them.',
      'Move your feet before you punch, not after.',
      'You should be able to stop on any step and punch immediately.',
    ],
    cue: 'Step in, step out. Don\'t cross your feet.',
    demo: 'footwork',
  },
  {
    id: 'lateral',
    name: 'Lateral movement',
    category: 'Footwork',
    level: 'Intermediate',
    summary:
      'Move side to side to change the angle and get off the straight line without losing your stance.',
    steps: [
      'Push off the foot opposite to the direction you are moving.',
      'Step the lead foot sideways first when moving to your lead side.',
      'Bring the other foot with you and reset your stance.',
      'Keep the guard up and your eyes on the target.',
    ],
    mistakes: [
      'Hopping with both feet and losing base.',
      'Crossing your legs.',
      'Leaning into the direction of travel.',
    ],
    tips: [
      'Move to the side of the opponent\'s lead hand.',
      'Small lateral steps beat big ones.',
      'Lateral movement plus a punch is how you steal an angle.',
    ],
    cue: 'Move lateral. Stay in stance.',
    demo: 'footwork',
  },
  {
    id: 'pivot',
    name: 'Pivot',
    category: 'Footwork',
    level: 'Intermediate',
    summary:
      'Rotate around your lead foot to change the angle and take away your opponent\'s straight line.',
    steps: [
      'Plant the lead foot and pick up the rear heel.',
      'Swing the rear foot around the lead foot, turning your body off-line.',
      'Keep both feet under you and your guard tight.',
      'Finish in stance, facing the target from a new angle.',
    ],
    mistakes: [
      'Pivoting on a flat rear foot and twisting the knee.',
      'Turning your back to the opponent.',
      'Pivoting with your hands down.',
    ],
    tips: [
      'Pivot after a combination — never before it.',
      'The pivot should take you off their lead hand.',
      'Stay low and keep your base wide.',
    ],
    cue: 'Pivot out.',
    demo: 'pivot',
  },
  {
    id: 'angle-change',
    name: 'Angle change',
    category: 'Footwork',
    level: 'Advanced',
    summary:
      'An L-step that moves you forward and sideways at once — the footwork that turns a good combination into a great one.',
    steps: [
      'Throw your combination as you normally would.',
      'On the last punch, step the lead foot diagonally forward and out.',
      'Bring the rear foot around to re-square your stance.',
      'Punch again from the new angle before the opponent can turn.',
    ],
    mistakes: [
      'Stepping out with your head still on the centre line.',
      'Losing your stance by overstepping.',
      'Changing the angle without punching.',
    ],
    tips: [
      'Angle off after every combination, even in shadowboxing.',
      'Move to the outside of the lead hand.',
      'In shadowboxing, picture the opponent turning to find you.',
    ],
    cue: 'Angle out. Reset and punch.',
    demo: 'pivot',
  },
];

export const TECHNIQUE_CATEGORIES: TechniqueCategory[] = ['Punches', 'Defense', 'Footwork'];
