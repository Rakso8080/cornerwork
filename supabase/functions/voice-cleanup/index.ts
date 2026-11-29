const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const WEBHOOK_SECRET = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';
const BUCKET = 'cw-voice';
const RETENTION_DAYS = 30;
const BATCH_SIZE = 100;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function authorized(request: Request) {
  const supplied = request.headers.get('x-webhook-secret') ?? '';
  if (!WEBHOOK_SECRET || supplied.length !== WEBHOOK_SECRET.length) return false;
  let mismatch = 0;
  for (let index = 0; index < supplied.length; index += 1) {
    mismatch |= supplied.charCodeAt(index) ^ WEBHOOK_SECRET.charCodeAt(index);
  }
  return mismatch === 0;
}

async function rest(path: string, init: RequestInit = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    console.error('VOICE_REST_ERROR', response.status, path.split('?')[0]);
    throw new Error(`REST ${response.status}`);
  }
  return response;
}

type VoiceRow = {
  id: string;
  payload?: { voice?: { path?: string } };
};

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: 'Not configured' }, 503);
  if (!authorized(request)) return json({ error: 'Unauthorized' }, 401);

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const rowsResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/cw_messages?kind=eq.voice&audio_expires_at=lt.${encodeURIComponent(cutoff)}&audio_cleaned_at=is.null&select=id,payload&limit=1000`,
    {
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
      },
    },
  );
  if (!rowsResponse.ok) {
    console.error('VOICE_QUERY_ERROR', rowsResponse.status);
    return json({ error: 'Could not read expired voice notes' }, 502);
  }

  const rows = (await rowsResponse.json()) as VoiceRow[];
  if (rows.length === 0) return json({ cleaned: 0 });

  let cleaned = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const withPaths = batch
      .map((row) => ({ id: row.id, path: row.payload?.voice?.path ?? '' }))
      .filter((row) => row.path);
    const paths = withPaths.map((row) => row.path);
    const ids = withPaths.map((row) => row.id);

    if (paths.length > 0) {
      const storageResponse = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: paths }),
      });
      if (!storageResponse.ok) {
        console.error('VOICE_STORAGE_DELETE_ERROR', storageResponse.status);
        return json({ cleaned, error: 'Could not remove every audio object' }, 502);
      }
    }

    if (ids.length > 0) {
      const now = new Date().toISOString();
      await rest(`cw_messages?id=in.(${ids.join(',')})`, {
        method: 'PATCH',
        body: JSON.stringify({
          body: 'Voice note expired',
          payload: { voice: { expired: true } },
          audio_cleaned_at: now,
        }),
      });
      cleaned += ids.length;
    }
  }

  return json({ cleaned });
});
