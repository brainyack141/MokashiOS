/* Mokashi sync — end-to-end encrypted, last-write-wins.
 *
 * The server is deliberately stupid. It stores opaque ciphertext keyed by a
 * space id it derives from the caller's own token, so it holds no user table,
 * no schema per store, and nothing readable if it were ever dumped. Everything
 * meaningful happens here, in the browser, behind the household passphrase.
 *
 * Loaded before app.js; exposes window.MokashiCrypto / Backup / SyncEngine.
 */
(function () {
  'use strict';

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const b64 = buf => {
    const b = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = str => {
    const s = atob(str);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  };
  const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');

  /* ================= crypto ================= */

  /* OWASP's floor for PBKDF2-SHA256. Costs about a second on a phone, which is
     the point: it is the only thing standing between a guessed passphrase and
     the records, since the server does no rate limiting worth trusting. */
  const KDF_ITERATIONS = 310000;

  /* The salt has to match on every device without either of them talking first,
     so it comes from the household name — public, memorable, typed on setup.
     Secrecy lives entirely in the passphrase. */
  async function saltFor(household) {
    return await crypto.subtle.digest('SHA-256', enc.encode('mokashi/v1/' + household.trim().toLowerCase()));
  }

  /* Derives two independent secrets from one passphrase: a key that never
     leaves the device, and a token the server sees. The server cannot work
     backwards from the token to the key. */
  async function derive(household, passphrase) {
    const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: await saltFor(household), iterations: KDF_ITERATIONS, hash: 'SHA-256' },
      base, 512);

    const keyBytes = bits.slice(0, 32);
    const tokenBytes = bits.slice(32, 64);

    /* Non-extractable: once imported the raw bytes are unreachable, even to us. */
    const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { key, token: hex(tokenBytes) };
  }

  /* Fresh IV per record, always. Reusing one under AES-GCM leaks plaintext. */
  async function encryptBytes(key, bytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
    return { iv: b64(iv), ct };
  }
  async function decryptBytes(key, ivB64, ct) {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivB64) }, key, ct);
  }

  const encryptJSON = async (key, obj) => {
    const { iv, ct } = await encryptBytes(key, enc.encode(JSON.stringify(obj)));
    return { iv, ct: b64(ct) };
  };
  const decryptJSON = async (key, iv, ctB64) =>
    JSON.parse(dec.decode(await decryptBytes(key, iv, unb64(ctB64))));

  window.MokashiCrypto = { derive, encryptJSON, decryptJSON, encryptBytes, decryptBytes, b64, unb64 };

  /* ================= backup file ================= */

  /* A backup is one self-contained file: JSON for the records, with the photos
     and PDFs appended raw after it so a 40MB shoebox of paperwork does not have
     to survive a trip through base64. Plain, not encrypted — it is written to
     wherever the user chose to put it, and a backup you cannot open when the
     laptop is gone is not a backup. */
  const MAGIC = 'MOKASHI1';

  async function buildBackup(data) {
    const blobs = [];
    let offset = 0;

    const manifest = {};
    for (const [store, rows] of Object.entries(data)) {
      manifest[store] = rows.map(row => {
        const out = { ...row };
        for (const field of ['blob', 'thumb']) {
          if (row[field] instanceof Blob) {
            blobs.push(row[field]);
            out[field] = { __blob: { offset, size: row[field].size, type: row[field].type } };
            offset += row[field].size;
          }
        }
        return out;
      });
    }

    const head = enc.encode(JSON.stringify({ version: 1, createdAt: Date.now(), manifest }));
    const lenField = new Uint8Array(8);
    new DataView(lenField.buffer).setBigUint64(0, BigInt(head.length));

    return new Blob([enc.encode(MAGIC), lenField, head, ...blobs], { type: 'application/octet-stream' });
  }

  async function readBackup(file) {
    const magic = dec.decode(await file.slice(0, 8).arrayBuffer());
    if (magic !== MAGIC) throw new Error('That is not a Mokashi backup file.');

    const headLen = Number(new DataView(await file.slice(8, 16).arrayBuffer()).getBigUint64(0));
    const head = JSON.parse(dec.decode(await file.slice(16, 16 + headLen).arrayBuffer()));
    const base = 16 + headLen;

    const out = {};
    for (const [store, rows] of Object.entries(head.manifest)) {
      out[store] = rows.map(row => {
        const rec = { ...row };
        for (const field of ['blob', 'thumb']) {
          const ref = row[field]?.__blob;
          if (ref) rec[field] = file.slice(base + ref.offset, base + ref.offset + ref.size, ref.type);
        }
        return rec;
      });
    }
    return { createdAt: head.createdAt, data: out };
  }

  window.MokashiBackup = { build: buildBackup, read: readBackup };

  /* ================= sync engine ================= */

  /* Papers are split in two: the metadata rides in the record ciphertext, the
     file itself goes to object storage encrypted under the same key. Otherwise
     a single 8MB scan would have to be base64'd into a database row. */
  const FILE_FIELDS = ['blob', 'thumb'];

  class SyncEngine {
    constructor({ endpoint, key, token, invite, stores, db, onStatus }) {
      this.endpoint = endpoint.replace(/\/$/, '');
      this.key = key;
      this.token = token;
      /* Only ever needed the first time a household meets a server — it proves
         we were invited, not that we are who we say we are. The token already
         does that. */
      this.invite = invite || '';
      this.stores = stores;
      this.db = db;
      this.onStatus = onStatus || (() => {});
      this.running = false;
      this.queued = false;
      this.timer = null;
    }

    status(state, detail) { this.onStatus(state, detail); }

    headers(extra) {
      const h = { authorization: 'Bearer ' + this.token, ...extra };
      if (this.invite) h['x-invite'] = this.invite;
      return h;
    }

    async api(path, body) {
      const r = await fetch(this.endpoint + path, {
        method: 'POST',
        headers: this.headers({ 'content-type': 'application/json' }),
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        /* 403 is the server saying it does not know this household — a setup
           problem, not a network blip, so it gets its own words. */
        if (r.status === 403) {
          const err = new Error('This server does not know this household.');
          err.needsInvite = true;
          throw err;
        }
        throw new Error(`${path} failed (${r.status})`);
      }
      return await r.json();
    }

    async putFile(name, blob) {
      const bytes = await blob.arrayBuffer();
      const { iv, ct } = await encryptBytes(this.key, bytes);
      const r = await fetch(`${this.endpoint}/blob/${encodeURIComponent(name)}`, {
        method: 'PUT',
        headers: this.headers({ 'x-iv': iv, 'x-type': blob.type || 'application/octet-stream' }),
        body: ct,
      });
      if (!r.ok) throw new Error(`upload failed (${r.status})`);
    }

    /* Best effort by design: a tombstone that syncs is what makes the record
       gone everywhere, and we would rather leave a stray file behind than fail
       the whole push over one that was already deleted. */
    async deleteFile(name) {
      try {
        await fetch(`${this.endpoint}/blob/${encodeURIComponent(name)}`, {
          method: 'DELETE',
          headers: this.headers(),
        });
      } catch (err) {
        console.warn('[sync] could not delete', name, err);
      }
    }

    async getFile(name) {
      const r = await fetch(`${this.endpoint}/blob/${encodeURIComponent(name)}`, {
        headers: { authorization: 'Bearer ' + this.token },
      });
      if (!r.ok) return null;
      const iv = r.headers.get('x-iv');
      /* Almost always CORS: the server must expose x-iv, or the browser strips
         it and decryption fails with a bare OperationError. */
      if (!iv) throw new Error(`no IV on ${name} — is access-control-expose-headers set?`);
      const type = r.headers.get('x-type') || 'application/octet-stream';
      const plain = await decryptBytes(this.key, iv, await r.arrayBuffer());
      return new Blob([plain], { type });
    }

    /* Debounced: a burst of edits (ticking off five tasks) becomes one round
       trip rather than five. */
    nudge(delay = 1200) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.run(), delay);
    }

    async run() {
      if (this.running) { this.queued = true; return; }
      this.running = true;
      try {
        this.status('syncing');
        await this.push();
        const pulled = await this.pull();
        this.status('idle', { pulled, at: Date.now() });
      } catch (err) {
        console.warn('[sync]', err);
        this.status('error', { message: err.message });
      } finally {
        this.running = false;
        if (this.queued) { this.queued = false; this.nudge(200); }
      }
    }

    /* Everything touched since the last successful push goes up. The watermark
       is only advanced after the server confirms, so a dropped connection
       re-sends rather than silently losing the edit. */
    async push() {
      const since = (await this.db.metaGet('pushedAt')) || 0;
      const startedAt = Date.now();
      const payload = [];

      for (const store of this.stores) {
        for (const rec of await this.db.allRaw(store)) {
          if (!(rec.updatedAt > since)) continue;

          const body = { ...rec };
          if (rec.deleted) {
            /* The tombstone says the paper is gone; without this its scan would
               sit in the bucket forever, still encrypted but still there. */
            for (const field of FILE_FIELDS) await this.deleteFile(`${rec.id}.${field}`);
          } else {
            for (const field of FILE_FIELDS) {
              if (rec[field] instanceof Blob) {
                await this.putFile(`${rec.id}.${field}`, rec[field]);
                body[field] = { __file: `${rec.id}.${field}`, type: rec[field].type, size: rec[field].size };
              }
            }
          }
          payload.push({
            id: rec.id, store, updatedAt: rec.updatedAt, deleted: !!rec.deleted,
            ...(await encryptJSON(this.key, body)),
          });
        }
      }

      if (payload.length) await this.api('/push', { records: payload });
      await this.db.metaSet('pushedAt', startedAt);
      return payload.length;
    }

    /* The server's clock decides the pull watermark, so a device with a wrong
       local clock still gets every record exactly once. */
    async pull() {
      const since = (await this.db.metaGet('pulledAt')) || 0;
      const { now, records } = await this.api('/pull', { since });
      let applied = 0;

      for (const row of records) {
        if (!this.stores.includes(row.store)) continue;

        const mine = await this.db.get(row.store, row.id);
        /* Ties go to the record already here — re-applying our own echo would
           churn the UI for nothing. */
        if (mine && mine.updatedAt >= row.updatedAt) continue;

        if (row.deleted) {
          await this.db.put(row.store, { id: row.id, deleted: true, updatedAt: row.updatedAt });
          applied++;
          continue;
        }

        const rec = await decryptJSON(this.key, row.iv, row.ct);
        for (const field of FILE_FIELDS) {
          const ref = rec[field]?.__file;
          if (ref) rec[field] = await this.getFile(ref);
        }
        await this.db.put(row.store, rec);
        applied++;
      }

      await this.db.metaSet('pulledAt', now);
      return applied;
    }
  }

  window.MokashiSyncEngine = SyncEngine;
})();
