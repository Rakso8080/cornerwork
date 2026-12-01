import type { Contrast, Density, HomeCard, TextScale, Theme, TimerDefaults } from '../types.ts';

/** Every optional block Home can show, in the order they appear. */
export const HOME_CARDS: HomeCard[] = ['quick', 'food', 'classes', 'chat'];

export const DEFAULT_TIMER: TimerDefaults = { rounds: 3, workSec: 180, restSec: 60 };

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Accepts `abc`, `#abc`, `aabbcc` and `#AABBCC`; returns `#aabbcc`, or null. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = HEX.exec(value.trim());
  if (!match) return null;
  const body = match[1].toLowerCase();
  const full = body.length === 3 ? body.split('').map((c) => c + c).join('') : body;
  return `#${full}`;
}

/** `system` follows the phone; anything else is taken at face value. */
export function resolveTheme(theme: Theme, prefersDark: boolean): 'dark' | 'light' {
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme === 'light' ? 'light' : 'dark';
}

function channel(hex: string, index: number): number {
  return parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
}

function toHex(r: number, g: number, b: number): string {
  const part = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/**
 * A brighter (dark theme) or darker (light theme) version of the accent, for
 * gradients and the "hot" highlight. 18 % toward the light or the dark.
 */
export function shiftAccent(hex: string, theme: 'dark' | 'light', amount = 0.18): string {
  const normal = normalizeHex(hex);
  if (!normal) return theme === 'dark' ? '#ff6647' : '#c92a12';
  const target = theme === 'dark' ? 255 : 0;
  const mix = (value: number) => value + (target - value) * amount;
  return toHex(mix(channel(normal, 0)), mix(channel(normal, 1)), mix(channel(normal, 2)));
}

const SURFACE = { dark: '#111318', light: '#ffffff' } as const;

function luminance(hex: string): number {
  const linear = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const normal = normalizeHex(hex) ?? '#000000';
  return (
    0.2126 * linear(channel(normal, 0)) +
    0.7152 * linear(channel(normal, 1)) +
    0.0722 * linear(channel(normal, 2))
  );
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  const [high, low] = x > y ? [x, y] : [y, x];
  return (high + 0.05) / (low + 0.05);
}

/** Black or white, whichever reads better on the painted colour. */
export function readableOnAccent(hex: string): string {
  const normal = normalizeHex(hex);
  if (!normal) return '#0b0b0c';
  return contrast(normal, '#ffffff') > contrast(normal, '#0b0b0c') ? '#ffffff' : '#0b0b0c';
}

/**
 * A version of the picked colour that works as *text* on the current surface:
 * lightened over the dark surface, deepened on white, until it clears 4.5:1.
 * Presets keep using their own accent, so the default look does not move.
 */
export function readableAccentText(hex: string, theme: 'dark' | 'light'): string {
  const normal = normalizeHex(hex);
  if (!normal) return theme === 'dark' ? '#ff6647' : '#c92a12';
  const surface = SURFACE[theme];
  let best = normal;
  for (let step = 1; step <= 9; step += 1) {
    const candidate = shiftAccent(normal, theme, step * 0.1);
    if (contrast(candidate, surface) >= 4.5) return candidate;
    best = candidate;
  }
  return best;
}

export function isTextScale(value: unknown): value is TextScale {
  return value === 'small' || value === 'normal' || value === 'large';
}

export function isDensity(value: unknown): value is Density {
  return value === 'comfortable' || value === 'compact';
}

export function isContrast(value: unknown): value is Contrast {
  return value === 'normal' || value === 'high';
}

export function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light' || value === 'system';
}

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

/** Keeps a saved timer inside the same limits the setup screen offers. */
export function sanitizeTimer(value: unknown): TimerDefaults {
  const raw = (value ?? {}) as Partial<TimerDefaults>;
  return {
    rounds: clamp(raw.rounds, 1, 20, DEFAULT_TIMER.rounds),
    workSec: clamp(raw.workSec, 30, 600, DEFAULT_TIMER.workSec),
    restSec: clamp(raw.restSec, 0, 300, DEFAULT_TIMER.restSec),
  };
}

