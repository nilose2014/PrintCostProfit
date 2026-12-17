/**
 * Parametric solid-design operations for the MoldLab modelling workspace.
 * All dimensions are millimetres. Three.js and the Manifold runtime are injected
 * by the workspace so these operations remain independently testable.
 */
const AXES = Object.freeze(['x', 'y', 'z']);
const finite = (value, label, minimum = -Infinity, maximum = Infinity) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    throw new RangeError(`${label} must be finite and between ${minimum} and ${maximum}.`);
  }
  return number;
};


const PARAMETRIC_TEMPLATE_DEFAULTS = Object.freeze({
  'desk-gift-plaque': Object.freeze({ width: 110, depth: 32, height: 82, wall: 3, teeth: 16 }),
  'gear-rack': Object.freeze({ width: 90, depth: 14, height: 4, wall: 3, teeth: 18 }),
  'compartment-box': Object.freeze({ width: 100, depth: 80, height: 30, wall: 2.4, dividersX: 1, dividersY: 1, clearance: 0.3, lidThickness: 2.4 }),
  'stackable-tray': Object.freeze({ width: 110, depth: 80, height: 28, wall: 2.4 }),
  'lidded-box': Object.freeze({ width: 100, depth: 65, height: 30, wall: 3.2, floor: 2.8, clearance: 0.3, lidThickness: 3 }),
});

/** Returns a fresh set of usable starting dimensions for templates that need contextual defaults. */
export function getParametricTemplateDefaults(kind) {
  const defaults = PARAMETRIC_TEMPLATE_DEFAULTS[kind];
  return defaults ? { ...defaults } : null;
}

function roundedRectangle(THREE, width, depth, radius = 2) {
  const w = finite(width, 'width', 1, 2000), d = finite(depth, 'depth', 1, 2000);
  const r = Math.min(finite(radius, 'radius', 0, 1000), w / 2, d / 2);
  const x = -w / 2, y = -d / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r); shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d); shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function makeExtrudedShape(THREE, shape, height, bevel = 0) {
  const depth = finite(height, 'height', 0.2, 1000);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled: bevel > 0,
    bevelThickness: Math.min(bevel, depth / 3), bevelSize: Math.min(bevel, 1), bevelSegments: 2,
    curveSegments: 24,
  });
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

export function createPrimitiveGeometry(THREE, kind, options = {}) {
  if (!THREE) throw new TypeError('Three.js must be supplied.');
  const width = finite(options.width ?? 20, 'width', 0.2, 2000);
  const depth = finite(options.depth ?? 20, 'depth', 0.2, 2000);
  const height = finite(options.height ?? 10, 'height', 0.2, 2000);
  switch (kind) {
    case 'box': return new THREE.BoxGeometry(width, depth, height, 1, 1, 1);
    case 'sphere': {
      const geometry = new THREE.SphereGeometry(1, 40, 24);
      // A sphere primitive becomes an ellipsoid when its three physical axes differ.
      geometry.scale(width / 2, depth / 2, height / 2);
      return geometry;
    }
    case 'cylinder': {
      const geometry = new THREE.CylinderGeometry(1, 1, height, 48, 1, false);
      geometry.rotateX?.(Math.PI / 2); // CylinderGeometry is Y-up; the workspace uses Z-up.
      geometry.scale(width / 2, depth / 2, 1); // Elliptical cross-section, exact XYZ envelope.
      return geometry;
    }
    case 'cone': {
      const geometry = new THREE.ConeGeometry(1, height, 48, 1, false);
      geometry.rotateX?.(Math.PI / 2);
      geometry.scale(width / 2, depth / 2, 1); // Elliptical base, exact XYZ envelope.
      return geometry;
    }
    case 'torus': {
      const geometry = new THREE.TorusGeometry(1, 0.25, 16, 64);
      // Normalize the torus envelope to the three requested physical dimensions.
      geometry.scale(width / 2.5, depth / 2.5, height / 0.5);
      return geometry;
    }
    default: throw new RangeError(`Unsupported primitive: ${kind}`);
  }
}

