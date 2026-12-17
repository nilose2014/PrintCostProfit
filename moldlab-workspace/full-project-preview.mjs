function getBounds(objects) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const object of objects || []) {
    const vert = object?.mesh?.vert;
    if (!(vert instanceof Float32Array)) continue;
    for (let i = 0; i < vert.length; i += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = Number(vert[i + axis]);
        if (!Number.isFinite(value)) continue;
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      }
    }
  }
  if (!Number.isFinite(min[0]) || !Number.isFinite(max[0])) return null;
  return { min, max, centre: min.map((value, axis) => (value + max[axis]) / 2), span: min.map((value, axis) => max[axis] - value) };
}

function translatePreviewObjects(objects, dx, dy) {
  return (objects || []).map((object) => {
    const source = object?.mesh;
    if (!(source?.vert instanceof Float32Array)) return object;
    const vert = source.vert.slice();
    for (let i = 0; i < vert.length; i += 3) {
      vert[i] += dx;
      vert[i + 1] += dy;
    }
    return { ...object, mesh: { ...source, vert } };
  });
}

/**
 * Arrange the two formed laminate faces in the upper row and the male/female
 * moulds in the lower row. Every object is a translated copy of preview data;
 * no manufacturing mesh or export model is mutated.
 */
export function createFullThermoformProjectPreviewObjects({ sheets = [], male = null, female = null, gapMm = 18 } = {}) {
  const moulds = [];
  if (male?.vert instanceof Float32Array && male?.tri instanceof Uint32Array) moulds.push({ mesh: male, color: '#8798AA' });
  if (female?.vert instanceof Float32Array && female?.tri instanceof Uint32Array) moulds.push({ mesh: female, color: '#A65F59' });
  if (!Array.isArray(sheets) || !sheets.length || !moulds.length) return [...(sheets || []), ...moulds];

  const sheetBounds = getBounds(sheets);
  const mouldBounds = getBounds(moulds);
  if (!sheetBounds || !mouldBounds) return [...sheets, ...moulds];
  const gap = Math.max(8, Number.isFinite(Number(gapMm)) ? Number(gapMm) : 18);
  const sheetTargetY = (mouldBounds.span[1] / 2) + gap / 2;
  const mouldTargetY = -((sheetBounds.span[1] / 2) + gap / 2);
  const positionedSheets = translatePreviewObjects(sheets, -sheetBounds.centre[0], sheetTargetY - sheetBounds.centre[1]);
  const positionedMoulds = translatePreviewObjects(moulds, -mouldBounds.centre[0], mouldTargetY - mouldBounds.centre[1]);
  return [...positionedSheets, ...positionedMoulds];
}
