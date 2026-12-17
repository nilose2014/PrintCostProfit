/** A single mutation boundary for the 2D editor's dirty flag and visible projections. */
export function publishDesignEditorMutation(editor) {
  if (!editor || typeof editor !== 'object') throw new TypeError('El editor requiere una instancia válida.');
  editor.cambiado = true;
  const redraw = [editor._pintarPanel, editor.pintar];
  for (const draw of redraw) {
    if (typeof draw === 'function') draw.call(editor);
  }
}
