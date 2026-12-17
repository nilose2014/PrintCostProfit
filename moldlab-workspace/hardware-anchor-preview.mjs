/**
 * Coordinate bridge for projecting editor-space hardware anchors over the
 * physically oriented front-face mesh in the interactive 3D preview.
 * This changes preview/pointer coordinates only; fabrication remains owned
 * by MoldLab Core and consumes the saved perimeter position and outer offset.
 */
export function rotateSourcePointForPullAxis(point, axis = 'z+') {
  if (!Array.isArray(point) || point.length < 3) throw new TypeError('Expected a 3D source point.');
  const [x, y, z] = point.map(Number);
  if (![x, y, z].every(Number.isFinite)) throw new TypeError('Source point must contain finite coordinates.');
  switch (String(axis).toLowerCase()) {
    case 'x+': return [-z, y, x];
    case 'x-': return [z, y, -x];
    case 'y+': return [x, -z, y];
    case 'y-': return [x, z, -y];
    case 'z-': return [x, -y, -z];
    case 'z+': case 'auto': case '': case 'undefined': case 'null': return [x, y, z];
    default: throw new RangeError(`Unsupported pull axis: ${axis}`);
  }
}

export function transformSourcePointToHardwarePreview(point, { axis = 'z+', frontOffset = 0, zOffset = 0 } = {}) {
  const rotated = rotateSourcePointForPullAxis(point, axis);
  return [rotated[0] + (Number(frontOffset) || 0), rotated[1], rotated[2] + (Number(zOffset) || 0)];
}

export function transformPreviewPointToSource(point, { axis = 'z+', frontOffset = 0, zOffset = 0 } = {}) {
  if (!Array.isArray(point) || point.length < 3) throw new TypeError('Expected a 3D preview point.');
  const x = Number(point[0]) - (Number(frontOffset) || 0);
  const y = Number(point[1]);
  const z = Number(point[2]) - (Number(zOffset) || 0);
  if (![x, y, z].every(Number.isFinite)) throw new TypeError('Preview point must contain finite coordinates.');
  switch (String(axis).toLowerCase()) {
    case 'x+': return [z, y, -x];
    case 'x-': return [-z, y, x];
    case 'y+': return [x, z, -y];
    case 'y-': return [x, -z, y];
    case 'z-': return [x, -y, -z];
    case 'z+': case 'auto': case '': case 'undefined': case 'null': return [x, y, z];
    default: throw new RangeError(`Unsupported pull axis: ${axis}`);
  }
}

export function pullAxisPreviewPlaneNormal(axis = 'z+') {
  return rotateSourcePointForPullAxis([0, 0, 1], axis);
}

/** Keep the exact point grabbed on a hardware handle under the pointer. */
export function getHardwareAnchorGrabOffset(anchorWorld, pointerWorld) {
  if (!Array.isArray(anchorWorld) || !Array.isArray(pointerWorld) || anchorWorld.length < 3 || pointerWorld.length < 3) {
    throw new TypeError('Expected 3D anchor and pointer coordinates.');
  }
  const offset = anchorWorld.slice(0, 3).map((value, index) => Number(value) - Number(pointerWorld[index]));
  if (!offset.every(Number.isFinite)) throw new TypeError('Anchor grab coordinates must be finite.');
  return offset;
}

export function applyHardwareAnchorGrabOffset(pointerWorld, grabOffset) {
  if (!Array.isArray(pointerWorld) || !Array.isArray(grabOffset) || pointerWorld.length < 3 || grabOffset.length < 3) {
    throw new TypeError('Expected 3D pointer coordinates and grab offset.');
  }
  const point = pointerWorld.slice(0, 3).map((value, index) => Number(value) + Number(grabOffset[index]));
  if (!point.every(Number.isFinite)) throw new TypeError('Pointer coordinates and grab offset must be finite.');
  return point;
}


/**
 * Transform an accessory's preview buffers during pointer movement without
 * sending the complete design back through MoldLab Core. The source buffers
 * are never mutated, so every pointer frame is calculated from a stable base.
 */
export function transformHardwarePreviewMeshData(vertices, normals, {
  pivot = [0, 0, 0], translation = [0, 0, 0], axis = [0, 0, 1], angle = 0,
} = {}) {
  if (!(vertices instanceof Float32Array) || vertices.length % 3) throw new TypeError('Expected a valid accessory vertex buffer.');
  const rotate = (source, vector) => {
    const [x, y, z] = vector;
    const dot = x * source[0] + y * source[1] + z * source[2];
    const cross = [y * source[2] - z * source[1], z * source[0] - x * source[2], x * source[1] - y * source[0]];
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    return [
      source[0] * cosine + cross[0] * sine + x * dot * (1 - cosine),
      source[1] * cosine + cross[1] * sine + y * dot * (1 - cosine),
      source[2] * cosine + cross[2] * sine + z * dot * (1 - cosine),
    ];
  };
  const axisLength = Math.hypot(Number(axis[0]), Number(axis[1]), Number(axis[2]));
  const normalisedAxis = axisLength > 1e-9
    ? [Number(axis[0]) / axisLength, Number(axis[1]) / axisLength, Number(axis[2]) / axisLength]
    : [0, 0, 1];
  const origin = pivot.slice(0, 3).map(Number);
  const shift = translation.slice(0, 3).map(Number);
  if (origin.length !== 3 || shift.length !== 3 || ![...origin, ...shift, angle].every(Number.isFinite)) {
    throw new TypeError('Accessory preview transform must contain finite coordinates.');
  }
  const transformed = new Float32Array(vertices.length);
  for (let index = 0; index < vertices.length; index += 3) {
    const local = [vertices[index] - origin[0], vertices[index + 1] - origin[1], vertices[index + 2] - origin[2]];
    const point = rotate(local, normalisedAxis);
    transformed[index] = point[0] + origin[0] + shift[0];
    transformed[index + 1] = point[1] + origin[1] + shift[1];
    transformed[index + 2] = point[2] + origin[2] + shift[2];
  }
  let transformedNormals = null;
  if (normals instanceof Float32Array && normals.length === vertices.length) {
    transformedNormals = new Float32Array(normals.length);
    for (let index = 0; index < normals.length; index += 3) {
      const normal = rotate([normals[index], normals[index + 1], normals[index + 2]], normalisedAxis);
      transformedNormals[index] = normal[0];
      transformedNormals[index + 1] = normal[1];
      transformedNormals[index + 2] = normal[2];
    }
  }
  return { vertices: transformed, normals: transformedNormals };
}
