/** Bounded region validation for PCP's millimetre project schema. */
export const MAX_PROJECT_REGION_COUNT = 100_000;
export const MAX_PROJECT_CONTOUR_POINTS = 1_000_000;
export const MAX_PROJECT_TOTAL_CONTOUR_POINTS = 5_000_000;
export const MAX_PROJECT_COORDINATE_MM = 10_000;

function pointIsValid(point) {
  return Array.isArray(point) && point.length >= 2
    && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1]));
}

function validateContour(contour, path, fail, state, { hole = false } = {}) {
  if (!Array.isArray(contour) || contour.length < 3) {
    fail(hole ? 'REGION_HOLE_CONTOUR_INVALID' : 'REGION_CONTOUR_INVALID', path);
    return;
  }
  if (contour.length > MAX_PROJECT_CONTOUR_POINTS) {
    fail('REGION_CONTOUR_TOO_LARGE', path, { pointCount: contour.length, maximum: MAX_PROJECT_CONTOUR_POINTS });
    return;
  }
  state.totalPoints += contour.length;
  if (state.totalPoints > MAX_PROJECT_TOTAL_CONTOUR_POINTS) {
    if (!state.totalLimitReported) {
      fail('PROJECT_CONTOUR_DATA_TOO_LARGE', 'regions', { pointCount: state.totalPoints, maximum: MAX_PROJECT_TOTAL_CONTOUR_POINTS });
      state.totalLimitReported = true;
    }
    return;
  }
  for (let pointIndex = 0; pointIndex < contour.length; pointIndex += 1) {
    const point = contour[pointIndex];
    if (!pointIsValid(point)) {
      fail(hole ? 'REGION_HOLE_POINT_INVALID' : 'REGION_CONTOUR_POINT_INVALID', `${path}[${pointIndex}]`);
      continue;
    }
    const x = Number(point[0]), y = Number(point[1]);
    if (Math.abs(x) > MAX_PROJECT_COORDINATE_MM || Math.abs(y) > MAX_PROJECT_COORDINATE_MM) {
      fail('REGION_COORDINATE_OUT_OF_RANGE', `${path}[${pointIndex}]`, {
        xMm: x, yMm: y, maximumAbsoluteMm: MAX_PROJECT_COORDINATE_MM,
      });
    }
  }
}

/**
 * Validate region ids, contours, holes, channels and relief profiles.
 * `fail` is supplied by the top-level schema so report ordering stays stable.
 */
export function validateProjectRegions(project, channels, fail) {
  if (!Array.isArray(project?.regions)) {
    fail('REGIONS_NOT_ARRAY', 'regions');
    return;
  }
  if (project.regions.length > MAX_PROJECT_REGION_COUNT) {
    fail('PROJECT_REGION_COUNT_TOO_LARGE', 'regions', { regionCount: project.regions.length, maximum: MAX_PROJECT_REGION_COUNT });
    return;
  }

  const ids = new Set();
  const state = { totalPoints: 0, totalLimitReported: false };
  for (let index = 0; index < project.regions.length; index += 1) {
    const region = project.regions[index] ?? {};
    const path = `regions[${index}]`;
    const id = typeof region.id === 'string' ? region.id.trim() : String(region.id ?? '').trim();
    if (!id || ids.has(id)) fail('REGION_ID_MISSING_OR_DUPLICATE', `${path}.id`);
    ids.add(id);

    validateContour(region.contour, `${path}.contour`, fail, state);
    if (region.holes !== undefined) {
      if (!Array.isArray(region.holes)) fail('REGION_HOLES_NOT_ARRAY', `${path}.holes`);
      else for (let holeIndex = 0; holeIndex < region.holes.length; holeIndex += 1) {
        validateContour(region.holes[holeIndex], `${path}.holes[${holeIndex}]`, fail, state, { hole: true });
      }
    }

    const height = Number(region.height);
    if (!Number.isFinite(height) || height < 0 || height > 60) {
      fail('REGION_HEIGHT_OUT_OF_RANGE', `${path}.height`, { min: 0, max: 60, value: height });
    }
    const channel = Number(region.channel ?? 0);
    if (!Number.isInteger(channel) || channel < 0 || channel >= Math.min(channels, 8)) {
      fail('REGION_CHANNEL_OUT_OF_RANGE', `${path}.channel`, { channel, channelCount: channels });
    }
    if (typeof region.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(region.color)) {
      fail('REGION_COLOR_INVALID', `${path}.color`);
    }
    if (region.profile !== undefined && !['flat', 'draft-in', 'draft-out', 'soft-crown', 'twist'].includes(region.profile)) {
      fail('REGION_PROFILE_INVALID', `${path}.profile`);
    }
    if (region.topScale !== undefined && (!Number.isFinite(Number(region.topScale)) || Number(region.topScale) < 0.5 || Number(region.topScale) > 1.5)) {
      fail('REGION_TOP_SCALE_OUT_OF_RANGE', `${path}.topScale`, { min: 0.5, max: 1.5 });
    }
    if (region.twistDegrees !== undefined && (!Number.isFinite(Number(region.twistDegrees)) || Math.abs(Number(region.twistDegrees)) > 90)) {
      fail('REGION_TWIST_OUT_OF_RANGE', `${path}.twistDegrees`, { min: -90, max: 90 });
    }
  }
}
