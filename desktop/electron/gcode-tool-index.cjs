'use strict';

/**
 * Return logical tool IDs explicitly selected by standalone G-code commands.
 * Lines inside comments/thumbnails are ignored. Creality Print writes commands
 * such as T0, T1, T2 and T4 on their own lines; these are not physical CFS slots.
 */
function extractUsedGcodeTools(source) {
  const ids = new Set();
  const text = String(source || '');
  const pattern = /^\s*T(\d+)\s*(?:;[^\r\n]*)?$/gim;
  let match;
  while ((match = pattern.exec(text))) ids.add(Number(match[1]));
  return ids;
}

/**
 * Resolve the physical extruder used by each logical filament index.
 * `filament_map` is 1-based: repeated values mean several logical materials
 * share one physical extruder (for example a single-nozzle CFS printer).
 * It is deliberately separate from `Tn`, which remains a logical G-code tool.
 */
function parseGcodeFilamentMap(source, filamentCount) {
  const text = String(source || '');
  const match = text.match(/^\s*;\s*filament_map\s*=\s*([^\r\n]+)/im);
  const values = match
    ? match[1].split(/[;,]/).map(value => {
      const parsed = Number(String(value).trim());
      return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    })
    : [];
  const singleExtruderMultiMaterial = /^\s*;\s*single_extruder_multi_material\s*=\s*(?:1|true)\s*$/im.test(text);
  const count = Math.max(0, Math.min(256, Math.floor(Number(filamentCount) || 0)));
  const extruders = Array.from({ length: count }, (_, index) => {
    if (values[index] !== undefined && values[index] !== null) return values[index];
    if (singleExtruderMultiMaterial) return 1;
    // Preserve legacy fallback for slicers that publish neither mapping nor
    // single-extruder metadata. Never use Tn as a physical extruder number.
    return index + 1;
  });
  return { extruders, hasExplicitMap: values.length > 0, singleExtruderMultiMaterial };
}

module.exports = { extractUsedGcodeTools, parseGcodeFilamentMap };
