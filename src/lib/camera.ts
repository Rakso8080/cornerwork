/**
 * Camera math and rep detection. Deliberately dependency-free so the counting
 * logic can be tested without a browser, and so the UI can fall back cleanly
 * when the pose model cannot load.
 *
 * Everything here reports what the camera can actually see: joint angles and
 * hand speed. It never claims to judge technique quality.
 */

export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type CameraDrillId =
  | 'push-up'
  | 'squat'
  | 'sit-up'
  | 'pull-up'
  | 'jump-squat'
  | 'shadowbox'
  | 'pad-work';

export type CameraMode = 'reps' | 'shadow' | 'pads';

export interface CameraDrill {
  id: CameraDrillId;
  name: string;
  mode: CameraMode;
  target: number;
  unit: string;
  setup: string;
  line: string;
  tag: string;
}

export const CAMERA_DRILLS: CameraDrill[] = [
  {
    id: 'push-up',
    name: 'Push-ups',
    mode: 'reps',
    target: 10,
    unit: 'reps',
    setup: 'Phone on the floor, side-on. Your whole body in frame.',
    line: 'Chest to a fist above the floor, then lock out.',
    tag: 'Upper body',
  },
  {
    id: 'squat',
    name: 'Squats',
    mode: 'reps',
    target: 15,
    unit: 'reps',
    setup: 'Phone at hip height, side-on, two steps back.',
    line: 'Hips back and down, knees track over the toes.',
    tag: 'Lower body',
  },
  {
    id: 'sit-up',
    name: 'Sit-ups',
    mode: 'reps',
    target: 12,
    unit: 'reps',
    setup: 'Phone side-on at floor height, knees in frame.',
    line: 'Ribs to hips, then lower under control.',
    tag: 'Core',
  },
  {
    id: 'pull-up',
    name: 'Pull-ups',
    mode: 'reps',
    target: 5,
    unit: 'reps',
    setup: 'Phone on a tripod, side-on. Bar and head in frame.',
    line: 'Dead hang, chin over the bar, all the way down.',
    tag: 'Upper body',
  },
  {
    id: 'jump-squat',
    name: 'Jump squats',
    mode: 'reps',
    target: 10,
    unit: 'reps',
    setup: 'Phone side-on, far enough back to see your feet leave the floor.',
    line: 'Land soft, knees bent, reset before the next one.',
    tag: 'Explosive',
  },
  {
    id: 'shadowbox',
    name: 'Shadowboxing',
    mode: 'shadow',
    target: 90,
    unit: 'sec',
    setup: 'Phone chest height, two to three metres back, full body in frame.',
    line: 'Hands at the cheekbones. Throw clean, return straight to guard.',
    tag: 'Boxing',
  },
  {
    id: 'pad-work',
    name: 'Pad work',
    mode: 'pads',
    target: 120,
    unit: 'sec',
    setup: 'Phone chest height, a few metres back, hands and head in frame.',
    line: 'Hit the called combination, then slip the return. Reset your guard.',
    tag: 'Boxing · virtual pads',
  },
];

export function drillById(id: string | undefined): CameraDrill {
  return CAMERA_DRILLS.find((d) => d.id === id) ?? CAMERA_DRILLS[0];
}

const VISIBLE = 0.35;

function ok(p: Landmark | undefined): p is Landmark {
  return Boolean(p) && (p!.visibility ?? 1) >= VISIBLE;
}

export function mid(a: Landmark, b: Landmark): Landmark {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

export function dist(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Interior angle at b, in degrees. */
export function angle(a: Landmark, b: Landmark, c: Landmark): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const dot = abx * cbx + aby * cby;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (!mag) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
}

/** 3D joint angle — unaffected by where the camera is standing. */
export function angle3(a: Landmark, b: Landmark, c: Landmark): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const abz = (a.z ?? 0) - (b.z ?? 0);
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const cbz = (c.z ?? 0) - (b.z ?? 0);
  const dot = abx * cbx + aby * cby + abz * cbz;
  const mag = Math.hypot(abx, aby, abz) * Math.hypot(cbx, cby, cbz);
  if (!mag) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
}

