import { useEffect, useId, useRef, useState } from 'react';
import { tr } from '../lib/i18n.ts';

/**
 * An animated two-pose movement diagram. Joint positions are interpolated, so
 * the illustration shows the actual path of the body rather than a decorative
 * loop. It is a diagram, not a person: no stock-photo mismatch, no false detail.
 */

type Point = [number, number];

interface Pose {
  head: Point;
  neck: Point;
  hip: Point;
  elbow: Point;
  wrist: Point;
  knee: Point;
  ankle: Point;
  farElbow?: Point;
  farWrist?: Point;
  farKnee?: Point;
  farAnkle?: Point;
}

export type FigurePattern =
  | 'push'
  | 'pull'
  | 'squat'
  | 'lunge'
  | 'hinge'
  | 'press'
  | 'core'
  | 'jump'
  | 'swing';

const POSES: Record<FigurePattern, { start: Pose; end: Pose; caption: string }> = {
  push: {
    caption: 'Lower as one line, press the floor away',
    start: {
      head: [258, 118],
      neck: [238, 128],
      hip: [150, 138],
      elbow: [228, 158],
      wrist: [228, 188],
      knee: [112, 156],
      ankle: [74, 188],
      farElbow: [238, 161],
      farWrist: [238, 190],
      farKnee: [114, 162],
      farAnkle: [78, 191],
    },
    end: {
      head: [256, 136],
      neck: [236, 144],
      hip: [150, 146],
      elbow: [202, 164],
      wrist: [228, 188],
      knee: [112, 160],
      ankle: [74, 188],
      farElbow: [210, 168],
      farWrist: [238, 190],
      farKnee: [114, 166],
      farAnkle: [78, 191],
    },
  },
  squat: {
    caption: 'Hips back and down, chest proud',
    start: {
      head: [166, 50],
      neck: [164, 72],
      hip: [160, 120],
      elbow: [174, 100],
      wrist: [180, 126],
      knee: [162, 156],
      ankle: [160, 190],
      farElbow: [160, 100],
      farWrist: [164, 126],
      farKnee: [156, 156],
      farAnkle: [154, 190],
    },
    end: {
      head: [180, 78],
      neck: [174, 98],
      hip: [148, 144],
      elbow: [188, 124],
      wrist: [194, 148],
      knee: [192, 160],
      ankle: [160, 190],
      farElbow: [170, 124],
      farWrist: [176, 148],
      farKnee: [184, 162],
      farAnkle: [154, 190],
    },
  },
  lunge: {
    caption: 'Drop straight down, front knee over the foot',
    start: {
      head: [166, 50],
      neck: [164, 72],
      hip: [160, 120],
      elbow: [174, 100],
      wrist: [180, 126],
      knee: [188, 152],
      ankle: [206, 188],
      farKnee: [138, 154],
      farAnkle: [118, 188],
    },
    end: {
      head: [168, 76],
      neck: [166, 96],
      hip: [156, 142],
      elbow: [178, 124],
      wrist: [184, 148],
      knee: [202, 154],
      ankle: [206, 188],
      farKnee: [128, 168],
      farAnkle: [116, 190],
    },
  },
  hinge: {
    caption: 'Push the hips back, keep the back flat',
    start: {
      head: [166, 50],
      neck: [164, 72],
      hip: [160, 120],
      elbow: [174, 100],
      wrist: [180, 126],
      knee: [162, 156],
      ankle: [160, 190],
    },
    end: {
      head: [206, 104],
      neck: [184, 114],
      hip: [136, 132],
      elbow: [190, 142],
      wrist: [194, 164],
      knee: [158, 158],
      ankle: [160, 190],
    },
  },
  press: {
    caption: 'Brace the ribs, press overhead',
    start: {
      head: [166, 54],
      neck: [164, 76],
      hip: [160, 122],
      elbow: [190, 88],
      wrist: [168, 72],
      knee: [162, 156],
      ankle: [160, 190],
      farElbow: [146, 88],
      farWrist: [154, 72],
    },
    end: {
      head: [166, 54],
      neck: [164, 76],
      hip: [160, 122],
      elbow: [186, 56],
      wrist: [170, 26],
      knee: [162, 156],
      ankle: [160, 190],
      farElbow: [146, 56],
      farWrist: [160, 26],
    },
  },
  pull: {
    caption: 'Dead hang, pull the elbows down',
    start: {
      head: [160, 84],
      neck: [160, 100],
      hip: [160, 142],
      elbow: [170, 122],
      wrist: [158, 64],
      knee: [164, 172],
      ankle: [168, 196],
    },
    end: {
      head: [160, 58],
      neck: [160, 76],
      hip: [160, 118],
      elbow: [186, 90],
      wrist: [158, 64],
      knee: [170, 150],
      ankle: [174, 176],
    },
  },
  core: {
    caption: 'Press the lower back down, lift with the abs',
    start: {
      head: [70, 168],
      neck: [92, 172],
      hip: [150, 178],
      elbow: [104, 188],
      wrist: [126, 190],
      knee: [196, 168],
      ankle: [240, 182],
    },
    end: {
      head: [70, 168],
      neck: [92, 172],
      hip: [150, 178],
      elbow: [104, 188],
      wrist: [126, 190],
      knee: [196, 150],
      ankle: [238, 112],
    },
  },
  jump: {
    caption: 'Load the hips, jump tall, land soft',
    start: {
      head: [180, 78],
      neck: [174, 98],
      hip: [148, 144],
      elbow: [188, 124],
      wrist: [194, 148],
      knee: [192, 160],
      ankle: [160, 190],
    },
    end: {
      head: [166, 34],
      neck: [164, 54],
      hip: [160, 100],
      elbow: [186, 76],
      wrist: [178, 44],
      knee: [166, 138],
      ankle: [168, 168],
    },
  },
  swing: {
    caption: 'Snap the hips, let the arms float',
    start: {
      head: [204, 104],
      neck: [184, 114],
      hip: [136, 132],
      elbow: [160, 150],
      wrist: [140, 166],
      knee: [158, 160],
      ankle: [160, 190],
    },
    end: {
      head: [166, 50],
      neck: [164, 72],
      hip: [160, 120],
      elbow: [190, 96],
      wrist: [208, 74],
      knee: [162, 156],
      ankle: [160, 190],
    },
  },
};

