import { useEffect, useState } from 'react';
import type { FootworkPattern } from '../data/footwork.ts';
import { tr } from '../lib/i18n.ts';
import type { Stance } from '../types.ts';

type Point = [number, number];

interface FootPose {
  lead: Point;
  rear: Point;
  leadRot: number;
  rearRot: number;
}

const BASE: FootPose = { lead: [134, 150], rear: [186, 166], leadRot: -7, rearRot: 11 };

/** Orthodox foot positions. The component mirrors them for a southpaw. */
const POSES: Record<FootworkPattern, { to: FootPose; phase: string }> = {
  'step-drag': { to: { lead: [134, 112], rear: [186, 128], leadRot: -4, rearRot: 8 }, phase: 'STEP · DRAG' },
  shuffle: { to: { lead: [98, 150], rear: [150, 166], leadRot: -12, rearRot: 6 }, phase: 'PUSH · SLIDE' },
  pivot: { to: { lead: [134, 146], rear: [204, 132], leadRot: -34, rearRot: -52 }, phase: 'HEEL UP · TURN' },
  'l-step': { to: { lead: [122, 110], rear: [210, 142], leadRot: -6, rearRot: 34 }, phase: 'UP · ACROSS' },
  switch: { to: { lead: [186, 166], rear: [134, 150], leadRot: 11, rearRot: -7 }, phase: 'SWAP · LAND' },
  'angle-out': { to: { lead: [108, 124], rear: [202, 150], leadRot: -26, rearRot: 34 }, phase: 'PIVOT · RESET' },
};