/** Low-pass smoothing for the overlay and angle stream. */
export function smoothLandmarks(prev: Landmark[] | null, next: Landmark[], alpha = 0.55): Landmark[] {
  if (!prev || prev.length !== next.length) return next;
  return next.map((p, i) => {
    const q = prev[i];
    if (!q) return p;
    return {
      x: q.x + (p.x - q.x) * alpha,
      y: q.y + (p.y - q.y) * alpha,
      z: p.z === undefined ? q.z : (q.z ?? 0) + (p.z - (q.z ?? 0)) * alpha,
      visibility: p.visibility,
    };
  });
}

export const L = {
  nose: 0,
  lShoulder: 11,
  rShoulder: 12,
  lElbow: 13,
  rElbow: 14,
  lWrist: 15,
  rWrist: 16,
  lHip: 23,
  rHip: 24,
  lKnee: 25,
  rKnee: 26,
  lAnkle: 27,
  rAnkle: 28,
};

export interface BodyFrame {
  width: number;
  height: number;
  shoulderWidth: number;
  torsoLength: number;
  /** Average elbow angle across the visible arms. */
  elbow: number;
  /** Average knee angle across the visible legs. */
  knee: number;
  /** How upright the torso is: 0 lying flat, 1 fully upright. */
  upright: number;
  wrists: Landmark[];
  lWrist?: Landmark;
  rWrist?: Landmark;
  /** Metres in MediaPipe's world space, used for punch speed at any camera angle. */
  worldLWrist?: Landmark;
  worldRWrist?: Landmark;
  worldLShoulder?: Landmark;
  worldRShoulder?: Landmark;
  worldShoulderWidth?: number;
  shoulders: Landmark[];
  hips: Landmark[];
  hipCenter: Landmark;
  /** Ear midpoint when available, otherwise the nose. */
  headCenter?: Landmark;
  /**
   * Head displacement from the hips, in shoulder widths. Positive means the
   * athlete's own left (raw front-camera frames are not mirrored; the screen is).
   */
  slipOffset: number;
  framing: 'far' | 'good' | 'close';
  /** Shoulders, hips, knees and ankles all visible. */
  fullBody: boolean;
}

