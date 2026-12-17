/**
 * Minimal Manifold 3.5.5 adapter for PCP MoldLab.
 * Only public API methods are used; WASM handles are always explicitly disposed.
 */
import Module from '../../vendor/manifold.js';

let runtimePromise;

export async function loadManifoldRuntime() {
  if (!runtimePromise) {
    runtimePromise = Module({
      locateFile(fileName) {
        return new URL(`../../vendor/${fileName}`, import.meta.url).href;
      },
    }).then((runtime) => {
      runtime.setup();
      return runtime;
    }).catch((error) => {
      runtimePromise = undefined;
      throw new Error(`Manifold 3.5.5 could not be initialised: ${error.message}`, { cause: error });
    });
  }
  return runtimePromise;
}

export function withWasmArena(callback) {
  const handles = [];
  const keep = (value) => {
    if (value && typeof value.delete === 'function') handles.push(value);
    return value;
  };
  try {
    return callback(keep);
  } finally {
    for (let i = handles.length - 1; i >= 0; i -= 1) {
      try { handles[i].delete(); } catch { /* The operation may already have consumed a handle. */ }
    }
  }
}

export function describeSolid(solid) {
  if (!solid || typeof solid.status !== 'function') throw new TypeError('Expected a Manifold solid.');
  const box = solid.boundingBox();
  return {
    status: solid.status(),
    triangles: solid.numTri(),
    vertices: solid.numVert(),
    volumeMm3: solid.volume(),
    boundsMm: {
      min: [...box.min],
      max: [...box.max],
    },
  };
}
