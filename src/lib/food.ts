/**
 * Packaged food by barcode, through OpenFoodFacts. No key, no account: the app
 * asks for one product, maps the numbers it needs and forgets the rest. Results
 * are cached locally so a re-scan works offline.
 */

export interface BarcodeFood {
  code: string;
  name: string;
  /** Grams the numbers below describe (the label's serving, else 100 g). */
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

const CACHE_KEY = 'cornerwork.food-cache.v1';
const CACHE_LIMIT = 60;

export function isValidBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code.trim());
}

const number = (value: unknown): number => {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Maps an OpenFoodFacts v2 product response to a meal-sized portion. */
export function mealFromOpenFoodFacts(payload: unknown, code = ''): BarcodeFood | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as { status?: number; product?: Record<string, unknown> };
  const product = root.product;
  if (!product || typeof product !== 'object') return null;

  const nutriments = (product.nutriments ?? {}) as Record<string, unknown>;
  const name = String(
    product.product_name_nb || product.product_name || product.generic_name || '',
  ).trim();
  if (!name) return null;

  const per100 = {
    kcal: number(nutriments['energy-kcal_100g']),
    protein: number(nutriments.proteins_100g),
    carbs: number(nutriments.carbohydrates_100g),
    fat: number(nutriments.fat_100g),
  };
  if (per100.kcal <= 0) return null;

  const serving = number(product.serving_quantity) || 100;
  const share = serving / 100;
  return {
    code: code || String(product.code ?? ''),
    name: name.slice(0, 80),
    grams: Math.round(serving),
    kcal: Math.round(per100.kcal * share),
    protein: round1(per100.protein * share),
    carbs: round1(per100.carbs * share),
    fat: round1(per100.fat * share),
  };
}

function readCache(): Record<string, BarcodeFood> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, BarcodeFood>) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, BarcodeFood>) {
  try {
    const entries = Object.entries(cache).slice(-CACHE_LIMIT);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* a full storage only costs a re-fetch */
  }
}

/** A cached product, or null. */
export function cachedFood(code: string): BarcodeFood | null {
  return readCache()[code] ?? null;
}

export async function lookupBarcode(code: string): Promise<BarcodeFood | null> {
  const clean = code.trim();
  if (!isValidBarcode(clean)) return null;
  const cached = cachedFood(clean);
  if (cached) return cached;

  const response = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,product_name_nb,generic_name,serving_quantity,nutriments`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) return null;
  const food = mealFromOpenFoodFacts(await response.json(), clean);
  if (food) {
    const cache = readCache();
    cache[clean] = food;
    writeCache(cache);
  }
  return food;
}
