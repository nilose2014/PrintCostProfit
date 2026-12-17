import { Color } from 'three';

/**
 * PCP MoldLab SVG import adapter.
 *
 * This module is an independent, bounded SVG subset reader authored for MoldLab.
 * It converts filled SVG primitives and paths into millimetre contours. It does
 * not perform vector booleans or region generation; those operations belong to
 * MoldLab's vector-document engine.
 *
 * Supported geometry: path commands M/L/H/V/C/S/Q/T/A/Z, rect, circle,
 * ellipse, polygon and polyline. Supported transforms: matrix, translate,
 * scale, rotate, skewX and skewY. External entities, scripts, filters, masks,
 * linked images and <use> references are intentionally not resolved.
 */

const SVG_LENGTH_UNITS = new Map([
  ['px', 25.4 / 96],
  ['pt', 25.4 / 72],
  ['pc', 25.4 / 6],
  ['mm', 1],
  ['cm', 10],
  ['in', 25.4],
  ['q', 0.25],
]);
const DEFAULT_SVG_UNIT = 'px';
function svgUnitScale(unit) {
  return SVG_LENGTH_UNITS.get(unit) ?? SVG_LENGTH_UNITS.get(DEFAULT_SVG_UNIT);
}
function isNonDrawableSvgElement(tagName) {
  switch (String(tagName || '').toLowerCase()) {
    case 'defs': case 'clippath': case 'mask': case 'symbol': case 'marker':
    case 'pattern': case 'lineargradient': case 'radialgradient': case 'filter':
    case 'metadata': case 'title': case 'desc': case 'style': case 'script':
    case 'foreignobject':
      return true;
    default:
      return false;
  }
}
const SVG_GROUPS = new Set(['svg', 'g', 'a', 'switch']);
const STYLE_PROPERTIES = new Set(['fill', 'fill-rule', 'fill-opacity', 'opacity', 'display', 'visibility', 'stroke']);
const SVG_COLOUR_KEYWORDS = Color.NAMES;
const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);
const EPSILON = 1e-8;

function decodeEntities(value) {
  return String(value).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity) => {
    const key = entity.toLowerCase();
    if (key === 'amp') return '&';
    if (key === 'lt') return '<';
    if (key === 'gt') return '>';
    if (key === 'quot') return '"';
    if (key === 'apos') return "'";
    const point = key.startsWith('#x') ? Number.parseInt(key.slice(2), 16) : Number.parseInt(key.slice(1), 10);
    if (!Number.isInteger(point) || point < 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return whole;
    return String.fromCodePoint(point);
  });
}

function readTagEnd(source, start) {
  let quote = '';
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quote) { if (character === quote) quote = ''; }
    else if (character === '"' || character === "'") quote = character;
    else if (character === '>') return index;
  }
  throw new SyntaxError('SVG no válido: etiqueta sin cierre.');
}

