import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformPressedPart, buildThermoformPrintedSheet } from '../src/integration/thermoform-production-bridge.mjs';
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from '../src/fabrication/laminate-border-geometry.mjs';

let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function project(thickness) {
  return {
    nombre: `Perimeter height ${thickness} mm`,
    opciones: {
      modo: 'altura', apilado: 'filamento', ancho: 80, grosor: thickness, grosorBase: 1.4,
      suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: true, ancho: 3, grosor: thickness },
      pared: { activa: true, ancho: 1, alto: 3 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      accesorios: [], atras: null,
    },
    regiones: [
      { poligonos: [rect(-20, -15, -4, 15)] },
      { poligonos: [rect(4, -15, 20, 15)] },
    ],
    colores: [
      { nombre: 'Verde', color: '#008000', formado: 2, incluir: true, impresion: 0 },
      { nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true, impresion: 0 },
    ],
    dibujo: [rect(-24, -19, 24, 19)],
    borde: { hacia: 'afuera', ancho: 1.5 },
  };
}

function maxZ(mesh) {
  let value = -Infinity;
  for (let index = 2; index < mesh.vert.length; index += 3) value = Math.max(value, mesh.vert[index]);
  return value;
}

test('mesh-margin band stays flush with the artwork while the outer wall remains raised', async () => {
  assert.ok(Math.abs(resolveThermoformPerimeterHeightMm(1.6) - 2.4) < 1e-6);
  assert.equal(resolveThermoformPerimeterHeightMm(4), 5);
  const wasm = await getRuntime();
  const thin = buildThermoformPrintedSheet(wasm, project(1.6));
  const thick = buildThermoformPrintedSheet(wasm, project(4));
  assert.equal(thin.supported, true);
  assert.equal(thick.supported, true);

  const thinFrame = thin.cuerpos.find((body) => body.accesorio === 'laminate-frame')?.malla;
  const thickFrame = thick.cuerpos.find((body) => body.accesorio === 'laminate-frame')?.malla;
  const thinWallMesh = thin.cuerpos.find((body) => body.accesorio === 'laminate-wall')?.malla;
  const thickWallMesh = thick.cuerpos.find((body) => body.accesorio === 'laminate-wall')?.malla;
  const thinDesignBorder = thin.cuerpos.find((body) => body.accesorio === 'laminate-design-border')?.malla;
  const thickDesignBorder = thick.cuerpos.find((body) => body.accesorio === 'laminate-design-border')?.malla;
  assert.ok(thinFrame && thickFrame, 'the mesh-margin band must exist at both sheet thicknesses');
  assert.ok(thinWallMesh && thickWallMesh, 'the outer wall must exist at both sheet thicknesses');
  assert.ok(thinDesignBorder && thickDesignBorder, 'the source design border remains a separate structural band');
  assert.ok(Math.abs(maxZ(thinFrame) - 1.6) < 1e-5, 'mesh margin must end exactly at the 1.6 mm artwork surface');
  assert.ok(Math.abs(maxZ(thickFrame) - 4) < 1e-5, 'mesh margin must end exactly at the 4 mm artwork surface');
  assert.ok(maxZ(thinWallMesh) > 1.6 && maxZ(thickWallMesh) > 4, 'the external wall remains above the sheet');
  assert.ok(maxZ(thickWallMesh) > maxZ(thinWallMesh) + 1.5, 'the external wall still grows with sheet thickness');
  assert.ok(maxZ(thinDesignBorder) > 1.6 && maxZ(thickDesignBorder) > 4, 'the separate design rim keeps its existing structural height');

  const meshMarginZoneThin = thin.zonas.find((zone) => zone.tipo === 'borde' && zone.subtipo === 'structural-perimeter');
  const meshMarginZoneThick = thick.zonas.find((zone) => zone.tipo === 'borde' && zone.subtipo === 'structural-perimeter');
  assert.ok(meshMarginZoneThin && meshMarginZoneThick, 'the 3MF keeps one combined structural border modifier');
  assert.ok(meshMarginZoneThin.subtipos.includes('mesh-margin') && meshMarginZoneThick.subtipos.includes('mesh-margin'));
  assert.ok(meshMarginZoneThin.subtipos.includes('outer-wall') && meshMarginZoneThick.subtipos.includes('outer-wall'));
  assert.ok(Math.abs(meshMarginZoneThin.segmentos.find((item) => item.subtipo === 'mesh-margin').alturaMm - 1.6) < 1e-5);
  assert.ok(Math.abs(meshMarginZoneThick.segmentos.find((item) => item.subtipo === 'mesh-margin').alturaMm - 4) < 1e-5);
  assert.ok(meshMarginZoneThin.segmentos.find((item) => item.subtipo === 'outer-wall').alturaMm > 1.6);
  assert.ok(meshMarginZoneThick.segmentos.find((item) => item.subtipo === 'outer-wall').alturaMm > 4);

  const stepped = project(1.6);
  stepped.colores[0].impresion = 0.8;
  stepped.colores[1].impresion = 1.4;
  const steppedSheet = buildThermoformPrintedSheet(wasm, stepped);
  assert.equal(steppedSheet.supported, true);
  const steppedFrame = steppedSheet.cuerpos.find((body) => body.accesorio === 'laminate-frame')?.malla;
  assert.ok(steppedFrame);
  assert.ok(Math.abs(maxZ(steppedFrame) - resolveThermoformMeshTopHeightMm(stepped, 1.6)) < 1e-5,
    'in classic colour steps the mesh margin matches the highest visible colour level, never exceeds it');
  steppedSheet.dispose?.();

  const thinPressed = buildThermoformPressedPart(wasm, project(1.6));
  const thickPressed = buildThermoformPressedPart(wasm, project(4));
  assert.equal(thinPressed.supported, true);
  assert.equal(thickPressed.supported, true);
  const thinWall = thinPressed.piezas.find((body) => body.accesorio === 'pressed-wall')?.malla;
  const thickWall = thickPressed.piezas.find((body) => body.accesorio === 'pressed-wall')?.malla;
  assert.ok(thinWall && thickWall, 'pressed mould outer wall meshes must be present');
  assert.ok(maxZ(thinWall) > 1.6 && maxZ(thickWall) > 4, 'pressed mould wall must stay higher than the sheet');
  assert.ok(maxZ(thickWall) > maxZ(thinWall) + 1.5, 'pressed mould wall must grow with sheet thickness');
});
