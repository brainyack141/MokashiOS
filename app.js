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

const CATS = [
  { id: 'health', label: 'Health' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'household', label: 'Household' },
  { id: 'work', label: 'Work' },
  { id: 'company', label: 'Company' },
];
const catColor = id => `var(--c-${CATS.some(c => c.id === id) ? id : 'household'})`;
const catLabel = id => (CATS.find(c => c.id === id) || CATS[2]).label;

/* ================= icons =================
   One family: 24-box, 1.6 stroke, round caps. Filled shapes are never mixed in. */
const svg = d => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  today: svg('<path d="M4 6.5h16M4 12h11M4 17.5h7"/>'),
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
  help: svg('<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.35 2.35 0 1 1 3.1 2.3c-.6.2-.95.72-.95 1.35v.45M12 16.5v.15"/>'),
  spark: svg('<path d="m11.5 4.5 1.65 4.35L17.5 10.5l-4.35 1.65L11.5 16.5 9.85 12.15 5.5 10.5l4.35-1.65Z"/><path d="M17.8 15.2v3.2M16.2 16.8h3.2"/>'),
};

/* ================= storage ================= */
let db;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mokashi-os', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('events', { keyPath: 'id' });
      d.createObjectStore('todos', { keyPath: 'id' });
      d.createObjectStore('papers', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const dbAll = store => new Promise((res, rej) => {
  const r = db.transaction(store).objectStore(store).getAll();
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const dbPut = (store, obj) => new Promise((res, rej) => {
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(obj);
  t.oncomplete = res; t.onerror = () => rej(t.error);
});
const dbDel = (store, id) => new Promise((res, rej) => {
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).delete(id);
  t.oncomplete = res; t.onerror = () => rej(t.error);
});

/* ================= state ================= */
const now = new Date();
const prefs = (() => { try { return JSON.parse(localStorage.getItem('mokashi-prefs') || '{}'); } catch { return {}; } })();
const savePrefs = () => { try { localStorage.setItem('mokashi-prefs', JSON.stringify({ view: state.view, paperView: state.paperView })); } catch { /* private mode */ } };

const state = {
  view: ['today', 'calendar', 'tasks', 'papers'].includes(prefs.view) ? prefs.view : 'today',
  events: [], todos: [], papers: [],
  calYear: now.getFullYear(), calMonth: now.getMonth(),
  selDate: todayStr(),
  taskTab: 'open',
  catFilter: 'all',
  composerCat: 'household',
  composerText: '',
  focusComposer: false,
  paperView: prefs.paperView === 'list' ? 'list' : 'grid',
  paperFolder: 'all',
  fileQueue: [],
  pendingFile: null,
};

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
  const t = todayStr();
  const counts = {
    today: eventsOn(t).length,
    tasks: openTodos().length,
    papers: state.papers.length,
  };
  const item = (view, icon, label, count) => `
    <button class="nav-item" data-act="nav" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}>
      ${icon}<span>${label}</span>${count ? `<span class="count num">${count}</span>` : ''}
    </button>`;

  const lists = CATS.map(c => {
    const n = openTodos().filter(td => td.category === c.id).length;
    const on = state.view === 'tasks' && state.catFilter === c.id;
    return `<button class="nav-item sub" data-act="cat" data-cat="${c.id}" style="--c:${catColor(c.id)}" ${on ? 'aria-current="page"' : ''} title="Show only ${c.label} tasks">
      <i class="swatch"></i><span>${c.label}</span>${n ? `<span class="count num">${n}</span>` : ''}
    </button>`;
  }).join('');

  const size = state.papers.reduce((n, p) => n + (p.blob?.size || 0), 0);
  const storage = state.papers.length
    ? `<strong>${state.papers.length} ${state.papers.length === 1 ? 'paper' : 'papers'}</strong> · ${bytes(size)}`
    : '<strong>Nothing filed yet</strong>';

  $('#sidebar').innerHTML = `
    <div class="brand">
      <div class="brand-mark">M</div>
      <div>
        <div class="brand-name">Mokashi</div>
        <div class="brand-sub">Household records</div>
      </div>
    </div>

    <div class="new-wrap">
      <button class="new-btn" data-act="new-menu">${ICON.plus}<span>New</span>${ICON.chevD.replace('class="icon"', 'class="icon chev"')}</button>
    </div>

    ${item('today', ICON.today, 'Today', counts.today)}
    ${item('calendar', ICON.calendar, 'Calendar', 0)}
    ${item('tasks', ICON.tasks, 'Tasks', counts.tasks)}
    ${item('papers', ICON.papers, 'Papers', counts.papers)}

    <p class="nav-label">Task lists</p>
    ${lists}

    <div class="side-foot">
      <button class="foot-link" data-act="help">${ICON.help}<span>How it works</span><kbd>?</kbd></button>
      <p>${storage}<br>Kept on this device only.</p>
    </div>`;
}

function renderTopbar() {
  const titles = { today: ['Today', ICON.today], calendar: ['Calendar', ICON.calendar], tasks: ['Tasks', ICON.tasks], papers: ['Papers', ICON.papers] };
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
  } else if (state.view === 'papers' && state.papers.length) {
    actions = `<div class="seg">
      <button data-act="paper-view" data-mode="grid" aria-selected="${state.paperView === 'grid'}" aria-label="Grid">${ICON.grid}</button>
      <button data-act="paper-view" data-mode="list" aria-selected="${state.paperView === 'list'}" aria-label="List">${ICON.list}</button>
    </div>`;
  }

  $('#topbar').innerHTML = `
    <button class="btn btn--icon menu-btn" data-act="nav-open" aria-label="Sections">${ICON.menu}</button>
    <div class="crumb">${icon}${title}</div>
    <div class="top-actions">
      ${actions}
      <button class="search-btn" data-act="palette">${ICON.search}<span class="lbl">Search</span><kbd>⌘K</kbd></button>
    </div>`;
}

