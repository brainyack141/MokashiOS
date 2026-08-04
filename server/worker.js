/* Mokashi sync server.
 *
 * Holds ciphertext and nothing else. There is no account table and no signup:
 * the space id is the SHA-256 of the caller's bearer token, which is itself
 * derived from the household passphrase. Present the right token and your data
 * is there; present anything else and you get an empty, separate space. The
 * server cannot read a single record it stores.
 *
 * The token proves which space you are; it does not prove you are welcome. A
 * space has to be admitted once with the invite secret before it can write, or
 * else the door is open to the whole internet: invent a token, get a space,
 * fill our database. Everything below assumes the caller is hostile.
 */

const json = (obj, status, extra) =>
  new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', ...cors(), ...extra },
  });

const cors = () => ({
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type,x-iv,x-type,x-invite',
  'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS',
  /* Without this the browser hides x-iv from the very script that needs it to
     decrypt the file it just fetched. */
  'access-control-expose-headers': 'x-iv,x-type',
  'access-control-max-age': '86400',
  /* Every response here is ciphertext behind a token, but say it out loud
     anyway: nothing from this origin should be indexed or cached by anyone. */
  'x-robots-tag': 'noindex, nofollow, noarchive, nosnippet',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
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

/* Compares without leaking which character went wrong through timing. */
function secretsMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* One row is one encrypted record. `server_at` is stamped by us so a client
   with a skewed clock still pages through the log correctly. */
const MAX_RECORDS_PER_PUSH = 500;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
/* A record is encrypted JSON — a note, a task, a paper's metadata. Anything
   megabyte-sized is a file, and files go to object storage, not into a row. */
const MAX_RECORD_BYTES = 256 * 1024;
const MAX_PUSH_BYTES = 8 * 1024 * 1024;
const MAX_ID_LENGTH = 200;
/* Generous for a household that files everything, small enough that a runaway
   client or a leaked token cannot quietly become a hosting bill. */
const MAX_ROWS_PER_SPACE = 50000;
const MAX_CT_BYTES_PER_SPACE = 256 * 1024 * 1024;
/* R2 keys are flat, so `..` means nothing here — but an unconstrained key still
   lets a caller scatter junk under shapes we can never enumerate or clean up. */
const BLOB_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });

    const url = new URL(request.url);
    const space = await spaceFor(request);
    if (!space) return json({ error: 'unauthorized' }, 401);

    try {
      if (url.pathname === '/health') return json({ ok: true });

      /* Every route below writes or reads real storage, so the space has to be
         one we let in. Checked once, here, rather than trusted per route. */
      const admitted = await admit(request, env, space);
      if (!admitted.ok) return json({ error: admitted.error }, admitted.status);

      if (url.pathname === '/push' && request.method === 'POST') return await push(request, env, space);
      if (url.pathname === '/pull' && request.method === 'POST') return await pull(request, env, space);
      if (url.pathname.startsWith('/blob/')) return await blob(request, env, space, decodeURIComponent(url.pathname.slice(6)));
      return json({ error: 'not found' }, 404);
    } catch (err) {
      /* The stack trace is ours to read in the logs, not the caller's to mine
         for the shape of the database. */
      console.error('[sync]', url.pathname, err && err.stack || err);
      return json({ error: 'request failed' }, 500);
    }
  },
};

/* A known space passes straight through. An unknown one is only created when
   the caller also presents the invite secret — and if no secret is configured
   we refuse to create any, because the alternative is an open door. */
async function admit(request, env, space) {
  const known = await env.DB.prepare('SELECT 1 FROM spaces WHERE space = ?1').bind(space).first();
  if (known) return { ok: true };

  const offered = (request.headers.get('x-invite') || '').trim();
  if (!env.INVITE_CODE || !secretsMatch(offered, env.INVITE_CODE)) {
    /* One answer for every stranger, whether they mistyped a passphrase or are
       fishing for a space that exists. It tells a household with a typo what to
       go and check, and tells an attacker nothing they did not already know. */
    return { ok: false, status: 403, error: 'this server does not know that household' };
  }

  await env.DB.prepare('INSERT OR IGNORE INTO spaces (space, created_at) VALUES (?1, ?2)')
    .bind(space, Date.now()).run();
  return { ok: true };
}

const isB64 = s => typeof s === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(s);

