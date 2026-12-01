import { useId } from 'react';
import { tr } from '../lib/i18n.ts';
import type { Demo } from '../data/techniques.ts';

const MOTION: Record<Demo, string> = {
  jab: 'M158 92 Q212 80 276 82',
  cross: 'M146 102 Q212 88 278 90',
  hook: 'M152 88 Q212 24 272 94',
  uppercut: 'M156 122 Q206 152 244 76',
  slip: 'M150 34 Q206 18 236 64',
  roll: 'M150 62 Q212 40 214 118',
  guard: 'M168 78 Q186 62 200 82',
  footwork: 'M104 186 L74 186 M176 186 L208 186',
  pivot: 'M118 178 Q150 140 196 168',
};

const TARGET: Record<Demo, [number, number]> = {
  jab: [278, 82],
  cross: [280, 90],
  hook: [272, 94],
  uppercut: [244, 76],
  slip: [236, 64],
  roll: [214, 118],
  guard: [200, 82],
  footwork: [208, 186],
  pivot: [196, 168],
};

const LABEL: Record<Demo, string> = {
  jab: 'Lead hand, straight line',
  cross: 'Rear hand, through the hip',
  hook: 'Lead hand, circular',
  uppercut: 'Up the middle, legs drive',
  slip: 'Head off the centre line',
  roll: 'Under the hook, across',
  guard: 'Gloves at the cheekbones',
  footwork: 'Lead first, never cross',
  pivot: 'Rear foot swings around',
};

export default function TechniqueFigure({ demo, level }: { demo: Demo; level?: string }) {
  const isFoot = demo === 'footwork' || demo === 'pivot';
  const markerId = `fig-arrow-${useId().replace(/:/g, '')}`;
  const [tx, ty] = TARGET[demo];
  return (
    <div className={`figure${isFoot ? ' is-foot' : ''}`}>
      <svg viewBox="0 0 320 210" role="img" aria-label={`${demo} motion diagram`}>
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" fill="var(--accent)" />
          </marker>
        </defs>
        <line x1="24" y1="192" x2="296" y2="192" stroke="var(--line)" strokeWidth="1.5" />
        <line x1="150" y1="20" x2="150" y2="190" stroke="var(--line)" strokeWidth="1" strokeDasharray="2 5" />
        <g stroke="var(--line-2)" strokeWidth="1.10" fill="none">
          <circle cx="266" cy="86" r="22" strokeDasharray="3 5" opacity="0.55" />
          <path d="M266 56v-10M266 126v10M236 86h-10M296 86h10" opacity="0.5" />
        </g>
        <g>
          <circle cx="134" cy="56" r="17" fill="var(--surface-3)" stroke="var(--muted)" strokeWidth="2.4" />
          <path
            d="M134 73 L134 122 M114 92 L158 92 M134 122 L112 168 L104 190 M134 122 L154 166 L166 190"
            fill="none"
            stroke="var(--muted)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
          <line x1="104" y1="190" x2="118" y2="190" stroke="var(--muted)" strokeWidth="7" strokeLinecap="round" />
          <line x1="158" y1="190" x2="174" y2="190" stroke="var(--muted)" strokeWidth="7" strokeLinecap="round" />
          <g className={`fig-glove fig-glove-${demo}`}>
            <rect x="150" y="78" width="20" height="24" rx="9" fill="var(--text)" opacity="0.92" />
            <rect x="140" y="72" width="15" height="20" rx="7" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2" />
          </g>
        </g>
        <path
          d={MOTION[demo]}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray="7 6"
          markerEnd={`url(#${markerId})`}
          className="fig-motion"
        />
        {/* The landing point, not just a pretty arc. */}
        <g className="fig-target" transform={`translate(${tx} ${ty})`}>
          <circle r="16" fill="none" stroke="var(--accent)" strokeWidth="1.3" opacity="0.65" />
          <circle className="fig-target-pulse" r="16" fill="none" stroke="var(--accent)" strokeWidth="1" />
          <path d="M-5 0H5M0-5V5" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        {/* A glove travelling the actual path and snapping back, so the demo
            reads as a punch rather than a dot floating away. */}
        <circle r="7" fill="var(--accent)" opacity="0.92">
          <animateMotion
            dur="1.9s"
            repeatCount="indefinite"
            path={MOTION[demo]}
            keyPoints="0;1;1;0"
            keyTimes="0;0.38;0.62;1"
            calcMode="linear"
          />
        </circle>
        <circle r="13" fill="none" stroke="var(--accent)" strokeWidth="1.4" opacity="0.5">
          <animateMotion
            dur="1.9s"
            repeatCount="indefinite"
            path={MOTION[demo]}
            keyPoints="0;1;1;0"
            keyTimes="0;0.38;0.62;1"
            calcMode="linear"
          />
        </circle>
      </svg>
      <div className="figure-caption">
        <span className="eyebrow">{tr(LABEL[demo])}</span>
        {level && <span className="tiny muted">{level}</span>}
      </div>
      <span className="figure-progress" aria-hidden>
        <span />
      </span>
    </div>
  );
}
