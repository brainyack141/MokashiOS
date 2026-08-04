'use strict';

/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad = n => String(n).padStart(2, '0');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

const toDateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromDateStr = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => toDateStr(new Date());
const addDays = (s, n) => { const d = fromDateStr(s); d.setDate(d.getDate() + n); return toDateStr(d); };
const daysBetween = (a, b) => Math.round((fromDateStr(b) - fromDateStr(a)) / 86400000);

const L = 'en-NZ';
const fmtDayName = s => fromDateStr(s).toLocaleDateString(L, { weekday: 'long' });
const fmtDM = s => fromDateStr(s).toLocaleDateString(L, { day: 'numeric', month: 'long' });
const fmtShort = s => fromDateStr(s).toLocaleDateString(L, { weekday: 'short', day: 'numeric', month: 'short' });
const fmtFull = s => fromDateStr(s).toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long' });
const fmtMonth = (y, m) => new Date(y, m, 1).toLocaleDateString(L, { month: 'long', year: 'numeric' });
const fmtFiled = ms => new Date(ms).toLocaleDateString(L, { day: 'numeric', month: 'short' });
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)}${h >= 12 ? 'pm' : 'am'}`; };

const NUMS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numWord = n => (n < NUMS.length ? NUMS[n] : String(n));
const plural = (n, one, many) => `${numWord(n)} ${n === 1 ? one : many}`;

const relDay = ds => {
  const gap = daysBetween(todayStr(), ds);
  if (gap === 0) return 'today';
  if (gap === 1) return 'tomorrow';
  if (gap > 1 && gap < 7) return `on ${fmtDayName(ds)}`;
  if (gap === -1) return 'yesterday';
  if (gap < 0) return `${Math.abs(gap)} days ago`;
  return `on ${fromDateStr(ds).toLocaleDateString(L, { day: 'numeric', month: 'short' })}`;
};

const bytes = n => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

const DEFAULT_CATS = [
  { id: 'health', label: 'Health', color: 'c-health' },
  { id: 'shopping', label: 'Shopping', color: 'c-shopping' },
  { id: 'household', label: 'Household', color: 'c-household' },
  { id: 'work', label: 'Work', color: 'c-work' },
  { id: 'company', label: 'Company', color: 'c-company' },
];
const PALETTE = ['c-health', 'c-shopping', 'c-household', 'c-work', 'c-company', 'c-rust', 'c-gold', 'c-slate', 'c-indigo', 'c-rose'];

const CATS = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('mokashi-lists') || 'null');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* private mode */ }
  return DEFAULT_CATS.map(c => ({ ...c }));
})();
const saveLists = () => { try { localStorage.setItem('mokashi-lists', JSON.stringify(CATS)); } catch { /* private mode */ } };

/* ---- collections ("boxes" on disk: papers store the collection name) ---- */
const BOXES = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('mokashi-boxes') || 'null');
    if (Array.isArray(saved)) {
      return saved
        .map((b, i) => (typeof b === 'string'
          ? { name: b, color: PALETTE[i % PALETTE.length] }
          : { name: String(b?.name || ''), color: b?.color || PALETTE[i % PALETTE.length] }))
        .filter(b => b.name);
    }
  } catch { /* private mode */ }
  return [];
})();
const saveBoxes = () => { try { localStorage.setItem('mokashi-boxes', JSON.stringify(BOXES)); } catch { /* private mode */ } };

const boxRec = name => BOXES.find(b => b.name === name);
const boxColor = name => { const b = boxRec(name); return b ? `var(--${b.color})` : 'var(--line-strong)'; };
const papersIn = name => state.papers.filter(p => (name === '' ? !p.box : p.box === name));

function addBox(label, color) {
  const t = String(label || '').trim().slice(0, 28);
  if (!t) return;
  const found = BOXES.find(b => b.name.toLowerCase() === t.toLowerCase());
  if (found) return found.name;
  BOXES.push({ name: t, color: color || PALETTE[(BOXES.length * 3) % PALETTE.length] });
  saveBoxes();
  return t;
}

async function renameBox(from, name, color) {
  const rec = boxRec(from);
  const t = String(name || '').trim().slice(0, 28);
  if (!rec || !t) return;
  if (color) rec.color = color;
  if (t !== from) {
    if (BOXES.some(b => b !== rec && b.name.toLowerCase() === t.toLowerCase())) { toast(`There is already a “${t}”.`); return; }
    rec.name = t;
    for (const p of state.papers.filter(p => p.box === from)) { p.box = t; await dbPut('papers', p); }
    if (state.paperBox === from) state.paperBox = t;
  }
  saveBoxes();
  closeOverlay();
  render();
}

async function deleteBox(name) {
  const i = BOXES.findIndex(b => b.name === name);
  if (i === -1) return;
  BOXES.splice(i, 1);
  saveBoxes();
  const loose = state.papers.filter(p => p.box === name);
  for (const p of loose) { p.box = ''; await dbPut('papers', p); }
  if (state.paperBox === name) { state.paperBox = 'all'; state.paperFolder = 'all'; }
  closeOverlay();
  render();
  toast(loose.length ? `Deleted “${name}” — ${plural(loose.length, 'paper', 'papers')} moved to Unsorted` : `Deleted “${name}”`);
}

/* ---- notebooks (notes store the notebook name, like papers store the box) ---- */
const NBOOKS = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('mokashi-notebooks') || 'null');
    if (Array.isArray(saved)) {
      return saved
        .map((b, i) => ({ name: String(b?.name || ''), color: b?.color || PALETTE[i % PALETTE.length] }))
        .filter(b => b.name);
    }
  } catch { /* private mode */ }
  return [];
})();
const saveNbooks = () => { try { localStorage.setItem('mokashi-notebooks', JSON.stringify(NBOOKS)); } catch { /* private mode */ } };

const nbookRec = name => NBOOKS.find(b => b.name === name);
const nbookColor = name => { const b = nbookRec(name); return b ? `var(--${b.color})` : 'var(--line-strong)'; };
const notesIn = name => state.notes.filter(n => (name === '' ? !n.book : n.book === name));

function addNotebook(label, color) {
  const t = String(label || '').trim().slice(0, 24);
  if (!t) return;
  const found = NBOOKS.find(b => b.name.toLowerCase() === t.toLowerCase());
  if (found) return found.name;
  NBOOKS.push({ name: t, color: color || PALETTE[(NBOOKS.length * 3) % PALETTE.length] });
  saveNbooks();
  return t;
}

async function renameNotebook(from, name, color) {
  const rec = nbookRec(from);
  const t = String(name || '').trim().slice(0, 24);
  if (!rec || !t) return;
  if (color) rec.color = color;
  if (t !== from) {
    if (NBOOKS.some(b => b !== rec && b.name.toLowerCase() === t.toLowerCase())) { toast(`There is already a “${t}”.`); return; }
    rec.name = t;
    for (const n of state.notes.filter(n => n.book === from)) { n.book = t; await dbPut('notes', n); }
    if (state.noteBook === from) state.noteBook = t;
  }
  saveNbooks();
  closeOverlay();
  render();
}

async function deleteNotebook(name) {
  const i = NBOOKS.findIndex(b => b.name === name);
  if (i === -1) return;
  NBOOKS.splice(i, 1);
  saveNbooks();
  const inside = state.notes.filter(n => n.book === name);
  for (const n of inside) { n.book = ''; await dbPut('notes', n); }
  if (state.noteBook === name) state.noteBook = 'all';
  closeOverlay();
  render();
  toast(inside.length ? `Deleted “${name}” — ${plural(inside.length, 'note', 'notes')} kept` : `Deleted “${name}”`);
}

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const uniqueCatId = label => {
  const base = slugify(label) || 'list';
  let id = base === 'all' ? `${base}-list` : base, n = 2;
  while (CATS.some(c => c.id === id)) id = `${base}-${n++}`;
  return id;
};

const catColor = id => `var(--${(CATS.find(c => c.id === id) || CATS[0]).color})`;
const catLabel = id => (CATS.find(c => c.id === id) || CATS[0]).label;

function addList(label) {
  const t = label.trim();
  if (!t) return;
  const cat = { id: uniqueCatId(t), label: t, color: PALETTE[CATS.length % PALETTE.length] };
  CATS.push(cat);
  saveLists();
  state.composerCat = cat.id;
  closeOverlay();
  render();
}

async function deleteList(id) {
  if (CATS.length <= 1) return;
  const idx = CATS.findIndex(c => c.id === id);
  if (idx === -1) return;
  const [removed] = CATS.splice(idx, 1);
  const fallback = CATS[0];
  saveLists();
  const affected = state.todos.filter(td => td.category === id);
  for (const td of affected) { td.category = fallback.id; await dbPut('todos', td); }
  if (state.catFilter === id) state.catFilter = 'all';
  if (state.composerCat === id) state.composerCat = fallback.id;
  closeOverlay();
  render();
  toast(`Deleted “${removed.label}”`);
}

/* ================= icons =================
   One family: 24-box, 1.6 stroke, round caps. Filled shapes are never mixed in. */
const svg = d => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  calendar: svg('<rect x="3.25" y="4.75" width="17.5" height="16" rx="3"/><path d="M3.25 9.5h17.5M8.5 3v3.5M15.5 3v3.5"/>'),
  tasks: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="m8 12.3 2.6 2.6L16 9.4"/>'),
  papers: svg('<path d="M7.5 3.5h6.2L18 7.8v9.7a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 5 17.5v-11A2.5 2.5 0 0 1 7.5 3.5Z"/><path d="M13.4 3.6v4.3h4.4M8.8 13h5.4M8.8 16.2h3.6"/>'),
  plus: svg('<path d="M12 5.5v13M5.5 12h13"/>'),
  chevD: svg('<path d="m6.5 9.5 5.5 5 5.5-5"/>'),
  chevL: svg('<path d="m14 6-5.5 6 5.5 6"/>'),
  chevR: svg('<path d="m10 6 5.5 6L10 18"/>'),
  search: svg('<circle cx="11" cy="11" r="6.25"/><path d="m15.6 15.6 4 4"/>'),
  close: svg('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>'),
  trash: svg('<path d="M4.5 7h15M9.5 7V5.2A1.7 1.7 0 0 1 11.2 3.5h1.6A1.7 1.7 0 0 1 14.5 5.2V7M6.8 7l.8 12.1a1.7 1.7 0 0 0 1.7 1.6h5.4a1.7 1.7 0 0 0 1.7-1.6L17.2 7"/>'),
  upload: svg('<path d="M12 16V4.5M7.5 9 12 4.5 16.5 9M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15"/>'),
  check: svg('<path d="m5.5 12.5 4.2 4.2 8.8-9.4"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.25"/><path d="M12 7.5V12l3 1.8"/>'),
  due: svg('<path d="M12 4.2 21 19H3Z"/><path d="M12 10v4M12 16.6v.2"/>'),
  grid: svg('<rect x="3.75" y="3.75" width="7" height="7" rx="2"/><rect x="13.25" y="3.75" width="7" height="7" rx="2"/><rect x="3.75" y="13.25" width="7" height="7" rx="2"/><rect x="13.25" y="13.25" width="7" height="7" rx="2"/>'),
  list: svg('<path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  folder: svg('<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h3L11.5 7.5h6A2.5 2.5 0 0 1 20 10v6.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5Z"/>'),
  image: svg('<rect x="3.75" y="4.75" width="16.5" height="14.5" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.4-4.2 3.1 2.9 2.6-2.4L20 17.6"/>'),
  arrow: svg('<path d="M5 12h13M13 6.5 18.5 12 13 17.5"/>'),
  box: svg('<rect x="3.5" y="8.5" width="17" height="12" rx="2"/><path d="M3.5 8.5 12 3.5 20.5 8.5"/><path d="M12 14.5V21"/>'),
  dots: svg('<circle cx="6" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18" cy="12" r="1.1"/>'),
  edit: svg('<path d="M4.5 19.5h4l9.4-9.4a2.1 2.1 0 0 0 0-3l-1-1a2.1 2.1 0 0 0-3 0L4.5 15.5Z"/><path d="m14.4 6.6 3 3"/>'),
  health: svg('<g transform="rotate(-45 12 12)"><rect x="2.9" y="8.6" width="18.2" height="6.8" rx="3.4"/><path d="M12 8.6v6.8"/></g>'),
  visit: svg('<path d="M3.5 12h3.4l2.2-5.4 3.4 10.8 2.3-5.4h5.7"/>'),
  person: svg('<circle cx="12" cy="8.4" r="3.7"/><path d="M4.9 20.2c.8-3.8 3.6-5.8 7.1-5.8s6.3 2 7.1 5.8"/>'),
  copy: svg('<rect x="8.6" y="8.6" width="11.4" height="11.4" rx="2.6"/><path d="M15.4 5.6a2.1 2.1 0 0 0-2.1-2.1H6.1A2.6 2.6 0 0 0 3.5 6.1v7.2a2.1 2.1 0 0 0 2.1 2.1"/>'),
bookmark: svg('<path d="M6.6 4.5h10.8a1 1 0 0 1 1 1v14.4l-6.4-3.9-6.4 3.9V5.5a1 1 0 0 1 1-1Z"/>'),
  link: svg('<path d="M10.3 13.7a3.9 3.9 0 0 0 5.6 0l2.7-2.7a3.9 3.9 0 1 0-5.6-5.6l-1.3 1.3"/><path d="M13.7 10.3a3.9 3.9 0 0 0-5.6 0l-2.7 2.7a3.9 3.9 0 1 0 5.6 5.6l1.3-1.3"/>'),
  tag: svg('<path d="M4 10.7V5.6A1.6 1.6 0 0 1 5.6 4h5.1a2 2 0 0 1 1.4.6l7 7a2 2 0 0 1 0 2.8l-5.1 5.1a2 2 0 0 1-2.8 0l-7-7a2 2 0 0 1-.6-1.4Z"/><path d="M8.3 8.3h.01"/>'),
  rules: svg('<path d="M4 7h4M12 7h8M4 17h8M16 17h4M4 12h12M20 12h.01"/><circle cx="10" cy="7" r="1.9"/><circle cx="14" cy="17" r="1.9"/><circle cx="18" cy="12" r="1.9"/>'),
  external: svg('<path d="M14.2 4.5h5.3v5.3M19.5 4.5 11.4 12.6"/><path d="M18 14.6v3.9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2h3.9"/>'),
  note: svg('<rect x="4.75" y="3.75" width="14.5" height="16.5" rx="2.5"/><path d="M8.75 3.75v16.5M12.25 9h4M12.25 12.5h4"/>'),
  book: svg('<path d="M5.25 18.9V6.4a2.65 2.65 0 0 1 2.65-2.65h10.85V16.5H7.9a2.65 2.65 0 0 0-2.65 2.65v0A2.35 2.35 0 0 0 7.6 21.5h11.15"/>'),
  undo: svg('<path d="M4.5 9.5h9.25a5.5 5.5 0 0 1 0 11H9.5"/><path d="M8 5.75 4.5 9.5 8 13.25"/>'),
  redo: svg('<path d="M19.5 9.5h-9.25a5.5 5.5 0 0 0 0 11h4.25"/><path d="M16 5.75 19.5 9.5 16 13.25"/>'),
  bold: svg('<path d="M8 4.5v15M8 4.5h4.6a3.5 3.5 0 0 1 0 7H8M8 11.5h5.4a4 4 0 0 1 0 8H8"/>'),
  italic: svg('<path d="M10.5 4.5h7M6.5 19.5h7M14.5 4.5l-5 15"/>'),
  under: svg('<path d="M6.75 4v6.25a5.25 5.25 0 0 0 10.5 0V4M5.5 20h13"/>'),
  strike: svg('<path d="M4.5 12h15M16.3 7.1c-.6-1.6-2.3-2.6-4.4-2.6-2.5 0-4.3 1.3-4.3 3.2 0 .9.4 1.6 1.1 2.2M7.7 16.9c.6 1.6 2.3 2.6 4.4 2.6 2.5 0 4.3-1.3 4.3-3.2 0-.8-.3-1.5-.9-2"/>'),
  olist: svg('<path d="M9.75 6h10.5M9.75 12h10.5M9.75 18h10.5"/><path d="M3.9 4.85 5.4 4v4M3.8 10.4h2.7l-2.7 3.2h2.9M3.8 16h2.2a1.2 1.2 0 0 1 .4 2.33A1.2 1.2 0 0 1 6 20.7H3.8"/>'),
  todo: svg('<rect x="3.75" y="3.9" width="6.1" height="6.1" rx="1.9"/><path d="m5.7 7 1.2 1.2 2.1-2.4M13.25 7h7M13.25 17h7"/><rect x="3.75" y="14" width="6.1" height="6.1" rx="1.9"/>'),
  alignL: svg('<path d="M4 6h16M4 11.5h10.5M4 17h13.5"/>'),
  alignC: svg('<path d="M4 6h16M6.75 11.5h10.5M5.25 17h13.5"/>'),
  alignR: svg('<path d="M4 6h16M9.5 11.5H20M6.5 17H20"/>'),
  hrule: svg('<path d="M4 12h16M9.25 6.25h5.5M9.25 17.75h5.5"/>'),
  marker: svg('<path d="M12.9 5.1 18.9 11.1 10.85 19.15H7.05L4.85 16.95Z"/><path d="m15.4 2.6 6 6M4 21.5h9.5"/>'),
  eraser: svg('<path d="m13.7 4.95-8.9 8.9a2 2 0 0 0 0 2.83l2.52 2.52a2 2 0 0 0 1.41.6h4.07l7.1-7.1a2 2 0 0 0 0-2.83l-3.37-3.37a2 2 0 0 0-2.83 0Z"/><path d="m8.6 10.05 5.85 5.85"/>'),
};

/* ================= storage ================= */
const STORES = ['events', 'todos', 'papers', 'people', 'meds', 'visits', 'bookmarks', 'notes'];

let db;
let sync = null;   /* set at boot once a household key exists; null = local only */

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mokashi-os', 5);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of [...STORES, 'meta']) {
        if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/* Records carry updatedAt so two devices can agree on which edit is newer, and
   deletes leave a tombstone behind rather than vanishing — a row that is gone
   locally is indistinguishable from one that never arrived, and sync has to
   tell those apart. dbAll hides tombstones so the rest of the app, which only
   ever wants live records, needs no changes. */
const dbAllRaw = store => new Promise((res, rej) => {
  const r = db.transaction(store).objectStore(store).getAll();
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const dbAll = async store => (await dbAllRaw(store)).filter(r => !r.deleted);

const dbWrite = (store, fn) => new Promise((res, rej) => {
  const t = db.transaction(store, 'readwrite');
  fn(t.objectStore(store));
  t.oncomplete = res; t.onerror = () => rej(t.error);
});

const dbPut = async (store, obj, opts) => {
  if (!opts?.fromSync) obj.updatedAt = Date.now();
  await dbWrite(store, s => s.put(obj));
  if (!opts?.fromSync) sync?.nudge();
};

/* A tombstone drops the record's payload — for papers that is the whole photo,
   which we would otherwise keep paying for on a device that deleted it. */
const dbDel = async (store, id, opts) => {
  await dbWrite(store, s => s.put({ id, deleted: true, updatedAt: Date.now() }));
  if (!opts?.fromSync) sync?.nudge();
};

/* The `meta` store holds sync bookkeeping and the household key itself. A
   non-extractable CryptoKey survives structured cloning into IndexedDB, so the
   passphrase is typed once per device and never written down anywhere. */
const metaGet = async key => {
  const r = await new Promise((res, rej) => {
    const q = db.transaction('meta').objectStore('meta').get(key);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return r?.value;
};
const metaSet = (key, value) => dbWrite('meta', s => s.put({ id: key, value }));
const metaDel = key => dbWrite('meta', s => s.delete(key));

/* Browsers evict "best effort" storage: Safari clears script-writable storage
   after seven days without a visit, and Chrome drops it under disk pressure.
   Neither is acceptable for the only copy of a household's records. */
async function claimPersistence() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return null; }
}

/* ================= state ================= */
const now = new Date();
const prefs = (() => { try { return JSON.parse(localStorage.getItem('mokashi-prefs') || '{}'); } catch { return {}; } })();
const savePrefs = () => { try { localStorage.setItem('mokashi-prefs', JSON.stringify({ view: state.view, paperView: state.paperView, paperBox: state.paperBox, person: state.person, markView: state.markView, noteId: state.noteId, noteBook: state.noteBook })); } catch { /* private mode */ } };

const state = {
  view: ['calendar', 'tasks', 'papers', 'health', 'bookmarks', 'notes'].includes(prefs.view) ? prefs.view : 'calendar',
  events: [], todos: [], papers: [],
  people: [], meds: [], visits: [],
  bookmarks: [],
  notes: [],
  noteId: prefs.noteId || null,
  noteBook: prefs.noteBook || 'all',
  noteQuery: '',
  focusNoteTitle: false,
  markTags: [],
  markView: prefs.markView === 'tag' ? 'tag' : 'recent',
  markText: '',
  focusMark: false,
  person: prefs.person || 'all',
  showAllVisits: false,
  calYear: now.getFullYear(), calMonth: now.getMonth(),
  selDate: todayStr(),
  taskTab: 'open',
  catFilter: 'all',
  composerCat: CATS[0]?.id || 'household',
  composerText: '',
  focusComposer: false,
  paperView: prefs.paperView === 'list' ? 'list' : 'grid',
  paperBox: prefs.paperBox || 'all',
  paperFolder: 'all',
  fileQueue: [],
  syncStatus: 'off',
  syncDetail: null,
};

/* The picture formats a phone camera or a scanner actually produces. Anything
   outside this list is offered as a download rather than rendered, because a
   blob: URL borrows this origin and a file is not always what it claims. */
const SAFE_IMAGE = /^image\/(png|jpeg|jpg|gif|webp|avif|heic|heif|bmp)$/i;

/* object URLs: one pool per lifetime so an open overlay never has its src revoked */
let urlsView = [], urlsOverlay = [];
const urlFor = (blob, pool) => { const u = URL.createObjectURL(blob); pool.push(u); return u; };
const revoke = pool => { pool.forEach(u => URL.revokeObjectURL(u)); pool.length = 0; };

const eventsOn = d => state.events.filter(e => e.date === d).sort((a, b) => ((a.time || '99') < (b.time || '99') ? -1 : 1));
const openTodos = () => state.todos.filter(t => !t.done);
const nextDeadline = () => state.events
  .filter(e => e.type === 'deadline' && e.date >= todayStr())
  .sort((a, b) => (a.date < b.date ? -1 : 1))[0];

/* ================= shell ================= */
function renderSidebar() {
  const counts = {
    tasks: openTodos().length,
    papers: state.papers.length,
    health: healthAlerts().length,
    bookmarks: state.bookmarks.length,
    notes: state.notes.length,
  };
  const item = (view, icon, label, count) => `
    <button class="nav-item" data-act="nav" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}>
      ${icon}<span>${label}</span>${count ? `<span class="count num">${count}</span>` : ''}
    </button>`;

  const tasksOn = state.view === 'tasks' && state.catFilter === 'all';

  const lists = CATS.map(c => {
    const n = openTodos().filter(td => td.category === c.id).length;
    const on = state.view === 'tasks' && state.catFilter === c.id;
    return `<div class="nav-item sub" style="--c:${catColor(c.id)}" ${on ? 'data-on="true"' : ''}>
      <button class="cat-btn" data-act="cat" data-cat="${c.id}" ${on ? 'aria-current="page"' : ''}>
        <i class="swatch"></i><span class="lbl">${esc(c.label)}</span>${n ? `<span class="count num">${n}</span>` : ''}
      </button>
      <button class="list-del" data-act="list-del" data-cat="${c.id}" aria-label="Delete ${esc(c.label)}">${ICON.close}</button>
    </div>`;
  }).join('');

  /* Only headings that actually hold something get a rail entry, and only the
     busiest six — a sidebar that lists every tag is a tag cloud, not a shelf. */
  const marksOn = state.view === 'bookmarks' && !state.markTags.length;
  const tagCounts = new Map();
  state.bookmarks.forEach(b => tagList(b).forEach(t => { if (TAG_COLOR[t]) tagCounts.set(t, (tagCounts.get(t) || 0) + 1); }));
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => (b[1] - a[1]) || byTag(a[0], b[0]))
    .slice(0, 6)
    .map(([t, n]) => {
      const on = state.view === 'bookmarks' && state.markTags.length === 1 && state.markTags[0] === t;
      return `<div class="nav-item sub" style="--c:${tagColor(t)}" ${on ? 'data-on="true"' : ''}>
        <button class="cat-btn" data-act="mark-only" data-tag="${esc(t)}" ${on ? 'aria-current="page"' : ''}>
          <i class="swatch"></i><span class="lbl">${esc(t)}</span><span class="count num">${n}</span>
        </button>
      </div>`;
    }).join('');

  const size = state.papers.reduce((n, p) => n + (p.blob?.size || 0), 0);
  const storage = state.papers.length
    ? `<strong>${state.papers.length} ${state.papers.length === 1 ? 'paper' : 'papers'}</strong> · ${bytes(size)}`
    : '<strong>Nothing filed yet</strong>';

  $('#sidebar').innerHTML = `
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">M</div>
      <div class="brand-text">
        <div class="brand-name">Mokashi</div>
        <div class="brand-sub">Household records</div>
      </div>
    </div>

    <div class="new-wrap">
      <button class="new-btn" data-act="new-menu">${ICON.plus}<span>New</span>${ICON.chevD.replace('class="icon"', 'class="icon chev"')}</button>
    </div>

    ${item('calendar', ICON.calendar, 'Calendar', 0)}

    <button class="nav-item" data-act="nav" data-view="tasks" ${tasksOn ? 'aria-current="page"' : ''}>
      ${ICON.tasks}<span>Tasks</span>${counts.tasks ? `<span class="count num">${counts.tasks}</span>` : ''}
    </button>
    <div class="nav-tree">
      ${lists}
      <button class="nav-add-list" data-act="list-new">${ICON.plus}<span>New list</span></button>
    </div>

    <button class="nav-item" data-act="nav" data-view="notes" ${state.view === 'notes' && state.noteBook === 'all' ? 'aria-current="page"' : ''}>
      ${ICON.note}<span>Notes</span>${counts.notes ? `<span class="count num">${counts.notes}</span>` : ''}
    </button>
    ${NBOOKS.length ? `<div class="nav-tree">${NBOOKS.map(b => {
      const n = notesIn(b.name).length;
      const on = state.view === 'notes' && state.noteBook === b.name;
      return `<div class="nav-item sub" style="--c:var(--${b.color})" ${on ? 'data-on="true"' : ''}>
        <button class="cat-btn" data-act="nbook" data-book="${esc(b.name)}" ${on ? 'aria-current="page"' : ''}>
          <i class="swatch"></i><span class="lbl">${esc(b.name)}</span>${n ? `<span class="count num">${n}</span>` : ''}
        </button>
      </div>`;
    }).join('')}</div>` : ''}

    ${item('health', ICON.health, 'Health', counts.health)}
    ${item('papers', ICON.papers, 'Papers', counts.papers)}

    <button class="nav-item" data-act="nav" data-view="bookmarks" ${marksOn ? 'aria-current="page"' : ''}>
      ${ICON.bookmark}<span>Bookmarks</span>${counts.bookmarks ? `<span class="count num">${counts.bookmarks}</span>` : ''}
    </button>
    ${topTags.length ? `<div class="nav-tree">${topTags}</div>` : ''}

    <div class="side-foot">
      ${storage}<br>${syncLine()}
      <div class="foot-acts">
        <button class="foot-btn" data-act="sync-open">${sync ? 'Sync' : 'Turn on sync'}</button>
        <button class="foot-btn" data-act="backup-export">Back up</button>
        <button class="foot-btn" data-act="backup-import">Restore</button>
      </div>
    </div>`;
}

/* Deliberately quiet. Sync working is the expected case and should not announce
   itself; only trouble is worth a colour. */
function syncLine() {
  if (!sync) return 'Kept on this device only.';
  switch (state.syncStatus) {
    case 'syncing': return 'Syncing…';
    case 'error': return '<span class="warn">Sync paused — retrying</span>';
    default: return state.syncDetail?.at
      ? `Synced ${new Date(state.syncDetail.at).toLocaleTimeString(L, { hour: 'numeric', minute: '2-digit' })}`
      : 'Sync on';
  }
}

function renderTopbar() {
  const titles = { calendar: ['Calendar', ICON.calendar], tasks: ['Tasks', ICON.tasks], papers: ['Papers', ICON.papers], health: ['Health', ICON.health], bookmarks: ['Bookmarks', ICON.bookmark], notes: ['Notes', ICON.note] };
  const [title, icon] = titles[state.view];

  let actions = '';
  if (state.view === 'calendar') {
    actions = `
      <button class="btn" data-act="cal-today">Today</button>
      <button class="btn btn--icon" data-act="cal-prev" aria-label="Previous month">${ICON.chevL}</button>
      <button class="btn btn--icon" data-act="cal-next" aria-label="Next month">${ICON.chevR}</button>`;
  } else if (state.view === 'tasks') {
    const o = openTodos().length, d = state.todos.length - o;
    actions = `<div class="seg" role="tablist">
      <button role="tab" data-act="task-tab" data-tab="open" aria-selected="${state.taskTab === 'open'}">Open <span class="count num">${o}</span></button>
      <button role="tab" data-act="task-tab" data-tab="done" aria-selected="${state.taskTab === 'done'}">Done <span class="count num">${d}</span></button>
    </div>`;
  } else if (state.view === 'papers' && state.paperBox !== 'all' && state.papers.length) {
    actions = `<div class="seg">
      <button data-act="paper-view" data-mode="grid" aria-selected="${state.paperView === 'grid'}" aria-label="Grid">${ICON.grid}</button>
      <button data-act="paper-view" data-mode="list" aria-selected="${state.paperView === 'list'}" aria-label="List">${ICON.list}</button>
    </div>`;
  } else if (state.view === 'bookmarks' && state.bookmarks.length) {
    actions = `<div class="seg" role="tablist">
      <button role="tab" data-act="mark-view" data-mode="recent" aria-selected="${state.markView === 'recent'}">Recent</button>
      <button role="tab" data-act="mark-view" data-mode="tag" aria-selected="${state.markView === 'tag'}">By tag</button>
    </div>`;
  }

  let trail = '';
  if (state.view === 'papers' && state.paperBox !== 'all') {
    trail = `<span class="sep">/</span><span>${esc(state.paperBox === '__everything' ? 'All papers' : (state.paperBox === '__unsorted' ? 'Unsorted' : state.paperBox))}</span>`;
  } else if (state.view === 'bookmarks' && state.markTags.length) {
    trail = state.markTags.map(t => `<span class="sep">/</span><span>${esc(t === '__none' ? 'untagged' : t)}</span>`).join('')
      + `<button class="crumb-clear" data-act="mark-filter" data-tag="all" aria-label="Clear filters">${ICON.close}</button>`;
  } else if (state.view === 'notes' && state.noteBook !== 'all') {
    trail = `<span class="sep">/</span><span>${esc(state.noteBook)}</span>`;
  }

  $('#topbar').innerHTML = `
    <button class="btn btn--icon menu-btn" data-act="nav-open" aria-label="Sections">${ICON.menu}</button>
    <div class="crumb">${icon}${title}${trail}</div>
    <div class="top-actions">
      ${actions}
      <button class="search-btn" data-act="palette">${ICON.search}<span class="lbl">Search</span><kbd>⌘K</kbd></button>
    </div>`;
}

function eventRow(ev, opts = {}) {
  const lead = ev.type === 'deadline'
    ? `<span class="lead due num">Due</span>`
    : `<span class="lead num">${ev.time ? fmtTime(ev.time) : 'All day'}</span>`;
  const trail = opts.date ? `<span class="trail num">${fmtShort(ev.date)}</span>` : '';
  return `<li><button class="row" data-act="event-open" data-id="${ev.id}">
    ${lead}<span class="body title">${esc(ev.title)}</span>${trail}
  </button></li>`;
}

/* ================= Calendar ================= */
function renderCalendar() {
  const { calYear: y, calMonth: m } = state;
  const t = todayStr();
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const start = addDays(toDateStr(first), -offset);

  let cells = '';
  for (let i = 0; i < 42; i++) {
    const ds = addDays(start, i);
    const d = fromDateStr(ds);
    const outside = d.getMonth() !== m;
    const evs = eventsOn(ds);
    const marks = healthMarks(ds);
    const room = Math.max(1, 3 - Math.min(marks.length, 2));
    const chips = evs.slice(0, room).map(e => `<span class="evchip ${e.type === 'deadline' ? 'deadline' : ''}">
        ${e.time && e.type !== 'deadline' ? `<span class="t">${fmtTime(e.time)}</span>` : ''}
        <span class="nm">${esc(e.title)}</span></span>`).join('')
      + marks.slice(0, 2).map(k => `<span class="evchip mark"><span class="nm">${esc(k.title)}</span></span>`).join('');
    const hidden = Math.max(0, evs.length - room) + Math.max(0, marks.length - 2);
    const more = hidden ? `<span class="evmore">${hidden} more</span>` : '';
    const cls = ['day', outside ? 'outside' : '', ds === t ? 'today' : '', ds === state.selDate ? 'sel' : ''].filter(Boolean).join(' ');
    cells += `<button class="${cls}" data-act="cal-day" data-date="${ds}" aria-label="${fmtFull(ds)}">
      <span class="dnum">${d.getDate()}</span>${chips}${more}</button>`;
  }

  const sel = state.selDate;
  const selEvs = eventsOn(sel);
  const selMarks = healthMarks(sel);
  const relative = relDay(sel);
  const count = selEvs.length + selMarks.length;
  const markRows = selMarks.map(k => `<li><button class="row" data-act="mark-open" data-id="${k.personId}">
    <span class="lead">${k.kind}</span>
    <span class="body title">${esc(k.subject)}</span>
    ${manyPeople() ? `<span class="trail">${personTag(k.personId, true)}</span>` : ''}
  </button></li>`).join('');

  return `<div class="cal-wrap">
    <div class="cal-main">
      <p class="sec">${fmtMonth(y, m)}</p>
      <div class="weekdays">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    </div>
    <aside class="cal-rail">
      <h2>${fmtFull(sel)}</h2>
      <p class="sub">${cap(relative)}${count ? ` · ${count} ${count === 1 ? 'entry' : 'entries'}` : ''}</p>
      ${count
        ? `<ul class="stack">${selEvs.map(e => eventRow(e)).join('')}${markRows}</ul>`
        : '<p class="empty">Nothing on this day.</p>'}
      <button class="btn ${count ? '' : 'btn--primary'}" data-act="new-event" data-type="appointment" data-date="${sel}">${ICON.plus}Add to this day</button>
    </aside>
  </div>`;
}

/* ================= Tasks ================= */
function renderTasks() {
  const f = state.catFilter;
  const match = td => f === 'all' || td.category === f;
  const list = state.todos.filter(td => (state.taskTab === 'open' ? !td.done : td.done) && match(td))
    .sort((a, b) => b.createdAt - a.createdAt);

  const chips = `<div class="filters">
    <button class="chip" data-act="cat" data-cat="all" aria-pressed="${f === 'all'}">All</button>
    ${CATS.map(c => `<button class="chip" data-act="cat" data-cat="${c.id}" style="--c:${catColor(c.id)}" aria-pressed="${f === c.id}"><i class="swatch"></i>${c.label}</button>`).join('')}
  </div>`;

  const row = td => `
    <li><div class="row task ${td.done ? 'done' : ''}">
      <button class="tog" data-act="task-toggle" data-id="${td.id}" aria-pressed="${td.done}">
        <span class="box">${ICON.check}</span>
        <span class="title">${esc(td.text)}</span>
      </button>
      <span class="trail">
        <span class="tag" style="--c:${catColor(td.category)}">${catLabel(td.category)}</span>
        <button class="kill" data-act="task-del" data-id="${td.id}" aria-label="Delete ${esc(td.text)}">${ICON.trash}</button>
      </span>
    </div></li>`;

  const composer = `
    <div class="composer">
      <input id="composer" type="text" placeholder="Add a task and press Enter" autocomplete="off" value="${esc(state.composerText)}">
      <span class="picker">
        ${CATS.map(c => `<button class="pick" data-act="composer-cat" data-cat="${c.id}" style="--c:${catColor(c.id)}" aria-pressed="${state.composerCat === c.id}" aria-label="${c.label}" title="${c.label}"><i></i></button>`).join('')}
      </span>
      <button class="btn--icon go" data-act="composer-add" aria-label="Add task">${ICON.arrow}</button>
    </div>`;

  const emptyCopy = state.taskTab === 'done'
    ? 'Nothing ticked off yet.'
    : f === 'all'
      ? 'The list is clear.'
      : `Nothing under ${catLabel(f)} right now.`;

  const doneCount = state.todos.filter(td => td.done).length;

  return `<div class="page">
    <div class="page-head">
      <h1>Tasks</h1>
      ${state.taskTab === 'done' && doneCount ? '<button class="btn" data-act="clear-done">Clear the done list</button>' : ''}
    </div>
    ${chips}
    ${state.taskTab === 'open' ? composer : ''}
    ${list.length ? `<ul class="stack">${list.map(row).join('')}</ul>` : `<p class="empty">${emptyCopy}</p>`}
  </div>`;
}

/* ================= Papers ================= */
const shotFor = p => (p.thumb ? urlFor(p.thumb, urlsView) : (p.type.startsWith('image/') ? urlFor(p.blob, urlsView) : null));

function paperMeta(p, showBox) {
  const parts = [];
  if (showBox && p.box) parts.push(esc(p.box));
  if (p.folder) parts.push(esc(p.folder));
  parts.push(fmtFiled(p.createdAt));
  parts.push(bytes(p.blob.size));
  return parts.join(' · ');
}

function paperBody(list, showBox) {
  return state.paperView === 'grid'
    ? `<div class="paper-grid">${list.map(p => {
        const src = shotFor(p);
        return `<button class="paper" data-act="paper-open" data-id="${p.id}">
          ${src ? `<img class="shot" src="${src}" alt="">` : `<div class="shot doc">${ICON.papers}</div>`}
          <span class="nm">${esc(p.name)}</span>
          <span class="meta num">${paperMeta(p, showBox)}</span>
        </button>`;
      }).join('')}</div>`
    : `<ul class="stack paper-list">${list.map(p => {
        const src = shotFor(p);
        return `<li><button class="row" data-act="paper-open" data-id="${p.id}">
          <span class="lead">${src ? `<img class="shot-sm" src="${src}" alt="">` : ICON.papers}</span>
          <span class="body title">${esc(p.name)}</span>
          <span class="trail num">${paperMeta(p, showBox)}</span>
        </button></li>`;
      }).join('')}</ul>`;
}

/* --- the shelf: one card per collection --- */
function collCard(name) {
  const items = papersIn(name).sort((a, b) => b.createdAt - a.createdAt);
  const size = items.reduce((n, p) => n + (p.blob?.size || 0), 0);
  const tiles = items.length
    ? items.slice(0, 3).map(p => {
        const src = shotFor(p);
        return src ? `<img class="s" src="${src}" alt="">` : `<span class="s doc">${ICON.papers}</span>`;
      }).join('')
    : `<span class="s s--wide">${ICON.box}</span>`;
  const label = name || 'Unsorted';
  const meta = items.length ? `${plural(items.length, 'paper', 'papers')} · ${bytes(size)}` : 'Empty';
  return `<div class="coll" style="--c:${boxColor(name)}">
    <button class="coll-open" data-act="box" data-box="${name ? esc(name) : '__unsorted'}" aria-label="Open ${esc(label)}">
      <span class="coll-shots">${tiles}</span>
      <span class="coll-foot">
        <span class="coll-name"><i class="swatch"></i>${esc(label)}</span>
        <span class="coll-meta num">${cap(meta)}</span>
      </span>
    </button>
    ${name ? `<button class="coll-more" data-act="coll-menu" data-box="${esc(name)}" aria-label="Options for ${esc(label)}">${ICON.dots}</button>` : ''}
  </div>`;
}

function renderShelf() {
  const unsorted = state.papers.filter(p => !p.box).length;

  if (!BOXES.length && !state.papers.length) {
    return `<div class="page" style="max-width:760px">
      <div class="page-head"><h1>Papers</h1></div>
      <p class="empty">Make a box for each kind of paperwork you keep. Then every bill, letter and receipt you photograph lands somewhere you can find it again.</p>
      <div class="cta-row">
        <button class="btn btn--primary btn--lg" data-act="coll-new">${ICON.box}Name your own</button>
        <button class="btn btn--lg" data-act="papers-add">${ICON.upload}Just add a paper</button>
      </div>
    </div>`;
  }

  return `<div class="page" style="max-width:1100px">
    <div class="page-head">
      <h1>Papers</h1>
      <div class="head-actions">
        <button class="btn" data-act="coll-new">${ICON.box}New box</button>
        <button class="btn" data-act="papers-add">${ICON.upload}Add papers</button>
      </div>
    </div>
    <div class="coll-grid">
      ${BOXES.map(b => collCard(b.name)).join('')}
      ${unsorted ? collCard('') : ''}
      <button class="coll coll--new" data-act="coll-new">${ICON.plus}New box</button>
    </div>
    ${state.papers.length ? `<button class="link shelf-all" data-act="box" data-box="__everything">Show all ${state.papers.length} papers${ICON.arrow}</button>` : ''}
  </div>`;
}

function renderPapers() {
  if (state.paperBox === 'all') return renderShelf();

  const everything = state.paperBox === '__everything';
  const name = everything ? null : (state.paperBox === '__unsorted' ? '' : state.paperBox);
  if (!everything && name && !boxRec(name)) { state.paperBox = 'all'; return renderShelf(); }

  const inBox = everything ? state.papers : papersIn(name);
  const folders = [...new Set(inBox.map(p => p.folder).filter(Boolean))].sort();
  const loose = inBox.filter(p => !p.folder).length;
  const inFolder = state.paperFolder === 'all'
    ? inBox
    : inBox.filter(p => (state.paperFolder === '__loose' ? !p.folder : p.folder === state.paperFolder));
  const list = inFolder.slice().sort((a, b) => b.createdAt - a.createdAt);

  const title = everything ? 'All papers' : (name || 'Unsorted');
  const size = inBox.reduce((n, p) => n + (p.blob?.size || 0), 0);

  const folderChips = folders.length ? `<div class="filters">
    <button class="chip" data-act="folder" data-folder="all" aria-pressed="${state.paperFolder === 'all'}">Everything <span class="num">${inBox.length}</span></button>
    ${folders.map(fo => `<button class="chip" data-act="folder" data-folder="${esc(fo)}" aria-pressed="${state.paperFolder === fo}">${ICON.folder}${esc(fo)} <span class="num">${inBox.filter(p => p.folder === fo).length}</span></button>`).join('')}
    ${loose ? `<button class="chip" data-act="folder" data-folder="__loose" aria-pressed="${state.paperFolder === '__loose'}">Unfiled <span class="num">${loose}</span></button>` : ''}
  </div>` : '';

  const emptyCopy = name
    ? `Nothing in ${esc(title)} yet. Photograph the next one that lands on the mat and file it here.`
    : 'This folder is empty.';

  return `<div class="page" style="max-width:1100px">
    <button class="back" data-act="box" data-box="all">${ICON.chevL}All boxes</button>
    <div class="page-head">
      <div class="head-title">
        <h1 class="coll-title" style="--c:${everything ? 'var(--faint)' : boxColor(name)}">
          ${everything ? '' : '<i class="swatch"></i>'}${esc(title)}
        </h1>
        <p class="page-sub num">${inBox.length ? `${cap(plural(inBox.length, 'paper', 'papers'))} · ${bytes(size)}` : 'Nothing filed here yet'}</p>
      </div>
      <div class="head-actions">
        ${name ? `<button class="btn btn--icon" data-act="coll-menu" data-box="${esc(name)}" aria-label="Options for ${esc(title)}">${ICON.dots}</button>` : ''}
        <button class="btn" data-act="papers-add">${ICON.upload}Add papers</button>
      </div>
    </div>
    ${folderChips}
    ${list.length ? paperBody(list, everything) : `<p class="empty">${emptyCopy}</p>`}
  </div>`;
}

/* ================= Health =================
   The calendar owns anything scheduled and Papers owns anything photographed.
   This page owns the one thing neither can answer: what is being taken right
   now, when it runs out, and what was said at the last visit. */
const FREQ = [
  { v: 1, label: 'Once a day' },
  { v: 2, label: 'Twice a day' },
  { v: 3, label: 'Three times a day' },
  { v: 4, label: 'Four times a day' },
  { v: 0.5, label: 'Every other day' },
  { v: 0, label: 'Only when needed' },
];
const freqLabel = v => (FREQ.find(f => f.v === Number(v)) || FREQ[0]).label;

const personRec = id => state.people.find(p => p.id === id);
const personName = id => personRec(id)?.name || 'Someone';
const firstName = id => personName(id).split(' ')[0];
const poss = n => (/s$/i.test(n) ? `${n}’` : `${n}’s`);
const manyPeople = () => state.people.length > 1;

const liveMeds = () => state.meds.filter(m => m.active !== false);
const minePerson = list => (state.person === 'all' ? list : list.filter(x => x.personId === state.person));
const visitsFor = id => state.visits.filter(v => v.personId === id);

/* how long the box in the cupboard lasts */
function medSupply(m) {
  const per = Number(m.perDay);
  const qty = Number(m.qty);
  if (!per || !qty || !m.collected) return null;
  const days = Math.floor(qty / per);
  const runsOut = addDays(m.collected, days);
  return { days, runsOut, left: daysBetween(todayStr(), runsOut) };
}

const medState = m => {
  const s = medSupply(m);
  if (!s) return 'open';
  if (s.left < 0) return 'out';
  if (s.left <= 7) return 'low';
  return 'ok';
};

const supplyWord = m => {
  const s = medSupply(m);
  if (!s) return 'As needed';
  if (s.left < 0) return 'Ran out';
  if (s.left === 0) return 'Last day';
  return `${s.left} ${s.left === 1 ? 'day' : 'days'}`;
};

/* everything on this page that wants doing, most urgent first */
function healthAlerts() {
  const out = [];
  for (const m of liveMeds()) {
    const s = medSupply(m);
    if (!s || s.left > 7) continue;
    const none = !Number(m.repeats);
    out.push({
      urg: s.left < 0 ? 'now' : 'soon',
      sort: s.left,
      personId: m.personId,
      text: s.left < 0
        ? `${m.name} ran out ${relDay(s.runsOut)}`
        : `${m.name} runs out ${relDay(s.runsOut)}${none ? ' — no repeats left' : ''}`,
      act: none ? 'health-script' : 'med-collect',
      id: m.id,
      label: none ? 'Book a doctor' : 'Collected it',
    });
  }
  for (const v of state.visits) {
    if (!v.review) continue;
    const gap = daysBetween(todayStr(), v.review);
    if (gap > 21) continue;
    out.push({
      urg: gap < 0 ? 'now' : 'soon',
      sort: gap,
      personId: v.personId,
      text: gap < 0
        ? `Review with ${v.who} was due ${relDay(v.review)}`
        : `Review with ${v.who} ${relDay(v.review)}`,
      act: 'visit-book',
      id: v.id,
      label: 'Book it',
    });
  }
  return out.sort((a, b) => a.sort - b.sort);
}

/* dates this page contributes to the calendar — derived, never stored twice */
function healthMarks(ds) {
  const out = [];
  for (const m of liveMeds()) {
    const s = medSupply(m);
    if (s && s.runsOut === ds) out.push({ kind: 'Refill', title: `${m.name} runs out`, subject: `${m.name}${m.dose ? ` ${m.dose}` : ''}`, personId: m.personId });
  }
  for (const v of state.visits) {
    if (v.review === ds) out.push({ kind: 'Review', title: `Review with ${v.who}`, subject: v.who, personId: v.personId });
  }
  return out;
}

/* the name only earns its place when the list holds more than one person */
const personTag = (id, always) => (manyPeople() && (always || state.person === 'all')
  ? `<span class="tag tag--who">${esc(firstName(id))}</span>` : '');

function medRow(m) {
  const s = medSupply(m);
  const bits = [freqLabel(m.perDay)];
  if (s) bits.push(`out ${fmtShort(s.runsOut)}`);
  bits.push(Number(m.repeats) ? `${plural(Number(m.repeats), 'repeat', 'repeats')} left` : 'no repeats left');
  return `<li><div class="row med" data-state="${medState(m)}">
    <button class="med-open" data-act="med-open" data-id="${m.id}">
      <span class="title">${esc(m.name)}${m.dose ? ` <em>${esc(m.dose)}</em>` : ''}</span>
      <span class="sub">${bits.join(' · ')}</span>
    </button>
    <span class="trail">
      ${personTag(m.personId)}
      <span class="state num">${supplyWord(m)}</span>
      <button class="quick" data-act="med-collect" data-id="${m.id}">Collected</button>
    </span>
  </div></li>`;
}

function visitRow(v) {
  return `<li><button class="row visit" data-act="visit-open" data-id="${v.id}">
    <span class="lead num">${fmtShort(v.date)}</span>
    <span class="body">
      <span class="title">${esc(v.reason || 'Visit')}</span>
      <span class="sub">${esc(v.who)}${v.outcome ? ` — ${esc(v.outcome)}` : ''}</span>
    </span>
    <span class="trail">${personTag(v.personId)}${v.review ? `<span class="state num ${daysBetween(todayStr(), v.review) < 0 ? 'is-due' : ''}">Review ${fmtShort(v.review)}</span>` : ''}</span>
  </button></li>`;
}

function personCard(p) {
  const meds = liveMeds().filter(m => m.personId === p.id).length;
  const line = (label, value) => `<div class="fact"><dt>${label}</dt><dd>${value ? esc(value) : '<span class="none">Not written down</span>'}</dd></div>`;
  return `<section class="person-card">
    <div class="pc-head">
      <span class="mono-av">${esc(p.name.slice(0, 1).toUpperCase())}</span>
      <div>
        <h2>${esc(p.name)}</h2>
        <p class="page-sub num">${p.dob ? `Born ${fmtDM(p.dob)} ${fromDateStr(p.dob).getFullYear()} · ` : ''}${plural(meds, 'medicine', 'medicines')} · ${plural(visitsFor(p.id).length, 'visit', 'visits')}</p>
      </div>
      <div class="pc-actions">
        <button class="btn btn--icon" data-act="person-edit" data-id="${p.id}" aria-label="Edit ${esc(p.name)}">${ICON.edit}</button>
        <button class="btn" data-act="person-copy" data-id="${p.id}">${ICON.copy}Copy for the doctor</button>
      </div>
    </div>
    <dl class="pc-facts">
      ${line('Allergies', p.allergies)}
      ${line('Ongoing', p.conditions)}
      ${line('NHI number', p.nhi)}
    </dl>
  </section>`;
}

function renderHealth() {
  if (!state.people.length) {
    return `<div class="page" style="max-width:760px">
      <div class="page-head"><h1>Health</h1></div>
      <p class="empty">Put down who you keep track of — yourself, your parents, the kids. Then this page tells you what runs out on Thursday and what the doctor said last time, without anyone having to remember it.</p>
      <div class="cta-row">
        <button class="btn btn--primary btn--lg" data-act="person-new">${ICON.person}Add someone</button>
      </div>
    </div>`;
  }

  if (state.person !== 'all' && !personRec(state.person)) state.person = 'all';

  const people = `<div class="filters">
    ${state.people.length > 1 ? `<button class="chip" data-act="person" data-id="all" aria-pressed="${state.person === 'all'}">Everyone</button>` : ''}
    ${state.people.map(p => `<button class="chip" data-act="person" data-id="${p.id}" aria-pressed="${state.person === p.id}">${esc(firstName(p.id))}</button>`).join('')}
    <button class="chip chip--add" data-act="person-new" aria-label="Add someone">${ICON.plus}</button>
  </div>`;

  const alerts = healthAlerts().filter(a => state.person === 'all' || a.personId === state.person);
  const attn = alerts.length ? `<section class="attn">
    <p class="sec">Needs doing <span class="count num">${alerts.length}</span></p>
    <ul>${alerts.map(a => `<li class="a-row" data-urg="${a.urg}">
      <i class="dot"></i>
      <span class="txt">${esc(a.text)}</span>
      ${state.person === 'all' ? personTag(a.personId) : ''}
      <button class="btn" data-act="${a.act}" data-id="${a.id}">${a.label}</button>
    </li>`).join('')}</ul>
  </section>` : '';

  const meds = minePerson(liveMeds()).sort((a, b) => {
    const sa = medSupply(a), sb = medSupply(b);
    if (!sa) return 1;
    if (!sb) return -1;
    return sa.left - sb.left;
  });
  const stopped = minePerson(state.meds).filter(m => m.active === false).length;

  const who = state.person === 'all' ? '' : ` for ${firstName(state.person)}`;
  const medsBlock = `
    <p class="sec sec-rule">On repeat <span class="count num">${meds.length}</span></p>
    ${meds.length
      ? `<ul class="stack">${meds.map(medRow).join('')}</ul>`
      : `<p class="empty">Nothing on repeat${who}. Add a medicine and this page will count the days down for you.</p>`}
    <div class="cta-row">
      <button class="btn" data-act="med-new">${ICON.plus}Add a medicine</button>
      ${stopped ? `<button class="link" data-act="med-stopped">Show ${plural(stopped, 'medicine', 'medicines')} no longer taken</button>` : ''}
    </div>`;

  const visits = minePerson(state.visits).sort((a, b) => (a.date < b.date ? 1 : -1));
  const shown = state.showAllVisits ? visits : visits.slice(0, 5);
  const visitsBlock = `
    <p class="sec sec-rule">Visits <span class="count num">${visits.length}</span></p>
    ${shown.length
      ? `<ul class="stack">${shown.map(visitRow).join('')}</ul>`
      : `<p class="empty">No visits written down yet. Log what was said at the next one — it is the thing nobody can recall at the one after that.</p>`}
    <div class="cta-row">
      <button class="btn" data-act="visit-new">${ICON.plus}Log a visit</button>
      ${visits.length > shown.length ? `<button class="link" data-act="visits-all">Show all ${visits.length}</button>` : ''}
    </div>`;

  return `<div class="page" style="max-width:900px">
    <div class="page-head">
      <h1>Health</h1>
      <div class="head-actions">
        <button class="btn" data-act="visit-new">${ICON.visit}Log a visit</button>
        <button class="btn btn--primary" data-act="med-new">${ICON.plus}Add medicine</button>
      </div>
    </div>
    ${people}
    ${attn}
    ${state.person !== 'all' ? personCard(personRec(state.person)) : ''}
    ${medsBlock}
    ${visitsBlock}
  </div>`;
}

/* ================= render ================= */
/* ================= Bookmarks =================
   Every other page here files things you typed. This one files things you
   pasted, so the filing has to happen without you. `autoTags` is a pure
   function of the canonical address: same link in, same tags out, on any
   device, forever. No fetching, no guessing, no model. The tables below are
   the whole vocabulary — a closed set, so tags never fragment into
   docs/documentation/reference for the same idea.

   A bookmark stores only what a rule cannot know: the tags you added and the
   ones you muted. Everything else is derived at render, which is why editing a
   rule re-files every matching site at once and nothing ever needs migrating. */

/* ---- the vocabulary ----
   Ten headings carry colour because colour encodes meaning here; everything
   else is a plain grey tag. A site's colour is its first heading in this
   order, so two links to the same place always read the same. */
const TAG_COLOR = {
  government: 'c-slate',
  health: 'c-health',
  money: 'c-household',
  work: 'c-work',
  dev: 'c-indigo',
  learning: 'c-company',
  shopping: 'c-shopping',
  news: 'c-gold',
  home: 'c-rust',
  social: 'c-rose',
};
const HEADINGS = Object.keys(TAG_COLOR);
const tagColor = t => (TAG_COLOR[t] ? `var(--${TAG_COLOR[t]})` : 'var(--faint)');
const headingOf = tags => HEADINGS.find(h => tags.includes(h)) || '';
const tagRank = t => (TAG_COLOR[t] ? HEADINGS.indexOf(t) : 100);
const byTag = (a, b) => (tagRank(a) - tagRank(b)) || (a < b ? -1 : a > b ? 1 : 0);

/* ---- 1. canonical form ----
   Two people copy the same page and get two different strings: one has a
   tracking tail, one has www, one has a trailing slash. Canonicalising first
   is what makes both the tags and the duplicate check reliable. */
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const URL_SHAPE = /^(https?:\/\/)?(localhost(:\d{2,5})?([/?#]|$)|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,24}(:\d{2,5})?([/?#]|$))/i;
const TRACK_PREFIX = /^(utm_|oly_|hsa_|pk_|mtm_|matomo_|at_|_hs)/;
const TRACK_EXACT = new Set(['fbclid', 'gclid', 'gbraid', 'wbraid', 'msclkid', 'dclid', 'yclid', 'twclid', 'igshid', 'mkt_tok', 'mc_cid', 'mc_eid', 'ref_src', 'ref_url', 'spm', 'si', 'feature', 'trk', 'icid', 'ito', 'cmpid', 'ncid', 'sref', 'share_id', 'ck_subscriber_id']);
const HOST_TRIM = /^(www\d?|m|mobile|amp)\./;

function canonUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || !URL_SHAPE.test(s)) return null;
  let u;
  try { u = new URL(HAS_SCHEME.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  u.hostname = u.hostname.toLowerCase().replace(HOST_TRIM, '');

  const keep = [...u.searchParams.entries()].filter(([k]) => !TRACK_PREFIX.test(k) && !TRACK_EXACT.has(k.toLowerCase()));
  keep.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));   /* stable: order in, order out */
  u.search = '';
  keep.forEach(([k, v]) => u.searchParams.append(k, v));

  const path = u.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  const hash = u.hash === '#' ? '' : u.hash;   /* a real anchor is part of the address; a bare # is not */
  return `${u.protocol}//${u.host}${path}${u.search}${hash}`;
}

