import type { CustomBlock, CustomWorkout, SessionPlan } from '../types.ts';
// Explicit .ts keeps the Node test loader able to follow this module.
import { EXERCISES, exerciseAliases, type Exercise } from '../data/strength.ts';
import { MAX_BLOCKS, MAX_BLOCK_SEC, MAX_ROUNDS, MIN_BLOCK_SEC, MIN_ROUNDS, blankBlock } from './custom.ts';
import { clamp, uid } from './format.ts';

export interface ParsedBlock {
  label: string;
  /** How many rounds of this movement — one per set. */
  sets: number;
  /** Reps as written, e.g. "8–10 each leg". Undefined for timed work. */
  reps?: string;
  /** Work window for one set, in seconds. */
  seconds: number;
  restSec: number;
  exerciseId?: string;
  /** The original line, kept so weight or tempo notes are not lost. */
  hint?: string;
}

export interface ParsedWorkout {
  name: string;
  note?: string;
  blocks: ParsedBlock[];
  source: 'text' | 'ai';
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CANDIDATES: { exercise: Exercise; names: string[] }[] = EXERCISES.map((exercise) => ({
  exercise,
  names: [exercise.name, ...exerciseAliases(exercise)]
    .map(slug)
    .filter((name) => name.length > 2),
}));

/**
 * Find the library movement a pasted name most likely means. Exact names win,
 * then aliases, then shared words ("incline db press" → incline dumbbell press).
 */
function matchExercise(raw: string): Exercise | undefined {
  const query = slug(raw);
  if (!query) return undefined;
  const words = query.split(' ').filter((word) => word.length > 1);
  let best: { exercise: Exercise; score: number } | undefined;

  for (const candidate of CANDIDATES) {
    for (const name of candidate.names) {
      let score = 0;
      if (name === query) {
        score = 100;
      } else if (name.includes(query) || query.includes(name)) {
        const ratio = Math.min(name.length, query.length) / Math.max(name.length, query.length);
        score = 70 + Math.round(ratio * 20);
      } else {
        const nameWords = name.split(' ');
        const shared = words.filter((word) => nameWords.includes(word) && word.length > 2).length;
        if (shared) score = Math.round((shared / Math.max(words.length, nameWords.length)) * 66);
      }
      if (score > (best?.score ?? 0)) best = { exercise: candidate.exercise, score };
    }
  }

  return best && best.score >= 45 ? best.exercise : undefined;
}

const EXERCISE_HEADING = /push.?up|pull.?up|chin.?up|sit.?up|step.?up|warm.?up|finisher/i;

function isHeading(raw: string): boolean {
  const text = raw.trim();
  if (!text) return false;
  const words = text.split(/\s+/);
  if (/\d\s*[x×*]\s*\d/.test(text)) return false;
  if (/[:：]\s*$/.test(text) && words.length <= 6 && !/\d/.test(text)) return true;
  if (/^(day|week)\s*\d+\b/i.test(text) && words.length <= 4) return true;
  if (/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day)?\b/i.test(text) && words.length <= 4) return true;
  // Persian day and section headings: "روز اول", "هفته ۲", "جلسه سوم".
  if (/^(?:روز|هفته|جلسه|تمرین|بخش|هفتهٔ)/.test(text) && words.length <= 4) return true;
  if (words.length > 4) return false;
  if (EXERCISE_HEADING.test(text)) return false;
  if (/\b(day|session|workout)\b/i.test(text)) return true;
  if (words.length === 1 && /^(push|pull|legs?|upper|lower|chest|back|shoulders?|arms?|core)$/i.test(text)) return true;
  if (/^(push|pull|upper|lower|full body|chest|back|shoulders?|arms?|legs?|core|accessor)/i.test(text) && words.length <= 3) {
    return !matchExercise(text);
  }
  return false;
}

function cleanHeading(raw: string): string {
  return raw
    .replace(/^[-•*·–—]\s*/, '')
    .replace(/[:：]\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 40);
}

