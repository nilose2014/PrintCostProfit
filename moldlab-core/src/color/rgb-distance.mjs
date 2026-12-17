// PCP / MoldLab Core — shared RGB metric. Inputs are RGB triples in the same channel space.
// Squared Euclidean distance preserves nearest-colour ordering without a square root.
export function squaredRgbDistance(left, right) {
  const red = left[0] - right[0];
  const green = left[1] - right[1];
  const blue = left[2] - right[2];
  return red * red + green * green + blue * blue;
}