/* Registrable domain. Without the two-part list, stuff.co.nz reads as co.nz
   and every New Zealand site collapses into one. */
const MULTI_TLD = new Set(['co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz', 'school.nz', 'health.nz', 'geek.nz', 'kiwi.nz', 'iwi.nz', 'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk', 'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au', 'co.za', 'org.za', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'co.in', 'com.br', 'com.mx', 'com.sg', 'com.hk', 'com.tw', 'co.kr', 'co.il', 'co.id', 'com.cn', 'edu.cn', 'gov.cn', 'com.tr', 'com.ar', 'co.th', 'com.my', 'com.ph', 'com.vn', 'com.pk', 'com.sa', 'com.ua', 'co.ke', 'com.ng']);

const hostOf = url => { try { return new URL(url).hostname.replace(HOST_TRIM, ''); } catch { return ''; } };
function domainOf(host) {
  const p = host.split('.');
  if (p.length <= 2) return host;
  return (MULTI_TLD.has(p.slice(-2).join('.')) ? p.slice(-3) : p.slice(-2)).join('.');
}
const siteName = url => domainOf(hostOf(url)).split('.')[0] || hostOf(url);

/* ---- 2. the rule tables ----
   Ordered by how much they know. A named site knows most; a loose word in the
   address knows least, so it only ever adds detail on top. */