function parseRest(text: string): { restSec?: number; rest: string } {
  const patterns = [
    /(?:rest(?:ing)?\s*(?:for\s*)?|after\s*(?:each\s*set\s*)?)(\d{1,3})\s*(minutes|mins|min|seconds|secs|sec|m|s)?\b/i,
    /(\d{1,3})\s*(minutes|mins|min|seconds|secs|sec|m|s)\s*(?:rest|between\s*sets|of\s*rest)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1]);
    const unit = (match[2] ?? 's').toLowerCase();
    if (!Number.isFinite(value) || value <= 0) continue;
    const seconds = unit.startsWith('m') ? value * 60 : value;
    return { restSec: clamp(Math.round(seconds), 0, 300), rest: match[0] };
  }
  return { rest: '' };
}

function parseTimed(text: string): { seconds?: number; timed: string } {
  const match = text.match(/(\d{1,3}(?:\.\d)?)\s*(minutes|mins|min|seconds|secs|sec|m|s)\b/i);
  if (!match) return { timed: '' };
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(value) || value <= 0) return { timed: '' };
  return { seconds: Math.round(unit.startsWith('m') ? value * 60 : value), timed: match[0] };
}

interface SetReps {
  sets?: number;
  reps?: string;
  matched: string[];
}

function parseSetsReps(text: string): SetReps {
  const matched: string[] = [];
  const range = (low: string, high?: string) => (high ? `${low}–${high}` : low);

  const pair = text.match(/(\d{1,2})\s*[x×*]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/i);
  if (pair) {
    matched.push(pair[0]);
    return { sets: Number(pair[1]), reps: range(pair[2], pair[3]), matched };
  }

  const setsOf = text.match(/(\d{1,2})\s*sets?\s*(?:of\s*|x\s*|×\s*)?(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/i);
  if (setsOf) {
    matched.push(setsOf[0]);
    return { sets: Number(setsOf[1]), reps: range(setsOf[2], setsOf[3]), matched };
  }

  const setsOnly = text.match(/(\d{1,2})\s*(?:sets?|rounds?)\b/i);
  const repsOnly = text.match(/(\d{1,3})\s*(?:reps?|repetitions?)\b/i);

  if (/\bamrap\b/i.test(text)) {
    matched.push(setsOnly?.[0] ?? 'AMRAP');
    if (setsOnly) matched.push(setsOnly[0]);
    return { sets: setsOnly ? Number(setsOnly[1]) : 3, reps: 'AMRAP', matched: matched.filter(Boolean) };
  }

  if (setsOnly || repsOnly) {
    if (setsOnly) matched.push(setsOnly[0]);
    if (repsOnly) matched.push(repsOnly[0]);
    return {
      sets: setsOnly ? Number(setsOnly[1]) : undefined,
      reps: repsOnly ? repsOnly[1] : undefined,
      matched,
    };
  }

  return { matched };
}

function cleanLabel(text: string): string {
  return text
    .replace(/\b\d{1,2}\s*sets?\s*(?:of\s*|x\s*|×\s*)?\d{1,3}(?:\s*[-–]\s*\d{1,3})?/gi, ' ')
    .replace(/(\d{1,2})\s*[x×*]\s*(\d{1,3})(?:\s*[-–]\s*\d{1,3})?/gi, ' ')
    .replace(/\b\d{1,2}\s*(?:sets?|rounds?)\b/gi, ' ')
    .replace(/\b\d{1,3}\s*(?:reps?|repetitions?)\b/gi, ' ')
    .replace(/\beach\s+(?:side|leg|arm)\b/gi, ' ')
    .replace(/\b(?:amrap|of|per|reps?|repetitions?)\b/gi, ' ')
    .replace(/\b\d{1,4}\s*(?:kg|lbs?|lb)\b/gi, ' ')
    .replace(/\b\d{1,3}(?:\.\d)?\s*(?:s|sec|secs|seconds|m|min|mins|minutes)\b/gi, ' ')
    .replace(/\b(?:s|sec|secs|seconds|m|min|mins|minutes|rest|resting)\b/gi, ' ')
    .replace(/@.*$/, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/[–—-]\s*$/, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:–—,.]+|[\s:–—,.]+$/g, '')
    .trim();
}

