import type { AppState } from '../types.ts';
import { t } from './i18n.ts';
import { socialClient } from './supabaseClient.ts';

/**
 * A private copy of this device's training history on the Circle account, so a
 * new phone can pick up where the old one stopped. Only the signed-in account
 * can read it: the table is written and read through security-definer functions
 * that use auth.uid(), never a client-supplied id.
 */

const STAMP_KEY = 'cornerwork.cloudBackup.v1';

export interface CloudStamp {
  at: string;
  size: number;
}

export function readCloudStamp(): CloudStamp | null {
  try {
    const raw = localStorage.getItem(STAMP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudStamp>;
    if (typeof parsed.at !== 'string') return null;
    return { at: parsed.at, size: Number(parsed.size) || 0 };
  } catch {
    return null;
  }
}

/** Turns a Postgres or schema error into something a person can act on. */
export function cloudBackupError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes('not signed in')) return t('Sign in to your Circle to back up your history.');
  if (text.includes('too large')) return t('That backup is too large. Export the file instead.');
  if (
    text.includes('does not exist') ||
    text.includes('could not find the function') ||
    text.includes('schema cache') ||
    text.includes('function public.cw_')
  ) {
    return t('The cloud backup needs supabase/history-backup.sql. Run it once, then try again.');
  }
  return message;
}

function stampFrom(at: string, size: number): CloudStamp {
  const stamp = { at, size };
  try {
    localStorage.setItem(STAMP_KEY, JSON.stringify(stamp));
  } catch {
    /* the stamp is a convenience; a blocked write does not fail the backup */
  }
  return stamp;
}

export async function saveCloudBackup(state: AppState): Promise<CloudStamp> {
  if (!socialClient) throw new Error(t('Sign in to your Circle to back up your history.'));
  const { data, error } = await socialClient.rpc('cw_save_history_backup', { p_payload: state });
  if (error) throw new Error(cloudBackupError(error.message));
  const result = (data ?? {}) as { at?: string; size?: number };
  return stampFrom(result.at ?? new Date().toISOString(), Number(result.size) || 0);
}

export async function loadCloudBackup(): Promise<{ state: AppState; at: string } | null> {
  if (!socialClient) throw new Error(t('Sign in to your Circle to back up your history.'));
  const { data, error } = await socialClient.rpc('cw_get_history_backup');
  if (error) throw new Error(cloudBackupError(error.message));
  const row = data as { payload?: AppState; at?: string } | null;
  if (!row?.payload || typeof row.at !== 'string') return null;
  return { state: row.payload, at: row.at };
}

export async function deleteCloudBackup(): Promise<void> {
  if (!socialClient) throw new Error(t('Sign in to your Circle to back up your history.'));
  const { error } = await socialClient.rpc('cw_delete_history_backup');
  if (error) throw new Error(cloudBackupError(error.message));
  try {
    localStorage.removeItem(STAMP_KEY);
  } catch {
    /* nothing to clean up if storage is blocked */
  }
}
