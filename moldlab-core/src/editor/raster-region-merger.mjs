/**
 * Merge undersized raster regions through a dynamic region-adjacency graph.
 *
 * Components are built with four-neighbour connectivity. Small components are
 * processed from smallest to largest and absorbed by the active neighbour with
 * the longest shared edge. Region roots and linked pixel runs are maintained
 * with disjoint-set links, so the graph evolves without repeated full-image
 * passes or local neighbourhood voting.
 */
export function mergeSmallRasterRegions(labels, width, height, minimumPixels = 12) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !labels || labels.length !== width * height) {
    throw new RangeError('Dimensiones de etiquetas no válidas.');
  }

  const total = width * height;
  const source = Int16Array.from(labels);
  const threshold = Math.max(0, Math.floor(Number(minimumPixels) || 0));
  if (threshold === 0 || total < 2) return source;

  const componentOf = new Int32Array(total).fill(-1);
  const parent = new Int32Array(total);
  const sizes = new Int32Array(total);
  const componentLabels = new Int16Array(total);
  const heads = new Int32Array(total).fill(-1);
  const tails = new Int32Array(total).fill(-1);
  const nextPixel = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  const smallComponents = [];
  let componentCount = 0;

  // Label maximal same-colour regions and retain each region's pixels as a linked run.
  for (let start = 0; start < total; start += 1) {
    if (componentOf[start] !== -1) continue;
    const id = componentCount++;
    const label = source[start];
    parent[id] = id;
    componentLabels[id] = label;
    heads[id] = start;
    tails[id] = start;
    componentOf[start] = id;

    let read = 0, write = 0;
    queue[write++] = start;
    while (read < write) {
      const pixel = queue[read++];
      const x = pixel % width;
      const neighbours = [
        x > 0 ? pixel - 1 : -1,
        x + 1 < width ? pixel + 1 : -1,
        pixel >= width ? pixel - width : -1,
        pixel + width < total ? pixel + width : -1,
      ];
      for (const neighbour of neighbours) {
        if (neighbour < 0 || componentOf[neighbour] !== -1 || source[neighbour] !== label) continue;
        componentOf[neighbour] = id;
        nextPixel[tails[id]] = neighbour;
        tails[id] = neighbour;
        queue[write++] = neighbour;
      }
    }
    sizes[id] = write;
    if (write < threshold) smallComponents.push(id);
  }

  if (!smallComponents.length) return source;

  const find = (component) => {
    let root = component;
    while (parent[root] !== root) root = parent[root];
    while (parent[component] !== component) {
      const previous = parent[component];
      parent[component] = root;
      component = previous;
    }
    return root;
  };

  // Smaller regions are handled first. Larger initial neighbours therefore
  // remain stable destinations unless a previous merge has enlarged a region.
  smallComponents.sort((a, b) => sizes[a] - sizes[b] || a - b);

  for (const id of smallComponents) {
    const sourceRoot = find(id);
    if (sourceRoot !== id || sizes[sourceRoot] >= threshold) continue;

    const contacts = new Map();
    for (let pixel = heads[sourceRoot]; pixel !== -1; pixel = nextPixel[pixel]) {
      const x = pixel % width;
      const neighbours = [
        x > 0 ? pixel - 1 : -1,
        x + 1 < width ? pixel + 1 : -1,
        pixel >= width ? pixel - width : -1,
        pixel + width < total ? pixel + width : -1,
      ];
      for (const neighbour of neighbours) {
        if (neighbour < 0) continue;
        const candidate = find(componentOf[neighbour]);
        if (candidate === sourceRoot) continue;
        contacts.set(candidate, (contacts.get(candidate) || 0) + 1);
      }
    }
    if (!contacts.size) continue;

    let targetRoot = -1;
    let bestSharedEdge = -1;
    for (const [candidate, sharedEdge] of contacts) {
      if (candidate === sourceRoot) continue;
      if (sharedEdge > bestSharedEdge) {
        targetRoot = candidate;
        bestSharedEdge = sharedEdge;
        continue;
      }
      if (sharedEdge < bestSharedEdge) continue;
      if (targetRoot < 0 || sizes[candidate] > sizes[targetRoot]
        || (sizes[candidate] === sizes[targetRoot] && componentLabels[candidate] < componentLabels[targetRoot])
        || (sizes[candidate] === sizes[targetRoot] && componentLabels[candidate] === componentLabels[targetRoot] && candidate < targetRoot)) {
        targetRoot = candidate;
      }
    }
    if (targetRoot < 0) continue;

    // Absorb the source run into the chosen region; future boundary scans see
    // the new root and the combined area without rebuilding the full raster graph.
    parent[sourceRoot] = targetRoot;
    sizes[targetRoot] += sizes[sourceRoot];
    nextPixel[tails[targetRoot]] = heads[sourceRoot];
    tails[targetRoot] = tails[sourceRoot];
  }

  const output = new Int16Array(total);
  for (let pixel = 0; pixel < total; pixel += 1) {
    output[pixel] = componentLabels[find(componentOf[pixel])];
  }
  return output;
}
