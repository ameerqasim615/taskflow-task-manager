export class HistoryManager {
  constructor(limit = 20, onChange = () => {}) {
    this.limit = limit;
    this.onChange = onChange;
    this.undoStack = [];
    this.redoStack = [];
  }

  execute(command) {
    command.execute();
    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
    this.onChange(this.canUndo(), this.canRedo());
  }

  undo() {
    const command = this.undoStack[this.undoStack.length - 1];
    if (!command) return false;
    command.undo();
    this.undoStack.pop();
    this.redoStack.push(command);
    this.onChange(this.canUndo(), this.canRedo());
    return true;
  }

  redo() {
    const command = this.redoStack[this.redoStack.length - 1];
    if (!command) return false;
    command.execute();
    this.redoStack.pop();
    this.undoStack.push(command);
    this.onChange(this.canUndo(), this.canRedo());
    return true;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }
}