/* ================= Today ================= */
function ledeFor(t) {
  const todays = eventsOn(t);
  const appts = todays.filter(e => e.type !== 'deadline').length;
  const dueToday = todays.filter(e => e.type === 'deadline').length;
  const open = openTodos().length;
  const parts = [];

  if (appts) parts.push(cap(plural(appts, 'appointment', 'appointments')) + ' today.');
  else if (!dueToday) parts.push('Nothing booked today.');

  const dl = nextDeadline();
  if (dl) parts.push(`<span class="due-word">${esc(dl.title)}</span> is due ${relDay(dl.date)}.`);

  parts.push(open ? cap(plural(open, 'task', 'tasks')) + ' still open.' : 'No tasks open.');
  return parts.join(' ');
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

function renderToday() {
  const t = todayStr();
  const isFresh = !state.events.length && !state.todos.length && !state.papers.length;

  if (isFresh) {
    return `<div class="today firstrun">
      <header class="today-head">
        <p class="today-day">${fmtDayName(t)}, ${fmtDM(t)}</p>
        <h1>This is where the household paperwork lives.</h1>
        <p class="lede">Appointments, deadlines, things to do and the letters that arrive — in one place instead of on the fridge, in an inbox and in a drawer.</p>
      </header>

      <div class="firstrun-cta">
        <button class="btn btn--primary btn--lg" data-act="demo-load">${ICON.spark}Fill it with an example week</button>
        <button class="btn btn--lg" data-act="help">${ICON.help}How it works</button>
      </div>
      <p class="firstrun-note">The example is a made-up household you can click through and then remove in one go. Nothing you add is touched by it.</p>

      <p class="sec sec-rule" style="margin-top:30px">Or put the first real thing in</p>
      <ul class="stack">
        <li><button class="row" data-act="new-event" data-type="appointment"><span class="lead" style="width:auto">${ICON.calendar}</span>
          <span class="body"><span class="title">Put an appointment in the calendar</span><span class="sub">The dentist, a birthday, the car service</span></span></button></li>
        <li><button class="row" data-act="new-task"><span class="lead" style="width:auto">${ICON.tasks}</span>
          <span class="body"><span class="title">Write down something to do</span><span class="sub">Sorted into Health, Shopping, Household, Work or Company</span></span></button></li>
        <li><button class="row" data-act="papers-add"><span class="lead" style="width:auto">${ICON.papers}</span>
          <span class="body"><span class="title">Photograph a letter or a bill</span><span class="sub">Filed into folders, readable full-screen later</span></span></button></li>
      </ul>

      <p class="firstrun-foot">Everything stays on this device. No account, nothing uploaded.</p>
    </div>`;
  }

  const head = `
    <header class="today-head">
      <p class="today-day">${fmtDayName(t)}</p>
      <h1>${fmtDM(t)}</h1>
      <p class="lede">${ledeFor(t)}</p>
    </header>`;

  const todays = eventsOn(t);
  let upcoming = '';
  for (let i = 1; i <= 7; i++) {
    const d = addDays(t, i);
    const evs = eventsOn(d);
    if (!evs.length) continue;
    upcoming += `<div class="daymark">${fmtShort(d)}</div><ul class="stack">${evs.map(e => eventRow(e)).join('')}</ul>`;
  }

  const open = openTodos();
  const taskRows = open.slice(0, 6).map(td => `
    <li><div class="row task">
      <button class="tog" data-act="task-toggle" data-id="${td.id}" aria-pressed="false">
        <span class="box">${ICON.check}</span>
        <span class="title">${esc(td.text)}</span>
      </button>
      <span class="trail"><span class="tag" style="--c:${catColor(td.category)}">${catLabel(td.category)}</span></span>
    </div></li>`).join('');

  const recent = state.papers.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
  const paperTiles = recent.map(p => {
    const src = p.thumb ? urlFor(p.thumb, urlsView) : (p.type.startsWith('image/') ? urlFor(p.blob, urlsView) : null);
    const shot = src ? `<img class="shot" src="${src}" alt="">` : `<div class="shot doc">${ICON.papers}</div>`;
    return `<button class="mini-paper" data-act="paper-open" data-id="${p.id}">${shot}<span class="nm">${esc(p.name)}</span></button>`;
  }).join('');

  return `<div class="today">
    ${head}
    <div class="today-grid">
      <div>
        <section>
          <p class="sec">Today <span class="count num">${todays.length}</span></p>
          ${todays.length
            ? `<ul class="stack">${todays.map(e => eventRow(e)).join('')}</ul>`
            : `<p class="empty">The calendar is clear. <button class="link" data-act="new-event" data-type="appointment">Put something in it</button></p>`}
        </section>
        <section class="sec-rule">
          <p class="sec">Next seven days</p>
          ${upcoming || '<p class="empty">Nothing booked between now and ' + fmtShort(addDays(t, 7)) + '.</p>'}
        </section>
      </div>

      <aside>
        <section class="panel">
          <div class="panel-head"><h2>Open tasks</h2>${open.length > 6 ? `<button class="link" data-act="nav" data-view="tasks">All ${open.length}</button>` : ''}</div>
          ${open.length ? `<ul class="stack">${taskRows}</ul>` : '<p class="empty">Nothing on the list.</p>'}
        </section>
        ${state.papers.length ? `
        <section class="panel">
          <div class="panel-head"><h2>Filed recently</h2><button class="link" data-act="nav" data-view="papers">All papers</button></div>
          <div class="mini-papers">${paperTiles}</div>
        </section>` : ''}
      </aside>
    </div>
  </div>`;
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
    const chips = evs.slice(0, 3).map(e => `<span class="evchip ${e.type === 'deadline' ? 'deadline' : ''}">
        ${e.time && e.type !== 'deadline' ? `<span class="t">${fmtTime(e.time)}</span>` : ''}
        <span class="nm">${esc(e.title)}</span></span>`).join('');
    const more = evs.length > 3 ? `<span class="evmore">${evs.length - 3} more</span>` : '';
    const cls = ['day', outside ? 'outside' : '', ds === t ? 'today' : '', ds === state.selDate ? 'sel' : ''].filter(Boolean).join(' ');
    cells += `<button class="${cls}" data-act="cal-day" data-date="${ds}" aria-label="${fmtFull(ds)}">
      <span class="dnum">${d.getDate()}</span>${chips}${more}</button>`;
  }

  const sel = state.selDate;
  const selEvs = eventsOn(sel);
  const relative = relDay(sel);

  return `<div class="cal-wrap">
    <div class="cal-main">
      <p class="sec">${fmtMonth(y, m)}</p>
      <div class="weekdays">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    </div>
    <aside class="cal-rail">
      <h2>${fmtFull(sel)}</h2>
      <p class="sub">${cap(relative)}${selEvs.length ? ` · ${selEvs.length} ${selEvs.length === 1 ? 'entry' : 'entries'}` : ''}</p>
      ${selEvs.length
        ? `<ul class="stack">${selEvs.map(e => eventRow(e)).join('')}</ul>`
        : '<p class="empty">Nothing on this day. Pick any square in the month to look at another one.</p>'}
      <button class="btn ${selEvs.length ? '' : 'btn--primary'}" data-act="new-event" data-type="appointment" data-date="${sel}">${ICON.plus}Add to this day</button>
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
    ? 'Nothing ticked off yet. Tasks you finish move here rather than disappearing.'
    : f === 'all'
      ? 'The list is clear. Type in the box above, pick a coloured list, and press Enter.'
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
function renderPapers() {
  if (!state.papers.length) {
    return `<div class="page">
      <div class="page-head"><h1>Papers</h1></div>
      <p class="empty">Photograph a letter, a bill or a receipt. It is filed into a folder here and stays readable full-screen — no printing, no shoebox.</p>
      <button class="btn btn--primary btn--lg" data-act="papers-add" style="margin-top:6px">${ICON.upload}Add the first paper</button>
    </div>`;
  }

  const folders = [...new Set(state.papers.map(p => p.folder).filter(Boolean))].sort();
  const inFolder = state.paperFolder === 'all'
    ? state.papers
    : state.papers.filter(p => (state.paperFolder === '__loose' ? !p.folder : p.folder === state.paperFolder));
  const list = inFolder.slice().sort((a, b) => b.createdAt - a.createdAt);
  const loose = state.papers.filter(p => !p.folder).length;

  const chips = folders.length || loose ? `<div class="filters">
    <button class="chip" data-act="folder" data-folder="all" aria-pressed="${state.paperFolder === 'all'}">All <span class="num">${state.papers.length}</span></button>
    ${folders.map(fo => `<button class="chip" data-act="folder" data-folder="${esc(fo)}" aria-pressed="${state.paperFolder === fo}">${ICON.folder}${esc(fo)} <span class="num">${state.papers.filter(p => p.folder === fo).length}</span></button>`).join('')}
    ${loose ? `<button class="chip" data-act="folder" data-folder="__loose" aria-pressed="${state.paperFolder === '__loose'}">Unfiled <span class="num">${loose}</span></button>` : ''}
  </div>` : '';

  const shotFor = p => (p.thumb ? urlFor(p.thumb, urlsView) : (p.type.startsWith('image/') ? urlFor(p.blob, urlsView) : null));

  const body = state.paperView === 'grid'
    ? `<div class="paper-grid">${list.map(p => {
        const src = shotFor(p);
        return `<button class="paper" data-act="paper-open" data-id="${p.id}">
          ${src ? `<img class="shot" src="${src}" alt="">` : `<div class="shot doc">${ICON.papers}</div>`}
          <span class="nm">${esc(p.name)}</span>
          <span class="meta num">${p.folder ? esc(p.folder) + ' · ' : ''}${fmtFiled(p.createdAt)} · ${bytes(p.blob.size)}</span>
        </button>`;
      }).join('')}</div>`
    : `<ul class="stack paper-list">${list.map(p => {
        const src = shotFor(p);
        return `<li><button class="row" data-act="paper-open" data-id="${p.id}">
          <span class="lead">${src ? `<img class="shot-sm" src="${src}" alt="">` : ICON.papers}</span>
          <span class="body title">${esc(p.name)}</span>
          <span class="trail num">${p.folder ? esc(p.folder) + ' · ' : ''}${fmtFiled(p.createdAt)} · ${bytes(p.blob.size)}</span>
        </button></li>`;
      }).join('')}</ul>`;

  return `<div class="page" style="max-width:1100px">
    <div class="page-head">
      <h1>Papers</h1>
      <button class="btn" data-act="papers-add">${ICON.upload}Add papers</button>
    </div>
    ${chips}
    ${list.length ? body : '<p class="empty">This folder is empty.</p>'}
  </div>`;
}

/* ================= render ================= */
const VIEWS = { today: renderToday, calendar: renderCalendar, tasks: renderTasks, papers: renderPapers };

function render() {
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

/* backing out of an overlay drops anything still queued behind it, and says so */
function dismissOverlay() {
  const dropped = state.fileQueue.length;
  state.fileQueue = [];
  closeOverlay();
  if (dropped) toast(`${plural(dropped, 'paper', 'papers')} left unfiled`);
}

function openScrim(html) {
  overlayRoot().innerHTML = `<div class="scrim" data-act="scrim">${html}</div>`;
}

function openMenu(anchor, items) {
  const r = anchor.getBoundingClientRect();
  overlayRoot().innerHTML = `<div class="scrim" data-act="scrim" style="background:none;padding:0"></div>
    <div class="menu" style="left:${Math.round(r.left)}px;top:${Math.round(r.bottom + 6)}px">
      ${items.map(i => `<button data-act="${i.act}" ${i.type ? `data-type="${i.type}"` : ''}>${i.icon}<span>${i.label}</span></button>`).join('')}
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

/* ---- event dialog ---- */
function openEventDialog(date, type) {
  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="New entry">
    <h2>New entry</h2>
    <p class="sub">It shows on the calendar and on Today.</p>
    <form id="event-form">
      <div class="field">
        <label for="ev-title">What is it?</label>
        <input id="ev-title" type="text" name="title" placeholder="Dentist, car service, Ana's birthday" autocomplete="off">
      </div>
      <div class="field">
        <span class="lbl">Kind</span>
        <div class="radio-row">
          <label><input type="radio" name="type" value="appointment" ${type !== 'deadline' ? 'checked' : ''}><span>Appointment</span></label>
          <label><input type="radio" name="type" value="deadline" ${type === 'deadline' ? 'checked' : ''}><span>Deadline</span></label>
        </div>
        <p class="hint-line">An appointment is somewhere you turn up. A deadline is something that has to be done by a date — it shows in red and Today counts it down for you.</p>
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
  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(ev.title)}">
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
  const preview = file.type.startsWith('image/')
    ? `<img src="${urlFor(file, urlsOverlay)}" alt="" style="width:100%;max-height:190px;object-fit:cover;border-radius:var(--r-sm);border:1px solid var(--line);margin-top:14px">`
    : `<div style="height:110px;display:grid;place-items:center;border:1px solid var(--line);border-radius:var(--r-sm);margin-top:14px;color:var(--faint)">${ICON.papers}</div>`;
  const queued = state.fileQueue.length;

  openScrim(`<div class="dialog" role="dialog" aria-modal="true" aria-label="File this paper">
    <h2>File this paper</h2>
    <p class="sub">${esc(file.name)} · ${bytes(file.size)}${queued ? ` · ${queued} more waiting` : ''}</p>
    ${preview}
    <form id="paper-form">
      <div class="field">
        <label for="pp-name">Call it</label>
        <input id="pp-name" type="text" name="name" placeholder="Power bill, car insurance, rates notice" autocomplete="off">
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
        <input type="text" name="newfolder" placeholder="Name the folder" aria-label="New folder name" autocomplete="off">
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-act="skip-paper">${queued ? 'Skip this one' : 'Don’t file it'}</button>
        <button type="submit" class="btn btn--primary">Save paper</button>
      </div>
    </form>
  </div>`);
  $('#pp-name').focus();
}

