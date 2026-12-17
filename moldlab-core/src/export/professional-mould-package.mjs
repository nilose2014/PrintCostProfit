/** Independent MoldLab Core packaging for professional thermoforming mould deliveries. */
import { writeProfessionalProject3MF } from './professional-3mf.mjs';
import { meshToBinaryStl, placeMeshOnZ0, flipMeshForPrinting } from './stl-mesh.mjs';
import { createStoredZip } from './stored-zip.mjs';

function requireMesh(mesh, label) {
  if (!mesh?.vert || !mesh?.tri || mesh.vert.length < 9 || mesh.tri.length < 3) throw new TypeError(`Mesh "${label}" is unavailable or empty.`);
  return mesh;
}
function part(name, mesh, colour) {
  return { nombre: name, filamento: colour, partes: [{ nombre: name, color: colour, malla: requireMesh(mesh, name) }] };
}
function filename(value) {
  return String(value || 'accessory').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'accessory';
}
function stlEntry(base, suffix, mesh, label) {
  return { [`${base}-${suffix}.stl`]: meshToBinaryStl(requireMesh(mesh, label), label) };
}

/** Create a 3MF project organised by front/rear mould groups and loose parts. */
export function createProfessionalMouldProject({
  moulds,
  looseParts = [],
  color = '#808080',
  bed,
  targetSlicer = 'auto',
  title = 'Moulds · Print Cost & Profit',
} = {}) {
  if (!moulds?.macho?.malla || !moulds?.hembra?.malla) throw new TypeError('Both front mould halves are required to create the 3MF project.');
  if (!Array.isArray(bed?.polygon) || bed.polygon.length < 3) throw new TypeError('The active slicer bed profile is required for mould 3MF export.');
  const groups = [{
    nombre: 'Moldes delanteros',
    objetos: [
      part('Molde macho', placeMeshOnZ0(moulds.macho.malla), color),
      part('Molde hembra', flipMeshForPrinting(moulds.hembra.malla), color),
    ],
  }];
  if (moulds.atras) {
    if (!moulds.atras.macho?.malla || !moulds.atras.hembra?.malla) throw new TypeError('Rear mould data is incomplete: both male and female meshes are required.');
    groups.push({
      nombre: 'Moldes traseros',
      objetos: [
        part('Molde macho atrás', placeMeshOnZ0(moulds.atras.macho.malla), color),
        part('Molde hembra atrás', flipMeshForPrinting(moulds.atras.hembra.malla), color),
      ],
    });
  }
  const detachable = [];
  if (moulds.pines?.malla) detachable.push(part('Pines de alineación', placeMeshOnZ0(moulds.pines.malla), color));
  for (const item of Array.isArray(looseParts) ? looseParts : []) {
    if (!item?.malla) continue;
    const name = String(item.nombreVisible || item.nombre || item.nombreArchivo || 'Accesorio');
    detachable.push(part(name, placeMeshOnZ0(item.malla), item.color || color));
  }
  if (detachable.length) groups.push({ nombre: 'Pines y accesorios', objetos: detachable });
  return writeProfessionalProject3MF(groups, { title, order: [color], bed, targetSlicer });
}

/** Build the complete downloadable mould ZIP with 3MF, STL fallbacks and manifest. */
export function createProfessionalMouldDeliveryPackage({
  base = 'pieza',
  moulds,
  looseParts = [],
  color = '#808080',
  bed,
  targetSlicer = 'auto',
  hardwareManifest = {},
} = {}) {
  if (!moulds?.macho?.malla || !moulds?.hembra?.malla) throw new TypeError('Both male and female mould meshes are required.');
  const files = {
    ...stlEntry(base, 'molde-macho', placeMeshOnZ0(moulds.macho.malla), 'molde macho'),
    ...stlEntry(base, 'molde-hembra', flipMeshForPrinting(moulds.hembra.malla), 'molde hembra'),
  };
  if (moulds.pines?.malla) Object.assign(files, stlEntry(base, 'pines', placeMeshOnZ0(moulds.pines.malla), 'pines'));
  if (moulds.atras) {
    if (!moulds.atras.macho?.malla || !moulds.atras.hembra?.malla) throw new TypeError('Rear mould data is incomplete.');
    Object.assign(files, stlEntry(base, 'molde-macho-atras', placeMeshOnZ0(moulds.atras.macho.malla), 'molde macho atrás'));
    Object.assign(files, stlEntry(base, 'molde-hembra-atras', flipMeshForPrinting(moulds.atras.hembra.malla), 'molde hembra atrás'));
  }
  for (const item of Array.isArray(looseParts) ? looseParts : []) {
    if (!item?.malla) continue;
    const label = String(item.nombreVisible || item.nombre || 'Accesorio');
    Object.assign(files, stlEntry(base, filename(item.nombreArchivo || label), placeMeshOnZ0(item.malla), label));
  }
  const project = createProfessionalMouldProject({ moulds, looseParts, color, bed, targetSlicer, title: `${base} · Moldes` });
  files[`${base}-moldes.3mf`] = project.datos;
  files[`${base}-herrajes-y-alojamientos.json`] = JSON.stringify(hardwareManifest, null, 2);
  files['LEEME-3MF.txt'] = [
    'PAQUETE DE MOLDES · PRINT COST & PROFIT',
    '',
    `El archivo ${base}-moldes.3mf contiene el proyecto 3MF organizado en placas según el área imprimible del perfil activo del laminador.`,
    'Los archivos STL individuales se incluyen como respaldo.',
    'Si el proyecto tiene cara posterior, las matrices traseras también se incluyen en el proyecto 3MF.',
    'Los pines y accesorios desmontables se incorporan como piezas imprimibles cuando están presentes.',
  ].join('\n');
  const archive = createStoredZip(files);
  return { datos: archive, archivos: Object.keys(files), project };
}