/** Normalise a raw landmark list into the few measurements the drills need. */
export function bodyFrame(landmarks: Landmark[], aspect = 1, world?: Landmark[]): BodyFrame | null {
  const ls = landmarks[L.lShoulder];
  const rs = landmarks[L.rShoulder];
  const lh = landmarks[L.lHip];
  const rh = landmarks[L.rHip];
  if (!ok(ls) || !ok(rs) || !ok(lh) || !ok(rh)) return null;

  const sx = (ls.x + rs.x) / 2;
  const sy = (ls.y + rs.y) / 2;
  const hx = (lh.x + rh.x) / 2;
  const hy = (lh.y + rh.y) / 2;

  const shoulderWidth = Math.max(0.04, Math.abs(ls.x - rs.x) + Math.abs(ls.y - rs.y) * 0.35);
  const torsoLength = Math.max(0.06, Math.hypot(sx - hx, sy - hy));
  const hipCenter = { x: hx, y: hy };

  const use3d = Boolean(world && world.length >= 29);
  const wp = (i: number) => world?.[i];
  const worldPoint = (i: number) => {
    if (!use3d) return undefined;
    const p = wp(i);
    if (!p || (p.visibility ?? 1) < 0.3) return undefined;
    return p;
  };

  const elbows: number[] = [];
  if (ok(landmarks[L.lElbow]) && ok(landmarks[L.lWrist])) {
    const wl = wp(L.lShoulder);
    const we = wp(L.lElbow);
    const ww = wp(L.lWrist);
    elbows.push(use3d && wl && we && ww ? angle3(wl, we, ww) : angle(ls, landmarks[L.lElbow], landmarks[L.lWrist]));
  }
  if (ok(landmarks[L.rElbow]) && ok(landmarks[L.rWrist])) {
    const wl = wp(L.rShoulder);
    const we = wp(L.rElbow);
    const ww = wp(L.rWrist);
    elbows.push(use3d && wl && we && ww ? angle3(wl, we, ww) : angle(rs, landmarks[L.rElbow], landmarks[L.rWrist]));
  }

  const knees: number[] = [];
  if (ok(landmarks[L.lKnee]) && ok(landmarks[L.lAnkle])) {
    const wh = wp(L.lHip);
    const wk = wp(L.lKnee);
    const wa = wp(L.lAnkle);
    knees.push(use3d && wh && wk && wa ? angle3(wh, wk, wa) : angle(lh, landmarks[L.lKnee], landmarks[L.lAnkle]));
  }
  if (ok(landmarks[L.rKnee]) && ok(landmarks[L.rAnkle])) {
    const wh = wp(L.rHip);
    const wk = wp(L.rKnee);
    const wa = wp(L.rAnkle);
    knees.push(use3d && wh && wk && wa ? angle3(wh, wk, wa) : angle(rh, landmarks[L.rKnee], landmarks[L.rAnkle]));
  }

  // +1 upright, -1 inverted/lying down, measured against image y.
  const upright = Math.max(-1, Math.min(1, (hy - sy) / torsoLength));

  const lEar = landmarks[7];
  const rEar = landmarks[8];
  const headCenter = ok(lEar) && ok(rEar) ? mid(lEar, rEar) : ok(landmarks[L.nose]) ? landmarks[L.nose] : undefined;

  const framing = shoulderWidth < 0.075 ? 'far' : shoulderWidth > 0.4 ? 'close' : 'good';
  const fullBody =
    ok(landmarks[L.lKnee]) && ok(landmarks[L.rKnee]) && ok(landmarks[L.lAnkle]) && ok(landmarks[L.rAnkle]);

  return {
    width: aspect,
    height: 1,
    shoulderWidth,
    torsoLength,
    elbow: elbows.length ? elbows.reduce((a, b) => a + b, 0) / elbows.length : 180,
    knee: knees.length ? knees.reduce((a, b) => a + b, 0) / knees.length : 180,
    upright,
    wrists: [landmarks[L.lWrist], landmarks[L.rWrist]].filter(ok),
    lWrist: ok(landmarks[L.lWrist]) ? landmarks[L.lWrist] : undefined,
    rWrist: ok(landmarks[L.rWrist]) ? landmarks[L.rWrist] : undefined,
    worldLWrist: worldPoint(L.lWrist),
    worldRWrist: worldPoint(L.rWrist),
    worldLShoulder: worldPoint(L.lShoulder),
    worldRShoulder: worldPoint(L.rShoulder),
    worldShoulderWidth:
      worldPoint(L.lShoulder) && worldPoint(L.rShoulder)
        ? Math.max(0.05, dist3(worldPoint(L.lShoulder)!, worldPoint(L.rShoulder)!))
        : undefined,
    shoulders: [ls, rs],
    hips: [lh, rh],
    hipCenter,
    headCenter,
    slipOffset: headCenter ? (headCenter.x - hx) / shoulderWidth : 0,
    framing,
    fullBody,
  };
}

export interface RepCounter {
  count: number;
  phase: 'up' | 'down';
  ready: boolean;
  skipped: number;
}

export function newCounter(): RepCounter {
  return { count: 0, phase: 'up', ready: false, skipped: 0 };
}

export interface RepUpdate {
  counter: RepCounter;
  /** True on the frame a rep completed. */
  rep: boolean;
  hint: string;
}

const LOWER: Record<string, { down: number; up: number }> = {
  'push-up': { down: 100, up: 150 },
  squat: { down: 105, up: 160 },
  'jump-squat': { down: 105, up: 158 },
  'pull-up': { down: 75, up: 150 },
};

/**
 * Hysteresis counter: a rep only counts after the athlete has passed the bottom
 * threshold and then returned past the top one. This is what stops a shaky
 * camera from counting forty reps of standing still.
 */
