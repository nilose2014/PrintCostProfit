'use strict';

const SLOT_LETTERS = ['A', 'B', 'C', 'D'];

function cfsSlotChannel(value) {
  const text = String(value ?? '').trim().toUpperCase();
  const match = text.match(/^T?([1-4])([A-D])$/);
  if (!match) return null;
  return (Number(match[1]) - 1) * 4 + SLOT_LETTERS.indexOf(match[2]) + 1;
}

/**
 * Builds the K2 virtual-tool -> physical-CFS-slot map from Moonraker's box.map.
 * Stock K2 firmware uses T0..T15 => T1A..T4D by default. When box.map provides
 * a remap, its value is the actual physical CFS address for that virtual slot.
 * Missing entries retain the stock mapping; explicit empty/invalid entries are
 * omitted so the caller cannot guess a different spool.
 */
function buildCrealityCfsToolSlotMap(boxMap) {
  const result = Object.create(null);
  const isPlainObject = !!boxMap && typeof boxMap === 'object' && !Array.isArray(boxMap);
  const isArray = Array.isArray(boxMap);

  for (let toolId = 0; toolId < 16; toolId += 1) {
    const defaultAddress = `T${Math.floor(toolId / 4) + 1}${SLOT_LETTERS[toolId % 4]}`;
    let hasEntry = false;
    let rawTarget;
    if (isArray && toolId < boxMap.length) {
      hasEntry = true;
      rawTarget = boxMap[toolId];
    } else if (isPlainObject && Object.prototype.hasOwnProperty.call(boxMap, defaultAddress)) {
      hasEntry = true;
      rawTarget = boxMap[defaultAddress];
    }

    if (!hasEntry) {
      result[String(toolId)] = toolId + 1;
      continue;
    }
    const channel = cfsSlotChannel(rawTarget);
    if (channel !== null) result[String(toolId)] = channel;
  }
  return result;
}

module.exports = { cfsSlotChannel, buildCrealityCfsToolSlotMap };