function parseLine(raw: string): ParsedBlock | null {
  let text = raw
    .replace(/^[-•*·–—]\s*/, '')
    .replace(/^\d{1,2}[.)]\s+/, '')
    .trim();
  if (!text) return null;

  let cells: string[] = [];
  if (/[|\t;]/.test(text)) {
    cells = text
      .split(/\s*[|\t;]\s*/)
      .map((cell) => cell.trim())
      .filter(Boolean);
    if (cells.length > 1) text = cells.shift() ?? text;
  }

  const original = text.replace(/\s{2,}/g, ' ').slice(0, 70);
  const { restSec, rest } = parseRest(text);
  if (rest) text = text.replace(rest, ' ');

  const cellNumbers = cells
    .map((cell) => Number(cell.replace(/[^0-9.]/g, '')))
    .filter((value) => Number.isFinite(value) && value > 0);

  // "4x20m" is four sets over twenty metres, not twenty minutes.
  const metres = /\b\d{1,2}\s*[x×]\s*\d{1,3}\s*m\b/i.test(original);
  const { seconds: timedSeconds } = parseTimed(text);

  let { sets, reps } = parseSetsReps(text);
  let timedSec = metres ? undefined : timedSeconds;
  const restFromCells = restSec ?? (cellNumbers.length >= 3 ? cellNumbers[2] : undefined);

  if (cellNumbers.length >= 2 && sets === undefined) {
    sets = cellNumbers[0];
    if (timedSec === undefined) reps = String(cellNumbers[1]);
    if (timedSec === undefined && cellNumbers[1] > 40) {
      timedSec = cellNumbers[1];
      reps = undefined;
    }
  }

  if (/\beach\s*(side|leg|arm)\b/i.test(original)) {
    reps = reps ? `${reps} each side` : 'each side';
  }

  const cleaned = cleanLabel(text);
  // A line that only carries a rest instruction is not an exercise.
  if (!cleaned || /^(between sets|between rounds|rest|after each set|after each round|superset)$/i.test(cleaned)) {
    return null;
  }

  const label = cleaned;
  const exercise = matchExercise(label);
  // A sentence is prose, not an exercise line. Skipping only sentence-like
  // lines lets an unknown movement name through while keeping a pasted
  // paragraph from turning into one meaningless block.
  if (!exercise && (label.split(/\s+/).length > 6 || /[.!?]\s/.test(raw))) return null;

  const repsNumber = reps ? Number(reps.match(/\d{1,3}/)?.[0] ?? 0) : 0;
  let rawSeconds: number;
  if (timedSec !== undefined) {
    rawSeconds = timedSec;
  } else if (repsNumber > 0) {
    rawSeconds = clamp(repsNumber * 4 + 12, 20, 120);
  } else if (exercise) {
    rawSeconds = exercise.workSec;
  } else {
    rawSeconds = 45;
  }
  rawSeconds = Math.max(MIN_BLOCK_SEC, Math.round(rawSeconds));

  let rounds = clamp(
    Math.round(sets ?? (timedSec !== undefined ? 1 : exercise?.sets ?? 3)),
    MIN_ROUNDS,
    MAX_ROUNDS,
  );

  // A 20-minute treadmill block would exceed one timer block, so split the
  // effort across rounds instead of clamping it and losing the duration.
  const totalSeconds = rawSeconds * rounds;
  let seconds: number;
  if (totalSeconds > MAX_BLOCK_SEC) {
    rounds = clamp(Math.ceil(totalSeconds / MAX_BLOCK_SEC), MIN_ROUNDS, MAX_ROUNDS);
    seconds = clamp(Math.round(totalSeconds / rounds), MIN_BLOCK_SEC, MAX_BLOCK_SEC);
  } else {
    seconds = clamp(rawSeconds, MIN_BLOCK_SEC, MAX_BLOCK_SEC);
  }

  const restValue = clamp(
    Math.round(restFromCells ?? (timedSec !== undefined ? 30 : exercise ? Math.min(180, exercise.restSec) : 60)),
    0,
    300,
  );

  return {
    label: label.slice(0, 28),
    sets: rounds,
    reps: timedSec !== undefined ? undefined : reps,
    seconds,
    restSec: restValue,
    exerciseId: exercise?.id,
    hint: original !== label ? original.slice(0, 60) : undefined,
  };
}