const DOMAIN_RULES = {
  /* code and the things built with it */
  'github.com': ['dev', 'code'], 'gitlab.com': ['dev', 'code'], 'bitbucket.org': ['dev', 'code'],
  'stackoverflow.com': ['dev', 'reference'], 'stackexchange.com': ['dev', 'reference'],
  'npmjs.com': ['dev', 'reference'], 'pypi.org': ['dev', 'reference'], 'crates.io': ['dev', 'reference'],
  'mozilla.org': ['dev', 'docs', 'reference'], 'w3.org': ['dev', 'reference'], 'whatwg.org': ['dev', 'reference'],
  'caniuse.com': ['dev', 'reference'], 'regex101.com': ['dev', 'tools'], 'jsonformatter.org': ['dev', 'tools'],
  'codepen.io': ['dev', 'tools'], 'codesandbox.io': ['dev', 'tools'], 'jsfiddle.net': ['dev', 'tools'],
  'replit.com': ['dev', 'tools'], 'stackblitz.com': ['dev', 'tools'],
  'react.dev': ['dev', 'docs'], 'vuejs.org': ['dev', 'docs'], 'svelte.dev': ['dev', 'docs'],
  'nodejs.org': ['dev', 'docs'], 'python.org': ['dev', 'docs'], 'rust-lang.org': ['dev', 'docs'],
  'typescriptlang.org': ['dev', 'docs'], 'tailwindcss.com': ['dev', 'docs'], 'nextjs.org': ['dev', 'docs'],
  'docker.com': ['dev', 'tools'], 'kubernetes.io': ['dev', 'docs'], 'postgresql.org': ['dev', 'docs'],
  'sqlite.org': ['dev', 'docs'], 'redis.io': ['dev', 'docs'], 'mongodb.com': ['dev', 'docs'],
  'vercel.com': ['dev', 'cloud'], 'netlify.com': ['dev', 'cloud'], 'cloudflare.com': ['dev', 'cloud'],
  'digitalocean.com': ['dev', 'cloud'], 'heroku.com': ['dev', 'cloud'], 'supabase.com': ['dev', 'cloud'],
  'firebase.google.com': ['dev', 'cloud'], 'aws.amazon.com': ['dev', 'cloud'], 'azure.microsoft.com': ['dev', 'cloud'],
  'anthropic.com': ['dev', 'ai'], 'claude.ai': ['dev', 'ai'], 'openai.com': ['dev', 'ai'],
  'huggingface.co': ['dev', 'ai'], 'kaggle.com': ['dev', 'ai'], 'arxiv.org': ['learning', 'reading'],

  /* work */
  'slack.com': ['work'], 'zoom.us': ['work'], 'notion.so': ['work'], 'linear.app': ['work'],
  'atlassian.net': ['work'], 'atlassian.com': ['work'], 'asana.com': ['work'], 'trello.com': ['work'],
  'monday.com': ['work'], 'clickup.com': ['work'], 'basecamp.com': ['work'], 'miro.com': ['work'],
  'figma.com': ['work', 'design'], 'calendly.com': ['work', 'calendar'], 'docusign.com': ['work', 'legal'],
  'linkedin.com': ['work', 'jobs'], 'seek.co.nz': ['work', 'jobs'], 'indeed.com': ['work', 'jobs'],
  'trademe.co.nz': ['shopping'], 'salesforce.com': ['work'], 'hubspot.com': ['work'], 'mailchimp.com': ['work'],

  /* the everyday services */
  'google.com': ['tools'], 'docs.google.com': ['work', 'files'], 'drive.google.com': ['work', 'files'],
  'mail.google.com': ['mail'], 'calendar.google.com': ['calendar'], 'maps.google.com': ['maps'],
  'dropbox.com': ['files'], 'icloud.com': ['files'], 'onedrive.live.com': ['files'], 'office.com': ['work', 'files'],
  'outlook.com': ['mail'], 'apple.com': ['shopping'], 'microsoft.com': ['tools'],

  /* money */
  'anz.co.nz': ['money', 'banking'], 'asb.co.nz': ['money', 'banking'], 'bnz.co.nz': ['money', 'banking'],
  'westpac.co.nz': ['money', 'banking'], 'kiwibank.co.nz': ['money', 'banking'], 'tsb.co.nz': ['money', 'banking'],
  'sbsbank.co.nz': ['money', 'banking'], 'coop.co.nz': ['money', 'banking'],
  'ird.govt.nz': ['government', 'money', 'tax'], 'sorted.org.nz': ['money', 'reference'],
  'xero.com': ['money', 'work'], 'myob.com': ['money', 'work'], 'stripe.com': ['money', 'dev'],
  'paypal.com': ['money'], 'wise.com': ['money'], 'revolut.com': ['money'],
  'sharesies.nz': ['money'], 'kernelwealth.co.nz': ['money'], 'simplicity.kiwi': ['money'],
  'aa.co.nz': ['home', 'car', 'insurance'], 'tower.co.nz': ['money', 'insurance'],
  'aainsurance.co.nz': ['money', 'insurance'], 'state.co.nz': ['money', 'insurance'],

  /* government and the paperwork it generates */
  'govt.nz': ['government'], 'nzta.govt.nz': ['government', 'car'], 'realme.govt.nz': ['government'],
  'msd.govt.nz': ['government'], 'immigration.govt.nz': ['government'], 'passports.govt.nz': ['government'],
  'companiesoffice.govt.nz': ['government', 'work'], 'consumerprotection.govt.nz': ['government', 'reference'],
  'tenancy.govt.nz': ['government', 'property'], 'aucklandcouncil.govt.nz': ['government', 'home'],
  'wellington.govt.nz': ['government', 'home'], 'ccc.govt.nz': ['government', 'home'],

  /* health */
  'healthify.nz': ['health', 'reference'], 'healthpoint.co.nz': ['health'], 'health.govt.nz': ['government', 'health'],
  'tewhatuora.govt.nz': ['government', 'health'], 'medsafe.govt.nz': ['government', 'health'],
  'nhs.uk': ['health', 'reference'], 'mayoclinic.org': ['health', 'reference'], 'healthline.com': ['health', 'reference'],
  'webmd.com': ['health', 'reference'], 'drugs.com': ['health', 'reference'], 'pubmed.ncbi.nlm.nih.gov': ['health', 'learning'],
  'unichem.co.nz': ['health', 'shopping'], 'lifepharmacy.co.nz': ['health', 'shopping'], 'chemistwarehouse.co.nz': ['health', 'shopping'],

  /* home and the running of it */
  'countdown.co.nz': ['shopping', 'food'], 'woolworths.co.nz': ['shopping', 'food'],
  'paknsave.co.nz': ['shopping', 'food'], 'newworld.co.nz': ['shopping', 'food'], 'thewarehouse.co.nz': ['shopping'],
  'mitre10.co.nz': ['home', 'shopping'], 'bunnings.co.nz': ['home', 'shopping'], 'placemakers.co.nz': ['home', 'shopping'],
  'kmart.co.nz': ['shopping'], 'briscoes.co.nz': ['shopping'], 'noelleeming.co.nz': ['shopping'],
  'pbtech.co.nz': ['shopping', 'dev'], 'amazon.com': ['shopping'], 'ebay.com': ['shopping'],
  'aliexpress.com': ['shopping'], 'etsy.com': ['shopping'], 'temu.com': ['shopping'],
  'mercury.co.nz': ['home', 'utilities'], 'contact.co.nz': ['home', 'utilities'],
  'genesisenergy.co.nz': ['home', 'utilities'], 'meridianenergy.co.nz': ['home', 'utilities'],
  'electrickiwi.co.nz': ['home', 'utilities'], 'powerswitch.org.nz': ['home', 'utilities', 'reference'],
  'spark.co.nz': ['home', 'utilities'], 'one.nz': ['home', 'utilities'], '2degrees.nz': ['home', 'utilities'],
  'nzpost.co.nz': ['home'], 'trademe.co.nz.property': ['property'], 'realestate.co.nz': ['property'],
  'oneroof.co.nz': ['property'], 'homes.co.nz': ['property'], 'qv.co.nz': ['property'],

  /* news and reading */
  'nzherald.co.nz': ['news'], 'stuff.co.nz': ['news'], 'rnz.co.nz': ['news'], '1news.co.nz': ['news'],
  'tvnz.co.nz': ['news'], 'newsroom.co.nz': ['news'], 'thespinoff.co.nz': ['news'], 'interest.co.nz': ['news', 'money'],
  'bbc.com': ['news'], 'bbc.co.uk': ['news'], 'theguardian.com': ['news'], 'nytimes.com': ['news'],
  'reuters.com': ['news'], 'apnews.com': ['news'], 'ft.com': ['news', 'money'], 'economist.com': ['news'],
  'bloomberg.com': ['news', 'money'], 'wsj.com': ['news', 'money'], 'aljazeera.com': ['news'],
  'theverge.com': ['news', 'dev'], 'techcrunch.com': ['news', 'dev'], 'arstechnica.com': ['news', 'dev'],
  'wired.com': ['news', 'dev'], 'news.ycombinator.com': ['news', 'dev', 'forum'],
  'wikipedia.org': ['reference'], 'medium.com': ['reading'], 'substack.com': ['reading'], 'dev.to': ['dev', 'blog'],
  'goodreads.com': ['reading'], 'gutenberg.org': ['reading'],

  /* people and their feeds */
  'x.com': ['social'], 'twitter.com': ['social'], 'facebook.com': ['social'], 'instagram.com': ['social'],
  'reddit.com': ['social', 'forum'], 'tiktok.com': ['social', 'video'], 'threads.net': ['social'],
  'discord.com': ['social'], 'whatsapp.com': ['social'], 'telegram.org': ['social'], 'bsky.app': ['social'],
  'pinterest.com': ['social', 'design'], 'nextdoor.com': ['social', 'home'],

  /* watching and listening */
  'youtube.com': ['video'], 'youtu.be': ['video'], 'vimeo.com': ['video'], 'twitch.tv': ['video'],
  'netflix.com': ['entertainment', 'video'], 'disneyplus.com': ['entertainment', 'video'],
  'primevideo.com': ['entertainment', 'video'], 'neontv.co.nz': ['entertainment', 'video'],
  'spotify.com': ['music'], 'music.apple.com': ['music'], 'soundcloud.com': ['music'], 'bandcamp.com': ['music'],
  'imdb.com': ['entertainment', 'reference'], 'letterboxd.com': ['entertainment'],

  /* learning */
  'coursera.org': ['learning'], 'udemy.com': ['learning'], 'edx.org': ['learning'],
  'khanacademy.org': ['learning'], 'duolingo.com': ['learning'], 'brilliant.org': ['learning'],
  'ocw.mit.edu': ['learning'], 'leetcode.com': ['learning', 'dev'], 'frontendmasters.com': ['learning', 'dev'],

  /* going places */
  'airnewzealand.co.nz': ['travel'], 'jetstar.com': ['travel'], 'qantas.com': ['travel'],
  'booking.com': ['travel'], 'airbnb.com': ['travel'], 'expedia.com': ['travel'], 'skyscanner.com': ['travel'],
  'tripadvisor.com': ['travel'], 'at.govt.nz': ['government', 'travel'], 'metlink.org.nz': ['travel'],
  'metservice.com': ['weather'], 'niwa.co.nz': ['weather'], 'doc.govt.nz': ['government', 'travel'],

  /* food */
  'allrecipes.com': ['food', 'recipe'], 'bbcgoodfood.com': ['food', 'recipe'],
  'seriouseats.com': ['food', 'recipe'], 'nzherald.co.nz.bite': ['food', 'recipe'],
  'cooking.nytimes.com': ['food', 'recipe'], 'ubereats.com': ['food', 'shopping'],
  'hellofresh.co.nz': ['food', 'shopping'], 'myfoodbag.co.nz': ['food', 'shopping'],

  /* design */
  'dribbble.com': ['design'], 'behance.net': ['design'], 'mobbin.com': ['design'],
  'unsplash.com': ['design', 'photos'], 'fonts.google.com': ['design', 'tools'],
  'coolors.co': ['design', 'tools'], 'awwwards.com': ['design'],
};

