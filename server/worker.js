/* Mokashi sync server.
 *
 * Holds ciphertext and nothing else. There is no account table and no signup:
 * the space id is the SHA-256 of the caller's bearer token, which is itself
 * derived from the household passphrase. Present the right token and your data
 * is there; present anything else and you get an empty, separate space. The
 * server cannot read a single record it stores.
 */

const json = (obj, status, extra) =>
  new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', ...cors(), ...extra },
  });

const cors = () => ({
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type,x-iv,x-type',
  'access-control-allow-methods': 'GET,PUT,POST,OPTIONS',
  /* Without this the browser hides x-iv from the very script that needs it to
     decrypt the file it just fetched. */
  'access-control-expose-headers': 'x-iv,x-type',
  'access-control-max-age': '86400',
});

const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');

async function spaceFor(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  /* The token is 32 bytes of PBKDF2 output rendered as hex. Anything else is
     not from a client of ours. */
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
}

/* One row is one encrypted record. `server_at` is stamped by us so a client
   with a skewed clock still pages through the log correctly. */
const MAX_RECORDS_PER_PUSH = 500;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });

    const url = new URL(request.url);
    const space = await spaceFor(request);
    if (!space) return json({ error: 'unauthorized' }, 401);

    try {
      if (url.pathname === '/push' && request.method === 'POST') return await push(request, env, space);
      if (url.pathname === '/pull' && request.method === 'POST') return await pull(request, env, space);
      if (url.pathname.startsWith('/blob/')) return await blob(request, env, space, decodeURIComponent(url.pathname.slice(6)));
      if (url.pathname === '/health') return json({ ok: true });
      return json({ error: 'not found' }, 404);
    } catch (err) {
      return json({ error: String(err && err.message || err) }, 500);
    }
  },
};

async function push(request, env, space) {
  const { records } = await request.json();
  if (!Array.isArray(records)) return json({ error: 'records must be an array' }, 400);
  if (records.length > MAX_RECORDS_PER_PUSH) return json({ error: 'too many records' }, 413);

  const now = Date.now();
  const stmt = env.DB.prepare(
    `INSERT INTO records (space, id, store, updated_at, server_at, deleted, iv, ct)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT(space, id) DO UPDATE SET
       store = excluded.store,
       updated_at = excluded.updated_at,
       server_at = excluded.server_at,
       deleted = excluded.deleted,
       iv = excluded.iv,
       ct = excluded.ct
     WHERE excluded.updated_at > records.updated_at`);

  const batch = records.map(r => stmt.bind(
    space, String(r.id), String(r.store), Number(r.updatedAt) || 0, now,
    r.deleted ? 1 : 0, r.iv || null, r.ct || null));

  if (batch.length) await env.DB.batch(batch);
  return json({ ok: true, now, written: batch.length });
}

async function pull(request, env, space) {
  const { since } = await request.json();
  const now = Date.now();

  const { results } = await env.DB
    .prepare(`SELECT id, store, updated_at, deleted, iv, ct FROM records
              WHERE space = ?1 AND server_at > ?2 ORDER BY server_at LIMIT 1000`)
    .bind(space, Number(since) || 0)
    .all();

  return json({
    now,
    records: (results || []).map(r => ({
      id: r.id, store: r.store, updatedAt: r.updated_at,
      deleted: !!r.deleted, iv: r.iv, ct: r.ct,
    })),
  });
}

async function blob(request, env, space, name) {
  if (!name || name.includes('..')) return json({ error: 'bad key' }, 400);
  const key = `${space}/${name}`;

  if (request.method === 'PUT') {
    const len = Number(request.headers.get('content-length') || 0);
    if (len > MAX_FILE_BYTES) return json({ error: 'file too large' }, 413);
    await env.FILES.put(key, request.body, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: {
        iv: request.headers.get('x-iv') || '',
        type: request.headers.get('x-type') || '',
      },
    });
    return json({ ok: true });
  }

  if (request.method === 'GET') {
    const obj = await env.FILES.get(key);
    if (!obj) return json({ error: 'not found' }, 404);
    return new Response(obj.body, {
      headers: {
        ...cors(),
        'content-type': 'application/octet-stream',
        'x-iv': obj.customMetadata?.iv || '',
        'x-type': obj.customMetadata?.type || '',
      },
    });
  }

  return json({ error: 'method not allowed' }, 405);
}
