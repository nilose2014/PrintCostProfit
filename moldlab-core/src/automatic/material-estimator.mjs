/** MoldLab 2.19.0 — solid-equivalent filament estimate for automatic workflows. */
const positive = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

/**
 * Estimates the filament required if all model bodies were printed solid (100% infill).
 * It deliberately does not pretend to predict slicer infill, shells or supports.
 */
export function estimateSolidEquivalentMaterial(model, options = {}) {
  if (!model || !Array.isArray(model.summary)) throw new TypeError('A built colour model summary is required.');
  const densityGcm3 = positive(options.densityGcm3, 1.24, 0.5, 2.5);
  const filamentDiameterMm = positive(options.filamentDiameterMm, 1.75, 1, 3);
  const filamentCrossSectionMm2 = Math.PI * (filamentDiameterMm / 2) ** 2;
  const byChannel = new Map();
  let totalVolumeMm3 = 0;
  for (const body of model.summary) {
    const volumeMm3 = Math.max(0, Number(body.volumeMm3) || 0);
    const channel = Math.max(0, Math.trunc(Number(body.channel) || 0));
    const grams = (volumeMm3 / 1000) * densityGcm3;
    const filamentLengthMm = volumeMm3 / filamentCrossSectionMm2;
    totalVolumeMm3 += volumeMm3;
    const key = `${channel}:${String(body.color ?? '#999999').toLowerCase()}`;
    const entry = byChannel.get(key) ?? { channel, color: body.color ?? '#999999', bodyCount: 0, volumeMm3: 0, grams: 0, filamentLengthMm: 0, bodies: [] };
    entry.bodyCount += 1;
    entry.volumeMm3 += volumeMm3;
    entry.grams += grams;
    entry.filamentLengthMm += filamentLengthMm;
    entry.bodies.push(String(body.name ?? body.id ?? 'Body'));
    byChannel.set(key, entry);
  }
  const rows = [...byChannel.values()].map((entry) => ({
    ...entry,
    volumeCm3: Number((entry.volumeMm3 / 1000).toFixed(3)),
    grams: Number(entry.grams.toFixed(2)),
    filamentLengthM: Number((entry.filamentLengthMm / 1000).toFixed(2)),
    filamentLengthMm: Number(entry.filamentLengthMm.toFixed(1)),
    volumeMm3: Number(entry.volumeMm3.toFixed(1)),
  }));
  return {
    schema: 'pcp-moldlab-solid-equivalent-material-estimate-1.0',
    basis: '100-percent-solid-model-volume',
    densityGcm3,
    filamentDiameterMm,
    totalVolumeMm3: Number(totalVolumeMm3.toFixed(1)),
    totalVolumeCm3: Number((totalVolumeMm3 / 1000).toFixed(3)),
    totalGrams: Number(((totalVolumeMm3 / 1000) * densityGcm3).toFixed(2)),
    totalFilamentLengthM: Number((totalVolumeMm3 / filamentCrossSectionMm2 / 1000).toFixed(2)),
    rows,
    notice: 'Solid-equivalent estimate at 100% infill. Actual slicer consumption depends on infill, walls, top/bottom layers, supports, purge and tool changes.',
  };
}
