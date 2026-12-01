import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** True when the build carries a Supabase URL and key. */
export const socialConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/**
 * A request that never answers is worse than one that fails: the button stays
 * disabled, the screen looks frozen and nothing explains why. Every Circle call
 * (RPC, table read, auth) goes through this fetch and gives up after a while.
 */
const REQUEST_TIMEOUT_MS = 12_000;

const timeoutFetch: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const outer = init?.signal;
  const forward = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', forward, { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    if (outer) outer.removeEventListener('abort', forward);
  });
};

/**
 * One client for the whole app. `detectSessionInUrl` stays off because the
 * router owns the hash, and the session is restored from storage instead.
 */
export const socialClient: SupabaseClient | null = socialConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      global: { fetch: timeoutFetch },
    })
  : null;