/** Only ids the app knows survive, and the order is always the app's own. */
export function sanitizeHomeCards(value: unknown): HomeCard[] {
  if (!Array.isArray(value)) return [...HOME_CARDS];
  const kept = new Set(value.filter((item): item is HomeCard => HOME_CARDS.includes(item as HomeCard)));
  return HOME_CARDS.filter((card) => kept.has(card));
}

/* ── Applying the appearance ────────────────────────────────────────────── */
/* Kept here, away from React, so the whole chain can be exercised in a test:
   the datasets, the accent variables and the browser chrome colour. */

export interface AppearanceValues {
  theme: Theme;
  accent?: string;
  accentHex?: string;
  textScale?: TextScale;
  density?: Density;
  contrast?: Contrast;
  chatStyle?: string;
  chatTextSize?: string;
  motion?: string;
}

/** The bits of `document.documentElement` this touches. */
export interface AppearanceRoot {
  dataset: Record<string, string | undefined>;
  style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): void;
  };
}

export interface MetaTag {
  setAttribute(name: string, value: string): void;
}

/** What the browser paints its own chrome with, per resolved theme. */
export const THEME_COLOR = { dark: '#08090b', light: '#f3f3f1' } as const;

/**
 * Writes a saved settings object onto the document. Pure: the same values and
 * the same OS preference always produce the same result, which is what lets the
 * change-event path be tested without a browser.
 */
export function applyAppearance(
  root: AppearanceRoot,
  values: AppearanceValues,
  prefersDark: boolean,
  meta?: MetaTag | null,
): 'dark' | 'light' {
  const resolved = resolveTheme(values.theme, prefersDark);
  const custom = normalizeHex(values.accentHex);

  root.dataset.theme = resolved;
  // A picked colour wins over the preset chip until a preset is chosen again.
  root.dataset.accent = custom ? 'custom' : values.accent ?? 'corner';
  if (custom) {
    root.style.setProperty('--accent-custom', custom);
    root.style.setProperty('--accent-custom-hot', shiftAccent(custom, resolved));
    // The picked colour also has to work as text and under text.
    root.style.setProperty('--accent-custom-text', readableAccentText(custom, resolved));
    // The hero stays dark in both themes, so it needs the light-theme variant.
    root.style.setProperty('--accent-custom-on-dark', readableAccentText(custom, 'dark'));
    root.style.setProperty('--accent-custom-on', readableOnAccent(custom));
  } else {
    root.style.removeProperty('--accent-custom');
    root.style.removeProperty('--accent-custom-hot');
    root.style.removeProperty('--accent-custom-text');
    root.style.removeProperty('--accent-custom-on-dark');
    root.style.removeProperty('--accent-custom-on');
  }
  root.dataset.text = values.textScale ?? 'normal';
  root.dataset.density = values.density ?? 'comfortable';
  root.dataset.contrast = values.contrast ?? 'normal';
  root.dataset.chat = values.chatStyle ?? 'bubbles';
  root.dataset.chatText = values.chatTextSize ?? 'normal';
  root.dataset.motion = values.motion ?? 'full';

  meta?.setAttribute('content', THEME_COLOR[resolved]);
  return resolved;
}

/** Both the media query and the document, as far as the watcher cares. */
interface ListenerSource {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/**
 * Calls `onChange` when the OS flips light/dark and when the app comes back to
 * the foreground — the second one covers a flip that happened while the app was
 * in the background and the event was missed. Returns the cleanup.
 */
export function watchColorScheme(
  scheme: ListenerSource,
  doc: ListenerSource,
  onChange: () => void,
  extra: ListenerSource[] = [],
): () => void {
  const listener = () => onChange();
  scheme.addEventListener('change', listener);
  doc.addEventListener('visibilitychange', listener);
  // Some platforms change the system theme without emitting a change event on
  // the media query, so coming back to the window re-reads it as well.
  for (const source of extra) source.addEventListener('focus', listener);
  return () => {
    scheme.removeEventListener('change', listener);
    doc.removeEventListener('visibilitychange', listener);
    for (const source of extra) source.removeEventListener('focus', listener);
  };
}
