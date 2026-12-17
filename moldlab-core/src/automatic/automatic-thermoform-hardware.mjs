/**
 * Native MoldLab hardware adapter for the automatic raster Thermoform workflow.
 * Integral fittings are attached to the front sheet; closure fittings that must
 * appear on both sheets are mirrored as a second integral knuckle on the rear.
 * Pins, caps and couplers remain single removable assembly parts.
 */
import { buildThermoformAccessoryMeshes, resolveThermoformAccessoriesAndAxis } from '../integration/thermoform-vector-bridge.mjs?build=2.1.0';
import { isSeparatelyPrintableThermoformAccessory, validateThermoformAccessoryJointIntegrity } from '../hardware/accessory-export.mjs?build=2.1.0';
import { reflectTriangleMesh } from '../geometry/manifold-mesh.mjs?build=2.1.0';

function makeSolid(runtime, mesh, name) {
  const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: mesh.vert, triVerts: mesh.tri });
  const status = solid.status?.();
  if (status && status !== 'NoError') {
    solid.delete?.();
    throw new Error(`La geometría del herraje ${name} no es un sólido cerrado: ${status}.`);
  }
  if (solid.isEmpty?.() || !(solid.volume() > 0)) {
    solid.delete?.();
    throw new Error(`La geometría del herraje ${name} está vacía.`);
  }
  return solid;
}

