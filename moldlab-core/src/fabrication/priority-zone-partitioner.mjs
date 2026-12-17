/**
 * PCP/MoldLab modifier ownership solver.
 *
 * Candidates arrive from the supporting sheet to the top surface. The solver
 * walks from the top down and carves each candidate with the already accepted
 * higher-priority regions one at a time. Accepted regions are already disjoint,
 * so a temporary cumulative union is unnecessary.
 */
const inspectSection = (section, label) => {
  if (!section || typeof section.area !== 'function' || typeof section.isEmpty !== 'function' || typeof section.subtract !== 'function') {
    throw new TypeError(`${label} must expose area(), isEmpty() and subtract()`);
  }
  if (section.isEmpty()) return 0;
  const area = section.area();
  if (!Number.isFinite(area) || area < 0) throw new RangeError(`${label} returned an invalid area`);
  return area;
};

/**
 * Resolve overlapping layer footprints by explicit top-surface priority.
 *
 * @param {Array<{entry: object, section: object}>} layers low-to-high priority
 * @param {{keep: (section: object) => object, minimumArea?: number, minimumClaimArea?: number}} options
 * @returns {Array<{entry: object, section: object, area: number, visible: boolean, claimsArea: boolean}>}
 */
export function partitionByPriorityCuts(layers, {
  keep,
  minimumArea = 0,
  minimumClaimArea = minimumArea,
} = {}) {
  if (!Array.isArray(layers)) throw new TypeError('layers must be an array');
  if (typeof keep !== 'function') throw new TypeError('keep must be a geometry lifetime callback');
  if (!Number.isFinite(minimumArea) || minimumArea < 0) throw new RangeError('minimumArea must be finite and non-negative');
  if (!Number.isFinite(minimumClaimArea) || minimumClaimArea < 0) throw new RangeError('minimumClaimArea must be finite and non-negative');

  const acceptedHigherRegions = [];
  const result = new Array(layers.length);

  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (!layer?.entry || !layer.section) throw new TypeError(`layers[${index}] requires an entry and section`);

    let region = layer.section;
    for (let priority = 0; priority < acceptedHigherRegions.length; priority += 1) {
      if (inspectSection(region, `layers[${index}].workingRegion`) === 0) break;
      region = keep(region.subtract(acceptedHigherRegions[priority]));
      inspectSection(region, `layers[${index}].carvedRegion`);
    }

    const area = inspectSection(region, `layers[${index}].result`);
    const claimsArea = area > 0 && area >= minimumClaimArea;
    result[index] = {
      entry: layer.entry,
      section: region,
      area,
      visible: area > 0 && area >= minimumArea,
      claimsArea,
    };
    if (claimsArea) acceptedHigherRegions.push(region);
  }

  return result;
}
