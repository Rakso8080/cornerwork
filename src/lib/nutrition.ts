import type {
  ActivityLevel,
  FavouriteMeal,
  MealEntry,
  NutritionGoal,
  NutritionProfile,
  NutritionSex,
} from '../types.ts';
import { addDays, dayKey } from './format.ts';
import { t } from './i18n.ts';

/** Used when the athlete has not entered a weight yet, so the screen still works. */
export const DEFAULT_WEIGHT_KG = 75;
const DEFAULT_HEIGHT_CM = 178;
const DEFAULT_AGE = 30;

/** How long the food log is kept. Older entries are dropped on load. */
export const MEAL_HISTORY_DAYS = 400;

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  low: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
};

/** Fixed steps rather than a free slider: small enough to hold, big enough to move. */
export const GOAL_DELTA: Record<NutritionGoal, number> = {
  lose: -400,
  maintain: 0,
  gain: 300,
};

export interface NutritionTargets {
  /** Estimated maintenance calories (BMR × activity). */
  maintenance: number;
  /** Daily calorie target after the goal step. */
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** True when weight, height or age is missing and defaults were used. */
  estimated: boolean;
  /** BMR behind the maintenance figure. */
  bmr: number;
}

export interface DayTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  count: number;
}

const round = (n: number) => Math.round(n);

/**
 * Mifflin-St Jeor. Height, age and sex are optional; when one is missing a
 * neutral default is used and the UI marks the target as an estimate.
 */
export function basalMetabolicRate(profile: NutritionProfile, weightKg: number): number {
  const height = profile.heightCm && profile.heightCm > 0 ? profile.heightCm : DEFAULT_HEIGHT_CM;
  const age = profile.age && profile.age > 0 ? profile.age : DEFAULT_AGE;
  const sex: NutritionSex = profile.sex === 'female' ? 'female' : 'male';
  const offset = sex === 'female' ? -161 : 5;
  return 10 * weightKg + 6.25 * height - 5 * age + offset;
}

export function weightFor(profile: NutritionProfile): number {
  return profile.weightKg && profile.weightKg > 0 ? profile.weightKg : DEFAULT_WEIGHT_KG;
}

export function targetsFor(profile: NutritionProfile): NutritionTargets {
  const weight = weightFor(profile);
  const bmr = basalMetabolicRate(profile, weight);
  const maintenance = round(bmr * ACTIVITY_FACTOR[profile.activity]);
  // A floor keeps a very light, very small athlete from being sent below a
  // sustainable intake; the screen says the number is an estimate either way.
  const kcal = Math.max(1200, round(maintenance + GOAL_DELTA[profile.goal]));
  const proteinPerKg = Math.min(2.2, Math.max(1.2, profile.proteinGPerKg || 1.8));
  const protein = round(weight * proteinPerKg);
  const fat = round(Math.max(weight * 0.8, 40));
  const carbs = Math.max(0, round((kcal - protein * 4 - fat * 9) / 4));
  const estimated = !(profile.weightKg && profile.heightCm && profile.age);
  return { maintenance, kcal, protein, carbs, fat, estimated, bmr: round(bmr) };
}

/** Activity level suggested from the training the athlete actually logs. */
export function suggestActivity(sessionsPerWeek: number): ActivityLevel {
  if (sessionsPerWeek >= 6) return 'high';
  if (sessionsPerWeek >= 3) return 'moderate';
  if (sessionsPerWeek >= 1) return 'light';
  return 'low';
}

