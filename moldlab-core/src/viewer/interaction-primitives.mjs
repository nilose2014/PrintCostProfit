/**
 * PCP/MoldLab-owned construction helpers for editable 3D interaction markers.
 * These factories depend only on the injected Three.js namespace, which keeps
 * the geometry policy separate from viewer lifecycle and pointer handling.
 */

const DEFAULT_MARKER = Object.freeze({
  orange: 0xd5821a,
  orangeGlow: 0x5a3000,
  softGlow: 0x3a1c00,
});

export function createViewerPresentationState() {
  return {
    flechas: false,
    modo: 'prensada',
    k: 1,
    resultado: null,
    colores: [],
    _pausada: true,
    _disposed: false,
    _encuadrado: false,
    _fantasma: null,
  };
}

export function createThermoformSheetSurfaceMaterial(THREE, roughness) {
  const materialOptions = {
    emissive: DEFAULT_MARKER.orange,
    emissiveIntensity: 0,
    vertexColors: true,
    roughness,
    metalness: 0,
  };
  materialOptions.side = THREE.DoubleSide;
  return new THREE.MeshStandardMaterial(materialOptions);
}

export function createAccessoryAnchorMarker(THREE, { x, y, z, index }) {
  const material = new THREE.MeshStandardMaterial({
    color: DEFAULT_MARKER.orange,
    emissive: DEFAULT_MARKER.orangeGlow,
    roughness: 0.46,
    metalness: 0.04,
  });
  const geometry = new THREE.SphereGeometry(2.4, 24, 16);
  const marker = new THREE.Mesh(geometry, material);
  marker.position.set(x, y, z);
  marker.userData = { role: 'accessory-anchor', index, height: z };
  return marker;
}

export function createAccessoryRotationControl(THREE, {
  radius,
  halfSweep,
  origin,
  normal,
  angle,
  index,
  accessory,
  height,
}) {
  const assembly = new THREE.Group();
  const arcMaterial = new THREE.MeshStandardMaterial({
    color: DEFAULT_MARKER.orange,
    emissive: 0x3a1c00,
    transparent: true,
    opacity: 0.55,
    roughness: 0.58,
  });
  const arcSegments = Math.max(64, Math.ceil(radius * 3));
  const arcGeometry = new THREE.TorusGeometry(radius, 0.45, 10, arcSegments, 2 * halfSweep);
  const arc = new THREE.Mesh(arcGeometry, arcMaterial);
  arc.rotation.z = Math.atan2(normal[1], normal[0]) - halfSweep;

  const knobMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0a640,
    emissive: DEFAULT_MARKER.orangeGlow,
    roughness: 0.48,
    metalness: 0.03,
  });
  const knobGeometry = new THREE.SphereGeometry(1.8, 20, 16);
  const knob = new THREE.Mesh(knobGeometry, knobMaterial);
  const directionX = normal[0] * Math.cos(angle) - normal[1] * Math.sin(angle);
  const directionY = normal[0] * Math.sin(angle) + normal[1] * Math.cos(angle);
  knob.position.set(directionX * radius, directionY * radius, 0);

  assembly.add(arc, knob);
  assembly.position.set(origin[0], origin[1], height);
  assembly.userData = {
    role: 'accessory-rotation-control',
    index,
    height,
    startAngle: angle,
    accessory,
    baseNormal: normal.slice(),
    radius,
  };
  return assembly;
}

export function createDirectionalHandle(THREE, colour) {
  const group = new THREE.Group();
  const shaftMaterial = new THREE.MeshStandardMaterial({
    color: DEFAULT_MARKER.orange,
    emissive: DEFAULT_MARKER.softGlow,
    roughness: 0.42,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 7, 14), shaftMaterial);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 3.5;

  const tip = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.5, 20), shaftMaterial);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 9;

  const terminal = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 20, 16),
    new THREE.MeshStandardMaterial({ color: colour, roughness: 0.54, metalness: 0.02 }),
  );
  group.add(shaft, tip, terminal);
  group.userData.role = 'directional-handle';
  return group;
}

export function scheduleGhostExpiry(ghost, expire, delay = 60_000) {
  if (!ghost || typeof expire !== 'function') return null;
  if (ghost.userData?.espera != null) clearTimeout(ghost.userData.espera);
  const timer = setTimeout(() => {
    if (ghost.userData?.espera !== timer) return;
    delete ghost.userData.espera;
    expire(ghost);
  }, Math.max(0, Number(delay) || 0));
  ghost.userData ??= {};
  ghost.userData.espera = timer;
  return timer;
}

export function activateFinishedPartPreview(viewer, partCount, floorResolver) {
  const hasGeometry = Number(partCount) > 0;
  viewer._piso = hasGeometry ? floorResolver() - 0.05 : 0;
  viewer.liviano = false;

  // Keep the visual state transitions ordered: material visibility first,
  // then editable markers, then the one-time camera fit.
  const refreshSteps = [viewer.aplicarModo, viewer._asas];
  for (const refresh of refreshSteps) refresh?.call(viewer);

  if (hasGeometry && !viewer._encuadrado) {
    viewer.encuadrar();
    viewer._encuadrado = true;
  }
}
