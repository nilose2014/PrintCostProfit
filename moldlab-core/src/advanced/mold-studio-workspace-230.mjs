/**
 * MoldLab Core 2.3.0 — native Mold Studio workspace project builder.
 * Owns geometry for rigid tooling, open trays and silicone casting boxes.
 * Inputs are original solids or validated STL meshes; no legacy application is used.
 */
import { describeSolid } from '../geometry/manifold-runtime.mjs';
import { buildAutoThermoformingMold210 } from './mold-studio-210.mjs';
import { buildScrewBoss, buildHingeAssembly } from '../hardware/parametric-components.mjs';

const finite = (value, name, min, max = 5000, unit = 'mm') => {
  const number = Number(value);
  const suffix = unit ? ` ${unit}` : '';
  if (!Number.isFinite(number) || number < min || number > max) throw new RangeError(`${name} must be between ${min} and ${max}${suffix}.`);
  return number;
};
const integer = (value, name, min, max) => {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number < min || number > max) throw new RangeError(`${name} must be an integer between ${min} and ${max}.`);
  return number;
};
const safeId = (value, fallback) => String(value || fallback).normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || fallback;

function box(runtime, x, y, z, center) {
  const solid = runtime.Manifold.cube([x, y, z], true).translate(center);
  if (solid.status() !== 'NoError' || solid.isEmpty()) { solid.delete(); throw new Error('Box primitive generated invalid geometry.'); }
  return solid;
}
function unionOwned(runtime, solids) {
  const result = runtime.Manifold.union(solids);
  if (result.status() !== 'NoError' || result.isEmpty()) { result.delete(); throw new Error('Boolean union failed in Mold Studio.'); }
  return result;
}
function subtractOwned(a, b) {
  const result = a.subtract(b);
  if (result.status() !== 'NoError' || result.isEmpty()) { result.delete(); throw new Error('Boolean subtraction failed in Mold Studio.'); }
  return result;
}

/**
 * Size the rear mouth so the end-caps cannot pinch a printed sliding-lid runner.
 * A nominal 0.25–0.35 mm gap was too tight at the two rear corners after FDM
 * line-width and dimensional tolerances. Keep a small structural corner web,
 * but provide at least 0.9 mm clearance beyond the complete runner envelope.
 */
export function resolveSlidingRearEntryGeometry({ width, wall, runnerOuter, clearance }) {
  const boxWidth = finite(width, 'Sliding box width', 20, 600);
  const wallThickness = finite(wall, 'Sliding box wall', 1, 30);
  const runnerEdge = finite(runnerOuter, 'Sliding runner outer edge', 0.1, boxWidth / 2);
  const lidClearance = finite(clearance, 'Sliding lid clearance', 0.05, 2);
  const requiredClearanceMm = Math.max(0.9, lidClearance * 2);
  const minimumCornerWebMm = Math.max(0.55, wallThickness * 0.2);
  const maximumEntryHalfWidthMm = boxWidth / 2 - minimumCornerWebMm;
  const entryHalfWidthMm = Math.min(maximumEntryHalfWidthMm, runnerEdge + requiredClearanceMm);
  const actualClearanceMm = entryHalfWidthMm - runnerEdge;
  if (actualClearanceMm + 1e-6 < requiredClearanceMm) {
    throw new RangeError('La pared no permite una entrada trasera con holgura suficiente para la tapa deslizante. Aumenta el espesor de pared o reduce la holgura de tapa.');
  }
  return {
    halfWidthMm: entryHalfWidthMm,
    runnerOuterMm: runnerEdge,
    clearanceMm: actualClearanceMm,
    requiredClearanceMm,
    remainingCornerWebMm: boxWidth / 2 - entryHalfWidthMm,
  };
}

