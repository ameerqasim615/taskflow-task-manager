# TaskFlow — JavaScript Task Manager

Phase 1: Web Foundations and JavaScript Mastery — **Async JavaScript and Modules**

A fully functional single-page task management application built with **vanilla
JavaScript only — no frameworks, no libraries, no build step**. The code is
organized as native ES modules.

## ⚠️ How to run (important)

Do **not** double-click `index.html` (`file://` protocol). ES modules are
blocked by browser CORS rules on `file://`, so the page will appear blank.
Serve the folder over HTTP instead — any one of these works:

- **VS Code Live Server**: right-click `index.html` → "Open with Live Server"
- **Node**: `npx serve .` then open the printed `http://localhost:…` URL
- **Python**: `python -m http.server 8000` then open `http://localhost:8000`
- Or simply open the deployed live link.

## Features (assignment mapping)

| Assignment requirement | Where it is implemented |
|---|---|
| Full CRUD operations | Create / read / edit / delete / complete-toggle tasks via dialogs (`js/app.js`, `js/tasks.js`) |
| Filtering & sorting with URL parameter persistence | Filters (all/pending/completed/high/low priority), priority + project + due-date filters, sorts (manual/newest/oldest/title/priority/due date). The assignment example `?status=pending&sort=priority` also works — `status` is accepted as an alias and canonicalised to `filter`; state is written to the URL (`?filter=…&sort=…&priority=…&q=…`) and restored on reload or from a shared link (`js/filters.js`). Filter/sort changes push a history entry, so the browser **Back/Forward** buttons step through them (`popstate` handler in `js/app.js`); search typing replaces the entry so keystrokes do not spam history |
| HTML5 Drag and Drop reordering | Drag tasks to reorder in Manual Order sort with visual drop feedback (`js/dragdrop.js`); **Move up / Move down** in each task's ⋯ menu is the touch/keyboard alternative |
| localStorage persistence with schema migration | Tasks persist under `taskflow.data` as `{version: 3, tasks: [...]}`; legacy v1 data (plain array or `{version: 1}`, `status: "done"`) and v2 data are detected, normalized (new v3 fields — project, assignee initials, due time, completedAt — get safe defaults) and re-saved as v3 automatically (`js/storage.js`) |
| Async JavaScript | Promise-based storage layer (`loadTasksAsync` / `saveTasksAsync` in `js/storage.js`) consumed with `async`/`await` and `try/catch` during start-up, with a loading state (`initializeApp` in `js/app.js`) |
| Keyboard shortcuts | See table below (`js/app.js`) |
| Undo/redo via command pattern, 20-action history | Every mutation is a command object with `execute`/`undo`; history stack is capped at 20 actions (`js/history.js`) |
| Debounced search with highlighted matches | 300 ms debounce (`js/utils.js`); matches are wrapped in `<mark>` (`js/search.js`) |
| ES modules | 8 modules imported with `import`/`export`, loaded via `<script type="module">` |

## Extra workspace features (all calculated from your real tasks)

- **Light Clean theme** — white/soft-grey, teal→blue gradient accents, pastel priority badges.
- **Projects** — each task has a project (form field with suggestions); the sidebar lists projects with real counts and clicking one filters the list (`?project=…` in the URL).
- **My Tasks tabs** — All / Today / Upcoming / Overdue filter by real due dates (`?scope=…`).
- **Today's Progress** — completion ring, Completed / In Progress (pending and due today or earlier) / Pending counts, and a CSS bar chart of tasks completed on each of the last 7 days.
- **Upcoming Deadlines** — next pending tasks with due dates, soonest first.
- **Notifications (bell)** — real due-today and overdue tasks with a count badge.
- **Calendar** — month view of due dates; click a day to filter to it (`?due=YYYY-MM-DD`).
- **Team** — assignee initials per task with real counts (single-user local app, no accounts).
- **Settings** — export tasks as JSON, import a TaskFlow JSON file (validated; existing tasks kept, duplicate IDs regenerated, invalid entries skipped), clear completed / clear all (import and clearing are undoable with Ctrl+Z). Toast notifications confirm every action.
- **Help** — keyboard shortcuts dialog. Stat-card chips show real counts (added today, overdue, done today) — no invented percentages.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `N` or `Ctrl+N` | New task (some browsers reserve Ctrl+N for a new window; `N` always works) |
| `/` or `Ctrl+F` | Focus search |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` or `Ctrl+Shift+Z` | Redo |
| `Esc` | Close dialog |

## Project structure

```
index.html          Page markup, loads js/app.js as a module
css/style.css       All styling (responsive, mobile-friendly)
js/app.js           UI wiring, rendering, commands, shortcuts, async start-up
js/tasks.js         Task creation, update, comparison/sorting, reordering
js/storage.js       localStorage load/save, v1/v2→v3 migration, async Promise API
js/filters.js       Filter logic + URL parameter read/write (push/replace)
js/history.js       Command-pattern undo/redo manager (20-action cap)
js/search.js        Search match highlighting
js/dragdrop.js      HTML5 Drag and Drop reordering
js/utils.js         Debounce, date formatting, overdue check
```

## Notes

- First run starts empty — there is no sample/demo data and no personal
  information in the project. Add your first task with the **New Task**
  button or the `N` key.
- Task titles/descriptions are rendered as text, so HTML typed into a task
  cannot execute (XSS-safe).
- If saved data is corrupt, the app does not crash: the original payload is
  preserved under `taskflow.data.corrupt-backup`, valid tasks are kept where
  possible, and a message explains what happened.
- Fully responsive (320–1920 px): on mobile the sidebar becomes a hamburger
  drawer and a bottom navigation bar gives one-thumb access to Home /
  Pending / Add / Done / Menu. Touch targets are at least ~40 px.