function parseXmlTree(source) {
  if (typeof source !== 'string' || !source.trim()) throw new TypeError('El contenido SVG está vacío.');
  if (source.length > 12 * 1024 * 1024) throw new RangeError('El SVG supera el límite de 12 MB.');
  const documentNode = { tag: '#document', attrs: Object.create(null), children: [], text: '' };
  const stack = [documentNode];
  let cursor = 0;
  while (cursor < source.length) {
    const open = source.indexOf('<', cursor);
    if (open < 0) {
      stack.at(-1).text += decodeEntities(source.slice(cursor));
      break;
    }
    if (open > cursor) stack.at(-1).text += decodeEntities(source.slice(cursor, open));
    if (source.startsWith('<!--', open)) {
      const end = source.indexOf('-->', open + 4);
      if (end < 0) throw new SyntaxError('SVG no válido: comentario sin cierre.');
      cursor = end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', open)) {
      const end = source.indexOf(']]>', open + 9);
      if (end < 0) throw new SyntaxError('SVG no válido: sección CDATA sin cierre.');
      stack.at(-1).text += source.slice(open + 9, end);
      cursor = end + 3;
      continue;
    }
    if (source.startsWith('<?', open)) {
      const end = source.indexOf('?>', open + 2);
      if (end < 0) throw new SyntaxError('SVG no válido: instrucción XML sin cierre.');
      cursor = end + 2;
      continue;
    }
    if (/^<!doctype\b/i.test(source.slice(open, open + 12)) || source.startsWith('<!', open)) {
      const end = readTagEnd(source, open + 2);
      cursor = end + 1;
      continue;
    }
    const end = readTagEnd(source, open + 1);
    const raw = source.slice(open + 1, end).trim();
    cursor = end + 1;
    if (!raw) continue;
    if (raw.startsWith('/')) {
      const closeName = raw.slice(1).trim().split(/[\s/>]/, 1)[0].replace(/^svg:/i, '').toLowerCase();
      let found = -1;
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index].tag === closeName) { found = index; break; }
      }
      if (found < 0) throw new SyntaxError(`SVG no válido: cierre inesperado de </${closeName}>.`);
      stack.length = found;
      continue;
    }
    const selfClosing = /\/\s*$/.test(raw);
    const body = selfClosing ? raw.replace(/\/\s*$/, '').trim() : raw;
    const match = /^([^\s/>]+)/.exec(body);
    if (!match) continue;
    const rawName = match[1];
    const tag = rawName.replace(/^svg:/i, '').toLowerCase();
    const attrs = Object.create(null);
    const attributeText = body.slice(rawName.length);
    const attrPattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let attrMatch;
    while ((attrMatch = attrPattern.exec(attributeText))) attrs[attrMatch[1].toLowerCase()] = decodeEntities(attrMatch[2] ?? attrMatch[3] ?? '');
    const node = { tag, attrs, children: [], text: '' };
    stack.at(-1).children.push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length > 1) throw new SyntaxError(`SVG no válido: falta cerrar <${stack.at(-1).tag}>.`);
  return documentNode;
}

function findFirst(node, tag) {
  if (node.tag === tag) return node;
  for (const child of node.children) { const result = findFirst(child, tag); if (result) return result; }
  return null;
}
function walk(node, visit) { visit(node); for (const child of node.children) walk(child, visit); }
function numericList(value) { return (String(value ?? '').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).map(Number).filter(Number.isFinite); }
function parseLength(value, fallback = null, reference = null) {
  if (value == null || value === '') return fallback;
  const match = /^\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(amount)) return fallback;
  if (unit === '%') return reference == null ? fallback : amount * reference / 100;
  return amount * svgUnitScale(unit);
}