/* Address endings. A .govt.nz link is official whatever else it is about. */
const TLD_RULES = [
  ['govt.nz', ['government', 'nz']],
  ['ac.nz', ['learning', 'nz']],
  ['school.nz', ['learning', 'nz']],
  ['health.nz', ['health', 'nz']],
  ['co.nz', ['nz']], ['net.nz', ['nz']], ['org.nz', ['nz']], ['nz', ['nz']],
  ['gov.uk', ['government']], ['gov.au', ['government']], ['gov', ['government']],
  ['ac.uk', ['learning']], ['edu.au', ['learning']], ['edu', ['learning']],
];

/* Subdomains are the most honest label a site gives itself. */
const SUB_RULES = [
  ['docs', ['docs', 'reference']], ['doc', ['docs', 'reference']], ['developer', ['dev', 'docs']],
  ['developers', ['dev', 'docs']], ['api', ['dev', 'docs']], ['dev', ['dev']],
  ['blog', ['blog', 'reading']], ['news', ['news']], ['help', ['support']], ['support', ['support']],
  ['mail', ['mail']], ['webmail', ['mail']], ['calendar', ['calendar']], ['drive', ['files']],
  ['maps', ['maps']], ['status', ['status']], ['shop', ['shopping']], ['store', ['shopping']],
  ['careers', ['jobs', 'work']], ['jobs', ['jobs', 'work']], ['learn', ['learning']],
  ['academy', ['learning']], ['community', ['forum']], ['forum', ['forum']], ['forums', ['forum']],
  ['wiki', ['reference']], ['my', ['account']], ['account', ['account']], ['accounts', ['account']],
  ['login', ['login', 'account']], ['secure', ['account']], ['portal', ['account']],
  ['app', ['tools']], ['dashboard', ['tools']], ['admin', ['tools']],
];

/* What the path says the page is. Tested against the lowercased path only —
   never the title, so renaming a bookmark can never move it. */
const PATH_RULES = [
  [/^\/(docs|documentation|reference|manual|guide|guides)(\/|$)/, ['docs', 'reference'], 'the address starts with /docs'],
  [/^\/api(\/|$)/, ['docs', 'dev'], 'the address starts with /api'],
  [/^\/(blog|posts|post|article|articles|stories)(\/|$)/, ['blog', 'reading'], 'the address starts with /blog'],
  [/^\/(news)(\/|$)/, ['news'], 'the address starts with /news'],
  [/^\/(pricing|plans|plan)(\/|$)/, ['pricing'], 'the address starts with /pricing'],
  [/^\/(careers|jobs|vacancies)(\/|$)/, ['jobs', 'work'], 'the address starts with /careers'],
  [/^\/(help|support|faq|contact)(\/|$)/, ['support'], 'the address starts with /help'],
  [/^\/(terms|privacy|legal|policy|policies)(\/|$)/, ['legal'], 'the address starts with /terms'],
  [/^\/(login|signin|sign-in|auth|sso)(\/|$)/, ['login', 'account'], 'the address starts with /login'],
  [/^\/(settings|account|profile|billing|subscription)(\/|$)/, ['account'], 'the address starts with /account'],
  [/^\/(download|downloads|releases)(\/|$)/, ['download'], 'the address starts with /download'],
  [/^\/(search|results|s)(\/|$)/, ['search'], 'the address is a search'],
  [/^\/(wiki|w)(\/|$)/, ['reference'], 'the address starts with /wiki'],
  [/^\/(watch|video|videos|embed)(\/|$)/, ['video'], 'the address points at video'],
  [/^\/(shop|store|product|products|cart|checkout|order|orders)(\/|$)/, ['shopping'], 'the address is a shop page'],
  [/^\/(recipe|recipes)(\/|$)/, ['recipe', 'food'], 'the address is a recipe'],
  [/^\/(issues|pull|pulls|commit|commits|tree|blob|releases|actions)(\/|$)/, ['code', 'dev'], 'the address is a code page'],
  [/^\/(status|incidents|uptime)(\/|$)/, ['status'], 'the address is a status page'],
  [/^\/(courses|course|lessons|tutorial|tutorials|learn)(\/|$)/, ['learning'], 'the address is a course page'],
  [/^\/(events|event|calendar)(\/|$)/, ['calendar'], 'the address is an event page'],
  [/^\/(maps?|directions|place)(\/|$)/, ['maps'], 'the address is a map'],
];

/* Files that happen to live at a URL still deserve to be findable by kind. */
const EXT_RULES = {
  pdf: ['pdf', 'files'], doc: ['files'], docx: ['files'], rtf: ['files'], txt: ['files'],
  csv: ['spreadsheet', 'files'], xls: ['spreadsheet', 'files'], xlsx: ['spreadsheet', 'files'],
  ppt: ['files'], pptx: ['files'],
  zip: ['download'], dmg: ['download'], pkg: ['download'], exe: ['download'], deb: ['download'],
  png: ['photos'], jpg: ['photos'], jpeg: ['photos'], gif: ['photos'], webp: ['photos'], svg: ['design'],
  mp4: ['video'], mov: ['video'], mp3: ['music'], wav: ['music'],
};

/* Last and least: a whole word in the address. Only exact tokens count, so
   "carpet" never reads as "car". */
const WORD_RULES = {
  recipe: ['recipe', 'food'], recipes: ['recipe', 'food'], cooking: ['food'], baking: ['food'], restaurant: ['food'],
  bank: ['money', 'banking'], banking: ['money', 'banking'], invoice: ['money'], invoices: ['money'],
  billing: ['money'], receipt: ['money'], receipts: ['money'], payment: ['money'], payments: ['money'],
  insurance: ['money', 'insurance'], mortgage: ['money', 'property'], kiwisaver: ['money'],
  tax: ['money', 'tax'], taxes: ['money', 'tax'], gst: ['money', 'tax'], paye: ['money', 'tax'],
  doctor: ['health'], clinic: ['health'], medical: ['health'], pharmacy: ['health'], prescription: ['health'],
  dentist: ['health'], dental: ['health'], hospital: ['health'], vaccine: ['health'], symptoms: ['health'],
  school: ['learning'], college: ['learning'], university: ['learning'], enrolment: ['learning'],
  course: ['learning'], tutorial: ['learning'], homework: ['learning', 'kids'],
  garden: ['home', 'garden'], gardening: ['home', 'garden'], plumber: ['home'], electrician: ['home'],
  builder: ['home'], renovation: ['home'], mortgagee: ['property'], rental: ['property'], rentals: ['property'],
  property: ['property'], tenancy: ['property'], landlord: ['property'],
  car: ['car'], vehicle: ['car'], rego: ['car'], wof: ['car'], tyres: ['car'], mechanic: ['car'],
  flight: ['travel'], flights: ['travel'], hotel: ['travel'], hotels: ['travel'], holiday: ['travel'],
  booking: ['travel'], itinerary: ['travel'], passport: ['travel', 'government'], visa: ['travel', 'government'],
  pet: ['pets'], pets: ['pets'], vet: ['pets', 'health'], puppy: ['pets'],
  kids: ['kids'], child: ['kids'], children: ['kids'], baby: ['kids'], daycare: ['kids'],
  job: ['jobs'], jobs: ['jobs'], career: ['jobs'], resume: ['jobs'], cv: ['jobs'],
  llm: ['ai', 'dev'], gpt: ['ai', 'dev'], prompt: ['ai'], embeddings: ['ai', 'dev'],
  design: ['design'], typography: ['design'], font: ['design'], fonts: ['design'], icons: ['design'],
  music: ['music'], album: ['music'], playlist: ['music'], podcast: ['podcast'],
  movie: ['entertainment'], film: ['entertainment'], series: ['entertainment'], episode: ['entertainment'],
  rugby: ['sport'], cricket: ['sport'], football: ['sport'], netball: ['sport'], olympics: ['sport'],
  power: ['home', 'utilities'], electricity: ['home', 'utilities'], broadband: ['home', 'utilities'],
  council: ['government'], weather: ['weather'], forecast: ['weather'],
  forum: ['forum'], community: ['forum'], newsletter: ['reading'], archive: ['reference'],
};

/* ---- 3. your rules ----
   The one place the system bends. Pin a heading to a host and every link from
   it — past and future — carries it, because tags are derived, not stored. */
const TAG_RULES = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem('mokashi-tagrules') || '[]');
    return Array.isArray(raw) ? raw.filter(r => r && r.host && Array.isArray(r.tags)) : [];
  } catch { return []; }
})();
const saveTagRules = () => { try { localStorage.setItem('mokashi-tagrules', JSON.stringify(TAG_RULES)); } catch { /* private mode */ } };
const slugTag = s => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 22);

/* ---- 4. the function everything else leans on ---- */
const tagCache = new Map();
const clearTagCache = () => tagCache.clear();

function autoTags(url) {
  if (tagCache.has(url)) return tagCache.get(url);

  const found = new Map();                       /* tag -> why, first writer wins */
  const add = (tags, why) => { for (const t of tags) if (!found.has(t)) found.set(t, why); };
  const host = hostOf(url);
  let out = [];

  if (host) {
    const domain = domainOf(host);
    const subs = host.length > domain.length ? host.slice(0, -(domain.length + 1)).split('.') : [];
    let path = '';
    try { path = new URL(url).pathname.toLowerCase(); } catch { /* canonUrl already vetted it */ }

    for (const r of TAG_RULES) {
      if (host === r.host || domain === r.host || host.endsWith(`.${r.host}`)) add(r.tags, `your rule for ${r.host}`);
    }
    if (DOMAIN_RULES[host]) add(DOMAIN_RULES[host], `${host} is a known site`);
    if (DOMAIN_RULES[domain]) add(DOMAIN_RULES[domain], `${domain} is a known site`);
    for (const [suffix, tags] of TLD_RULES) {
      if (host === suffix || host.endsWith(`.${suffix}`)) add(tags, `addresses ending .${suffix}`);
    }
    for (const [name, tags] of SUB_RULES) if (subs.includes(name)) add(tags, `the ${name}. part of the address`);
    for (const [re, tags, why] of PATH_RULES) if (re.test(path)) add(tags, why);

    const ext = path.match(/\.([a-z0-9]{1,5})$/);
    if (ext && EXT_RULES[ext[1]]) add(EXT_RULES[ext[1]], `it ends in .${ext[1]}`);

    const words = new Set(`${host} ${path}`.split(/[^a-z0-9]+/).filter(w => w.length > 1));
    for (const w of words) if (WORD_RULES[w]) add(WORD_RULES[w], `“${w}” in the address`);

    out = [...found.entries()].map(([tag, why]) => ({ tag, why })).sort((a, b) => byTag(a.tag, b.tag));
  }

  tagCache.set(url, out);
  return out;
}

/* A bookmark's full tag set: what you added, what the rules found, less what
   you muted. Sorted the same way every time so rows stay comparable. */
function tagsFor(b) {
  const off = b.off || [];
  const seen = new Set();
  const mine = (b.tags || []).map(t => ({ tag: t, why: 'you added it', mine: true }));
  const auto = autoTags(b.url).filter(t => !off.includes(t.tag));
  return [...mine, ...auto]
    .filter(t => (seen.has(t.tag) ? false : seen.add(t.tag)))
    .sort((a, b2) => byTag(a.tag, b2.tag));
}
const tagList = b => tagsFor(b).map(t => t.tag);

/* ---- 5. reading what was pasted ----
   People paste "Look at this https://… " far more often than a bare URL, so
   words around a single link become its name instead of being thrown away. */
function parseLinks(text) {
  const parts = String(text || '').split(/[\s<>"']+/).filter(Boolean);
  const urls = [], words = [];
  for (const p of parts) {
    const trimmed = p.replace(/[),.;:]+$/, '');
    const c = canonUrl(trimmed);
    if (c) { if (!urls.includes(c)) urls.push(c); } else words.push(p);
  }
  const title = urls.length === 1 ? words.join(' ').replace(/^[-–—:|]+|[-–—:|]+$/g, '').trim() : '';
  return { urls, title };
}

/* A name derived from the address, so a bookmark is never called "Untitled".
   No network request is made to find the real title — this app does not phone
   anywhere, and a title that changes under you is worse than one you chose. */
function titleFrom(url) {
  let last = '';
  try {
    const segs = new URL(url).pathname.split('/').filter(Boolean);
    last = decodeURIComponent(segs[segs.length - 1] || '');
  } catch { /* ignore */ }
  last = last.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^[\d.]+$/.test(last) || last.length > 60) last = '';
  const site = cap(siteName(url));
  return last ? `${cap(last)} · ${site}` : site;
}

const markById = id => state.bookmarks.find(b => b.id === id);
const markMonogram = url => siteName(url).slice(0, 2).toUpperCase() || '??';

/* ---- 6. changing things ---- */
async function addBookmarks(text, titleOverride) {
  const { urls, title } = parseLinks(text);
  if (!urls.length) { toast('That is not an address I can open.'); return false; }

  const fresh = [], dupes = [];
  for (const url of urls) (state.bookmarks.some(b => b.url === url) ? dupes : fresh).push(url);

  if (!fresh.length) {
    const existing = state.bookmarks.find(b => b.url === urls[0]);
    toast(`Already saved as “${existing.title}”`);
    state.markText = '';
    render();
    return false;
  }

  const made = [];
  for (const url of fresh) {
    const b = {
      id: uid(), url,
      title: (urls.length === 1 ? (titleOverride || title) : '').slice(0, 90) || titleFrom(url),
      note: '', tags: [], off: [], opens: 0, openedAt: 0, createdAt: Date.now(),
    };
    await dbPut('bookmarks', b);
    state.bookmarks.push(b);
    made.push(b);
  }

  state.markText = '';
  state.focusMark = true;
  render();

  const first = made[0];
  const named = made.length === 1
    ? `Saved “${first.title}” under ${tagList(first).slice(0, 2).join(' + ') || 'no tag yet'}`
    : `Saved ${plural(made.length, 'site', 'sites')}${dupes.length ? `, skipped ${numWord(dupes.length)} already here` : ''}`;
  toast(named, async () => {
    for (const b of made) { await dbDel('bookmarks', b.id); }
    state.bookmarks = state.bookmarks.filter(b => !made.includes(b));
    render();
  });
  return true;
}

async function deleteBookmark(id) {
  const b = markById(id);
  if (!b) return;
  await dbDel('bookmarks', id);
  state.bookmarks = state.bookmarks.filter(x => x.id !== id);
  closeOverlay();
  render();
  toast(`Deleted “${b.title}”`, async () => { await dbPut('bookmarks', b); state.bookmarks.push(b); render(); });
}

async function visitBookmark(id) {
  const b = markById(id);
  if (!b) return;
  b.opens = (b.opens || 0) + 1;
  b.openedAt = Date.now();
  await dbPut('bookmarks', b);
  render();
}

/* Title and note are the only free text; they are saved before any tag edit so
   half-typed changes survive the dialog redrawing itself. */
async function saveMarkFields(id) {
  const b = markById(id);
  const form = $('#mark-form');
  if (!b || !form) return b;
  const fd = new FormData(form);
  b.title = String(fd.get('title') || '').trim().slice(0, 90) || titleFrom(b.url);
  b.note = String(fd.get('note') || '').trim();
  await dbPut('bookmarks', b);
  return b;
}

async function addMarkTag(id, raw, everywhere) {
  const b = markById(id);
  const tag = slugTag(raw);
  if (!b || !tag) return;
  await saveMarkFields(id);

  if (everywhere) {
    const host = domainOf(hostOf(b.url));
    const rule = TAG_RULES.find(r => r.host === host);
    if (rule) { if (!rule.tags.includes(tag)) rule.tags.push(tag); }
    else TAG_RULES.push({ host, tags: [tag] });
    saveTagRules();
    clearTagCache();
    b.off = (b.off || []).filter(t => t !== tag);
    await dbPut('bookmarks', b);
    toast(`Every ${host} link is now “${tag}”`);
  } else {
    if (!tagList(b).includes(tag)) { b.tags = [...(b.tags || []), tag]; await dbPut('bookmarks', b); }
    b.off = (b.off || []).filter(t => t !== tag);
  }
  render();
  openMarkDialog(id);
}

/* Removing a rule's tag from one site mutes it rather than deleting it — the
   rule still applies everywhere else, and the mute survives re-derivation. */
async function dropMarkTag(id, tag) {
  const b = markById(id);
  if (!b) return;
  await saveMarkFields(id);
  b.tags = (b.tags || []).filter(t => t !== tag);
  if (autoTags(b.url).some(t => t.tag === tag)) b.off = [...new Set([...(b.off || []), tag])];
  await dbPut('bookmarks', b);
  render();
  openMarkDialog(id);
}

async function restoreMarkTag(id, tag) {
  const b = markById(id);
  if (!b) return;
  await saveMarkFields(id);
  b.off = (b.off || []).filter(t => t !== tag);
  await dbPut('bookmarks', b);
  render();
  openMarkDialog(id);
}

function deleteTagRule(host) {
  const i = TAG_RULES.findIndex(r => r.host === host);
  if (i < 0) return;
  TAG_RULES.splice(i, 1);
  saveTagRules();
  clearTagCache();
  render();
  openRulesDialog();
}

/* ---- 7. the page ---- */
const tagChip = t => `<span class="tag" style="--c:${tagColor(t)}">${esc(t)}</span>`;

