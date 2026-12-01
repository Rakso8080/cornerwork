import { useSyncExternalStore } from 'react';
import type { Lang } from '../types.ts';
// Explicit .ts keeps the Node test loader able to follow this module.
import { NB } from './i18n-nb.ts';
import { FA } from './i18n-fa.ts';

export type Phrase = keyof typeof NB;

/** Every dictionary; a missing key falls back to the English source text. */
const TABLES: Record<Lang, Partial<Record<Phrase, string>>> = { en: {}, nb: NB, fa: FA };
export type Vars = Record<string, string | number>;

/** English is the source text; Norwegian and Persian are translations. */
const LANGUAGES: Lang[] = ['en', 'nb', 'fa'];

/** The language picker, in the order it is shown. */
export const LANG_OPTIONS: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'nb', label: 'Norsk' },
  { value: 'fa', label: 'فارسی' },
];

/** Persian is written right to left. */
export function isRtl(lang: Lang = current): boolean {
  return lang === 'fa';
}

export function dirFor(lang: Lang = current): 'rtl' | 'ltr' {
  return isRtl(lang) ? 'rtl' : 'ltr';
}

/** Picks the app language from the browser once, for a device with no saved setting. */
export function detectLang(): Lang {
  try {
    const tags = typeof navigator !== 'undefined' ? [navigator.language, ...(navigator.languages ?? [])] : [];
    const list = tags.filter(Boolean).join(',');
    if (/^(fa|per|pes)(-|,|$)/i.test(list)) return 'fa';
    return /^(nb|nn|no)(-|,|$)/i.test(list) ? 'nb' : 'en';
  } catch {
    return 'en';
  }
}

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGUAGES as string[]).includes(value);
}

let current: Lang = detectLang();
const listeners = new Set<() => void>();

/**
 * The store calls this whenever the saved language changes. Every `t()` reads
 * it, so helpers deep in `lib/` translate without threading a language
 * argument through every function.
 */
export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  listeners.forEach((listener) => listener());
}

export function getLang(): Lang {
  return current;
}

/** BCP 47 tag for `toLocaleDateString`, `toLocaleTimeString` and friends. */
export function localeFor(lang: Lang = current): string {
  if (lang === 'nb') return 'nb-NO';
  if (lang === 'fa') return 'fa-IR';
  return 'en-GB';
}

/** The tag handed to `speechSynthesis` so the coach is pronounced right. */
export function speechLang(lang: Lang = current): string {
  if (lang === 'nb') return 'nb-NO';
  if (lang === 'fa') return 'fa-IR';
  return 'en-GB';
}

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

/** Translates one phrase. `Phrase` is a union of the keys of the dictionary. */
export function t(phrase: Phrase, vars?: Vars): string {
  const table = TABLES[current];
  return fill(table[phrase] ?? phrase, vars);
}

/** Same as `t`, for a value that is only known at runtime (e.g. a category name). */
export function tr(phrase: string, vars?: Vars): string {
  const table = TABLES[current] as Record<string, string | undefined>;
  return fill(table[phrase] ?? phrase, vars);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Re-renders a component when the language changes. Screens call
 * `const { t } = useT()` and then use `t('...')` as usual.
 */
export function useT(): { t: typeof t; tr: typeof tr; lang: Lang; locale: string; speech: string } {
  const lang = useSyncExternalStore(subscribe, getLang, () => current);
  return { t, tr, lang, locale: localeFor(lang), speech: speechLang(lang) };
}

/** All translation keys, for the completeness test. */
export function phraseKeys(): Phrase[] {
  return Object.keys(NB) as Phrase[];
}
