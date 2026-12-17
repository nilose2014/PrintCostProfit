/** Translate the 3D viewer target over the printer-bed XY plane. */
export function panThermoformViewTarget({ target, yaw, distance, canvasHeight, deltaX, deltaY, fovRadians = Math.PI / 4.5 }) {
  const centre = Array.isArray(target) && target.length >= 3
    ? target.slice(0, 3).map(Number)
    : [0, 0, 0];
  const safeYaw = Number.isFinite(Number(yaw)) ? Number(yaw) : 0;
  const safeDistance = Math.max(0.1, Number(distance) || 0.1);
  const safeHeight = Math.max(1, Number(canvasHeight) || 1);
  const dx = Number(deltaX) || 0;
  const dy = Number(deltaY) || 0;
  const scale = 2 * safeDistance * Math.tan(fovRadians / 2) / safeHeight;
  const right = [-Math.sin(safeYaw), Math.cos(safeYaw)];
  const forward = [-Math.cos(safeYaw), -Math.sin(safeYaw)];
  return [
    centre[0] - right[0] * dx * scale + forward[0] * dy * scale,
    centre[1] - right[1] * dx * scale + forward[1] * dy * scale,
    centre[2],
  ];
}
