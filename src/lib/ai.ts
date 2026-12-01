import type { Equipment, Lang, Level } from '../types.ts';
import { EQUIPMENT_LABELS } from '../data/strength.ts';
import { t } from './i18n.ts';
import { workoutsFromAi, type ParsedWorkout } from './parse-plan.ts';
import { sanitizeMealItems, type MealItem } from './nutrition.ts';
import { AI_DAILY_CAP, aiCallsLeft, consumeAiCall, rollUsage, type AiUsage } from './quota.ts';

/**
 * The key lives in its own browser key, never in the app state, so it is not
 * included in exports, backups or anything shared through Circle.
 */
const STORAGE_KEY = 'cornerwork.ai.v1';
const USAGE_KEY = 'cornerwork.ai-usage.v1';

function readUsage(): AiUsage | null {
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    return raw ? (JSON.parse(raw) as AiUsage) : null;
  } catch {
    return null;
  }
}

function writeUsage(usage: AiUsage) {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
  } catch {
    /* the counter is a courtesy, not a lock */
  }
}

/** Calls left today on the saved key. */
export function aiUsageLeft(): number {
  return aiCallsLeft(readUsage());
}

export function aiUsageToday(): AiUsage {
  return rollUsage(readUsage());
}

function recordAiCall() {
  writeUsage(consumeAiCall(readUsage()));
}

export const AI_DEFAULT_BASE = 'https://api.z.ai/api/paas/v4';
export const AI_DEFAULT_MODEL = 'glm-4.5-flash';

export interface AiSettings {
  baseUrl: string;
  model: string;
  /** Optional model that can read images; falls back to `model` when empty. */
  visionModel?: string;
  key: string;
}

export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type ChatContent = string | ChatPart[];

export interface AiContext {
  level: Level;
  equipment: Equipment[];
  goal: string;
  limitations: string;
  minutes: number;
}

export function getAiSettings(): AiSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    if (!parsed || typeof parsed.key !== 'string' || !parsed.key.trim()) return null;
    return {
      key: parsed.key.trim(),
      baseUrl: (parsed.baseUrl ?? '').trim() || AI_DEFAULT_BASE,
      model: (parsed.model ?? '').trim() || AI_DEFAULT_MODEL,
      visionModel: (parsed.visionModel ?? '').trim(),
    };
  } catch {
    return null;
  }
}

export function saveAiSettings(settings: AiSettings) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        baseUrl: settings.baseUrl.trim() || AI_DEFAULT_BASE,
        model: settings.model.trim() || AI_DEFAULT_MODEL,
        visionModel: (settings.visionModel ?? '').trim(),
        key: settings.key.trim(),
      }),
    );
  } catch {
    /* Storage can be blocked; the caller still sees the in-memory state. */
  }
}

export function clearAiSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function aiConfigured(): boolean {
  return Boolean(getAiSettings());
}

function endpoint(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  return `${base}/chat/completions`;
}

function friendlyError(status: number): string {
  if (status === 401 || status === 403) return t('The AI provider rejected that key. Check it in Profile → AI plan writer.');
  if (status === 402) return t('The AI account is out of credit. Top it up or read the text locally.');
  if (status === 404) return t('That base URL or model was not found. Check both in Profile → AI plan writer.');
  if (status === 429) return t('The AI is rate-limited right now. Wait a moment or read the text locally.');
  if (status >= 500) return t('The AI provider had a server error. Try again, or read the text locally.');
  return t('The AI request failed ({status}). Read the text locally instead.', { status });
}

