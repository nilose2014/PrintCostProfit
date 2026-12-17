'use strict';

function splitList(value) {
  return String(value || '').split(/[;,]/).map(item => item.trim()).filter(Boolean);
}

function numberList(value) {
  return splitList(value).map(item => Number(item.replace(',', '.'))).filter(item => Number.isFinite(item) && item >= 0);
}

function findFirst(lines, patterns) {
  for (const pattern of patterns) {
    for (const line of lines) {
      const match = line.match(pattern);
      if (match && match[1] !== undefined) return match[1].trim();
    }
  }
  return '';
}

function parseDurationSeconds(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return null;
  const clock = text.match(/^(?:(\d+)\s*days?\s*)?(?:(\d+)\s*:\s*)?(\d{1,2})\s*:\s*(\d{1,2})(?:\s*:\s*(\d{1,2}))?$/i);
  if (clock) {
    const days = Number(clock[1] || 0);
    const hours = Number(clock[2] || 0);
    const minutes = Number(clock[3] || 0);
    const seconds = Number(clock[4] || 0);
    const fourth = clock[5] === undefined ? null : Number(clock[5]);
    const total = fourth === null
      ? days * 86400 + hours * 3600 + minutes * 60 + seconds
      : days * 86400 + Number(clock[2] || 0) * 3600 + Number(clock[3] || 0) * 60 + Number(clock[4] || 0);
    return Number.isFinite(total) && total > 0 ? total : null;
  }
  const tokens = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(d|day|days|h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g)];
  if (tokens.length) {
    let total = 0;
    for (const match of tokens) {
      const amount = Number(match[1]);
      const unit = match[2];
      const multiplier = /^d/.test(unit) ? 86400 : (/^(?:h|hr|hour)/.test(unit) ? 3600 : (/^(?:m|min|minute)/.test(unit) ? 60 : 1));
      total += amount * multiplier;
    }
    return Number.isFinite(total) && total > 0 ? total : null;
  }
  const numeric = text.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)$/i);
  if (numeric) {
    const seconds = Number(numeric[1]);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }
  return null;
}

function parseBambuGcodeMetadata(source) {
  const text = Buffer.isBuffer(source) ? source.toString('utf8') : String(source || '');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  // Bambu Studio writes a colon after the grams unit, unlike the equals sign
  // used by several Klipper/Orca metadata variants.
  const gramsRaw = findFirst(lines, [
    /^;\s*total\s+filament\s+weight\s*\[g\]\s*[:=]\s*(.+)$/i,
    /^;\s*total\s+filament\s+used\s*\[g\]\s*[:=]\s*(.+)$/i,
    /^;\s*filament\s+(?:weight|mass)\s*(?:\[g\]|\(g\)|\(grams?\))?\s*[:=]\s*(.+)$/i,
    /^;\s*filament_weights\s*[:=]\s*(.+)$/i,
  ]);
  const colorsRaw = findFirst(lines, [
    /^;\s*filament_colour\s*[:=]\s*(.+)$/i,
    /^;\s*filament_color\s*[:=]\s*(.+)$/i,
    /^;\s*extruder_colour\s*[:=]\s*(.+)$/i,
    /^;\s*extruder_color\s*[:=]\s*(.+)$/i,
  ]);
  const typesRaw = findFirst(lines, [
    /^;\s*filament_type\s*[:=]\s*(.+)$/i,
    /^;\s*filament\s+type\s*[:=]\s*(.+)$/i,
    /^;\s*material_type\s*[:=]\s*(.+)$/i,
  ]);
  // Bambu Studio may put both values on one header line, for example:
  // `; model printing time: 22m 40s; total estimated time: 28m 55s`.
  // Prefer the total estimate and capture only its value before the next `;`.
  const captureLabelValue = (label) => {
    for (const line of lines) {
      const match = line.match(new RegExp(`(?:^;\\s*|;\\s*)${label}\\s*[:=]\\s*([^;]+)`, 'i'));
      if (match?.[1]) return match[1].trim();
    }
    return '';
  };
  const timeRaw = captureLabelValue('total\\s+estimated\\s+time')
    || captureLabelValue('model\\s+printing\\s+time')
    || findFirst(lines, [
      /^;\s*estimated\s+printing\s+time(?:\s*\([^)]*\))?\s*[:=]\s*([^;]+)/i,
      /^;\s*estimated_time\s*[:=]\s*([^;]+)/i,
    ]);
  const totalTimeSeconds = parseDurationSeconds(timeRaw);
  return {
    gramsRaw,
    grams: numberList(gramsRaw),
    colors: splitList(colorsRaw),
    types: splitList(typesRaw),
    estimatedTimeRaw: timeRaw,
    estimatedTimeSeconds: totalTimeSeconds,
    estimatedHours: totalTimeSeconds === null ? 0 : totalTimeSeconds / 3600,
    format: gramsRaw ? 'bambu-gcode-header' : 'unknown',
  };
}

module.exports = { parseBambuGcodeMetadata, parseDurationSeconds, splitList, numberList };
