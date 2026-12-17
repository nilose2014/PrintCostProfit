/**
 * Small, dependency-free 3D vector primitives shared by MoldLab geometry modules.
 * Inputs are finite numeric triples; callers own validation at their API boundary.
 */
export function cross3(a, b) {
  const [ax, ay, az] = a;
  const [bx, by, bz] = b;
  return [
    (ay * bz) - (az * by),
    (az * bx) - (ax * bz),
    (ax * by) - (ay * bx),
  ];
}

export function dot3(a, b) {
  return (a[0] * b[0]) + (a[1] * b[1]) + (a[2] * b[2]);
}

export function subtract3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function normalize3(value, epsilon = 1e-12) {
  const length = Math.hypot(value[0], value[1], value[2]);
  return length > epsilon ? value.map((component) => component / length) : [0, 0, 0];
}

/** Write an unnormalised cross product into a reusable numeric buffer. */
export function cross3Into(target, offset, ax, ay, az, bx, by, bz) {
  target[offset] = (ay * bz) - (az * by);
  target[offset + 1] = (az * bx) - (ax * bz);
  target[offset + 2] = (ax * by) - (ay * bx);
  return target;
}
