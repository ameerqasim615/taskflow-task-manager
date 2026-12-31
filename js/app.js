import { filterTasks, readUrlState, todayKey, writeUrlState } from "./filters.js";
import { HistoryManager } from "./history.js";
import { appendHighlightedText } from "./search.js";
import { loadTasksAsync, parseImportedTasks, saveTasks, saveTasksAsync } from "./storage.js";
import { compareTasks, createTask, reorderVisibleTasks, updateTask } from "./tasks.js";
import { debounce, formatDate, isOverdue } from "./utils.js";
import { attachTaskDragDrop } from "./dragdrop.js";

const elements = {
  today: document.querySelector("#today-label"),
  welcomeCount: document.querySelector("#welcome-count"),
  createForm: document.querySelector("#create-form"),
  createDialog: document.querySelector("#create-dialog"),
  openCreate: document.querySelector("#open-create"),
  newTitle: document.querySelector("#new-title"),
  newDescription: document.querySelector("#new-description"),
  newDueDate: document.querySelector("#new-due-date"),
  newDueTime: document.querySelector("#new-due-time"),
  newPriority: document.querySelector("#new-priority"),
  newProject: document.querySelector("#new-project"),
  newAssignee: document.querySelector("#new-assignee"),
  taskList: document.querySelector("#task-list"),
  emptyState: document.querySelector("#empty-state"),
  emptyTitle: document.querySelector("#empty-title"),
  emptyDescription: document.querySelector("#empty-description"),
  visibleCount: document.querySelector("#visible-count"),
  showingCount: document.querySelector("#showing-count"),
  showingTotal: document.querySelector("#showing-total"),
  listTitle: document.querySelector("#task-list-title"),
  listHint: document.querySelector("#list-hint"),
  appMessage: document.querySelector("#app-message"),
  searchInput: document.querySelector("#search-input"),
  filterSelect: document.querySelector("#filter-select"),
  prioritySelect: document.querySelector("#priority-select"),
  sortSelect: document.querySelector("#sort-select"),
  editDialog: document.querySelector("#edit-dialog"),
  editForm: document.querySelector("#edit-form"),
  editId: document.querySelector("#edit-task-id"),
  editTitle: document.querySelector("#edit-title"),
  editDescription: document.querySelector("#edit-description"),
  editDueDate: document.querySelector("#edit-due-date"),
  editDueTime: document.querySelector("#edit-due-time"),
  editPriority: document.querySelector("#edit-priority"),
  editProject: document.querySelector("#edit-project"),
  editAssignee: document.querySelector("#edit-assignee"),
  undoButton: document.querySelector("#undo-button"),
  redoButton: document.querySelector("#redo-button"),
};

let tasks = [];
let state = readUrlState();
let activeNav = state.filter === "all" ? "dashboard" : state.filter;
let viewMode = "list";

function showMessage(message) {
  elements.appMessage.textContent = message;
  elements.appMessage.hidden = false;
}

// Toast notifications: brief success/error feedback for every action,
// announced to screen readers via the aria-live toast region.
function showToast(message, kind = "success") {
  const region = document.querySelector("#toast-region");
  const toast = document.createElement("p");
  toast.className = `toast toast-${kind}`;
  toast.textContent = message;
  region.append(toast);
  window.setTimeout(() => toast.classList.add("is-leaving"), 2600);
  window.setTimeout(() => toast.remove(), 3000);
  while (region.children.length > 3) region.firstElementChild.remove();
}

function clearMessage() {
  elements.appMessage.textContent = "";
  elements.appMessage.hidden = true;
}

function persistMutation(mutate, rollback) {
  mutate();
  try {
    saveTasks(tasks);
  } catch (error) {
    rollback();
    throw new Error(`Could not save your change: ${error.message}`);
  }
}

function updateHistoryButtons(canUndo, canRedo) {
  elements.undoButton.disabled = !canUndo;
  elements.redoButton.disabled = !canRedo;
}

const history = new HistoryManager(20, updateHistoryButtons);

function runCommand(label, execute, undo) {
  try {
    clearMessage();
    history.execute({
      label,
      execute: () => persistMutation(execute, undo),
      undo: () => persistMutation(undo, execute),
    });
    render();
    showToast(`${label} done.`);
  } catch (error) {
    showMessage(error.message);
    showToast(error.message, "error");
  }
}

function updateTaskInState(task) {
  const index = tasks.findIndex((item) => item.id === task.id);
  if (index >= 0) tasks[index] = task;
}

function replaceTaskList(nextTasks) {
  tasks.splice(0, tasks.length, ...nextTasks);
}

function highlightText(element, text) {
  appendHighlightedText(element, text, state.query);
}

