/** Palette-specific projections and reversible group operations owned by MoldLab. */

function isSelectableEntry(entry) {
  return Boolean(entry) && entry.juntadoEn == null && !entry.quitado && entry.grupo == null;
}

export function filamentColourSequence(palette) {
  const sequence = [];
  for (let slot = 0; slot < (palette?.length ?? 0); slot += 1) {
    const sample = palette[slot];
    if (isSelectableEntry(sample) && typeof sample.color === 'string') sequence.push(sample.color);
  }
  return sequence;
}

export function collectPaletteFamilyCandidates(palette, areas, borderSlot = null) {
  const all = [];
  const excludingBorder = [];
  for (let slot = 0; slot < (palette?.length ?? 0); slot += 1) {
    const sample = palette[slot];
    if (!isSelectableEntry(sample)) continue;
    const record = {
      color: sample.color,
      area: Number(areas?.[slot]?.parte) || 0,
      index: slot,
    };
    all.push(record);
    if (slot !== borderSlot) excludingBorder.push(record);
  }
  return { all, excludingBorder };
}

/**
 * Restores the source slots of a deleted merged group and remaps pixel-level
 * overrides in one pure operation. The caller commits both outputs together.
 */
export function restorePaletteGroupSources(palette, members, sourceOverrides) {
  const originBySlot = new Map();
  for (const member of members ?? []) originBySlot.set(member.k, member.c.de);

  const nextPalette = (palette ?? []).slice();
  for (const { c, k } of members ?? []) {
    nextPalette[k] = { ...c, juntadoEn: c.de };
  }

  const nextOverrides = Int16Array.from(sourceOverrides ?? []);
  for (let pixel = 0; pixel < nextOverrides.length; pixel += 1) {
    const origin = originBySlot.get(nextOverrides[pixel]);
    if (origin !== undefined) nextOverrides[pixel] = origin;
  }
  return { palette: nextPalette, overrides: nextOverrides };
}