function parsedBlockKey(block: ParsedBlock): string {
  return [block.label.trim().toLowerCase(), block.sets, block.reps ?? '', block.seconds, block.restSec].join('|');
}

/**
 * One workout per name, with repeated exercises dropped. A model (or a pasted
 * list) can return the same block several times, or the same session six
 * times under different names; saving that unchanged left six copies in My
 * workouts instead of one complete session.
 */
export function mergeParsedWorkouts(workouts: ParsedWorkout[]): ParsedWorkout[] {
  const merged: ParsedWorkout[] = [];
  const byName = new Map<string, ParsedWorkout>();

  for (const workout of workouts) {
    const name = workout.name.trim() || 'Pasted workout';
    let target = byName.get(name.toLowerCase());
    if (!target) {
      target = { ...workout, name, blocks: [] };
      byName.set(name.toLowerCase(), target);
      merged.push(target);
    }
    for (const block of workout.blocks) {
      if (target.blocks.length >= MAX_BLOCKS) break;
      const signature = parsedBlockKey(block);
      if (target.blocks.some((existing) => parsedBlockKey(existing) === signature)) continue;
      target.blocks.push(block);
    }
  }

  const seen = new Set<string>();
  return merged.filter((workout) => {
    if (!workout.blocks.length) return false;
    const signature = workout.blocks.map(parsedBlockKey).join('||');
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}

/**
 * Persian and Arabic-Indic digits, plus the words a Persian athlete actually
 * types, rewritten into the tokens the reader below already understands. The
 * reader was written against Latin text, so this is where it learns Persian:
 * "۴ ست ۱۲ تکرار، استراحت ۹۰ ثانیه" becomes "4 sets 12 reps, rest 90 s".
 */
export function normalizePlanText(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\u066B/g, '.') // Arabic decimal separator
    .replace(/\u066C/g, ',')
    .replace(/\u060C/g, ',')
    .replace(/\u066D|\u066A/g, '*')
    .replace(/\u0640/g, '') // tatweel, which some keyboards insert
    .replace(/\u200f|\u200e|\u061c/g, '') // direction marks inside pasted text
    .replace(/\u0627\u0633\u062a\u0631\u0627\u062d\u062a/g, 'rest')
    .replace(/\u062a\u06a9\u0631\u0627\u0631/g, 'reps')
    .replace(/(?<![\u0600-\u06FF])ست(?:\u200cها)?(?![\u0600-\u06FF])/g, 'sets')
    .replace(/\u062b\u0627\u0646\u06cc\u0647/g, 's')
    .replace(/\u062f\u0642\u06cc\u0642\u0647/g, 'min')
    .replace(/\u0647\u0631\s+\u067e\u0627/g, 'each leg')
    .replace(/\u0647\u0631\s+\u0637\u0631\u0641/g, 'each side')
    .replace(/(?<![\u0600-\u06FF])دوره?(?![\u0600-\u06FF])/g, 'rounds');
}

/** Read a pasted plan into one workout per detected day or section. */
export function parsePlanText(input: string): ParsedWorkout[] {
  const source = normalizePlanText(input);
  const groups: { name: string; blocks: ParsedBlock[] }[] = [];
  let current: { name: string; blocks: ParsedBlock[] } = { name: '', blocks: [] };

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (isHeading(line)) {
      if (current.blocks.length) groups.push(current);
      current = { name: cleanHeading(line), blocks: [] };
      continue;
    }
    const block = parseLine(line);
    if (block && current.blocks.length < MAX_BLOCKS) current.blocks.push(block);
  }
  if (current.blocks.length) groups.push(current);

  return groups.map((group, index) => ({
    name: group.name || (groups.length > 1 ? `Session ${index + 1}` : 'Pasted workout'),
    blocks: group.blocks.slice(0, MAX_BLOCKS),
    source: 'text' as const,
  }));
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 80) : '';
}

