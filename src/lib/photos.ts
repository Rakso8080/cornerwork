/**
 * Progress photos are kept in IndexedDB, not localStorage: a handful of JPEGs
 * would fill the training-data quota long before the sessions did. They stay on
 * this device and are deliberately not part of the JSON backup or the cloud
 * backup.
 */
export interface ProgressPhoto {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  dataUrl: string;
  note?: string;
}

const DB_NAME = 'cornerwork-photos';
const STORE = 'photos';
const MEAL_STORE = 'meal-photos';
const DB_VERSION = 2;

function ensureStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
  if (!db.objectStoreNames.contains(MEAL_STORE)) db.createObjectStore(MEAL_STORE, { keyPath: 'mealId' });
}

const NO_STORE = new Error('Photos are not available in this browser.');

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(NO_STORE);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => ensureStores(request.result);
    request.onerror = () => reject(request.error ?? NO_STORE);
    request.onsuccess = () => {
      const db = request.result;
      // An upgrade that was blocked by another tab, or interrupted, can leave the
      // database on the right version without one of the stores. Bump it once and
      // create what is missing instead of failing every photo operation after.
      if (db.objectStoreNames.contains(STORE) && db.objectStoreNames.contains(MEAL_STORE)) {
        resolve(db);
        return;
      }
      const nextVersion = db.version + 1;
      db.close();
      const retry = indexedDB.open(DB_NAME, nextVersion);
      retry.onupgradeneeded = () => ensureStores(retry.result);
      retry.onsuccess = () => resolve(retry.result);
      retry.onerror = () => reject(retry.error ?? NO_STORE);
    };
  });
}

function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
  storeName = STORE,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const request = work(transaction.objectStore(storeName));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('That photo could not be saved.'));
        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error ?? new Error('That photo could not be saved.'));
        };
      }),
  );
}

export async function listPhotos(): Promise<ProgressPhoto[]> {
  const all = await run<ProgressPhoto[]>('readonly', (store) => store.getAll());
  return all
    .filter((photo) => photo && typeof photo.id === 'string' && typeof photo.dataUrl === 'string')
    .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
}

export async function savePhoto(photo: ProgressPhoto): Promise<void> {
  await run('readwrite', (store) => store.put(photo));
}

export async function deletePhoto(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}

/** A file the athlete keeps, because photos never travel in the JSON backup. */
export interface PhotoBackup {
  app: 'cornerwork';
  kind: 'photos';
  version: 1;
  exportedAt: string;
  photos: ProgressPhoto[];
}

export function photoBackupJson(photos: ProgressPhoto[], exportedAt: Date = new Date()): string {
  const backup: PhotoBackup = { app: 'cornerwork', kind: 'photos', version: 1, exportedAt: exportedAt.toISOString(), photos };
  return JSON.stringify(backup);
}

function validPhoto(photo: unknown): photo is ProgressPhoto {
  if (!photo || typeof photo !== 'object') return false;
  const item = photo as Partial<ProgressPhoto>;
  return (
    typeof item.id === 'string' &&
    typeof item.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
    typeof item.dataUrl === 'string' &&
    /^data:image\/(png|jpeg|webp);base64,/i.test(item.dataUrl)
  );
}

type PhotoBackupRead =
  | { ok: true; photos: ProgressPhoto[] }
  | { ok: false; reason: 'empty' | 'invalid' };

/**
 * All or nothing: one bad row means the file is not a CORNERWORK backup, so
 * importing the wrong download cannot scatter junk into the photo store.
 */
function classifyPhotoBackup(text: string): PhotoBackupRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'invalid' };
  const data = parsed as Partial<PhotoBackup>;
  if (data.app !== 'cornerwork' || data.kind !== 'photos' || !Array.isArray(data.photos)) {
    return { ok: false, reason: 'invalid' };
  }
  const entries = data.photos as unknown[];
  if (!entries.length) return { ok: false, reason: 'empty' };
  return entries.every(validPhoto) ? { ok: true, photos: entries as ProgressPhoto[] } : { ok: false, reason: 'invalid' };
}

/** Reads a file written by `photoBackupJson`, or an empty list if it is not one. */
export function readPhotoBackup(text: string): ProgressPhoto[] {
  const read = classifyPhotoBackup(text);
  return read.ok ? read.photos : [];
}

export interface PhotoRestoreResult {
  ok: boolean;
  count: number;
  /** Why a file was refused, so the screen can say "empty" or "not a backup". */
  reason?: 'empty' | 'invalid';
}

/**
 * Writes a backup file into the photo store. Nothing is written unless the whole
 * file validates, so a failed import leaves the existing photos untouched.
 */
export async function importPhotoBackup(
  text: string,
  write: (photo: ProgressPhoto) => Promise<void> = savePhoto,
): Promise<PhotoRestoreResult> {
  const read = classifyPhotoBackup(text);
  if (!read.ok) return { ok: false, count: 0, reason: read.reason };
  for (const photo of read.photos) await write(photo);
  return { ok: true, count: read.photos.length };
}

/**
 * A meal photo the athlete chose to keep, one per logged entry. It lives in the
 * same IndexedDB database as progress photos, so it never bloats the JSON state.
 */
export interface MealPhoto {
  mealId: string;
  dataUrl: string;
  /** ISO timestamp, for ordering and for the photo's own lifetime. */
  at: string;
}

export async function listMealPhotos(): Promise<MealPhoto[]> {
  const all = await run<MealPhoto[]>('readonly', (store) => store.getAll(), MEAL_STORE);
  return all
    .filter((photo) => photo && typeof photo.mealId === 'string' && typeof photo.dataUrl === 'string')
    .sort((a, b) => a.at.localeCompare(b.at));
}

export async function saveMealPhoto(photo: MealPhoto): Promise<void> {
  await run('readwrite', (store) => store.put(photo), MEAL_STORE);
}

export async function deleteMealPhoto(mealId: string): Promise<void> {
  await run('readwrite', (store) => store.delete(mealId), MEAL_STORE);
}

/** Stored meal photos whose entry no longer exists (deleted, or pruned by age). */
export function orphanMealPhotos(photos: { mealId: string }[], mealIds: string[]): string[] {
  const alive = new Set(mealIds);
  return photos.filter((photo) => !alive.has(photo.mealId)).map((photo) => photo.mealId);
}

/**
 * Deletes the photos that lost their meal. Returns how many were removed, so the
 * screen can report it instead of silently tidying up.
 */
export async function dropOrphanMealPhotos(
  photos: { mealId: string }[],
  mealIds: string[],
  remove: (mealId: string) => Promise<void> = deleteMealPhoto,
): Promise<number> {
  const orphans = orphanMealPhotos(photos, mealIds);
  for (const mealId of orphans) await remove(mealId);
  return orphans.length;
}

/**
 * What a saved analysis keeps: always the numbers, the photo only when the
 * athlete asked for it. Returns the record to write, or null to discard it.
 */
export function mealPhotoToKeep(
  keep: boolean,
  photo: string | null,
  mealId: string | null,
  at = new Date().toISOString(),
): MealPhoto | null {
  if (!keep || !photo || !mealId) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,/i.test(photo)) return null;
  return { mealId, dataUrl: photo, at };
}

/** Whether progress photos can be stored at all (private windows can block IDB). */
export function photosSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}