const BY_EXERCISE: Record<string, FigurePattern> = {
  'push-up': 'push',
  'incline-push-up': 'push',
  'db-floor-press': 'push',
  'pike-pushup': 'push',
  'plyo-pushup': 'push',
  'bench-press': 'press',
  'shoulder-press': 'press',
  'pull-up': 'pull',
  'inverted-row': 'pull',
  'db-row': 'pull',
  'barbell-row': 'pull',
  squat: 'squat',
  'sit-up': 'core',
  'bodyweight-squat': 'squat',
  'goblet-squat': 'squat',
  'back-squat': 'squat',
  'calf-raise': 'squat',
  'jump-squat': 'jump',
  'broad-jump': 'jump',
  'step-up': 'lunge',
  'reverse-lunge': 'lunge',
  'walking-lunge': 'lunge',
  'split-squat': 'lunge',
  'db-rdl': 'hinge',
  'barbell-rdl': 'hinge',
  'glute-bridge': 'hinge',
  'kb-swing': 'swing',
  'med-ball-slam': 'swing',
  'rotational-throw': 'swing',
  'plank': 'core',
  'side-plank': 'core',
  'dead-bug': 'core',
  'hollow-hold': 'core',
  'leg-raise': 'core',
  'russian-twist': 'core',
  'pallof-press': 'core',
  'incline-db-press': 'push',
  'db-fly': 'push',
  'machine-chest-press': 'press',
  'lat-pulldown': 'pull',
  'chin-up': 'pull',
  'seated-cable-row': 'pull',
  'straight-arm-pulldown': 'pull',
  'lateral-raise': 'press',
  'rear-delt-fly': 'pull',
  'face-pull': 'pull',
  'db-curl': 'pull',
  'hammer-curl': 'pull',
  'overhead-triceps-extension': 'press',
  'rope-pushdown': 'pull',
  dip: 'push',
  'barbell-shrug': 'pull',
  'farmer-carry': 'hinge',
  deadlift: 'hinge',
  'front-squat': 'squat',
  'bulgarian-split-squat': 'lunge',
  'hip-thrust': 'hinge',
  'leg-press': 'squat',
  'leg-curl': 'hinge',
  'leg-extension': 'squat',
  'hack-squat': 'squat',
  'seated-calf-raise': 'squat',
  'hanging-knee-raise': 'core',
  'cable-crunch': 'core',
  'cable-woodchop': 'swing',
  'box-jump': 'jump',
  'med-ball-chest-pass': 'push',
};

export const DRILL_FIGURE: Record<string, FigurePattern> = {
  'push-up': 'push',
  squat: 'squat',
  'sit-up': 'core',
  'pull-up': 'pull',
  'jump-squat': 'jump',
};

