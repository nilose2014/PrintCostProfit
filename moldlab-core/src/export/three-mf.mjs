/**
 * Small deterministic 3MF core-package writer (no third-party ZIP dependency).
 * Supports separate manifold bodies with per-object base-material colours.
 */
import { createZipArchive } from './zip-archive.mjs';

function xmlEscape(value) {
  return String(value ?? '').replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);
}
function normaliseColor(color) {
  const value = String(color ?? '#B9C2CC').toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(value)) throw new TypeError(`Invalid object colour: ${color}`);
  return `${value}FF`;
}
function meshFor(solid) {
  const mesh = solid.getMesh();
  const stride = Number(mesh.numProp ?? 3);
  const vertices = [];
  for (let i = 0; i < mesh.vertProperties.length; i += stride) {
    vertices.push([mesh.vertProperties[i], mesh.vertProperties[i + 1], mesh.vertProperties[i + 2]]);
  }
  const triangles = [];
  for (let i = 0; i < mesh.triVerts.length; i += 3) {
    const ia = mesh.triVerts[i]; const ib = mesh.triVerts[i + 1]; const ic = mesh.triVerts[i + 2];
    if (ia === ib || ib === ic || ia === ic) continue;
    const a = vertices[ia]; const b = vertices[ib]; const c = vertices[ic];
    const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz <= 1e-24) continue;
    triangles.push(ia, ib, ic);
  }
  return { vertices, triangles: Uint32Array.from(triangles) };
}
function transformString(transform) {
  if (!transform) return '1 0 0 0 1 0 0 0 1 0 0 0';
  if (Array.isArray(transform) && transform.length === 3) {
    return `1 0 0 0 1 0 0 0 1 ${transform.map((v) => Number(v) || 0).join(' ')}`;
  }
  if (typeof transform === 'string' && transform.trim().split(/\s+/).length === 12) return transform.trim();
  throw new TypeError('3MF transform must be a three-value translation or a 12-value matrix string.');
}

function modelXml(objects) {
  const materials = objects.map((object, index) => `<base name="${xmlEscape(object.name ?? `Part ${index + 1}`)}" displaycolor="${normaliseColor(object.color)}"/>`).join('');
  const resources = objects.map((object, index) => {
    const mesh = meshFor(object.solid);
    const vertices = mesh.vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('');
    const triangles = [];
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      triangles.push(`<triangle v1="${mesh.triangles[i]}" v2="${mesh.triangles[i + 1]}" v3="${mesh.triangles[i + 2]}"/>`);
    }
    const id = index + 2;
    const metadata = Object.entries(object.metadata ?? {})
      .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
      .map(([name, value]) => `<metadata name="${xmlEscape(name)}">${xmlEscape(value)}</metadata>`)
      .join('');
    return `<object id="${id}" type="model" name="${xmlEscape(object.name ?? `Part ${index + 1}`)}" pid="1" pindex="${index}">${metadata}<mesh><vertices>${vertices}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
  }).join('');
  const build = objects.map((object, index) => `<item objectid="${index + 2}" transform="${transformString(object.translation ?? object.transform)}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${materials}</basematerials>${resources}</resources><build>${build}</build></model>`;
}


export function create3mfPackage(objects, { title = 'PCP MoldLab project', application = 'Print Cost & Profit' } = {}) {
  if (!Array.isArray(objects) || objects.length === 0) throw new TypeError('At least one solid object is required for 3MF export.');
  for (const [index, object] of objects.entries()) {
    if (!object?.solid || typeof object.solid.getMesh !== 'function') throw new TypeError(`Object ${index} has no Manifold solid.`);
    normaliseColor(object.color);
  }
  const model = modelXml(objects).replace('<resources>', `<metadata name="Title">${xmlEscape(title)}</metadata><metadata name="Application">${xmlEscape(application)}</metadata><resources>`);
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': model,
  };
  return createZipArchive(files);
}

export function buildColourObjects(colourModel) {
  if (!colourModel?.bodies?.length) throw new TypeError('A colour model is required.');
  return colourModel.bodies.map((body) => ({ name: body.name, color: body.color, solid: body.solid, metadata: { PCP_Channel: Number(body.channel) + 1, PCP_RegionId: body.id, PCP_ColorHex: body.color } }));
}

export function buildMouldObjects(mouldSet) {
  if (!mouldSet?.male?.solid || !mouldSet?.female?.solid) throw new TypeError('A complete mould set is required.');
  const objects = [
    { name: 'Positive former', color: '#6F9B89', solid: mouldSet.male.solid, translation: [0, 0, 0], metadata: { PCP_Part: 'positive-former' } },
    { name: 'Negative cavity', color: '#9F5952', solid: mouldSet.female.solid, translation: mouldSet.metadata.suggestedExportLayout.femaleTranslationMm, metadata: { PCP_Part: 'negative-cavity', PCP_ClearanceMm: mouldSet.metadata.clearanceMm } },
  ];
  if (mouldSet.loosePinsSolid) objects.push({
    name: 'Separate registration pins', color: '#8495A5', solid: mouldSet.loosePinsSolid,
    translation: [0, -(mouldSet.metadata.outerDepthMm / 2 + 14), 0],
    metadata: { PCP_Part: 'separate-registration-pins', PCP_Count: mouldSet.metadata.loosePins?.count ?? 0, PCP_DiameterMm: mouldSet.metadata.loosePins?.diameterMm ?? 0, PCP_LengthMm: mouldSet.metadata.loosePins?.lengthMm ?? 0 },
  });
  return objects;
}

export function exportColourModel3mf(colourModel, options = {}) {
  return create3mfPackage(buildColourObjects(colourModel), { title: options.title ?? 'PCP MoldLab multicolour relief', ...options });
}

export function exportMouldSet3mf(mouldSet, options = {}) {
  return create3mfPackage(buildMouldObjects(mouldSet), { title: options.title ?? 'PCP MoldLab male and female tooling', ...options });
}
