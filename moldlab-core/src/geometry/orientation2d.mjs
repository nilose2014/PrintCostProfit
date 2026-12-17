/** PCP-owned 2D orientation predicates. Coordinates are Cartesian [x, y]. */
export function signedTurn2D(origin, first, second) {
  const ax = first[0] - origin[0];
  const ay = first[1] - origin[1];
  const bx = second[0] - origin[0];
  const by = second[1] - origin[1];
  return ax * by - ay * bx;
}

/** Inclusive point-in-triangle test, independent of vertex winding. */
export function pointInTriangle2D(point, a, b, c, epsilon = 1e-8) {
  const ab = signedTurn2D(a, b, point);
  const bc = signedTurn2D(b, c, point);
  const ca = signedTurn2D(c, a, point);
  const hasNegative = ab < -epsilon || bc < -epsilon || ca < -epsilon;
  const hasPositive = ab > epsilon || bc > epsilon || ca > epsilon;
  return !(hasNegative && hasPositive);
}