function markRow(b, tags) {
  const heading = headingOf(tags);
  const shown = tags.slice(0, 4);
  const extra = tags.length - shown.length;
  return `<li><div class="row mark" style="--c:${heading ? tagColor(heading) : 'var(--line-strong)'}">
    <a class="mark-open" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" data-act="mark-visit" data-id="${b.id}">
      <span class="mark-mono" aria-hidden="true">${esc(markMonogram(b.url))}</span>
      <span class="mark-body">
        <span class="title">${esc(b.title)}</span>
        <span class="sub num">${esc(hostOf(b.url))}${b.note ? ' · noted' : ''}${b.opens ? ` · opened ${b.opens}×` : ''}</span>
      </span>
    </a>
    <span class="trail">
      <span class="mark-tags">
        ${shown.map(t => `<button class="tag" style="--c:${tagColor(t)}" data-act="mark-filter" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
        ${extra ? `<span class="tag tag--more">+${extra}</span>` : ''}
      </span>
      <button class="quick" data-act="mark-edit" data-id="${b.id}" aria-label="Details for ${esc(b.title)}">${ICON.dots}</button>
    </span>
  </div></li>`;
}

function markPreview(text) {
  const { urls, title } = parseLinks(text);
  if (!String(text || '').trim()) {
    return `<span class="hint">Every link is filed by rule the moment you press Enter. Nothing is sent anywhere.</span>`;
  }
  if (!urls.length) return `<span class="hint">No address in that yet.</span>`;
  if (urls.length > 1) return `<span class="hint">${cap(plural(urls.length, 'link', 'links'))} ready — Enter files them all.</span>`;

  const url = urls[0];
  const dupe = state.bookmarks.find(b => b.url === url);
  if (dupe) return `<span class="hint">Already saved as “${esc(dupe.title)}”.</span>`;
  const tags = autoTags(url);
  return `<span class="hint">${esc(title || titleFrom(url))} →</span>
    ${tags.length ? tags.map(t => tagChip(t.tag)).join('') : '<span class="hint">files with no tag; you can add one after.</span>'}`;
}

function renderBookmarks() {
  const rows = state.bookmarks.map(b => ({ b, tags: tagList(b) }));
  const sel = state.markTags;

  const composer = `
    <div class="composer mark-composer">
      <span class="lead-icon">${ICON.link}</span>
      <input id="mark-url" type="text" placeholder="Paste a link and press Enter" autocomplete="off" spellcheck="false" value="${esc(state.markText)}">
      <button class="btn--icon go" data-act="mark-add" aria-label="Save this link">${ICON.arrow}</button>
    </div>
    <div class="mark-preview" id="mark-preview">${markPreview(state.markText)}</div>`;

  if (!state.bookmarks.length) {
    return `<div class="page" style="max-width:760px">
      <div class="page-head"><h1>Bookmarks</h1></div>
      <p class="empty">Sites you want back later — the power company login, the school newsletter, the recipe you keep losing. Paste one and it files itself: the address decides the tags, the same way every time.</p>
      ${composer}
    </div>`;
  }

  /* Facet counts come from what is actually saved, so the filter bar can never
     offer a heading that returns nothing. */
  const counts = new Map();
  let untagged = 0;
  rows.forEach(r => {
    if (!r.tags.length) untagged++;
    r.tags.forEach(t => counts.set(t, (counts.get(t) || 0) + 1));
  });
  /* Headings lead, then detail tags by weight. Past a couple of dozen sites a
     one-off tag stops being a useful filter and starts being a third row of
     chips, so it steps out of the bar — the sidebar and search still reach it,
     and any tag used twice comes straight back. */
  const floor = state.bookmarks.length > 24 ? 2 : 1;
  const facets = [...counts.entries()]
    .filter(([t, n]) => TAG_COLOR[t] || sel.includes(t) || n >= floor)
    .sort((a, b) => (tagRank(a[0]) - tagRank(b[0])) || (b[1] - a[1]) || byTag(a[0], b[0]));

  const chips = `<div class="filters filters--facets">
    <button class="chip" data-act="mark-filter" data-tag="all" aria-pressed="${!sel.length}">All <span class="num">${rows.length}</span></button>
    ${facets.map(([t, n]) => `<button class="chip" data-act="mark-filter" data-tag="${esc(t)}" style="--c:${tagColor(t)}" aria-pressed="${sel.includes(t)}">${TAG_COLOR[t] ? '<i class="swatch"></i>' : ''}${esc(t)} <span class="num">${n}</span></button>`).join('')}
    ${untagged ? `<button class="chip" data-act="mark-filter" data-tag="__none" aria-pressed="${sel.includes('__none')}">untagged <span class="num">${untagged}</span></button>` : ''}
  </div>`;

  const kept = rows.filter(r => sel.every(t => (t === '__none' ? !r.tags.length : r.tags.includes(t))));
  const recent = kept.slice().sort((a, b) => b.b.createdAt - a.b.createdAt);

  let body;
  if (!kept.length) {
    body = `<p class="empty">Nothing carries ${sel.map(t => `“${esc(t === '__none' ? 'untagged' : t)}”`).join(' and ')} yet.</p>`;
  } else if (state.markView === 'tag') {
    /* One site sits under one heading — its first, by the fixed order — so the
       page stays a shelf rather than the same link repeated six times. */
    const groups = new Map();
    recent.forEach(r => {
      const k = headingOf(r.tags) || r.tags[0] || '__none';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    body = [...groups.entries()]
      .sort((a, b) => (a[0] === '__none' ? 1 : b[0] === '__none' ? -1 : byTag(a[0], b[0])))
      .map(([k, items]) => `
        <p class="sec" style="--c:${k === '__none' ? 'var(--faint)' : tagColor(k)}">
          ${TAG_COLOR[k] ? '<i class="swatch"></i>' : ''}${esc(k === '__none' ? 'Untagged' : k)}
          <span class="count num">${items.length}</span>
        </p>
        <ul class="stack">${items.map(r => markRow(r.b, r.tags)).join('')}</ul>`)
      .join('');
  } else {
    body = `<ul class="stack">${recent.map(r => markRow(r.b, r.tags)).join('')}</ul>`;
  }

  return `<div class="page" style="max-width:1000px">
    <div class="page-head">
      <h1>Bookmarks</h1>
      <div class="head-actions">
        <button class="btn" data-act="mark-rules">${ICON.rules}Tagging</button>
      </div>
    </div>
    ${composer}
    ${chips}
    ${body}
  </div>`;
}

/* ---- 8. one site, up close ---- */
function openMarkDialog(id) {
  const b = markById(id);
  if (!b) return;
  const tags = tagsFor(b);
  const muted = (b.off || []).filter(t => autoTags(b.url).some(a => a.tag === t));
  const domain = domainOf(hostOf(b.url));

  const tagRows = tags.map(t => `<li>
      <span class="tag" style="--c:${tagColor(t.tag)}">${esc(t.tag)}</span>
      <span class="why">${esc(t.why)}</span>
      <button class="kill" data-act="mark-tag-off" data-id="${b.id}" data-tag="${esc(t.tag)}" aria-label="Remove ${esc(t.tag)}">${ICON.close}</button>
    </li>`).join('');

  const mutedRows = muted.map(t => `<li class="is-off">
      <span class="tag" style="--c:var(--faint)">${esc(t)}</span>
      <span class="why">muted here only</span>
      <button class="kill" data-act="mark-tag-on" data-id="${b.id}" data-tag="${esc(t)}" aria-label="Put ${esc(t)} back">${ICON.plus}</button>
    </li>`).join('');

  openScrim(`<div class="dialog dialog--wide" role="dialog" aria-modal="true" aria-label="${esc(b.title)}">
    <h2>${esc(b.title)}</h2>
    <p class="sub"><a class="link" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" data-act="mark-visit" data-id="${b.id}">${esc(b.url)}</a></p>

    <form id="mark-form" data-id="${b.id}">
      <div class="field">
        <label for="mark-title">Name</label>
        <input id="mark-title" type="text" name="title" value="${esc(b.title)}" autocomplete="off" maxlength="90">
      </div>
      <div class="field">
        <label for="mark-note">Note <span class="hint">— why you kept it</span></label>
        <textarea id="mark-note" name="note" rows="2" placeholder="Login is under Jay’s email">${esc(b.note || '')}</textarea>
      </div>

      <div class="field">
        <span class="lbl">Tags <span class="hint">— and where each one came from</span></span>
        <ul class="why-list">${tagRows || '<li><span class="why">No rule matched this address. Add a tag below.</span></li>'}${mutedRows}</ul>
      </div>

      <div class="field">
        <label for="mark-newtag">Add a tag</label>
        <div class="tag-add">
          <input id="mark-newtag" type="text" placeholder="school, garage, ${HEADINGS[2]}" autocomplete="off" maxlength="22">
          <button type="button" class="btn" data-act="mark-tag-add" data-id="${b.id}">${ICON.plus}Add</button>
        </div>
        <label class="check"><input type="checkbox" id="mark-everywhere"><span>Apply to every <b>${esc(domain)}</b> link, now and later</span></label>
      </div>

      <div class="dialog-actions">
        <button type="button" class="btn btn--danger push" data-act="mark-del" data-id="${b.id}">${ICON.trash}Delete</button>
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">Save</button>
      </div>
    </form>
  </div>`);
  $('#mark-title').focus();
}

function openRulesDialog() {
  const yours = TAG_RULES.length
    ? `<ul class="why-list">${TAG_RULES.map(r => `<li>
        <span class="tag" style="--c:var(--muted)">${esc(r.host)}</span>
        <span class="why">always ${r.tags.map(t => esc(t)).join(', ')}</span>
        <button class="kill" data-act="rule-del" data-host="${esc(r.host)}" aria-label="Remove rule for ${esc(r.host)}">${ICON.trash}</button>
      </li>`).join('')}</ul>`
    : '<p class="empty" style="padding:10px 0">None yet. Open any bookmark, add a tag, and tick “apply to every link from this site”.</p>';

  openScrim(`<div class="dialog dialog--wide" role="dialog" aria-modal="true" aria-label="How tagging works">
    <h2>How tagging works</h2>
    <p class="sub">The same link always lands under the same tags. Nothing is fetched and nothing is guessed — the address alone decides.</p>

    <ol class="rule-order">
      <li><b>Your rules</b> <span>${numWord(TAG_RULES.length)} pinned ${TAG_RULES.length === 1 ? 'site' : 'sites'}</span></li>
      <li><b>Known sites</b> <span>${Object.keys(DOMAIN_RULES).length} addresses</span></li>
      <li><b>Address endings</b> <span>.govt.nz, .ac.nz, .edu and ${TLD_RULES.length - 3} more</span></li>
      <li><b>Subdomains</b> <span>docs., blog., mail. and ${SUB_RULES.length - 3} more</span></li>
      <li><b>Path patterns</b> <span>${PATH_RULES.length} shapes like /docs or /recipes</span></li>
      <li><b>File endings</b> <span>${Object.keys(EXT_RULES).length} kinds, .pdf onwards</span></li>
      <li><b>Whole words</b> <span>${Object.keys(WORD_RULES).length} in the dictionary</span></li>
    </ol>
    <p class="sub">Titles are never read, so renaming a bookmark cannot move it. Tags are worked out fresh each time you look, so changing a rule re-files everything it touches at once.</p>

    <div class="field">
      <span class="lbl">Your rules</span>
      ${yours}
    </div>

    <div class="dialog-actions">
      <button type="button" class="btn btn--primary" data-act="close">Done</button>
    </div>
  </div>`);
}

/* ================= Notes =================
   The household's written record — what the electrician quoted, how the heat
   pump timer works, the recipe that worked. A list rail and a document; the
   document is contenteditable HTML stored on the note record, so formatting
   survives sync and backup like any other field. */

/* DOMParser gives an inert document: nothing loads, nothing runs. Both the
   text extraction and the sanitizer go through it, never through innerHTML. */
const noteTextOf = html => new DOMParser().parseFromString(String(html || ''), 'text/html')
  .body.textContent.replace(/\s+/g, ' ').trim();

/* What survives a paste from Word, a web page, or a synced device: structure
   and emphasis. Everything else — scripts, styles, classes, fonts — is noise
   that would fight the design system, so it is dropped rather than kept. */
const ED_TAGS = new Set(['P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI',
  'BLOCKQUOTE', 'PRE', 'CODE', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'MARK', 'A', 'HR']);

function sanitizeNoteHTML(html) {
  const src = new DOMParser().parseFromString(String(html || ''), 'text/html').body;
  const out = document.createElement('div');
  const walk = (from, to) => {
    for (const node of Array.from(from.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) { to.appendChild(document.createTextNode(node.nodeValue)); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      let tag = node.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'HEAD') continue;
      if (tag === 'SPAN' || tag === 'FONT') {
        /* inline styling from a paste: a background means "highlighted", the rest means nothing */
        const bg = node.style?.backgroundColor;
        const marked = bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)';
        const wrap = marked ? document.createElement('mark') : to;
        if (marked) to.appendChild(wrap);
        walk(node, wrap);
        continue;
      }
      if (!ED_TAGS.has(tag)) { walk(node, to); continue; }
      if (tag === 'STRONG') tag = 'B';
      if (tag === 'EM') tag = 'I';
      if (tag === 'STRIKE' || tag === 'DEL') tag = 'S';
      if (tag === 'H4' || tag === 'H5' || tag === 'H6') tag = 'H3';
      const el = document.createElement(tag);
      if (tag === 'A') {
        const href = String(node.getAttribute('href') || '').trim();
        if (!/^(https?:|mailto:)/i.test(href)) { walk(node, to); continue; }
        el.setAttribute('href', href);
        el.setAttribute('rel', 'noopener');
        el.setAttribute('target', '_blank');
      }
      if (tag === 'UL' && node.dataset.todo !== undefined) el.dataset.todo = '';
      if (tag === 'LI' && node.dataset.done === 'true') el.dataset.done = 'true';
      if (node.style?.textAlign === 'center' || node.style?.textAlign === 'right') el.style.textAlign = node.style.textAlign;
      to.appendChild(el);
      walk(node, el);
    }
  };
  walk(src, out);
  return out.innerHTML;
}

/* ---- autosave ----
   Typing marks the open note dirty; the record itself is only written on a
   pause. captureOpenNote() is the one door between the editor DOM and the
   record, and render() calls it first, so no redraw can eat unsaved words. */
let noteSaveTimer = null, noteDirty = false;
const noteRec = id => state.notes.find(n => n.id === id);

function captureOpenNote() {
  if (!noteDirty) return null;
  const ed = $('.note-ed'), body = $('#note-body'), title = $('#note-title');
  const n = ed && noteRec(ed.dataset.note);
  if (!n || !body || !title) return null;
  n.title = title.value.trim();
  n.body = body.innerHTML;
  noteDirty = false;
  return n;
}

function noteInput() {
  noteDirty = true;
  const st = $('#note-status');
  if (st) st.textContent = 'Writing…';
  clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(saveOpenNote, 700);
}

async function saveOpenNote() {
  clearTimeout(noteSaveTimer);
  const n = captureOpenNote();
  if (!n) return;
  await dbPut('notes', n);
  const st = $('#note-status');
  if (st) st.textContent = `Saved ${new Date(n.updatedAt).toLocaleTimeString(L, { hour: 'numeric', minute: '2-digit' })}`;
  const words = $('#note-words');
  if (words) words.textContent = noteWordsLabel(n);
  refreshNoteItems();
}

const refreshNoteItems = () => { const el = $('#note-items'); if (el) el.innerHTML = noteItemsHTML(); };
const noteWordsLabel = n => { const w = noteTextOf(n.body).split(/\s+/).filter(Boolean).length; return `${w} ${w === 1 ? 'word' : 'words'}`; };

/* ---- editor commands ---- */
const caretEl = () => {
  const s = getSelection();
  if (!s || !s.rangeCount) return null;
  const node = s.anchorNode;
  return node ? (node.nodeType === 1 ? node : node.parentElement) : null;
};
const inNoteBody = el => { const body = $('#note-body'); return !!(body && el && body.contains(el)); };

function runEd(cmd, val) {
  const body = $('#note-body');
  if (!body) return;
  body.focus();
  switch (cmd) {
    case 'block': document.execCommand('formatBlock', false, val); break;
    case 'link': openLinkDialog(); return;
    case 'hr': document.execCommand('insertHorizontalRule'); break;
    case 'todo': insertTodoList(); break;
    case 'mark': toggleHighlight(); break;
    case 'clear':
      document.execCommand('removeFormat');
      document.execCommand('unlink');
      document.execCommand('formatBlock', false, 'p');
      break;
    default: document.execCommand(cmd); break;
  }
  noteInput();
  reflectToolbar();
}

function insertTodoList() {
  const cur = caretEl()?.closest('ul');
  if (cur && inNoteBody(cur)) {
    if (cur.dataset.todo !== undefined) { document.execCommand('insertUnorderedList'); return; } /* back to paragraphs */
    cur.dataset.todo = '';                                                                       /* plain list becomes a checklist */
    return;
  }
  document.execCommand('insertUnorderedList');
  const ul = caretEl()?.closest('ul');
  if (ul && inNoteBody(ul)) ul.dataset.todo = '';
}

/* The highlighter is one colour with one meaning — "come back to this".
   execCommand writes inline styles, so every pass folds them into <mark>,
   which the stylesheet owns in both themes. */
function toggleHighlight() {
  const body = $('#note-body');
  const m = caretEl()?.closest('mark');
  if (m && body.contains(m)) {
    const p = m.parentNode;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    m.remove();
    p.normalize();
    return;
  }
  document.execCommand('styleWithCSS', false, true);
  document.execCommand('hiliteColor', false, 'rgb(255, 214, 130)');
  document.execCommand('styleWithCSS', false, false);
  /* execCommand writes the background wherever it likes — a fresh span, or
     straight onto an existing <b>. Fold every one of them into <mark>. */
  body.querySelectorAll('[style*="background"]').forEach(el => {
    el.style.backgroundColor = '';
    if (!el.getAttribute('style')) el.removeAttribute('style');
    const mk = document.createElement('mark');
    if (el.tagName === 'SPAN') { while (el.firstChild) mk.appendChild(el.firstChild); el.replaceWith(mk); }
    else if (/^(B|I|U|S|A|CODE)$/.test(el.tagName)) { el.replaceWith(mk); mk.appendChild(el); }
    else { while (el.firstChild) mk.appendChild(el.firstChild); el.appendChild(mk); }
  });
}

const ED_STATES = ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList', 'justifyLeft', 'justifyCenter', 'justifyRight'];
function reflectToolbar() {
  const bar = $('#ed-bar');
  if (!bar) return;
  for (const c of ED_STATES) {
    const b = bar.querySelector(`[data-cmd="${c}"]`);
    if (!b) continue;
    let on = false;
    try { on = document.queryCommandState(c); } catch { /* selection outside editor */ }
    b.setAttribute('aria-pressed', String(!!on));
  }
  const el = caretEl();
  const mk = bar.querySelector('[data-cmd="mark"]');
  if (mk) mk.setAttribute('aria-pressed', String(!!(el && inNoteBody(el) && el.closest('mark'))));
  const todo = bar.querySelector('[data-cmd="todo"]');
  if (todo) todo.setAttribute('aria-pressed', String(!!(el && inNoteBody(el) && el.closest('ul[data-todo]'))));
  let block = '';
  try { block = String(document.queryCommandValue('formatBlock')).toLowerCase(); } catch { /* ditto */ }
  const sel = $('#ed-block');
  if (sel) sel.value = ['h1', 'h2', 'h3', 'blockquote', 'pre'].includes(block) ? block : 'p';
}

/* Toolbar presses must not steal the text selection they are about to format. */
document.addEventListener('mousedown', e => {
  const b = e.target.closest?.('#ed-bar [data-cmd]');
  if (b) e.preventDefault();
  const sel = e.target.closest?.('#ed-bar select');
  if (sel) { const s = getSelection(); noteSavedRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; }
});
document.addEventListener('click', e => {
  const b = e.target.closest?.('#ed-bar [data-cmd]');
  if (b) runEd(b.dataset.cmd);
});

document.addEventListener('selectionchange', () => {
  if (state.view === 'notes' && inNoteBody(caretEl())) reflectToolbar();
});

/* clicks inside the document: tick a checklist box, follow a link with ⌘ */
document.addEventListener('click', e => {
  const body = $('#note-body');
  if (!body || !body.contains(e.target)) return;
  const a = e.target.closest('a');
  if (a) {
    e.preventDefault(); /* editing text should never navigate under the caret */
    if (e.metaKey || e.ctrlKey) window.open(a.href, '_blank', 'noopener');
    return;
  }
  const li = e.target.closest('ul[data-todo] > li');
  if (li && e.clientX <= li.getBoundingClientRect().left + 26) {
    if (li.dataset.done === 'true') delete li.dataset.done; else li.dataset.done = 'true';
    noteInput();
  }
});

document.addEventListener('paste', e => {
  const body = $('#note-body');
  if (!body || !body.contains(e.target)) return;
  const html = e.clipboardData?.getData('text/html');
  if (!html) return; /* plain text pastes are already safe */
  e.preventDefault();
  document.execCommand('insertHTML', false, sanitizeNoteHTML(html));
  noteInput();
});

/* ---- link dialog ---- */
let noteSavedRange = null;

function openLinkDialog() {
  const s = getSelection();
  noteSavedRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
  const existing = inNoteBody(caretEl()) ? caretEl().closest('a') : null;
  const hasText = noteSavedRange && !noteSavedRange.collapsed;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="Link">
    <h2>${existing ? 'Edit link' : 'Add a link'}</h2>
    <p class="sub">${existing ? 'This text already points somewhere.' : hasText ? 'The selected text becomes the link.' : 'The address is pasted in as a link.'}</p>
    <form id="link-form">
      <div class="field">
        <label for="link-url">Address</label>
        <input id="link-url" type="text" name="url" value="${esc(existing?.getAttribute('href') || '')}" placeholder="https://…" autocomplete="off" spellcheck="false">
      </div>
      <div class="dialog-actions">
        ${existing ? `<button type="button" class="btn push" data-act="ed-unlink">Remove link</button>` : ''}
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">${existing ? 'Save link' : 'Add link'}</button>
      </div>
    </form>
  </div>`);
  $('#link-url').focus();
}

const restoreNoteRange = () => {
  const body = $('#note-body');
  if (!body) return false;
  body.focus();
  if (noteSavedRange) {
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(noteSavedRange);
  }
  return true;
};

function applyLinkForm(form) {
  let url = String(new FormData(form).get('url') || '').trim();
  closeOverlay();
  if (!url || !restoreNoteRange()) return;
  if (!/^(https?:|mailto:)/i.test(url)) url = 'https://' + url;
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) {
    const label = url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
    document.execCommand('insertHTML', false, `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(label)}</a>&nbsp;`);
  } else {
    document.execCommand('createLink', false, url);
    $('#note-body').querySelectorAll('a:not([rel])').forEach(a => { a.setAttribute('rel', 'noopener'); a.setAttribute('target', '_blank'); });
  }
  noteInput();
}

function edUnlink() {
  closeOverlay();
  if (!restoreNoteRange()) return;
  document.execCommand('unlink');
  noteInput();
}

/* ---- keyboard: the Word muscle memory, scoped to the document ---- */
function edKeydown(e) {
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === 'Tab') {
    e.preventDefault();
    if (caretEl()?.closest('li')) document.execCommand(e.shiftKey ? 'outdent' : 'indent');
    else if (!e.shiftKey) document.execCommand('insertText', false, '    ');
    noteInput();
    return true;
  }
  if (!mod) return false;
  if (e.altKey) {
    const block = { Digit0: 'p', Digit1: 'h1', Digit2: 'h2', Digit3: 'h3' }[e.code];
    if (block) { e.preventDefault(); runEd('block', block); return true; }
    return false;
  }
  if (e.shiftKey) {
    const cmd = { KeyX: 'strikeThrough', KeyH: 'mark', Digit7: 'insertOrderedList', Digit8: 'insertUnorderedList', Digit9: 'todo' }[e.code];
    if (cmd) { e.preventDefault(); runEd(cmd); return true; }
    return false;
  }
  const cmd = { b: 'bold', i: 'italic', u: 'underline', k: 'link' }[e.key.toLowerCase()];
  if (cmd) { e.preventDefault(); runEd(cmd); return true; }
  return false;
}

/* ---- create / open / delete ---- */
async function newNote() {
  const pending = captureOpenNote();
  if (pending) await dbPut('notes', pending);
  const n = { id: uid(), title: '', body: '', book: state.noteBook !== 'all' ? state.noteBook : '', createdAt: Date.now() };
  await dbPut('notes', n);
  state.notes.push(n);
  state.noteId = n.id;
  state.focusNoteTitle = true;
  state.noteQuery = '';
  closeOverlay();
  go('notes');
}

async function deleteNote(id) {
  const n = noteRec(id);
  if (!n) return;
  clearTimeout(noteSaveTimer);
  noteDirty = false;
  await dbDel('notes', id);
  state.notes = state.notes.filter(x => x.id !== id);
  if (state.noteId === id) state.noteId = null;
  render();
  toast(`Deleted “${n.title || 'Untitled'}”`, async () => {
    await dbPut('notes', n);
    state.notes.push(n);
    state.noteId = n.id;
    render();
  });
}