/** Parse binary or ASCII STL into a closed Manifold solid. The input file is never mutated. */
export function importMoldStudioStl(runtime, sourceBytes) {
  const bytes = sourceBytes instanceof Uint8Array ? sourceBytes : new Uint8Array(sourceBytes || 0);
  if (bytes.byteLength < 84) throw new TypeError('El archivo STL está incompleto o es demasiado pequeño.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declared = view.getUint32(80, true);
  const binaryExpected = 84 + declared * 50;
  const isBinary = declared > 0 && binaryExpected === bytes.byteLength;
  const points = [];
  if (isBinary) {
    for (let offset = 84; offset < bytes.byteLength; offset += 50) {
      for (let vertex = 0; vertex < 3; vertex += 1) {
        const start = offset + 12 + vertex * 12;
        points.push([view.getFloat32(start, true), view.getFloat32(start + 4, true), view.getFloat32(start + 8, true)]);
      }
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const regex = /\bvertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/gi;
    for (const match of text.matchAll(regex)) points.push([Number(match[1]), Number(match[2]), Number(match[3])]);
  }
  if (!points.length || points.length % 3 !== 0 || points.some((point) => point.some((v) => !Number.isFinite(v)))) {
    throw new TypeError('El archivo STL no contiene una malla de triángulos válida.');
  }
  const vertexMap = new Map(), vertices = [], triangles = [];
  for (const point of points) {
    const key = point.map((v) => Math.round(v * 1e5)).join(':');
    let index = vertexMap.get(key);
    if (index === undefined) {
      index = vertices.length / 3;
      vertexMap.set(key, index);
      vertices.push(...point);
    }
    triangles.push(index);
  }
  const mesh = new runtime.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(vertices),
    triVerts: Uint32Array.from(triangles),
  });
  let solid;
  try { solid = runtime.Manifold.ofMesh(mesh); }
  catch (error) { throw new Error('El STL debe ser una malla cerrada, orientada de forma coherente y manifold.', { cause: error }); }
  if (solid.status() !== 'NoError' || solid.isEmpty() || !(solid.volume() > 0)) {
    solid.delete();
    throw new Error('El STL no es un sólido cerrado y orientado de forma coherente. Repara la malla antes de usarla en Estudio de moldes.');
  }
  return solid;
}

function makeSource(runtime, settings, importedSolid = null) {
  if (importedSolid) return importedSolid.clone();
  const shape = settings.sourceShape ?? 'box';
  const width = finite(settings.sourceWidthMm ?? settings.widthMm ?? 40, 'Source width', 2, 500);
  const depth = finite(settings.sourceDepthMm ?? settings.depthMm ?? 40, 'Source depth', 2, 500);
  const height = finite(settings.sourceHeightMm ?? 20, 'Source height', 1, 300);
  if (shape === 'cylinder') {
    const radius = Math.min(width, depth) / 2;
    return runtime.Manifold.cylinder(height, radius, radius, 96).translate([0, 0, height / 2]);
  }
  if (shape === 'tapered') {
    const lower = Math.min(width, depth) / 2;
    const upper = lower * finite(settings.sourceTopScale ?? 0.82, 'Top scale', 0.25, 1.5, '');
    return runtime.Manifold.cylinder(height, lower, upper, 96).translate([0, 0, height / 2]);
  }
  return box(runtime, width, depth, height, [0, 0, height / 2]);
}