export function figureFor(exerciseId: string): FigurePattern {
  return BY_EXERCISE[exerciseId] ?? 'core';
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function blend(a: Pose, b: Pose, t: number): Pose {
  return {
    head: lerp(a.head, b.head, t),
    neck: lerp(a.neck, b.neck, t),
    hip: lerp(a.hip, b.hip, t),
    elbow: lerp(a.elbow, b.elbow, t),
    wrist: lerp(a.wrist, b.wrist, t),
    knee: lerp(a.knee, b.knee, t),
    ankle: lerp(a.ankle, b.ankle, t),
    farElbow: a.farElbow && b.farElbow ? lerp(a.farElbow, b.farElbow, t) : undefined,
    farWrist: a.farWrist && b.farWrist ? lerp(a.farWrist, b.farWrist, t) : undefined,
    farKnee: a.farKnee && b.farKnee ? lerp(a.farKnee, b.farKnee, t) : undefined,
    farAnkle: a.farAnkle && b.farAnkle ? lerp(a.farAnkle, b.farAnkle, t) : undefined,
  };
}

function Shape({ pose, ghost = false }: { pose: Pose; ghost?: boolean }) {
  const stroke = ghost ? 'var(--line-2)' : 'var(--text)';
  const far = ghost ? 0 : 0.32;
  const line = (a: Point, b: Point, width: number, opacity = 1) => (
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={stroke} strokeWidth={width} strokeLinecap="round" opacity={opacity} />
  );

  return (
    <g>
      {pose.farElbow && pose.farWrist && line(pose.neck, pose.farElbow, 5, far)}
      {pose.farElbow && pose.farWrist && line(pose.farElbow, pose.farWrist, 5, far)}
      {pose.farKnee && pose.farAnkle && line(pose.hip, pose.farKnee, 6, far)}
      {pose.farKnee && pose.farAnkle && line(pose.farKnee, pose.farAnkle, 6, far)}
      <circle cx={pose.head[0]} cy={pose.head[1]} r={13} fill={ghost ? 'none' : 'var(--surface-3)'} stroke={stroke} strokeWidth={2.6} opacity={ghost ? 0.5 : 1} />
      {line(pose.neck, pose.hip, ghost ? 2 : 8)}
      {line(pose.neck, pose.elbow, ghost ? 2 : 6)}
      {line(pose.elbow, pose.wrist, ghost ? 2 : 6)}
      {line(pose.hip, pose.knee, ghost ? 2 : 7)}
      {line(pose.knee, pose.ankle, ghost ? 2 : 7)}
      {!ghost && (
        <>
          <circle cx={pose.neck[0]} cy={pose.neck[1]} r={3.4} fill="var(--text)" />
          <circle cx={pose.hip[0]} cy={pose.hip[1]} r={3.4} fill="var(--text)" />
          <circle cx={pose.elbow[0]} cy={pose.elbow[1]} r={2.6} fill="var(--surface-3)" stroke={stroke} strokeWidth="1.8" />
          <circle cx={pose.knee[0]} cy={pose.knee[1]} r={2.8} fill="var(--surface-3)" stroke={stroke} strokeWidth="1.8" />
          <ellipse cx={pose.ankle[0]} cy={pose.ankle[1]} rx={7} ry={3.2} fill="var(--text)" opacity="0.8" />
          <circle cx={pose.wrist[0]} cy={pose.wrist[1]} r={5.5} fill="var(--accent)" />
        </>
      )}
    </g>
  );
}

export default function MotionFigure({
  exerciseId,
  label,
  compact = false,
  speed = 1,
}: {
  exerciseId: string;
  label?: string;
  compact?: boolean;
  speed?: number;
}) {
  const pattern = figureFor(exerciseId);
  const config = POSES[pattern];
  const gradientId = useId().replace(/:/g, '');
  const [t, setT] = useState(0.35);
  const start = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    start.current = performance.now();
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 33) {
        last = now;
        const phase = ((now - start.current) / 1000) * 0.55 * speed;
        setT(0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [speed]);

  const pose = blend(config.start, config.end, t);
  const ghost = blend(config.start, config.end, t > 0.5 ? 0 : 1);
  const phase = t < 0.12 ? 'START' : t > 0.88 ? 'END' : t > 0.5 ? 'RETURN' : 'MOVE';

  return (
    <div className={`motion-figure${compact ? ' is-compact' : ''}`} data-phase={tr(phase)}>
      <svg viewBox="0 0 320 210" role="img" aria-label={`${label ?? exerciseId} movement diagram`}>
        <defs>
          <linearGradient id={`motion-floor-${gradientId}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--line)" stopOpacity="0" />
            <stop offset="0.5" stopColor="var(--line-2)" stopOpacity="0.9" />
            <stop offset="1" stopColor="var(--line)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1="26"
          y1="198"
          x2="294"
          y2="198"
          stroke={`url(#motion-floor-${gradientId})`}
          strokeWidth="2"
        />
        {/* The wrist trail makes the direction of the movement explicit. */}
        <line
          x1={config.start.wrist[0]}
          y1={config.start.wrist[1]}
          x2={pose.wrist[0]}
          y2={pose.wrist[1]}
          stroke="var(--accent)"
          strokeWidth="2"
          strokeDasharray="3 5"
          strokeLinecap="round"
          opacity="0.5"
        />
        <Shape pose={ghost} ghost />
        <Shape pose={pose} />
      </svg>
      {!compact && (
        <div className="figure-caption">
          <span className="eyebrow">{tr(config.caption)}</span>
          {label && <span className="tiny muted">{label}</span>}
        </div>
      )}
      <span className="motion-phase" aria-hidden>
        {phase}
      </span>
      <span className="motion-progress" aria-hidden>
        <span style={{ width: `${Math.round(t * 100)}%` }} />
      </span>
    </div>
  );
}