function gearShape(THREE, { teeth = 12, moduleMm = 2, pressureAngleDeg = 20 } = {}) {
  const n = Math.floor(finite(teeth, 'teeth', 6, 120));
  const moduleSize = finite(moduleMm, 'moduleMm', 0.2, 20);
  finite(pressureAngleDeg, 'pressureAngleDeg', 10, 35);
  const pitch = n * moduleSize;
  const root = Math.max(1, pitch / 2 - 1.25 * moduleSize);
  const tip = pitch / 2 + moduleSize;
  const points = [];
  // Four-point tooth profile with a modest root land; manufacturing clearance
  // and a proper involute profile can be added as a later gear-specialist tool.
  for (let tooth = 0; tooth < n; tooth++) {
    const base = (tooth / n) * Math.PI * 2;
    for (const [radius, fraction] of [[root, 0], [root, 0.18], [tip, 0.3], [tip, 0.7], [root, 0.82], [root, 1]]) {
      const angle = base + (fraction / n) * Math.PI * 2;
      points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
  }
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => index ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  const bore = finite(moduleSize * 1.2, 'boreDiameter', 0.2, pitch * 0.6);
  const hole = new THREE.Path();
  hole.absarc(0, 0, bore / 2, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

export function createParametricTemplateGeometry(THREE, kind, options = {}) {
  if (!THREE) throw new TypeError('Three.js must be supplied.');
  const width = finite(options.width ?? 60, 'width', 5, 1000);
  const depth = finite(options.depth ?? 28, 'depth', 5, 1000);
  const height = finite(options.height ?? 3, 'height', 0.4, 200);
  if (kind === 'keychain' || kind === 'nameplate') {
    const shape = roundedRectangle(THREE, width, depth, options.cornerRadius ?? 3);
    const holeRadius = finite(options.holeDiameter ?? 5, 'holeDiameter', 0, Math.min(width, depth) / 2);
    if (kind === 'keychain' || options.addHole) {
      const hole = new THREE.Path();
      hole.absarc(-width / 2 + Math.max(7, holeRadius + 2), 0, holeRadius / 2, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    return makeExtrudedShape(THREE, shape, height, options.bevel ?? 0);
  }
  if (kind === 'desk-gift-plaque') {
    // One printable assembly: a broad rounded sign, a weighted foot and two rear braces.
    // The panel is intentionally blank in Core; the Workspace adds a separate raised
    // inscription mesh from the bundled DejaVu font so the message remains editable.
    const panelHeight = finite(options.height ?? 82, 'height', 35, 220);
    const panelThickness = finite(options.wall ?? 3, 'wall', 1.2, 8);
    const baseDepth = finite(options.baseDepth ?? depth, 'baseDepth', 18, 90);
    const baseHeight = finite(options.baseHeight ?? 7, 'baseHeight', 4, 18);
    const lean = finite(options.leanDeg ?? 7, 'leanDeg', 2, 18) * Math.PI / 180;
    const panelAngle = Math.PI / 2 - lean;
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(width + 10, baseDepth, baseHeight));
    base.name = 'Base de sobremesa';
    base.position.set(0, 0, baseHeight / 2);
    group.add(base);

    const panelShape = roundedRectangle(THREE, width, panelHeight, Math.min(7, panelHeight / 10, width / 10));
    const panel = new THREE.Mesh(makeExtrudedShape(THREE, panelShape, panelThickness, Math.min(0.45, panelThickness / 5)));
    panel.name = 'Placa frontal';
    panel.rotation.x = panelAngle;
    const panelZ = baseHeight + panelHeight * Math.cos(lean) / 2 - 0.6;
    panel.position.set(0, 0, panelZ);
    group.add(panel);

    const braceTopLocal = panelHeight * 0.28;
    const braceEndY = braceTopLocal * Math.sin(lean);
    const braceEndZ = baseHeight + braceTopLocal * Math.cos(lean) - 0.6;
    const braceStartY = baseDepth / 2 - 4;
    const braceStartZ = baseHeight - 0.8;
    const dy = braceEndY - braceStartY, dz = braceEndZ - braceStartZ;
    const braceLength = Math.hypot(dy, dz) + 2.4;
    const braceAngle = Math.atan2(-dy, dz);
    for (const [index, x] of [-1, 1].entries()) {
      const braceGeometry = new THREE.BoxGeometry(Math.max(4, width * 0.055), 4, braceLength);
      braceGeometry.rotateX(braceAngle);
      const brace = new THREE.Mesh(braceGeometry);
      brace.name = index === 0 ? 'Refuerzo trasero izquierdo' : 'Refuerzo trasero derecho';
      brace.position.set(x * width * 0.28, (braceStartY + braceEndY) / 2, (braceStartZ + braceEndZ) / 2);
      group.add(brace);
    }
    group.name = 'Placa de sobremesa para regalo';
    group.userData = { ...(group.userData || {}), template: kind, units: 'mm', panelWidth: width, panelHeight, panelThickness, baseDepth, baseHeight, panelAngle };
    return group;
  }
  if (kind === 'washer' || kind === 'spacer') {
    const outer = finite(options.outerDiameter ?? width, 'outerDiameter', 2, 1000) / 2;
    const inner = finite(options.innerDiameter ?? depth, 'innerDiameter', 0.2, outer * 1.8) / 2;
    if (inner >= outer) throw new RangeError('Inner diameter must be smaller than outer diameter.');
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, inner, 0, Math.PI * 2, true); shape.holes.push(hole);
    return makeExtrudedShape(THREE, shape, height);
  }
  if (kind === 'gear') return makeExtrudedShape(THREE, gearShape(THREE, options), height);
  if (kind === 'compartment-box') {
    const wall = finite(options.wall ?? 2.4, 'wall', 1.2, Math.min(width, depth) / 4);
    const height = finite(options.height ?? 30, 'height', 12, 200);
    const floor = finite(options.floor ?? wall, 'floor', 0.8, height - 4);
    const clearance = finite(options.clearance ?? 0.25, 'clearance', 0.1, 0.8);
    const lidThickness = finite(options.lidThickness ?? 2.4, 'lidThickness', 1.2, 5);
    const countX = Math.floor(finite(options.dividersX ?? 1, 'dividersX', 0, 12));
    const countY = Math.floor(finite(options.dividersY ?? 1, 'dividersY', 0, 12));
    const assembly = new THREE.Group();
    const body = new THREE.Group(); body.name = 'Bandeja · cuerpo';
    const lid = new THREE.Group(); lid.name = 'Bandeja · Tapa con pestañas';
    const addBox = (target, sx, sy, sz, x, y, z, name) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz));
      part.position.set(x, y, z); part.name = name; target.add(part); return part;
    };
    addBox(body, width, depth, floor, 0, 0, floor / 2, 'Fondo de bandeja');

    // Four closed rectangular openings are built into the upper part of the walls.
    // The clips hang on the inner face and their small latch noses enter these slots.
    const slotWidth = Math.min(9.6, width * 0.16, depth * 0.16);
    const slotHeight = wall * 0.646;
    const slotTop = height - wall * 0.3;
    const slotBottom = slotTop - slotHeight;
    if (slotBottom <= floor + 2 || slotTop >= height - 0.4) throw new RangeError('Snap-fit slots do not fit the selected box height.');
    const addSlottedWall = (axis, sign, span, centerX, centerY, label) => {
      const sideLength = (span - slotWidth) / 2;
      const lowZ = slotBottom;
      const highH = height - slotTop;
      if (axis === 'x') {
        addBox(body, sideLength, wall, height, centerX - (slotWidth / 2 + sideLength / 2), centerY, height / 2, `${label} izquierda`);
        addBox(body, sideLength, wall, height, centerX + (slotWidth / 2 + sideLength / 2), centerY, height / 2, `${label} derecha`);
        addBox(body, slotWidth, wall, lowZ, centerX, centerY, lowZ / 2, `${label} bajo alojamiento`);
        addBox(body, slotWidth, wall, highH, centerX, centerY, slotTop + highH / 2, `${label} sobre alojamiento`);
      } else {
        addBox(body, wall, sideLength, height, centerX, centerY - (slotWidth / 2 + sideLength / 2), height / 2, `${label} frontal`);
        addBox(body, wall, sideLength, height, centerX, centerY + (slotWidth / 2 + sideLength / 2), height / 2, `${label} trasera`);
        addBox(body, wall, slotWidth, lowZ, centerX, centerY, lowZ / 2, `${label} bajo alojamiento`);
        addBox(body, wall, slotWidth, highH, centerX, centerY, slotTop + highH / 2, `${label} sobre alojamiento`);
      }
    };
    addSlottedWall('x', -1, width, 0, -depth / 2 + wall / 2, 'Pared frontal');
    addSlottedWall('x', 1, width, 0, depth / 2 - wall / 2, 'Pared trasera');
    addSlottedWall('y', -1, depth - 2 * wall, -width / 2 + wall / 2, 0, 'Pared izquierda');
    addSlottedWall('y', 1, depth - 2 * wall, width / 2 - wall / 2, 0, 'Pared derecha');

    for (let index = 1; index <= countX; index += 1) {
      const x = -width / 2 + wall + (width - 2 * wall) * index / (countX + 1);
      addBox(body, wall, depth - 2 * wall, height - floor, x, 0, floor + (height - floor) / 2, `Divisor X ${index}`);
    }
    for (let index = 1; index <= countY; index += 1) {
      const y = -depth / 2 + wall + (depth - 2 * wall) * index / (countY + 1);
      addBox(body, width - 2 * wall, wall, height - floor, 0, y, floor + (height - floor) / 2, `Divisor Y ${index}`);
    }

    // Lid panel rests on the rim; four compliant tongues carry latch noses into the body slots.
    addBox(lid, width, depth, lidThickness, 0, 0, height + lidThickness / 2, 'Tapa superior');
    const tabWidth = Math.max(4, slotWidth - wall * 0.64);
    const tabThickness = wall * 0.7;
    const tabHeight = lidThickness;
    const tabCenterZ = height - lidThickness / 2;
    const latchHeight = slotHeight * 0.72;
    const latchDepth = wall * 0.52;
    const padSize = wall * 0.7;
    // Each edge clip is split into two flexible fingers. The central 2.4 mm gap
    // clears the perpendicular compartment divider, exactly as in the supplied 3MF.
    const fingerWidth = (tabWidth - wall) / 2;
    const fingerOffset = wall / 2 + fingerWidth / 2;
    for (const [side, y, inward] of [
      ['frontal', -depth / 2 + wall + tabThickness / 2 + clearance, -1],
      ['trasera', depth / 2 - wall - tabThickness / 2 - clearance, 1],
    ]) {
      for (const fingerSide of [-1, 1]) {
        const x = fingerSide * fingerOffset;
        const suffix = fingerSide < 0 ? 'izquierda' : 'derecha';
        addBox(lid, fingerWidth, tabThickness, tabHeight, x, y, tabCenterZ, `Pestaña flexible ${side} ${suffix}`);
        addBox(lid, fingerWidth, latchDepth, latchHeight, x, y + inward * (tabThickness / 2 + latchDepth / 2), slotBottom + slotHeight / 2, `Uña de encaje ${side} ${suffix}`);
      }
    }
    for (const [side, x, inward] of [
      ['izquierda', -width / 2 + wall + tabThickness / 2 + clearance, -1],
      ['derecha', width / 2 - wall - tabThickness / 2 - clearance, 1],
    ]) {
      for (const fingerSide of [-1, 1]) {
        const y = fingerSide * fingerOffset;
        const suffix = fingerSide < 0 ? 'frontal' : 'trasera';
        addBox(lid, tabThickness, fingerWidth, tabHeight, x, y, tabCenterZ, `Pestaña flexible ${side} ${suffix}`);
        addBox(lid, latchDepth, fingerWidth, latchHeight, x + inward * (tabThickness / 2 + latchDepth / 2), y, slotBottom + slotHeight / 2, `Uña de encaje ${side} ${suffix}`);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      addBox(lid, padSize, padSize, lidThickness, x * (width / 2 - wall - padSize / 2 - clearance), y * (depth / 2 - wall - padSize / 2 - clearance), height - lidThickness / 2, 'Apoyo de alineación de esquina');
    }
    assembly.add(body, lid);
    assembly.name = 'Bandeja compartimentada con pestañas a presión';
    assembly.userData = { ...(assembly.userData || {}), template: kind, units: 'mm', closure: 'snap-fit', width, depth, height, wall, floor, clearance, dividersX: countX, dividersY: countY, slotWidth, slotBottom, slotTop, slotHeight, tabWidth, tabThickness, fingerWidth, fingerOffset, latchDepth, latchHeight };
    return assembly;
  }

  if (kind === 'lidded-box') {
    // Reference-matched sliding box: the lid enters from the front (negative Y)
    // and its two continuous side rails travel inside recessed grooves on the
    // long left/right walls.  Dimensions below reproduce the supplied 100 x
    // 65 x 30 mm 3MF reference while remaining proportional to edited sizes.
    const wall = finite(options.wall ?? 3.2, 'wall', 1.2, Math.min(width, depth) / 4);
    const height = finite(options.height ?? 30, 'height', 12, 200);
    const floor = finite(options.floor ?? 2.8, 'floor', 0.8, height - 4);
    const clearance = finite(options.clearance ?? 0.3, 'clearance', 0.1, 1.0);
    const lidThickness = finite(options.lidThickness ?? 3, 'lidThickness', 1.8, 5);
    const trackGap = finite(options.trackGap ?? 2.2, 'trackGap', 1.4, Math.min(4, height - floor - 2));
    const upperLip = finite(options.upperLip ?? 0.4, 'upperLip', 0.2, 1.2);
    const trackTop = height - upperLip;
    const trackBottom = trackTop - trackGap;
    // Give the channel a printable, measured clearance instead of making the
    // tongue almost the same size as the groove. The rail also overlaps the
    // panel by a small amount so it is physically fused to the lid.
    const grooveDepth = finite(options.grooveDepth ?? Math.min(wall - 0.8, wall * 0.5), 'grooveDepth', 0.8, wall - 0.6);
    const outerSkin = wall - grooveDepth;
    const railSideClearance = finite(options.railSideClearance ?? Math.max(0.3, clearance), 'railSideClearance', 0.15, 0.8);
    const railPanelOverlap = finite(options.railPanelOverlap ?? 0.3, 'railPanelOverlap', 0.1, 0.8);
    const railVerticalClearance = finite(options.railVerticalClearance ?? Math.max(0.25, clearance), 'railVerticalClearance', 0.15, 0.6);
    const railHeight = trackGap - railVerticalClearance * 2;
    if (trackBottom <= floor + 2 || outerSkin <= 0.6 || railHeight <= 0.8) {
      throw new RangeError('Sliding lid tracks do not fit the selected box dimensions.');
    }
    if (lidThickness < height - trackTop + railVerticalClearance * 2) {
      throw new RangeError('Sliding lid panel is too thin for its guide rails.');
    }

    const assembly = new THREE.Group();
    const body = new THREE.Group(); body.name = 'Caja de molde · cuerpo';
    const lid = new THREE.Group(); lid.name = 'Caja de molde · Tapa deslizante';
    const addBox = (target, sx, sy, sz, x, y, z, name) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz));
      part.position.set(x, y, z); part.name = name; target.add(part); return part;
    };

    // Main bottom and side walls.  Each side wall is built from an outer skin,
    // lower track support and a narrow upper retaining lip, leaving a continuous
    // 2.2 mm-high groove between them.
    addBox(body, width, depth, floor, 0, 0, floor / 2, 'Fondo de caja');
    const sideLength = depth - 2 * wall;
    const rearStopY = sideLength / 2 - 0.1;
    for (const [side, sign] of [['izquierda', -1], ['derecha', 1]]) {
      const outerX = sign * (width / 2 - outerSkin / 2);
      const innerX = sign * (width / 2 - wall + grooveDepth / 2);
      addBox(body, outerSkin, sideLength, height, outerX, 0, height / 2, `Piel exterior ${side}`);
      addBox(body, grooveDepth, sideLength, trackBottom, innerX, 0, trackBottom / 2, `Guía inferior ${side}`);
      addBox(body, grooveDepth, sideLength, height - trackTop, innerX, 0, trackTop + (height - trackTop) / 2, `Labio superior ${side}`);
      // The rear end is closed by a stop; the front end stays open so the lid
      // can be inserted and slid along the Y axis.
      addBox(body, grooveDepth, 0.2, trackGap, innerX, rearStopY, trackBottom + trackGap / 2, `Tope trasero de carril ${side}`);
    }
    // The cover panel spans the complete outside length of the box. The
    // underside runners remain within the shorter internal guide channels.
    // Both end walls keep their lower structural section while their upper
    // panel-height band is relieved for a flush, full-length lid.
    const panelWidth = width - 2 * wall - 2 * clearance - 0.1;
    const panelDepth = depth;
    const panelCenterY = 0;
    const panelBottom = height - lidThickness;
    const frontEntryHeight = panelBottom - clearance;
    if (frontEntryHeight <= floor + 1) throw new RangeError('Sliding lid entry opening is too low for the selected box dimensions.');
    addBox(body, width - 2 * wall, wall, frontEntryHeight, 0, -depth / 2 + wall / 2, frontEntryHeight / 2, 'Frente de entrada rebajado para tapa deslizante');
    addBox(body, width - 2 * wall, wall, frontEntryHeight, 0, depth / 2 - wall / 2, frontEntryHeight / 2, 'Apoyo posterior bajo tapa deslizante');
    for (const x of [-width / 2 + wall / 2, width / 2 - wall / 2]) {
      addBox(body, wall, wall, frontEntryHeight, x, -depth / 2 + wall / 2, frontEntryHeight / 2, 'Refuerzo frontal rebajado');
    }

    // Rails are continuous, overlap the panel by 0.3 mm, and leave the chosen
    // lateral and vertical print clearances. Their front ends are set back from
    // the panel edge to avoid catching the entry lip during insertion.
    const panelSideGap = width / 2 - wall - panelWidth / 2;
    const railThickness = finite(
      options.railThickness ?? grooveDepth + panelSideGap - railSideClearance + railPanelOverlap,
      'railThickness', 0.8, wall,
    );
    const panelCenterZ = panelBottom + lidThickness / 2;
    const railBottom = trackBottom + railVerticalClearance;
    const railTop = trackTop - railVerticalClearance;
    if (panelWidth <= 10 || panelDepth <= 10 || panelBottom < trackBottom - 1 || railTop > trackTop + 0.01 || railHeight <= 0.8) {
      throw new RangeError('Sliding lid panel and guide rails do not fit the selected box dimensions.');
    }
    addBox(lid, panelWidth, panelDepth, lidThickness, 0, panelCenterY, panelCenterZ, 'Panel superior deslizante');
    const railCenterZ = railBottom + railHeight / 2;
    const railX = panelWidth / 2 - railPanelOverlap + railThickness / 2;
    const railDepth = sideLength - 0.8;
    addBox(lid, railThickness, railDepth, railHeight, -railX, panelCenterY, railCenterZ, 'Carril lateral izquierdo de tapa');
    addBox(lid, railThickness, railDepth, railHeight, railX, panelCenterY, railCenterZ, 'Carril lateral derecho de tapa');

    assembly.add(body, lid);
    assembly.name = 'Caja con tapa deslizante';
    assembly.userData = {
      ...(assembly.userData || {}), template: kind, units: 'mm', closure: 'sliding-lid',
      slideAxis: 'y', slideDirection: 'front-to-back', lidInsertionEnd: 'front',
      width, depth, height, wall, floor, clearance, lidThickness, trackGap, upperLip,
      trackBottom, trackTop, grooveDepth, outerSkin, railThickness, railHeight,
      railBottom, railTop, railVerticalClearance, railSideClearance, railPanelOverlap,
      panelWidth, panelDepth, panelCenterY, panelBottom, frontEntryHeight, railDepth,
      lidTravel: Math.max(12, Math.min(32, depth * 0.4)),
    };
    return assembly;
  }

  if (['tray', 'open-box', 'stackable-tray'].includes(kind)) {
    const wall = finite(options.wall ?? 2, 'wall', 0.6, Math.min(width, depth) / 4);
    const floor = finite(options.floor ?? 2, 'floor', 0.6, height - 0.2);
    const group = new THREE.Group();
    const add = (geometry, x, y, z, name = 'Part') => { const part = new THREE.Mesh(geometry); part.position.set(x, y, z); part.name = name; group.add(part); };
    add(new THREE.BoxGeometry(width, depth, floor), 0, 0, floor / 2, 'Base');
    add(new THREE.BoxGeometry(width, wall, height), 0, -depth / 2 + wall / 2, height / 2, 'Front wall');
    add(new THREE.BoxGeometry(width, wall, height), 0, depth / 2 - wall / 2, height / 2, 'Back wall');
    add(new THREE.BoxGeometry(wall, depth - 2 * wall, height), -width / 2 + wall / 2, 0, height / 2, 'Left wall');
    add(new THREE.BoxGeometry(wall, depth - 2 * wall, height), width / 2 - wall / 2, 0, height / 2, 'Right wall');
    if (kind === 'stackable-tray') {
      const foot = Math.max(wall * 1.4, 3);
      const inset = Math.min(foot * 1.2, Math.min(width, depth) * 0.12);
      for (const x of [-width / 2 + inset, width / 2 - inset]) for (const y of [-depth / 2 + inset, depth / 2 - inset]) {
        add(new THREE.BoxGeometry(foot, foot, Math.max(1.2, floor * 0.65)), x, y, -Math.max(1.2, floor * 0.65) / 2, 'Stacking foot');
      }
    }
    group.name = kind === 'stackable-tray' ? 'StackableTray' : 'ParametricTray';
    return group;
  }
  if (kind === 'l-bracket') {
    const wall = finite(options.wall ?? 4, 'wall', 1, Math.min(width, depth, height));
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(width, depth, wall)); base.position.z = wall / 2;
    const upright = new THREE.Mesh(new THREE.BoxGeometry(width, wall, height)); upright.position.set(0, -depth / 2 + wall / 2, height / 2);
    group.add(base, upright); group.name = 'LBracket'; return group;
  }
  if (kind === 'tube' || kind === 'hex-nut' || kind === 'pulley') {
    const outer = finite(options.outerDiameter ?? width, 'outerDiameter', 2, 1000) / 2;
    const inner = finite(options.innerDiameter ?? options.holeDiameter ?? depth, 'innerDiameter', 0.2, outer * 1.8) / 2;
    if (inner >= outer) throw new RangeError('Inner diameter must be smaller than outer diameter.');
    const shape = new THREE.Shape();
    if (kind === 'hex-nut') {
      const flat = finite(options.flatToFlat ?? width, 'flatToFlat', 2, 1000);
      const radius = flat / Math.sqrt(3);
      for (let index = 0; index < 6; index++) {
        const angle = Math.PI / 6 + index * Math.PI / 3;
        const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
        if (index) shape.lineTo(x, y); else shape.moveTo(x, y);
      }
      shape.closePath();
    } else shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, inner, 0, Math.PI * 2, true); shape.holes.push(hole);
    return makeExtrudedShape(THREE, shape, height, options.bevel ?? 0);
  }
  if (kind === 'mounting-plate') {
    const shape = roundedRectangle(THREE, width, depth, options.cornerRadius ?? 3);
    const holeDiameter = finite(options.holeDiameter ?? 4, 'holeDiameter', 0.5, Math.min(width, depth) / 3);
    const margin = finite(options.holeMargin ?? 6, 'holeMargin', holeDiameter, Math.min(width, depth) / 2);
    for (const x of [-width / 2 + margin, width / 2 - margin]) for (const y of [-depth / 2 + margin, depth / 2 - margin]) {
      const hole = new THREE.Path(); hole.absarc(x, y, holeDiameter / 2, 0, Math.PI * 2, true); shape.holes.push(hole);
    }
    return makeExtrudedShape(THREE, shape, height, options.bevel ?? 0);
  }
  if (kind === 'gear-rack') {
    const teeth = Math.floor(finite(options.teeth ?? 12, 'teeth', 3, 100));
    const toothHeight = finite(options.toothHeight ?? 2, 'toothHeight', 0.4, height * 2);
    const baseHeight = finite(options.baseHeight ?? Math.max(2, height - toothHeight), 'baseHeight', 0.4, height * 4);
    const pitch = width / teeth, shape = new THREE.Shape();
    shape.moveTo(-width / 2, -depth / 2); shape.lineTo(width / 2, -depth / 2); shape.lineTo(width / 2, depth / 2);
    for (let index = teeth - 1; index >= 0; index--) {
      const left = -width / 2 + index * pitch;
      shape.lineTo(left + pitch * 0.8, depth / 2); shape.lineTo(left + pitch * 0.8, depth / 2 + toothHeight);
      shape.lineTo(left + pitch * 0.2, depth / 2 + toothHeight); shape.lineTo(left + pitch * 0.2, depth / 2);
    }
    shape.lineTo(-width / 2, depth / 2); shape.closePath();
    return makeExtrudedShape(THREE, shape, baseHeight, options.bevel ?? 0);
  }
  if (kind === 'cable-clip') {
    const outer = finite(options.outerDiameter ?? width, 'outerDiameter', 5, 500) / 2;
    const wall = finite(options.wall ?? 2, 'wall', 0.6, outer / 2);
    const inner = outer - wall;
    const gap = finite(options.gap ?? 5, 'gap', 0.5, outer * 1.5);
    const halfGapAngle = Math.asin(Math.min(0.95, gap / (2 * outer)));
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outer, halfGapAngle, Math.PI * 2 - halfGapAngle, false);
    shape.lineTo(inner * Math.cos(-halfGapAngle), inner * Math.sin(-halfGapAngle));
    shape.absarc(0, 0, inner, Math.PI * 2 - halfGapAngle, halfGapAngle, true);
    shape.lineTo(outer * Math.cos(halfGapAngle), outer * Math.sin(halfGapAngle)); shape.closePath();
    return makeExtrudedShape(THREE, shape, height, options.bevel ?? 0);
  }
  if (kind === 'spring') return createSpringGeometry(THREE, {
    coilDiameter: options.coilDiameter ?? Math.min(width, depth), wireDiameter: options.wireDiameter ?? wall,
    height, turns: options.turns ?? 5,
  });
  throw new RangeError(`Unsupported parametric template: ${kind}`);
}