function buildOpenContainer(runtime, settings, { addLid = true, dividers = true } = {}) {
  const width = finite(settings.widthMm ?? 100, 'Width', 20, 600);
  const depth = finite(settings.depthMm ?? 80, 'Depth', 20, 600);
  const height = finite(settings.heightMm ?? 30, 'Height', 5, 300);
  const wall = finite(settings.wallMm ?? 2.4, 'Wall', 1, 30);
  const base = finite(settings.baseMm ?? 2.4, 'Base', 1, 30);
  const clearance = finite(settings.clearanceMm ?? 0.3, 'Lid clearance', 0.05, 2);
  const closureStyle = String(settings.closureStyle || 'friction');
  const supportedClosures = new Set(['friction', 'snap-fit', 'screws', 'hinged', 'sliding']);
  if (!supportedClosures.has(closureStyle)) throw new RangeError(`Unknown Mold Studio closure: ${closureStyle}`);
  if (width <= wall * 2 + 5 || depth <= wall * 2 + 5 || height <= base + 3) throw new RangeError('Container dimensions leave no usable inner cavity.');

  const outer = box(runtime, width, depth, height, [0, 0, height / 2]);
  const innerHeight = height - base + 0.4;
  const cavity = box(runtime, width - wall * 2, depth - wall * 2, innerHeight, [0, 0, base + innerHeight / 2 - 0.2]);
  let body = subtractOwned(outer, cavity);
  outer.delete(); cavity.delete();
  const accessorySolids = [];
  try {
    const closureParts = [];
    const screwDiameter = finite(settings.closureScrewDiameterMm ?? settings.screwDiameterMm ?? 3.2, 'Screw diameter', 1, 5);
    const lidThickness = finite(settings.lidThicknessMm ?? 2.4, 'Lid thickness', 1, 20);

    // Snap-fit closure: four shallow internal relief pockets receive matching lugs
    // on the lid's inner skirt. The relief leaves a printable retaining shoulder.
    if (closureStyle === 'snap-fit') {
      const notchDepth = Math.min(1.05, Math.max(0.65, wall * 0.42));
      const notchHeight = Math.min(1.55, Math.max(0.8, wall * 0.65));
      const notchLength = Math.min(10, Math.max(7, Math.min(width, depth) * 0.12));
      const innerX = width / 2 - wall, innerY = depth / 2 - wall;
      const notchZ = height - notchHeight / 2 - 0.72;
      const cutters = [];
      for (const sign of [-1, 1]) {
        cutters.push(box(runtime, notchDepth, notchLength, notchHeight, [sign * (innerX + notchDepth / 2 - 0.03), 0, notchZ]));
        cutters.push(box(runtime, notchLength, notchDepth, notchHeight, [0, sign * (innerY + notchDepth / 2 - 0.03), notchZ]));
      }
      let cutterUnion = null;
      try {
        cutterUnion = unionOwned(runtime, cutters);
        const relieved = subtractOwned(body, cutterUnion);
        body.delete(); body = relieved;
      } finally {
        cutterUnion?.delete();
        for (const cutter of cutters) try { cutter.delete(); } catch { /* consumed by union */ }
      }
    }

    // Sliding closure: recessed side tracks receive runners that are physically
    // joined to the lid panel. The panel sits flush with the rim; the rails remain
    // inside the wall grooves with a controlled running clearance.
    const slidingTrack = closureStyle === 'sliding' ? (() => {
      const grooveDepth = Math.min(1.4, Math.max(0.45, wall * 0.46));
      const grooveHeight = Math.min(2.2, Math.max(0.6, Math.min(lidThickness - 0.25, wall * 0.72)));
      const innerX = width / 2 - wall;
      const panelZ = height - lidThickness / 2;
      const trackLength = depth - 2 * wall - 0.4;
      // The runners sit partly inside the side walls. The rear entry must clear
      // their complete swept envelope, not just the central lid panel. The old
      // central-only relief left two small corner tabs in the runner path.
      const panelHalfWidth = innerX - 0.35;
      const runnerInner = panelHalfWidth - 0.08;
      const runnerOuter = innerX + grooveDepth - 0.25;
      const rearEntry = resolveSlidingRearEntryGeometry({ width, wall, runnerOuter, clearance });
      const rearEntryHalfWidth = rearEntry.halfWidthMm;
      if (rearEntryHalfWidth <= panelHalfWidth) throw new RangeError('No queda espacio suficiente para abrir la entrada trasera de los carriles deslizantes.');
      const cutters = [
        box(runtime, grooveDepth, trackLength, grooveHeight, [innerX + grooveDepth / 2 - 0.04, 0, panelZ]),
        box(runtime, grooveDepth, trackLength, grooveHeight, [-innerX - grooveDepth / 2 + 0.04, 0, panelZ]),
        // Open the panel and both runner paths through the upper rear wall.
        // Keep the outside wall skins and the full lower rear stop intact.
        box(runtime, rearEntryHalfWidth * 2, wall + 1.0, lidThickness + 0.25,
          [0, depth / 2 - wall / 2, height - lidThickness / 2 + 0.125]),
        // Seat the full-length panel into a matching shallow front-wall relief.
        // The lower front wall remains intact as a structural stop; only the
        // upper band occupied by the lid is cleared from the panel footprint.
        box(runtime, rearEntryHalfWidth * 2, wall + 1.0, lidThickness + 0.25,
          [0, -depth / 2 + wall / 2, height - lidThickness / 2 + 0.125]),
      ];
      let cutterUnion = null;
      try {
        cutterUnion = unionOwned(runtime, cutters);
        const channelled = subtractOwned(body, cutterUnion);
        body.delete(); body = channelled;
      } finally {
        cutterUnion?.delete();
        for (const cutter of cutters) try { cutter.delete(); } catch { /* consumed by union */ }
      }
      return { grooveDepth, grooveHeight, innerX, panelZ, trackLength, lidPanelLengthMm: depth, runnerTrackLengthMm: trackLength - 0.4, rearEntryHalfWidth, runnerInner, runnerOuter, rearEntryClearanceMm: rearEntry.clearanceMm, requiredRearEntryClearanceMm: rearEntry.requiredClearanceMm, remainingRearCornerWebMm: rearEntry.remainingCornerWebMm };
    })() : null;

    // Screw closure: four female pilot bosses are fused into the inner corners.
    const screwMounts = [];
    if (closureStyle === 'screws') {
      const bossDiameter = Math.min(8, Math.max(6, wall * 2.25));
      const bossHeight = Math.min(7, height - base - 0.6);
      const x = width / 2 - wall - bossDiameter * 0.34;
      const y = depth / 2 - wall - bossDiameter * 0.34;
      for (const px of [-x, x]) for (const py of [-y, y]) {
        const boss = buildScrewBoss(runtime, { outerDiameter: bossDiameter, height: bossHeight, screwDiameter, countersink: 0.25 }).solid;
        screwMounts.push(boss.translate([px, py, height - bossHeight]));
        boss.delete();
      }
      const reinforced = unionOwned(runtime, [body, ...screwMounts]);
      body.delete();
      for (const boss of screwMounts) try { boss.delete(); } catch { /* consumed by union */ }
      screwMounts.length = 0;
      body = reinforced;
    }

    if (dividers) {
      const xCount = integer(settings.dividersX ?? 0, 'X dividers', 0, 12);
      const yCount = integer(settings.dividersY ?? 0, 'Y dividers', 0, 12);
      const walls = [];
      const innerX = width - wall * 2, innerY = depth - wall * 2;
      // A sliding lid occupies the top band of the box. Compartments in a
      // lidded tray must stop below the lid underside or they become physical
      // crossbars that prevent the panel from entering and moving along the rails.
      const dividerTopZ = closureStyle === 'sliding' && settings.includeLid !== false
        ? height - lidThickness - clearance
        : height;
      const wallHeight = dividerTopZ - base;
      if (wallHeight <= 1) throw new RangeError('La tapa deslizante deja una altura insuficiente para las divisiones interiores.');
      for (let index = 1; index <= xCount; index += 1) {
        const x = -innerX / 2 + innerX * index / (xCount + 1);
        walls.push(box(runtime, wall, innerY, wallHeight, [x, 0, base + wallHeight / 2]));
      }
      for (let index = 1; index <= yCount; index += 1) {
        const y = -innerY / 2 + innerY * index / (yCount + 1);
        walls.push(box(runtime, innerX, wall, wallHeight, [0, y, base + wallHeight / 2]));
      }
      if (walls.length) {
        try {
          const merged = unionOwned(runtime, [body, ...walls]);
          body.delete(); body = merged;
        } finally {
          for (const item of walls) try { item.delete(); } catch { /* best effort */ }
        }
      }
    }

    const parts = [{ id: 'container-body', name: settings.kind === 'silicone-box' ? 'Caja de molde · cuerpo' : 'Bandeja · cuerpo', color: '#789B8B', solid: body }];
    if (addLid && settings.includeLid !== false) {
      let lidPlate;
      let lidParts = [];
      let lid;
      if (closureStyle === 'sliding') {
        const { grooveDepth, grooveHeight, innerX, panelZ, trackLength } = slidingTrack;
        const panelHalfWidth = innerX - 0.35;
        // The cover panel must span the complete outside length of the box.
        // Only the underside runners are shortened to stay inside the recessed tracks.
        const panelDepth = depth;
        const runnerDepth = trackLength - 0.4;
        const runnerInner = panelHalfWidth - 0.08;
        const runnerOuter = innerX + grooveDepth - 0.25;
        const actualRunnerWidth = runnerOuter - runnerInner;
        if (actualRunnerWidth <= 0.5) throw new RangeError('Las paredes son demasiado finas para formar carriles de tapa deslizante.');
        const runnerX = (runnerInner + runnerOuter) / 2;
        const runnerThickness = Math.max(0.45, grooveHeight - 0.35);
        const panelCenterY = 0; // the finished cover is flush with both outside ends of the box
        lidPlate = box(runtime, panelHalfWidth * 2, panelDepth, lidThickness, [0, panelCenterY, panelZ]);
        lidParts.push(lidPlate);
        lidParts.push(box(runtime, actualRunnerWidth, runnerDepth, runnerThickness, [runnerX, panelCenterY, panelZ]));
        lidParts.push(box(runtime, actualRunnerWidth, runnerDepth, runnerThickness, [-runnerX, panelCenterY, panelZ]));
        lid = unionOwned(runtime, lidParts);
        for (const item of lidParts) try { item.delete(); } catch { /* consumed by union */ }
        lidParts = [];
      } else {
        lidPlate = box(runtime, width, depth, lidThickness, [0, 0, height + lidThickness / 2]);
        lidParts.push(lidPlate);
        const usesInnerSkirt = closureStyle === 'friction' || closureStyle === 'snap-fit' || closureStyle === 'hinged';
        const lipOuterW = width - 2 * wall - 2 * clearance;
        const lipOuterD = depth - 2 * wall - 2 * clearance;
        const lipWall = Math.max(1, wall * 0.7);
        if (usesInnerSkirt && lipOuterW > lipWall * 2 && lipOuterD > lipWall * 2) {
          const lipOuter = box(runtime, lipOuterW, lipOuterD, wall, [0, 0, height - wall / 2]);
          const lipInner = box(runtime, lipOuterW - lipWall * 2, lipOuterD - lipWall * 2, wall + 0.4, [0, 0, height - wall / 2]);
          let lip;
          try { lip = subtractOwned(lipOuter, lipInner); }
          finally { lipOuter.delete(); lipInner.delete(); }
          lidParts.push(lip);
          if (closureStyle === 'snap-fit') {
            const notchDepth = Math.min(1.05, Math.max(0.65, wall * 0.42));
            const notchHeight = Math.min(1.55, Math.max(0.8, wall * 0.65));
            const notchLength = Math.min(10, Math.max(7, Math.min(width, depth) * 0.12));
            const tabRadial = clearance + notchDepth + 0.08;
            const tabHeight = notchHeight * 0.72;
            const tabZ = height - notchHeight / 2 - 0.72;
            const tabX = lipOuterW / 2 + tabRadial / 2 - 0.14;
            const tabY = lipOuterD / 2 + tabRadial / 2 - 0.14;
            for (const sign of [-1, 1]) {
              lidParts.push(box(runtime, tabRadial, notchLength * 0.84, tabHeight, [sign * tabX, 0, tabZ]));
              lidParts.push(box(runtime, notchLength * 0.84, tabRadial, tabHeight, [0, sign * tabY, tabZ]));
            }
          }
        }
        lid = unionOwned(runtime, lidParts);
        for (const item of lidParts) try { item.delete(); } catch { /* consumed by union */ }
        lidParts = [];
      }

      // Counter-bored clearance holes align with the four fused screw bosses.
      if (closureStyle === 'screws') {
        const bossDiameter = Math.min(8, Math.max(6, wall * 2.25));
        const x = width / 2 - wall - bossDiameter * 0.34;
        const y = depth / 2 - wall - bossDiameter * 0.34;
        const cutters = [];
        const clearanceDiameter = screwDiameter + 0.35;
        for (const px of [-x, x]) for (const py of [-y, y]) {
          cutters.push(runtime.Manifold.cylinder(lidThickness + 0.6, clearanceDiameter / 2, clearanceDiameter / 2, 48).translate([px, py, height - 0.3]));
          cutters.push(runtime.Manifold.cylinder(1.15, Math.min(3.2, bossDiameter * 0.42), Math.min(3.2, bossDiameter * 0.42), 48).translate([px, py, height + lidThickness - 1.15]));
        }
        let cutterUnion = null;
        try {
          cutterUnion = unionOwned(runtime, cutters);
          const drilled = subtractOwned(lid, cutterUnion);
          lid.delete(); lid = drilled;
        } finally {
          cutterUnion?.delete();
          for (const cutter of cutters) try { cutter.delete(); } catch { /* consumed by union */ }
        }
      }

      // Integrated hinge: the alternating knuckles are fused into the body and lid
      // through separate mounting arms. The arms occupy different X segments and
      // different quadrants, so neither half blocks the pin bore or the lid travel.
      if (closureStyle === 'hinged') {
        const hingeLength = Math.min(width * 0.42, finite(settings.hingeLengthMm ?? 32, 'Hinge length', 8, 200));
        const hingeDiameter = finite(settings.hingeDiameterMm ?? 8, 'Hinge diameter', 4, 30);
        const hingePinDiameter = finite(settings.hingePinDiameterMm ?? 3, 'Pin diameter', 1, hingeDiameter - 1);
        const hingeClearance = 0.25;
        const hinge = buildHingeAssembly(runtime, {
          axisLength: hingeLength, outerDiameter: hingeDiameter, pinDiameter: hingePinDiameter,
          clearance: hingeClearance, knuckleCount: 5, gap: 0.25,
        });
        const placed = [];
        const bodyMounts = [];
        const lidMounts = [];
        try {
          const radius = hingeDiameter / 2;
          const boreRadius = hingePinDiameter / 2 + hingeClearance;
          const safeRadial = boreRadius + 0.45;
          const armDepth = radius - safeRadial;
          if (armDepth < 0.35) throw new RangeError('El diámetro de pasador deja demasiado poco material para integrar la bisagra.');
          const axisY = depth / 2 + radius;
          const axisZ = height + radius;
          const placedSideA = hinge.sideA.rotate([0, 0, 90]).translate([0, axisY, axisZ]);
          const placedSideB = hinge.sideB.rotate([0, 0, 90]).translate([0, axisY, axisZ]);
          const placedPin = hinge.pin.rotate([0, 0, 90]).translate([0, axisY, axisZ]);
          placed.push(placedSideA, placedSideB, placedPin);
          const segmentLength = hinge.metadata.knuckleLengthMm;
          const gap = hinge.metadata.gapMm;
          for (let index = 0; index < 5; index += 1) {
            const yStart = -hingeLength / 2 + index * (segmentLength + gap);
            const xCenter = -(yStart + segmentLength / 2);
            const tabLength = Math.max(1, segmentLength - 0.18);
            if (index % 2 === 0) {
              // Body leaf: a rear vertical arm reaches the lower/back quadrant;
              // its small foot overlaps the rear wall only below the lid plane.
              bodyMounts.push(box(runtime, tabLength, armDepth, radius + 2,
                [xCenter, depth / 2 + armDepth / 2, height + (radius - 2) / 2]));
              bodyMounts.push(box(runtime, tabLength, 0.5, 2,
                [xCenter, depth / 2, height - 1]));
            } else {
              // Lid leaf: a raised rear arm overlaps the lid's top edge and enters
              // the upper/back barrel wall, safely outside the pin bore.
              const armHeight = Math.max(1.2, Math.min(2.4, lidThickness * 0.7));
              lidMounts.push(box(runtime, tabLength, armDepth + 0.3, armHeight + 0.15,
                [xCenter, depth / 2 + (armDepth - 0.3) / 2, height + lidThickness + (armHeight - 0.15) / 2]));
            }
          }
          const integratedBody = unionOwned(runtime, [body, placedSideA, ...bodyMounts]);
          body.delete(); body = integratedBody; parts[0].solid = body;
          const integratedLid = unionOwned(runtime, [lid, placedSideB, ...lidMounts]);
          lid.delete(); lid = integratedLid;
          parts.push({ id: 'closure-hinge-pin', name: 'Bisagra integrada · pasador', color: '#D4B56E', solid: placedPin });
          placed.splice(placed.indexOf(placedPin), 1); // transfer the pin to the returned project parts
          // The two placed knuckle halves are now part of body/lid and may be released.
        } finally {
          for (const item of [...bodyMounts, ...lidMounts, ...placed]) try { item.delete(); } catch { /* best effort */ }
          hinge.dispose();
        }
      }
      const lidName = closureStyle === 'sliding' ? 'Tapa deslizante' : closureStyle === 'hinged' ? 'Tapa abatible' : closureStyle === 'snap-fit' ? 'Tapa con pestañas' : closureStyle === 'screws' ? 'Tapa atornillada' : 'Tapa de encaje';
      parts.push({ id: 'container-lid', name: `${settings.kind === 'silicone-box' ? 'Caja de molde' : 'Bandeja'} · ${lidName}`, color: '#C6A36B', solid: lid });
    }
    return {
      parts, body,
      settings: { widthMm: width, depthMm: depth, heightMm: height, wallMm: wall, baseMm: base, clearanceMm: clearance, closureStyle },
      slidingTrack: slidingTrack ? {
        rearEntryClearanceMm: slidingTrack.rearEntryClearanceMm,
        requiredRearEntryClearanceMm: slidingTrack.requiredRearEntryClearanceMm,
        remainingRearCornerWebMm: slidingTrack.remainingRearCornerWebMm,
        lidPanelLengthMm: slidingTrack.lidPanelLengthMm,
        runnerTrackLengthMm: slidingTrack.runnerTrackLengthMm,
      } : null,
    };
  } catch (error) {
    try { body.delete(); } catch { /* best effort */ }
    for (const item of accessorySolids) try { item.delete(); } catch { /* best effort */ }
    throw error;
  }
}

