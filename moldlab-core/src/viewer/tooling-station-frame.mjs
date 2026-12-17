/** Derives stable placement coordinates from the mould pair's local geometry bounds. */
export function measureToolingStationFrame(cavityMesh, upperToolMesh) {
  const readBounds = (mesh, label) => {
    const geometry = mesh?.geometry;
    if (!geometry) throw new TypeError(`${label} must provide a geometry.`);
    if (!geometry.boundingBox) geometry.computeBoundingBox?.();
    const bounds = geometry.boundingBox;
    if (!bounds?.min || !bounds?.max) throw new RangeError(`${label} has no measurable bounds.`);
    return bounds;
  };

  const cavity = readBounds(cavityMesh, 'Cavity');
  const upperTool = readBounds(upperToolMesh, 'Upper tool');
  const spanX = Number(cavity.max.x) - Number(cavity.min.x);
  const values = [cavity.max.z, cavity.min.z, upperTool.min.z, spanX];
  if (!values.every(Number.isFinite) || spanX < 0) {
    throw new RangeError('Tooling geometry bounds must be finite and ordered.');
  }

  const [planeZ, sheetOriginZ, upperToolOriginZ] = values;
  return Object.freeze({
    planeZ,
    sheetOriginZ,
    upperToolOriginZ,
    lateralOffset: Math.max(12, spanX + 12),
  });
}
