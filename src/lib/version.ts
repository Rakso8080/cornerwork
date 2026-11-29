/** The build this bundle was produced from. */
export const buildStamp = typeof __CW_BUILD__ === 'string' ? __CW_BUILD__ : 'dev';

/**
 * Reads the deployed version.json. The cache-busting query keeps the service
 * worker's cache-first strategy from answering with an old copy.
 */
export async function remoteBuild(): Promise<string | null> {
  try {
    const base = new URL('.', window.location.href).href;
    const response = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const value = (await response.json()) as { build?: unknown };
    return typeof value.build === 'string' ? value.build : null;
  } catch {
    return null;
  }
}