/** Create a closed helical spring with a circular wire section. Dimensions are millimetres. */
export function createSpringGeometry(THREE, { coilDiameter = 24, wireDiameter = 2, height = 30, turns = 5, segmentsPerTurn = 32, radialSegments = 10 } = {}) {
  if (!THREE) throw new TypeError('Three.js must be supplied.');
  const wire = finite(wireDiameter, 'wireDiameter', 0.4, 50);
  const coil = finite(coilDiameter, 'coilDiameter', wire * 2.2, 1000);
  const totalHeight = finite(height, 'height', wire * 2, 1000);
  const countTurns = finite(turns, 'turns', 1, 40);
  const axial = Math.ceil(countTurns * Math.floor(finite(segmentsPerTurn, 'segmentsPerTurn', 8, 128)));
  const around = Math.floor(finite(radialSegments, 'radialSegments', 6, 32));
  const radius = (coil - wire) / 2, wireRadius = wire / 2;
  const pitch = totalHeight / countTurns, vertices = [], triangles = [];
  const ringCount = axial + 1;
  for (let step = 0; step < ringCount; step++) {
    const t = step / axial * countTurns * Math.PI * 2;
    const c = Math.cos(t), si = Math.sin(t);
    const tangent = [-radius * si, radius * c, pitch / (Math.PI * 2)];
    const tangentLength = Math.hypot(...tangent); for (let i = 0; i < 3; i++) tangent[i] /= tangentLength;
    const dot = c * tangent[0] + si * tangent[1];
    const normal = [c - tangent[0] * dot, si - tangent[1] * dot, -tangent[2] * dot];
    const normalLength = Math.hypot(...normal); for (let i = 0; i < 3; i++) normal[i] /= normalLength;
    const binormal = [tangent[1] * normal[2] - tangent[2] * normal[1], tangent[2] * normal[0] - tangent[0] * normal[2], tangent[0] * normal[1] - tangent[1] * normal[0]];
    const centre = [radius * c, radius * si, totalHeight * step / axial];
    for (let side = 0; side < around; side++) {
      const a = side / around * Math.PI * 2, ca = Math.cos(a) * wireRadius, sa = Math.sin(a) * wireRadius;
      vertices.push(centre[0] + normal[0] * ca + binormal[0] * sa, centre[1] + normal[1] * ca + binormal[1] * sa, centre[2] + normal[2] * ca + binormal[2] * sa);
    }
  }
  for (let step = 0; step < axial; step++) for (let side = 0; side < around; side++) {
    const next = (side + 1) % around, a = step * around + side, b = step * around + next;
    const c = (step + 1) * around + next, d = (step + 1) * around + side;
    triangles.push(a, b, d, b, c, d);
  }
  const bottom = vertices.length / 3; vertices.push(radius, 0, 0);
  const top = vertices.length / 3; vertices.push(radius * Math.cos(countTurns * Math.PI * 2), radius * Math.sin(countTurns * Math.PI * 2), totalHeight);
  for (let side = 0; side < around; side++) {
    const next = (side + 1) % around;
    triangles.push(bottom, next, side);
    const base = axial * around; triangles.push(top, base + side, base + next);
  }
  return triangleMeshToGeometry(THREE, { vert: Float32Array.from(vertices), tri: Uint32Array.from(triangles) });
}

