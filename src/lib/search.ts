/**
 * Text folding for search. Persian typists mix Arabic and Persian forms of the
 * same letter (ي/ی, ك/ک), add ZWNJ inside words and type Persian or Arabic
 * digits, so a plain toLowerCase().includes() finds nothing. Everything the app
 * searches goes through here so "kick" and "کیک" behave like the same word.
 */

const LETTERS: Record<string, string> = {
  '\u064A': '\u06CC', // Arabic yeh → Persian yeh
  '\u0649': '\u06CC', // alef maksura → Persian yeh
  '\u0643': '\u06A9', // Arabic kaf → Persian keheh
  '\u0622': '\u0627', // alef with madda → alef
  '\u0623': '\u0627', // alef with hamza above → alef
  '\u0625': '\u0627', // alef with hamza below → alef
  '\u0629': '\u0647', // teh marbuta → heh
  '\u06C0': '\u0647', // heh with yeh above → heh
  '\u0624': '\u0648', // waw with hamza → waw
  '\u0626': '\u06CC', // yeh with hamza → Persian yeh
};

export function foldText(value: string): string {
  return value
    .normalize('NFKC')
    // Harakat and other marks carry no meaning for a search.
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    // ZWNJ, ZWJ and the invisible direction marks: "می‌روم" and "میروم" match.
    .replace(/[\u200B-\u200F\u061C\uFEFF]/g, '')
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06CC\u064A\u0649]/g, '\u06CC')
    .replace(/[\u06A9\u0643]/g, '\u06A9')
    .replace(/[\u0622\u0623\u0625]/g, '\u0627')
    .replace(/[\u0629\u06C0]/g, '\u0647')
    .replace(/[\u0624]/g, '\u0648')
    .replace(/[\u0626]/g, '\u06CC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True when `haystack` contains `needle`, folded for Persian and Arabic input. */
export function matchesText(haystack: string | undefined, needle: string): boolean {
  const folded = foldText(needle);
  if (!folded) return true;
  if (!haystack) return false;
  return foldText(haystack).includes(folded);
}