/* ---- notebook dialog ---- */
function openBookDialog(existing) {
  const rec = existing ? nbookRec(existing) : null;
  const color = rec ? rec.color : PALETTE[(NBOOKS.length * 3) % PALETTE.length];
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${rec ? 'Rename this notebook' : 'New notebook'}</h2>
    <p class="sub">${rec ? 'Notes already inside follow the new name.' : 'One notebook per subject — recipes, the house, the car.'}</p>
    <form id="book-form" data-from="${esc(existing || '')}">
      <div class="field">
        <label for="book-name">Name</label>
        <input id="book-name" type="text" name="name" value="${esc(rec ? rec.name : '')}" placeholder="Recipes, House, Trips" autocomplete="off" maxlength="24">
      </div>
      ${swatchRow(color)}
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">${rec ? 'Save changes' : 'Add notebook'}</button>
      </div>
    </form>
  </div>`);
  const input = $('#book-name');
  input.focus();
  input.select();
}

function submitBookForm(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const color = String(fd.get('color') || PALETTE[0]);
  if (!name) { $('#book-name').focus(); return; }
  const from = form.dataset.from;
  if (from) { renameNotebook(from, name, color); return; }
  if (nbookRec(name)) { toast(`There is already a “${name}”.`); return; }
  addNotebook(name, color);
  state.noteBook = name;
  closeOverlay();
  go('notes');
}

/* ---- the view ---- */
function noteItemsHTML() {
  const q = state.noteQuery.trim().toLowerCase();
  let list = state.notes.slice();
  if (state.noteBook !== 'all') list = list.filter(n => n.book === state.noteBook);
  if (q) list = list.filter(n => `${n.title} ${noteTextOf(n.body)} ${n.book || ''}`.toLowerCase().includes(q));
  list.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  if (!list.length) return `<p class="empty" style="padding:14px 10px">${q ? 'Nothing matches that.' : 'Nothing in this notebook yet.'}</p>`;
  return `<ul class="stack">${list.map(n => {
    const on = n.id === state.noteId;
    const snip = noteTextOf(n.body).slice(0, 110);
    return `<li><button class="note-item" data-act="note-open" data-id="${n.id}" ${on ? 'aria-current="true"' : ''}>
      <span class="ni-top"><span class="ni-title">${esc(n.title || 'Untitled')}</span><span class="ni-when num">${fmtFiled(n.updatedAt || n.createdAt)}</span></span>
      <span class="ni-snip">${snip ? esc(snip) : '<em>Nothing written yet</em>'}</span>
      ${n.book && state.noteBook === 'all' ? `<span class="ni-book" style="--c:${nbookColor(n.book)}"><i class="swatch"></i>${esc(n.book)}</span>` : ''}
    </button></li>`;
  }).join('')}</ul>`;
}

function noteEditorHTML(n) {
  const btn = (cmd, icon, label) => `<button class="et-btn" data-cmd="${cmd}" aria-label="${label}" title="${label}" aria-pressed="false">${icon}</button>`;
  const bookOpts = `<option value="">No notebook</option>`
    + NBOOKS.map(b => `<option value="${esc(b.name)}" ${n.book === b.name ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
  return `<div class="note-ed" data-note="${n.id}">
    <div class="ed-bar" id="ed-bar">
      <button class="et-btn ed-back" data-act="note-back" aria-label="All notes">${ICON.chevL}</button>
      <span class="et-group">
        ${btn('undo', ICON.undo, 'Undo ⌘Z')}${btn('redo', ICON.redo, 'Redo ⇧⌘Z')}
      </span>
      <span class="et-rule"></span>
      <select id="ed-block" class="et-sel" aria-label="Paragraph style">
        <option value="p">Body</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="blockquote">Quote</option>
        <option value="pre">Code</option>
      </select>
      <span class="et-rule"></span>
      <span class="et-group">
        ${btn('bold', ICON.bold, 'Bold ⌘B')}${btn('italic', ICON.italic, 'Italic ⌘I')}${btn('underline', ICON.under, 'Underline ⌘U')}${btn('strikeThrough', ICON.strike, 'Strikethrough ⇧⌘X')}${btn('mark', ICON.marker, 'Highlight ⇧⌘H')}
      </span>
      <span class="et-rule"></span>
      <span class="et-group">
        ${btn('insertUnorderedList', ICON.list, 'Bulleted list ⇧⌘8')}${btn('insertOrderedList', ICON.olist, 'Numbered list ⇧⌘7')}${btn('todo', ICON.todo, 'Checklist ⇧⌘9')}
      </span>
      <span class="et-rule"></span>
      <span class="et-group">
        ${btn('justifyLeft', ICON.alignL, 'Align left')}${btn('justifyCenter', ICON.alignC, 'Centre')}${btn('justifyRight', ICON.alignR, 'Align right')}
      </span>
      <span class="et-rule"></span>
      <span class="et-group">
        ${btn('link', ICON.link, 'Link ⌘K')}${btn('hr', ICON.hrule, 'Divider')}${btn('clear', ICON.eraser, 'Clear formatting')}
      </span>
    </div>
    <div class="note-doc">
      <input id="note-title" type="text" value="${esc(n.title)}" placeholder="Untitled" autocomplete="off" aria-label="Note title">
      <div class="note-body" id="note-body" contenteditable="true" spellcheck="true" data-placeholder="Start writing — it saves as you type.">${sanitizeNoteHTML(n.body)}</div>
    </div>
    <div class="ed-foot">
      <select id="note-book-select" class="et-sel" aria-label="Notebook">${bookOpts}</select>
      <span class="ed-meta num"><span id="note-words">${noteWordsLabel(n)}</span> · <span id="note-status">Edited ${fmtFiled(n.updatedAt || n.createdAt)}</span></span>
      <button class="et-btn ed-del" data-act="note-del" data-id="${n.id}" aria-label="Delete this note">${ICON.trash}</button>
    </div>
  </div>`;
}

function renderNotes() {
  if (!state.notes.length) {
    return `<div class="page" style="max-width:760px">
      <div class="page-head"><h1>Notes</h1></div>
      <p class="empty">For anything worth writing down properly — what the electrician quoted, how the heat pump timer works, the recipe everyone liked. Headings, checklists and highlights included, and it saves itself while you type.</p>
      <div class="cta-row"><button class="btn btn--primary btn--lg" data-act="note-new">${ICON.note}Write the first note</button></div>
    </div>`;
  }

  if (state.noteBook !== 'all' && !nbookRec(state.noteBook)) state.noteBook = 'all';
  const n = state.noteId ? noteRec(state.noteId) : null;
  if (state.noteId && !n) state.noteId = null;

  const chips = `<div class="nr-books">
    <button class="chip" data-act="note-book" data-book="all" aria-pressed="${state.noteBook === 'all'}">All</button>
    ${NBOOKS.map(b => `<button class="chip" data-act="note-book" data-book="${esc(b.name)}" style="--c:var(--${b.color})" aria-pressed="${state.noteBook === b.name}"><i class="swatch"></i>${esc(b.name)}</button>`).join('')}
    <button class="chip chip--add" data-act="book-new" aria-label="New notebook" title="New notebook">${ICON.plus}</button>
    ${state.noteBook !== 'all' ? `<button class="et-btn nr-bookmenu" data-act="book-menu" data-book="${esc(state.noteBook)}" aria-label="Notebook options">${ICON.dots}</button>` : ''}
  </div>`;

  return `<div class="notes-wrap" ${n ? 'data-open="true"' : ''}>
    <div class="notes-rail">
      <div class="nr-head">
        <div class="nr-search">${ICON.search}<input id="notes-q" type="text" placeholder="Search notes" value="${esc(state.noteQuery)}" autocomplete="off"></div>
        <button class="btn btn--primary btn--icon" data-act="note-new" aria-label="New note" title="New note">${ICON.plus}</button>
      </div>
      ${chips}
      <div id="note-items">${noteItemsHTML()}</div>
    </div>
    ${n ? noteEditorHTML(n) : `<div class="note-blank">
      <p>Open a note from the list, or start a fresh page.</p>
      <button class="btn" data-act="note-new">${ICON.plus}New note</button>
    </div>`}
  </div>`;
}

const VIEWS = { calendar: renderCalendar, tasks: renderTasks, papers: renderPapers, health: renderHealth, bookmarks: renderBookmarks, notes: renderNotes };

function render() {
  /* a redraw must never eat words that were typed but not yet autosaved */
  const pendingNote = captureOpenNote();
  if (pendingNote) dbPut('notes', pendingNote);
  revoke(urlsView);
  $('#view').innerHTML = VIEWS[state.view]();
  renderSidebar();
  renderTopbar();
  savePrefs();
  if (state.focusComposer) {
    const el = $('#composer');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    state.focusComposer = false;
  }
  if (state.focusMark) {
    const el = $('#mark-url');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    state.focusMark = false;
  }
  if (state.focusNoteTitle) {
    const el = $('#note-title');
    if (el) el.focus();
    state.focusNoteTitle = false;
  }
}

function go(view) {
  if (state.view !== view) $('#pane').scrollTop = 0;
  state.view = view;
  document.body.classList.remove('nav-open');
  $('#scrim').hidden = true;
  render();
}

/* ================= overlays ================= */
const overlayRoot = () => $('#overlay-root');
const closeOverlay = () => { overlayRoot().innerHTML = ''; revoke(urlsOverlay); state.pendingFile = null; };
const overlayOpen = () => overlayRoot().childElementCount > 0;

function openScrim(html) {
  overlayRoot().innerHTML = `<div class="scrim" data-act="scrim">${html}</div>`;
}

function openMenu(anchor, items) {
  const r = anchor.getBoundingClientRect();
  overlayRoot().innerHTML = `<div class="scrim" data-act="scrim" style="background:none;padding:0"></div>
    <div class="menu" style="left:${Math.round(r.left)}px;top:${Math.round(r.bottom + 6)}px">
      ${items.map(i => `<button data-act="${i.act}" ${i.type ? `data-type="${i.type}"` : ''} ${i.box !== undefined ? `data-box="${esc(i.box)}"` : ''}>${i.icon}<span>${i.label}</span></button>`).join('')}
    </div>`;
}

function confirmDialog({ title, sub, danger, act, id }) {
  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <h2>${esc(title)}</h2>
    ${sub ? `<p class="sub">${esc(sub)}</p>` : ''}
    <div class="dialog-actions">
      <button class="btn" data-act="close">Keep it</button>
      <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-act="${act}" data-id="${esc(id || '')}">${esc(danger)}</button>
    </div>
  </div>`);
}

/* ---- list dialog ---- */
function openListDialog() {
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>New list</h2>
    <p class="sub">Sorts tasks by whatever your household needs.</p>
    <form id="list-form">
      <div class="field">
        <label for="list-name">Name</label>
        <input id="list-name" type="text" name="name" placeholder="Garden, Car, School" autocomplete="off" maxlength="24">
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">Add list</button>
      </div>
    </form>
  </div>`);
  $('#list-name').focus();
}

/* ---- collection dialog ---- */
function swatchRow(selected) {
  return `<div class="field">
    <span class="lbl">Colour</span>
    <div class="swatch-row">
      ${PALETTE.map(c => `<label class="sw" style="--c:var(--${c})">
        <input type="radio" name="color" value="${c}" ${c === selected ? 'checked' : ''}><i></i>
      </label>`).join('')}
    </div>
  </div>`;
}

function openCollDialog(existing) {
  const rec = existing ? boxRec(existing) : null;
  const color = rec ? rec.color : PALETTE[(BOXES.length * 3) % PALETTE.length];
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${rec ? 'Rename this box' : 'New box'}</h2>
    <p class="sub">${rec ? 'Papers already filed here follow the new name.' : 'One box per kind of paperwork — bills, medical, car.'}</p>
    <form id="coll-form" data-from="${esc(existing || '')}">
      <div class="field">
        <label for="coll-name">Name</label>
        <input id="coll-name" type="text" name="name" value="${esc(rec ? rec.name : '')}" placeholder="Bills, Medical, Car" autocomplete="off" maxlength="28">
      </div>
      ${swatchRow(color)}
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">${rec ? 'Save changes' : 'Add box'}</button>
      </div>
    </form>
  </div>`);
  const input = $('#coll-name');
  input.focus();
  input.select();
}

function submitCollForm(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const color = String(fd.get('color') || PALETTE[0]);
  if (!name) { $('#coll-name').focus(); return; }
  const from = form.dataset.from;
  if (from) { renameBox(from, name, color); return; }
  if (boxRec(name)) { toast(`There is already a “${name}”.`); return; }
  addBox(name, color);
  closeOverlay();
  state.view = 'papers';
  render();
}

/* ---- event dialog ---- */
function openEventDialog(date, type, prefill) {
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>New entry</h2>
    <p class="sub">It shows on the calendar.</p>
    <form id="event-form">
      <div class="field">
        <label for="ev-title">What is it?</label>
        <input id="ev-title" type="text" name="title" value="${esc(prefill || '')}" placeholder="Dentist, car service, Ana's birthday" autocomplete="off">
      </div>
      <div class="field">
        <span class="lbl">Kind</span>
        <div class="radio-row">
          <label><input type="radio" name="type" value="appointment" ${type !== 'deadline' ? 'checked' : ''}><span>Appointment</span></label>
          <label><input type="radio" name="type" value="deadline" ${type === 'deadline' ? 'checked' : ''}><span>Deadline</span></label>
        </div>
      </div>
      <div class="field two-up">
        <div><label for="ev-date">Day</label><input id="ev-date" type="date" name="date" value="${date}"></div>
        <div><label for="ev-time">Time <span class="hint">optional</span></label><input id="ev-time" type="time" name="time"></div>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">Save entry</button>
      </div>
    </form>
  </div>`);
  $('#ev-title').focus();
  $('#ev-title').select();
}

async function saveEventForm(form) {
  const fd = new FormData(form);
  const title = String(fd.get('title') || '').trim();
  if (!title) { $('#ev-title').focus(); return; }
  const date = String(fd.get('date') || '') || todayStr();
  const ev = {
    id: uid(), title, date,
    time: String(fd.get('time') || '') || null,
    type: fd.get('type') === 'deadline' ? 'deadline' : 'appointment',
  };
  await dbPut('events', ev);
  state.events.push(ev);
  state.selDate = date;
  const d = fromDateStr(date);
  state.calYear = d.getFullYear(); state.calMonth = d.getMonth();
  closeOverlay();
  render();
  toast(`Saved for ${fmtShort(date)}`, () => removeEvent(ev.id, true));
}

function openEventDetails(id) {
  const ev = state.events.find(e => e.id === id);
  if (!ev) return;
  const when = ev.type === 'deadline'
    ? `Due ${fmtFull(ev.date)}${ev.time ? ' · ' + fmtTime(ev.time) : ''}`
    : `${fmtFull(ev.date)}${ev.time ? ' · ' + fmtTime(ev.time) : ' · all day'}`;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${esc(ev.title)}</h2>
    <p class="sub">${when} — ${relDay(ev.date)}</p>
    <div class="dialog-actions">
      <button class="btn btn--danger" data-act="event-del" data-id="${ev.id}">${ICON.trash}Delete</button>
      <button class="btn btn--primary" data-act="close">Close</button>
    </div>
  </div>`);
}

async function removeEvent(id, silent) {
  const ev = state.events.find(e => e.id === id);
  if (!ev) return;
  await dbDel('events', id);
  state.events = state.events.filter(e => e.id !== id);
  closeOverlay();
  render();
  if (!silent) toast(`Deleted “${ev.title}”`, async () => { await dbPut('events', ev); state.events.push(ev); render(); });
}

/* ---- tasks ---- */
async function addTask(text) {
  const t = text.trim();
  if (!t) return;
  const td = { id: uid(), text: t, category: state.composerCat, done: false, createdAt: Date.now() };
  await dbPut('todos', td);
  state.todos.push(td);
  state.composerText = '';
  state.focusComposer = true;
  render();
}

async function toggleTask(id) {
  const td = state.todos.find(x => x.id === id);
  if (!td) return;
  td.done = !td.done;
  await dbPut('todos', td);
  render();
  if (td.done && state.taskTab === 'open') toast(`Ticked off “${td.text}”`, async () => { td.done = false; await dbPut('todos', td); render(); });
}

async function deleteTask(id) {
  const td = state.todos.find(x => x.id === id);
  if (!td) return;
  await dbDel('todos', id);
  state.todos = state.todos.filter(x => x.id !== id);
  render();
  toast(`Deleted “${td.text}”`, async () => { await dbPut('todos', td); state.todos.push(td); render(); });
}

async function clearDone() {
  const gone = state.todos.filter(x => x.done);
  for (const td of gone) await dbDel('todos', td.id);
  state.todos = state.todos.filter(x => !x.done);
  closeOverlay();
  render();
  toast(`Cleared ${gone.length} ${gone.length === 1 ? 'task' : 'tasks'}`, async () => {
    for (const td of gone) await dbPut('todos', td);
    state.todos.push(...gone);
    render();
  });
}

/* ---- papers ---- */
async function makeThumb(file) {
  if (!file.type.startsWith('image/')) return null;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.82));
  } catch { return null; }
}

function openPaperDialog(file) {
  state.pendingFile = file;
  const folders = [...new Set(state.papers.map(p => p.folder).filter(Boolean))].sort();
  const inBox = state.paperBox !== 'all' && state.paperBox !== '__unsorted' && state.paperBox !== '__everything';
  const defaultBox = inBox ? state.paperBox : (BOXES[0]?.name ?? '');
  const preview = file.type.startsWith('image/')
    ? `<img src="${urlFor(file, urlsOverlay)}" alt="" style="width:100%;max-height:190px;object-fit:cover;border-radius:var(--r-sm);border:1px solid var(--line);margin-top:14px">`
    : `<div style="height:110px;display:grid;place-items:center;border:1px solid var(--line);border-radius:var(--r-sm);margin-top:14px;color:var(--faint)">${ICON.papers}</div>`;
  const queued = state.fileQueue.length;

  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>File this paper</h2>
    <p class="sub">${esc(file.name)} · ${bytes(file.size)}${queued ? ` · ${queued} more waiting` : ''}</p>
    ${preview}
    <form id="paper-form">
      <div class="field">
        <label for="pp-name">Call it</label>
        <input id="pp-name" type="text" name="name" placeholder="Power bill, car insurance, rates notice" autocomplete="off">
      </div>
      <div class="field">
        <label for="box-select">Box</label>
        <select id="box-select" name="box">
          <option value="" ${defaultBox === '' ? 'selected' : ''}>Unsorted</option>
          ${BOXES.map(b => `<option value="${esc(b.name)}" ${b.name === defaultBox ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          <option value="__newbox">New box…</option>
        </select>
      </div>
      <div class="field" id="new-box-wrap" hidden>
        <input type="text" name="newbox" placeholder="Name the box" autocomplete="off" maxlength="28">
      </div>
      <div class="field">
        <label for="folder-select">Folder</label>
        <select id="folder-select" name="folder">
          <option value="">Unfiled</option>
          ${folders.map(fo => `<option value="${esc(fo)}">${esc(fo)}</option>`).join('')}
          <option value="__new">New folder…</option>
        </select>
      </div>
      <div class="field" id="new-folder-wrap" hidden>
        <input type="text" name="newfolder" placeholder="Name the folder" autocomplete="off">
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="skip-paper">Skip</button>
        <button type="submit" class="btn btn--primary">Save paper</button>
      </div>
    </form>
  </div>`);
  $('#pp-name').focus();
}

async function savePaper(file, name, folder, box) {
  const thumb = await makeThumb(file);
  const rec = { id: uid(), name, folder, box, type: file.type || 'application/octet-stream', blob: file, thumb, createdAt: Date.now() };
  await dbPut('papers', rec);
  state.papers.push(rec);
  return rec;
}

async function savePaperForm(form) {
  const file = state.pendingFile;
  if (!file) { closeOverlay(); return; }
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  if (!name) { $('#pp-name').focus(); return; }
  let box = String(fd.get('box') || '');
  if (box === '__newbox') {
    box = String(fd.get('newbox') || '').trim();
    if (box) addBox(box);
  }
  let folder = String(fd.get('folder') || '');
  if (folder === '__new') folder = String(fd.get('newfolder') || '').trim();
  await savePaper(file, name, folder, box);
  closeOverlay();
  state.view = 'papers';
  state.paperBox = box || '__unsorted';
  state.paperFolder = 'all';
  render();
  if (!nextInQueue()) toast(`Filed in ${box || 'Unsorted'}${folder ? ' / ' + folder : ''}`);
}

function nextInQueue() {
  const f = state.fileQueue.shift();
  if (f) { openPaperDialog(f); return true; }
  return false;
}

function queueFiles(files) {
  const list = Array.from(files);
  if (!list.length) return;
  state.fileQueue = list.slice(1);
  openPaperDialog(list[0]);
}

function openViewer(id) {
  const p = state.papers.find(x => x.id === id);
  if (!p) return;
  /* A blob: URL runs in this origin, so an HTML file dressed up as a scan would
     get to read every record in the database. The viewer only ever renders the
     two things it was built for, and the iframe is sandboxed even then. */
  const body = SAFE_IMAGE.test(p.type)
    ? `<img src="${urlFor(p.blob, urlsOverlay)}" alt="${esc(p.name)}">`
    : p.type === 'application/pdf'
      ? `<iframe src="${urlFor(p.blob, urlsOverlay)}" title="${esc(p.name)}" sandbox></iframe>`
      : `<div class="viewer-plain">
          <p>This file cannot be shown here.</p>
          <p class="sub">${esc(p.name)} was filed as ${esc(p.type || 'an unknown type')}. Download it to open it in the right app.</p>
          <a class="btn" href="${urlFor(p.blob, urlsOverlay)}" download="${esc(p.name)}">Download</a>
        </div>`;
  openScrim(`<div class="viewer" role="dialog" aria-modal="true">
    <div class="viewer-bar">
      <span class="nm">${esc(p.name)}</span>
      <span class="meta num">${p.box ? esc(p.box) + ' · ' : ''}${p.folder ? esc(p.folder) + ' · ' : ''}filed ${fmtFiled(p.createdAt)} · ${bytes(p.blob.size)}</span>
      <span class="sp">
        <button class="btn btn--danger btn--icon" data-act="paper-del" data-id="${p.id}" aria-label="Delete this paper">${ICON.trash}</button>
        <button class="btn btn--icon" data-act="close" aria-label="Close">${ICON.close}</button>
      </span>
    </div>
    <div class="viewer-body">${body}</div>
  </div>`);
}

async function deletePaper(id) {
  const p = state.papers.find(x => x.id === id);
  if (!p) return;
  await dbDel('papers', id);
  state.papers = state.papers.filter(x => x.id !== id);
  closeOverlay();
  render();
  toast(`Deleted “${p.name}”`, async () => { await dbPut('papers', p); state.papers.push(p); render(); });
}

/* ---- health: people ---- */
const defaultPerson = () => (state.person !== 'all' && personRec(state.person) ? state.person : state.people[0]?.id || '');

const personField = selected => (state.people.length > 1
  ? `<div class="field">
      <label for="who-select">Who is it for</label>
      <select id="who-select" name="personId">
        ${state.people.map(p => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select>
    </div>`
  : `<input type="hidden" name="personId" value="${state.people[0]?.id || ''}">`);

function openPersonDialog(id) {
  const p = id ? personRec(id) : null;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${p ? 'Their details' : 'Add someone'}</h2>
    <p class="sub">${p ? 'The bits a doctor or pharmacist always asks for.' : 'Only what a doctor would ask. It stays on this device.'}</p>
    <form id="person-form" data-id="${esc(id || '')}">
      <div class="field">
        <label for="pn-name">Name</label>
        <input id="pn-name" type="text" name="name" value="${esc(p?.name || '')}" placeholder="Ana Mokashi" autocomplete="off" maxlength="40">
      </div>
      <div class="field two-up">
        <div><label for="pn-dob">Date of birth <span class="hint">optional</span></label><input id="pn-dob" type="date" name="dob" value="${esc(p?.dob || '')}"></div>
        <div><label for="pn-nhi">NHI number <span class="hint">optional</span></label><input id="pn-nhi" type="text" name="nhi" value="${esc(p?.nhi || '')}" placeholder="ABC1234" autocomplete="off" maxlength="12"></div>
      </div>
      <div class="field">
        <label for="pn-all">Allergies</label>
        <input id="pn-all" type="text" name="allergies" value="${esc(p?.allergies || '')}" placeholder="Penicillin, shellfish" autocomplete="off">
      </div>
      <div class="field">
        <label for="pn-cond">Ongoing conditions</label>
        <input id="pn-cond" type="text" name="conditions" value="${esc(p?.conditions || '')}" placeholder="Type 2 diabetes, high blood pressure" autocomplete="off">
      </div>
      <div class="dialog-actions">
        ${p ? `<button type="button" class="btn btn--danger push" data-act="person-del" data-id="${p.id}">Remove</button>` : ''}
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">${p ? 'Save' : 'Add them'}</button>
      </div>
    </form>
  </div>`);
  $('#pn-name').focus();
  $('#pn-name').select();
}

async function savePersonForm(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  if (!name) { $('#pn-name').focus(); return; }
  const old = form.dataset.id ? personRec(form.dataset.id) : null;
  const rec = {
    id: old?.id || uid(),
    name,
    dob: String(fd.get('dob') || ''),
    nhi: String(fd.get('nhi') || '').trim(),
    allergies: String(fd.get('allergies') || '').trim(),
    conditions: String(fd.get('conditions') || '').trim(),
    createdAt: old?.createdAt || Date.now(),
  };
  await dbPut('people', rec);
  if (old) Object.assign(old, rec); else state.people.push(rec);
  state.person = rec.id;
  closeOverlay();
  state.view = 'health';
  render();
  if (!old) toast(`Added ${firstName(rec.id)}`);
}

async function deletePerson(id) {
  const p = personRec(id);
  if (!p) return;
  const meds = state.meds.filter(m => m.personId === id);
  const visits = visitsFor(id);
  for (const m of meds) await dbDel('meds', m.id);
  for (const v of visits) await dbDel('visits', v.id);
  await dbDel('people', id);
  state.meds = state.meds.filter(m => m.personId !== id);
  state.visits = state.visits.filter(v => v.personId !== id);
  state.people = state.people.filter(x => x.id !== id);
  state.person = 'all';
  closeOverlay();
  render();
  toast(`Removed ${p.name}`, async () => {
    await dbPut('people', p);
    for (const m of meds) await dbPut('meds', m);
    for (const v of visits) await dbPut('visits', v);
    state.people.push(p); state.meds.push(...meds); state.visits.push(...visits);
    render();
  });
}

async function copyPerson(id) {
  const p = personRec(id);
  if (!p) return;
  const meds = liveMeds().filter(m => m.personId === id);
  const lines = [
    [p.name, p.dob ? `born ${fmtDM(p.dob)} ${fromDateStr(p.dob).getFullYear()}` : '', p.nhi ? `NHI ${p.nhi}` : ''].filter(Boolean).join(' · '),
    `Allergies: ${p.allergies || 'none written down'}`,
    `Ongoing: ${p.conditions || 'none written down'}`,
    '',
    'Taking now:',
    ...(meds.length
      ? meds.map(m => `· ${m.name}${m.dose ? ` ${m.dose}` : ''} — ${freqLabel(m.perDay).toLowerCase()}`)
      : ['· nothing written down']),
  ];
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    toast('Copied — paste it wherever they need it');
  } catch {
    toast('Copying is blocked in this browser');
  }
}

/* ---- health: medicines ---- */
function openMedDialog(id) {
  const m = id ? state.meds.find(x => x.id === id) : null;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${m ? 'Edit medicine' : 'New medicine'}</h2>
    <p class="sub">Say how many are in the box and how often they go — the countdown looks after itself.</p>
    <form id="med-form" data-id="${esc(id || '')}">
      ${personField(m ? m.personId : defaultPerson())}
      <div class="field two-up">
        <div><label for="md-name">Medicine</label><input id="md-name" type="text" name="name" value="${esc(m?.name || '')}" placeholder="Metformin" autocomplete="off" maxlength="40"></div>
        <div><label for="md-dose">Strength <span class="hint">optional</span></label><input id="md-dose" type="text" name="dose" value="${esc(m?.dose || '')}" placeholder="500mg" autocomplete="off" maxlength="20"></div>
      </div>
      <div class="field two-up">
        <div><label for="md-freq">How often</label>
          <select id="md-freq" name="perDay">
            ${FREQ.map(f => `<option value="${f.v}" ${m && Number(m.perDay) === f.v ? 'selected' : ''}>${f.label}</option>`).join('')}
          </select>
        </div>
        <div><label for="md-qty">How many in the box</label><input id="md-qty" type="number" name="qty" min="0" step="1" value="${esc(m?.qty ?? '')}" placeholder="60"></div>
      </div>
      <div class="field two-up">
        <div><label for="md-coll">Picked up on</label><input id="md-coll" type="date" name="collected" value="${esc(m?.collected || todayStr())}"></div>
        <div><label for="md-rep">Repeats left</label><input id="md-rep" type="number" name="repeats" min="0" step="1" value="${esc(m?.repeats ?? 0)}"></div>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">${m ? 'Save' : 'Add medicine'}</button>
      </div>
    </form>
  </div>`);
  $('#md-name').focus();
  $('#md-name').select();
}

async function saveMedForm(form) {
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  if (!name) { $('#md-name').focus(); return; }
  const old = form.dataset.id ? state.meds.find(x => x.id === form.dataset.id) : null;
  const rec = {
    id: old?.id || uid(),
    personId: String(fd.get('personId') || defaultPerson()),
    name,
    dose: String(fd.get('dose') || '').trim(),
    perDay: Number(fd.get('perDay') || 1),
    qty: Number(fd.get('qty') || 0),
    collected: String(fd.get('collected') || todayStr()),
    repeats: Math.max(0, Number(fd.get('repeats') || 0)),
    active: old ? old.active !== false : true,
    createdAt: old?.createdAt || Date.now(),
  };
  await dbPut('meds', rec);
  if (old) Object.assign(old, rec); else state.meds.push(rec);
  closeOverlay();
  state.view = 'health';
  render();
  const s = medSupply(rec);
  if (!old) toast(s ? `${rec.name} runs out ${relDay(s.runsOut)}` : `Added ${rec.name}`);
}

async function collectMed(id) {
  const m = state.meds.find(x => x.id === id);
  if (!m) return;
  const before = { collected: m.collected, repeats: m.repeats };
  m.collected = todayStr();
  m.repeats = Math.max(0, Number(m.repeats || 0) - 1);
  await dbPut('meds', m);
  closeOverlay();
  render();
  const s = medSupply(m);
  const msg = m.repeats
    ? `${m.name} — ${s ? `runs out ${relDay(s.runsOut)}` : 'supply restarted'}, ${plural(m.repeats, 'repeat', 'repeats')} left`
    : `${m.name} — that was the last repeat`;
  toast(msg, async () => { Object.assign(m, before); await dbPut('meds', m); render(); });
}

async function setMedActive(id, on) {
  const m = state.meds.find(x => x.id === id);
  if (!m) return;
  m.active = on;
  await dbPut('meds', m);
  closeOverlay();
  render();
  toast(on ? `Back on ${m.name}` : `Stopped ${m.name}`, async () => { m.active = !on; await dbPut('meds', m); render(); });
}

async function deleteMed(id) {
  const m = state.meds.find(x => x.id === id);
  if (!m) return;
  await dbDel('meds', id);
  state.meds = state.meds.filter(x => x.id !== id);
  closeOverlay();
  render();
  toast(`Deleted ${m.name}`, async () => { await dbPut('meds', m); state.meds.push(m); render(); });
}

function openMedDetails(id) {
  const m = state.meds.find(x => x.id === id);
  if (!m) return;
  const s = medSupply(m);
  const fact = (dt, dd) => `<div class="fact"><dt>${dt}</dt><dd>${dd}</dd></div>`;
  const runs = !s
    ? 'Taken only when needed'
    : s.left < 0
      ? `Ran out ${relDay(s.runsOut)}`
      : s.left === 0
        ? `${fmtFull(s.runsOut)} — today is the last day`
        : `${fmtFull(s.runsOut)} — ${s.left} ${s.left === 1 ? 'day' : 'days'} left`;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${esc(m.name)}${m.dose ? ` <em class="dose">${esc(m.dose)}</em>` : ''}</h2>
    <p class="sub">${manyPeople() ? `${esc(personName(m.personId))} · ` : ''}${freqLabel(m.perDay)}${m.active === false ? ' · no longer taken' : ''}</p>
    <dl class="pc-facts">
      ${fact('Runs out', esc(runs))}
      ${fact('Last picked up', `${fmtFull(m.collected)}${Number(m.qty) ? ` · ${m.qty} in the box` : ''}`)}
      ${fact('Repeats left', Number(m.repeats) ? cap(plural(Number(m.repeats), 'repeat', 'repeats')) : 'None — the next one needs a new script')}
    </dl>
    <div class="dialog-actions">
      <button class="btn btn--danger push" data-act="med-del" data-id="${m.id}">${ICON.trash}</button>
      <button class="btn" data-act="med-stop" data-id="${m.id}" data-on="${m.active === false}">${m.active === false ? 'Taking it again' : 'No longer taking'}</button>
      <button class="btn" data-act="med-edit" data-id="${m.id}">Edit</button>
      ${m.active === false ? '' : `<button class="btn btn--primary" data-act="med-collect" data-id="${m.id}">Collected it today</button>`}
    </div>
  </div>`);
}