async function chat(
  settings: AiSettings,
  messages: { role: 'system' | 'user'; content: ChatContent }[],
  options: { json?: boolean; maxTokens?: number; timeoutMs?: number; model?: string } = {},
): Promise<string> {
  // One ceiling per day for the owner's own key, checked before the call.
  if (aiUsageLeft() <= 0) {
    throw new Error(
      t('Daily limit reached: {count} AI calls. The counter resets after midnight.', { count: AI_DAILY_CAP }),
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  try {
    const response = await fetch(endpoint(settings.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.key}`,
      },
      body: JSON.stringify({
        model: options.model || settings.model,
        messages,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 1600,
        ...(options.json ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) throw new Error(friendlyError(response.status));

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    recordAiCall();
    if (!content || !content.trim()) throw new Error(t('The AI returned an empty answer. Try again.'));
    return content;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(t('The AI took too long to answer. Try a shorter description, or read the text locally.'));
    }
    if (error instanceof TypeError) {
      throw new Error(
        t('Could not reach the AI. Check the base URL and key, and whether the provider allows requests from a browser (CORS).'),
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function readJson(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error(t('The AI answer was not valid JSON. Try again, or read the text locally.'));
  }
}

const SYSTEM_PROMPT = [
  'You write gym sessions for one athlete and return JSON only, no markdown, no commentary.',
  'Schema:',
  '{"workouts":[{"name":"Push day","note":"optional one line","blocks":[{"exercise":"Bench press","sets":4,"reps":"6","seconds":45,"restSec":120}]}]}',
  'Rules:',
  '- 1 to 4 workouts. Each has 3 to 10 blocks.',
  '- Use only exercises the athlete can do with the listed equipment. Bodyweight is always allowed.',
  '- "sets" is the number of sets, 1 to 20.',
  '- "seconds" is the work window for ONE set: 20 to 120 for rep-based work, or the full duration for timed work such as a treadmill or plank.',
  '- "restSec" is rest between sets, 0 to 300.',
  '- Use normal gym exercise names (bench press, lat pulldown, leg press, Romanian deadlift).',
  '- Respect limitations: never program around pain, and say so in the note instead.',
].join('\n');

/**
 * The one line every model-facing prompt carries, so the answer comes back in
 * the language the athlete is reading the app in. Exported so the Persian
 * request can be asserted in a test instead of trusted in prose.
 */
export function languageInstruction(lang: Lang): string {
  if (lang === 'fa') {
    return 'Answer in Persian (Farsi), in Persian script, written right to left. Keep exercise and food names in Persian where that reads naturally, but keep every JSON key exactly as in the schema.';
  }
  if (lang === 'nb') {
    return 'Answer in Norwegian bokmål, but keep every JSON key exactly as in the schema.';
  }
  return 'Answer in English. Keep every JSON key exactly as in the schema.';
}

/** The exact messages the plan writer sends. Exported for the Persian test. */
export function planRequest(
  input: string,
  context: AiContext,
  lang: Lang,
): { role: 'system' | 'user'; content: string }[] {
  return [
    {
      role: 'system',
      content: [
        SYSTEM_PROMPT,
        `- ${languageInstruction(lang)}`,
        '- The athlete may describe the session in any language, including Persian (Farsi); read the text exactly as written.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: `${describeContext(context)}\n\nConvert this into a session:\n\n${input.trim().slice(0, 6000)}`,
    },
  ];
}

function describeContext(context: AiContext): string {
  const equipment = context.equipment.includes('full-gym')
    ? 'full gym'
    : context.equipment
        .filter((item) => item !== 'none')
        .map((item) => EQUIPMENT_LABELS[item])
        .join(', ') || 'bodyweight only';
  return [
    `Level: ${context.level}`,
    `Goal: ${context.goal || 'general fitness'}`,
    `Equipment: ${equipment}`,
    `Session length: about ${context.minutes} minutes`,
    context.limitations.trim() ? `Limitations: ${context.limitations.trim()}` : 'Limitations: none reported',
  ].join('\n');
}

/** Ask the model for a plan, then validate it with the same rules as the local reader. */
export async function generatePlan(
  input: string,
  context: AiContext,
  lang: Lang = 'en',
): Promise<ParsedWorkout[]> {
  const settings = getAiSettings();
  if (!settings) throw new Error(t('No AI key yet. Add one in Profile → AI plan writer, or read the text locally.'));
  if (!input.trim()) throw new Error(t('Paste some text first.'));

  const content = await chat(settings, planRequest(input, context, lang), { json: true });

  const workouts = workoutsFromAi(readJson(content));
  if (!workouts.length) {
    throw new Error(t('The AI answer had no usable exercises. Try again, or read the text locally.'));
  }
  return workouts;
}

export async function testAi(settings: AiSettings): Promise<string> {
  const started = Date.now();
  await chat(
    settings,
    [
      { role: 'system', content: 'Reply with one word: ready' },
      { role: 'user', content: 'ping' },
    ],
    { maxTokens: 12, timeoutMs: 20000 },
  );
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  return `Connected in ${seconds}s.`;
}

/** Shared entry point for the JSON features (plan writer, food log). */
export async function askJson(
  system: string,
  user: string,
  options: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<unknown> {
  const settings = getAiSettings();
  if (!settings) throw new Error(t('No AI key yet. Add one in Profile → AI.'));
  const content = await chat(
    settings,
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { json: true, ...options },
  );
  return readJson(content);
}

export interface MealEstimate {
  items: MealItem[];
  note?: string;
}

const MEAL_SYSTEM_PROMPT = [
  'You estimate the nutrition of a meal for one athlete and return JSON only, no markdown.',
  'Schema: {"items":[{"name":"Two slices of bread with cheese","grams":120,"kcal":320,"protein":16,"carbs":30,"fat":14}],"note":"optional one line"}',
  'Rules:',
  '- 1 to 6 items. One item per distinct food the person named.',
  '- kcal is for the portion described, not per 100 g. Use realistic portions when none is given.',
  '- protein, carbs and fat are grams for that same portion.',
  '- Keep the food names in the language the person wrote in, short and recognisable.',
  '- If the text is not food at all, return {"items":[],"note":"..."} instead of inventing a meal.',
].join('\n');

/**
 * Turns "two slices with cheese and a glass of milk" into items with macros.
 * Values are clamped so a confused answer can never add 90 000 kcal.
 */
function languageName(lang: Lang): string {
  if (lang === 'nb') return 'Norwegian bokmål';
  if (lang === 'fa') return 'Persian (Farsi)';
  return 'English';
}

export async function estimateMeal(text: string, lang: Lang): Promise<MealEstimate> {
  if (!text.trim()) throw new Error(t('Describe the meal first.'));
  const answer = (await askJson(
    MEAL_SYSTEM_PROMPT,
    `${languageInstruction(lang)}\nMeal: ${text.trim().slice(0, 1200)}`,
    { maxTokens: 700, timeoutMs: 30000 },
  )) as { items?: unknown; note?: unknown };

  const note = typeof answer.note === 'string' ? answer.note.trim().slice(0, 240) : undefined;
  return { items: sanitizeMealItems(answer.items), ...(note ? { note } : {}) };
}


function clampNumber(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(min, n));
}

export interface MealIdea {
  title: string;
  kcal: number;
  protein: number;
}

/** Two or three meal ideas that fit what is left in the day. */
export async function suggestMeals(
  context: { leftKcal: number; leftProtein: number; goal: 'lose' | 'maintain' | 'gain'; lang: Lang },
): Promise<MealIdea[]> {
  const answer = (await askJson(
    [
      'You suggest simple meals for one athlete and return JSON only, no markdown.',
      'Schema: {"ideas":[{"title":"Chicken wrap","kcal":420,"protein":35}]}',
      'Rules: - 2 or 3 ideas. - Short titles, ordinary ingredients, no supplements. - Respect the calories left in the day.',
    ].join('\n'),
    [
      languageInstruction(context.lang),
      `Goal: ${context.goal}`,
      `Calories left today: ${Math.max(0, Math.round(context.leftKcal))}`,
      `Protein still needed: ${Math.max(0, Math.round(context.leftProtein))} g`,
    ].join('\n'),
    { maxTokens: 500, timeoutMs: 30000 },
  )) as { ideas?: unknown };

  const raw = Array.isArray(answer.ideas) ? answer.ideas : [];
  const ideas: MealIdea[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const idea = entry as Record<string, unknown>;
    const title = typeof idea.title === 'string' ? idea.title.trim().slice(0, 120) : '';
    if (!title) continue;
    ideas.push({
      title,
      kcal: Math.round(clampNumber(idea.kcal, 0, 2000)),
      protein: Math.round(clampNumber(idea.protein, 0, 200)),
    });
    if (ideas.length >= 3) break;
  }
  return ideas;
}

/** The model a photo request should use: the vision model when set, else the main one. */
export function visionModelFor(settings: AiSettings): string {
  const vision = (settings.visionModel ?? '').trim();
  return vision || settings.model;
}

const PHOTO_SYSTEM_PROMPT = [
  'You look at one photo of a meal and estimate its nutrition. Return JSON only, no markdown.',
  'Schema: {"items":[{"name":"Two slices of bread with cheese","grams":120,"kcal":320,"protein":16,"carbs":30,"fat":14}],"note":"optional one line"}',
  'Rules:',
  '- One item per distinct food you can actually see. Do not invent food that is not in the picture.',
  '- Estimate the portion from the plate, bowl, hand or packaging in the photo. Use realistic servings.',
  '- kcal is for the portion shown, not per 100 g. protein, carbs and fat are grams for the same portion.',
  '- Keep names short and recognisable. If the picture shows no food at all, return {"items":[],"note":"..."}.',
].join('\n');

/**
 * Reads a meal photo into items with macros. The photo is a resized data URL,
 * so it travels in the request body and is never stored anywhere else.
 */
export async function estimateMealPhoto(
  image: string,
  lang: Lang,
  hint = '',
): Promise<MealEstimate> {
  const settings = getAiSettings();
  if (!settings) throw new Error(t('No AI key yet. Add one in Profile → AI.'));
  if (!image.startsWith('data:image/')) throw new Error(t('Choose a photo first.'));

  const prompt = [
    languageInstruction(lang),
    hint.trim() ? `What the athlete says about the plate: ${hint.trim().slice(0, 300)}` : '',
    'Estimate the meal in this photo.',
  ]
    .filter(Boolean)
    .join('\n');

  let content: string;
  try {
    content = await chat(
      settings,
      [
        { role: 'system', content: PHOTO_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: image } },
          ],
        },
      ],
      { json: true, maxTokens: 800, timeoutMs: 45000, model: visionModelFor(settings) },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : t('The AI request failed.');
    // A photo needs a model that accepts images; say so instead of leaving a
    // bare "400" for the user to decode.
    if (/\b(400|404|415|422)\b/.test(message) || /not found/i.test(message)) {
      throw new Error(
        t('{message} Photo analysis also needs a model that can read images — set a vision model in Profile → AI, for example glm-4.5v or gemini-2.5-flash.', { message }),
      );
    }
    throw error;
  }

  const answer = readJson(content) as { items?: unknown; note?: unknown };
  const note = typeof answer.note === 'string' ? answer.note.trim().slice(0, 240) : undefined;
  return { items: sanitizeMealItems(answer.items), ...(note ? { note } : {}) };
}