/** Convert a Three.js mesh/group to a world-space triangle soup for Manifold. */
export function collectWorldTriangleMesh(THREE, object) {
  if (!THREE || !object) throw new TypeError('Three.js and an object are required.');
  object.updateMatrixWorld?.(true);
  const vertices = [], indices = [];
  object.traverse((part) => {
    if (!part.isMesh || !part.geometry?.attributes?.position) return;
    const geometry = part.geometry;
    const position = geometry.attributes.position;
    const index = geometry.index;
    const matrix = part.matrixWorld;
    const offset = vertices.length / 3;
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      vertices.push(point.x, point.y, point.z);
    }
    if (index) {
      for (let i = 0; i + 2 < index.count; i += 3) indices.push(offset + index.getX(i), offset + index.getX(i + 1), offset + index.getX(i + 2));
    } else {
      for (let i = 0; i + 2 < position.count; i += 3) indices.push(offset + i, offset + i + 1, offset + i + 2);
    }
  });
  if (!vertices.length || !indices.length) throw new RangeError('The selected object contains no triangle mesh.');
  return { vert: Float32Array.from(vertices), tri: Uint32Array.from(indices) };
}

export function triangleMeshToGeometry(THREE, mesh) {
  if (!(mesh?.vert instanceof Float32Array) || !(mesh?.tri instanceof Uint32Array)
    || mesh.vert.length % 3 || mesh.tri.length % 3 || !mesh.vert.length || !mesh.tri.length) {
    throw new TypeError('The boolean operation returned an invalid triangle mesh.');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.vert, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.tri, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function solidToGeometry(THREE, solid) {
  const mesh = solid.getMesh();
  const count = mesh.vertProperties.length / mesh.numProp;
  const vert = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    vert[i * 3] = mesh.vertProperties[i * mesh.numProp];
    vert[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1];
    vert[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2];
  }
  return triangleMeshToGeometry(THREE, { vert, tri: Uint32Array.from(mesh.triVerts) });
}

function toSolid(runtime, THREE, object) {
  const buffer = collectWorldTriangleMesh(THREE, object);
  const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: buffer.vert, triVerts: buffer.tri });
  const status = solid.status();
  if (status !== 'NoError' || solid.isEmpty()) { solid.delete(); throw new Error(`The mesh is not a valid closed solid (${status}).`); }
  return solid;
}

