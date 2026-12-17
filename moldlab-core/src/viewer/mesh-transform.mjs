/**
 * Parametric transforms for imported/editable 3D meshes.
 * Coordinates and dimensions are millimetres; rotations are degrees.
 * The THREE namespace is injected so the module stays testable and reusable.
 */
const AXES = Object.freeze(['x', 'y', 'z']);
const finite = (value, label) => {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`${label} must be a finite number.`);
  return number;
};
const vector = (source, label) => Object.fromEntries(AXES.map((axis) => [axis, finite(source?.[axis] ?? 0, `${label}.${axis}`)]));

export function readMeshTransform(object) {
  if (!object?.position || !object?.rotation || !object?.scale) throw new TypeError('A mesh with position, rotation and scale is required.');
  const degrees = 180 / Math.PI;
  return {
    position: vector(object.position, 'position'),
    rotation: Object.fromEntries(AXES.map((axis) => [axis, Math.round(finite(object.rotation[axis] ?? 0, `rotation.${axis}`) * degrees * 1e9) / 1e9])),
    scale: vector(object.scale, 'scale'),
  };
}

export function setMeshTransform(object, transform = {}) {
  if (!object?.position || !object?.rotation || !object?.scale) throw new TypeError('A mesh with position, rotation and scale is required.');
  const current = readMeshTransform(object);
  const next = {
    position: { ...current.position, ...vector({ ...current.position, ...(transform.position || {}) }, 'position') },
    rotation: { ...current.rotation, ...vector({ ...current.rotation, ...(transform.rotation || {}) }, 'rotation') },
    scale: { ...current.scale, ...vector({ ...current.scale, ...(transform.scale || {}) }, 'scale') },
  };
  if (AXES.some((axis) => next.scale[axis] <= 0)) throw new RangeError('Scale values must be greater than zero.');
  const radians = Math.PI / 180;
  object.position.set(next.position.x, next.position.y, next.position.z);
  object.rotation.set(next.rotation.x * radians, next.rotation.y * radians, next.rotation.z * radians);
  object.scale.set(next.scale.x, next.scale.y, next.scale.z);
  object.updateMatrixWorld?.(true);
  return readMeshTransform(object);
}

export function measureMeshDimensions(THREE, object) {
  if (!THREE?.Box3 || !object) throw new TypeError('THREE.Box3 and a mesh are required.');
  object.updateMatrixWorld?.(true);
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty?.()) throw new RangeError('The mesh has no measurable geometry.');
  const size = bounds.getSize(new THREE.Vector3());
  const min = bounds.min;
  const max = bounds.max;
  return {
    x: finite(size.x, 'dimensions.x'), y: finite(size.y, 'dimensions.y'), z: finite(size.z, 'dimensions.z'),
    min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z },
  };
}

/** Resize to exact world-space X/Y/Z dimensions; lockRatio keeps the largest relative change. */
export function resizeMeshToDimensions(THREE, object, dimensions, { lockRatio = false } = {}) {
  const measured = measureMeshDimensions(THREE, object);
  const requested = vector({ x: dimensions?.x ?? measured.x, y: dimensions?.y ?? measured.y, z: dimensions?.z ?? measured.z }, 'dimensions');
  if (AXES.some((axis) => requested[axis] <= 0 || measured[axis] <= 0)) throw new RangeError('Mesh dimensions must be greater than zero.');
  let factors = Object.fromEntries(AXES.map((axis) => [axis, requested[axis] / measured[axis]]));
  if (lockRatio) {
    // Use the axis changed furthest from its current size as the uniform factor.
    // This lets a single edited dimension resize all three axes proportionally.
    const drivingAxis = AXES.reduce((best, axis) =>
      Math.abs(Math.log(factors[axis])) > Math.abs(Math.log(factors[best])) ? axis : best, AXES[0]);
    const factor = factors[drivingAxis];
    factors = Object.fromEntries(AXES.map((axis) => [axis, factor]));
  }
  object.scale.multiply(new THREE.Vector3(factors.x, factors.y, factors.z));
  object.updateMatrixWorld?.(true);
  return measureMeshDimensions(THREE, object);
}

export function placeMeshOnBed(THREE, object, { centerXY = false, bedX = 0, bedY = 0 } = {}) {
  const bounds = measureMeshDimensions(THREE, object);
  if (centerXY) {
    object.position.x += finite(bedX, 'bedX') - (bounds.min.x + bounds.max.x) / 2;
    object.position.y += finite(bedY, 'bedY') - (bounds.min.y + bounds.max.y) / 2;
  }
  object.position.z -= bounds.min.z;
  object.updateMatrixWorld?.(true);
  return measureMeshDimensions(THREE, object);
}

export function duplicateMeshArray(object, { countX = 1, countY = 1, countZ = 1, spacingX = 0, spacingY = 0, spacingZ = 0 } = {}) {
  if (typeof object?.clone !== 'function') throw new TypeError('The mesh must support clone().');
  const counts = { x: countX, y: countY, z: countZ };
  for (const axis of AXES) {
    counts[axis] = Math.floor(finite(counts[axis], `count${axis.toUpperCase()}`));
    if (counts[axis] < 1 || counts[axis] > 100) throw new RangeError('Array counts must be between 1 and 100.');
  }
  const spacing = { x: finite(spacingX, 'spacingX'), y: finite(spacingY, 'spacingY'), z: finite(spacingZ, 'spacingZ') };
  const copies = [];
  for (let z = 0; z < counts.z; z++) for (let y = 0; y < counts.y; y++) for (let x = 0; x < counts.x; x++) {
    const copy = object.clone(true);
    copy.position.x += x * spacing.x;
    copy.position.y += y * spacing.y;
    copy.position.z += z * spacing.z;
    copy.updateMatrixWorld?.(true);
    copies.push(copy);
  }
  return copies;
}
