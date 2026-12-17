import { isSeparatelyPrintableThermoformAccessory } from './accessory-export.mjs?build=2.1.0';

export function annotateAccessoryMeshes(parts) {
  return parts.map((item) => {
    const match = String(item.id || '').match(/^tf-accessory-(\d+)-/);
    const accessoryIndex = match ? Number(match[1]) - 1 : -1;
    const printableSeparately = isSeparatelyPrintableThermoformAccessory(item);
    return { ...item, accessoryIndex, printableSeparately, metadata: { ...item.metadata, accessoryIndex, printableSeparately } };
  });
}