function positive(value: unknown): number | undefined {
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

function blockFromAi(entry: unknown): ParsedBlock | null {
  if (typeof entry === 'string') return parseLine(entry);
  if (!entry || typeof entry !== 'object') return null;

  const raw = entry as Record<string, unknown>;
  const label = text(raw.exercise) || text(raw.name) || text(raw.label);
  if (!label) return null;

  const exercise = matchExercise(label);
  const repsRaw = raw.reps;
  const reps = typeof repsRaw === 'number' ? String(Math.round(repsRaw)) : text(repsRaw) || undefined;
  const repsNumber = reps ? Number(reps.match(/\d{1,3}/)?.[0] ?? 0) : 0;

  let rawSeconds =
    positive(raw.seconds) ??
    positive(raw.workSec) ??
    (repsNumber > 0 ? clamp(repsNumber * 4 + 12, 20, 120) : exercise?.workSec) ??
    45;
  rawSeconds = Math.max(MIN_BLOCK_SEC, Math.round(rawSeconds));

  let rounds = clamp(
    Math.round(positive(raw.sets) ?? positive(raw.rounds) ?? exercise?.sets ?? 3),
    MIN_ROUNDS,
    MAX_ROUNDS,
  );
  const total = rawSeconds * rounds;
  let seconds: number;
  if (total > MAX_BLOCK_SEC) {
    rounds = clamp(Math.ceil(total / MAX_BLOCK_SEC), MIN_ROUNDS, MAX_ROUNDS);
    seconds = clamp(Math.round(total / rounds), MIN_BLOCK_SEC, MAX_BLOCK_SEC);
  } else {
    seconds = clamp(rawSeconds, MIN_BLOCK_SEC, MAX_BLOCK_SEC);
  }

  return {
    label: label.replace(/\s{2,}/g, ' ').slice(0, 28),
    sets: rounds,
    reps,
    seconds,
    restSec: clamp(Math.round(positive(raw.restSec) ?? positive(raw.rest) ?? exercise?.restSec ?? 60), 0, 300),
    exerciseId: exercise?.id,
    hint: text(raw.hint) || undefined,
  };
}

/**
 * Every AI answer passes through here, whatever the model returned. Blocks
 * that cannot be understood are dropped; a plan with none is rejected.
 */
export function workoutsFromAi(payload: unknown): ParsedWorkout[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const list = Array.isArray(root.workouts) ? root.workouts : [root];
  const workouts: ParsedWorkout[] = [];

  for (const item of list.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const entries = Array.isArray(raw.blocks)
      ? raw.blocks
      : Array.isArray(raw.exercises)
        ? raw.exercises
        : [];
    const blocks: ParsedBlock[] = [];
    for (const entry of entries.slice(0, MAX_BLOCKS)) {
      const block = blockFromAi(entry);
      if (block) blocks.push(block);
    }
    if (!blocks.length) continue;
    workouts.push({
      name: text(raw.name) || `AI session ${workouts.length + 1}`,
      note: text(raw.note) || undefined,
      blocks,
      source: 'ai',
    });
  }

  return workouts;
}

export function parsedToWorkout(parsed: ParsedWorkout): CustomWorkout {
  const now = new Date().toISOString();
  const blocks: CustomBlock[] = parsed.blocks.slice(0, MAX_BLOCKS).map((block) => {
    const base = blankBlock(block.label, block.seconds, block.sets, block.restSec);
    return {
      ...base,
      ...(block.reps ? { reps: block.reps.slice(0, 16) } : {}),
      ...(block.exerciseId ? { exerciseId: block.exerciseId } : {}),
      ...(block.hint ? { hint: block.hint } : {}),
    };
  });
  return {
    id: uid('custom'),
    name: (parsed.name || 'Pasted workout').slice(0, 40),
    note: (parsed.note ?? `Imported from pasted text · ${blocks.length} exercises`).slice(0, 120),
    blocks: blocks.length ? blocks : [blankBlock('Exercise', 120, 3, 30)],
    createdAt: now,
    updatedAt: now,
  };
}

/** Strength plans should appear as strength work in Progress, not conditioning. */
export function planTypeFor(parsed: ParsedWorkout): SessionPlan['type'] {
  const setBased = parsed.blocks.filter((block) => block.exerciseId || block.reps).length;
  return setBased * 2 >= parsed.blocks.length ? 'strength' : 'conditioning';
}