function ease(x: number) {
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

function mix(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function mixAngle(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

const SOLE =
  'M-10 -20 C-14 -13 -12 -4 -11 4 C-10 14 -8 20 0 20 C8 20 10 14 11 4 C12 -4 14 -13 10 -20 C8 -25 -6 -26 -10 -20 Z';

function Foot({
  at,
  rotation,
  lead,
  mirror,
}: {
  at: Point;
  rotation: number;
  lead: boolean;
  mirror: boolean;
}) {
  const x = mirror ? 320 - at[0] : at[0];
  const y = at[1];
  const angle = mirror ? -rotation : rotation;
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} opacity={lead ? 1 : 0.82}>
      {/* Top-down boxing shoe: wide at the ball, narrow at the heel. */}
      <path
        d={SOLE}
        fill={lead ? 'var(--accent)' : 'rgba(245, 242, 233, 0.24)'}
        stroke={lead ? 'var(--accent)' : 'rgba(245, 242, 233, 0.5)'}
        strokeWidth="1.2"
      />
      <path
        d="M-7 -15 C-4 -18 4 -18 7 -15"
        fill="none"
        stroke="rgba(8, 9, 11, 0.35)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <line x1="-5" y1="13" x2="5" y2="13" stroke="rgba(8, 9, 11, 0.4)" strokeWidth="1.3" strokeLinecap="round" />
    </g>
  );
}

export default function FootworkFigure({
  pattern,
  stance,
  className = '',
  active = true,
}: {
  pattern: FootworkPattern;
  stance: Stance;
  className?: string;
  active?: boolean;
}) {
  const [progress, setProgress] = useState(0);
  const mirror = stance === 'Southpaw';
  const pose = POSES[pattern];

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(0.72);
      return;
    }
    let raf = 0;
    let last = 0;
    const start = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 40) return;
      last = now;
      const cycle = ((now - start) / 4200) % 1;
      let next: number;
      if (cycle < 0.16) next = 0;
      else if (cycle < 0.52) next = ease((cycle - 0.16) / 0.36);
      else if (cycle < 0.68) next = 1;
      else next = 1 - ease((cycle - 0.68) / 0.32);
      setProgress((prev) => (Math.abs(prev - next) > 0.004 ? next : prev));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pattern, active]);

  const t = progress;
  const lead = mix(BASE.lead, pose.to.lead, t);
  const rear = mix(BASE.rear, pose.to.rear, t);
  const leadRot = mixAngle(BASE.leadRot, pose.to.leadRot, t);
  const rearRot = mixAngle(BASE.rearRot, pose.to.rearRot, t);
  const mx = (p: Point) => (mirror ? 320 - p[0] : p[0]);
  const leadX = mx(lead);
  const rearX = mx(rear);
  const phase = t < 0.04 ? 'SET' : t > 0.96 ? 'RESET' : t > 0.6 ? 'PLANT' : 'MOVE';

  return (
    <div className={`footwork-figure-wrap ${className}`}>
      <svg
        className="footwork-figure"
        viewBox="0 0 320 220"
        role="img"
        aria-label={`${pattern.replace('-', ' ')} footwork, shown from above for a ${stance.toLowerCase()} stance`}
      >
        <rect className="footwork-floor" x="10" y="10" width="300" height="200" rx="16" />
        {Array.from({ length: 7 }, (_, i) => (
          <line key={`v${i}`} className="footwork-grid" x1={50 + i * 37} y1="24" x2={50 + i * 37} y2="196" />
        ))}
        {Array.from({ length: 5 }, (_, i) => (
          <line key={`h${i}`} className="footwork-grid" x1="24" y1={46 + i * 37} x2="296" y2={46 + i * 37} />
        ))}
        <line className="footwork-centre" x1="160" y1="20" x2="160" y2="200" />

        <text className="footwork-axis" x="160" y="22" textAnchor="middle">
          FORWARD ↑
        </text>
        <text className="footwork-phase" x="296" y="30" textAnchor="end">
          {tr(pose.phase)} · {tr(phase)}
        </text>

        {/* Start and finish outlines: the step is readable even when the
            animated foot is passing through the middle. */}
        <g opacity="0.5">
          <path
            className="footwork-ghost"
            d={SOLE}
            transform={`translate(${mx(BASE.lead)} ${BASE.lead[1]}) rotate(${mirror ? -BASE.leadRot : BASE.leadRot})`}
          />
          <path
            className="footwork-ghost"
            d={SOLE}
            transform={`translate(${mx(BASE.rear)} ${BASE.rear[1]}) rotate(${mirror ? -BASE.rearRot : BASE.rearRot})`}
          />
          <path
            className="footwork-ghost is-finish"
            d={SOLE}
            transform={`translate(${mx(pose.to.lead)} ${pose.to.lead[1]}) rotate(${mirror ? -pose.to.leadRot : pose.to.leadRot})`}
          />
          <path
            className="footwork-ghost is-finish"
            d={SOLE}
            transform={`translate(${mx(pose.to.rear)} ${pose.to.rear[1]}) rotate(${mirror ? -pose.to.rearRot : pose.to.rearRot})`}
          />
        </g>

        <path
          className="footwork-path is-lead"
          d={`M${mx(BASE.lead)} ${BASE.lead[1]} L${mx(pose.to.lead)} ${pose.to.lead[1]}`}
        />
        <path
          className="footwork-path is-rear"
          d={`M${mx(BASE.rear)} ${BASE.rear[1]} L${mx(pose.to.rear)} ${pose.to.rear[1]}`}
        />

        <Foot at={lead} rotation={leadRot} lead mirror={mirror} />
        <Foot at={rear} rotation={rearRot} lead={false} mirror={mirror} />

        <text
          className="footwork-label is-lead"
          x={leadX < 160 ? leadX - 21 : leadX + 21}
          y={lead[1] + 3}
          textAnchor={leadX < 160 ? 'end' : 'start'}
        >
          LEAD
        </text>
        <text
          className="footwork-label"
          x={rearX < 160 ? rearX - 21 : rearX + 21}
          y={rear[1] + 3}
          textAnchor={rearX < 160 ? 'end' : 'start'}
        >
          REAR
        </text>
      </svg>
      <span className="footwork-figure-note">
        {stance} · lead foot is the one closest to your target
      </span>
    </div>
  );
}