function addAccessories(runtime, parts, settings, dimensions) {
  const accessory = settings.accessory ?? 'none';
  const created = [];
  try {
    if (accessory === 'screw-bosses') {
      const bossOptions = {
        outerDiameter: finite(settings.bossDiameterMm ?? 10, 'Boss diameter', 4, 30),
        height: finite(settings.bossHeightMm ?? 8, 'Boss height', 2, 30),
        screwDiameter: finite(settings.screwDiameterMm ?? 3.2, 'Screw diameter', 1, 12),
      };
      const prototype = buildScrewBoss(runtime, bossOptions).solid;
      try {
        const offsetX = Math.max(bossOptions.outerDiameter, dimensions.widthMm / 2 - bossOptions.outerDiameter);
        const offsetY = Math.max(bossOptions.outerDiameter, dimensions.depthMm / 2 - bossOptions.outerDiameter);
        for (const [index, [x, y]] of [[-offsetX, -offsetY], [offsetX, -offsetY], [offsetX, offsetY], [-offsetX, offsetY]].entries()) {
          const solid = prototype.translate([x, y, dimensions.baseMm]);
          created.push(solid);
          parts.push({ id: `accessory-screw-boss-${index + 1}`, name: `Soporte de tornillo ${index + 1}`, color: '#D5B06C', solid });
        }
      } finally { prototype.delete(); }
    } else if (accessory === 'hinge') {
      const length = Math.min(dimensions.widthMm * 0.45, finite(settings.hingeLengthMm ?? 28, 'Hinge length', 8, 200));
      const hinge = buildHingeAssembly(runtime, { axisLength: length, outerDiameter: settings.hingeDiameterMm ?? 8, pinDiameter: settings.hingePinDiameterMm ?? 3, clearance: settings.hingeClearanceMm ?? 0.25, knuckleCount: 5, gap: 0.25 });
      const placement = [0, dimensions.depthMm / 2 + 3.5, dimensions.heightMm];
      for (const [id, name, solid, color] of [
        ['hinge-side-a', 'Bisagra · lado A', hinge.sideA, '#889DAF'],
        ['hinge-side-b', 'Bisagra · lado B', hinge.sideB, '#AAB8C6'],
        ['hinge-pin', 'Bisagra · pasador', hinge.pin, '#D4B56E'],
      ]) {
        const placed = solid.translate(placement); created.push(placed); parts.push({ id, name, color, solid: placed });
      }
      hinge.dispose();
    } else if (accessory === 'locator-pins') {
      const diameter = finite(settings.pinDiameterMm ?? 5, 'Pin diameter', 1.5, 20);
      const height = finite(settings.pinHeightMm ?? 6, 'Pin height', 1, 30);
      const radius = diameter / 2;
      const x = dimensions.widthMm / 2 - Math.max(radius + 2, dimensions.wallMm);
      const y = dimensions.depthMm / 2 - Math.max(radius + 2, dimensions.wallMm);
      for (const [index, [px, py]] of [[-x, -y], [x, -y], [x, y], [-x, y]].entries()) {
        const solid = runtime.Manifold.cylinder(height, radius, radius, 48).translate([px, py, dimensions.heightMm]);
        created.push(solid); parts.push({ id: `locator-pin-${index + 1}`, name: `Pasador ${index + 1}`, color: '#D4B56E', solid });
      }
    } else if (accessory !== 'none') {
      throw new RangeError(`Unknown Mold Studio accessory: ${accessory}`);
    }
    return created;
  } catch (error) {
    for (const solid of created) try { solid.delete(); } catch { /* best effort */ }
    throw error;
  }
}

