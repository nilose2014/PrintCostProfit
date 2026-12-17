/**
 * Browser-safe exporters for Three.js scene meshes.
 * Writes a standards-based 3MF package and OBJ/MTL pair without depending on
 * a slicer or a server-side Node ZIP implementation.
 */
import { createStoredZip } from './stored-zip.mjs?build=2.1.0';

const encoder = new TextEncoder();
const xmlEscape = (value) => String(value ?? '').replace(/[<>&"']/g, (char) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
})[char]);
const safeName = (value, fallback = 'Part') => String(value || fallback)
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || fallback;
const numberText = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError('Mesh coordinates must be finite numbers.');
  const rounded = Math.abs(number) < 0.0000005 ? 0 : number;
  return String(Number(rounded.toFixed(6)));
};

function materialColor(material) {
  const color = Array.isArray(material) ? material[0]?.color : material?.color;
  if (color && typeof color.getHexString === 'function') return `#${color.getHexString().toUpperCase()}`;
  if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) return color.toUpperCase();
  if (Number.isFinite(color)) return `#${Math.max(0, color).toString(16).padStart(6, '0').slice(-6).toUpperCase()}`;
  return '#8FA7B8';
}

function getWorldMeshes(root) {
  if (!root || typeof root.traverse !== 'function') throw new TypeError('A Three.js Object3D root is required.');
  root.updateMatrixWorld?.(true);
  const found = [];
  root.traverse((object) => {
    if (!object?.isMesh || object.visible === false || !object.geometry?.attributes?.position) return;
    const position = object.geometry.attributes.position;
    if (!position.count || position.count < 3) return;
    const index = object.geometry.index?.array ?? null;
    const sourceCount = index ? index.length : position.count;
    const groups = object.geometry.groups?.length ? object.geometry.groups : [{ start: 0, count: sourceCount, materialIndex: 0 }];
    const matrix = object.matrixWorld?.elements;
    const determinant = typeof object.matrixWorld?.determinant === 'function' ? object.matrixWorld.determinant() : 1;
    for (const [groupIndex, group] of groups.entries()) {
      const material = Array.isArray(object.material) ? object.material[group.materialIndex] : object.material;
      const start = Math.max(0, Math.floor(Number(group.start) || 0));
      const count = Math.max(0, Math.floor(Number(group.count) || 0));
      const end = Math.min(sourceCount, start + count);
      if (end - start < 3) continue;
      const vertices = [];
      const triangles = [];
      const map = new Map();
      const vertexFor = (sourceIndex) => {
        if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= position.count) throw new RangeError('Mesh index is outside the vertex buffer.');
        if (map.has(sourceIndex)) return map.get(sourceIndex);
        let x = position.getX(sourceIndex), y = position.getY(sourceIndex), z = position.getZ(sourceIndex);
        if (matrix?.length === 16) {
          const wx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
          const wy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
          const wz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
          x = wx; y = wy; z = wz;
        }
        const vertex = [Number(x), Number(y), Number(z)];
        if (!vertex.every(Number.isFinite)) throw new TypeError('Mesh contains non-finite world coordinates.');
        const indexValue = vertices.length;
        vertices.push(vertex);
        map.set(sourceIndex, indexValue);
        return indexValue;
      };
      for (let cursor = start; cursor + 2 < end; cursor += 3) {
        const a = vertexFor(index ? Number(index[cursor]) : cursor);
        const b = vertexFor(index ? Number(index[cursor + 1]) : cursor + 1);
        const c = vertexFor(index ? Number(index[cursor + 2]) : cursor + 2);
        if (a === b || b === c || a === c) continue;
        const va = vertices[a], vb = vertices[b], vc = vertices[c];
        const ux = vb[0] - va[0], uy = vb[1] - va[1], uz = vb[2] - va[2];
        const vx = vc[0] - va[0], vy = vc[1] - va[1], vz = vc[2] - va[2];
        const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        if (cross.every((value) => Math.abs(value) <= 1e-12)) continue;
        triangles.push(a, determinant < 0 ? c : b, determinant < 0 ? b : c);
      }
      if (triangles.length) found.push({
        name: `${object.name || 'Part'}${groups.length > 1 ? `_${groupIndex + 1}` : ''}`,
        safeName: safeName(`${object.name || 'Part'}_${groupIndex + 1}`, `Part_${found.length + 1}`),
        color: materialColor(material), vertices, triangles,
      });
    }
  });
  if (!found.length) throw new RangeError('There are no visible triangle meshes to export.');
  return found;
}

