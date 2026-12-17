/** Small recency cache for raster label maps, scoped to one imported image. */
export function readPaletteBase(cacheState, level, build, capacity = 4) {
  if (!cacheState || typeof cacheState !== 'object') throw new TypeError('A palette cache state is required.');
  if (typeof build !== 'function') throw new TypeError('A palette base builder is required.');
  const maxEntries = Math.max(1, Math.trunc(Number(capacity) || 1));
  if (!Array.isArray(cacheState.entries)) cacheState.entries = [];
  if (!Number.isSafeInteger(cacheState.clock) || cacheState.clock < 0) cacheState.clock = 0;

  const existing = cacheState.entries.find((entry) => Object.is(entry.level, level));
  if (existing) {
    existing.touched = ++cacheState.clock;
    return existing.value;
  }

  const value = build();
  cacheState.entries.push({ level, value, touched: ++cacheState.clock });
  if (cacheState.entries.length > maxEntries) {
    let leastRecent = 0;
    for (let index = 1; index < cacheState.entries.length; index++) {
      if (cacheState.entries[index].touched < cacheState.entries[leastRecent].touched) leastRecent = index;
    }
    cacheState.entries.splice(leastRecent, 1);
  }
  return value;
}