function openStoppedMeds() {
  const list = minePerson(state.meds).filter(m => m.active === false).sort((a, b) => b.createdAt - a.createdAt);
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>No longer taken</h2>
    <p class="sub">Kept in case they come back to it.</p>
    <ul class="stack" style="margin-top:14px">
      ${list.map(m => `<li><div class="row">
        <span class="body title">${esc(m.name)}${m.dose ? ` <em>${esc(m.dose)}</em>` : ''}</span>
        <span class="trail">${personTag(m.personId)}<button class="btn" data-act="med-stop" data-id="${m.id}" data-on="true">Taking it again</button></span>
      </div></li>`).join('')}
    </ul>
    <div class="dialog-actions"><button class="btn btn--primary" data-act="close">Close</button></div>
  </div>`);
}

/* ---- health: visits ---- */
function openVisitDialog(date) {
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>Log a visit</h2>
    <p class="sub">Write down what was said while it is still fresh.</p>
    <form id="visit-form">
      ${personField(defaultPerson())}
      <div class="field two-up">
        <div><label for="vs-who">Who did they see</label><input id="vs-who" type="text" name="who" placeholder="Dr Patel, Greenlane Medical" autocomplete="off" maxlength="60"></div>
        <div><label for="vs-date">Day</label><input id="vs-date" type="date" name="date" value="${date || todayStr()}"></div>
      </div>
      <div class="field">
        <label for="vs-reason">What was it about</label>
        <input id="vs-reason" type="text" name="reason" placeholder="Blood pressure check" autocomplete="off" maxlength="60">
      </div>
      <div class="field">
        <label for="vs-out">What came of it</label>
        <textarea id="vs-out" name="outcome" rows="3" placeholder="Blood pressure 138/84. Staying on the same dose, bloods again before the next visit."></textarea>
      </div>
      <div class="field">
        <label for="vs-rev">Come back by <span class="hint">optional</span></label>
        <input id="vs-rev" type="date" name="review">
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">Save visit</button>
      </div>
    </form>
  </div>`);
  $('#vs-who').focus();
}

async function saveVisitForm(form) {
  const fd = new FormData(form);
  const who = String(fd.get('who') || '').trim();
  if (!who) { $('#vs-who').focus(); return; }
  const rec = {
    id: uid(),
    personId: String(fd.get('personId') || defaultPerson()),
    who,
    date: String(fd.get('date') || todayStr()),
    reason: String(fd.get('reason') || '').trim(),
    outcome: String(fd.get('outcome') || '').trim(),
    review: String(fd.get('review') || ''),
    createdAt: Date.now(),
  };
  await dbPut('visits', rec);
  state.visits.push(rec);
  closeOverlay();
  state.view = 'health';
  render();
  toast(rec.review ? `Logged — review due ${relDay(rec.review)}` : 'Logged');
}

function openVisitDetails(id) {
  const v = state.visits.find(x => x.id === id);
  if (!v) return;
  const overdue = v.review && daysBetween(todayStr(), v.review) < 0;
  openScrim(`<div class="dialog" role="dialog" aria-modal="true">
    <h2>${esc(v.reason || 'Visit')}</h2>
    <p class="sub">${manyPeople() ? `${esc(personName(v.personId))} · ` : ''}${fmtFull(v.date)} · ${esc(v.who)}</p>
    <p class="note">${v.outcome ? esc(v.outcome) : '<span class="none">Nothing written down.</span>'}</p>
    ${v.review ? `<p class="page-sub ${overdue ? 'is-due' : ''}">Come back by ${fmtFull(v.review)} — ${relDay(v.review)}</p>` : ''}
    <div class="dialog-actions">
      <button class="btn btn--danger push" data-act="visit-del" data-id="${v.id}">${ICON.trash}</button>
      <button class="btn" data-act="close">Close</button>
      <button class="btn btn--primary" data-act="visit-book" data-id="${v.id}">Book the next one</button>
    </div>
  </div>`);
}

function bookVisit(id) {
  const v = state.visits.find(x => x.id === id);
  if (!v) return;
  closeOverlay();
  const date = v.review && v.review >= todayStr() ? v.review : todayStr();
  openEventDialog(date, 'appointment', `${v.reason ? `${v.reason} — ` : ''}${v.who}`);
}

async function deleteVisit(id) {
  const v = state.visits.find(x => x.id === id);
  if (!v) return;
  await dbDel('visits', id);
  state.visits = state.visits.filter(x => x.id !== id);
  closeOverlay();
  render();
  toast('Deleted that visit', async () => { await dbPut('visits', v); state.visits.push(v); render(); });
}

/* ================= command palette ================= */
const ACTIONS = [
  { label: 'New appointment', icon: 'calendar', run: () => openEventDialog(state.selDate, 'appointment') },
  { label: 'New deadline', icon: 'due', run: () => openEventDialog(state.selDate, 'deadline') },
  { label: 'New task', icon: 'tasks', run: () => { go('tasks'); state.taskTab = 'open'; state.focusComposer = true; render(); } },
  { label: 'New note', icon: 'note', run: () => newNote() },
  { label: 'New notebook', icon: 'book', run: () => { go('notes'); openBookDialog(); } },
  { label: 'Add papers', icon: 'upload', run: () => $('#paper-file').click() },
  { label: 'New box', icon: 'box', run: () => { go('papers'); openCollDialog(); } },
  { label: 'New medicine', icon: 'health', run: () => { go('health'); state.people.length ? openMedDialog() : openPersonDialog(); } },
  { label: 'Log a doctor visit', icon: 'visit', run: () => { go('health'); state.people.length ? openVisitDialog() : openPersonDialog(); } },
  { label: 'Add someone', icon: 'person', run: () => { go('health'); openPersonDialog(); } },
  { label: 'Save a link', icon: 'bookmark', run: () => { go('bookmarks'); state.markTags = []; state.focusMark = true; render(); } },
  { label: 'How tagging works', icon: 'rules', run: () => { go('bookmarks'); openRulesDialog(); } },
  { label: 'Go to Calendar', icon: 'calendar', run: () => go('calendar') },
  { label: 'Go to Tasks', icon: 'tasks', run: () => go('tasks') },
  { label: 'Go to Notes', icon: 'note', run: () => { state.noteBook = 'all'; go('notes'); } },
  { label: 'Go to Health', icon: 'health', run: () => go('health') },
  { label: 'Go to Papers', icon: 'papers', run: () => go('papers') },
  { label: 'Go to Bookmarks', icon: 'bookmark', run: () => { state.markTags = []; go('bookmarks'); } },
];

let paletteResults = [], paletteIndex = 0;

function paletteMatches(q) {
  const s = q.trim().toLowerCase();
  const out = [];
  const acts = ACTIONS.filter(a => !s || a.label.toLowerCase().includes(s)).slice(0, s ? 4 : 8);
  acts.forEach(a => out.push({ group: 'Actions', icon: ICON[a.icon], title: a.label, run: a.run }));
  if (s) {
    state.events.filter(e => e.title.toLowerCase().includes(s)).slice(0, 5).forEach(e => out.push({
      group: 'Calendar', icon: e.type === 'deadline' ? ICON.due : ICON.calendar, title: e.title,
      trail: fmtShort(e.date), run: () => { state.selDate = e.date; const d = fromDateStr(e.date); state.calYear = d.getFullYear(); state.calMonth = d.getMonth(); go('calendar'); openEventDetails(e.id); },
    }));
    state.todos.filter(td => td.text.toLowerCase().includes(s)).slice(0, 5).forEach(td => out.push({
      group: 'Tasks', icon: ICON.tasks, title: td.text, trail: catLabel(td.category),
      run: () => { state.catFilter = 'all'; state.taskTab = td.done ? 'done' : 'open'; go('tasks'); },
    }));
    state.notes.filter(n => `${n.title} ${noteTextOf(n.body)} ${n.book || ''}`.toLowerCase().includes(s)).slice(0, 5).forEach(n => out.push({
      group: 'Notes', icon: ICON.note, title: n.title || 'Untitled',
      trail: n.book || fmtFiled(n.updatedAt || n.createdAt),
      run: () => { state.noteBook = 'all'; state.noteId = n.id; go('notes'); },
    }));
    state.papers.filter(p => p.name.toLowerCase().includes(s)).slice(0, 5).forEach(p => out.push({
      group: 'Papers', icon: ICON.papers, title: p.name, trail: (p.box || 'Unsorted') + (p.folder ? ' / ' + p.folder : ''),
      run: () => { state.paperBox = p.box || '__unsorted'; state.paperFolder = 'all'; go('papers'); openViewer(p.id); },
    }));
    state.meds.filter(m => `${m.name} ${m.dose || ''}`.toLowerCase().includes(s)).slice(0, 5).forEach(m => out.push({
      group: 'Medicines', icon: ICON.health, title: `${m.name}${m.dose ? ` ${m.dose}` : ''}`,
      trail: manyPeople() ? firstName(m.personId) : supplyWord(m),
      run: () => { state.person = m.personId; go('health'); openMedDetails(m.id); },
    }));
    state.visits.filter(v => `${v.who} ${v.reason} ${v.outcome}`.toLowerCase().includes(s)).slice(0, 5).forEach(v => out.push({
      group: 'Visits', icon: ICON.visit, title: `${v.reason || 'Visit'} — ${v.who}`, trail: fmtShort(v.date),
      run: () => { state.person = v.personId; go('health'); openVisitDetails(v.id); },
    }));
    state.people.filter(p => p.name.toLowerCase().includes(s)).slice(0, 4).forEach(p => out.push({
      group: 'People', icon: ICON.person, title: p.name,
      trail: `${liveMeds().filter(m => m.personId === p.id).length}`,
      run: () => { state.person = p.id; go('health'); },
    }));
    /* A saved site is findable by its name, its address or any tag on it —
       tags included because "that power company page" is how you remember. */
    state.bookmarks
      .map(b => ({ b, tags: tagList(b) }))
      .filter(({ b, tags }) => `${b.title} ${hostOf(b.url)} ${b.note || ''} ${tags.join(' ')}`.toLowerCase().includes(s))
      .slice(0, 6)
      .forEach(({ b, tags }) => out.push({
        group: 'Bookmarks', icon: ICON.bookmark, title: b.title, trail: tags.slice(0, 2).join(' · ') || hostOf(b.url),
        run: () => { go('bookmarks'); visitBookmark(b.id); window.open(b.url, '_blank', 'noopener'); },
      }));
    [...new Set(state.bookmarks.flatMap(tagList))].filter(t => t.includes(s)).slice(0, 4).forEach(t => out.push({
      group: 'Tags', icon: ICON.tag, title: t,
      trail: `${state.bookmarks.filter(b => tagList(b).includes(t)).length}`,
      run: () => { state.markTags = [t]; go('bookmarks'); },
    }));
    BOXES.filter(b => b.name.toLowerCase().includes(s)).slice(0, 4).forEach(b => out.push({
      group: 'Boxes', icon: ICON.box, title: b.name, trail: `${papersIn(b.name).length}`,
      run: () => { state.paperBox = b.name; state.paperFolder = 'all'; go('papers'); },
    }));
  }
  return out;
}

function paletteList() {
  if (!paletteResults.length) return '<p class="empty" style="padding:16px 10px">Nothing matches that.</p>';
  let html = '', group = '';
  paletteResults.forEach((r, i) => {
    if (r.group !== group) { group = r.group; html += `<p class="grp">${group}</p>`; }
    html += `<button class="opt" data-act="palette-run" data-i="${i}" aria-selected="${i === paletteIndex}">
      ${r.icon}<span class="title">${esc(r.title)}</span>${r.trail ? `<span class="trail num">${esc(r.trail)}</span>` : ''}</button>`;
  });
  return html;
}

function openPalette() {
  paletteResults = paletteMatches('');
  paletteIndex = 0;
  openScrim(`<div class="palette" role="dialog" aria-modal="true" aria-label="Search">
    <div class="palette-input">${ICON.search}<input id="palette-q" type="text" placeholder="Search everything, or type an action" autocomplete="off" spellcheck="false"></div>
    <div class="palette-list" id="palette-list">${paletteList()}</div>
    <div class="palette-foot"><span>↑↓ to move</span><span>↵ to open</span><span>esc to close</span></div>
  </div>`);
  $('#palette-q').focus();
}

function paletteMove(delta) {
  if (!paletteResults.length) return;
  paletteIndex = (paletteIndex + delta + paletteResults.length) % paletteResults.length;
  $('#palette-list').innerHTML = paletteList();
  const sel = $('#palette-list .opt[aria-selected="true"]');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function paletteRun(i) {
  const r = paletteResults[i];
  if (!r) return;
  closeOverlay();
  r.run();
}

/* ================= toast ================= */
let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast"><span>${esc(message)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}</div>`;
  if (undo) root.querySelector('[data-act="undo"]').onclick = () => { clearTimeout(toastTimer); root.innerHTML = ''; undo(); };
  toastTimer = setTimeout(() => {
    const el = root.querySelector('.toast');
    if (!el) return;
    el.classList.add('out');
    setTimeout(() => { root.innerHTML = ''; }, 170);
  }, undo ? 6000 : 2600);
}

