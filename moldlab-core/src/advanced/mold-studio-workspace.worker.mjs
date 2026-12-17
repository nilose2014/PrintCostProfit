import { loadManifoldRuntime } from '../geometry/manifold-runtime.mjs';
import { buildMoldStudioWorkspaceProject, importMoldStudioStl, summariseMoldStudioWorkspaceProject } from './mold-studio-workspace-230.mjs';
import { exportMoldStudio3mf230, exportMoldStudioNativeSlicer3mf230, exportMoldStudioStlKit230 } from '../export/mold-studio-export-230.mjs';

let runtimePromise;
let activeProject = null;

/** Build a render-faithful, flat-shaded preview mesh from every source triangle. */
function meshSnapshot(solid) {
  const mesh = solid.getMesh();
  try {
    const sourceTriangles = mesh.triVerts.length / 3;
    // Duplicate the three vertices per face so the renderer receives exact flat
    // face normals. This preserves holes, rims, partition walls and small details;
    // skipping every Nth source triangle creates fake holes in the preview.
    const vertices = new Float32Array(sourceTriangles * 9);
    const normals = new Float32Array(sourceTriangles * 9);
    const triangles = new Uint32Array(sourceTriangles * 3);
    for (let face = 0; face < sourceTriangles; face += 1) {
      const p = [0, 1, 2].map((corner) => mesh.position(mesh.triVerts[face * 3 + corner]));
      const ab = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
      const ac = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      const normal = [
        ab[1] * ac[2] - ab[2] * ac[1],
        ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0],
      ];
      const length = Math.hypot(...normal) || 1;
      for (let corner = 0; corner < 3; corner += 1) {
        const target = face * 9 + corner * 3;
        vertices.set(p[corner], target);
        normals[target] = normal[0] / length;
        normals[target + 1] = normal[1] / length;
        normals[target + 2] = normal[2] / length;
        triangles[face * 3 + corner] = face * 3 + corner;
      }
    }
    return {
      vertices,
      triangles,
      normals,
      sourceTriangles,
      previewTriangles: sourceTriangles,
      preservesSourceTopology: true,
    };
  } finally {
    try { mesh.delete(); } catch { /* getMesh wrappers may not own a native handle */ }
  }
}

function disposeActive() {
  try { activeProject?.dispose(); } catch { /* best effort */ }
  activeProject = null;
}
async function handle(action, payload = {}) {
  if (action === 'generate') {
    disposeActive();
    runtimePromise ??= loadManifoldRuntime();
    const runtime = await runtimePromise;
    let source = null;
    if (payload.sourceBytes) source = importMoldStudioStl(runtime, new Uint8Array(payload.sourceBytes));
    try {
      activeProject = buildMoldStudioWorkspaceProject(runtime, payload.settings || {}, { importedSolid: source });
    } finally { source?.delete(); }
    const snapshot = activeProject.parts.map((part) => ({ id: part.id, name: part.name, color: part.color, mesh: meshSnapshot(part.solid) }));
    return { project: summariseMoldStudioWorkspaceProject(activeProject), previewParts: snapshot };
  }
  if (!activeProject) throw new Error('Genera un proyecto de Estudio de moldes antes de exportar.');
  if (action === 'export-3mf') return { filename: `${activeProject.name.replace(/[^a-z0-9_-]/gi, '_')}.3mf`, bytes: exportMoldStudio3mf230(activeProject) };
  if (action === 'export-native-3mf') {
    const target = String(payload.targetSlicer || 'bambu').toLowerCase();
    const suffix = target === 'orca' ? 'OrcaSlicer' : 'BambuStudio';
    return { filename: `${activeProject.name.replace(/[^a-z0-9_-]/gi, '_')}_${suffix}.3mf`, bytes: exportMoldStudioNativeSlicer3mf230(activeProject, payload) };
  }
  if (action === 'export-stl-kit') return { filename: `${activeProject.name.replace(/[^a-z0-9_-]/gi, '_')}_STL.zip`, bytes: exportMoldStudioStlKit230(activeProject) };
  if (action === 'dispose') { disposeActive(); return { disposed: true }; }
  throw new Error(`Unknown Mold Studio worker action: ${action}`);
}
self.addEventListener('message', async (event) => {
  const { requestId, action, payload } = event.data || {};
  if (!requestId) return;
  try {
    const result = await handle(String(action || ''), payload || {});
    const transfer = [];
    const collect = (value) => {
      if (value instanceof ArrayBuffer) transfer.push(value);
      else if (ArrayBuffer.isView(value)) transfer.push(value.buffer);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    collect(result);
    self.postMessage({ requestId, ok: true, result }, [...new Set(transfer)]);
  } catch (error) {
    self.postMessage({ requestId, ok: false, error: String(error?.message || error) });
  }
});
