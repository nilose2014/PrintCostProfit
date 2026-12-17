// Boundary topology for the visible skin. Shared edges between colour regions are removed
// before wall generation, so seams remain visible on the caps without becoming vertical walls.

export const skinPointKey = (point) => `${Math.round(point[0] * 1e4)},${Math.round(point[1] * 1e4)}`;

function compareKeys(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

export function buildSkinSliceContour(parts) {
  const undirected = new Map();
  let sequence = 0;

  for (const [color, section] of parts) {
    for (const ring of section.toPolygons()) {
      for (let index = 0; index < ring.length; index += 1) {
        const a = ring[index];
        const b = ring[(index + 1) % ring.length];
        const ka = skinPointKey(a);
        const kb = skinPointKey(b);
        if (ka === kb) continue;

        const order = compareKeys(ka, kb);
        const forward = order < 0;
        const low = forward ? ka : kb;
        const high = forward ? kb : ka;
        const key = `${low}|${high}`;
        let bucket = undirected.get(key);
        if (!bucket) undirected.set(key, (bucket = { forward: [], backward: [] }));
        bucket[forward ? 'forward' : 'backward'].push({ color, a, b, ka, kb, sequence: sequence++ });
      }
    }
  }

  const exposed = [];
  for (const bucket of undirected.values()) {
    const paired = Math.min(bucket.forward.length, bucket.backward.length);
    exposed.push(...bucket.forward.slice(paired), ...bucket.backward.slice(paired));
  }
  exposed.sort((left, right) => left.sequence - right.sequence);

  const outgoing = new Map();
  const incoming = new Map();
  for (const edge of exposed) {
    const length = Math.hypot(edge.b[0] - edge.a[0], edge.b[1] - edge.a[1]);
    if (!(length > 1e-10)) continue;
    edge.nx = (edge.b[1] - edge.a[1]) / length;
    edge.ny = -(edge.b[0] - edge.a[0]) / length;
    edge.id = `${edge.ka}>${edge.kb}|${edge.color}`;
    outgoing.set(edge.ka, edge);
    incoming.set(edge.kb, edge);
  }

  const planeNormalAt = (key, preferred = outgoing.get(key)) => {
    if (!preferred) return null;
    const neighbour = key === preferred.ka ? incoming.get(key) : outgoing.get(key);
    if (!neighbour || neighbour === preferred) return [preferred.nx, preferred.ny];
    const dot = preferred.nx * neighbour.nx + preferred.ny * neighbour.ny;
    if (dot < Math.cos(Math.PI / 6)) return [preferred.nx, preferred.ny];
    const x = preferred.nx + neighbour.nx;
    const y = preferred.ny + neighbour.ny;
    const length = Math.hypot(x, y);
    return length > 1e-10 ? [x / length, y / length] : [preferred.nx, preferred.ny];
  };

  return {
    exposed,
    outgoing,
    ids: new Set(exposed.map((edge) => edge.id)),
    planeNormalAt,
  };
}