/* ================= wiring ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;

  switch (act) {
    /* shell */
    case 'nav':
      if (el.dataset.view === 'papers') { state.paperBox = 'all'; state.paperFolder = 'all'; }
      if (el.dataset.view === 'tasks') { state.catFilter = 'all'; }
      if (el.dataset.view === 'notes') { state.noteBook = 'all'; state.noteQuery = ''; }
      if (el.dataset.view === 'health') { state.showAllVisits = false; }
      if (el.dataset.view === 'bookmarks') { state.markTags = []; }
      go(el.dataset.view);
      break;
    case 'nav-open': document.body.classList.add('nav-open'); $('#scrim').hidden = false; break;
    case 'sync-open': openSyncDialog(); break;
    case 'sync-off': disableSync(); break;
    case 'backup-export': exportBackup(); break;
    case 'backup-import': $('#backup-file').click(); break;
    case 'scrim': if (e.target === el) closeOverlay(); break;
    case 'close': closeOverlay(); break;
    case 'palette': openPalette(); break;
    case 'palette-run': paletteRun(Number(el.dataset.i)); break;
    case 'new-menu':
      openMenu(el, [
        { act: 'new-event', type: 'appointment', icon: ICON.calendar, label: 'Appointment' },
        { act: 'new-event', type: 'deadline', icon: ICON.due, label: 'Deadline' },
        { act: 'new-task', icon: ICON.tasks, label: 'Task' },
        { act: 'note-new', icon: ICON.note, label: 'Note' },
        { act: 'med-new', icon: ICON.health, label: 'Medicine' },
        { act: 'visit-new', icon: ICON.visit, label: 'Doctor visit' },
        { act: 'mark-new', icon: ICON.bookmark, label: 'Bookmark' },
        { act: 'papers-add', icon: ICON.upload, label: 'Paper' },
        { act: 'coll-new', icon: ICON.box, label: 'Paper box' },
        { act: 'list-new', icon: ICON.list, label: 'List' },
      ]);
      break;

    /* create */
    case 'new-event': {
      const date = el.dataset.date || state.selDate;
      const type = el.dataset.type || 'appointment';
      closeOverlay();
      openEventDialog(date, type);
      break;
    }
    case 'new-task':
      closeOverlay();
      state.taskTab = 'open';
      state.focusComposer = true;
      go('tasks');
      break;
    case 'mark-new':
      closeOverlay();
      state.markTags = [];
      state.focusMark = true;
      go('bookmarks');
      break;

    /* calendar */
    case 'cal-prev': state.calMonth--; if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; } render(); break;
    case 'cal-next': state.calMonth++; if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; } render(); break;
    case 'cal-today': {
      const d = new Date();
      state.calYear = d.getFullYear(); state.calMonth = d.getMonth(); state.selDate = todayStr();
      render(); break;
    }
    case 'cal-day': {
      const ds = el.dataset.date;
      state.selDate = ds;
      const d = fromDateStr(ds);
      if (d.getMonth() !== state.calMonth) { state.calYear = d.getFullYear(); state.calMonth = d.getMonth(); }
      render(); break;
    }
    case 'event-open': openEventDetails(id); break;
    case 'event-del': removeEvent(id); break;

    /* tasks */
    case 'task-tab': state.taskTab = el.dataset.tab; render(); break;
    case 'cat':
      state.catFilter = el.dataset.cat;
      if (el.dataset.cat !== 'all') state.composerCat = el.dataset.cat;
      go('tasks');
      break;
    case 'task-toggle': toggleTask(id); break;
    case 'task-del': e.stopPropagation(); deleteTask(id); break;
    case 'composer-cat': state.composerCat = el.dataset.cat; state.focusComposer = true; render(); break;
    case 'composer-add': addTask($('#composer').value); break;
    case 'list-new': closeOverlay(); openListDialog(); break;
    case 'list-del': {
      const cat = CATS.find(c => c.id === el.dataset.cat);
      if (!cat) break;
      if (CATS.length <= 1) { toast('Keep at least one list.'); break; }
      const n = openTodos().filter(td => td.category === cat.id).length;
      confirmDialog({
        title: `Delete “${cat.label}”?`,
        sub: n ? `${n} open ${n === 1 ? 'task' : 'tasks'} will move to “${CATS.find(c => c.id !== cat.id).label}”.` : 'It has no open tasks.',
        danger: 'Delete list',
        act: 'list-del-yes',
        id: cat.id,
      });
      break;
    }
    case 'list-del-yes': deleteList(id); break;
    case 'clear-done': {
      const n = state.todos.filter(t => t.done).length;
      confirmDialog({ title: `Clear ${n} finished ${n === 1 ? 'task' : 'tasks'}?`, sub: 'You can undo this straight afterwards.', danger: 'Clear them', act: 'clear-done-yes' });
      break;
    }
    case 'clear-done-yes': clearDone(); break;

    /* health */
    case 'person': state.person = el.dataset.id; render(); break;
    case 'person-new': closeOverlay(); openPersonDialog(); break;
    case 'person-edit': openPersonDialog(id); break;
    case 'person-copy': copyPerson(id); break;
    case 'person-del': {
      const p = personRec(id);
      if (!p) break;
      const n = state.meds.filter(m => m.personId === id).length + visitsFor(id).length;
      confirmDialog({
        title: `Remove ${p.name}?`,
        sub: n ? `Their ${plural(n, 'medicine and visit', 'medicines and visits')} go too. You can undo it straight afterwards.` : 'Nothing is filed under them yet.',
        danger: 'Remove',
        act: 'person-del-yes',
        id,
      });
      break;
    }
    case 'person-del-yes': deletePerson(id); break;
    case 'med-new':
      closeOverlay();
      go('health');
      state.people.length ? openMedDialog() : openPersonDialog();
      break;
    case 'med-open': openMedDetails(id); break;
    case 'med-edit': closeOverlay(); openMedDialog(id); break;
    case 'med-collect': collectMed(id); break;
    case 'med-stop': setMedActive(id, el.dataset.on === 'true'); break;
    case 'med-stopped': openStoppedMeds(); break;
    case 'med-del': {
      const m = state.meds.find(x => x.id === id);
      if (!m) break;
      confirmDialog({ title: `Delete ${m.name}?`, sub: 'To keep the record but stop the countdown, use “No longer taking” instead.', danger: 'Delete', act: 'med-del-yes', id });
      break;
    }
    case 'med-del-yes': deleteMed(id); break;
    case 'visit-new':
      closeOverlay();
      go('health');
      state.people.length ? openVisitDialog() : openPersonDialog();
      break;
    case 'visit-open': openVisitDetails(id); break;
    case 'visit-book': bookVisit(id); break;
    case 'visits-all': state.showAllVisits = true; render(); break;
    case 'visit-del': {
      const v = state.visits.find(x => x.id === id);
      if (!v) break;
      confirmDialog({ title: 'Delete this visit?', sub: `${v.reason ? `${v.reason} — ` : ''}${v.who}, ${fmtShort(v.date)}.`, danger: 'Delete', act: 'visit-del-yes', id });
      break;
    }
    case 'visit-del-yes': deleteVisit(id); break;
    case 'health-script': {
      const m = state.meds.find(x => x.id === id);
      closeOverlay();
      openEventDialog(todayStr(), 'appointment', m ? `Doctor — new script for ${m.name}` : 'Doctor');
      break;
    }
    case 'mark-open': state.person = personRec(id) ? id : 'all'; go('health'); break;

    /* papers */
    case 'paper-view': state.paperView = el.dataset.mode; render(); break;
    case 'folder': state.paperFolder = el.dataset.folder; render(); break;
    case 'box':
      state.paperBox = el.dataset.box;
      state.paperFolder = 'all';
      $('#pane').scrollTop = 0;
      render();
      break;
    case 'coll-new': closeOverlay(); openCollDialog(); break;
    case 'coll-add': addBox(el.dataset.box); render(); break;
    case 'coll-menu': {
      const name = el.dataset.box;
      openMenu(el, [
        { act: 'coll-rename', icon: ICON.edit, label: 'Rename or recolour', box: name },
        { act: 'coll-del', icon: ICON.trash, label: 'Delete box', box: name },
      ]);
      break;
    }
    case 'coll-rename': openCollDialog(el.dataset.box); break;
    case 'coll-del': {
      const name = el.dataset.box;
      const n = papersIn(name).length;
      confirmDialog({
        title: `Delete “${name}”?`,
        sub: n ? `${cap(plural(n, 'paper', 'papers'))} inside will move to Unsorted — nothing is thrown away.` : 'It is empty.',
        danger: 'Delete box',
        act: 'coll-del-yes',
        id: name,
      });
      break;
    }
    case 'coll-del-yes': deleteBox(id); break;
    /* bookmarks */
    case 'mark-add': addBookmarks($('#mark-url').value); break;
    case 'mark-view': state.markView = el.dataset.mode; render(); break;
    case 'mark-visit': visitBookmark(el.dataset.id); break;   /* the anchor opens the tab itself */
    case 'mark-edit': openMarkDialog(id); break;
    case 'mark-del': deleteBookmark(id); break;
    case 'mark-only': state.markTags = [el.dataset.tag]; go('bookmarks'); break;
    case 'mark-filter': {
      const t = el.dataset.tag;
      if (t === 'all') state.markTags = [];
      else state.markTags = state.markTags.includes(t) ? state.markTags.filter(x => x !== t) : [...state.markTags, t];
      go('bookmarks');
      break;
    }
    case 'mark-tag-add': addMarkTag(id, $('#mark-newtag').value, $('#mark-everywhere').checked); break;
    case 'mark-tag-off': dropMarkTag(id, el.dataset.tag); break;
    case 'mark-tag-on': restoreMarkTag(id, el.dataset.tag); break;
    case 'mark-rules': closeOverlay(); openRulesDialog(); break;
    case 'rule-del': deleteTagRule(el.dataset.host); break;

    /* notes */
    case 'note-new': newNote(); break;
    case 'note-open': state.noteId = id; render(); break;
    case 'note-back': state.noteId = null; render(); break;
    case 'note-del': deleteNote(id); break;
    case 'note-book': state.noteBook = el.dataset.book; render(); break;
    case 'nbook': state.noteBook = el.dataset.book; go('notes'); break;
    case 'book-new': closeOverlay(); openBookDialog(); break;
    case 'book-menu':
      openMenu(el, [
        { act: 'book-rename', box: el.dataset.book, icon: ICON.edit, label: 'Rename notebook' },
        { act: 'book-del', box: el.dataset.book, icon: ICON.trash, label: 'Delete notebook' },
      ]);
      break;
    case 'book-rename': openBookDialog(el.dataset.box); break;
    case 'book-del':
      confirmDialog({
        title: `Delete “${el.dataset.box}”?`,
        sub: 'The notes inside stay — they just lose the notebook.',
        danger: 'Delete notebook', act: 'book-del-yes', id: el.dataset.box,
      });
      break;
    case 'book-del-yes': deleteNotebook(id); break;
    case 'ed-unlink': edUnlink(); break;

    case 'papers-add': closeOverlay(); $('#paper-file').click(); break;
    case 'paper-open': openViewer(id); break;
    case 'paper-del': deletePaper(id); break;
    case 'skip-paper': closeOverlay(); if (!nextInQueue()) render(); break;
  }
});

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'event-form') saveEventForm(e.target);
  if (e.target.id === 'paper-form') savePaperForm(e.target);
  if (e.target.id === 'person-form') savePersonForm(e.target);
  if (e.target.id === 'med-form') saveMedForm(e.target);
  if (e.target.id === 'visit-form') saveVisitForm(e.target);
  if (e.target.id === 'coll-form') submitCollForm(e.target);
  if (e.target.id === 'book-form') submitBookForm(e.target);
  if (e.target.id === 'link-form') applyLinkForm(e.target);
  if (e.target.id === 'mark-form') {
    saveMarkFields(e.target.dataset.id).then(() => { closeOverlay(); render(); });
  }
  if (e.target.id === 'list-form') {
    const name = String(new FormData(e.target).get('name') || '').trim();
    if (!name) { $('#list-name').focus(); return; }
    addList(name);
  }
  if (e.target.id === 'sync-form') submitSyncForm(e.target);
});

async function submitSyncForm(form) {
  const f = new FormData(form);
  const endpoint = String(f.get('endpoint') || '').trim();
  const household = String(f.get('household') || '').trim();
  const passphrase = String(f.get('passphrase') || '').trim();
  const invite = String(f.get('invite') || '').trim();
  if (!endpoint || !household || !passphrase) return;

  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Setting up…';
  try {
    await enableSync(endpoint, household, passphrase, invite);
    closeOverlay();
    render();
    toast('Sync is on. Use the same passphrase on your other devices.');
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Turn on sync';
    /* The invite only appears once the server has actually asked for it, so
       joining a household you already have stays a three-field job. */
    if (err.needsInvite) {
      const field = $('#invite-field');
      if (field?.hidden) {
        field.hidden = false;
        $('#sync-invite')?.focus();
        toast('Check the household name and passphrase match your other device exactly.');
        return;
      }
      toast('That invite code was not accepted.');
      return;
    }
    toast(err.message || 'Could not reach that server.');
  }
}

document.addEventListener('input', e => {
  if (e.target.id === 'composer') state.composerText = e.target.value;
  if (e.target.id === 'note-title' || e.target.id === 'note-body') noteInput();
  /* the list redraws by itself so the caret never leaves the search box */
  if (e.target.id === 'notes-q') {
    state.noteQuery = e.target.value;
    refreshNoteItems();
  }
  /* The preview redraws on its own rather than through render(), so the caret
     never moves while you are still pasting. */
  if (e.target.id === 'mark-url') {
    state.markText = e.target.value;
    const el = $('#mark-preview');
    if (el) el.innerHTML = markPreview(state.markText);
  }
  if (e.target.id === 'palette-q') {
    paletteResults = paletteMatches(e.target.value);
    paletteIndex = 0;
    $('#palette-list').innerHTML = paletteList();
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'paper-file') {
    const files = e.target.files;
    e.target.value = '';
    if (files.length) queueFiles(files);
  }
  if (e.target.id === 'backup-file') {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importBackup(file);
  }
  if (e.target.id === 'folder-select') {
    const wrap = $('#new-folder-wrap');
    wrap.hidden = e.target.value !== '__new';
    if (!wrap.hidden) wrap.querySelector('input').focus();
  }
  if (e.target.id === 'box-select') {
    const wrap = $('#new-box-wrap');
    wrap.hidden = e.target.value !== '__newbox';
    if (!wrap.hidden) wrap.querySelector('input').focus();
  }
  if (e.target.id === 'ed-block') {
    const val = e.target.value;
    restoreNoteRange();
    runEd('block', val);
  }
  if (e.target.id === 'note-book-select') {
    const n = noteRec(state.noteId);
    if (n) {
      n.book = e.target.value;
      dbPut('notes', n).then(() => { refreshNoteItems(); renderSidebar(); });
    }
  }
});

document.addEventListener('keydown', e => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable;

  /* the document claims its own shortcuts (⌘B/I/U, ⌘K link, lists, Tab) first */
  if (e.target.id === 'note-body' && edKeydown(e)) return;
  if (e.target.id === 'note-title' && e.key === 'Enter') {
    e.preventDefault();
    const body = $('#note-body');
    if (body) {
      body.focus();
      const r = document.createRange();
      r.selectNodeContents(body);
      r.collapse(true);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
    return;
  }

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    overlayOpen() ? closeOverlay() : openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (overlayOpen()) { closeOverlay(); return; }
    if (document.body.classList.contains('nav-open')) { document.body.classList.remove('nav-open'); $('#scrim').hidden = true; }
    return;
  }
  if (e.target.id === 'palette-q') {
    if (e.key === 'ArrowDown') { e.preventDefault(); paletteMove(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); paletteMove(-1); }
    if (e.key === 'Enter') { e.preventDefault(); paletteRun(paletteIndex); }
    return;
  }
  if (e.target.id === 'composer' && e.key === 'Enter') { e.preventDefault(); addTask(e.target.value); return; }
  if (e.target.id === 'mark-url' && e.key === 'Enter') { e.preventDefault(); addBookmarks(e.target.value); return; }
  if (e.target.id === 'mark-newtag' && e.key === 'Enter') {
    e.preventDefault();
    addMarkTag($('#mark-form').dataset.id, e.target.value, $('#mark-everywhere').checked);
    return;
  }
  if (!typing && !overlayOpen()) {
    const jump = { c: 'calendar', k: 'tasks', p: 'papers', h: 'health', b: 'bookmarks' }[e.key.toLowerCase()];
    if (jump) { go(jump); return; }
    if (e.key.toLowerCase() === 'n') { e.preventDefault(); openEventDialog(state.selDate, 'appointment'); }
  }
});

/* drag papers — or a link out of another tab — in from the desktop */
let dragDepth = 0;
const showDrop = (on, label) => {
  const existing = $('.dropzone');
  if (on && !existing) {
    const el = document.createElement('div');
    el.className = 'dropzone';
    el.textContent = label || 'Drop to file it';
    $('#main').style.position = 'relative';
    $('#main').appendChild(el);
  } else if (!on && existing) existing.remove();
};
const dragKind = e => {
  const t = e.dataTransfer?.types;
  if (!t) return null;
  if (t.includes('Files')) return 'file';
  if (t.includes('text/uri-list') || t.includes('text/plain')) return 'link';
  return null;
};
document.addEventListener('dragenter', e => {
  const kind = dragKind(e);
  if (kind) { dragDepth++; showDrop(true, kind === 'link' ? 'Drop to bookmark it' : 'Drop to file it'); }
});
document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) showDrop(false); });
document.addEventListener('dragover', e => { if (dragKind(e)) e.preventDefault(); });
document.addEventListener('drop', e => {
  const kind = dragKind(e);
  if (!kind) return;
  e.preventDefault();
  dragDepth = 0; showDrop(false);
  if (kind === 'file') { queueFiles(e.dataTransfer.files); return; }
  const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (!parseLinks(text).urls.length) return;
  go('bookmarks');
  addBookmarks(text);
});

$('#scrim').addEventListener('click', () => { document.body.classList.remove('nav-open'); $('#scrim').hidden = true; });

/* ================= backup ================= */

/* The only copy of a household's records should never live in one place. This
   writes everything — records and the original scans — into a single file the
   user puts wherever they already trust: iCloud, Drive, a stick in a drawer. */
async function exportBackup() {
  const data = {};
  for (const s of STORES) data[s] = await dbAll(s);
  const file = await MokashiBackup.build(data);

  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `mokashi-${todayStr()}.mokashi`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);

  const n = Object.values(data).reduce((t, rows) => t + rows.length, 0);
  toast(`Saved ${n} ${n === 1 ? 'record' : 'records'} · ${bytes(file.size)}`);
}

async function importBackup(file) {
  let parsed;
  try {
    parsed = await MokashiBackup.read(file);
  } catch (err) {
    toast(err.message);
    return;
  }

  const rows = Object.values(parsed.data).reduce((t, r) => t + r.length, 0);
  /* Restore merges rather than replaces, and the newer copy of any record
     wins — the same rule sync uses, so restoring onto a device that has since
     moved on cannot roll it backwards. */
  let added = 0;
  for (const [store, records] of Object.entries(parsed.data)) {
    if (!STORES.includes(store)) continue;
    for (const rec of records) {
      const mine = state[store]?.find(x => x.id === rec.id);
      if (mine && (mine.updatedAt || 0) >= (rec.updatedAt || 0)) continue;
      await dbPut(store, rec, { fromSync: true });
      added++;
    }
  }

  await reloadState();
  render();
  toast(added ? `Restored ${added} of ${rows} records` : 'Everything in that file was already here');
}

/* ================= sync ================= */

const SYNC_WORDS = ('able acorn amber anchor apple arrow autumn bacon badge baker bamboo barley basil beacon beetle birch bishop bison blossom bramble brass bridge bronze butter cactus candle canyon cedar chalk cherry chimney cinder clover cobalt copper coral cotton cricket crimson crystal daisy dawn delta denim domino dragon ember fable falcon fennel fern fiddle flint forest fossil garnet ginger glacier granite harbor hazel heron hickory hollow indigo island ivory jasmine juniper kettle lantern lattice laurel lemon lichen lilac linen lotus lumber maple marble meadow mercury minnow mint mosaic moss nectar nickel nutmeg oak olive onyx opal orchard osprey otter paddle pebble pepper pewter pigeon pine plum pollen poppy prairie quarry quartz quill radish raven ribbon river rosemary rust saffron sage salmon sandal sapphire sequoia shale silver sparrow spruce stable stone sugar summit tamarind teak thistle thorn thunder timber topaz trellis tulip umber velvet walnut willow window winter yarrow').split(' ');

const genPassphrase = () => Array.from(crypto.getRandomValues(new Uint32Array(6)))
  .map(n => SYNC_WORDS[n % SYNC_WORDS.length]).join('-');

const syncDb = {
  allRaw: dbAllRaw,
  get: (store, id) => new Promise((res, rej) => {
    const q = db.transaction(store).objectStore(store).get(id);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  }),
  put: (store, rec) => dbPut(store, rec, { fromSync: true }),
  metaGet, metaSet,
};

function onSyncStatus(status, detail) {
  state.syncStatus = status;
  state.syncDetail = detail || null;
  if (status === 'idle' && detail?.pulled) { reloadState().then(render); return; }
  renderSidebar();
}

async function startEngine({ endpoint, key, token, invite }) {
  sync = new MokashiSyncEngine({
    endpoint, key, token, invite, stores: STORES, db: syncDb, onStatus: onSyncStatus,
  });
  sync.run();
}

async function enableSync(endpoint, household, passphrase, invite) {
  const { key, token } = await MokashiCrypto.derive(household, passphrase);

  /* Ask the server whether it knows this household before writing anything
     down. Pairing that says "sync is on" and then quietly fails in the sidebar
     is worse than pairing that refuses out loud. */
  const headers = { 'content-type': 'application/json', authorization: 'Bearer ' + token };
  if (invite) headers['x-invite'] = invite;

  let probe;
  try {
    probe = await fetch(endpoint.replace(/\/$/, '') + '/pull', {
      method: 'POST', headers, body: JSON.stringify({ since: 0 }),
    });
  } catch {
    throw new Error('Could not reach that server. Check the address and your connection.');
  }
  if (probe.status === 403) {
    const err = new Error('This server has not met that household before.');
    err.needsInvite = true;
    throw err;
  }
  if (probe.status === 401) throw new Error('That server turned down the passphrase. Check the address is a Mokashi sync server.');
  if (!probe.ok) throw new Error(`That server answered with an error (${probe.status}).`);

  await metaSet('endpoint', endpoint);
  await metaSet('household', household);
  await metaSet('key', key);      /* non-extractable — the passphrase itself is never stored */
  await metaSet('token', token);
  /* Kept so a device that reconnects to a server it was already admitted to
     does not have to be handed the code a second time. */
  if (invite) await metaSet('invite', invite);
  await startEngine({ endpoint, key, token, invite });
}

async function disableSync() {
  clearTimeout(sync?.timer);
  sync = null;
  for (const k of ['endpoint', 'household', 'key', 'token', 'invite', 'pushedAt', 'pulledAt']) await metaDel(k);
  state.syncStatus = 'off';
  closeOverlay();
  render();
  toast('Sync off. Everything stays on this device.');
}

async function openSyncDialog() {
  const endpoint = await metaGet('endpoint');
  const household = await metaGet('household');

  if (sync) {
    const last = state.syncDetail?.at;
    openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="Sync">
      <h2>Sync is on</h2>
      <p class="sub">Household <strong>${esc(household)}</strong>${last ? ` · last synced ${fmtFiled(last)}` : ''}.
        Records are encrypted on this device before they are sent, so the server only ever holds scrambled data.</p>
      <p class="sub">To add another device, open Mokashi there and enter the same household name and passphrase.</p>
      <div class="dialog-actions">
        <button class="btn" data-act="close">Done</button>
        <button class="btn btn--danger" data-act="sync-off">Turn off</button>
      </div>
    </div>`);
    return;
  }

  const suggestion = genPassphrase();
  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="Set up sync">
    <h2>Sync across devices</h2>
    <p class="sub">Your records are encrypted here, with a passphrase only your household knows, before anything leaves this device.</p>
    <form id="sync-form">
      <div class="field">
        <label for="sync-endpoint">Server address</label>
        <input id="sync-endpoint" name="endpoint" type="url" placeholder="https://mokashi-sync.your-name.workers.dev"
          value="${esc(endpoint || '')}" autocomplete="off" required>
      </div>
      <div class="field">
        <label for="sync-household">Household name</label>
        <input id="sync-household" name="household" type="text" placeholder="mokashi" value="${esc(household || '')}"
          autocomplete="off" required maxlength="40">
      </div>
      <div class="field">
        <label for="sync-pass">Passphrase</label>
        <input id="sync-pass" name="passphrase" type="text" value="${esc(suggestion)}" autocomplete="off" required>
        <p class="sub">Write this down somewhere safe. It is the only way in, and nobody — not even the server — can recover it for you.</p>
      </div>
      <div class="field" id="invite-field" hidden>
        <label for="sync-invite">Invite code</label>
        <input id="sync-invite" name="invite" type="text" autocomplete="off" maxlength="200">
        <p class="sub">This server has not met that household before. Starting a new one needs the server's invite code; joining an existing one just needs its exact name and passphrase.</p>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--primary">Turn on sync</button>
      </div>
    </form>
  </div>`);
}

/* ================= boot ================= */
/* Keyed off STORES rather than destructured positionally, so adding a store is
   a one-word change and cannot silently drop one on the floor. */
async function reloadState() {
  const loaded = await Promise.all(STORES.map(dbAll));
  STORES.forEach((store, i) => { state[store] = loaded[i]; });
  state.people.sort((a, b) => a.createdAt - b.createdAt);
  if (state.person !== 'all' && !personRec(state.person)) state.person = 'all';
  for (const name of [...new Set(state.papers.map(p => p.box).filter(Boolean))]) addBox(name);
  for (const name of [...new Set(state.notes.map(n => n.book).filter(Boolean))]) addNotebook(name);
}

(async function init() {
  try {
    db = await openDB();
    await claimPersistence();
    await reloadState();
    for (const p of state.papers) {
      if (p.box === undefined) { p.box = ''; await dbPut('papers', p); }
    }
    /* Records written before sync existed have no updatedAt. Backfill from
       createdAt so the first push sends real timestamps rather than zeroes,
       which would lose every one of them to the first edit made elsewhere. */
    for (const store of STORES) {
      for (const rec of state[store]) {
        if (!rec.updatedAt) { rec.updatedAt = rec.createdAt || Date.now(); await dbPut(store, rec, { fromSync: true }); }
      }
    }
  } catch (err) {
    $('#view').innerHTML = `<div class="page"><div class="page-head"><h1>Storage is blocked</h1></div>
      <p class="empty">Everything here is kept on this device, which needs the page served over http or https. Open it from a file server rather than straight off the disk and it will work.</p></div>`;
    console.error(err);
    return;
  }
  render();

  /* A device that has already been paired picks up where it left off without
     asking for the passphrase again — the key is in IndexedDB, unextractable. */
  try {
    const key = await metaGet('key');
    const token = await metaGet('token');
    const endpoint = await metaGet('endpoint');
    const invite = await metaGet('invite');
    if (key && token && endpoint) await startEngine({ endpoint, key, token, invite });
  } catch (err) {
    console.warn('[sync] could not resume', err);
  }

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* editor still works, just with divs */ }

  window.addEventListener('online', () => sync?.nudge(200));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { const p = captureOpenNote(); if (p) dbPut('notes', p); }
    else sync?.nudge(200);
  });
  window.addEventListener('beforeunload', () => { const p = captureOpenNote(); if (p) dbPut('notes', p); });

  window.MokashiDebug = {
    state, savePaper, render, uid, medSupply, healthAlerts, exportBackup, importBackup,
    dbPut, dbDel, dbAll, dbAllRaw, metaGet, reloadState,
    sync: () => sync,
  };
})();