/** Create a 3MF core package. Each mesh/material group remains a separate object. */
export function exportThreeScene3mf(root, { title = 'MoldLab 3D project', application = 'Print Cost & Profit', description = '', printParts = [] } = {}) {
  const meshes = getWorldMeshes(root);
  const baseMaterials = meshes.map((mesh) => `<base name="${xmlEscape(mesh.name)}" displaycolor="${mesh.color}FF"/>`).join('');
  const objects = meshes.map((mesh, index) => {
    const vertices = mesh.vertices.map(([x, y, z]) => `<vertex x="${numberText(x)}" y="${numberText(y)}" z="${numberText(z)}"/>`).join('');
    const triangles = [];
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      triangles.push(`<triangle v1="${mesh.triangles[i]}" v2="${mesh.triangles[i + 1]}" v3="${mesh.triangles[i + 2]}"/>`);
    }
    return `<object id="${index + 2}" type="model" name="${xmlEscape(mesh.name)}" pid="1" pindex="${index}"><mesh><vertices>${vertices}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
  }).join('');
  const buildItems = meshes.map((_, index) => `<item objectid="${index + 2}"/>`).join('');
  const parts = Array.isArray(printParts) && printParts.length ? printParts : meshes.map((mesh) => mesh.name);
  const printDescription = description || (meshes.length > 1
    ? 'This 3MF contains independent printable parts. If the slicer imports them as a group, use Split to Objects and place the parts separately on the build plate.'
    : 'Model generated by MoldLab Core.');
  const metadata = [
    `<metadata name="Title">${xmlEscape(title)}</metadata>`,
    `<metadata name="Application">${xmlEscape(application)}</metadata>`,
    `<metadata name="Description">${xmlEscape(printDescription)}</metadata>`,
    `<metadata name="MoldLabPrintMode">${meshes.length > 1 ? 'SeparateObjects' : 'SingleObject'}</metadata>`,
    `<metadata name="MoldLabPrintPartCount">${meshes.length}</metadata>`,
    ...(meshes.length > 1 ? [`<metadata name="MoldLabPrintParts">${xmlEscape(parts.join(' | '))}</metadata>`] : []),
  ].join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${metadata}<resources><basematerials id="1">${baseMaterials}</basematerials>${objects}</resources><build>${buildItems}</build></model>`;
  return createStoredZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': model,
  });
}

/** Create a coloured Wavefront OBJ and matching MTL text from the same world meshes. */
export function exportThreeSceneObj(root, { materialLibrary = 'moldlab-project.mtl' } = {}) {
  const meshes = getWorldMeshes(root);
  const obj = [`# MoldLab OBJ export`, `mtllib ${safeName(materialLibrary, 'moldlab-project.mtl')}`];
  const mtl = ['# MoldLab material library'];
  let vertexOffset = 1;
  meshes.forEach((mesh, index) => {
    const materialName = `material_${index + 1}`;
    const hex = mesh.color.slice(1);
    const rgb = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
    obj.push(`o ${mesh.safeName}`, `g ${mesh.safeName}`, `usemtl ${materialName}`, 's off');
    for (const vertex of mesh.vertices) obj.push(`v ${vertex.map(numberText).join(' ')}`);
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      obj.push(`f ${mesh.triangles[i] + vertexOffset} ${mesh.triangles[i + 1] + vertexOffset} ${mesh.triangles[i + 2] + vertexOffset}`);
    }
    vertexOffset += mesh.vertices.length;
    mtl.push(`newmtl ${materialName}`, `Ka ${rgb.map((value) => value.toFixed(6)).join(' ')}`, `Kd ${rgb.map((value) => value.toFixed(6)).join(' ')}`, 'Ks 0.000000 0.000000 0.000000', 'Ns 1.000000', 'd 1.000000', 'illum 2', '');
  });
  return { obj: `${obj.join('\n')}\n`, mtl: `${mtl.join('\n')}\n`, meshes: meshes.length };
}

export const inspectThreeSceneMeshes = (root) => getWorldMeshes(root).map((mesh) => ({
  name: mesh.name, color: mesh.color, vertices: mesh.vertices.length, triangles: mesh.triangles.length / 3,
}));