/** Perform a real Manifold CSG union, difference or intersection in millimetres. */
export function booleanMeshOperation(runtime, THREE, objects, operation = 'union') {
  if (!runtime?.Manifold?.ofMesh || !Array.isArray(objects) || objects.length < 2) throw new TypeError('At least two meshes and the Manifold runtime are required.');
  if (!['union', 'subtract', 'intersect'].includes(operation)) throw new RangeError('Unsupported boolean operation.');
  const solids = [];
  let result;
  try {
    for (const object of objects) solids.push(toSolid(runtime, THREE, object));
    if (operation === 'union') result = runtime.Manifold.union(solids);
    else if (operation === 'intersect') result = solids.slice(1).reduce((current, next) => {
      const merged = current.intersect(next); if (current !== solids[0] && current !== solids[1]) current.delete(); return merged;
    }, solids[0]);
    else result = solids.slice(1).reduce((current, next) => {
      const cut = current.subtract(next); if (current !== solids[0] && current !== solids[1]) current.delete(); return cut;
    }, solids[0]);
    if (!result || result.status() !== 'NoError' || result.isEmpty()) throw new Error('The boolean operation did not produce a printable solid.');
    return solidToGeometry(THREE, result);
  } finally {
    if (result && !solids.includes(result)) { try { result.delete(); } catch { /* disposed by runtime */ } }
    for (const solid of solids) { try { solid.delete(); } catch { /* consumed by boolean */ } }
  }
}