function parseDeclarations(source) {
  const declarations = Object.create(null);
  for (const fragment of String(source ?? '').split(';')) {
    const split = fragment.indexOf(':');
    if (split <= 0) continue;
    const property = fragment.slice(0, split).trim().toLowerCase();
    if (STYLE_PROPERTIES.has(property)) declarations[property] = fragment.slice(split + 1).replace(/!important\s*$/i, '').trim();
  }
  return declarations;
}
function parseStyleRules(source) {
  const output = [];
  const clean = String(source ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = pattern.exec(clean))) {
    const declarations = parseDeclarations(match[2]);
    for (const selector of match[1].split(',')) {
      const value = selector.trim();
      if (/^(?:[.#][\w-]+|[a-z][\w-]*)$/i.test(value)) output.push({ selector: value, declarations });
    }
  }
  return output;
}
function computedStyle(node, inherited, rules) {
  const value = { ...inherited };
  const apply = (source) => { for (const [key, val] of Object.entries(source)) if (STYLE_PROPERTIES.has(key) && val !== 'inherit') value[key] = val; };
  const attrs = Object.create(null);
  for (const key of STYLE_PROPERTIES) if (node.attrs[key] != null) attrs[key] = node.attrs[key];
  apply(attrs);
  const classes = String(node.attrs.class ?? '').split(/\s+/).filter(Boolean);
  for (const rule of rules) {
    const selector = rule.selector;
    const applies = selector.startsWith('.') ? classes.includes(selector.slice(1))
      : selector.startsWith('#') ? node.attrs.id === selector.slice(1)
        : node.tag === selector.toLowerCase();
    if (applies) apply(rule.declarations);
  }
  if (node.attrs.style) apply(parseDeclarations(node.attrs.style));
  return value;
}

function multiplyMatrix(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}
function parseTransform(value) {
  let matrix = [...IDENTITY];
  const transformPattern = /(matrix|translate|scale|rotate|skewx|skewy)\s*\(([^)]*)\)/gi;
  let match;
  while ((match = transformPattern.exec(String(value ?? '')))) {
    const operation = match[1].toLowerCase();
    const values = numericList(match[2]);
    let next = [...IDENTITY];
    if (operation === 'matrix' && values.length >= 6) next = values.slice(0, 6);
    else if (operation === 'translate') next = [1, 0, 0, 1, values[0] ?? 0, values[1] ?? 0];
    else if (operation === 'scale') next = [values[0] ?? 1, 0, 0, values[1] ?? values[0] ?? 1, 0, 0];
    else if (operation === 'rotate') {
      const radians = (values[0] ?? 0) * Math.PI / 180, cosine = Math.cos(radians), sine = Math.sin(radians);
      next = [cosine, sine, -sine, cosine, 0, 0];
      if (values.length >= 3) next = multiplyMatrix(multiplyMatrix([1, 0, 0, 1, values[1], values[2]], next), [1, 0, 0, 1, -values[1], -values[2]]);
    } else if (operation === 'skewx') next = [1, 0, Math.tan((values[0] ?? 0) * Math.PI / 180), 1, 0, 0];
    else if (operation === 'skewy') next = [1, Math.tan((values[0] ?? 0) * Math.PI / 180), 0, 1, 0, 0];
    matrix = multiplyMatrix(matrix, next);
  }
  return matrix;
}
function transformPoint(matrix, x, y) {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}

function flattenPath(data, tolerance) {
  const tokens = String(data ?? '').match(/[a-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || [];
  const paths = [];
  let cursor = 0, command = '', current = null, x = 0, y = 0, startX = 0, startY = 0;
  let cubicX = 0, cubicY = 0, quadX = 0, quadY = 0, previous = '';
  const isNumber = (token) => token !== undefined && !/^[a-df-z]$/i.test(token);
  const read = () => Number(tokens[cursor++]);
  const readFlag = () => {
    const token = tokens[cursor];
    if (token && token.length > 1 && /^[01]/.test(token) && !token.includes('.')) {
      tokens[cursor] = token.slice(1);
      return Number(token[0]);
    }
    return Number(tokens[cursor++]);
  };
  const begin = (px, py) => { current = [[px, py]]; paths.push(current); };
  const append = (px, py) => { if (!current) begin(x, y); current.push([px, py]); };
  const lineTo = (px, py) => { append(px, py); x = px; y = py; };
  const cubicTo = (x1, y1, x2, y2, x3, y3) => {
    const midpoint = (left, right) => [(left[0] + right[0]) * 0.5, (left[1] + right[1]) * 0.5];
    const flatEnough = (start, first, second, finish) => {
      const dx = finish[0] - start[0], dy = finish[1] - start[1];
      const chord = Math.hypot(dx, dy);
      const firstOffset = Math.hypot(first[0] - start[0], first[1] - start[1]);
      const secondOffset = Math.hypot(second[0] - start[0], second[1] - start[1]);
      if (chord <= EPSILON) return Math.max(firstOffset, secondOffset) <= tolerance;
      const firstError = Math.abs((first[0] - start[0]) * dy - (first[1] - start[1]) * dx) / chord;
      const secondError = Math.abs((second[0] - start[0]) * dy - (second[1] - start[1]) * dx) / chord;
      const polygonLength = firstOffset + Math.hypot(second[0] - first[0], second[1] - first[1])
        + Math.hypot(finish[0] - second[0], finish[1] - second[1]);
      return Math.max(firstError, secondError, (polygonLength - chord) * 0.25) <= tolerance;
    };
    const pending = [{
      start: [x, y], first: [x1, y1], second: [x2, y2], finish: [x3, y3], depth: 0,
    }];
    while (pending.length) {
      const curve = pending.pop();
      if (curve.depth >= 8 || flatEnough(curve.start, curve.first, curve.second, curve.finish)) {
        append(curve.finish[0], curve.finish[1]);
        continue;
      }
      const startFirst = midpoint(curve.start, curve.first);
      const firstSecond = midpoint(curve.first, curve.second);
      const secondFinish = midpoint(curve.second, curve.finish);
      const leftInner = midpoint(startFirst, firstSecond);
      const rightInner = midpoint(firstSecond, secondFinish);
      const split = midpoint(leftInner, rightInner);
      const depth = curve.depth + 1;
      pending.push({ start: split, first: rightInner, second: secondFinish, finish: curve.finish, depth });
      pending.push({ start: curve.start, first: startFirst, second: leftInner, finish: split, depth });
    }
    x = x3; y = y3;
  };
  const quadraticTo = (x1, y1, x2, y2) => cubicTo(x + (2 / 3) * (x1 - x), y + (2 / 3) * (y1 - y), x2 + (2 / 3) * (x1 - x2), y2 + (2 / 3) * (y1 - y2), x2, y2);
  const arcTo = (rxInput, ryInput, rotation, largeArc, sweep, endX, endY) => {
    let rx = Math.abs(rxInput), ry = Math.abs(ryInput);
    if (rx < EPSILON || ry < EPSILON || (Math.abs(endX - x) < EPSILON && Math.abs(endY - y) < EPSILON)) { lineTo(endX, endY); return; }
    const phi = rotation * Math.PI / 180, cosPhi = Math.cos(phi), sinPhi = Math.sin(phi);
    const dx = (x - endX) / 2, dy = (y - endY) / 2;
    const xp = cosPhi * dx + sinPhi * dy, yp = -sinPhi * dx + cosPhi * dy;
    const scale = xp * xp / (rx * rx) + yp * yp / (ry * ry);
    if (scale > 1) { const factor = Math.sqrt(scale); rx *= factor; ry *= factor; }
    const numerator = Math.max(0, rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp);
    const denominator = rx * rx * yp * yp + ry * ry * xp * xp;
    const sign = largeArc === sweep ? -1 : 1;
    const coefficient = denominator > EPSILON ? sign * Math.sqrt(numerator / denominator) : 0;
    const cxp = coefficient * rx * yp / ry, cyp = coefficient * -ry * xp / rx;
    const cx = cosPhi * cxp - sinPhi * cyp + (x + endX) / 2;
    const cy = sinPhi * cxp + cosPhi * cyp + (y + endY) / 2;
    const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const ux = (xp - cxp) / rx, uy = (yp - cyp) / ry;
    const vx = (-xp - cxp) / rx, vy = (-yp - cyp) / ry;
    let start = angle(1, 0, ux, uy), delta = angle(ux, uy, vx, vy);
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    const radius = Math.max(rx, ry);
    const maxAngle = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tolerance / Math.max(radius, tolerance))));
    const segments = Math.max(2, Math.min(360, Math.ceil(Math.abs(delta) / Math.max(maxAngle, 1e-3))));
    for (let index = 1; index <= segments; index += 1) {
      const a = start + delta * index / segments;
      if (index === segments) append(endX, endY);
      else append(cosPhi * rx * Math.cos(a) - sinPhi * ry * Math.sin(a) + cx, sinPhi * rx * Math.cos(a) + cosPhi * ry * Math.sin(a) + cy);
    }
    x = endX; y = endY;
  };

  while (cursor < tokens.length) {
    if (!isNumber(tokens[cursor])) command = tokens[cursor++];
    else if (!command) { cursor += 1; continue; }
    const relative = command === command.toLowerCase();
    const kind = command.toUpperCase();
    const baseX = relative ? x : 0, baseY = relative ? y : 0;
    if (kind === 'Z') {
      if (current && current.length > 1) {
        if (Math.hypot(current[0][0] - current.at(-1)[0], current[0][1] - current.at(-1)[1]) > EPSILON) current.push([...current[0]]);
        x = startX; y = startY;
      }
      current = null; previous = 'Z'; command = '';
      continue;
    }
    const requireValues = (count) => cursor + count <= tokens.length && Array.from({ length: count }, (_, index) => tokens[cursor + index]).every(isNumber);
    if (kind === 'M') {
      if (!requireValues(2)) { command = ''; continue; }
      x = read() + baseX; y = read() + baseY; startX = x; startY = y; begin(x, y); command = relative ? 'l' : 'L'; previous = 'M';
      continue;
    }
    let ok = true;
    if (kind === 'L' || kind === 'T') ok = requireValues(2);
    else if (kind === 'H' || kind === 'V') ok = requireValues(1);
    else if (kind === 'C') ok = requireValues(6);
    else if (kind === 'S' || kind === 'Q') ok = requireValues(4);
    else if (kind === 'A') ok = cursor + 7 <= tokens.length;
    else { command = ''; continue; }
    if (!ok) { command = ''; continue; }
    if (kind === 'L') lineTo(read() + baseX, read() + baseY);
    else if (kind === 'H') lineTo(read() + baseX, y);
    else if (kind === 'V') lineTo(x, read() + baseY);
    else if (kind === 'C') {
      const x1 = read() + baseX, y1 = read() + baseY, x2 = read() + baseX, y2 = read() + baseY, x3 = read() + baseX, y3 = read() + baseY;
      cubicTo(x1, y1, x2, y2, x3, y3); cubicX = x2; cubicY = y2;
    } else if (kind === 'S') {
      const x1 = previous === 'C' || previous === 'S' ? 2 * x - cubicX : x;
      const y1 = previous === 'C' || previous === 'S' ? 2 * y - cubicY : y;
      const x2 = read() + baseX, y2 = read() + baseY, x3 = read() + baseX, y3 = read() + baseY;
      cubicTo(x1, y1, x2, y2, x3, y3); cubicX = x2; cubicY = y2;
    } else if (kind === 'Q') {
      const x1 = read() + baseX, y1 = read() + baseY, x2 = read() + baseX, y2 = read() + baseY;
      quadraticTo(x1, y1, x2, y2); quadX = x1; quadY = y1;
    } else if (kind === 'T') {
      const x1 = previous === 'Q' || previous === 'T' ? 2 * x - quadX : x;
      const y1 = previous === 'Q' || previous === 'T' ? 2 * y - quadY : y;
      const x2 = read() + baseX, y2 = read() + baseY;
      quadraticTo(x1, y1, x2, y2); quadX = x1; quadY = y1;
    } else if (kind === 'A') {
      const rx = read(), ry = read(), rotation = read(), largeArc = readFlag(), sweep = readFlag(), x2 = read() + baseX, y2 = read() + baseY;
      arcTo(rx, ry, rotation, largeArc === 1, sweep === 1, x2, y2);
    }
    previous = kind;
  }
  return paths.map((ring) => ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) <= EPSILON ? ring.slice(0, -1) : ring).filter((ring) => ring.length >= 3);
}

