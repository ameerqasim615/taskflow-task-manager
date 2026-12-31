export function attachTaskDragDrop(list, onReorder) {
  let draggedId = null;
  let targetId = null;

  list.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-task-id]");
    if (!card || card.draggable !== true) return;
    draggedId = card.dataset.taskId;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedId);
    card.classList.add("is-dragging");
  });

  list.addEventListener("dragover", (event) => {
    const card = event.target.closest("[data-task-id]");
    if (!card || !draggedId || card.dataset.taskId === draggedId) return;
    event.preventDefault();
    targetId = card.dataset.taskId;
    event.dataTransfer.dropEffect = "move";
    list.querySelectorAll(".is-drop-target").forEach((item) => item.classList.remove("is-drop-target"));
    card.classList.add("is-drop-target");
  });

  list.addEventListener("drop", (event) => {
    const card = event.target.closest("[data-task-id]");
    if (!card || !draggedId || card.dataset.taskId === draggedId) return;
    event.preventDefault();
    const bounds = card.getBoundingClientRect();
    const after = event.clientY > bounds.top + bounds.height / 2;
    onReorder(draggedId, card.dataset.taskId, after);
    clearDragState();
  });

  list.addEventListener("dragend", clearDragState);

  function clearDragState() {
    draggedId = null;
    targetId = null;
    list.querySelectorAll(".is-dragging, .is-drop-target").forEach((item) => {
      item.classList.remove("is-dragging", "is-drop-target");
    });
  }
}