export function pruneMeals(meals: MealEntry[], now: Date = new Date()): MealEntry[] {
  const oldest = addDays(now, -MEAL_HISTORY_DAYS).getTime();
  return meals
    .filter((meal) => new Date(meal.at).getTime() >= oldest)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function mealsForDay(meals: MealEntry[], date: string = dayKey()): MealEntry[] {
  return meals.filter((meal) => dayKey(meal.at) === date);
}

export function totalsOf(meals: MealEntry[]): DayTotals {
  const total = meals.reduce(
    (sum, meal) => ({
      kcal: sum.kcal + (Number.isFinite(meal.kcal) ? meal.kcal : 0),
      protein: sum.protein + (Number.isFinite(meal.protein) ? meal.protein : 0),
      carbs: sum.carbs + (Number.isFinite(meal.carbs) ? meal.carbs : 0),
      fat: sum.fat + (Number.isFinite(meal.fat) ? meal.fat : 0),
      count: sum.count + 1,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 },
  );
  return {
    kcal: round(total.kcal),
    protein: round(total.protein),
    carbs: round(total.carbs),
    fat: round(total.fat),
    count: total.count,
  };
}

export function dayTotals(meals: MealEntry[], date: string = dayKey()): DayTotals {
  return totalsOf(mealsForDay(meals, date));
}

export interface WeekNutrition {
  /** One row per day, oldest first. */
  days: { date: string; kcal: number; logged: boolean }[];
  /** Average over the days that have a log, so one empty day does not drag it down. */
  averageKcal: number;
  averageProtein: number;
  daysLogged: number;
}

export function weekNutrition(meals: MealEntry[], today: Date = new Date()): WeekNutrition {
  const days: { date: string; kcal: number; logged: boolean }[] = [];
  let kcal = 0;
  let protein = 0;
  let logged = 0;
  for (let i = 6; i >= 0; i -= 1) {
    const date = dayKey(addDays(today, -i));
    const totals = dayTotals(meals, date);
    days.push({ date, kcal: totals.kcal, logged: totals.count > 0 });
    if (totals.count > 0) {
      kcal += totals.kcal;
      protein += totals.protein;
      logged += 1;
    }
  }
  return {
    days,
    averageKcal: logged ? round(kcal / logged) : 0,
    averageProtein: logged ? round(protein / logged) : 0,
    daysLogged: logged,
  };
}

/**
 * Plain-language pointers, no AI needed. Ordered by how much they matter today,
 * and capped at two so the screen never turns into a lecture.
 */
export function mealAdvice(
  totals: DayTotals,
  targets: NutritionTargets,
  hour: number = new Date().getHours(),
): string[] {
  const advice: string[] = [];
  if (totals.count === 0) {
    if (hour >= 15) advice.push(t('Nothing logged yet today. Even a rough entry beats a blank day.'));
    return advice;
  }
  if (totals.protein < targets.protein * 0.8) {
    advice.push(
      t('Protein is at {eaten} of {target} g. Eggs, cottage cheese, skyr, chicken or a shake would close the gap.', {
        eaten: totals.protein,
        target: targets.protein,
      }),
    );
  }
  const left = targets.kcal - totals.kcal;
  if (left < -300) {
    advice.push(
      t('You are {over} kcal over today. Keep the next meal light — soup, salad with chicken, or skip the extras.', {
        over: Math.abs(left),
      }),
    );
  } else if (left > 600 && hour >= 19) {
    advice.push(
      t('Still {left} kcal to go late in the day. A proper meal now beats eating nothing and being starving tomorrow.', {
        left,
      }),
    );
  }
  if (totals.fat < targets.fat * 0.6 && advice.length < 2) {
    advice.push(t('Fat is low. Nuts, olive oil, salmon or avocado make the rest of the day easier to hold.'));
  }
  if (!advice.length) {
    advice.push(t('Right on target today. Keep the next meal roughly the same size.'));
  }
  return advice.slice(0, 2);
}

export function clamp(value: unknown, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(min, n));
}

export interface MealItem {
  name: string;
  grams?: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Keeps only usable food items from an AI answer and clamps every number, so a
 * confused model can never add 90 000 kcal to the day.
 */
export function sanitizeMealItems(raw: unknown): MealItem[] {
  const rawItems = Array.isArray(raw) ? raw : [];
  const items: MealItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : '';
    const kcal = clamp(item.kcal, 0, 3000);
    if (!name || kcal <= 0) continue;
    const grams = clamp(item.grams, 0, 2000);
    items.push({
      name,
      ...(grams > 0 ? { grams: Math.round(grams) } : {}),
      kcal: Math.round(kcal),
      protein: Math.round(clamp(item.protein, 0, 400)),
      carbs: Math.round(clamp(item.carbs, 0, 400)),
      fat: Math.round(clamp(item.fat, 0, 400)),
    });
    if (items.length >= 6) break;
  }
  return items;
}

/* ── Units ──────────────────────────────────────────────────────────────── */
/* Everything is stored in kg and cm; these only convert what is on screen. */

export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/** Weight in the unit the athlete reads, rounded to something typeable. */
export function weightInUnit(kg: number, unit: 'kg' | 'lb'): number {
  return unit === 'lb' ? Math.round(kgToLb(kg)) : Math.round(kg * 10) / 10;
}

/** A number typed in the athlete's unit, back to kg for the profile. */
export function weightFromUnit(value: number, unit: 'kg' | 'lb'): number {
  return unit === 'lb' ? Math.round(lbToKg(value) * 10) / 10 : value;
}

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / 2.54);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}

export function ftInToCm(ft: number, inch: number): number {
  return Math.round((ft * 12 + inch) * 2.54);
}

/* ── Reusable meals ─────────────────────────────────────────────────────── */

const num = (value: unknown, max = 3000): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
};

/** Turns a logged meal into something worth keeping for one-tap reuse. */
export function favouriteFromMeal(meal: MealEntry): FavouriteMeal {
  return {
    id: `fav-${meal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Math.round(meal.kcal)}`,
    name: meal.name.slice(0, 60),
    kcal: Math.round(meal.kcal),
    protein: Math.round(meal.protein),
    carbs: Math.round(meal.carbs),
    fat: Math.round(meal.fat),
    ...(meal.grams ? { grams: Math.round(meal.grams) } : {}),
  };
}

/** A meal entry for now, from a saved favourite. */
export function mealFromFavourite(fav: FavouriteMeal, id: string, at: string): MealEntry {
  return {
    id,
    at,
    name: fav.name,
    ...(fav.grams ? { grams: fav.grams } : {}),
    kcal: fav.kcal,
    protein: fav.protein,
    carbs: fav.carbs,
    fat: fav.fat,
    source: 'quick',
  };
}

export function sanitizeFavourites(value: unknown): FavouriteMeal[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, FavouriteMeal>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<FavouriteMeal>;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
    if (!name) continue;
    const kcal = num(raw.kcal);
    if (kcal <= 0) continue;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : `fav-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Math.round(kcal)}`;
    byId.set(id, {
      id,
      name,
      kcal: Math.round(kcal),
      protein: Math.round(num(raw.protein, 400)),
      carbs: Math.round(num(raw.carbs, 400)),
      fat: Math.round(num(raw.fat, 400)),
      ...(num(raw.grams, 5000) ? { grams: Math.round(num(raw.grams, 5000)) } : {}),
    });
  }
  return [...byId.values()].slice(-40);
}

/** Everything eaten on one earlier day, ready to be copied to today. */
export function mealsFromDay(meals: MealEntry[], date: string): MealEntry[] {
  return mealsForDay(meals, date);
}
