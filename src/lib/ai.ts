import type { Equipment, Level } from '../types';
import { EQUIPMENT_LABELS } from '../data/strength';
import { workoutsFromAi, type ParsedWorkout } from './parse-plan';

/**
 * The key lives in its own browser key, never in the app state, so it is not
 * included in exports, backups or anything shared through Circle.
 */
const STORAGE_KEY = 'cornerwork.ai.v1';

export const AI_DEFAULT_BASE = 'https://api.z.ai/api/paas/v4';
export const AI_DEFAULT_MODEL = 'glm-4.5-flash';

export interface AiSettings {
  baseUrl: string;
  model: string;
  key: string;
}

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
  if (status === 401 || status === 403) return 'The AI provider rejected that key. Check it in Profile → AI plan writer.';
  if (status === 402) return 'The AI account is out of credit. Top it up or read the text locally.';
  if (status === 404) return 'That base URL or model was not found. Check both in Profile → AI plan writer.';
  if (status === 429) return 'The AI is rate-limited right now. Wait a moment or read the text locally.';
  if (status >= 500) return 'The AI provider had a server error. Try again, or read the text locally.';
  return `The AI request failed (${status}). Read the text locally instead.`;
}

async function chat(
  settings: AiSettings,
  messages: { role: 'system' | 'user'; content: string }[],
  options: { json?: boolean; maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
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
        model: settings.model,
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
    if (!content || !content.trim()) throw new Error('The AI returned an empty answer. Try again.');
    return content;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The AI took too long to answer. Try a shorter description, or read the text locally.');
    }
    if (error instanceof TypeError) {
      throw new Error(
        'Could not reach the AI. Check the base URL and key, and whether the provider allows requests from a browser (CORS).',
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
    throw new Error('The AI answer was not valid JSON. Try again, or read the text locally.');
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
export async function generatePlan(input: string, context: AiContext): Promise<ParsedWorkout[]> {
  const settings = getAiSettings();
  if (!settings) throw new Error('No AI key yet. Add one in Profile → AI plan writer, or read the text locally.');
  if (!input.trim()) throw new Error('Paste some text first.');

  const content = await chat(
    settings,
    [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `${describeContext(context)}\n\nConvert this into a session:\n\n${input.trim().slice(0, 6000)}`,
      },
    ],
    { json: true },
  );

  const workouts = workoutsFromAi(readJson(content));
  if (!workouts.length) {
    throw new Error('The AI answer had no usable exercises. Try again, or read the text locally.');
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
