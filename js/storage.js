import { createId } from "./utils.js";

const STORAGE_KEY = "taskflow.data";
const CURRENT_VERSION = 3;

const BACKUP_KEY = "taskflow.data.corrupt-backup";

// Corrupted/unsupported saved data must never crash the app or silently
// destroy the user's data: the original payload is preserved under a
// backup key, then the app starts fresh and tells the user what happened.
function recoverFromCorruptData(serialized) {
  try { localStorage.setItem(BACKUP_KEY, serialized); } catch { /* backup is best-effort */ }
  return { tasks: [], migrated: false, recovered: true };
}

// A stored/imported date must be a real YYYY-MM-DD calendar date,
// otherwise deadline/scope logic would compare nonsense strings.
function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime())
    && date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7))
    && date.getDate() === Number(value.slice(8, 10));
}

function normalizeTask(task, index) {
  if (!task || typeof task !== "object" || typeof task.title !== "string" || !task.title.trim()) {
    return null; // one invalid entry is skipped, valid tasks are preserved
  }

  const statusCompleted = task.status === "completed" || task.status === "done";
  const priority = ["low", "medium", "high"].includes(task.priority) ? task.priority : "medium";

  return {
    id: typeof task.id === "string" && task.id ? task.id : `migrated-${index + 1}`,
    title: task.title.trim(),
    description: typeof task.description === "string" ? task.description : "",
    dueDate: isValidDateKey(task.dueDate) ? task.dueDate : "",
    // Schema v3 fields: older v1/v2 tasks get safe defaults, never crash.
    dueTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(task.dueTime || "") ? task.dueTime : "",
    project: typeof task.project === "string" && task.project.trim() ? task.project.trim() : "General",
    assignee: typeof task.assignee === "string" ? task.assignee.trim().toUpperCase().slice(0, 3) : "",
    priority,
    completed: typeof task.completed === "boolean" ? task.completed : statusCompleted,
    completedAt: typeof task.completedAt === "string" ? task.completedAt : "",
    createdAt: typeof task.createdAt === "string" ? task.createdAt : new Date(0).toISOString(),
    updatedAt: typeof task.updatedAt === "string" ? task.updatedAt : new Date(0).toISOString(),
    order: Number.isFinite(task.order) ? task.order : index,
  };
}

export function loadTasks() {
  const serialized = localStorage.getItem(STORAGE_KEY);
  if (serialized === null) return { tasks: [], migrated: false };

  let saved;
  try {
    saved = JSON.parse(serialized);
  } catch {
    return recoverFromCorruptData(serialized);
  }

  const isLegacyArray = Array.isArray(saved);
  const version = isLegacyArray ? 1 : saved?.version;
  const savedTasks = isLegacyArray ? saved : saved?.tasks;
  if (!Array.isArray(savedTasks) || ![1, 2, CURRENT_VERSION].includes(version)) {
    return recoverFromCorruptData(serialized);
  }

  const normalized = savedTasks.map(normalizeTask);
  const skippedInvalid = normalized.some((task) => task === null);
  if (skippedInvalid) {
    try { localStorage.setItem(BACKUP_KEY, serialized); } catch { /* best-effort */ }
  }
  const tasks = dedupeIds(normalized.filter(Boolean)).sort((a, b) => a.order - b.order);
  return { tasks, migrated: version !== CURRENT_VERSION || isLegacyArray || skippedInvalid, recovered: skippedInvalid };
}

// Duplicate IDs (hand-edited storage or an imported file) would break
// edit/delete/undo targeting, so later duplicates get a fresh ID.
function dedupeIds(tasks) {
  const seen = new Set();
  return tasks.map((task) => {
    if (!seen.has(task.id)) { seen.add(task.id); return task; }
    const fresh = { ...task, id: createId() };
    seen.add(fresh.id);
    return fresh;
  });
}

// Validate an imported JSON file (same shapes loadTasks accepts: a v1
// array or {version, tasks}). Throws with a user-readable message on a
// bad file; invalid entries are counted and skipped, never imported.
export function parseImportedTasks(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error("That file is not valid JSON."); }
  const isLegacyArray = Array.isArray(parsed);
  const version = isLegacyArray ? 1 : parsed?.version;
  const list = isLegacyArray ? parsed : parsed?.tasks;
  if (!Array.isArray(list) || ![1, 2, CURRENT_VERSION].includes(version)) {
    throw new Error("That file is not a TaskFlow export.");
  }
  const normalized = list.map(normalizeTask);
  const valid = dedupeIds(normalized.filter(Boolean));
  return { tasks: valid, skipped: normalized.length - valid.length };
}

export function saveTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    version: CURRENT_VERSION,
    tasks,
  }));
}

// --- Async JavaScript (assignment topic: Async JavaScript and Modules) ---
// Promise-based wrappers around the synchronous localStorage layer, the same
// shape a real fetch()/API storage layer would have. app.js consumes these
// with async/await during start-up (initial load + schema-migration save),
// so the UI can show a loading state and handle failures with try/catch
// instead of blocking on storage access.
export function loadTasksAsync() {
  return new Promise((resolve, reject) => {
    // Yield to the event loop first so the loading state can paint.
    setTimeout(() => {
      try {
        resolve(loadTasks());
      } catch (error) {
        reject(error);
      }
    }, 0);
  });
}

export function saveTasksAsync(tasks) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        saveTasks(tasks);
        resolve();
      } catch (error) {
        reject(error);
      }
    }, 0);
  });
}