export function stepCounter(drill: CameraDrillId, previous: RepCounter, frame: BodyFrame): RepUpdate {
  const next: RepCounter = { ...previous };
  let rep = false;
  let hint = '';

  if (drill === 'sit-up') {
    if (frame.upright > 0.62) {
      if (next.phase === 'down') {
        next.phase = 'up';
        next.count += 1;
        rep = true;
      }
      next.ready = true;
      hint = 'Top. Lower under control.';
    } else if (frame.upright < 0.22) {
      next.phase = 'down';
      next.ready = true;
      hint = 'Down. Ribs to hips.';
    } else {
      hint = 'Lie back, then curl up.';
    }
    return { counter: next, rep, hint };
  }

  if (drill === 'pull-up') {
    const top = frame.elbow < 80;
    const bottom = frame.elbow > 150;
    if (top && next.phase === 'down') {
      next.phase = 'up';
      next.count += 1;
      rep = true;
      hint = 'Chin over the bar.';
    } else if (bottom) {
      next.phase = 'down';
      next.ready = true;
      hint = 'Dead hang. Pull.';
    } else {
      hint = 'Keep pulling.';
    }
    return { counter: next, rep, hint };
  }

  const thresholds = LOWER[drill] ?? LOWER['push-up'];
  const joint = drill === 'push-up' ? frame.elbow : frame.knee;
  if (joint < thresholds.down) {
    next.ready = true;
    next.phase = 'down';
    hint = drill === 'push-up' ? 'Bottom. Drive the floor away.' : 'Bottom. Stand up tall.';
  } else if (joint > thresholds.up && next.phase === 'down') {
    next.phase = 'up';
    next.count += 1;
    rep = true;
    hint = drill === 'push-up' ? 'Locked out. One more.' : 'Standing. One more.';
  } else if (!next.ready) {
    hint = drill === 'push-up' ? 'Get into a plank, body in frame.' : 'Stand tall, full body in frame.';
  } else {
    hint = drill === 'push-up' ? 'Lower with control.' : 'Sit back and down.';
  }
  return { counter: next, rep, hint };
}

export interface HandTrack {
  /** True only when the hand is back near the guard, so a held-out arm cannot double count. */
  ready: boolean;
  lastPunchAt: number;
  returnBy: number;
  pendingReturn: boolean;
}

export interface ShadowTracker {
  punches: number;
  slips: number;
  /** Time with the hands below the shoulders, in ms. */
  guardDownMs: number;
  /** Total tracked time, in ms. */
  trackedMs: number;
  lastPunchAt: number;
  lastSlipAt: number;
  prev: { l?: Landmark; r?: Landmark; wl?: Landmark; wr?: Landmark; t: number } | null;
  guardState: boolean;
  slipState: 'left' | 'right' | 'centre';
  lHand: HandTrack;
  rHand: HandTrack;
  /** Punches whose hand came back inside 0.7 s. */
  guardReturns: number;
  /** Every counted punch, i.e. every guard-return opportunity. */
  guardReturnAttempts: number;
}

function freshHand(): HandTrack {
  return { ready: true, lastPunchAt: 0, returnBy: 0, pendingReturn: false };
}

export function newShadow(): ShadowTracker {
  return {
    punches: 0,
    slips: 0,
    guardDownMs: 0,
    trackedMs: 0,
    lastPunchAt: 0,
    lastSlipAt: 0,
    prev: null,
    guardState: false,
    slipState: 'centre',
    lHand: freshHand(),
    rHand: freshHand(),
    guardReturns: 0,
    guardReturnAttempts: 0,
  };
}

export interface ShadowUpdate {
  tracker: ShadowTracker;
  punch: boolean;
  punchSide: 'left' | 'right' | null;
  slip: 'left' | 'right' | null;
  /** Signed head displacement, in shoulder widths. Positive = athlete's left. */
  slipOffset: number;
  hint: string;
}

/**
 * Punches are counted from hand speed and arm extension relative to shoulder
 * width, with the world-space wrist as a second signal so a front-on camera can
 * still measure a punch travelling toward it. Each hand is a small state
 * machine: after a punch it must come back inside 0.82 shoulder widths before
 * it can score again. That stops a held-out arm double counting and measures a
 * real boxing habit (return to guard) at the same time.
 *
 * Slips are counted from the nose leaving the centre line and returning.
 * Everything here is a motion measurement, not a technique score.
 */