async function push(request, env, space) {
  /* Read the body once, with a ceiling, before asking JSON.parse to chew on
     something a caller controls the size of. */
  const raw = await readCapped(request, MAX_PUSH_BYTES);
  if (raw === null) return json({ error: 'payload too large' }, 413);

  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'body must be JSON' }, 400); }

  const records = body && body.records;
  if (!Array.isArray(records)) return json({ error: 'records must be an array' }, 400);
  if (records.length > MAX_RECORDS_PER_PUSH) return json({ error: 'too many records' }, 413);
  if (!records.length) return json({ ok: true, now: Date.now(), written: 0 });

  /* Validate every record before writing any, so a bad one at the end cannot
     leave half a push applied. */
  const clean = [];
  for (const r of records) {
    if (!r || typeof r !== 'object') return json({ error: 'bad record' }, 400);
    const id = String(r.id ?? '');
    const store = String(r.store ?? '');
    if (!id || id.length > MAX_ID_LENGTH) return json({ error: 'bad record id' }, 400);
    if (!store || store.length > MAX_ID_LENGTH) return json({ error: 'bad record store' }, 400);

    const iv = r.iv == null ? null : String(r.iv);
    const ct = r.ct == null ? null : String(r.ct);
    if (iv !== null && (!isB64(iv) || iv.length > 64)) return json({ error: 'bad iv' }, 400);
    if (ct !== null && !isB64(ct)) return json({ error: 'bad ciphertext' }, 400);
    if (ct !== null && ct.length > MAX_RECORD_BYTES) return json({ error: 'record too large' }, 413);

    clean.push({ id, store, iv, ct, updatedAt: Number(r.updatedAt) || 0, deleted: r.deleted ? 1 : 0 });
  }

  const quota = await withinQuota(env, space, clean);
  if (!quota.ok) return json({ error: quota.error }, 507);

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

  const batch = clean.map(r => stmt.bind(
    space, r.id, r.store, r.updatedAt, now, r.deleted, r.iv, r.ct));

  await env.DB.batch(batch);
  return json({ ok: true, now, written: batch.length });
}

/* A household that files everything for a decade should never see this. A
   token being used as free hosting hits it quickly. */
async function withinQuota(env, space, incoming) {
  const used = await env.DB
    .prepare('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(COALESCE(ct, \'\'))), 0) AS bytes FROM records WHERE space = ?1')
    .bind(space).first();

  const rows = Number(used?.n || 0);
  const bytes = Number(used?.bytes || 0);
  const addingBytes = incoming.reduce((sum, r) => sum + (r.ct ? r.ct.length : 0), 0);

  /* Counting every incoming record as new overestimates when most are updates,
     which is the safe direction to be wrong in. */
  if (rows + incoming.length > MAX_ROWS_PER_SPACE) return { ok: false, error: 'this household has reached its record limit' };
  if (bytes + addingBytes > MAX_CT_BYTES_PER_SPACE) return { ok: false, error: 'this household has reached its storage limit' };
  return { ok: true };
}

async function pull(request, env, space) {
  const raw = await readCapped(request, 4096);
  if (raw === null) return json({ error: 'payload too large' }, 413);

  let body;
  try { body = JSON.parse(raw || '{}'); } catch { return json({ error: 'body must be JSON' }, 400); }

  const now = Date.now();
  const { results } = await env.DB
    .prepare(`SELECT id, store, updated_at, deleted, iv, ct FROM records
              WHERE space = ?1 AND server_at > ?2 ORDER BY server_at LIMIT 1000`)
    .bind(space, Number(body?.since) || 0)
    .all();

  return json({
    now,
    records: (results || []).map(r => ({
      id: r.id, store: r.store, updatedAt: r.updated_at,
      deleted: !!r.deleted, iv: r.iv, ct: r.ct,
    })),
  });
}

/* content-length is a claim, not a fact — omit it, send chunked, and a check
   that trusts it waves through a body of any size. So count the bytes as they
   arrive and hang up the moment the body outgrows the limit. The header is
   still worth reading first: an honest oversized upload is refused before a
   single byte crosses the wire.
   Returns null if the caller went over, which every call site turns into 413. */
async function readCappedBytes(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks = [];
  let seen = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    seen += value.byteLength;
    if (seen > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }

  const joined = new Uint8Array(seen);
  let at = 0;
  for (const c of chunks) { joined.set(c, at); at += c.byteLength; }
  return joined;
}

async function readCapped(request, max) {
  const bytes = await readCappedBytes(request, max);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

async function blob(request, env, space, name) {
  if (!BLOB_KEY.test(name)) return json({ error: 'bad key' }, 400);
  const key = `${space}/${name}`;

  if (request.method === 'PUT') {
    const iv = request.headers.get('x-iv') || '';
    const type = request.headers.get('x-type') || '';
    if (iv.length > 64 || type.length > 128) return json({ error: 'bad metadata' }, 400);

    /* R2 will only take a stream whose length it already knows, so the body is
       counted into memory first — capped, which is the point. 25MB is well
       inside a Worker's headroom. */
    const bytes = await readCappedBytes(request, MAX_FILE_BYTES);
    if (bytes === null) return json({ error: 'file too large' }, 413);
    if (!bytes.byteLength) return json({ error: 'empty upload' }, 400);

    await env.FILES.put(key, bytes, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: { iv, type },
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
        'content-disposition': 'attachment',
        'x-iv': obj.customMetadata?.iv || '',
        'x-type': obj.customMetadata?.type || '',
      },
    });
  }

  /* Deleting a paper used to leave its ciphertext in the bucket forever. The
     record's tombstone said gone; the bytes disagreed. */
  if (request.method === 'DELETE') {
    await env.FILES.delete(key);
    return json({ ok: true });
  }

  return json({ error: 'method not allowed' }, 405);
}
