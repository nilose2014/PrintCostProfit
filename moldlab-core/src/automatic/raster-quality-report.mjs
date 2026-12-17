/** MoldLab 2.19.0 — source image and geometric detail checks for automatic jobs. */
const safe = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function inspectRasterManufacturingQuality(analysis, project, options = {}) {
  if (!analysis || !project || !Array.isArray(analysis.regions) || !Array.isArray(project.regions)) {
    throw new TypeError('Raster analysis and generated project are required.');
  }
  const mmPerPixel = safe(options.mmPerPixel, safe(project.plate?.width) / Math.max(1, safe(analysis.width)));
  const nozzleWidthMm = Math.max(0.2, Math.min(1.2, safe(options.nozzleWidthMm, 0.4)));
  const maxColorChannels = Math.max(1, Math.min(8, Math.trunc(safe(options.maxColorChannels, 4))));
  const details = analysis.regions.map((region) => {
    const widthMm = safe(region.bounds?.width) * mmPerPixel;
    const heightMm = safe(region.bounds?.height) * mmPerPixel;
    const bboxMinMm = Math.min(widthMm, heightMm);
    const areaMm2 = safe(region.areaPixels) * mmPerPixel * mmPerPixel;
    const perimeterMm = safe(region.perimeterPixels) * mmPerPixel;
    // 2A/P is a conservative equivalent-width indicator: unlike the bounding box,
    // it also flags long, thin regions such as straps, stems and narrow bridges.
    const equivalentWidthMm = perimeterMm > 0 ? (2 * areaMm2) / perimeterMm : 0;
    const compactness = perimeterMm > 0 ? (4 * Math.PI * areaMm2) / (perimeterMm * perimeterMm) : 0;
    const minimumRecommendedMm = nozzleWidthMm * 2.5;
    return {
      id: String(region.id), color: region.color,
      areaMm2: Number(areaMm2.toFixed(3)),
      perimeterMm: Number(perimeterMm.toFixed(3)),
      equivalentWidthMm: Number(equivalentWidthMm.toFixed(3)),
      compactness: Number(Math.max(0, Math.min(1, compactness)).toFixed(4)),
      bboxMinimumMm: Number(bboxMinMm.toFixed(3)),
      minRecommendedMm: Number(minimumRecommendedMm.toFixed(3)),
      inspect: bboxMinMm < minimumRecommendedMm || equivalentWidthMm < minimumRecommendedMm || areaMm2 < minimumRecommendedMm ** 2,
    };
  });
  const warnings = [];
  const errors = [];
  const coverage = safe(analysis.summary?.coveredPercent, 100);
  if (coverage < 50) warnings.push({ code: 'RASTER_COVERAGE_BELOW_50', level: 'review', coveredPercent: coverage });
  if (analysis.summary?.discardedRegions > 0) warnings.push({ code: 'RASTER_COMPONENTS_DISCARDED', level: 'review', count: analysis.summary.discardedRegions });
  const colorCount = analysis.palette?.length ?? 0;
  if (project.printMode === 'multicolor' && Number(project.channelCount) > maxColorChannels) warnings.push({ code: 'RASTER_CHANNEL_LIMIT_EXCEEDED', level: 'error', colorCount, projectChannelCount: project.channelCount, maxColorChannels });
  else if (project.printMode === 'multicolor' && colorCount > Number(project.channelCount ?? colorCount)) warnings.push({ code: 'RASTER_PALETTE_MERGED_TO_CHANNELS', level: 'review', sourceColorCount: colorCount, printChannelCount: Number(project.channelCount), maxColorChannels });
  const detailRegions = details.filter((entry) => entry.inspect);
  const narrowRegions = details.filter((entry) => entry.equivalentWidthMm < entry.minRecommendedMm);
  if (detailRegions.length) warnings.push({ code: 'RASTER_DETAILS_BELOW_NOZZLE', level: 'review', count: detailRegions.length, regionIds: detailRegions.map((entry) => entry.id) });
  if (narrowRegions.length) {
    let minimumWidthMm = Infinity;
    for (const entry of narrowRegions) minimumWidthMm = Math.min(minimumWidthMm, entry.equivalentWidthMm);
    warnings.push({ code: 'RASTER_NARROW_FEATURES', level: 'review', count: narrowRegions.length, regionIds: narrowRegions.map((entry) => entry.id), minimumWidthMm, recommendedWidthMm: nozzleWidthMm * 2.5 });
  }
  if (!project.regions.length) errors.push({ code: 'RASTER_NO_PRINTABLE_REGIONS' });
  return {
    schema: 'pcp-moldlab-raster-manufacturing-quality-1.0',
    ok: errors.length === 0,
    errors,
    warnings,
    details,
    summary: {
      sourceWidthPx: analysis.width,
      sourceHeightPx: analysis.height,
      sourceCoveragePercent: coverage,
      discardedComponents: analysis.summary?.discardedRegions ?? 0,
      sourceColourCount: colorCount,
      generatedRegionCount: project.regions.length,
      detailsToInspect: detailRegions.length,
      narrowFeaturesToInspect: narrowRegions.length,
      estimatedMmPerPixel: Number(mmPerPixel.toFixed(6)),
      nozzleWidthMm,
      maxColorChannels,
    },
    notice: 'Bounding-box and equivalent-width feature checks are conservative estimates; equivalent width helps detect slender regions but does not locate local necks. Inspect narrow local features and all colour boundaries in the slicer before manufacturing.',
  };
}
