/**
 * Encodes the image-specific part of a saved palette project.
 * This boundary owns the persisted shape so the interactive controller does not
 * need to know how pixel edits are compacted for storage.
 */
export function encodeRasterPaletteProject(editor, encodePixelRuns) {
  if (!editor?.e) throw new TypeError('An image palette state is required');
  if (typeof encodePixelRuns !== 'function') throw new TypeError('A pixel-run encoder is required');

  const imagePalette = editor.e;
  const dimensions = Number.isFinite(imagePalette.ancho)
    ? imagePalette.ancho
    : editor.anchoPieza();
  const paletteValues = Array.from(imagePalette.paleta, (value) => value);
  const sourceGroups = Array.from(imagePalette.grupo, (value) => Number(value));
  const manualEdits = encodePixelRuns(imagePalette.over);

  return Object.fromEntries([
    ['paleta', paletteValues],
    ['ancho', dimensions],
    ['grupo', sourceGroups],
    ['over', manualEdits],
  ]);
}