export function stepShadow(previous: ShadowTracker, frame: BodyFrame, now: number): ShadowUpdate {
  const tracker: ShadowTracker = {
    ...previous,
    lHand: { ...previous.lHand },
    rHand: { ...previous.rHand },
  };
  let punch = false;
  let punchSide: 'left' | 'right' | null = null;
  let slip: 'left' | 'right' | null = null;
  let returnedNow = false;
  const slipOffset = frame.slipOffset;

  // Hands below the shoulders = guard down.
  const guardDown = frame.wrists.filter((w) => w.y > frame.shoulders[0].y + frame.torsoLength * 0.25).length > 0;
  if (guardDown) tracker.guardDownMs += Math.min(200, now - (tracker.prev?.t ?? now - 33));

  if (tracker.prev) {
    const dt = Math.max(16, now - tracker.prev.t) / 1000;

    for (const side of ['l', 'r'] as const) {
      const current = side === 'l' ? frame.lWrist : frame.rWrist;
      const before = tracker.prev[side];
      if (!current || !before) continue;

      const shoulder = frame.shoulders[side === 'l' ? 0 : 1];
      const worldCurrent = side === 'l' ? frame.worldLWrist : frame.worldRWrist;
      const worldShoulder = side === 'l' ? frame.worldLShoulder : frame.worldRShoulder;
      const worldBefore = side === 'l' ? tracker.prev.wl : tracker.prev.wr;

      // Reach in shoulder widths, from image and world space. Hooks and
      // uppercuts never reach as far as a straight, hence the low threshold.
      const reach2d = dist(current, shoulder) / frame.shoulderWidth;
      const reach3d =
        worldCurrent && worldShoulder && frame.worldShoulderWidth
          ? dist3(worldCurrent, worldShoulder) / frame.worldShoulderWidth
          : 0;
      const reach = Math.max(reach2d, reach3d);

      // Speed in shoulder widths per second, so camera distance does not matter.
      const speed2d = dist(current, before) / dt / frame.shoulderWidth;
      const speed3d =
        worldCurrent && worldBefore && frame.worldShoulderWidth
          ? dist3(worldCurrent, worldBefore) / dt / frame.worldShoulderWidth
          : 0;
      const speed = Math.max(speed2d, speed3d);

      const hand = side === 'l' ? tracker.lHand : tracker.rHand;

      // Return to guard: the only way this hand becomes live again.
      if (!hand.ready && reach < 0.82) {
        hand.ready = true;
        if (hand.pendingReturn) {
          hand.pendingReturn = false;
          tracker.guardReturns += 1;
          returnedNow = true;
        }
      } else if (!hand.ready && hand.pendingReturn && now > hand.returnBy) {
        // Held out too long: the punch still counts, the return does not.
        hand.pendingReturn = false;
        hand.ready = true;
      }

      if (!punch && hand.ready && speed > 4.4 && reach > 0.72 && now - hand.lastPunchAt > 120) {
        tracker.punches += 1;
        tracker.guardReturnAttempts += 1;
        tracker.lastPunchAt = now;
        hand.ready = false;
        hand.lastPunchAt = now;
        hand.returnBy = now + 700;
        hand.pendingReturn = true;
        punch = true;
        punchSide = side === 'l' ? 'left' : 'right';
      }
    }
  }

  // Head relative to the hips: a slip moves the head, a head turn does not.
  // Positive raw x is the athlete's left on an unmirrored front-camera frame.
  if (Math.abs(slipOffset) > 0.42) {
    const side = slipOffset > 0 ? 'left' : 'right';
    if (tracker.slipState === 'centre' && now - tracker.lastSlipAt > 500) {
      tracker.slipState = side;
      tracker.slips += 1;
      tracker.lastSlipAt = now;
      slip = side;
    }
  } else if (Math.abs(slipOffset) < 0.2) {
    tracker.slipState = 'centre';
  }

  const elapsed = tracker.prev ? now - tracker.prev.t : 33;
  tracker.trackedMs += Math.min(300, elapsed);
  tracker.prev = {
    l: frame.lWrist,
    r: frame.rWrist,
    wl: frame.worldLWrist,
    wr: frame.worldRWrist,
    t: now,
  };

  const hint = punch
    ? 'Snap it straight back to guard.'
    : returnedNow
      ? 'Good return. Chin down, eyes up.'
      : guardDown
        ? 'Hands up — back to the cheekbones.'
        : 'Stay loose. Breathe out on every punch.';
  return { tracker, punch, punchSide, slip, slipOffset, hint };
}

export function guardPercent(tracker: ShadowTracker): number {
  if (!tracker.trackedMs) return 100;
  return Math.max(0, Math.min(100, Math.round(100 - (tracker.guardDownMs / tracker.trackedMs) * 100)));
}

export function punchRate(tracker: ShadowTracker): number {
  if (!tracker.trackedMs) return 0;
  return Math.round((tracker.punches / tracker.trackedMs) * 60000);
}