/** Split a solid into the two real closed halves defined by n·p = offset. */
export function splitMeshByPlane(runtime, THREE, object, { normal = [0, 0, 1], offset = 0 } = {}) {
  if (!runtime?.Manifold?.ofMesh) throw new TypeError('The Manifold runtime is required.');
  if (!Array.isArray(normal) || normal.length !== 3 || normal.some((v) => !Number.isFinite(Number(v)))) throw new TypeError('Plane normal must contain three finite values.');
  const length = Math.hypot(...normal.map(Number));
  if (!(length > 1e-8)) throw new RangeError('Plane normal cannot be zero.');
  const unit = normal.map((v) => Number(v) / length);
  const distance = finite(offset, 'offset', -100000, 100000) / length;
  const source = toSolid(runtime, THREE, object);
  let halves = [];
  try {
    halves = source.splitByPlane(unit, distance);
    const results = [];
    for (const half of halves) {
      if (!half || half.isEmpty() || half.status() !== 'NoError') continue;
      results.push(solidToGeometry(THREE, half));
    }
    if (results.length < 2) {
      for (const geometry of results) geometry.dispose();
      throw new Error('The plane did not divide the selected object into two solid parts.');
    }
    return results;
  } finally {
    source.delete();
    for (const half of halves) { try { half.delete(); } catch { /* disposed */ } }
  }
}