function ringArea(points) {
  let twice = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index], b = points[(index + 1) % points.length];
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return twice / 2;
}
function removeDuplicatePoints(points) {
  const result = [];
  for (const point of points) {
    const previous = result.at(-1);
    if (!previous || Math.abs(previous[0] - point[0]) > EPSILON || Math.abs(previous[1] - point[1]) > EPSILON) result.push(point);
  }
  if (result.length > 1 && Math.hypot(result[0][0] - result.at(-1)[0], result[0][1] - result.at(-1)[1]) <= EPSILON) result.pop();
  return result;
}
function circleContour(cx, cy, rx, ry, tolerance) {
  const radius = Math.max(rx, ry);
  const angle = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tolerance / Math.max(radius, tolerance))));
  const count = Math.max(12, Math.min(360, Math.ceil(2 * Math.PI / Math.max(angle, 1e-3))));
  return Array.from({ length: count }, (_, index) => {
    const radians = 2 * Math.PI * index / count;
    return [cx + rx * Math.cos(radians), cy + ry * Math.sin(radians)];
  });
}
function roundedRectangle(attrs, tolerance) {
  const x = Number(attrs.x ?? 0), y = Number(attrs.y ?? 0), width = Number(attrs.width ?? 0), height = Number(attrs.height ?? 0);
  if (!(width > 0 && height > 0)) return [];
  let rx = attrs.rx == null ? Number(attrs.ry ?? 0) : Number(attrs.rx);
  let ry = attrs.ry == null ? rx : Number(attrs.ry);
  rx = Math.max(0, Math.min(Number.isFinite(rx) ? rx : 0, width / 2));
  ry = Math.max(0, Math.min(Number.isFinite(ry) ? ry : 0, height / 2));
  if (!rx || !ry) return [[[x, y], [x + width, y], [x + width, y + height], [x, y + height]]];
  const points = [];
  const corners = [
    { cx: x + width - rx, cy: y + ry, start: -Math.PI / 2 },
    { cx: x + width - rx, cy: y + height - ry, start: 0 },
    { cx: x + rx, cy: y + height - ry, start: Math.PI / 2 },
    { cx: x + rx, cy: y + ry, start: Math.PI },
  ];
  const radius = Math.max(rx, ry), angularStep = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tolerance / Math.max(radius, tolerance))));
  const steps = Math.max(2, Math.min(90, Math.ceil((Math.PI / 2) / Math.max(angularStep, 1e-3))));
  for (const corner of corners) for (let index = 0; index <= steps; index += 1) {
    const angle = corner.start + (Math.PI / 2) * index / steps;
    points.push([corner.cx + rx * Math.cos(angle), corner.cy + ry * Math.sin(angle)]);
  }
  return [points];
}
function normaliseColour(value) {
  if (value == null) return null;
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'transparent') return null;
  if (text.startsWith('url(')) return 'url';
  if (text === 'currentcolor') return '#000000';
  if (/^[a-z]+$/.test(text) && Object.hasOwn(SVG_COLOUR_KEYWORDS, text)) {
    const value = SVG_COLOUR_KEYWORDS[text];
    return `#${value.toString(16).padStart(6, '0')}`;
  }
  let match = /^#([\da-f]{3,8})$/i.exec(text);
  if (match) {
    const hex = match[1];
    if (hex.length === 3 || hex.length === 4) return `#${[...hex.slice(0, 3)].map((digit) => digit + digit).join('')}`;
    if (hex.length === 6 || hex.length === 8) return `#${hex.slice(0, 6)}`;
  }
  match = /^rgba?\(([^)]*)\)$/i.exec(text);
  if (match) {
    const components = match[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map((part) => part.endsWith('%') ? Number.parseFloat(part) * 2.55 : Number.parseFloat(part));
    if (components.length === 3 && components.every(Number.isFinite)) return `#${components.map((part) => Math.max(0, Math.min(255, Math.round(part))).toString(16).padStart(2, '0')).join('')}`;
  }
  return '#000000';
}

