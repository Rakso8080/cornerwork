import { useMemo, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../lib/store.tsx';

const COLORS = ['#ffd166', '#4ade80', '#60a5fa', '#f472b6', '#ffffff'];

/** The first piece always wears the accent the athlete picked. */
function palette(): string[] {
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  return accent ? [accent, ...COLORS] : COLORS;
}

/** Deterministic pseudo-random so the pieces do not jump between renders. */
function rand(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export default function Confetti({ count = 42 }: { count?: number }) {
  const { state } = useStore();
  const colors = useMemo(palette, []);
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        id: index,
        left: 3 + rand(index + 1) * 94,
        delay: rand(index + 20) * 0.5,
        duration: 1.8 + rand(index + 40) * 1.5,
        drift: (rand(index + 60) - 0.5) * 160,
        spin: 240 + rand(index + 80) * 720,
        width: 5 + rand(index + 100) * 5,
        height: 9 + rand(index + 120) * 9,
        color: colors[index % colors.length],
        round: index % 5 === 0,
      })),
    [count, colors],
  );

  if ((state.settings.motion ?? 'full') === 'reduced') return null;

  return createPortal(
    <div className="confetti" aria-hidden>
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className={`confetti-piece${piece.round ? ' is-round' : ''}`}
          style={
            {
              left: `${piece.left}%`,
              width: `${piece.width}px`,
              height: `${piece.height}px`,
              background: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              '--drift': `${piece.drift}px`,
              '--spin': `${piece.spin}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>,
    document.body,
  );
}
