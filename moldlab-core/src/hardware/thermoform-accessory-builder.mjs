/** Dispatch native thermoform accessory solids to their dedicated hardware builders. */
import { buildCatalogueHardware } from './catalogue-components.mjs?build=2.1.0';
import { buildThermoformHinge } from './thermoform-hinge.mjs?build=2.1.0';
import { buildThermoformNeck } from './thermoform-neck.mjs?build=2.1.0';

export function buildThermoformAccessorySolids(runtime, accessories, sheetThicknessMm = 0.6, { includeRear = false, baseThicknessMm = 6 } = {}) {
  if (!Array.isArray(accessories)) return [];
  const parts = [];
  let sequence = 0;
  for (const accessory of accessories) {
    if (!accessory || typeof accessory !== 'object') continue;
    if (accessory.tipo === 'cuello') {
      parts.push(...buildThermoformNeck(runtime, accessory, { includeRear, sheetThicknessMm }));
    } else if (accessory.tipo === 'bisagra') {
      parts.push(...buildThermoformHinge(runtime, accessory, sequence++));
    } else {
      parts.push(...buildCatalogueHardware(runtime, accessory, { sheetThicknessMm, baseThicknessMm }));
    }
  }
  return parts;
}