/** Generate a complete project. Returned solids belong to the caller until dispose(). */
export function buildMoldStudioWorkspaceProject(runtime, settings = {}, { importedSolid = null } = {}) {
  const kind = settings.kind ?? 'rigid-mould';
  const name = String(settings.name || 'Nuevo estudio de moldes').slice(0, 120);
  const parts = [], owned = [];
  let automatic = null;
  try {
    let dimensions;
    let analysis = {};
    let warnings = [];
    if (kind === 'rigid-mould') {
      const source = makeSource(runtime, settings, importedSolid);
      owned.push(source);
      automatic = buildAutoThermoformingMold210(runtime, source, {
        designName: name,
        wallMm: finite(settings.wallMm ?? 12, 'Wall', 2, 40),
        baseMm: finite(settings.baseMm ?? 8, 'Base', 2, 40),
        clearanceMm: finite(settings.clearanceMm ?? 0.35, 'Clearance', 0, 3),
        pinDiameterMm: finite(settings.pinDiameterMm ?? 5, 'Pin diameter', 1, 15),
        pinHeightMm: finite(settings.pinHeightMm ?? 5, 'Pin height', 1, 20),
        ventDiameterMm: finite(settings.ventDiameterMm ?? 1.2, 'Vent diameter', 0.3, 4),
        channelDiameterMm: finite(settings.channelDiameterMm ?? 2.5, 'Channel diameter', 0.5, 8),
        channelSpacingMm: finite(settings.channelSpacingMm ?? 22, 'Channel spacing', 5, 100),
        portDiameterMm: finite(settings.portDiameterMm ?? 8, 'Vacuum port', 2, 30),
        screwHoleDiameterMm: finite(settings.screwHoleDiameterMm ?? 4.5, 'Screw hole', 2, 10),
        minimumDraftDegrees: finite(settings.minimumDraftDegrees ?? 3, 'Minimum draft', 0, 30, '°'),
        pullDirection: [0, 0, 1],
      });
      const built = automatic.baseMold.baseMold;
      for (const part of built.parts) parts.push({ id: part.id, name: part.name, color: part.id.includes('female') ? '#A96F66' : '#71998B', solid: part.solid });
      const sourceBounds = built.normalizedSource.boundsMm;
      dimensions = { widthMm: sourceBounds.max[0] - sourceBounds.min[0] + 2 * Number(settings.wallMm ?? 12), depthMm: sourceBounds.max[1] - sourceBounds.min[1] + 2 * Number(settings.wallMm ?? 12), heightMm: sourceBounds.max[2] - sourceBounds.min[2], wallMm: settings.wallMm ?? 12, baseMm: settings.baseMm ?? 8 };
      analysis = automatic.analysis;
      const warningTranslations = {
        'Clearance is approximated by scaling the source mesh.': 'La holgura se aproxima escalando la malla de origen; no es un offset superficial exacto.',
        'Vent placement is contour-aware but remains a geometric heuristic.': 'La posición de las ventilaciones se calcula a partir del contorno y es una aproximación geométrica.',
        'Four mounting holes and matching fastener bores are cut in both mold halves.': 'Se han generado cuatro orificios de montaje en las dos mitades del molde.',
        'Vent branches and port routing use 2D axis-aligned paths; flow balance is not simulated.': 'Las ramificaciones de ventilación y los canales usan recorridos 2D; no se simula el equilibrio del flujo.',
        'Vacuum flow, sealing, sheet draw, and structural strength are not simulated.': 'No se simulan el caudal de vacío, el sellado, el estirado de la lámina ni la resistencia estructural.',
        'Several candidate pull directions have similar heuristic scores; compare orientations manually.': 'Varias direcciones de desmoldeo tienen puntuaciones similares; compara las orientaciones manualmente.',
        'The best-ranked pull direction still has a high percentage of facets below the draft threshold.': 'La dirección mejor clasificada todavía contiene muchas caras por debajo del ángulo de salida configurado.',
        'Pull ranking uses mesh facet normals and does not replace section analysis or physical validation.': 'La clasificación de desmoldeo usa normales de la malla y no sustituye el análisis de secciones ni la validación física.',
      };
      warnings = [...(built.warnings ?? []).map((warning) => warningTranslations[warning] ?? warning), ...(automatic.analysis.notices210 ?? []).map((notice) => warningTranslations[notice.message] ?? notice.message)];
    } else if (kind === 'tray' || kind === 'silicone-box') {
      const generated = buildOpenContainer(runtime, { ...settings, kind }, { addLid: true, dividers: kind === 'tray' });
      parts.push(...generated.parts);
      dimensions = generated.settings;
      owned.push(...generated.parts.map((part) => part.solid));
      analysis = {
        type: kind, cavity: 'Open-top cavity with bottom and perimeter walls',
        dividersX: Number(settings.dividersX ?? 0), dividersY: Number(settings.dividersY ?? 0),
        ...(generated.slidingTrack ? { slidingTrack: generated.slidingTrack } : {}),
      };
      warnings = ['Comprueba holguras y orientación en el laminador antes de fabricar.'];
    } else {
      throw new RangeError(`Unknown Mold Studio project kind: ${kind}`);
    }
    const accessories = addAccessories(runtime, parts, { ...settings, accessory: ['hinged', 'screws'].includes(settings.closureStyle) ? 'none' : settings.accessory }, dimensions);
    owned.push(...accessories);
    const reports = parts.map((part) => ({ id: part.id, name: part.name, color: part.color, ...describeSolid(part.solid) }));
    if (reports.some((part) => part.status !== 'NoError' || !(part.volumeMm3 > 0))) throw new Error('Mold Studio generated one or more invalid parts.');
    const project = {
      schema: 'pcp-moldlab-workspace-project-2.3.0',
      version: '2.3.0', kind, name, settings: structuredClone(settings), dimensions,
      analysis, warnings, parts, reports,
      summary: { partCount: parts.length, triangles: reports.reduce((sum, p) => sum + p.triangles, 0), volumeMm3: reports.reduce((sum, p) => sum + p.volumeMm3, 0) },
      dispose() {
        for (const solid of owned.splice(0).reverse()) try { solid.delete(); } catch { /* idempotent best effort */ }
        automatic?.dispose(); automatic = null;
        this.parts = [];
      },
    };
    return project;
  } catch (error) {
    automatic?.dispose();
    for (const solid of owned.reverse()) try { solid.delete(); } catch { /* best effort */ }
    throw error;
  }
}

export function summariseMoldStudioWorkspaceProject(project) {
  if (project?.schema !== 'pcp-moldlab-workspace-project-2.3.0') throw new TypeError('A Mold Studio workspace project is required.');
  return {
    schema: project.schema, version: project.version, kind: project.kind, name: project.name,
    settings: project.settings, dimensions: project.dimensions, analysis: project.analysis,
    warnings: project.warnings, summary: project.summary, reports: project.reports,
  };
}
