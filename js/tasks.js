import { createId } from "./utils.js";

const priorities = new Set(["low", "medium", "high"]);

export function createTask(values, order = 0) {
  const title = values.title.trim();
  if (!title) throw new Error("A task title is required.");

  const now = new Date().toISOString();
  return {
    id: createId(),
    title,
    description: (values.description || "").trim(),
    dueDate: values.dueDate || "",
    dueTime: values.dueTime || "",
    project: (values.project || "").trim() || "General",
    assignee: (values.assignee || "").trim().toUpperCase().slice(0, 3),
    priority: priorities.has(values.priority) ? values.priority : "medium",
    completed: false,
    completedAt: "",
    createdAt: now,
    updatedAt: now,
    order,
  };
}

export function updateTask(task, values) {
  const title = values.title.trim();
  if (!title) throw new Error("A task title is required.");

  return {
    ...task,
    title,
    description: (values.description || "").trim(),
    dueDate: values.dueDate || "",
    dueTime: values.dueTime || "",
    project: (values.project || "").trim() || "General",
    assignee: (values.assignee || "").trim().toUpperCase().slice(0, 3),
    priority: priorities.has(values.priority) ? values.priority : task.priority,
    updatedAt: new Date().toISOString(),
  };
}

export function compareTasks(a, b, sort) {
  if (sort === "title") return a.title.localeCompare(b.title);
  if (sort === "priority") {
    const rank = { high: 0, medium: 1, low: 2 };
    return rank[a.priority] - rank[b.priority] || a.order - b.order;
  }
  if (sort === "dueDate") {
    return (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") || a.order - b.order;
  }
  if (sort === "createdAt") return b.createdAt.localeCompare(a.createdAt); // newest first
  if (sort === "createdAtAsc") return a.createdAt.localeCompare(b.createdAt); // oldest first
  return a.order - b.order;
}

export function reorderVisibleTasks(tasks, visibleIds, fromId, toId, after) {
  const reorderedIds = [...visibleIds];
  const fromIndex = reorderedIds.indexOf(fromId);
  const toIndex = reorderedIds.indexOf(toId);
  if (fromIndex < 0 || toIndex < 0 || fromId === toId) return [...tasks];

  const [movedId] = reorderedIds.splice(fromIndex, 1);
  const targetIndex = reorderedIds.indexOf(toId);
  reorderedIds.splice(targetIndex + (after ? 1 : 0), 0, movedId);

  const slots = tasks
    .map((task, index) => visibleIds.includes(task.id) ? index : -1)
    .filter((index) => index >= 0);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const next = [...tasks];
  slots.forEach((slot, index) => {
    next[slot] = byId.get(reorderedIds[index]);
  });

  return next.map((task, order) => ({ ...task, order }));
}
