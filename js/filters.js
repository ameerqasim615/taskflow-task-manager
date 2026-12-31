const FILTERS = new Set(["all", "active", "completed", "high", "low"]);
// Assignment example uses ?status=pending — accept it as an alias of
// ?filter=active (and status=high/low/completed/all) so shared links in
// either scheme work. Writing always uses the canonical filter param.
const STATUS_ALIASES = { pending: "active", active: "active", completed: "completed", high: "high", low: "low", all: "all" };
const SORTS = new Set(["manual", "dueDate", "priority", "title", "createdAt", "createdAtAsc"]);
const PRIORITIES = new Set(["all", "low", "medium", "high"]);
const SCOPES = new Set(["all", "today", "upcoming", "overdue"]);

export function todayKey(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function readUrlState() {
  const params = new URLSearchParams(window.location.search);
  const filter = params.get("filter") || STATUS_ALIASES[params.get("status")] || null;
  const sort = params.get("sort");
  const priority = params.get("priority");
  const scope = params.get("scope");
  const due = params.get("due") || "";
  return {
    filter: FILTERS.has(filter) ? filter : "all",
    sort: SORTS.has(sort) ? sort : "manual",
    priority: PRIORITIES.has(priority) ? priority : "all",
    scope: SCOPES.has(scope) ? scope : "all",
    project: params.get("project") || "",
    due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : "",
    query: params.get("q") || "",
  };
}

// URL state sync: discrete changes (filter / sort / priority) PUSH a new
// history entry so the browser Back button steps back through them, while
// search typing REPLACEs the current entry so keystrokes do not spam
// history. The popstate listener in app.js restores state on Back/Forward.
export function writeUrlState(state, { push = false } = {}) {
  const url = new URL(window.location.href);
  url.searchParams.delete("status"); // canonicalised to filter below
  if (state.filter === "all") url.searchParams.delete("filter");
  else url.searchParams.set("filter", state.filter);
  if (state.sort === "manual") url.searchParams.delete("sort");
  else url.searchParams.set("sort", state.sort);
  if (state.priority === "all") url.searchParams.delete("priority");
  else url.searchParams.set("priority", state.priority);
  if (state.query) url.searchParams.set("q", state.query);
  else url.searchParams.delete("q");
  if (!state.scope || state.scope === "all") url.searchParams.delete("scope");
  else url.searchParams.set("scope", state.scope);
  if (state.project) url.searchParams.set("project", state.project);
  else url.searchParams.delete("project");
  if (state.due) url.searchParams.set("due", state.due);
  else url.searchParams.delete("due");
  if (push && url.href !== window.location.href) {
    window.history.pushState(null, "", url);
  } else {
    window.history.replaceState(null, "", url);
  }
}

export function filterTasks(tasks, filter, query, priority = "all", extra = {}) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const today = todayKey();
  const scope = extra.scope || "all";
  return tasks.filter((task) => {
    const matchesFilter = filter === "all"
      || (filter === "active" && !task.completed)
      || (filter === "completed" && task.completed)
      || (filter === "high" && task.priority === "high")
      || (filter === "low" && task.priority === "low");
    const matchesPriority = priority === "all" || task.priority === priority;
    // Date tabs (My Tasks): real due-date filtering.
    const matchesScope = scope === "all"
      || (scope === "today" && task.dueDate === today)
      || (scope === "upcoming" && !task.completed && task.dueDate > today)
      || (scope === "overdue" && !task.completed && task.dueDate && task.dueDate < today);
    const matchesProject = !extra.project || (task.project || "General") === extra.project;
    const matchesDue = !extra.due || task.dueDate === extra.due;
    const text = `${task.title}\n${task.description}\n${task.project || ""}\n${task.assignee || ""}`.toLocaleLowerCase();
    return matchesFilter && matchesPriority && matchesScope && matchesProject && matchesDue
      && (!normalizedQuery || text.includes(normalizedQuery));
  });
}
