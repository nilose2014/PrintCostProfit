// Pure profile mathematics used by the stepped thermoform section builder.
// CrossSection creation and ownership deliberately remain in thermoform-level-geometry.mjs.

export const LEVEL_EPSILON_Z = 0.01;
export const LEVEL_EPSILON_AREA = 1e-4;

const positive = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const boundedSamples = (requested, minimum = 3, maximum = 128) => {
  const numeric = Number(requested);
  const limit = Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : maximum;
  return Math.max(minimum, Math.min(maximum, limit));
};

export function quarterCircleInset(radius, distanceFromFlat) {
  const r = Math.max(0, Number(radius) || 0);
  const s = Math.max(0, Math.min(r, Number(distanceFromFlat) || 0));
  return r - Math.sqrt(Math.max(0, r * r - (r - s) * (r - s)));
}

export function calculateThermoformStepRadii(options, stepHeight, isFrame) {
  const op = options || {};
  const height = Math.max(0, Number(stepHeight) || 0);
  const upperRadius = op.borde === 'recto' ? 0 : Math.max(0, Number(op.medida) || 0);
  let upper = upperRadius;
  let lower = isFrame
    ? Math.max(0, Number(op.curvaBase) || 0)
    : op.borde === 'redondeado' ? upperRadius : 0;
  const combined = upper + lower;
  const reduced = combined > height + 1e-9;
  if (reduced && combined > 0) {
    const scale = height / combined;
    upper *= scale;
    lower *= scale;
  }
  return { arriba: upper, abajo: lower, reducido: reduced };
}

/**
 * Describes a wall that transitions from the drawing boundary to an outer expansion ring.
 * `distanceAt(z)` is the radial offset from the drawing boundary at height z.
 */
export function createExpansionWallProfile(width, height, options) {
  const W = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const op = options || {};
  if (!(W > 0) || !(h > 0)) {
    return { distanceAt: () => 0, samples: [0, h], maxChord: 0, consumed: 0 };
  }

  const diagonal = Math.hypot(W, h);
  const maximumSamples = boundedSamples(op.muestrasMax, 3, 32);
  const arcStep = positive(op.arco, 0.2);
  const sampleCount = (length) => Math.max(3, Math.min(maximumSamples, Math.ceil(length / arcStep)));
  const straightOffset = (z) => (W * (h - Math.max(0, Math.min(h, z)))) / h;
  const halfAngleTangent = Math.tan(Math.atan2(h, W) / 2);
  let radius = op.borde === 'redondeado' ? Math.max(0, Number(op.medida) || 0) : 0;
  if (halfAngleTangent > 1e-12) radius = Math.min(radius, (0.95 * diagonal) / halfAngleTangent);

  if (radius < 1e-3) {
    const count = sampleCount(diagonal);
    const samples = Array.from({ length: count + 1 }, (_, index) => (h * index) / count);
    return {
      distanceAt: straightOffset,
      samples,
      maxChord: diagonal / count,
      consumed: 0,
    };
  }

  const tangentDistance = radius * halfAngleTangent;
  const centreX = -tangentDistance;
  const centreZ = h - radius;
  const tangentX = (tangentDistance * W) / diagonal;
  const tangentZ = h - (tangentDistance * h) / diagonal;
  const startAngle = Math.atan2(tangentZ - centreZ, tangentX - centreX);
  const curveSamples = sampleCount(((Math.PI / 2 - startAngle) * radius));
  const lineSamples = sampleCount(diagonal);
  const distanceAt = (z) => {
    const clampedZ = Math.max(0, Math.min(h, z));
    if (clampedZ >= tangentZ) {
      return centreX + Math.sqrt(Math.max(0, radius * radius - (clampedZ - centreZ) ** 2));
    }
    return straightOffset(clampedZ);
  };

  const samples = [];
  for (let index = 0; index <= curveSamples; index += 1) {
    const angle = startAngle + ((Math.PI / 2 - startAngle) * index) / curveSamples;
    samples.push(centreZ + radius * Math.sin(angle));
  }
  for (let index = 0; index <= lineSamples; index += 1) samples.push((tangentZ * index) / lineSamples);

  const curveChord = 2 * radius * Math.sin((Math.PI / 2 - startAngle) / (2 * curveSamples));
  return {
    distanceAt,
    samples,
    maxChord: Math.max(curveChord, diagonal / lineSamples),
    consumed: tangentDistance,
  };
}

export function sampleThermoformLevelCuts(levels, steps, wallProfiles, options) {
  const op = options || {};
  const maximum = levels[levels.length - 1] || 0;
  const cuts = [0, ...levels];
  const fixed = new Set(cuts.map((value) => Number(value.toFixed(6))));
  const maximumSamples = boundedSamples(op.muestrasMax, 3, 32);
  const arcStep = positive(op.arco, 0.2);
  const quarterSamples = (radius) => Math.max(3, Math.min(maximumSamples, Math.ceil((Math.PI / 2) * radius / arcStep)));
  let largestChord = 0;

  for (const profile of wallProfiles.values()) {
    cuts.push(...profile.samples);
    largestChord = Math.max(largestChord, profile.maxChord);
  }

  for (const step of steps) {
    if (step.arriba > 1e-5) {
      const count = quarterSamples(step.arriba);
      for (let index = 0; index <= count; index += 1) {
        const fraction = index / count;
        const shaped = op.borde === 'rampa' ? fraction : Math.sin((fraction * Math.PI) / 2);
        cuts.push(levels[step.i] - step.arriba + step.arriba * shaped);
      }
      largestChord = Math.max(
        largestChord,
        op.borde === 'rampa'
          ? (step.arriba * Math.SQRT2) / count
          : 2 * step.arriba * Math.sin(Math.PI / 4 / count),
      );
    }
    if (step.abajo > 1e-5) {
      const count = quarterSamples(step.abajo);
      for (let index = 0; index <= count; index += 1) {
        cuts.push(levels[step.j] + step.abajo * (1 - Math.sin(((index / count) * Math.PI) / 2)));
      }
      largestChord = Math.max(largestChord, 2 * step.abajo * Math.sin(Math.PI / 4 / count));
    }
  }

  cuts.sort((a, b) => a - b);
  const result = [];
  for (let cut of cuts) {
    if (!Number.isFinite(cut) || cut < -1e-9 || cut > maximum + 1e-9) continue;
    cut = Math.max(0, Math.min(maximum, cut));
    const isFixed = fixed.has(Number(cut.toFixed(6)));
    if (result.length === 0) {
      result.push(cut);
      continue;
    }
    const last = result[result.length - 1];
    if (cut - last >= LEVEL_EPSILON_Z) {
      result.push(cut);
    } else if (isFixed && cut > last) {
      if (fixed.has(Number(last.toFixed(6)))) result.push(cut);
      else result[result.length - 1] = cut;
    }
  }

  return { heights: result, maxChord: largestChord };
}
