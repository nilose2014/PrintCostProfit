/** Immutable document/session operations for the 2D design editor. */
import {
  cloneDesignElements,
  snapshotDesignDocument,
  restoreDesignSnapshot,
  createDesignShape,
  createDesignText,
  duplicateDesignElement,
  removeDesignElement,
  reorderDesignElement,
  setDesignElementColour,
} from './design-document.mjs?build=2.1.0';

const clampSelection = (index, elements) => Number.isInteger(index) && index >= 0 && index < elements.length ? index : null;

export class DesignEditorSession {
  constructor({ historyLimit = 100 } = {}) {
    this.elements = [];
    this.selectedIndex = null;
    this.past = [];
    this.future = [];
    this.historyLimit = Math.max(1, Math.trunc(historyLimit));
    this.revision = 0;
  }

  load(elements = []) {
    this.elements = cloneDesignElements(elements);
    this.selectedIndex = null;
    this.past = [];
    this.future = [];
    this.revision++;
    return this.elements;
  }

  get selected() { return this.selectedIndex == null ? null : this.elements[this.selectedIndex] || null; }

  select(index) {
    this.selectedIndex = clampSelection(index, this.elements);
    return this.selected;
  }

  record() { this.recordSnapshot(snapshotDesignDocument(this.elements)); }

  recordSnapshot(snapshot) {
    if (typeof snapshot !== 'string') throw new TypeError('La instantánea del diseño debe ser texto JSON.');
    this.past.push(snapshot);
    if (this.past.length > this.historyLimit) this.past.splice(0, this.past.length - this.historyLimit);
    this.future = [];
  }

  addShape(shape, position, colour) {
    this.record();
    this.elements = [...this.elements, createDesignShape(shape, { ...position, color: colour })];
    this.selectedIndex = this.elements.length - 1;
    this.revision++;
    return this.selected;
  }

  addText(text, position, colour) {
    this.record();
    this.elements = [...this.elements, createDesignText(text, { ...position, color: colour })];
    this.selectedIndex = this.elements.length - 1;
    this.revision++;
    return this.selected;
  }

  duplicate(offset = 5) {
    if (!this.selected) return false;
    this.record();
    const result = duplicateDesignElement(this.elements, this.selectedIndex, { offset });
    this.elements = result.elements;
    this.selectedIndex = result.selectedIndex;
    this.revision++;
    return true;
  }

  remove() {
    if (!this.selected) return false;
    this.record();
    const result = removeDesignElement(this.elements, this.selectedIndex);
    this.elements = result.elements;
    this.selectedIndex = result.selectedIndex;
    this.revision++;
    return true;
  }

  clear() {
    if (!this.elements.length) return false;
    this.record();
    this.elements = [];
    this.selectedIndex = null;
    this.revision++;
    return true;
  }

  reorder(direction) {
    if (!this.selected) return false;
    this.record();
    const result = reorderDesignElement(this.elements, this.selectedIndex, direction);
    this.elements = result.elements;
    this.selectedIndex = result.selectedIndex;
    this.revision++;
    return true;
  }

  setColour(colour) {
    if (!this.selected || this.selected.color === colour) return false;
    this.record();
    this.elements = setDesignElementColour(this.elements, this.selectedIndex, colour);
    this.revision++;
    return true;
  }

  replace(elements, selectedIndex = null, { record = true } = {}) {
    if (record) this.record();
    this.elements = cloneDesignElements(elements);
    this.selectedIndex = clampSelection(selectedIndex, this.elements);
    this.revision++;
  }

  beginGesture() { return snapshotDesignDocument(this.elements); }

  finishGesture(snapshot, changed) {
    if (!changed) return false;
    this.recordSnapshot(snapshot);
    this.revision++;
    return true;
  }

  undo() {
    if (!this.past.length) return false;
    this.future.push(snapshotDesignDocument(this.elements));
    this.elements = restoreDesignSnapshot(this.past.pop());
    this.selectedIndex = clampSelection(this.selectedIndex, this.elements);
    this.revision++;
    return true;
  }

  redo() {
    if (!this.future.length) return false;
    this.past.push(snapshotDesignDocument(this.elements));
    if (this.past.length > this.historyLimit) this.past.splice(0, this.past.length - this.historyLimit);
    this.elements = restoreDesignSnapshot(this.future.pop());
    this.selectedIndex = clampSelection(this.selectedIndex, this.elements);
    this.revision++;
    return true;
  }

  snapshot() { return snapshotDesignDocument(this.elements); }
  exportElements() { return cloneDesignElements(this.elements); }
}