async function savePaper(file, name, folder) {
  const thumb = await makeThumb(file);
  const rec = { id: uid(), name, folder, type: file.type || 'application/octet-stream', blob: file, thumb, createdAt: Date.now() };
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
  let folder = String(fd.get('folder') || '');
  if (folder === '__new') folder = String(fd.get('newfolder') || '').trim();
  await savePaper(file, name, folder);
  closeOverlay();
  state.view = 'papers';
  state.paperFolder = 'all';
  render();
  if (!nextInQueue()) toast(`Filed ${folder ? 'in ' + folder : 'under Unfiled'}`);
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
  const body = p.type.startsWith('image/')
    ? `<img src="${urlFor(p.blob, urlsOverlay)}" alt="${esc(p.name)}">`
    : `<iframe src="${urlFor(p.blob, urlsOverlay)}" title="${esc(p.name)}"></iframe>`;
  openScrim(`<div class="viewer" role="dialog" aria-modal="true" aria-label="${esc(p.name)}">
    <div class="viewer-bar">
      <span class="nm">${esc(p.name)}</span>
      <span class="meta num">${p.folder ? esc(p.folder) + ' · ' : ''}filed ${fmtFiled(p.createdAt)} · ${bytes(p.blob.size)}</span>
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

/* ================= the example household =================
   A worked week of a real-looking household, so the product can be read
   before anything of your own is in it. Every record carries `demo: true`,
   and that flag is the only thing "Remove the example" looks at — your own
   entries can never be caught by it. */

const hasExamples = () =>
  state.events.some(e => e.demo) || state.todos.some(t => t.demo) || state.papers.some(p => p.demo);

/* a letter drawn on a canvas, so the sample papers need no binary assets */
function examplePage(sender, heading, amount) {
  const c = document.createElement('canvas');
  c.width = 620; c.height = 830;
  const g = c.getContext('2d');

  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1B1D19'; g.fillRect(0, 0, c.width, 12);

  g.fillStyle = '#1B1D19';
  g.font = '600 27px ui-sans-serif, system-ui, sans-serif';
  g.fillText(sender, 54, 96);
  g.fillStyle = '#6B6F65';
  g.font = '17px ui-sans-serif, system-ui, sans-serif';
  g.fillText(heading, 54, 128);

  g.fillStyle = '#E8E8E0';
  g.fillRect(54, 162, c.width - 108, 1);

  /* body copy, suggested rather than written */
  let y = 208;
  for (let i = 0; i < 14; i++) {
    const w = (c.width - 108) * (0.55 + ((i * 37) % 45) / 100);
    g.fillStyle = i === 6 ? '#D6D6CC' : '#EDEDE6';
    g.fillRect(54, y, w, 9);
    y += i === 5 || i === 10 ? 34 : 21;
  }

  if (amount) {
    g.fillStyle = '#F4F4EE';
    g.fillRect(54, 596, c.width - 108, 92);
    g.fillStyle = '#6B6F65';
    g.font = '600 15px ui-sans-serif, system-ui, sans-serif';
    g.fillText('Amount due', 78, 632);
    g.fillStyle = '#1B1D19';
    g.font = '700 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.fillText(amount, 78, 668);
  }

  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
}

const EXAMPLE_EVENTS = [
  { title: 'School parent evening', in: 0, time: '18:00', type: 'appointment' },
  { title: 'Dentist — Ana', in: 1, time: '09:30', type: 'appointment' },
  { title: 'Car service', in: 3, time: '08:00', type: 'appointment' },
  { title: 'Power bill', in: 5, time: null, type: 'deadline' },
  { title: 'Coffee with Priya', in: 6, time: '10:30', type: 'appointment' },
  { title: "Mum's birthday", in: 9, time: null, type: 'appointment' },
  { title: 'Car registration', in: 16, time: null, type: 'deadline' },
];

const EXAMPLE_TASKS = [
  ['Pick up the prescription', 'health', false],
  ['Book Sam a check-up', 'health', false],
  ['Milk, bread, coffee', 'shopping', false],
  ['Replace the smoke alarm battery', 'household', false],
  ['Ring the plumber about the leak', 'household', false],
  ['Send last week’s timesheet', 'work', false],
  ['File the GST return', 'company', false],
  ['Cancel the old gym membership', 'household', true],
];

const EXAMPLE_PAPERS = [
  { name: 'Power bill — this month', folder: 'Bills', sender: 'Meridian Energy', heading: 'Statement of account', amount: '$184.20' },
  { name: 'Car insurance certificate', folder: 'Insurance', sender: 'AA Insurance', heading: 'Certificate of cover', amount: null },
  { name: 'Rates notice', folder: '', sender: 'City Council', heading: 'Quarterly rates instalment', amount: '$612.75' },
];

async function loadExamples() {
  if (hasExamples()) return;
  closeOverlay();
  const t = todayStr();

  for (const e of EXAMPLE_EVENTS) {
    const ev = { id: uid(), title: e.title, date: addDays(t, e.in), time: e.time, type: e.type, demo: true };
    await dbPut('events', ev);
    state.events.push(ev);
  }

  /* createdAt staggered so "recently filed" and task order read naturally */
  let stamp = Date.now();
  for (const [text, category, done] of EXAMPLE_TASKS) {
    const td = { id: uid(), text, category, done, createdAt: stamp--, demo: true };
    await dbPut('todos', td);
    state.todos.push(td);
  }

  for (const p of EXAMPLE_PAPERS) {
    const blob = await examplePage(p.sender, p.heading, p.amount);
    if (!blob) continue;
    const file = new File([blob], `${p.name}.jpg`, { type: 'image/jpeg' });
    const rec = {
      id: uid(), name: p.name, folder: p.folder, type: 'image/jpeg',
      blob: file, thumb: await makeThumb(file), createdAt: stamp--, demo: true,
    };
    await dbPut('papers', rec);
    state.papers.push(rec);
  }

  go('today');
  toast('Example household loaded — remove it whenever you like', () => clearExamples(true));
}

async function clearExamples(silent) {
  closeOverlay();
  const events = state.events.filter(e => e.demo);
  const todos = state.todos.filter(t => t.demo);
  const papers = state.papers.filter(p => p.demo);

  for (const e of events) await dbDel('events', e.id);
  for (const t of todos) await dbDel('todos', t.id);
  for (const p of papers) await dbDel('papers', p.id);

  state.events = state.events.filter(e => !e.demo);
  state.todos = state.todos.filter(t => !t.demo);
  state.papers = state.papers.filter(p => !p.demo);
  render();

  if (!silent) toast('Example removed — anything of your own was left alone', async () => {
    for (const e of events) await dbPut('events', e);
    for (const t of todos) await dbPut('todos', t);
    for (const p of papers) await dbPut('papers', p);
    state.events.push(...events); state.todos.push(...todos); state.papers.push(...papers);
    render();
  });
}

/* ================= how it works ================= */
const VIEW_NOTES = [
  ['today', 'Today', 'What is on today, what is due next, what is still open. Start here.'],
  ['calendar', 'Calendar', 'Appointments and deadlines by month. Deadlines are red — red never means anything else.'],
  ['tasks', 'Tasks', 'Type it, pick a list, press Enter. Everything you remove can be undone.'],
  ['papers', 'Papers', 'Photograph a letter or drag one in. It is filed into a folder and readable full-screen.'],
];

const KEYS = [
  ['⌘K', 'Search everything, or run an action'],
  ['T C K P', 'Jump to Today, Calendar, Tasks, Papers'],
  ['N', 'New calendar entry'],
  ['?', 'This sheet'],
  ['Esc', 'Close whatever is open'],
];

function openHelp() {
  const views = VIEW_NOTES.map(([icon, name, note]) => `
    <li>${ICON[icon]}<span><strong>${name}</strong>${note}</span></li>`).join('');
  const keys = KEYS.map(([k, what]) => `
    <div class="key"><span class="keycaps">${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}</span><span>${what}</span></div>`).join('');

  openScrim(`<div class="dialog dialog--wide" role="dialog" aria-modal="true" aria-label="How Mokashi works">
    <h2>How Mokashi works</h2>
    <p class="sub">A records office for one household — the appointments, deadlines, tasks and paperwork that would otherwise live on the fridge.</p>

    <ul class="help-views">${views}</ul>

    <p class="help-head">Keyboard</p>
    <div class="help-keys">${keys}</div>

    <p class="help-note">Everything is kept on this device, in this browser. There is no account and nothing is uploaded, which is also why it does not follow you to another device. Clearing the browser's site data clears Mokashi.</p>

    <div class="dialog-actions">
      <button class="btn" data-act="${hasExamples() ? 'demo-clear' : 'demo-load'}">${hasExamples() ? 'Remove the example' : `${ICON.spark}Load an example household`}</button>
      <button class="btn btn--primary" data-act="close">Got it</button>
    </div>
  </div>`);
}

/* ================= command palette ================= */
const actionList = () => [
  { label: 'New appointment', icon: 'calendar', key: 'N', run: () => openEventDialog(state.selDate, 'appointment') },
  { label: 'New deadline', icon: 'due', run: () => openEventDialog(state.selDate, 'deadline') },
  { label: 'New task', icon: 'tasks', run: () => { go('tasks'); state.taskTab = 'open'; state.focusComposer = true; render(); } },
  { label: 'Add papers', icon: 'upload', run: () => $('#paper-file').click() },
  { label: 'Go to Today', icon: 'today', key: 'T', run: () => go('today') },
  { label: 'Go to Calendar', icon: 'calendar', key: 'C', run: () => go('calendar') },
  { label: 'Go to Tasks', icon: 'tasks', key: 'K', run: () => go('tasks') },
  { label: 'Go to Papers', icon: 'papers', key: 'P', run: () => go('papers') },
  { label: 'How it works & keyboard shortcuts', icon: 'help', key: '?', run: openHelp },
  hasExamples()
    ? { label: 'Remove the example household', icon: 'trash', run: () => clearExamples() }
    : { label: 'Load an example household', icon: 'spark', run: () => loadExamples() },
];

let paletteResults = [], paletteIndex = 0;

function paletteMatches(q) {
  const s = q.trim().toLowerCase();
  const out = [];
  const acts = actionList().filter(a => !s || a.label.toLowerCase().includes(s)).slice(0, s ? 5 : 10);
  acts.forEach(a => out.push({ group: 'Actions', icon: ICON[a.icon], title: a.label, trail: a.key, run: a.run }));
  if (s) {
    state.events.filter(e => e.title.toLowerCase().includes(s)).slice(0, 5).forEach(e => out.push({
      group: 'Calendar', icon: e.type === 'deadline' ? ICON.due : ICON.calendar, title: e.title,
      trail: fmtShort(e.date), run: () => { state.selDate = e.date; const d = fromDateStr(e.date); state.calYear = d.getFullYear(); state.calMonth = d.getMonth(); go('calendar'); openEventDetails(e.id); },
    }));
    state.todos.filter(td => td.text.toLowerCase().includes(s)).slice(0, 5).forEach(td => out.push({
      group: 'Tasks', icon: ICON.tasks, title: td.text, trail: catLabel(td.category),
      run: () => { state.catFilter = 'all'; state.taskTab = td.done ? 'done' : 'open'; go('tasks'); },
    }));
    state.papers.filter(p => p.name.toLowerCase().includes(s)).slice(0, 5).forEach(p => out.push({
      group: 'Papers', icon: ICON.papers, title: p.name, trail: p.folder || 'Unfiled',
      run: () => { go('papers'); openViewer(p.id); },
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
    case 'nav': go(el.dataset.view); break;
    case 'nav-open': document.body.classList.add('nav-open'); $('#scrim').hidden = false; break;
    case 'scrim': if (e.target === el) dismissOverlay(); break;
    case 'close': dismissOverlay(); break;
    case 'palette': openPalette(); break;
    case 'palette-run': paletteRun(Number(el.dataset.i)); break;
    case 'help': closeOverlay(); openHelp(); break;
    case 'demo-load': loadExamples(); break;
    case 'demo-clear': clearExamples(); break;
    case 'new-menu':
      openMenu(el, [
        { act: 'new-event', type: 'appointment', icon: ICON.calendar, label: 'Appointment' },
        { act: 'new-event', type: 'deadline', icon: ICON.due, label: 'Deadline' },
        { act: 'new-task', icon: ICON.tasks, label: 'Task' },
        { act: 'papers-add', icon: ICON.upload, label: 'Paper' },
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
      /* the sidebar counts open tasks, so land on the tab those counts describe */
      if (el.classList.contains('sub')) state.taskTab = 'open';
      go('tasks');
      break;
    case 'task-toggle': toggleTask(id); break;
    case 'task-del': e.stopPropagation(); deleteTask(id); break;
    case 'composer-cat': state.composerCat = el.dataset.cat; state.focusComposer = true; render(); break;
    case 'composer-add': addTask($('#composer').value); break;
    case 'clear-done': {
      const n = state.todos.filter(t => t.done).length;
      confirmDialog({ title: `Clear ${n} finished ${n === 1 ? 'task' : 'tasks'}?`, sub: 'You can undo this straight afterwards.', danger: 'Clear them', act: 'clear-done-yes' });
      break;
    }
    case 'clear-done-yes': clearDone(); break;

    /* papers */
    case 'paper-view': state.paperView = el.dataset.mode; render(); break;
    case 'folder': state.paperFolder = el.dataset.folder; render(); break;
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
});

document.addEventListener('input', e => {
  if (e.target.id === 'composer') state.composerText = e.target.value;
  if (e.target.id === 'palette-q') {
    paletteResults = paletteMatches(e.target.value);
    paletteIndex = 0;
    $('#palette-list').innerHTML = paletteList();
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'paper-file') {
    /* snapshot first: clearing value empties the live FileList this still points at */
    const files = Array.from(e.target.files);
    e.target.value = '';
    if (files.length) queueFiles(files);
  }
  if (e.target.id === 'folder-select') {
    const wrap = $('#new-folder-wrap');
    wrap.hidden = e.target.value !== '__new';
    if (!wrap.hidden) wrap.querySelector('input').focus();
  }
});

document.addEventListener('keydown', e => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    overlayOpen() ? dismissOverlay() : openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (overlayOpen()) { dismissOverlay(); return; }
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
  if (!typing && !overlayOpen()) {
    if (e.key === '?') { e.preventDefault(); openHelp(); return; }
    const jump = { t: 'today', c: 'calendar', k: 'tasks', p: 'papers' }[e.key.toLowerCase()];
    if (jump) { go(jump); return; }
    if (e.key.toLowerCase() === 'n') { e.preventDefault(); openEventDialog(state.selDate, 'appointment'); }
  }
});

/* drag papers in from the desktop */
let dragDepth = 0;
const showDrop = on => {
  const existing = $('.dropzone');
  if (on && !existing) {
    const el = document.createElement('div');
    el.className = 'dropzone';
    el.textContent = 'Drop to file it';
    $('#main').style.position = 'relative';
    $('#main').appendChild(el);
  } else if (!on && existing) existing.remove();
};
document.addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; showDrop(true); } });
document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) showDrop(false); });
document.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  dragDepth = 0; showDrop(false);
  queueFiles(e.dataTransfer.files);
});

$('#scrim').addEventListener('click', () => { document.body.classList.remove('nav-open'); $('#scrim').hidden = true; });

/* ================= boot ================= */
(async function init() {
  try {
    db = await openDB();
    const [events, todos, papers] = await Promise.all([dbAll('events'), dbAll('todos'), dbAll('papers')]);
    state.events = events; state.todos = todos; state.papers = papers;
  } catch (err) {
    $('#view').innerHTML = `<div class="page"><div class="page-head"><h1>Storage is blocked</h1></div>
      <p class="empty">Everything here is kept on this device, which needs the page served over http or https. Open it from a file server rather than straight off the disk and it will work.</p></div>`;
    console.error(err);
    return;
  }
  render();
  window.MokashiDebug = { state, savePaper, render, dbPut, uid };
})();
