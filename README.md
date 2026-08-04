# Mokashi — household records

A browser app for the things a household actually juggles: appointments, deadlines, tasks and paperwork. Sidebar shell, four views, command palette, no accounts, no backend, no build step.

## The four views

- **Today** — the date in full, one plain-English line about what's on, then today's entries, the next seven days, open tasks and what was filed recently.
- **Calendar** — month grid with entries shown inline; a rail on the right holds the selected day. Appointments are neutral, deadlines are red, and red never means anything else in the product.
- **Tasks** — inline composer (type, pick a list, press Enter), category filter chips, Open/Done tabs. Every destructive action is undoable from the toast.
- **Papers** — photograph or drop in a letter, name it, file it into a folder. Grid or list, full-screen viewer.

## Keyboard

| Key | Does |
|---|---|
| `⌘K` / `Ctrl+K` | Command palette — searches entries, tasks and papers, and runs actions |
| `T` `C` `K` `P` | Jump to Today, Calendar, Tasks, Papers |
| `N` | New calendar entry |
| `Esc` | Close whatever is open |

Files can also be dragged onto the window from the desktop.

## Design foundations

Set once in `styles.css` `:root`, never re-decided per screen:

- **Canvas** — one bone-greige ground (`--canvas`) under the chrome; content panes are white and outlined. Three elevation levels, no more.
- **Type** — the native UI face for words, tabular mono for every number (times, dates, counts, file sizes). That contrast is what gives it the ledger feel.
- **Colour** — the interface is monochrome. Colour only ever encodes meaning: one of the five list hues, or `--due` for a deadline. Never decoration.
- **Signature control** — the primary action is solid ink. One per screen; page-level actions are outlined so the sidebar `New` stays the loudest thing.
- **Geometry** — radii 4 / 8 / 12 / pill, spacing on a 4px scale.
- **Motion** — four named curves (`--press`, `--settle`, `--overlay`, `--tint`) and nothing else. `prefers-reduced-motion` respected.

Dark mode is designed rather than inverted: surfaces lift instead of casting shadows, and the category hues are re-picked for a dark ground.

## Running it

Any static file server works — no build step, no backend.

```bash
python3 -m http.server 4173
```

Then open <http://localhost:4173>. To put it online, drop the folder on any static host.

## Where the data lives

Everything is stored **on the device it was entered on** (browser IndexedDB) — private by design, which is what makes "no logins" possible. Clearing the browser's site data clears the app's data. Shared data across devices needs a small backend; the storage layer in `app.js` is isolated (`openDB` / `dbAll` / `dbPut` / `dbDel`) so it can be swapped without touching the UI.

## Files

- `index.html` — shell: sidebar, top bar, content pane, overlay and toast roots
- `app.js` — views, overlays, command palette, undo, IndexedDB storage
- `styles.css` — the foundations above, then shell, primitives, views
- `manifest.webmanifest` + `icon.svg` — Add to Home Screen support