export function appendRasterThermoformHardware(runtime, project, formedModel, accessories, manufacturingDesign = null, placement = {}) {
  const configured = Array.isArray(accessories) ? accessories.filter((item) => item && typeof item === 'object') : [];
  if (!configured.length) {
    // The placement canvas must remain useful before the user adds hardware:
    // return the manufactured outline so the whole design can still be dragged.
    let contour = [];
    if (manufacturingDesign && runtime?.CrossSection && Array.isArray(project?.regions) && project.regions.length) {
      const resolved = resolveThermoformAccessoriesAndAxis({
        ...manufacturingDesign,
        opciones: { ...(manufacturingDesign.opciones || {}), accesorios: [] },
      }, null, runtime, project);
      contour = (resolved.contorno || []).map((point) => [Number(point[0]), Number(point[1])]);
    }
    return { count: 0, parts: [], types: [], looseHardware: [], rearHardware: [], rearHinges: [], rearAxis: null,
      placement: { contour, anchors: [] } };
  }
  if (!runtime?.Manifold?.ofMesh || !Array.isArray(project?.regions) || !formedModel?.bodies || !formedModel?.summary) {
    throw new TypeError('El flujo raster no tiene un proyecto MoldLab válido para generar herrajes.');
  }
  const design = manufacturingDesign
    ? { ...manufacturingDesign, opciones: { ...(manufacturingDesign.opciones || {}), accesorios: configured,
      atras: configured.some((item) => ['cuello', 'bisagra'].includes(item.tipo)) ? 'espejo' : manufacturingDesign.opciones?.atras } }
    : {
      dibujo: [], colores: [],
      opciones: { accesorios: configured, atras: configured.some((item) => ['cuello', 'bisagra'].includes(item.tipo)) ? 'espejo' : null, marco: { activo: false, ancho: 0 }, pared: { activa: false, ancho: 0 } },
    };
  // The automatic workflow passes the measured physical envelope from the
  // native printed sheet. Never infer hinge height from the tallest colour
  // region: the hinge is attached to the outer rim and must not rise above it.
  const resolvedPlacement = placement && typeof placement === 'object' && placement.mode
    ? {
      ...placement,
      contourHeightMm: Number.isFinite(Number(placement.contourHeightMm))
        ? Number(placement.contourHeightMm)
        : Math.max(0, Number(placement.contourTopZ ?? 0) - Number(placement.bedPlaneZ ?? 0)),
    }
    : {};
  const axisInfo = resolveThermoformAccessoriesAndAxis(design, null, runtime, project, resolvedPlacement);
  const parts = buildThermoformAccessoryMeshes(runtime, design, null, project, null, resolvedPlacement);
  const jointIntegrity = validateThermoformAccessoryJointIntegrity(parts);
  if (!jointIntegrity.ok) throw new Error(`Los herrajes no superan la comprobación de unión: ${jointIntegrity.failed.map((item) => item.role).join(', ')}.`);

  const owned = [];
  const looseHardware = [];
  const rearHardware = [];
  const rearHinges = [];
  const summaries = [];
  try {
    for (const part of parts) {
      const source = part.mallaImpresion || part.malla;
      const partName = part.nombre || part.id || part.tipo;
      if (!(source?.vert instanceof Float32Array) || !(source?.tri instanceof Uint32Array) || !source.tri.length) {
        throw new Error(`El herraje ${partName} no produjo una malla imprimible válida.`);
      }
      const color = String(part.color || '#8495a5').toLowerCase();
      const isIntegralHinge = part.tipo === 'bisagra' && part.role === 'hinge';
      const isRemovableHingePart = part.tipo === 'bisagra' && ['hinge-pin', 'hinge-coupler'].includes(part.role);

      if (isIntegralHinge) {
        // The knuckle is physically attached on BOTH laminate faces. Keep the
        // native mesh on the front and create exactly one reflected rear copy.
        const frontSolid = makeSolid(runtime, source, partName);
        owned.push(frontSolid);
        const frontId = `hardware-${part.id}`;
        const frontRecord = {
          id: frontId, name: partName, color, channel: 0, solid: frontSolid,
          hardware: true, accessoryRole: 'hinge', accessoryType: 'bisagra', accessoryIndex: part.accessoryIndex, side: 'front',
          metadata: { ...(part.metadata || {}), side: 'front', component: 'hinge', mirroredPair: true },
        };
        formedModel.bodies.push(frontRecord);
        formedModel.summary.push({ id: frontId, name: partName, color, channel: 0, triangles: frontSolid.numTri(), volumeMm3: frontSolid.volume(), hardware: true, accessoryRole: 'hinge', accessoryType: 'bisagra', side: 'front' });
        summaries.push({ id: frontId, name: partName, type: 'bisagra', role: 'hinge', side: 'front', metadata: frontRecord.metadata });

        const rearMesh = reflectTriangleMesh(source, axisInfo.axis);
        const rearSolid = makeSolid(runtime, rearMesh, `${partName} posterior`);
        owned.push(rearSolid);
        const rearId = `hardware-${part.id}-rear`;
        const rearRecord = {
          id: rearId, name: `${partName} · posterior`, color, channel: 0, solid: rearSolid,
          hardware: true, accessoryRole: 'hinge-rear', accessoryType: 'bisagra', accessoryIndex: part.accessoryIndex, side: 'rear',
          metadata: { ...(part.metadata || {}), side: 'rear', component: 'hinge', mirroredFromFront: true, mirroredPair: true },
        };
        rearHinges.push(rearRecord);
        summaries.push({ id: rearId, name: rearRecord.name, type: 'bisagra', role: 'hinge-rear', side: 'rear', metadata: rearRecord.metadata });
        continue;
      }

      // The pasante and pressure coupler are single loose assembly parts. They
      // are not duplicated by reflecting the rear knuckle.
      const isRearNeck = part.role === 'neck-rear';
      // The rear half of the threaded closure belongs on the opposite face of
      // the hinge fold line. The neck builder creates both thread halves in the
      // same local frame; mirror the rear half across the hinge axis before it
      // is fused into the rear laminate.
      const solidMesh = isRearNeck && axisInfo.axis ? reflectTriangleMesh(source, axisInfo.axis) : source;
      const solid = makeSolid(runtime, solidMesh, partName);
      owned.push(solid);
      const removableHingeRole = isRemovableHingePart ? `${part.role}-rear` : part.role;
      const id = `hardware-${part.id}${isRemovableHingePart ? '-rear' : ''}`;
      const side = isRearNeck || isRemovableHingePart ? 'rear' : 'front';
      const role = isRemovableHingePart ? removableHingeRole : part.role;
      const record = {
        id, name: `${partName}${isRemovableHingePart ? ' · posterior' : ''}`, color, channel: 0, solid,
        hardware: true, accessoryRole: role, accessoryType: part.tipo, accessoryIndex: part.accessoryIndex, side,
        metadata: { ...(part.metadata || {}), side, ...(isRearNeck ? { mirroredAcrossHingeAxis: true } : {}), ...(isRemovableHingePart ? { assemblyPart: true, singleInstance: true } : {}) },
      };
      if (isRearNeck) rearHardware.push(record);
      else if (isSeparatelyPrintableThermoformAccessory({ ...part, role })) {
        looseHardware.push(record);
        if (part.tipo === 'grapa' && design.opciones?.atras && axisInfo.axis) {
          const rearMesh = reflectTriangleMesh(source, axisInfo.axis);
          const rearSolid = makeSolid(runtime, rearMesh, `${partName} posterior`);
          owned.push(rearSolid);
          const rearId = `${id}-rear`;
          const rearRecord = {
            ...record,
            id: rearId,
            name: `${partName} · posterior`,
            solid: rearSolid,
            side: 'rear',
            metadata: { ...(record.metadata || {}), side: 'rear', mirroredFrom: id },
          };
          looseHardware.push(rearRecord);
          summaries.push({ id: rearId, name: rearRecord.name, type: 'grapa', role: 'grapa-clip', side: 'rear', metadata: rearRecord.metadata });
        }
      } else {
        formedModel.bodies.push(record);
        formedModel.summary.push({ id, name: record.name, color, channel: 0, triangles: solid.numTri(), volumeMm3: solid.volume(), hardware: true, accessoryRole: role, accessoryType: part.tipo, side });
      }
      summaries.push({ id, name: record.name, type: part.tipo, role, side, metadata: record.metadata });
    }
  } catch (error) {
    for (const solid of owned) { try { solid.delete(); } catch { /* best effort cleanup */ } }
    throw error;
  }


  const types = [...new Set(configured.map((item) => String(item.tipo)))];
  const hardwareCount = summaries.length;
  project.metadata = { ...(project.metadata || {}), hardwareCount, hardwareTypes: types, rearFaceMode: rearHardware.length || rearHinges.length ? 'mirrored-hardware' : null };
  return {
    count: hardwareCount,
    parts: summaries,
    types, looseHardware, rearHardware, rearHinges, rearAxis: axisInfo.axis ?? null, jointIntegrity,
    placement: {
      contour: (axisInfo.contorno || []).map((point) => [Number(point[0]), Number(point[1])]),
      anchors: (axisInfo.accessories || []).map((item) => ({
        id: item.id, tipo: item.tipo, dir: Number.isFinite(Number(item.dir)) ? Number(item.dir) : null,
        pos: Number.isFinite(Number(item.pos)) ? Number(item.pos) : null,
        offsetOutMm: Number.isFinite(Number(item.offsetOutMm)) ? Number(item.offsetOutMm) : 0,
        manualPlacement: item.manualPlacement === true,
        p: [Number(item.frame?.p?.[0] ?? 0), Number(item.frame?.p?.[1] ?? 0)],
        normal: [Number(item.frame?.n?.[0] ?? 0), Number(item.frame?.n?.[1] ?? 1)],
      })),
    },
  };
}
