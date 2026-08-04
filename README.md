# Mokashi — household records

A records office for one household: the appointments, deadlines, tasks and paperwork that
would otherwise live on the fridge, in an inbox and in a drawer.

It is a browser app with no accounts, no backend and no build step — three files and an
icon, served statically. Everything a household enters stays on the device it was entered on.

```bash
python3 -m http.server 4173     # then open http://localhost:4173
```

**First time here?** Open it and press **`?`**, or click *Fill it with an example week* on
the opening screen. That loads a made-up household — a week of appointments, a couple of
deadlines, eight tasks and three scanned letters — so the whole product is legible before
you have put anything real in. One button removes it again, and it never touches your own
entries.

---

## The four views

| | What it is for |
|---|---|
| **Today** | The date in full, one plain-English line about what's on, then today's entries, the next seven days, open tasks and what was filed recently. The landing view. |
| **Calendar** | Month grid with entries shown inline; a rail on the right holds the selected day. Appointments are neutral, deadlines are red, and red never means anything else in the product. |
| **Tasks** | Inline composer (type, pick a list, press Enter), category filter chips, Open/Done tabs. Every destructive action is undoable from the toast. |
| **Papers** | Photograph or drop in a letter, name it, file it into a folder. Grid or list, full-screen viewer. |

**Appointment or deadline?** An appointment is somewhere you turn up. A deadline is
something that must be done by a date — it shows in red and Today counts it down. That is
the only distinction an entry has.

## Keyboard

| Key | Does |
|---|---|
| `⌘K` / `Ctrl+K` | Command palette — searches entries, tasks and papers, and runs actions |
| `T` `C` `K` `P` | Jump to Today, Calendar, Tasks, Papers |
| `N` | New calendar entry |
| `?` | The in-app "How it works" sheet — same four views, same shortcuts |
| `Esc` | Close whatever is open |

Files can also be dragged onto the window from the desktop.

---

## Where the data lives

Everything is stored **on the device it was entered on** (browser IndexedDB, database
`mokashi-os`) — private by design, which is what makes "no logins" possible. Clearing the
browser's site data clears the app's data, and nothing follows you to a second device.

Three object stores, all keyed on `id`:

| Store | Shape |
|---|---|
| `events` | `{ id, title, date: 'YYYY-MM-DD', time: 'HH:MM'\|null, type: 'appointment'\|'deadline' }` |
| `todos` | `{ id, text, category, done, createdAt }` — `category` is one of the five in `CATS` |
| `papers` | `{ id, name, folder, type, blob, thumb, createdAt }` — `blob` is the file itself |

Records created by the example household also carry `demo: true`. That flag is the *only*
thing "Remove the example" looks at, so it can never catch a real entry.

Sharing data across devices would need a small backend. The storage layer is deliberately
isolated to four functions — `openDB` / `dbAll` / `dbPut` / `dbDel` — so it can be swapped
without touching the UI.

## Reading the code

`app.js` is one file in top-to-bottom dependency order. The banner comments are the map:

| Section | What's in it |
|---|---|
| `helpers` | Date maths (dates are `YYYY-MM-DD` strings throughout, never `Date` objects in state), number-to-word formatting, the five categories |
| `icons` | One family: 24-box, 1.6 stroke, round caps. Filled shapes are never mixed in |
| `storage` | The four IndexedDB functions above |
| `state` | One `state` object. Nothing else holds view state |
| `shell` | `renderSidebar`, `renderTopbar` |
| Today / Calendar / Tasks / Papers | One `renderX()` per view, each returning an HTML string |
| `render` | `VIEWS[state.view]()` into `#view`, then the shell. There is no diffing — every change re-renders |
| `overlays` | Dialogs, menus, the paper viewer. One overlay at a time, in `#overlay-root` |
| `the example household` | Sample data, and the canvas that draws the sample letters |
| `how it works` | The `?` sheet — the in-app copy of the two tables above |
| `command palette` | `⌘K`: actions first, then matching entries, tasks and papers |
| `toast` | Bottom-centre, optionally with an Undo callback |
| `wiring` | One delegated `click` listener switching on `data-act`, plus `submit` / `input` / `change` / `keydown` / drag-and-drop |
| `boot` | Open the database, load all three stores, render once |

**To add a feature:** give the control a `data-act="..."`, add a `case` to the switch in
`wiring`, and mutate `state` then call `render()`. That is the whole architecture.

## Design foundations

Set once in `styles.css` `:root`, never re-decided per screen:

- **Canvas** — one bone-greige ground (`--canvas`) under the chrome; content panes are white and outlined. Three elevation levels, no more.
- **Type** — the native UI face for words, tabular mono for every number (times, dates, counts, file sizes). That contrast is what gives it the ledger feel.
- **Colour** — the interface is monochrome. Colour only ever encodes meaning: one of the five list hues, or `--due` for a deadline. Never decoration.
- **Signature control** — the primary action is solid ink. One per screen; page-level actions are outlined so the sidebar `New` stays the loudest thing.
- **Geometry** — radii 4 / 8 / 12 / pill, spacing on a 4px scale.
- **Motion** — four named curves (`--press`, `--settle`, `--overlay`, `--tint`) and nothing else. `prefers-reduced-motion` respected.

Dark mode is designed rather than inverted: surfaces lift instead of casting shadows, and
the category hues are re-picked for a dark ground.

## Files

- `index.html` — shell: sidebar, top bar, content pane, overlay and toast roots
- `app.js` — views, overlays, command palette, undo, IndexedDB storage
- `styles.css` — the foundations above, then shell, primitives, views
- `manifest.webmanifest` + `icon.svg` — Add to Home Screen support

To put it online, drop the folder on any static host. It must be served over http or https
— opened straight off the disk, the browser blocks IndexedDB and the app says so.