const DEFAULT_PROJECTS = ["Website Redesign", "Marketing Campaign", "Product Launch", "Team Operations"];
const PROJECT_COLORS = ["#14b8a6", "#2563eb", "#f59e0b", "#8b5cf6", "#ec4899", "#22c55e", "#f97316"];
function projectColor(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PROJECT_COLORS[hash % PROJECT_COLORS.length];
}
function localDateKey(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function formatTime(time) {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  if (Number.isNaN(h)) return "";
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${suffix}`;
}
function visibleTasks() {
  return filterTasks(tasks, state.filter, state.query, state.priority, state)
    .sort((a, b) => compareTasks(a, b, state.sort));
}

function makeTaskCard(task, visibleIds) {
  const item = document.createElement("li");
  item.className = `task-card priority-edge-${task.priority}${task.completed ? " is-completed" : ""}`;
  item.dataset.taskId = task.id;
  item.draggable = state.sort === "manual" && visibleIds.length > 1;

  // Decorative grip only: the whole card drags, and Move up/down in the
  // menu is the keyboard/touch alternative, so this is not a control.
  const dragHandle = document.createElement("span");
  dragHandle.className = "drag-handle";
  dragHandle.setAttribute("aria-hidden", "true");
  dragHandle.textContent = "⠿";

  const main = document.createElement("div");
  main.className = "task-main";
  const checkbox = document.createElement("input");
  checkbox.className = "task-check";
  checkbox.type = "checkbox";
  checkbox.checked = task.completed;
  checkbox.setAttribute("aria-label", `${task.completed ? "Mark incomplete" : "Mark complete"}: ${task.title}`);
  checkbox.dataset.action = "toggle";

  const copy = document.createElement("div");
  copy.className = "task-copy";
  const title = document.createElement("p");
  title.className = "task-title";
  highlightText(title, task.title);
  copy.append(title);
  const tagRow = document.createElement("div");
  tagRow.className = "task-tags";
  const projectTag = document.createElement("span");
  projectTag.className = "project-tag";
  projectTag.textContent = task.project || "General";
  projectTag.style.setProperty("--project-color", projectColor(task.project || "General"));
  tagRow.append(projectTag);
  copy.append(tagRow);
  if (task.description) {
    const description = document.createElement("p");
    description.className = "task-description";
    highlightText(description, task.description);
    copy.append(description);
  }
  main.append(checkbox, copy);

  const meta = document.createElement("div");
  meta.className = "task-meta";
  if (task.dueDate) {
    const due = document.createElement("span");
    due.className = `due-date${isOverdue(task.dueDate, task.completed) ? " is-overdue" : ""}`;
    due.textContent = `${isOverdue(task.dueDate, task.completed) ? "Overdue · " : "Due "}${formatDate(task.dueDate)}${task.dueTime ? `, ${formatTime(task.dueTime)}` : ""}`;
    meta.append(due);
  }
  const priority = document.createElement("span");
  priority.className = `priority-badge priority-${task.priority}`;
  priority.textContent = `${task.priority[0].toLocaleUpperCase()}${task.priority.slice(1)}`;

  const actions = document.createElement("div");
  actions.className = "task-actions";
  const edit = document.createElement("button");
  edit.className = "task-action";
  edit.type = "button";
  edit.setAttribute("aria-label", `Edit ${task.title}`);
  edit.title = "Edit task";
  edit.textContent = "✎";
  edit.dataset.action = "edit";
  const remove = document.createElement("button");
  remove.className = "task-action delete";
  remove.type = "button";
  remove.setAttribute("aria-label", `Delete ${task.title}`);
  remove.title = "Delete task";
  remove.textContent = "×";
  remove.dataset.action = "delete";
  const assignee = document.createElement("span");
  assignee.className = "assignee-avatar";
  assignee.textContent = task.assignee || "ME";
  assignee.title = task.assignee ? `Assignee ${task.assignee}` : "Assigned to you";
  assignee.style.setProperty("--project-color", projectColor(task.assignee || "ME"));

  // "..." menu: duplicate / toggle / edit / delete (real actions).
  const menuWrap = document.createElement("span");
  menuWrap.className = "task-menu-wrap";
  const menuButton = document.createElement("button");
  menuButton.className = "task-action menu-button";
  menuButton.type = "button";
  menuButton.setAttribute("aria-label", `More actions for ${task.title}`);
  menuButton.setAttribute("aria-haspopup", "menu");
  menuButton.textContent = "⋯";
  const menu = document.createElement("span");
  menu.className = "task-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  menuButton.dataset.action = "menu";
  menuButton.setAttribute("aria-expanded", "false");
  const menuItem = (label, action) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-menu-item";
    button.setAttribute("role", "menuitem");
    button.dataset.action = action;
    button.textContent = label;
    return button;
  };
  // Move up/down is the touch/keyboard alternative to HTML5 drag & drop.
  menu.append(
    menuItem(task.completed ? "Mark incomplete" : "Mark complete", "toggle"),
    menuItem("Move up", "move-up"),
    menuItem("Move down", "move-down"),
    menuItem("Duplicate task", "duplicate"),
    menuItem("Edit task", "edit"),
    menuItem("Delete task", "delete"),
  );
  menuWrap.append(menuButton, menu);

  actions.append(edit, remove, menuWrap);
  meta.append(priority, assignee, actions);

  item.append(dragHandle, main, meta);
  return item;
}

function render() {
  const matchingTasks = visibleTasks();
  const visibleIds = matchingTasks.map((task) => task.id);

  elements.taskList.replaceChildren(...matchingTasks.map((task) => makeTaskCard(task, visibleIds)));
  elements.taskList.classList.toggle("is-grid", viewMode === "grid");
  elements.visibleCount.textContent = String(matchingTasks.length);
  elements.showingCount.textContent = String(matchingTasks.length);
  elements.showingTotal.textContent = String(tasks.length);
  elements.filterSelect.value = state.filter;
  // Priority dropdown mirrors a High/Low sidebar filter (filter=low/high)
  // even when the separate priority param is still "all" (e.g. old shared
  // links or Back/Forward), so the two controls never disagree.
  elements.prioritySelect.value = (state.filter === "low" || state.filter === "high")
    ? state.filter
    : state.priority;
  elements.sortSelect.value = state.sort;
  const titles = { all: "All Tasks", active: "Pending", completed: "Completed", high: "High Priority", low: "Low Priority" };
  const scopeTitles = { today: "Due Today", upcoming: "Upcoming", overdue: "Overdue" };
  elements.listTitle.firstChild.textContent = `${state.project || (state.due ? `Due ${formatDate(state.due)}` : scopeTitles[state.scope] || titles[state.filter])} `;
  elements.emptyState.hidden = matchingTasks.length > 0;
  if (tasks.length === 0) {
    elements.emptyTitle.textContent = "A clear start";
    elements.emptyDescription.textContent = "Add your first task above and turn your plans into progress.";
  } else if (matchingTasks.length === 0 && state.query) {
    elements.emptyTitle.textContent = "No matching tasks";
    elements.emptyDescription.textContent = "Try another search, or clear the search box to see your tasks.";
  } else if (matchingTasks.length === 0) {
    elements.emptyTitle.textContent = state.filter === "completed" ? "Nothing completed yet" : "All clear";
    elements.emptyDescription.textContent = state.filter === "completed"
      ? "Completed tasks will show up here."
      : "There are no tasks in this view.";
  }

  const activeCount = tasks.filter((task) => !task.completed).length;
  const completedCount = tasks.length - activeCount;
  const highPriorityCount = tasks.filter((task) => task.priority === "high").length;
  elements.welcomeCount.textContent = String(tasks.length);
  document.querySelector("#count-all").textContent = String(tasks.length);
  document.querySelector("#count-active").textContent = String(activeCount);
  document.querySelector("#count-completed").textContent = String(completedCount);
  document.querySelector("#count-high").textContent = String(highPriorityCount);
  document.querySelector("#count-low").textContent = String(tasks.filter((task) => task.priority === "low").length);
  document.querySelector("#stat-total").textContent = String(tasks.length);
  document.querySelector("#stat-active").textContent = String(activeCount);
  document.querySelector("#stat-completed").textContent = String(completedCount);
  document.querySelector("#stat-high").textContent = String(highPriorityCount);

  renderStatsChips(activeCount, completedCount, highPriorityCount);
  renderProjects();
  renderProgress(completedCount);
  renderDeadlines();
  renderNotifications();
  document.querySelectorAll("[data-scope]").forEach((button) => {
    const selected = button.dataset.scope === state.scope && !state.due;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
  });

  // Sidebar highlight is derived from the current filter on every render,
  // so Back/Forward (popstate) can never leave a stale item highlighted.
  // "all" keeps whichever of Dashboard / All Tasks the user clicked.
  if (state.filter !== "all") activeNav = state.filter;
  else if (activeNav !== "dashboard" && activeNav !== "all") activeNav = "dashboard";
  const dashboardLink = document.querySelector("#dashboard-link");
  dashboardLink.classList.toggle("is-active", activeNav === "dashboard");
  dashboardLink.setAttribute("aria-pressed", String(activeNav === "dashboard"));
  document.querySelectorAll("[data-filter]").forEach((button) => {
    const selected = button.dataset.navId === activeNav;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    const selected = button.dataset.view === viewMode;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  elements.listHint.textContent = state.sort === "manual"
    ? "Drag tasks to arrange your day."
    : "Choose Manual Order to drag tasks into place.";
  document.querySelector("#search-clear").hidden = !elements.searchInput.value;
  elements.undoButton.disabled = !history.canUndo();
  elements.redoButton.disabled = !history.canRedo();
}

function renderStatsChips(activeCount, completedCount, highPriorityCount) {
  const today = todayKey();
  const createdToday = tasks.filter((task) => localDateKey(task.createdAt) === today).length;
  const completedToday = tasks.filter((task) => task.completed
    && localDateKey(task.completedAt || task.updatedAt) === today).length;
  const overdue = tasks.filter((task) => !task.completed && task.dueDate && task.dueDate < today).length;
  const dueToday = tasks.filter((task) => !task.completed && task.dueDate === today).length;
  const highPending = tasks.filter((task) => !task.completed && task.priority === "high").length;
  // Real counts only — no invented trend percentages.
  document.querySelector("#chip-total").textContent = createdToday ? `+${createdToday} today` : "none added today";
  document.querySelector("#chip-active").textContent = overdue ? `${overdue} overdue` : dueToday ? `${dueToday} due today` : "nothing overdue";
  document.querySelector("#chip-completed").textContent = completedToday ? `${completedToday} done today` : "none done today";
  document.querySelector("#chip-high").textContent = highPending ? `${highPending} still pending` : "all clear";
}

function renderProjects() {
  const counts = new Map();
  for (const task of tasks) counts.set(task.project || "General", (counts.get(task.project || "General") || 0) + 1);
  const names = [...new Set([...DEFAULT_PROJECTS, ...counts.keys()])];
  const nav = document.querySelector("#project-nav");
  nav.replaceChildren(...names.map((name) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `view-link project-link${state.project === name ? " is-active" : ""}`;
    button.setAttribute("aria-pressed", String(state.project === name));
    const dot = document.createElement("span");
    dot.className = "project-dot";
    dot.style.background = projectColor(name);
    const label = document.createElement("span");
    label.className = "project-name";
    label.textContent = name;
    const count = document.createElement("span");
    count.className = "view-count";
    count.textContent = String(counts.get(name) || 0);
    button.append(dot, label, count);
    button.addEventListener("click", () => {
      state.project = state.project === name ? "" : name;
      syncUrl(true);
      render();
    });
    return button;
  }));
}

function renderProgress(completedCount) {
  const today = todayKey();
  const inProgress = tasks.filter((task) => !task.completed && task.dueDate && task.dueDate <= today).length;
  const pending = tasks.length - completedCount - inProgress;
  const percent = tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0;
  const ring = document.querySelector("#progress-ring");
  ring.style.setProperty("--progress", `${percent}%`);
  ring.setAttribute("aria-label", `${percent} percent completed`);
  document.querySelector("#progress-percent").textContent = `${percent}%`;
  document.querySelector("#progress-completed").textContent = String(completedCount);
  document.querySelector("#progress-inprogress").textContent = String(inProgress);
  document.querySelector("#progress-pending").textContent = String(pending);

  // Weekly chart: real completions per day for the last 7 days (CSS bars).
  const days = Array.from({ length: 7 }, (_, i) => todayKey(i - 6));
  const counts = days.map((day) => tasks.filter((task) => task.completed
    && localDateKey(task.completedAt || task.updatedAt) === day).length);
  const max = Math.max(1, ...counts);
  const chart = document.querySelector("#weekly-chart");
  chart.replaceChildren(...days.map((day, i) => {
    const column = document.createElement("div");
    column.className = "chart-column";
    column.title = `${day}: ${counts[i]} completed`;
    const value = document.createElement("span");
    value.className = "chart-value";
    value.textContent = counts[i] ? String(counts[i]) : "";
    const bar = document.createElement("span");
    bar.className = `chart-bar${day === today ? " is-today" : ""}`;
    bar.style.height = `${Math.max(4, Math.round((counts[i] / max) * 56))}px`;
    const label = document.createElement("span");
    label.className = "chart-label";
    label.textContent = new Intl.DateTimeFormat(undefined, { weekday: "narrow" })
      .format(new Date(`${day}T00:00:00`));
    column.append(value, bar, label);
    return column;
  }));
}

function renderDeadlines() {
  const today = todayKey();
  const upcoming = tasks
    .filter((task) => !task.completed && task.dueDate && task.dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || "").localeCompare(b.dueTime || ""))
    .slice(0, 5);
  const list = document.querySelector("#deadline-list");
  document.querySelector("#deadline-empty").hidden = upcoming.length > 0;
  list.replaceChildren(...upcoming.map((task) => {
    const item = document.createElement("li");
    item.className = "deadline-item";
    const dateBox = document.createElement("span");
    dateBox.className = "deadline-date";
    const day = document.createElement("strong");
    day.textContent = task.dueDate.slice(8, 10);
    const month = document.createElement("small");
    month.textContent = new Intl.DateTimeFormat(undefined, { month: "short" })
      .format(new Date(`${task.dueDate}T00:00:00`)).toUpperCase();
    dateBox.append(day, month);
    const copy = document.createElement("span");
    copy.className = "deadline-copy";
    const title = document.createElement("strong");
    title.textContent = task.title;
    const meta = document.createElement("small");
    meta.textContent = `${task.dueDate === today ? "Today" : formatDate(task.dueDate)}${task.dueTime ? ` · ${formatTime(task.dueTime)}` : ""} · ${task.project || "General"}`;
    copy.append(title, meta);
    const badge = document.createElement("span");
    badge.className = `priority-badge priority-${task.priority}`;
    badge.textContent = `${task.priority[0].toLocaleUpperCase()}${task.priority.slice(1)}`;
    item.append(dateBox, copy, badge);
    return item;
  }));
}

function notificationTasks() {
  const today = todayKey();
  return tasks
    .filter((task) => !task.completed && task.dueDate && task.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

function renderNotifications() {
  const items = notificationTasks();
  const badge = document.querySelector("#bell-badge");
  badge.hidden = items.length === 0;
  badge.textContent = String(items.length);
  const today = todayKey();
  document.querySelector("#notifications-empty").hidden = items.length > 0;
  document.querySelector("#notifications-list").replaceChildren(...items.map((task) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = task.title;
    const meta = document.createElement("small");
    meta.textContent = task.dueDate < today
      ? `Overdue since ${formatDate(task.dueDate)} · ${task.project || "General"}`
      : `Due today${task.dueTime ? ` at ${formatTime(task.dueTime)}` : ""} · ${task.project || "General"}`;
    item.append(title, meta);
    return item;
  }));
}

function duplicateTask(id) {
  const current = tasks.find((task) => task.id === id);
  if (!current) return;
  addTask({
    title: `${current.title} (copy)`,
    description: current.description,
    dueDate: current.dueDate,
    dueTime: current.dueTime,
    priority: current.priority,
    project: current.project,
    assignee: current.assignee,
  });
}

function addTask(values) {
  let task;
  try {
    task = createTask(values, tasks.length ? Math.max(...tasks.map((item) => item.order)) + 1 : 0);
  } catch (error) {
    showMessage(error.message);
    return;
  }

  runCommand("Add task", () => tasks.push(task), () => {
    tasks = tasks.filter((item) => item.id !== task.id);
  });
}

// Modal focus management: remember the opener so focus returns to it
// when the dialog closes (native <dialog> traps focus while open).
let dialogOpener = null;
function openDialog(dialog, focusTarget) {
  dialogOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.showModal();
  (focusTarget || dialog.querySelector("button, input, select, textarea"))?.focus();
}
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("close", () => {
    if (dialogOpener && document.contains(dialogOpener)) dialogOpener.focus();
    dialogOpener = null;
  });
});

function openCreateDialog() {
  openDialog(elements.createDialog, elements.newTitle);
}

function toggleTask(id) {
  const current = tasks.find((task) => task.id === id);
  if (!current) return;
  const previous = { ...current };
  const now = new Date().toISOString();
  const next = {
    ...current,
    completed: !current.completed,
    completedAt: current.completed ? "" : now,
    updatedAt: now,
  };
  runCommand("Toggle task completion", () => updateTaskInState(next), () => updateTaskInState(previous));
}

function deleteTask(id) {
  const index = tasks.findIndex((task) => task.id === id);
  if (index < 0) return;
  const task = { ...tasks[index] };

  runCommand("Delete task", () => {
    const currentIndex = tasks.findIndex((item) => item.id === id);
    if (currentIndex >= 0) tasks.splice(currentIndex, 1);
  }, () => {
    tasks.splice(Math.min(index, tasks.length), 0, task);
  });
}

function openEditDialog(task) {
  elements.editId.value = task.id;
  elements.editTitle.value = task.title;
  elements.editDescription.value = task.description;
  elements.editDueDate.value = task.dueDate;
  elements.editDueTime.value = task.dueTime || "";
  elements.editPriority.value = task.priority;
  elements.editProject.value = task.project || "General";
  elements.editAssignee.value = task.assignee || "";
  openDialog(elements.editDialog, elements.editTitle);
}

function editTask(values) {
  const current = tasks.find((task) => task.id === values.id);
  if (!current) return;
  const previous = { ...current };
  let next;
  try {
    next = updateTask(current, values);
  } catch (error) {
    showMessage(error.message);
    return;
  }
  runCommand("Edit task", () => updateTaskInState(next), () => updateTaskInState(previous));
}

function reorderTasks(fromId, toId, after) {
  if (state.sort !== "manual") return;
  const visibleIds = filterTasks(tasks, state.filter, state.query, state.priority, state)
    .sort((a, b) => compareTasks(a, b, "manual"))
    .map((task) => task.id);
  const previous = tasks.map((task) => ({ ...task }));
  const next = reorderVisibleTasks(tasks, visibleIds, fromId, toId, after);
  runCommand("Reorder tasks", () => replaceTaskList(next), () => replaceTaskList(previous));
}

// Accessible reorder alternative (touch / keyboard): swaps the task with
// its visible neighbour in manual order. Switches to Manual Order first
// so the move is immediately visible; undoable like drag & drop.
function moveTask(id, direction) {
  if (state.sort !== "manual") {
    state.sort = "manual";
    syncUrl(true);
  }
  const visibleIds = filterTasks(tasks, state.filter, state.query, state.priority, state)
    .sort((a, b) => compareTasks(a, b, "manual"))
    .map((task) => task.id);
  const index = visibleIds.indexOf(id);
  const neighbour = visibleIds[index + direction];
  if (index < 0 || !neighbour) { render(); return; }
  reorderTasks(id, neighbour, direction > 0);
}

// push=true for discrete filter/sort/priority changes so browser Back
// steps through them; search typing uses replace (no history spam).
function syncUrl(push = false) {
  writeUrlState(state, { push });
}

const updateSearch = debounce((query) => {
  state.query = query.trim();
  syncUrl();
  render();
}, 300); // ~300ms debounce (assignment requirement)

// Clear custom validity as the user types, otherwise requestSubmit would
// be blocked by a stale message before the submit handler can re-check.
for (const input of [elements.newTitle, elements.newDueDate, elements.newDueTime,
  elements.editTitle, elements.editDueDate, elements.editDueTime]) {
  input.addEventListener("input", () => input.setCustomValidity(""));
}

function validateTaskForm(titleInput, dueDateInput, dueTimeInput) {
  titleInput.setCustomValidity(titleInput.value.trim() ? "" : "Please enter a task title.");
  dueTimeInput.setCustomValidity(dueTimeInput.value && !dueDateInput.value
    ? "Choose a due date before setting a due time." : "");
  const valid = titleInput.reportValidity() && dueTimeInput.reportValidity();
  if (!valid) (titleInput.value.trim() ? dueTimeInput : titleInput).focus();
  return valid;
}

elements.createForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validateTaskForm(elements.newTitle, elements.newDueDate, elements.newDueTime)) return;
  addTask({
    title: elements.newTitle.value,
    description: elements.newDescription.value,
    dueDate: elements.newDueDate.value,
    dueTime: elements.newDueTime.value,
    priority: elements.newPriority.value,
    project: elements.newProject.value,
    assignee: elements.newAssignee.value,
  });
  if (!elements.appMessage.hidden) return;
  elements.createForm.reset();
  elements.newPriority.value = "medium";
  elements.createDialog.close();
});

elements.openCreate.addEventListener("click", openCreateDialog);
document.querySelector("#open-create-mobile").addEventListener("click", openCreateDialog);
document.querySelector("#promo-add").addEventListener("click", openCreateDialog);
document.querySelector("#close-create").addEventListener("click", () => elements.createDialog.close());
document.querySelector("#cancel-create").addEventListener("click", () => elements.createDialog.close());

document.querySelector("#dashboard-link").addEventListener("click", () => {
  state.filter = "all";
  state.priority = "all";
  state.scope = "all";
  state.project = "";
  state.due = "";
  activeNav = "dashboard";
  syncUrl(true);
  render();
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    // Keep the Priority dropdown in sync: High/Low views set it, other
    // views clear any priority left over from a High/Low view.
    state.priority = (state.filter === "low" || state.filter === "high") ? state.filter : "all";
    activeNav = button.dataset.navId;
    syncUrl(true);
    render();
  });
});

document.querySelectorAll("[data-scope]").forEach((button) => {
  button.addEventListener("click", () => {
    state.scope = button.dataset.scope;
    state.due = "";
    syncUrl(true);
    render();
  });
});

for (const [buttonId, dialogId] of [
  ["#open-notifications", "#notifications-dialog"],
  ["#open-help", "#help-dialog"],
  ["#open-help-drawer", "#help-dialog"],
  ["#open-settings", "#settings-dialog"],
  ["#open-team", "#team-dialog"],
  ["#open-calendar", "#calendar-dialog"],
]) {
  document.querySelector(buttonId).addEventListener("click", () => {
    if (dialogId === "#team-dialog") renderTeam();
    if (dialogId === "#calendar-dialog") renderCalendar();
    openDialog(document.querySelector(dialogId));
  });
}
document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
function closeTaskMenus() {
  document.querySelectorAll(".task-menu").forEach((menu) => { menu.hidden = true; });
  document.querySelectorAll(".menu-button[aria-expanded='true']")
    .forEach((button) => button.setAttribute("aria-expanded", "false"));
}
document.addEventListener("click", (event) => {
  if (!event.target.closest(".task-menu-wrap")) closeTaskMenus();
});

function renderTeam() {
  const byAssignee = new Map();
  for (const task of tasks) {
    const key = task.assignee || "ME";
    const entry = byAssignee.get(key) || { total: 0, completed: 0 };
    entry.total += 1;
    if (task.completed) entry.completed += 1;
    byAssignee.set(key, entry);
  }
  if (!byAssignee.size) byAssignee.set("ME", { total: 0, completed: 0 });
  document.querySelector("#team-list").replaceChildren(...[...byAssignee.entries()].map(([initials, entry]) => {
    const item = document.createElement("li");
    const avatar = document.createElement("span");
    avatar.className = "assignee-avatar";
    avatar.textContent = initials;
    avatar.style.setProperty("--project-color", projectColor(initials));
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = initials === "ME" ? "You (ME)" : initials;
    const meta = document.createElement("small");
    meta.textContent = `${entry.total} tasks · ${entry.completed} completed`;
    copy.append(title, meta);
    item.append(avatar, copy);
    return item;
  }));
}

let calendarCursor = new Date();
calendarCursor.setDate(1);
function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  document.querySelector("#calendar-month").textContent =
    new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(calendarCursor);
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dueCounts = new Map();
  for (const task of tasks) if (task.dueDate) dueCounts.set(task.dueDate, (dueCounts.get(task.dueDate) || 0) + 1);
  const cells = [];
  for (const label of ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]) {
    const head = document.createElement("span");
    head.className = "calendar-head";
    head.textContent = label;
    cells.push(head);
  }
  for (let i = 0; i < firstWeekday; i += 1) cells.push(document.createElement("span"));
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `calendar-day${key === todayKey() ? " is-today" : ""}${dueCounts.has(key) ? " has-tasks" : ""}`;
    button.textContent = String(day);
    button.title = dueCounts.has(key) ? `${dueCounts.get(key)} task(s) due` : "No tasks due";
    button.addEventListener("click", () => {
      state.due = key;
      state.scope = "all";
      syncUrl(true);
      render();
      document.querySelector("#calendar-dialog").close();
    });
    cells.push(button);
  }
  document.querySelector("#calendar-grid").replaceChildren(...cells);
}
document.querySelector("#calendar-prev").addEventListener("click", () => {
  calendarCursor.setMonth(calendarCursor.getMonth() - 1);
  renderCalendar();
});
document.querySelector("#calendar-next").addEventListener("click", () => {
  calendarCursor.setMonth(calendarCursor.getMonth() + 1);
  renderCalendar();
});

document.querySelector("#export-tasks").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version: 3, tasks }, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "taskflow-tasks.json";
  link.click();
  URL.revokeObjectURL(link.href);
  showToast(`Exported ${tasks.length} task${tasks.length === 1 ? "" : "s"} as JSON.`);
});

// Import: validate first, keep existing tasks, add the file's tasks as
// one undoable command. A bad file changes nothing.
document.querySelector("#import-tasks").addEventListener("click", () => {
  document.querySelector("#import-file").click();
});
document.querySelector("#import-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const { tasks: imported, skipped } = parseImportedTasks(await file.text());
    if (!imported.length) throw new Error("No valid tasks were found in that file.");
    const baseOrder = tasks.length ? Math.max(...tasks.map((task) => task.order)) + 1 : 0;
    const existingIds = new Set(tasks.map((task) => task.id));
    const additions = imported.map((task, index) => ({
      ...task,
      id: existingIds.has(task.id) ? `${task.id}-imported-${index + 1}` : task.id,
      order: baseOrder + index,
    }));
    const previous = tasks.map((task) => ({ ...task }));
    runCommand("Import tasks",
      () => replaceTaskList([...previous, ...additions]),
      () => replaceTaskList(previous));
    if (skipped) showToast(`${skipped} invalid entr${skipped === 1 ? "y was" : "ies were"} skipped.`, "error");
  } catch (error) {
    showMessage(error.message);
    showToast(error.message, "error");
  }
});
document.querySelector("#clear-completed").addEventListener("click", () => {
  const previous = tasks.map((task) => ({ ...task }));
  if (!tasks.some((task) => task.completed)) return;
  runCommand("Clear completed tasks",
    () => replaceTaskList(tasks.filter((task) => !task.completed)),
    () => replaceTaskList(previous));
});
document.querySelector("#clear-all").addEventListener("click", () => {
  const previous = tasks.map((task) => ({ ...task }));
  if (!tasks.length) return;
  runCommand("Clear all tasks", () => replaceTaskList([]), () => replaceTaskList(previous));
});

elements.searchInput.value = state.query;
elements.searchInput.addEventListener("input", () => updateSearch(elements.searchInput.value));
elements.filterSelect.addEventListener("change", () => {
  state.filter = elements.filterSelect.value;
  if (state.filter === "low" || state.filter === "high") state.priority = state.filter;
  activeNav = state.filter === "all" ? "dashboard" : state.filter;
  syncUrl(true);
  render();
});
elements.prioritySelect.addEventListener("change", () => {
  state.priority = elements.prioritySelect.value;
  // If a High/Low sidebar view is active, the dropdown drives it too:
  // "All" clears that view, another priority switches/clears it, so the
  // sidebar highlight, filter and dropdown always agree. With other
  // views (Pending/Completed/All) priority stays an extra filter.
  if (state.filter === "low" || state.filter === "high") {
    state.filter = (state.priority === "low" || state.priority === "high") ? state.priority : "all";
    activeNav = state.filter === "all" ? "dashboard" : state.filter;
  }
  syncUrl(true);
  render();
});
elements.sortSelect.addEventListener("change", () => {
  state.sort = elements.sortSelect.value;
  syncUrl(true);
  render();
});
document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    viewMode = button.dataset.view;
    render();
  });
});

elements.editForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validateTaskForm(elements.editTitle, elements.editDueDate, elements.editDueTime)) return;
  editTask({
    id: elements.editId.value,
    title: elements.editTitle.value,
    description: elements.editDescription.value,
    dueDate: elements.editDueDate.value,
    dueTime: elements.editDueTime.value,
    priority: elements.editPriority.value,
    project: elements.editProject.value,
    assignee: elements.editAssignee.value,
  });
  if (elements.appMessage.hidden) elements.editDialog.close();
});
document.querySelector("#close-dialog").addEventListener("click", () => elements.editDialog.close());
document.querySelector("#cancel-edit").addEventListener("click", () => elements.editDialog.close());

elements.undoButton.addEventListener("click", () => {
  try {
    clearMessage();
    if (history.undo()) { render(); showToast("Undone."); }
  } catch (error) {
    showMessage(error.message);
  }
});
elements.redoButton.addEventListener("click", () => {
  try {
    clearMessage();
    if (history.redo()) { render(); showToast("Redone."); }
  } catch (error) {
    showMessage(error.message);
  }
});

document.addEventListener("keydown", (event) => {
  const isModifier = event.ctrlKey || event.metaKey;
  const active = document.activeElement;
  const isTyping = active instanceof HTMLElement
    && (active.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName));

  if (event.key === "Escape" && elements.editDialog.open) {
    elements.editDialog.close();
    return;
  }
  if (event.key === "Escape" && elements.createDialog.open) {
    elements.createDialog.close();
    return;
  }
  if (event.key === "Escape") {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    closeTaskMenus();
    if (state.query) {
      elements.searchInput.value = "";
      state.query = "";
      syncUrl();
      render();
    }
    return;
  }
  if (isModifier && !isTyping && event.key.toLowerCase() === "n") {
    // Note: some browsers reserve Ctrl+N for a new window and ignore
    // preventDefault; plain "N" is the guaranteed fallback shortcut.
    event.preventDefault();
    openCreateDialog();
    return;
  }
  if (isModifier && event.key.toLowerCase() === "f") {
    event.preventDefault();
    elements.searchInput.focus();
    return;
  }
  if (isModifier && !isTyping && event.key.toLowerCase() === "z") {
    event.preventDefault();
    (event.shiftKey ? elements.redoButton : elements.undoButton).click();
    return;
  }
  if (isModifier && !isTyping && event.key.toLowerCase() === "y") {
    event.preventDefault();
    elements.redoButton.click();
    return;
  }
  if (isModifier || event.altKey || isTyping) return;
  if (event.key.toLowerCase() === "n") {
    event.preventDefault();
    openCreateDialog();
  } else if (event.key === "/") {
    event.preventDefault();
    elements.searchInput.focus();
  }
});

window.addEventListener("popstate", () => {
  state = readUrlState();
  activeNav = state.filter === "all" ? "dashboard" : state.filter;
  elements.searchInput.value = state.query;
  render();
});

// Event delegation: one click + one change listener for the whole list,
// instead of listeners on every card (re-render safe, no leaks).
elements.taskList.addEventListener("click", (event) => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const card = control.closest("[data-task-id]");
  if (!card) return;
  const id = card.dataset.taskId;
  const task = tasks.find((item) => item.id === id);
  const action = control.dataset.action;
  if (action === "menu") {
    event.stopPropagation();
    const menu = card.querySelector(".task-menu");
    document.querySelectorAll(".task-menu").forEach((other) => { if (other !== menu) other.hidden = true; });
    menu.hidden = !menu.hidden;
    control.setAttribute("aria-expanded", String(!menu.hidden));
    return;
  }
  closeTaskMenus();
  if (action === "edit" && task) openEditDialog(task);
  else if (action === "delete") deleteTask(id);
  else if (action === "duplicate") duplicateTask(id);
  else if (action === "toggle") toggleTask(id);
  else if (action === "move-up") moveTask(id, -1);
  else if (action === "move-down") moveTask(id, 1);
});
elements.taskList.addEventListener("change", (event) => {
  const control = event.target.closest('[data-action="toggle"]');
  if (!control) return;
  const card = control.closest("[data-task-id]");
  if (card) toggleTask(card.dataset.taskId);
});

// Mobile navigation: hamburger opens the sidebar as a drawer; the bottom
// nav gives one-thumb access to the main views and Add Task.
const sidebar = document.querySelector("#sidebar");
const scrim = document.querySelector("#sidebar-scrim");
const hamburger = document.querySelector("#hamburger");
function setSidebarOpen(open) {
  document.body.classList.toggle("sidebar-open", open);
  hamburger.setAttribute("aria-expanded", String(open));
  hamburger.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  scrim.hidden = !open;
}
hamburger.addEventListener("click", () => setSidebarOpen(!document.body.classList.contains("sidebar-open")));
scrim.addEventListener("click", () => setSidebarOpen(false));
sidebar.addEventListener("click", (event) => {
  if (event.target.closest("button") && window.innerWidth <= 700) setSidebarOpen(false);
});
document.querySelector(".bottom-nav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-bottom]");
  if (!button) return;
  const target = button.dataset.bottom;
  if (target === "add") { openCreateDialog(); return; }
  if (target === "menu") { setSidebarOpen(true); return; }
  if (target === "dashboard") {
    state.filter = "all"; state.priority = "all"; state.scope = "all";
    state.project = ""; state.due = ""; activeNav = "dashboard";
  } else {
    state.filter = target; activeNav = target;
    state.priority = (target === "low" || target === "high") ? target : "all";
  }
  syncUrl(true);
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
document.querySelector("#search-clear").addEventListener("click", () => {
  elements.searchInput.value = "";
  state.query = "";
  syncUrl();
  render();
  elements.searchInput.focus();
});

attachTaskDragDrop(elements.taskList, reorderTasks);
elements.today.textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
}).format(new Date());
document.querySelector("#drawer-today-label").textContent = elements.today.textContent;

// Async start-up: await the Promise-based storage layer (see storage.js)
// with a loading state, then render. Migration saves are awaited too.
async function initializeApp() {
  showMessage("Loading your tasks…");
  try {
    const loaded = await loadTasksAsync();
    tasks = loaded.tasks;
    if (loaded.migrated) await saveTasksAsync(tasks);
    if (loaded.recovered) {
      showMessage("Saved data was corrupted, so TaskFlow started fresh. Your original data was preserved in localStorage under taskflow.data.corrupt-backup.");
    } else {
      clearMessage();
    }
  } catch (error) {
    showMessage(error.message);
  }
  render();
}

render();
void initializeApp();
