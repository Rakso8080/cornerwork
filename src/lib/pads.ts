import { PUNCHES } from '../data/combinations.ts';
import type { Stance } from '../types.ts';

/** The athlete's own left/right, not the image's. */
export type PadSide = 'left' | 'right';
export type PadDifficulty = 'Easy' | 'Normal' | 'Fast' | 'Elite';

export interface PadCombo {
  notation: string;
  tokens: string[];
  label: string;
  speech: string;
}

/**
 * Only hand order is checked by the camera. A left hand is a left hand whether
 * it throws a jab or a hook, so combinations are chosen to teach the number
 * pattern, not to claim the app can tell a hook from a straight.
 */
export const PAD_COMBOS: PadCombo[] = [
  { notation: '1-2', tokens: ['1', '2'], label: 'Jab · cross', speech: 'one, two' },
  { notation: '1-1-2', tokens: ['1', '1', '2'], label: 'Double jab · cross', speech: 'one, one, two' },
  { notation: '1-2-3', tokens: ['1', '2', '3'], label: 'Jab · cross · lead hook', speech: 'one, two, three' },
  { notation: '2-3-2', tokens: ['2', '3', '2'], label: 'Cross · hook · cross', speech: 'two, three, two' },
  { notation: '3-2-3', tokens: ['3', '2', '3'], label: 'Hook · cross · hook', speech: 'three, two, three' },
  { notation: '1-2-3-2', tokens: ['1', '2', '3', '2'], label: 'Jab · cross · hook · cross', speech: 'one, two, three, two' },
];

export const PAD_DIFFICULTY: Record<
  PadDifficulty,
  { approachMs: number; followUp: number; slipWindowMs: number; hitFrom: number; pool: string[]; note: string }
> = {
  Easy: {
    approachMs: 2800,
    followUp: 0.55,
    slipWindowMs: 1800,
    hitFrom: 0.35,
    pool: ['1-2', '1-1-2', '1-2-3'],
    note: 'Slow pads, long slip window. Start here.',
  },
  Normal: {
    approachMs: 1900,
    followUp: 0.45,
    slipWindowMs: 1200,
    hitFrom: 0.4,
    pool: ['1-2', '1-1-2', '1-2-3', '2-3-2'],
    note: 'Pads at boxing pace. Four combinations.',
  },
  Fast: {
    approachMs: 1100,
    followUp: 0.34,
    slipWindowMs: 800,
    hitFrom: 0.45,
    pool: ['1-2', '1-2-3', '2-3-2', '3-2-3', '1-2-3-2'],
    note: 'Short windows, all six patterns. Follow-up pads arrive in about 370 ms.',
  },
  Elite: {
    approachMs: 680,
    followUp: 0.3,
    slipWindowMs: 550,
    hitFrom: 0.5,
    pool: ['1-2', '1-1-2', '1-2-3', '2-3-2', '3-2-3', '1-2-3-2'],
    note: 'One-two-three in about a second. Only for clean, relaxed timing.',
  },
};

export function leadSide(stance: Stance): PadSide {
  return stance === 'Southpaw' ? 'right' : 'left';
}

export function rearSide(stance: Stance): PadSide {
  return leadSide(stance) === 'left' ? 'right' : 'left';
}

export function sideForHand(hand: 'Lead' | 'Rear', stance: Stance): PadSide {
  return hand === 'Lead' ? leadSide(stance) : rearSide(stance);
}

export function sideForToken(token: string, stance: Stance): PadSide {
  return sideForHand(PUNCHES[token]?.hand ?? 'Lead', stance);
}

export function handsForCombo(combo: PadCombo, stance: Stance): PadSide[] {
  return combo.tokens.map((token) => sideForToken(token, stance));
}

export function comboLabel(combo: PadCombo): string {
  return combo.tokens
    .map((token) => PUNCHES[token]?.name ?? token)
    .join(' · ');
}

export function tokenSpeech(token: string): string {
  return PUNCHES[token]?.speech ?? token;
}

export function pickCombo(difficulty: PadDifficulty, previous?: string): PadCombo {
  const allowed = PAD_DIFFICULTY[difficulty].pool;
  const pool = PAD_COMBOS.filter((c) => allowed.includes(c.notation) && c.notation !== previous);
  const usable = pool.length ? pool : PAD_COMBOS.filter((c) => allowed.includes(c.notation));
  return usable[Math.floor(Math.random() * usable.length)] ?? PAD_COMBOS[0];
}

/**
 * Judge a head movement against the side the screen has turned green.
 * `delta` is positive toward the athlete's own left. `null` means not far enough yet.
 */
export function slipVerdict(side: PadSide, delta: number, threshold = 0.36): boolean | null {
  if (delta > threshold) return side === 'left';
  if (delta < -threshold) return side === 'right';
  return null;
}

export function padAccuracy(hits: number, misses: number): number {
  const total = hits + misses;
  if (!total) return 0;
  return Math.round((hits / total) * 100);
}