export function createModelingProjectSnapshot(objects) {
  if (!Array.isArray(objects)) throw new TypeError('Expected an object list.');
  return {
    schema: 'pcp-moldlab-modeling-project-1.0', units: 'mm',
    objects: objects.map((object) => ({
      name: String(object.name || 'Object').slice(0, 120),
      transform: {
        position: { x: object.position.x, y: object.position.y, z: object.position.z },
        rotation: { x: object.rotation.x, y: object.rotation.y, z: object.rotation.z },
        scale: { x: object.scale.x, y: object.scale.y, z: object.scale.z },
      },
    })),
  };
}

/** Build a 3D solid from a reusable 2D profile. Bevel parameters are physical mm. */
export function createProfileExtrusionGeometry(THREE, kind = 'rectangle', options = {}) {
  if (!THREE) throw new TypeError('Three.js must be supplied.');
  const width = finite(options.width ?? 40, 'width', 1, 2000);
  const depth = finite(options.depth ?? 30, 'depth', 1, 2000);
  const height = finite(options.height ?? 5, 'height', 0.2, 1000);
  const bevel = finite(options.bevel ?? 0, 'bevel', 0, Math.min(width, depth, height) / 3);
  const segments = Math.floor(finite(options.bevelSegments ?? 3, 'bevelSegments', 1, 12));
  let shape;
  if (kind === 'rectangle' || kind === 'rounded-rectangle') {
    shape = roundedRectangle(THREE, width, depth, kind === 'rectangle' ? 0 : (options.radius ?? 3));
  } else if (kind === 'circle') {
    shape = new THREE.Shape(); shape.absarc(0, 0, Math.min(width, depth) / 2, 0, Math.PI * 2, false);
  } else if (kind === 'polygon' || kind === 'hexagon' || kind === 'star') {
    const sides = kind === 'hexagon' ? 6 : Math.floor(finite(options.sides ?? 6, 'sides', 3, 64));
    const count = kind === 'star' ? sides * 2 : sides;
    const outerX = width / 2, outerY = depth / 2;
    const innerRatio = kind === 'star' ? finite(options.innerRatio ?? 0.48, 'innerRatio', 0.15, 0.85) : 1;
    shape = new THREE.Shape();
    for (let index = 0; index < count; index++) {
      const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
      const factor = kind === 'star' && index % 2 ? innerRatio : 1;
      const x = Math.cos(angle) * outerX * factor, y = Math.sin(angle) * outerY * factor;
      if (index) shape.lineTo(x, y); else shape.moveTo(x, y);
    }
    shape.closePath();
  } else throw new RangeError(`Unsupported profile: ${kind}`);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height, steps: 1, bevelEnabled: bevel > 0,
    bevelThickness: bevel, bevelSize: Math.min(bevel, width / 4, depth / 4),
    bevelSegments: segments, curveSegments: 32,
  });
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/** Mirror a complete mesh about a world-space X/Y/Z plane and preserve triangle winding. */
export function mirrorMeshGeometry(THREE, object, { axis = 'x', origin = null } = {}) {
  if (!['x', 'y', 'z'].includes(axis)) throw new RangeError('Mirror axis must be x, y or z.');
  const mesh = collectWorldTriangleMesh(THREE, object);
  const coordinate = { x: 0, y: 1, z: 2 }[axis];
  let plane = origin === null || origin === undefined ? null : finite(origin, 'origin', -100000, 100000);
  if (plane === null) {
    let min = Infinity, max = -Infinity;
    for (let index = coordinate; index < mesh.vert.length; index += 3) { min = Math.min(min, mesh.vert[index]); max = Math.max(max, mesh.vert[index]); }
    plane = (min + max) / 2;
  }
  for (let index = coordinate; index < mesh.vert.length; index += 3) mesh.vert[index] = 2 * plane - mesh.vert[index];
  for (let index = 0; index < mesh.tri.length; index += 3) {
    const swap = mesh.tri[index + 1]; mesh.tri[index + 1] = mesh.tri[index + 2]; mesh.tri[index + 2] = swap;
  }
  return triangleMeshToGeometry(THREE, mesh);
}

/** Move the selected flattened world-space mesh vertices by a millimetre offset. */
export function moveMeshVertices(THREE, object, vertexIndices, delta = {}) {
  if (!Array.isArray(vertexIndices) || !vertexIndices.length) throw new RangeError('Select at least one vertex.');
  const offset = Object.fromEntries(AXES.map((axis) => [axis, finite(delta[axis] ?? 0, `delta ${axis}`, -100000, 100000)]));
  const mesh = collectWorldTriangleMesh(THREE, object);
  const unique = [...new Set(vertexIndices.map((value) => Math.floor(finite(value, 'vertex index', 0, mesh.vert.length / 3 - 1))))];
  for (const index of unique) {
    const base = index * 3;
    mesh.vert[base] += offset.x; mesh.vert[base + 1] += offset.y; mesh.vert[base + 2] += offset.z;
  }
  return triangleMeshToGeometry(THREE, mesh);
}

