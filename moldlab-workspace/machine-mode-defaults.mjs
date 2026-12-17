/** Pick a sensible first print mode from the analyzed palette unless the user chose one. */
export function inferMachineModeFromPalette(palette = []) {
  const colours = new Set((Array.isArray(palette) ? palette : [])
    .map((entry) => String(entry?.color ?? entry ?? '').trim().toUpperCase())
    .filter((value) => /^#[0-9A-F]{6}$/.test(value)));
  return colours.size > 1 ? 'multicolor' : 'monocolor';
}