/** Read SVG source and return filled shapes with millimetre coordinates and Y pointing upward. */
export function readThermoformSvg(source, { tolerance = 0.05 } = {}) {
  if (!(Number(tolerance) > 0) || !Number.isFinite(Number(tolerance))) throw new RangeError('La tolerancia de SVG debe ser un número positivo.');
  const documentNode = parseXmlTree(source);
  const svg = findFirst(documentNode, 'svg');
  if (!svg) throw new SyntaxError('El archivo no es SVG: falta el elemento <svg>.');
  const warnings = new Set();
  const styleRules = [];
  walk(svg, (node) => { if (node.tag === 'style') styleRules.push(...parseStyleRules(node.text)); });
  const viewBox = numericList(svg.attrs.viewbox);
  const validViewBox = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0;
  const widthMm = parseLength(svg.attrs.width), heightMm = parseLength(svg.attrs.height);
  let scaleX = svgUnitScale(DEFAULT_SVG_UNIT), scaleY = svgUnitScale(DEFAULT_SVG_UNIT), originX = 0, originY = 0;
  if (validViewBox) {
    originX = -viewBox[0]; originY = -viewBox[1];
    if (widthMm && heightMm) { const common = Math.min(widthMm / viewBox[2], heightMm / viewBox[3]); scaleX = common; scaleY = common; }
    else if (widthMm) scaleX = scaleY = widthMm / viewBox[2];
    else if (heightMm) scaleX = scaleY = heightMm / viewBox[3];
  }
  const documentTransform = [scaleX, 0, 0, -scaleY, originX * scaleX, -originY * scaleY];
  const toleranceInUserUnits = Number(tolerance) / Math.max(1e-6, Math.min(scaleX, scaleY));
  const shapes = [];
  let shapeCount = 0;
  const visit = (node, parentTransform, inheritedStyle) => {
    if (isNonDrawableSvgElement(node.tag) || node.tag.includes(':')) return;
    const style = computedStyle(node, inheritedStyle, styleRules);
    if (style.display === 'none') return;
    const localTransform = node.attrs.transform ? multiplyMatrix(parentTransform, parseTransform(node.attrs.transform)) : parentTransform;
    const opacity = Number(style.opacity ?? 1);
    if (!Number.isFinite(opacity) || opacity <= 0.01) return;
    if (node.tag === 'text' || node.tag === 'tspan') { warnings.add('El SVG contiene texto editable; conviértelo a trazado antes de importarlo.'); return; }
    if (node.tag === 'image') { warnings.add('El SVG contiene imágenes incrustadas; impórtalas como imagen independiente.'); return; }
    if (node.tag === 'use') { warnings.add('El SVG contiene referencias <use>; convierte los clones en geometría antes de importarlo.'); return; }
    if (SVG_GROUPS.has(node.tag)) { for (const child of node.children) visit(child, localTransform, style); return; }
    const attrs = node.attrs;
    let contours = [];
    if (node.tag === 'path') contours = flattenPath(attrs.d ?? '', toleranceInUserUnits);
    else if (node.tag === 'rect') contours = roundedRectangle(attrs, toleranceInUserUnits);
    else if (node.tag === 'circle') {
      const radius = Number(attrs.r ?? 0);
      if (radius > 0) contours = [circleContour(Number(attrs.cx ?? 0), Number(attrs.cy ?? 0), radius, radius, toleranceInUserUnits)];
    } else if (node.tag === 'ellipse') {
      const rx = Number(attrs.rx ?? 0), ry = Number(attrs.ry ?? 0);
      if (rx > 0 && ry > 0) contours = [circleContour(Number(attrs.cx ?? 0), Number(attrs.cy ?? 0), rx, ry, toleranceInUserUnits)];
    } else if (node.tag === 'polygon' || node.tag === 'polyline') {
      const values = numericList(attrs.points), points = [];
      for (let index = 0; index + 1 < values.length; index += 2) points.push([values[index], values[index + 1]]);
      if (points.length >= 3) contours = [points];
    } else return;
    if (!contours.length) return;
    const fill = style.fill === undefined ? '#000000' : normaliseColour(style.fill);
    const fillOpacity = Number(style['fill-opacity'] ?? 1);
    if (!fill || !Number.isFinite(fillOpacity) || fillOpacity <= 0.01) {
      if (normaliseColour(style.stroke)) warnings.add('Se han ignorado trazos sin relleno; conviértelos en formas rellenas antes de importar.');
      return;
    }
    if (fill === 'url') warnings.add('El SVG utiliza degradados o patrones; se aplicará un color neutro que podrás ajustar después.');
    if (node.tag === 'polyline') warnings.add('Una polilínea abierta se ha cerrado para poder utilizarla como región.');
    const transform = multiplyMatrix(documentTransform, localTransform);
    const transformed = contours.map((ring) => removeDuplicatePoints(ring.map(([px, py]) => transformPoint(transform, px, py))))
      .filter((ring) => ring.length >= 3 && Math.abs(ringArea(ring)) > 1e-4);
    if (!transformed.length) return;
    shapes.push({ color: fill === 'url' ? '#9a9a9a' : fill, rule: style['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero', contours: transformed });
    shapeCount += 1;
    if (shapeCount > 20000) throw new RangeError('El SVG supera el límite de 20.000 formas rellenas.');
  };
  visit(svg, [...IDENTITY], {});
  if (!shapes.length) throw new Error('El SVG no contiene formas rellenas compatibles con MoldLab.');
  const bounds = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
  for (const shape of shapes) for (const contour of shape.contours) for (const [x, y] of contour) {
    bounds.min[0] = Math.min(bounds.min[0], x); bounds.min[1] = Math.min(bounds.min[1], y);
    bounds.max[0] = Math.max(bounds.max[0], x); bounds.max[1] = Math.max(bounds.max[1], y);
  }
  return {
    formas: shapes.map((shape) => ({ color: shape.color, regla: shape.rule, contornos: shape.contours })),
    caja: bounds,
    avisos: [...warnings],
  };
}