/** Extrude selected triangle faces along their averaged normal, retaining a closed boundary wall. */
export function extrudeSelectedFaces(THREE, object, faceIndices, distance = 2) {
  if (!Array.isArray(faceIndices) || !faceIndices.length) throw new RangeError('Select at least one face.');
  const amount = finite(distance, 'distance', -1000, 1000);
  if (Math.abs(amount) < 1e-6) throw new RangeError('Extrusion distance cannot be zero.');
  const mesh = collectWorldTriangleMesh(THREE, object);
  const faceCount = mesh.tri.length / 3;
  const selected = new Set(faceIndices.map((value) => Math.floor(finite(value, 'face index', 0, faceCount - 1))));
  const normals = new Map(), edgeUse = new Map();
  const faceNormal = new Map();
  for (const face of selected) {
    const [a, b, c] = [mesh.tri[face * 3], mesh.tri[face * 3 + 1], mesh.tri[face * 3 + 2]];
    const p = (i) => [mesh.vert[i * 3], mesh.vert[i * 3 + 1], mesh.vert[i * 3 + 2]];
    const A = p(a), B = p(b), C = p(c);
    const u = B.map((v, i) => v - A[i]), v = C.map((value, i) => value - A[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n);
    if (length < 1e-10) throw new RangeError('A selected face is degenerate.');
    const unit = n.map((value) => value / length); faceNormal.set(face, unit);
    for (const index of [a, b, c]) {
      const current = normals.get(index) || [0, 0, 0];
      normals.set(index, current.map((value, i) => value + unit[i]));
    }
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const key = from < to ? `${from}:${to}` : `${to}:${from}`;
      const record = edgeUse.get(key) || { count: 0, from, to };
      record.count++; edgeUse.set(key, record);
    }
  }
  const movedIndex = new Map(), extraVertices = [];
  for (const [index, sum] of normals) {
    const length = Math.hypot(...sum) || 1;
    const base = index * 3, next = mesh.vert.length / 3 + extraVertices.length / 3;
    movedIndex.set(index, next);
    extraVertices.push(mesh.vert[base] + sum[0] / length * amount, mesh.vert[base + 1] + sum[1] / length * amount, mesh.vert[base + 2] + sum[2] / length * amount);
  }
  const triangles = [];
  for (let face = 0; face < faceCount; face++) {
    if (!selected.has(face)) triangles.push(mesh.tri[face * 3], mesh.tri[face * 3 + 1], mesh.tri[face * 3 + 2]);
    else triangles.push(...[mesh.tri[face * 3], mesh.tri[face * 3 + 1], mesh.tri[face * 3 + 2]].map((index) => movedIndex.get(index)));
  }
  for (const edge of edgeUse.values()) if (edge.count === 1) {
    const a = edge.from, b = edge.to, A = movedIndex.get(a), B = movedIndex.get(b);
    triangles.push(a, b, B, a, B, A);
  }
  const vertices = new Float32Array(mesh.vert.length + extraVertices.length);
  vertices.set(mesh.vert); vertices.set(extraVertices, mesh.vert.length);
  return triangleMeshToGeometry(THREE, { vert: vertices, tri: Uint32Array.from(triangles) });
}

/** Remove invalid/degenerate/duplicate triangles, weld near vertices and consistently orient faces. */
export function repairMeshGeometry(THREE, object, { weldTolerance = 0.001, areaTolerance = 1e-8 } = {}) {
  const tolerance = finite(weldTolerance, 'weldTolerance', 1e-6, 1);
  const minArea = finite(areaTolerance, 'areaTolerance', 0, 1);
  const source = collectWorldTriangleMesh(THREE, object);
  const sourceVertexCount = source.vert.length / 3, welded = new Map(), remap = new Uint32Array(sourceVertexCount), vertices = [];
  for (let index = 0; index < sourceVertexCount; index++) {
    const x = source.vert[index * 3], y = source.vert[index * 3 + 1], z = source.vert[index * 3 + 2];
    if (![x, y, z].every(Number.isFinite)) { remap[index] = 0xffffffff; continue; }
    const key = `${Math.round(x / tolerance)}:${Math.round(y / tolerance)}:${Math.round(z / tolerance)}`;
    let target = welded.get(key);
    if (target === undefined) { target = vertices.length / 3; welded.set(key, target); vertices.push(x, y, z); }
    remap[index] = target;
  }
  const faces = [], seenFaces = new Set(); let removedDegenerateFaces = 0, removedDuplicateFaces = 0;
  for (let index = 0; index < source.tri.length; index += 3) {
    const a = remap[source.tri[index]], b = remap[source.tri[index + 1]], c = remap[source.tri[index + 2]];
    if ([a, b, c].some((value) => value === 0xffffffff) || a === b || b === c || c === a) { removedDegenerateFaces++; continue; }
    const A = vertices.slice(a * 3, a * 3 + 3), B = vertices.slice(b * 3, b * 3 + 3), C = vertices.slice(c * 3, c * 3 + 3);
    const u = B.map((value, i) => value - A[i]), v = C.map((value, i) => value - A[i]);
    const area2 = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    if (area2 <= minArea) { removedDegenerateFaces++; continue; }
    const key = [a, b, c].sort((left, right) => left - right).join(':');
    if (seenFaces.has(key)) { removedDuplicateFaces++; continue; }
    seenFaces.add(key); faces.push([a, b, c]);
  }
  if (!faces.length) throw new RangeError('Mesh repair removed every triangle.');
  const edges = new Map();
  faces.forEach((face, faceIndex) => {
    for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
      const from = face[edgeIndex], to = face[(edgeIndex + 1) % 3], key = from < to ? `${from}:${to}` : `${to}:${from}`;
      const list = edges.get(key) || []; list.push({ faceIndex, direction: from < to ? 1 : -1 }); edges.set(key, list);
    }
  });
  const adjacency = faces.map(() => []);
  for (const records of edges.values()) if (records.length === 2) {
    const [first, second] = records, invert = first.direction === second.direction ? 1 : 0;
    adjacency[first.faceIndex].push([second.faceIndex, invert]); adjacency[second.faceIndex].push([first.faceIndex, invert]);
  }
  const flips = new Int8Array(faces.length); flips.fill(-1); let orientationConflicts = 0;
  for (let start = 0; start < faces.length; start++) if (flips[start] < 0) {
    flips[start] = 0; const stack = [start];
    while (stack.length) {
      const current = stack.pop();
      for (const [next, invert] of adjacency[current]) {
        const expected = flips[current] ^ invert;
        if (flips[next] < 0) { flips[next] = expected; stack.push(next); }
        else if (flips[next] !== expected) orientationConflicts++;
      }
    }
  }
  let flippedFaces = 0;
  faces.forEach((face, index) => { if (flips[index]) { [face[1], face[2]] = [face[2], face[1]]; flippedFaces++; } });
  const finalEdges = new Map();
  for (const face of faces) for (let i = 0; i < 3; i++) {
    const a = face[i], b = face[(i + 1) % 3], key = a < b ? `${a}:${b}` : `${b}:${a}`;
    finalEdges.set(key, (finalEdges.get(key) || 0) + 1);
  }
  const boundaryEdges = [...finalEdges.values()].filter((count) => count === 1).length;
  const nonManifoldEdges = [...finalEdges.values()].filter((count) => count > 2).length;
  const triangles = Uint32Array.from(faces.flat());
  const geometry = triangleMeshToGeometry(THREE, { vert: Float32Array.from(vertices), tri: triangles });
  return {
    geometry,
    report: {
      inputVertices: sourceVertexCount, outputVertices: vertices.length / 3,
      weldedVertices: sourceVertexCount - (vertices.length / 3),
      inputFaces: source.tri.length / 3, outputFaces: faces.length,
      removedDegenerateFaces, removedDuplicateFaces, flippedFaces,
      boundaryEdges, nonManifoldEdges, orientationConflicts,
      watertight: boundaryEdges === 0 && nonManifoldEdges === 0 && orientationConflicts === 0,
    },
  };
}
