// Fabrication-owned visible skin mesh builder for thermoformed multicolour parts.
// This coordinator combines slice topology, local boundary queries and a typed-mesh writer.

import { buildSkinSliceContour, skinPointKey } from './thermoform-skin-contours.mjs?build=2.1.0';
import { createSkinSegmentIndex, nearestSkinBoundary } from './thermoform-skin-spatial-index.mjs?build=2.1.0';
import { ThermoformSkinMeshWriter } from './thermoform-skin-mesh-writer.mjs?build=2.1.0';

const EPS_AREA = 1e-4;
const NORMAL_UP = [0, 0, 1];

export class ThermoformSkinBuilder {
  constructor(wasm, retain, colors, smoothingStep = 0) {
    this.wasm = wasm;
    this.t = retain;
    this.paso = Number.isFinite(smoothingStep) && smoothingStep > 0 ? smoothingStep : 0;
    this.writer = new ThermoformSkinMeshWriter(wasm, colors);
    // Kept as a read-compatible alias for integrations that inspect the mesh buffers.
    this.m = this.writer.buffers;
  }

  addStack(stack, inward = false) {
    if (!Array.isArray(stack) || stack.length === 0) return;

    const sliceCache = new Map();
    const getSlice = (index) => {
      if (!Number.isInteger(index) || index < 0 || index >= stack.length) return null;
      if (sliceCache.has(index)) return sliceCache.get(index);
      const slice = stack[index];
      const topology = buildSkinSliceContour(slice.partes);
      const contour = {
        ...topology,
        grid: this.paso > 0 ? createSkinSegmentIndex(topology.exposed, this.paso) : null,
        nearest: new Map(),
      };
      sliceCache.set(index, contour);
      // Only nearby slices are needed to determine the transition normals.
      for (const oldIndex of sliceCache.keys()) if (oldIndex < index - 2) sliceCache.delete(oldIndex);
      return contour;
    };

    const nearestCorner = (sliceIndex, point, key = skinPointKey(point)) => {
      const slice = sliceIndex == null ? null : getSlice(sliceIndex);
      if (!slice?.grid) return null;
      if (!slice.nearest.has(key)) {
        slice.nearest.set(key, nearestSkinBoundary(slice.grid, point[0], point[1]));
      }
      return slice.nearest.get(key);
    };

    const slicesTouch = (index) => index >= 0
      && index + 1 < stack.length
      && Math.abs(stack[index + 1].za - stack[index].zb) < 1e-6;

    const openWalls = new Map();
    const closeWall = (id, upperZ, upperSlice) => {
      const wall = openWalls.get(id);
      if (!wall) return;
      openWalls.delete(id);
      this._pared(
        wall,
        wall.z0,
        upperZ,
        inward,
        nearestCorner(upperSlice, wall.a, wall.ka),
        nearestCorner(upperSlice, wall.b, wall.kb),
      );
    };

    for (let index = 0; index < stack.length; index += 1) {
      const current = stack[index];
      const next = stack[index + 1];
      if (index > 0 && !slicesTouch(index - 1)) {
        for (const id of [...openWalls.keys()]) closeWall(id, stack[index - 1].zb, null);
      }

      const contour = getSlice(index);
      const lowerSlice = slicesTouch(index - 1) ? index - 1 : null;
      const activeIds = new Set();

      for (const edge of contour.exposed) {
        activeIds.add(edge.id);
        if (openWalls.has(edge.id)) continue;
        openWalls.set(edge.id, {
          ...edge,
          z0: current.za,
          planeA: contour.planeNormalAt(edge.ka, edge),
          planeB: contour.planeNormalAt(edge.kb, edge),
          lowerA: nearestCorner(lowerSlice, edge.a, edge.ka),
          lowerB: nearestCorner(lowerSlice, edge.b, edge.kb),
        });
      }

      for (const id of [...openWalls.keys()]) {
        if (!activeIds.has(id)) closeWall(id, current.za, index);
      }

      const joined = slicesTouch(index);
      const upperContour = joined ? getSlice(index + 1) : null;
      const upperHeight = joined ? next.zb - next.za : 0;
      const nextUpperContour = joined && slicesTouch(index + 1) ? getSlice(index + 2) : null;

      const capNormalAt = (point) => {
        if (!(this.paso > 0)) return NORMAL_UP;
        const key = skinPointKey(point);
        const edgeHere = contour.outgoing.get(key);
        const edgeAbove = upperContour?.outgoing.get(key);

        if (edgeHere && !edgeAbove && upperContour) {
          const wallStart = openWalls.get(edgeHere.id)?.z0 ?? current.za;
          const wallHeight = current.zb - wallStart;
          return this._esquina(
            nearestCorner(index + 1, point, key),
            wallHeight,
            contour.planeNormalAt(key, edgeHere),
            inward,
            true,
          ) || NORMAL_UP;
        }

        if (edgeAbove && !edgeHere) {
          const continuing = nextUpperContour?.ids.has(edgeAbove.id) ?? false;
          return this._esquina(
            nearestCorner(index, point, key),
            continuing ? Infinity : upperHeight,
            upperContour.planeNormalAt(key, edgeAbove),
            inward,
            true,
          ) || NORMAL_UP;
        }

        // A colour seam between two adjacent slices receives a blended normal only
        // when there is a measurable floor on both sides of the seam.
        if (!edgeHere && !edgeAbove && upperContour) {
          const lowerDistance = nearestCorner(index, point, key);
          const upperDistance = nearestCorner(index + 1, point, key);
          if (lowerDistance && upperDistance && lowerDistance.w > 1e-6 && upperDistance.w > 1e-6) {
            const x = lowerDistance.ux - upperDistance.ux;
            const y = lowerDistance.uy - upperDistance.uy;
            const length = Math.hypot(x, y);
            if (length > 1e-9) {
              return this._esquina(
                { w: lowerDistance.w + upperDistance.w },
                current.zb - current.za,
                [x / length, y / length],
                inward,
                true,
              ) || NORMAL_UP;
            }
          }
        }
        return NORMAL_UP;
      };

      for (const [color, section] of current.partes) {
        let cap = section;
        const sectionAbove = joined ? next.partes.get(color) : null;
        if (sectionAbove) cap = this.t(cap.subtract(sectionAbove));
        const excluded = current.quitar?.get(color);
        if (excluded) cap = this.t(cap.subtract(excluded));
        if (cap.isEmpty() || !(cap.area() > EPS_AREA)) continue;

        const z = inward ? -current.zb : current.zb;
        const inset = this.paso > 0 ? this.t(cap.offset(-this.paso, 'Miter', 2)) : null;
        if (!inset || inset.isEmpty() || !(inset.area() > EPS_AREA)) {
          this._tapa(color, cap.toPolygons(), z, capNormalAt);
          continue;
        }

        const boundaryVertices = new Set();
        for (const ring of cap.toPolygons()) for (const point of ring) boundaryVertices.add(skinPointKey(point));
        const rim = this.t(cap.subtract(inset));
        if (!rim.isEmpty()) {
          this._tapa(color, rim.toPolygons(), z, (point) => (
            boundaryVertices.has(skinPointKey(point)) ? capNormalAt(point) : NORMAL_UP
          ));
        }
        this._tapa(color, inset.toPolygons(), z, () => NORMAL_UP);
      }
    }

    const finalZ = stack[stack.length - 1].zb;
    for (const id of [...openWalls.keys()]) closeWall(id, finalZ, null);
  }

  _esquina(edgeDistance, wallHeight, outward, inward, cap = false) {
    if (!(this.paso > 0) || !outward) return null;
    let floorWidth = edgeDistance ? edgeDistance.w : Infinity;
    let height = wallHeight;
    if (cap) {
      if (floorWidth > this.paso) return null;
      height = Math.min(height, this.paso);
    } else {
      if (!(height <= this.paso)) return null;
      floorWidth = Math.min(floorWidth, this.paso);
    }

    const magnitude = Math.hypot(height, floorWidth);
    if (!(magnitude > 1e-9)) return null;
    const sign = inward ? -1 : 1;
    return [
      (sign * outward[0] * height) / magnitude,
      (sign * outward[1] * height) / magnitude,
      floorWidth / magnitude,
    ];
  }

  _tapa(color, rings, z, normalAt) {
    this.writer.addTop(color, rings, z, normalAt);
  }

  _pared(edge, z0, z1, inward, upperA, upperB) {
    this.writer.addWall(edge, z0, z1, inward, upperA, upperB, this._esquina.bind(this));
  }

  buildMeshes() {
    return this.writer.buildMeshes();
  }
}
