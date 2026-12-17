// Liberación determinista de recursos Three.js. Un mismo material/geometría
// puede estar compartido por varios hijos: cada recurso se libera una sola vez.
function materialesDe(objeto) {
  if (!objeto?.material) return [];
  return Array.isArray(objeto.material) ? objeto.material : [objeto.material];
}

export function liberarArbol(objeto, { retirar = true, geometria = true, material = true } = {}) {
  if (!objeto) return;
  const geometrias = new Set(), materiales = new Set();
  objeto.traverse?.((nodo) => {
    if (geometria && nodo.geometry && !geometrias.has(nodo.geometry)) {
      geometrias.add(nodo.geometry);
      nodo.geometry.dispose?.();
    }
    if (material) for (const mat of materialesDe(nodo)) {
      if (!mat || materiales.has(mat)) continue;
      materiales.add(mat);
      mat.dispose?.();
    }
  });
  if (retirar) objeto.removeFromParent?.();
  return { geometrias: geometrias.size, materiales: materiales.size };
}

export function vaciarGrupo(grupo, opciones) {
  if (!grupo?.children) return { geometrias: 0, materiales: 0, hijos: 0 };
  const hijos = [...grupo.children];
  const geometrias = new Set(), materiales = new Set();
  for (const hijo of hijos) {
    hijo.traverse?.((nodo) => {
      if (opciones?.geometria !== false && nodo.geometry && !geometrias.has(nodo.geometry)) {
        geometrias.add(nodo.geometry);
        nodo.geometry.dispose?.();
      }
      if (opciones?.material !== false) for (const mat of materialesDe(nodo)) {
        if (!mat || materiales.has(mat)) continue;
        materiales.add(mat);
        mat.dispose?.();
      }
    });
    hijo.removeFromParent?.();
  }
  return { geometrias: geometrias.size, materiales: materiales.size, hijos: hijos.length };
}
