// Visor 3D del termoformado: lámina impresa, moldes y pieza prensada, con la animación de uso.
// Manipulación directa: flechas por color para subir o bajar su altura (arrastrar; opción Beta, apagada: `flechas`) y accesorios que se deslizan por el borde.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { fraccionMasCercana, puntoEnBorde, ACCESORIOS, LARGO_3D, GIRAN, GIRO_MAX } from './accessory-placement.mjs?build=2.1.0';
import { ETAPAS, tramo, girarVector2 } from './viewer-motion.mjs?build=2.1.0';
import { dentroDe, puntoDentro, distanciaA } from './viewer-polygon-geometry.mjs?build=2.1.0';
import { geometriaDeMalla, geometriaDeMolde } from './viewer-mesh-geometry.mjs?build=2.1.0';
import { ratioPorCarga, ratioDuranteMovimiento, siguienteRatioAdaptativo } from './viewer-quality-policy.mjs?build=2.1.0';
import { vaciarGrupo, liberarArbol } from './viewer-resource-lifecycle.mjs?build=2.1.0';
import { measureToolingStationFrame } from './tooling-station-frame.mjs?build=2.1.0';
import { createViewerPresentationState, createAccessoryAnchorMarker, createAccessoryRotationControl, createDirectionalHandle, createThermoformSheetSurfaceMaterial, scheduleGhostExpiry, activateFinishedPartPreview } from './interaction-primitives.mjs?build=2.1.0';

const css = (v, porDefecto) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || porDefecto;
const girarV = girarVector2;

function alturaInicialDeLamina(configuredLift, maximumHeight, femaleMinimumZ) {
  const requested = Number(configuredLift);
  if (configuredLift !== null && configuredLift !== undefined && Number.isFinite(requested)) return requested;
  const negativeOffset = Math.min(0, Number(femaleMinimumZ) || 0);
  return Number(maximumHeight) + 4 - negativeOffset;
}

// Recorrido visual propio de PCP MoldLab: vista explotada, alineación, verificación de encaje,
// liberación de la pieza y presentación del conjunto. No reproduce una secuencia térmica de terceros.


// norm: normales que manda el motor (la piel de la Pieza final: curvas lisas); si no vienen, se calculan aquí

// caja de un grupo sin contar su posición ni su giro (la animación del Paso 4 voltea la Pieza final)
function cajaLocal(group) {
  const bounds = new THREE.Box3();
  group.updateMatrixWorld(true);
  group.traverse((object) => {
    if (!object.isMesh || !object.geometry) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const localBox = object.geometry.boundingBox.clone();
    localBox.applyMatrix4(object.matrixWorld);
    bounds.union(localBox);
  });
  return bounds;
}

function salaDeEstudio(renderer, intensity) {
  const environment = new RoomEnvironment(renderer);
  environment.rotation.x = Math.PI / 2;
  environment.traverse((object) => {
    if (object.isLight) object.intensity *= intensity;
    if (object.material?.isMeshBasicMaterial) object.material.color.multiplyScalar(intensity);
  });

  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromScene(environment, 0.04).texture;
  } finally {
    generator.dispose();
    environment.dispose();
  }
}

const MATE = 0.9;

function materialPiel(colour) {
  const material = new THREE.MeshStandardMaterial({
    color: colour,
    roughness: MATE,
    side: THREE.DoubleSide,
  });
  const tint = { value: new THREE.Color(0, 0, 0) };
  const strength = { value: 0 };
  material.userData.tinte = tint;
  material.userData.fuerza = strength;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTinte = tint;
    shader.uniforms.uFuerza = strength;
    const declaration = 'uniform vec3 uTinte;\nuniform float uFuerza;\n';
    const colourStage = [
      '#include <color_fragment>',
      'diffuseColor.rgb = mix(diffuseColor.rgb, uTinte, uFuerza);',
      'if (!gl_FrontFacing) diffuseColor.rgb *= 0.45;',
    ].join('\n');
    shader.fragmentShader = `${declaration}${shader.fragmentShader.replace('#include <color_fragment>', colourStage)}`;
  };
  return material;
}

const TINTE_ELEGIDO = new THREE.Color(0xe8891c);

function medirGrupoDeEspalda(group, parent, hasPieces) {
  group.updateMatrixWorld(true);
  parent.position.set(0, 0, 0);
  parent.updateMatrixWorld(true);
  if (!hasPieces) return null;

  const bounds = new THREE.Box3();
  for (const child of group.children) bounds.expandByObject(child);
  return bounds;
}

function actualizarEmisionMaterial(material, colour, intensity) {
  const materials = Array.isArray(material) ? material : [material];
  for (const entry of materials) {
    if (!entry?.emissive) continue;
    entry.emissive.setHex(colour);
    entry.emissiveIntensity = intensity;
  }
}

export { ETAPAS };
export { puntoDentro };

function buildContourSegments(contours, selectedIds) {
  const rings = [];
  let vertexPairs = 0;
  for (const id of selectedIds) {
    const contour = contours[id];
    if (!contour) continue;
    for (const ring of contour.anillos || []) {
      if (ring.length < 2) continue;
      rings.push({ ring, z: contour.z + 0.05 });
      vertexPairs += ring.length;
    }
  }
  const output = new Float32Array(vertexPairs * 6);
  let offset = 0;
  for (const { ring, z } of rings) {
    for (let index = 0; index < ring.length; index++) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      output[offset++] = a[0]; output[offset++] = a[1]; output[offset++] = z;
      output[offset++] = b[0]; output[offset++] = b[1]; output[offset++] = z;
    }
  }
  return output;
}

const VIEWER_CALLBACKS = Object.freeze([
  'alCambiarAltura', 'alMoverAccesorio', 'alSoltarAccesorio',
  'alMoverAlturaAccesorio', 'alSoltarAlturaAccesorio',
  'alMoverLargo', 'alSoltarLargo', 'alMoverGiro', 'alSoltarGiro',
  'alElegir', 'alPasar',
]);

function createViewerRuntime(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.domElement.classList.add('lienzo');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 5000);
  camera.up.set(0, 0, 1);
  camera.position.fromArray([90, -170, 150]);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;

  scene.environment = salaDeEstudio(renderer, 0.55);
  const lighting = [
    { position: [60, -80, 200], power: 0.75 },
    { position: [-80, 100, 60], power: 0.15 },
  ];
  for (const source of lighting) {
    const light = new THREE.DirectionalLight(0xffffff, source.power);
    light.position.fromArray(source.position);
    scene.add(light);
  }
  return { renderer, pixelRatio, scene, camera, orbit };
}

function createViewerLayers(scene) {
  const layer = () => new THREE.Group();
  const main = layer();
  const pressed = layer();
  const guides = layer();
  const tour = layer();
  const rearParent = layer();
  const rear = layer();
  const handles = layer();
  const outlines = layer();
  tour.visible = false;
  rear.visible = false;
  rearParent.add(rear);
  scene.add(main, pressed, guides, tour, rearParent, handles, outlines);
  return {
    grupo: main,
    grupoForma: pressed,
    grupoGuiaFormado: guides,
    _tourMarks: tour,
    espaldaPadre: rearParent,
    grupoEspalda: rear,
    asas: handles,
    grupoElegidos: outlines,
  };
}

function createOutlineMaterials() {
  const palette = [
    { colour: 0x1d2530, thickness: 5 },
    { colour: 0xffffff, thickness: 2.2 },
    { colour: 0x2f7cf6, thickness: 3 },
  ];
  return palette.map(({ colour, thickness }) => {
    const material = new LineMaterial({ color: colour, linewidth: thickness });
    material.depthTest = false;
    material.depthWrite = false;
    material.transparent = true;
    return material;
  });
}

function installRenderScheduler(viewer) {
  viewer._sucio = true;
  viewer._frameId = null;
  viewer._renderAdaptativo = 0;
  viewer._slowFrames = 0;
  viewer._lastMotionAt = -Infinity;

  const request = () => {
    if (viewer._disposed || viewer._pausada || viewer._frameId !== null) return;
    viewer._frameId = requestAnimationFrame(draw);
  };
  viewer._programarFrame = request;
  viewer._orbitChange = () => {
    viewer._movio = true;
    viewer._sucio = true;
    request();
  };
  viewer.orbit.addEventListener('change', viewer._orbitChange);

  const draw = (timestamp) => {
    viewer._frameId = null;
    if (viewer._disposed || viewer._pausada) return;
    viewer.orbit.update();

    const moved = Boolean(viewer._movio);
    viewer._movio = false;
    if (moved) {
      viewer._lastMotionAt = timestamp;
      viewer._slowFrames = 0;
    }
    if (viewer._mirar && !viewer._apretado) {
      const pointer = viewer._mirar;
      viewer._mirar = null;
      viewer._ponerPasando(viewer.zonaEn(pointer.x, pointer.y)?.zona ?? null);
    }

    const reduced = viewer.liviano && timestamp - viewer._lastMotionAt < 300;
    if (reduced !== viewer._bajo) {
      viewer._bajo = reduced;
      viewer.renderer.setPixelRatio(reduced
        ? Math.max(0.5, viewer._ratioCarga / 2)
        : viewer._ratioCarga);
      viewer._sucio = true;
    }

    if (viewer._sucio) {
      viewer._sucio = false;
      const started = performance.now();
      viewer.renderer.render(viewer.scene, viewer.camera);
      const elapsed = performance.now() - started;
      if (elapsed > 45) {
        viewer._slowFrames++;
        const nextRatio = siguienteRatioAdaptativo(
          viewer.renderer.getPixelRatio(), elapsed, viewer._renderAdaptativo, 3,
        );
        if (nextRatio != null) {
          viewer._renderAdaptativo++;
          viewer.renderer.setPixelRatio(nextRatio);
          viewer._sucio = true;
        }
        if (viewer._slowFrames >= 3) viewer.liviano = true;
      } else if (elapsed < 24 && viewer._triangulosVista < 150000) {
        viewer._slowFrames = 0;
        viewer._renderAdaptativo = 0;
      }
    }
    if (moved || viewer._sucio) request();
  };
}

export class VisorTermo {
  constructor(contenedor, callbacks = {}) {
    this.contenedor = contenedor;
    this.cb = Object.fromEntries(VIEWER_CALLBACKS.map((name) => [name, callbacks?.[name]]));
    Object.assign(this, createViewerRuntime(contenedor));
    Object.assign(this, createViewerLayers(this.scene));

    this.nitidez = this.pixelRatio;
    this._tourLayout = null;
    this.forma = null;
    this.elegidos = { zonas: new Set(), colores: new Set() };
    this.pasando = null;
    this._lineas = createOutlineMaterials();
    Object.assign(this, createViewerPresentationState());
    this._abortController = new AbortController();
    this.liviano = false;
    this._resizeObserver = new ResizeObserver(() => this._tam());
    this._resizeObserver.observe(contenedor);
    this._rejilla();
    this._tam();
    this._eventos();

    const refreshable = ['mostrar', 'mostrarForma', 'mostrarEspalda', 'aplicarModo', 'encuadrar', '_asas', '_tam'];
    for (const methodName of refreshable) {
      const method = this[methodName].bind(this);
      this[methodName] = (...args) => {
        const result = method(...args);
        this.pedirDibujo();
        return result;
      };
    }
    installRenderScheduler(this);
  }

  get pausada() { return this._pausada; }
  set pausada(v) {
    this._pausada = !!v;
    if (!this._pausada) { this._sucio = true; this._programarFrame?.(); }
    else if (this._frameId != null) { cancelAnimationFrame(this._frameId); this._frameId = null; }
  }
  _actualizarCalidadVista() {
    // Keep large MoldLab previews responsive: high triangle counts use a
    // reduced device-pixel ratio while the manufacturing meshes remain exact.
    let triangles = 0;
    this.scene.traverse((object) => {
      if (!object.isMesh || !object.geometry) return;
      const indexCount = object.geometry.index?.count;
      const vertexCount = object.geometry.attributes?.position?.count || 0;
      triangles += Math.floor((indexCount ?? vertexCount) / 3);
    });
    this._triangulosVista = triangles;
    this._ratioCarga = ratioPorCarga(triangles, this.nitidez);
    const ratio = ratioDuranteMovimiento(this._ratioCarga, this._bajo);
    if (Math.abs(this.renderer.getPixelRatio() - ratio) > 0.01) this.renderer.setPixelRatio(ratio);
  }
  pedirDibujo() { if (this._disposed) return; this._actualizarCalidadVista(); this._sucio = true; this._programarFrame?.(); }
  actualizarTema() {
    // El fondo 3D y la rejilla son objetos Three.js: no heredan automáticamente
    // los cambios de las variables CSS del documento padre.
    this._rejilla();
    this.pedirDibujo();
  }

  _tam() {
    const { width, height } = this.contenedor.getBoundingClientRect();
    const viewportWidth = Math.max(1, width);
    const viewportHeight = Math.max(1, height);
    this.renderer.setSize(viewportWidth, viewportHeight, false);
    this._ajustarCamaraAlViewport(viewportWidth, viewportHeight);
    this._ajustarGrosorLineas(viewportWidth, viewportHeight);
  }

  _ajustarCamaraAlViewport(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  _ajustarGrosorLineas(width, height) {
    for (const material of this._lineas || []) material.resolution.set(width, height);
  }

  _rejilla() {
    this.scene.background = new THREE.Color(css('--vista', '#dce2e8'));
    const oldGrid = this.rejilla;
    if (oldGrid) {
      oldGrid.removeFromParent();
      oldGrid.geometry?.dispose?.();
      const materials = Array.isArray(oldGrid.material) ? oldGrid.material : [oldGrid.material];
      materials.forEach((material) => material?.dispose?.());
    }
    const heavy = new THREE.Color(css('--rejilla-gruesa', '#a9b4bf'));
    const light = new THREE.Color(css('--rejilla-fina', '#c8d0d8'));
    const grid = new THREE.GridHelper(400, 40, heavy, light);
    grid.rotateX(Math.PI / 2);
    this.rejilla = grid;
    this.scene.add(grid);
  }

  // ---------- contenido ----------
  mostrar(result, palette) {
    const replaceGhost = this.modo !== 'prensada';
    if (replaceGhost) this._quitarFantasma();
    this.resultado = result;
    this.colores = palette;
    this._actualizarEscenaBase();
  }

  _actualizarEscenaBase() {
    this._rejilla();
    this._armar();
  }

  // Construye la pieza terminada a partir de las mallas del modelo de fabricación.
  mostrarForma(forma, colores) {
    this._limpiarTour();
    this._quitarFantasma();
    vaciarGrupo(this.grupoForma);
    this.forma = forma;
    this.colores = colores;
    this._brillo = 0;

    const pieces = forma?.piezas || [];
    this.grupoForma.add(...pieces.map((piece) => this._meshDePieza(piece)));
    this._armarSeleccion();
    this.pasando = null;
    this._pintarElegidos();
    this._cajaForma = null;
    activateFinishedPartPreview(this, pieces.length, () => cajaLocal(this.grupoForma).min.z);
  }

  _meshDePieza(piece) {
    const colour = this.colores[piece.color]?.color || '#999999';
    const mesh = new THREE.Mesh(geometriaDeMalla(piece.malla), materialPiel(new THREE.Color(colour)));
    mesh.userData.color = piece.color;
    mesh.userData.solido = Boolean(piece.solido);
    if (piece.accesorio != null) mesh.userData.accesorio = piece.accesorio;
    if (piece.indiceAccesorio != null) mesh.userData.indiceAccesorio = piece.indiceAccesorio;
    return mesh;
  }

  // Pieza final de la espalda (Paso 4, «Pieza de dos caras»): la forma (la de adelante, o la lisa/redondeada sin reflejar)
  // reflejada sobre el plano del eje del cuello (`eje` = { p, t }, en las coordenadas de la lámina). Así cae como al voltear
  // la hoja. `colorFijo`: índice de color para toda la pieza (lisa y redondeada van de un solo color).
  mostrarEspalda(forma, eje, colorFijo = null) {
    vaciarGrupo(this.grupoEspalda);
    const pieces = (forma?.piezas || []).map((piece) => {
      const colourIndex = colorFijo ?? piece.color;
      const colour = new THREE.Color(this.colores[colourIndex]?.color || '#999999');
      return new THREE.Mesh(geometriaDeMalla(piece.malla), materialPiel(colour));
    });
    this.grupoEspalda.add(...pieces);

    this.grupoEspalda.matrixAutoUpdate = true;
    this.grupoEspalda.matrix.identity();
    if (eje) {
      const angle = Math.atan2(eje.t[1], eje.t[0]);
      const pivot = new THREE.Matrix4().makeTranslation(eje.p[0], eje.p[1], 0);
      const undoPivot = new THREE.Matrix4().makeTranslation(-eje.p[0], -eje.p[1], 0);
      const align = new THREE.Matrix4().makeRotationZ(angle);
      const unalign = new THREE.Matrix4().makeRotationZ(-angle);
      const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
      this.grupoEspalda.matrix.copy(pivot).multiply(align).multiply(mirror).multiply(unalign).multiply(undoPivot);
      this.grupoEspalda.matrixAutoUpdate = false;
      this.grupoEspalda.matrixWorldNeedsUpdate = true;
    }
    this._cajaEspalda = medirGrupoDeEspalda(
      this.grupoEspalda,
      this.espaldaPadre,
      pieces.length > 0,
    );
    this._pisoEspalda = this._cajaEspalda ? this._cajaEspalda.min.z - 0.05 : 0;
    this.aplicarModo();
  }

  _limpiarTour() {
    if (this._tourMarks) {
      vaciarGrupo(this._tourMarks);
      this._tourMarks.visible = false;
    }
    this._tourLayout = null;
  }

  _limpiar() {
    this._limpiarTour();
    // La liberación recorre también subgrupos y deduplica recursos compartidos.
    vaciarGrupo(this.grupo);
    vaciarGrupo(this.asas);
    vaciarGrupo(this.grupoGuiaFormado);
    this.grupoGuiaFormado.visible = false;
    this._flechasFormado = null;
    this.hoja = this.macho = this.hembra = this.pines = this.accesoriosMoldLab = null;
    this._pinesBase = null;
  }

  _armar() {
    this._limpiar();
    const model = this.resultado;
    if (!model) return;

    const field = model.campo;
    const { nx, ny, x0, y0, paso, H, T, etiqueta } = field;
    const sampleCount = nx * ny;
    const materialColor = (index) => new THREE.Color(this.colores[index]?.color || '#999999');
    const frameColour = materialColor(model.colorMarco);

    // The preview sheet is a two-sided height field. Keep the two vertex layers
    // in separate ranges because applying the forming motion updates their Z values.
    const coordinates = new Float32Array(sampleCount * 6);
    const vertexColours = new Float32Array(sampleCount * 6);
    for (let index = 0; index < sampleCount; index++) {
      const x = index % nx;
      const y = Math.floor(index / nx);
      const swatch = etiqueta[index] >= 0 ? materialColor(etiqueta[index]) : frameColour;
      const colourOffset = index * 3;
      for (let face = 0; face < 2; face++) {
        const vertex = index + face * sampleCount;
        const offset = vertex * 3;
        coordinates[offset] = x0 + x * paso;
        coordinates[offset + 1] = y0 + y * paso;
        vertexColours[offset] = swatch.r;
        vertexColours[offset + 1] = swatch.g;
        vertexColours[offset + 2] = swatch.b;
      }
    }

    const surfaceIndices = [];
    const valid = (index) => etiqueta[index] >= 0 || T[index] > 0;
    for (let row = 0; row < ny - 1; row++) {
      for (let column = 0; column < nx - 1; column++) {
        const topLeft = row * nx + column;
        const topRight = topLeft + 1;
        const bottomRight = topLeft + nx + 1;
        const bottomLeft = topLeft + nx;
        if (![topLeft, topRight, bottomRight, bottomLeft].every(valid)) continue;
        surfaceIndices.push(topLeft, topRight, bottomRight, topLeft, bottomRight, bottomLeft);
        surfaceIndices.push(
          topLeft + sampleCount, bottomRight + sampleCount, topRight + sampleCount,
          topLeft + sampleCount, bottomLeft + sampleCount, bottomRight + sampleCount,
        );
      }
    }
    const sheetGeometry = new THREE.BufferGeometry();
    sheetGeometry.setAttribute('position', new THREE.BufferAttribute(coordinates, 3));
    sheetGeometry.setAttribute('color', new THREE.BufferAttribute(vertexColours, 3));
    sheetGeometry.setIndex(surfaceIndices);
    this.hoja = new THREE.Mesh(sheetGeometry, createThermoformSheetSurfaceMaterial(THREE, MATE));
    this.grupo.add(this.hoja);

    const buildPrintedLayer = (bodies) => {
      const layer = new THREE.Group();
      for (const body of bodies || []) {
        const mesh = new THREE.Mesh(
          geometriaDeMalla(body.malla),
          new THREE.MeshStandardMaterial({ color: materialColor(body.color), roughness: MATE }),
        );
        layer.add(mesh);
      }
      return layer;
    };
    this.impresa = buildPrintedLayer(model.cuerpos);
    this._brillo = 0;
    this.grupo.add(this.impresa);

    this.impresaAtras = null;
    if (model.atras?.cuerpos?.length) {
      const rearLayer = buildPrintedLayer(model.atras.cuerpos);
      const frontBounds = new THREE.Box3().setFromObject(this.impresa);
      const rearBounds = new THREE.Box3().setFromObject(rearLayer);
      rearLayer.position.x = frontBounds.max.x + 20 - rearBounds.min.x;
      this.impresaAtras = rearLayer;
      this.grupo.add(rearLayer);
    }

    this.macho = this.hembra = this.pines = null;
    if (model.moldes) {
      const moulds = model.moldes;
      const translucentTool = new THREE.MeshStandardMaterial({
        color: 0xd9dfe6, roughness: 0.8, transparent: true, opacity: 0.65, depthWrite: false,
      });
      const fixedTool = new THREE.MeshStandardMaterial({ color: 0x9aa6b3, roughness: 0.8 });
      this.macho = new THREE.Mesh(geometriaDeMolde(moulds.macho.malla, moulds.caja), translucentTool);
      this.hembra = new THREE.Mesh(geometriaDeMolde(moulds.hembra.malla, moulds.caja), fixedTool);
      this.macho.geometry.computeBoundingBox();
      this.hembra.geometry.computeBoundingBox();
      this.grupo.add(this.macho, this.hembra);

      if (moulds.pines) {
        const pinMesh = new THREE.Mesh(geometriaDeMalla(moulds.pines.malla), new THREE.MeshStandardMaterial({ color: 0x9aa6b3, roughness: 0.8 }));
        const bounds = this.hembra.geometry.boundingBox;
        pinMesh.position.set(bounds.min.x + 5, -bounds.max.y - 8, 0);
        this.pines = pinMesh;
        this._pinesBase = pinMesh.position.clone();
        this.grupo.add(pinMesh);
      }
    }

    this.moldesAtras = null;
    this._cajaMoldesAtras = null;
    this.accesoriosMoldLab = null;
    if (model.moldes?.atras && this.hembra) {
      const rear = model.moldes.atras;
      const rearTools = new THREE.Group();
      const rearMacho = new THREE.Mesh(
        geometriaDeMolde(rear.macho.malla, rear.caja || model.moldes.caja),
        new THREE.MeshStandardMaterial({ color: 0xd9dfe6, roughness: 0.8 }),
      );
      const rearHembra = new THREE.Mesh(
        geometriaDeMolde(rear.hembra.malla, rear.caja || model.moldes.caja),
        new THREE.MeshStandardMaterial({ color: 0x9aa6b3, roughness: 0.8 }),
      );
      rearMacho.geometry.computeBoundingBox();
      rearHembra.geometry.computeBoundingBox();
      const femaleBounds = rearHembra.geometry.boundingBox;
      const maleBounds = rearMacho.geometry.boundingBox;
      rearHembra.rotation.y = Math.PI;
      rearHembra.position.set(0, 0, femaleBounds.max.z);
      rearMacho.position.set(-femaleBounds.min.x + 12 - maleBounds.min.x, 0, -maleBounds.min.z);
      rearTools.add(rearMacho, rearHembra);
      this._addAccessoryMeshes(rearTools, model.moldes.accesorios, 'rear');
      rearTools.updateMatrixWorld(true);
      const frontBounds = new THREE.Box3();
      [this.hembra, this.macho, this.pines].filter(Boolean).forEach((object) => frontBounds.expandByObject(object));
      const rearBounds = new THREE.Box3().setFromObject(rearTools);
      rearTools.position.set(
        frontBounds.min.x - rearBounds.min.x,
        frontBounds.min.y - 26 - rearBounds.max.y,
        0,
      );
      this.moldesAtras = rearTools;
      this.grupo.add(rearTools);

      const frontTools = new THREE.Group();
      this._addAccessoryMeshes(frontTools, model.moldes.accesorios, 'front');
      if (frontTools.children.length) {
        this.accesoriosMoldLab = frontTools;
        this.grupo.add(frontTools);
      }
    }

    if (!this.accesoriosMoldLab && model.moldes?.accesorios?.length) {
      const frontTools = new THREE.Group();
      this._addAccessoryMeshes(frontTools, model.moldes.accesorios, 'front');
      if (frontTools.children.length) {
        this.accesoriosMoldLab = frontTools;
        this.grupo.add(frontTools);
      }
    }

    let highestSurface = 0;
    for (let index = 0; index < H.length; index += 1) {
      highestSurface = Math.max(highestSurface, Number(H[index]) + Number(T[index] || 0));
    }
    this.hmax = highestSurface;
    this._actualizarPresentacionTrasCarga();
  }

  _actualizarPresentacionTrasCarga() {
    this.aplicarModo();

    const firstLayout = this._encuadrado !== true;
    const mouldLayout = this.modo === 'moldes' && Boolean(this.macho) && this._moldesEncuadrados !== true;
    if (!firstLayout && !mouldLayout) return;

    this.encuadrar();
    if (firstLayout) this._encuadrado = true;
    if (mouldLayout) this._moldesEncuadrados = true;
  }

  _addAccessoryMeshes(group, accessories, side) {
    for (const item of accessories || []) {
      const isRear = item.side === 'rear';
      if ((side === 'rear') !== isRear || !item.malla?.vert?.length) continue;
      const pinLike = String(item.role || '').includes('pin');
      const mesh = new THREE.Mesh(
        geometriaDeMalla(item.malla),
        new THREE.MeshStandardMaterial({
          color: item.color || 0x8795a5,
          roughness: 0.72,
          metalness: pinLike ? 0.12 : 0,
        }),
      );
      mesh.userData = { moldlabAccessory: item.id, role: item.role };
      group.add(mesh);
    }
  }

  // Cambios de presentación propios de MoldLab. La selección de modo no modifica
  // geometría: únicamente actualiza visibilidad y decide si hace falta reencuadrar.
  ponerModo(modo) {
    const modoAnterior = this.modo;
    const cambioDeVista = !Object.is(modoAnterior, modo);

    this.modo = modo;
    this.aplicarModo();

    if (!cambioDeVista) return false;

    this._moldesEncuadrados = Boolean(this.macho);
    this.encuadrar();
    return true;
  }

  ponerUso(etapa) {
    this.k = etapa;
    this.aplicarModo();
  }

  _prepararGuiasFormado(caja, altura) {
    if (this._flechasFormado?.length) return;
    const xs = [caja.min.x + (caja.max.x-caja.min.x)*0.24, (caja.min.x+caja.max.x)/2, caja.min.x + (caja.max.x-caja.min.x)*0.76];
    const ys = [caja.min.y + (caja.max.y-caja.min.y)*0.24, (caja.min.y+caja.max.y)/2, caja.min.y + (caja.max.y-caja.min.y)*0.76];
    const arrows=[];
    for (let iy=0; iy<ys.length; iy++) for (let ix=0; ix<xs.length; ix++) {
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(0,0,-1), new THREE.Vector3(xs[ix],ys[iy],altura+10), 7, 0x159eaa, 2.2, 1.25);
      arrow.line.material.transparent = true; arrow.line.material.opacity = 0.72;
      arrow.cone.material.transparent = true; arrow.cone.material.opacity = 0.82;
      this.grupoGuiaFormado.add(arrow); arrows.push(arrow);
    }
    this._flechasFormado=arrows;
  }

  // Calcula una presentación explotada sin colisiones: cada elemento tiene una estación propia.
  // Los destinos se obtienen de las cajas reales de Three.js, no de distancias estimadas para una pieza concreta.
  _crearTourLayout() {
    if (!this.forma || !this.grupoForma.children.length || !this.macho || !this.hembra) return null;
    const caja = (obj) => { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj); };
    const tamano = (b) => b.getSize(new THREE.Vector3());
    const pose = (obj, b, cx, cy, minZ = 0) => {
      const c = b.getCenter(new THREE.Vector3());
      return obj.position.clone().add(new THREE.Vector3(cx - c.x, cy - c.y, minZ - b.min.z));
    };
    const cajaEn = (obj, b, p) => b.clone().translate(p.clone().sub(obj.position));
    const mezclar = (a, b, u) => a.clone().lerp(b, u);

    // La pieza vuelve a su orientación natural antes de medirla. No se aplica ninguna rotación de 180°.
    this.grupoForma.position.set(0, 0, 0);
    this.grupoForma.rotation.set(0, 0, 0);
    this.grupoForma.scale.set(1, 1, 1);
    if (this.accesoriosMoldLab) this.accesoriosMoldLab.position.set(0, 0, 0);
    if (this.moldesAtras) this.moldesAtras.position.set(0, 0, 0);
    const piezaBox = caja(this.grupoForma);

    // La matriz inferior queda con la cavidad hacia arriba y apoyada en el plano de trabajo.
    this.hembra.rotation.set(0, Math.PI, 0);
    this.hembra.position.set(0, 0, 0);
    let hembraBox = caja(this.hembra);
    this.hembra.position.z = -hembraBox.min.z;
    hembraBox = caja(this.hembra);

    this.macho.rotation.set(0, 0, 0);
    this.macho.position.set(0, 0, 0);
    const machoBox = caja(this.macho);

    if (this.pines && this._pinesBase) this.pines.position.copy(this._pinesBase);
    const pinesBox = this.pines ? caja(this.pines) : null;
    const posteriorBox = this.moldesAtras ? caja(this.moldesAtras) : null;
    // Los accesorios delanteros pertenecen a la pieza: se empaquetan con ella y
    // reciben exactamente el mismo desplazamiento, sin separarlos de su anclaje.
    const accesoriosBox = this.accesoriosMoldLab ? caja(this.accesoriosMoldLab) : null;
    const piezaEstacionBox = piezaBox.clone();
    if (accesoriosBox) piezaEstacionBox.union(accesoriosBox);

    // Distribución compacta por estantes: coloca los componentes en filas, con
    // hueco constante y el conjunto centrado. Evita el anterior layout en cruz,
    // que ocupaba tres estaciones en horizontal y alejaba innecesariamente la cámara.
    const item = (key, obj, bounds, priority) => {
      if (!obj || !bounds) return null;
      const size = tamano(bounds);
      return { key, obj, bounds, width: size.x, height: size.y, priority };
    };
    const packItems = [
      item('hembra', this.hembra, hembraBox, 0),
      item('macho', this.macho, machoBox, 1),
      item('pieza', this.grupoForma, piezaEstacionBox, 2),
      item('posterior', this.moldesAtras, posteriorBox, 3),
      item('pines', this.pines, pinesBox, 4),
    ].filter(Boolean);
    const spans = packItems.flatMap((part) => [part.width, part.height]);
    const gap = 8; // mm: separación uniforme y compacta entre estaciones.
    const totalArea = packItems.reduce((sum, part) => sum + part.width * part.height, 0);
    // Un ancho objetivo cercano a la raíz del área produce una placa equilibrada
    // y evita que una sola fila alargada obligue a alejar la cámara.
    const targetWidth = Math.max(...packItems.map((part) => part.width), Math.sqrt(totalArea) * 1.22);
    const rows = [];
    const orderedItems = [...packItems].sort((a, b) => b.height - a.height || b.width - a.width || a.priority - b.priority);
    for (const part of orderedItems) {
      let row = rows[rows.length - 1];
      if (!row || row.width + gap + part.width > targetWidth) {
        row = { items: [], width: 0, height: 0 };
        rows.push(row);
      }
      row.items.push(part);
      row.width += (row.items.length > 1 ? gap : 0) + part.width;
      row.height = Math.max(row.height, part.height);
    }
    const totalHeight = rows.reduce((sum, row) => sum + row.height, 0) + gap * Math.max(0, rows.length - 1);
    const positions = new Map();
    let cursorY = totalHeight / 2;
    for (const row of rows) {
      const centerY = cursorY - row.height / 2;
      let cursorX = -row.width / 2;
      for (const part of row.items) {
        positions.set(part.key, { x: cursorX + part.width / 2, y: centerY });
        cursorX += part.width + gap;
      }
      cursorY -= row.height + gap;
    }

    const putOnPlate = (obj, bounds, center) => pose(obj, bounds, center.x, center.y, 0);
    const centerPiece = positions.get('pieza');
    const pieza = putOnPlate(this.grupoForma, piezaEstacionBox, centerPiece);
    const deltaPieza = pieza.clone().sub(this.grupoForma.position);
    const accesorios = this.accesoriosMoldLab ? this.accesoriosMoldLab.position.clone().add(deltaPieza) : null;
    const centerHembra = positions.get('hembra');
    const hembra = putOnPlate(this.hembra, hembraBox, centerHembra);
    const centerMacho = positions.get('macho');
    const machoLateral = putOnPlate(this.macho, machoBox, centerMacho);
    const holguraAlta = Math.max(18, gap * 0.9);
    const holguraControl = Math.max(8, gap * 0.55);
    const machoLateralAlto = pose(this.macho, machoBox, centerMacho.x, centerMacho.y, hembraBox.max.z + holguraAlta);
    const machoAlto = pose(this.macho, machoBox, centerHembra.x, centerHembra.y, hembraBox.max.z + holguraAlta);
    const machoCerca = pose(this.macho, machoBox, centerHembra.x, centerHembra.y, hembraBox.max.z + holguraControl);
    const centerPins = positions.get('pines');
    const pines = pinesBox ? putOnPlate(this.pines, pinesBox, centerPins) : null;
    const centerPosterior = positions.get('posterior');
    const posterior = posteriorBox ? putOnPlate(this.moldesAtras, posteriorBox, centerPosterior) : null;

    // Encuadrar solo las posiciones finales de la placa, no las estaciones
    // transitorias elevadas de la animación. Esto acerca el zoom al conjunto real.
    const bounds = new THREE.Box3().makeEmpty();
    bounds.union(cajaEn(this.hembra, hembraBox, hembra));
    bounds.union(cajaEn(this.grupoForma, piezaEstacionBox, pieza));
    bounds.union(cajaEn(this.macho, machoBox, machoLateral));
    if (pinesBox && pines) bounds.union(cajaEn(this.pines, pinesBox, pines));
    if (posteriorBox && posterior) bounds.union(cajaEn(this.moldesAtras, posteriorBox, posterior));
    if (accesoriosBox && accesorios) bounds.union(cajaEn(this.accesoriosMoldLab, accesoriosBox, accesorios));
    const alturaInspeccion = Math.max(12, Math.min(24, this.hmax * 0.28 + 8));
    bounds.expandByScalar(8);

    // Aros técnicos de estación y línea guía discontinua: decoración independiente de las mallas de fabricación.
    this._limpiarTour();
    const marcas = [];
    const crearMarca = (b, color, obj, p) => {
      if (!b || !obj || !p) return;
      const bb = cajaEn(obj, b, p), size = bb.getSize(new THREE.Vector3()), center = bb.getCenter(new THREE.Vector3());
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 72), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
      mesh.position.set(center.x, center.y, 0.08);
      mesh.scale.set(size.x / 2 + 5, size.y / 2 + 5, 1);
      mesh.userData = { sx: mesh.scale.x, sy: mesh.scale.y };
      this._tourMarks.add(mesh); marcas.push(mesh);
    };
    crearMarca(piezaEstacionBox, 0x0f9b91, this.grupoForma, pieza);
    crearMarca(hembraBox, 0xc28a4b, this.hembra, hembra);
    crearMarca(machoBox, 0x0f9b91, this.macho, machoLateral);
    if (pinesBox && pines) crearMarca(pinesBox, 0xc28a4b, this.pines, pines);
    const punto = (p) => new THREE.Vector3(p.x, p.y, 0.12);
    const camino = [punto(pieza), punto(hembra), punto(machoLateral)];
    const linea = new THREE.Line(new THREE.BufferGeometry().setFromPoints(camino), new THREE.LineDashedMaterial({ color: 0x2b9d98, transparent: true, opacity: 0.48, dashSize: 4, gapSize: 3 }));
    linea.computeLineDistances(); this._tourMarks.add(linea);

    return { pieza, accesorios, hembra, machoLateral, machoLateralAlto, machoAlto, machoCerca, pines, posterior, bounds, alturaInspeccion, marcas };
  }

  // Recorrido de inspección propio de PCP MoldLab: componentes siempre orientados y con separación calculada.
  aplicarModo() {
    const result = this.resultado;
    const mode = this.modo;
    const showPressedPiece = mode === 'prensada' && Boolean(this.forma);
    const inspectTooling = mode === 'moldes' && Boolean(this.forma);
    const showRearAtTooling = inspectTooling && Boolean(this.moldesAtras) && Boolean(this._cajaEspalda);

    if (!inspectTooling && this._tourMarks) this._tourMarks.visible = false;
    this.asas.visible = !inspectTooling;
    this.grupoForma.visible = showPressedPiece;
    this.grupoElegidos.visible = showPressedPiece;
    this.grupoEspalda.visible = mode === 'espalda' || showRearAtTooling;

    if (showRearAtTooling) {
      const rearBounds = this._cajaMoldesAtras ??= new THREE.Box3().setFromObject(this.moldesAtras);
      const finishedBounds = this._cajaEspalda;
      this.espaldaPadre.position.set(
        rearBounds.min.x - 12 - finishedBounds.max.x,
        (rearBounds.min.y + rearBounds.max.y - finishedBounds.min.y - finishedBounds.max.y) / 2,
        -finishedBounds.min.z,
      );
    } else {
      this.espaldaPadre.position.set(0, 0, 0);
    }

    for (const object of [this.grupoForma, this.impresa, this.hoja]) {
      if (!object) continue;
      object.scale.z = 1;
      object.position.set(0, 0, 0);
      object.rotation.set(0, 0, 0);
    }

    const floorHeight = showPressedPiece
      ? (this._piso || 0)
      : mode === 'espalda'
        ? (this._pisoEspalda || 0)
        : mode === 'moldes' && this.macho ? -0.05 : 0;
    if (this.rejilla) this.rejilla.position.z = floorHeight;

    if (!result || !this.hoja) {
      this.grupoGuiaFormado.visible = false;
      this._calor(0);
      return;
    }
    this.impresa.visible = mode === 'lamina';
    if (this.impresaAtras) this.impresaAtras.visible = mode === 'lamina';
    if (this.moldesAtras) this.moldesAtras.visible = mode === 'moldes';
    this.hoja.visible = !['lamina', 'espalda'].includes(mode) && !showPressedPiece && !inspectTooling;
    if (this.macho) {
      this.macho.visible = mode === 'moldes';
      this.hembra.visible = mode === 'moldes';
    }
    if (this.pines) this.pines.visible = mode === 'moldes';
    if (this.accesoriosMoldLab) this.accesoriosMoldLab.visible = mode === 'moldes';

    let forma = 1, zHoja = 0, calor = 0;
    if (m === 'moldes' && this.macho) {
      const stationFrame = measureToolingStationFrame(this.hembra, this.macho);
      const k = this.k;
      const acondicionar = tramo(k, 0.14, 0.32);
      const apagadoCalor = tramo(k, 0.32, 0.46);
      const adaptar = tramo(k, 0.30, 0.66);
      const estabilizar = tramo(k, 0.66, 0.84);
      const extraer = tramo(k, 0.84, 0.96);
      const zInicial = alturaInicialDeLamina(r.moldes?.alzar, this.hmax, stationFrame.sheetOriginZ);
      zHoja = (adaptar - 1) * zInicial;
      const posar = (obj, z) => { obj.rotation.set(0, Math.PI, 0); obj.position.set(0, 0, stationFrame.planeZ - z); };

      // La matriz hembra permanece como estación de formado. La matriz macho queda aparcada a un lado:
      // la matriz superior se aparca a la derecha; la pieza terminada se libera hacia la zona de inspección del lado opuesto.
      posar(this.hembra, 0);
      this.macho.rotation.set(0, 0, 0);
      this.macho.position.set(stationFrame.lateralOffset * 1.12, 0, -stationFrame.upperToolOriginZ);
      this.macho.material.opacity = 1;
      this.macho.material.transparent = false;
      this.macho.material.depthWrite = true;

      // Recorrido visual PCP MoldLab: estaciones separadas, pieza siempre con la cara de diseño hacia arriba.
      // Ninguna fase invierte la pieza ni permite que las cajas de los componentes se atraviesen.
      if (inspectTooling) {
        const layout = this._tourLayout || (this._tourLayout = this._crearTourLayout());
        if (!layout) { this.grupoForma.visible = true; this._calor(0); return; }

        this.impresa.visible = false;
        this.impresaAtras && (this.impresaAtras.visible = false);
        this.hoja.visible = false;
        this.grupoGuiaFormado.visible = false;
        this.grupoEspalda.visible = false; // la cara posterior ya está representada por el juego de matrices posterior
        this._tourMarks.visible = true;
        this.asas.visible = false;

        this.hembra.position.copy(layout.hembra);
        this.hembra.rotation.set(0, Math.PI, 0); // cavidad orientada hacia arriba, sin girar la pieza final
        this.macho.rotation.set(0, 0, 0);
        this.macho.material.opacity = 1;
        this.macho.material.transparent = false;
        this.macho.material.depthWrite = true;
        this.grupoForma.visible = true;
        this.grupoForma.scale.set(1, 1, 1);
        this.grupoForma.rotation.set(0, 0, 0); // nunca se voltea ni se inclina la pieza decorada
        this.grupoForma.position.copy(layout.pieza);
        if (this.accesoriosMoldLab && layout.accesorios) this.accesoriosMoldLab.position.copy(layout.accesorios);
        if (this.pines && layout.pines) {
          this.pines.rotation.set(0, 0, 0);
          this.pines.position.copy(layout.pines);
          this.pines.visible = true;
        }
        if (this.moldesAtras && layout.posterior) {
          this.moldesAtras.position.copy(layout.posterior);
          this.moldesAtras.visible = true;
        }

        const mezclarVector = (a, b, u) => a.clone().lerp(b, Math.max(0, Math.min(1, u)));
        const elevarLateral = tramo(k, 0.12, 0.27);
        const deslizar = tramo(k, 0.27, 0.43);
        const bajarControl = tramo(k, 0.43, 0.52);
        const elevarControl = tramo(k, 0.52, 0.62);
        const volverLateral = tramo(k, 0.62, 0.79);
        const bajarLateral = tramo(k, 0.79, 0.90);
        let posicionMacho = layout.machoLateral;
        // Primero sube fuera de la huella de la hembra; solo después se desplaza sobre ella.
        // El regreso sigue el orden inverso, de modo que nunca barre horizontalmente a ras de la otra matriz.
        if (k >= 0.12 && k < 0.27) posicionMacho = mezclarVector(layout.machoLateral, layout.machoLateralAlto, elevarLateral);
        else if (k >= 0.27 && k < 0.43) posicionMacho = mezclarVector(layout.machoLateralAlto, layout.machoAlto, deslizar);
        else if (k >= 0.43 && k < 0.52) posicionMacho = mezclarVector(layout.machoAlto, layout.machoCerca, bajarControl);
        else if (k >= 0.52 && k < 0.62) posicionMacho = mezclarVector(layout.machoCerca, layout.machoAlto, elevarControl);
        else if (k >= 0.62 && k < 0.79) posicionMacho = mezclarVector(layout.machoAlto, layout.machoLateralAlto, volverLateral);
        else if (k >= 0.79 && k < 0.90) posicionMacho = mezclarVector(layout.machoLateralAlto, layout.machoLateral, bajarLateral);
        this.macho.position.copy(posicionMacho);

        // La pieza se eleva para inspección, pero conserva exactamente su orientación original.
        const subida = Math.sin(Math.PI * tramo(k, 0.56, 0.84));
        this.grupoForma.position.set(layout.pieza.x, layout.pieza.y, layout.pieza.z + subida * layout.alturaInspeccion);
        // Los accesorios delanteros están anclados a la pieza y deben acompañarla
        // durante la inspección, no quedarse suspendidos en su estación de reposo.
        if (this.accesoriosMoldLab && layout.accesorios) {
          this.accesoriosMoldLab.position.set(layout.accesorios.x, layout.accesorios.y, layout.accesorios.z + subida * layout.alturaInspeccion);
        }

        // Pulso sutil en las estaciones y recorrido luminoso sobre la mesa: no modifica la geometría exportable.
        for (const [i, marca] of layout.marcas.entries()) {
          const pulso = 0.96 + 0.04 * Math.sin(k * Math.PI * 4 + i * 0.9);
          marca.scale.set(marca.userData.sx * pulso, marca.userData.sy * pulso, 1);
          marca.material.opacity = 0.18 + 0.10 * (0.5 + 0.5 * Math.sin(k * Math.PI * 2 + i));
        }
        this._calor(0);
        return;
      }

      const pulsoCalor = acondicionar * (1 - apagadoCalor);
      const enfriamiento = estabilizar;
      const colorCalor = new THREE.Color(0xff8a32).lerp(new THREE.Color(0x37a9b7), enfriamiento).getHex();
      // Vista de malla de alturas cuando aún no se ha creado la pieza final exacta.
      const forma = adaptar;
      const calor = pulsoCalor;
      this.macho.position.set(stationFrame.lateralOffset * 1.12, 0, -stationFrame.upperToolOriginZ);
      this.macho.rotation.set(0,0,0);
      posar(this.hembra,0);
      posar(this.hoja,zHoja);
      this.grupoGuiaFormado.visible = k >= 0.30 && k <= 0.66;
      const { H, T } = r.campo;
      this._escribirAlturasHoja(H, T, forma, zHoja);
      this._calor(calor * 0.55, colorCalor);
      this._asas();
      return;
    }
    if (inspectTooling) { this.grupoGuiaFormado.visible = false; this.grupoForma.visible = true; this._calor(0); this._asas(); return; } // moldes todavía calculándose
    this.grupoGuiaFormado.visible = false;
    this._calor(0);
    const { H, T } = r.campo;
    this._escribirAlturasHoja(H, T, forma, zHoja);
    this.hoja.material.emissiveIntensity = calor * 0.55;
    this._asas();
  }

  _escribirAlturasHoja(heights, thickness, scale, lift) {
    const position = this.hoja.geometry.attributes.position;
    const values = position.array;
    const count = heights.length;
    let vertexOffset = 2;
    for (let index = 0; index < count; index++, vertexOffset += 3) {
      const top = heights[index] * scale + lift;
      values[vertexOffset] = top + thickness[index];
      values[vertexOffset + count * 3] = top;
    }
    position.needsUpdate = true;
    this.hoja.geometry.computeVertexNormals();
  }

  // brillo naranja de la lámina caliente (impresa y Pieza final) en «Ver cómo se usa»
  _calor(intensidad, color = 0xff6a00) {
    const nivel = Number.isFinite(Number(intensidad))
      ? Math.max(0, Math.min(1, Number(intensidad)))
      : 0;
    const tono = Number.isFinite(Number(color)) ? Number(color) : 0xff6a00;

    if (nivel === this._brillo && tono === this._colorBrillo) return;
    this._brillo = nivel;
    this._colorBrillo = tono;

    for (const capa of [this.impresa, this.grupoForma]) {
      const meshes = capa?.children;
      if (!meshes) continue;
      for (const mesh of meshes) {
        actualizarEmisionMaterial(mesh.material, tono, nivel);
      }
    }
  }

  _boundsForCurrentMode() {
    if (this.modo === 'espalda' && this.grupoEspalda.children.length) {
      return new THREE.Box3().setFromObject(this.grupoEspalda);
    }
    if (this.modo === 'moldes') {
      if (this.forma && this._tourLayout?.bounds) return this._tourLayout.bounds.clone();
      if (this.hembra?.geometry.boundingBox) return this._cajaEstacionHerramientas();
    }
    const bounds = new THREE.Box3().setFromObject(this.grupo);
    if (this.forma && this.grupoForma.visible) {
      bounds.expandByObject(this.grupoForma);
    }
    return bounds;
  }

  encuadrar() {
    const bounds = this._boundsForCurrentMode();
    if (!bounds || bounds.isEmpty()) return;

    const centre = bounds.getCenter(new THREE.Vector3());
    const extent = bounds.getSize(new THREE.Vector3());
    const aspect = Math.max(0.65, this.camera.aspect || 1);
    const distance = Math.max(
      extent.y * 1.46,
      extent.x / (0.728 * aspect),
      extent.z * 2.15,
      40,
    ) * (this._tourLayout && this.modo === 'moldes' ? 1.16 : 1.28);
    const viewingDirection = new THREE.Vector3(0.30, -0.75, 0.58).normalize();

    this.orbit.target.copy(centre);
    this.camera.position.copy(centre).addScaledVector(viewingDirection, distance);
    this.orbit.update();
  }

  _cajaEstacionHerramientas() {
    const source = this.hembra.geometry.boundingBox;
    const width = source.max.x - source.min.x + 12;
    const lower = new THREE.Vector3(source.min.x - width, -source.max.y, 0);
    const upper = new THREE.Vector3(source.max.x + width, -source.min.y, source.max.z - source.min.z + this.hmax);
    const envelope = new THREE.Box3().setFromPoints([lower, upper]);
    if (this.moldesAtras) envelope.expandByObject(this.moldesAtras);
    return envelope;
  }

  // ---------- manipuladores de altura y accesorios ----------
  _asas() {
    vaciarGrupo(this.asas);
    const result = this.resultado;
    if (this.pausadasAsas) return;

    if (this.modo === 'prensada' && this.flechas && result) {
      const field = result.campo;
      const { nx, x0, y0, paso, H, T, etiqueta } = field;
      const distanceFromEdge = this._distancias(field);
      const peakByColour = new Map();
      for (let index = 0; index < H.length; index++) {
        const colour = etiqueta[index];
        if (colour < 0) continue;
        const magnitude = Math.abs(H[index]);
        peakByColour.set(colour, Math.max(peakByColour.get(colour) || 0, magnitude));
      }

      const candidateByColour = new Map();
      for (let index = 0; index < H.length; index++) {
        const colour = etiqueta[index];
        if (colour < 0 || Math.abs(H[index]) < peakByColour.get(colour) * 0.9 - 1e-6) continue;
        const previous = candidateByColour.get(colour);
        if (!previous || distanceFromEdge[index] > previous.distance) {
          candidateByColour.set(colour, { index, distance: distanceFromEdge[index] });
        }
      }

      for (const [colour, candidate] of candidateByColour) {
        const entry = this.colores[colour];
        if (colour === result.colorMarco && !(entry?.formado > 0)) continue;
        const index = candidate.index;
        const x = x0 + (index % nx) * paso;
        const y = y0 + Math.floor(index / nx) * paso;
        const direction = entry?.sentido === 'adentro' ? -1 : 1;
        const height = this.forma
          ? direction * Math.max(0, Number(entry?.formado) || 0)
          : H[index] + T[index];
        const handle = this._flecha(entry?.color || '#888');
        handle.position.set(x, y, height + 1.5);
        handle.userData = { tipo: 'altura', color, base: height, x, y };
        this.asas.add(handle);
      }
    }

    const source = this._fuenteAccesorios();
    if (!source?.accesorios?.length) return;
    source.accesorios.forEach((accessory, index) => this._agregarAsasAccesorio(accessory, index));
  }

  _agregarAsasAccesorio(accessory, index) {
    const sampledHeight = Number.isFinite(Number(accessory.totalZOffsetMm))
      ? Number(accessory.totalZOffsetMm)
      : 0;
    const baseHeight = (this.modo === 'prensada' ? 1.5 : 3.5)
      + (ACCESORIOS[accessory.tipo]?.alto || 0) + sampledHeight;
    const offset = Math.max(-30, Math.min(30, Number(accessory.desnivelMm) || 0));

    const anchor = createAccessoryAnchorMarker(THREE, {
      x: accessory.c[0], y: accessory.c[1], z: baseHeight, index,
    });
    anchor.userData.tipo = 'accesorio';
    anchor.userData.n = index;
    anchor.userData.z = baseHeight;
    this.asas.add(anchor);

    if (!['rosca', 'cuello', 'bisagra'].includes(accessory.tipo)) {
      const vertical = this._flecha('#d5821a');
      vertical.scale.setScalar(0.48);
      vertical.position.set(
        accessory.c[0] + (accessory.n?.[0] || 0) * 4,
        accessory.c[1] + (accessory.n?.[1] || 1) * 4,
        baseHeight + 7,
      );
      vertical.userData = {
        tipo: 'altura-accesorio', n: index, inicio: offset,
        handleZ: baseHeight + 7, z: baseHeight, a: accessory,
      };
      this.asas.add(vertical);
    }

    const maximumLength = LARGO_3D[accessory.tipo]?.max;
    if (maximumLength && accessory.ancla && accessory.n && accessory.largo != null) {
      const span = Math.hypot(accessory.c[0] - accessory.ancla[0], accessory.c[1] - accessory.ancla[1]) + 5;
      const lengthHandle = this._flecha('#d5821a');
      lengthHandle.scale.setScalar(0.55);
      lengthHandle.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1), new THREE.Vector3(accessory.n[0], accessory.n[1], 0),
      );
      lengthHandle.position.set(
        accessory.ancla[0] + accessory.n[0] * span,
        accessory.ancla[1] + accessory.n[1] * span,
        baseHeight,
      );
      lengthHandle.userData = { tipo: 'largo', n: index, z: baseHeight, inicio: accessory.largo, max: maximumLength, a: accessory };
      this.asas.add(lengthHandle);
    }

    if (GIRAN.has(accessory.tipo) && accessory.ancla && accessory.n) {
      const initialAngle = accessory.giro || 0;
      const initialNormal = girarV(accessory.n, -initialAngle);
      const radius = Math.hypot(accessory.c[0] - accessory.ancla[0], accessory.c[1] - accessory.ancla[1]) + 13;
      const halfSweep = GIRO_MAX * Math.PI / 180;
      const dial = createAccessoryRotationControl(THREE, {
        radius,
        halfSweep,
        origin: accessory.ancla,
        normal: initialNormal,
        angle: initialAngle,
        index,
        accessory,
        height: baseHeight,
      });
      dial.userData.tipo = 'giro';
      dial.userData.n = index;
      dial.userData.z = baseHeight;
      dial.userData.inicio = initialAngle;
      dial.userData.a = accessory;
      dial.userData.n0 = initialNormal;
      dial.userData.radio = radius;
      this.asas.add(dial);
    }
  }

  // Vista provisional independiente para mover un herraje sin reconstruir el sólido.
  // El recurso geométrico pertenece a la pieza real; solo el material temporal se libera aquí.
  _ponerFantasma(indice) {
    this._quitarFantasma();
    const lista = this._fuenteAccesorios()?.accesorios;
    const accesorio = lista?.[indice];
    if (!accesorio?.ancla || !accesorio.n) return;

    const pieza = this.forma
      ? this.grupoForma.children.find((mesh) => (mesh.userData.indiceAccesorio ?? mesh.userData.accesorio) === indice)
      : null;
    if (!pieza?.geometry || !pieza.material) return;

    const ghostMaterial = new THREE.MeshStandardMaterial({
      color: pieza.material.color.clone(), roughness: MATE, side: THREE.DoubleSide,
      transparent: true, opacity: 0.65, depthWrite: false,
    });
    const previewMesh = new THREE.Mesh(pieza.geometry, ghostMaterial);
    previewMesh.position.set(-accesorio.ancla[0], -accesorio.ancla[1], 0);
    previewMesh.renderOrder = 2;

    if (!pieza.geometry.boundingBox) pieza.geometry.computeBoundingBox();
    const includesVerticalOffset = accesorio.meshCoordinatesIncludeZOffset === true;
    const baseZ = includesVerticalOffset || this.modo === 'prensada'
      ? 0
      : -pieza.geometry.boundingBox.min.z;
    const preview = new THREE.Group();
    preview.add(previewMesh);
    preview.position.set(accesorio.ancla[0], accesorio.ancla[1], baseZ);
    preview.userData = {
      n: indice, a: accesorio, vieja: pieza, f: null, dv: 0, giro: 0,
      p: [...accesorio.ancla], nn: accesorio.n,
    };
    this.scene.add(preview);
    this._fantasma = preview;

    const tint = pieza.material.userData?.tinte;
    if (this.modo === 'prensada' && tint?.value && pieza.material.userData?.fuerza) {
      tint.value.setRGB(0.18, 0.18, 0.18);
      pieza.material.userData.fuerza.value = 0.6;
    }
    this.pedirDibujo();
  }

  // Actualiza la posición provisional respecto del perímetro y aplica el desplazamiento radial.
  _moverFantasma(fraccion, desplazamiento) {
    const preview = this._fantasma;
    if (!preview) return null;
    const data = preview.userData;
    const { a } = data;

    if (fraccion !== null && fraccion !== undefined) {
      const boundary = this._fuenteAccesorios()?.contorno;
      if (!boundary?.length) return null;
      const sample = puntoEnBorde(boundary, fraccion);
      const baseNormal = girarV(a.n, -(a.giro || 0));
      data.p = sample.p;
      data.nn = sample.n;
      data.giro = Math.atan2(sample.n[1], sample.n[0]) - Math.atan2(baseNormal[1], baseNormal[0]);
    }

    data.dv = Number.isFinite(desplazamiento) ? desplazamiento : 0;
    const normal = data.nn || a.n;
    preview.position.set(
      data.p[0] + normal[0] * data.dv,
      data.p[1] + normal[1] * data.dv,
      preview.position.z,
    );
    preview.rotation.z = data.giro;
    this.pedirDibujo();
    return { p: data.p, giro: data.giro };
  }

  _girarFantasma(grados) {
    const preview = this._fantasma;
    if (!preview) return;
    preview.rotation.z = Number(grados || 0) * Math.PI / 180;
    this.pedirDibujo();
  }

  _quitarFantasma() {
    const ghost = this._fantasma;
    if (!ghost) return;
    const timer = ghost.userData?.espera;
    if (timer) clearTimeout(timer);

    const material = ghost.children[0]?.material;
    material?.dispose?.();
    ghost.removeFromParent();

    const sourceMaterial = ghost.userData?.vieja?.material;
    const intensity = sourceMaterial?.userData?.fuerza;
    if (intensity) intensity.value = 0;
    this._fantasma = null;
    this.pedirDibujo();
  }

  _sobreNormal(event, descriptor) {
    const point = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -descriptor.z);
    const ray = this._rayo(event).ray;
    if (!ray.intersectPlane(plane, point)) return null;
    const origin = descriptor.a.ancla;
    const direction = descriptor.a.n;
    return (point.x - origin[0]) * direction[0] + (point.y - origin[1]) * direction[1];
  }

  _fuenteAccesorios() {
    if (this.modo === 'prensada') return this.forma;
    if (this.modo === 'lamina') return this.resultado;
    return null;
  }

  _distancias(field) {
    if (this._dist?.fuente === field.etiqueta) return this._dist.d;
    const { nx, ny, etiqueta } = field;
    const total = nx * ny;
    const infinity = 1e12;
    const squared = new Float64Array(total);
    squared.fill(infinity);
    let edgeCount = 0;

    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const index = y * nx + x;
        const label = etiqueta[index];
        const edge = (x > 0 && etiqueta[index - 1] !== label)
          || (x + 1 < nx && etiqueta[index + 1] !== label)
          || (y > 0 && etiqueta[index - nx] !== label)
          || (y + 1 < ny && etiqueta[index + nx] !== label);
        if (edge) { squared[index] = 0; edgeCount++; }
      }
    }

    if (!edgeCount) {
      const empty = new Float32Array(total);
      empty.fill(1e9);
      this._dist = { fuente: etiqueta, d: empty };
      return empty;
    }

    // Exact squared Euclidean distance transform: one lower-envelope pass per axis.
    const transformLine = (input, output, length, vertices, limits) => {
      let envelope = 0;
      vertices[0] = 0;
      limits[0] = -Infinity;
      limits[1] = Infinity;
      for (let q = 1; q < length; q++) {
        let crossing;
        do {
          const p = vertices[envelope];
          crossing = ((input[q] + q * q) - (input[p] + p * p)) / (2 * (q - p));
          if (crossing <= limits[envelope]) envelope--;
          else break;
        } while (envelope >= 0);
        if (envelope < 0) {
          envelope = 0;
          vertices[0] = q;
          limits[0] = -Infinity;
          limits[1] = Infinity;
        } else {
          envelope++;
          vertices[envelope] = q;
          limits[envelope] = crossing;
          limits[envelope + 1] = Infinity;
        }
      }
      envelope = 0;
      for (let q = 0; q < length; q++) {
        while (limits[envelope + 1] < q) envelope++;
        const delta = q - vertices[envelope];
        output[q] = delta * delta + input[vertices[envelope]];
      }
    };

    const maxAxis = Math.max(nx, ny);
    const lineIn = new Float64Array(maxAxis);
    const lineOut = new Float64Array(maxAxis);
    const vertices = new Int32Array(maxAxis);
    const limits = new Float64Array(maxAxis + 1);
    const horizontal = new Float64Array(total);

    for (let y = 0; y < ny; y++) {
      const offset = y * nx;
      lineIn.set(squared.subarray(offset, offset + nx), 0);
      transformLine(lineIn, lineOut, nx, vertices, limits);
      horizontal.set(lineOut.subarray(0, nx), offset);
    }
    for (let x = 0; x < nx; x++) {
      for (let y = 0; y < ny; y++) lineIn[y] = horizontal[y * nx + x];
      transformLine(lineIn, lineOut, ny, vertices, limits);
      for (let y = 0; y < ny; y++) squared[y * nx + x] = lineOut[y];
    }

    const distances = new Float32Array(total);
    for (let index = 0; index < total; index++) distances[index] = Math.sqrt(squared[index]);
    this._dist = { fuente: etiqueta, d: distances };
    return distances;
  }

  _flecha(color) {
    return createDirectionalHandle(THREE, color);
  }

  // ---------- puntero ----------
  _rayo(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector2(
      2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(point, this.camera);
    return raycaster;
  }

  _eventos() {
    const canvas = this.renderer.domElement;
    const options = { signal: this._abortController.signal };
    let clickCandidate = null;
    let activeDrag = null;

    const listen = (type, callback) => canvas.addEventListener(type, callback, options);
    const raycastHandles = (event) => this._rayo(event).intersectObjects(this.asas.children, true);
    const rootHandle = (object) => {
      let current = object;
      while (current.parent && current.parent !== this.asas) current = current.parent;
      return current;
    };
    const worldMillimetresPerPixel = (object) => {
      const distance = this.camera.position.distanceTo(object.position);
      const verticalFov = this.camera.fov * Math.PI / 180;
      return 2 * distance * Math.tan(verticalFov / 2) / Math.max(1, canvas.clientHeight);
    };
    const intersectHorizontalPlane = (event, height) => {
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -height);
      const point = new THREE.Vector3();
      return this._rayo(event).ray.intersectPlane(plane, point) ? point : null;
    };

    const startDrag = (event) => {
      if (event.button !== 0) return;
      this._apretado = true;
      const hits = raycastHandles(event);
      if (!hits.length) {
        clickCandidate = { x: event.clientX, y: event.clientY };
        return;
      }

      const handle = rootHandle(hits[0].object);
      const data = handle.userData;
      activeDrag = { handle, data, yOrigin: event.clientY, value: null };
      if (data.tipo === 'altura') {
        activeDrag.initial = Math.abs(this.colores[data.color]?.formado || 0);
      }
      if (['accesorio', 'largo', 'giro', 'altura-accesorio'].includes(data.tipo)) {
        this._ponerFantasma(data.n);
        activeDrag.origin = handle.position.clone();
        activeDrag.ghostHeight = this._fantasma?.position.z ?? 0;
        for (const other of this.asas.children) {
          if (other !== handle && other.userData.n === data.n) other.visible = false;
        }
        if (data.tipo === 'largo') activeDrag.normalStart = this._sobreNormal(event, data);
      }
      this.orbit.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    };

    const updateHover = (event) => {
      const hits = raycastHandles(event);
      if (!hits.length) {
        canvas.style.cursor = this.pasando == null ? '' : 'pointer';
        this._mirar = { x: event.clientX, y: event.clientY };
        return;
      }
      const handle = rootHandle(hits[0].object);
      const type = handle.userData.tipo;
      const cursors = {
        altura: 'ns-resize', 'altura-accesorio': 'ns-resize',
        largo: 'move', giro: 'alias', accesorio: 'grab',
      };
      canvas.style.cursor = cursors[type] || 'grab';
      this._ponerPasando(null);
    };

    const moveHeightHandle = (event, drag, accessory = false) => {
      const { handle, data } = drag;
      const scale = worldMillimetresPerPixel(handle);
      const limit = accessory ? 30 : 60;
      const minimum = accessory ? -30 : 0;
      const origin = accessory ? data.inicio : drag.initial;
      const next = Math.max(minimum, Math.min(limit,
        Math.round((origin + (drag.yOrigin - event.clientY) * scale) * 2) / 2));
      drag.value = next;
      if (accessory) {
        const delta = next - data.inicio;
        handle.position.z = data.handleZ + delta;
        if (this._fantasma) this._fantasma.position.z = drag.ghostHeight + delta;
        this.cb.alMoverAlturaAccesorio?.(data.n, next);
      } else {
        handle.position.z = data.base + 1.5 + (next - drag.initial);
        this.cb.alCambiarAltura?.(data.color, next, false);
      }
      this.pedirDibujo();
    };

    const moveAccessoryHandle = (event, drag) => {
      const { data, handle } = drag;
      const source = this._fuenteAccesorios();
      if (!source?.contorno?.length) return;
      const point = intersectHorizontalPlane(event, 0);
      if (!point) return;
      const fraction = fraccionMasCercana(source.contorno, [point.x, point.y]);
      drag.value = fraction;
      const accessory = source.accesorios?.[data.n];
      const position = this._moverFantasma(fraction, 0);
      if (position && accessory?.ancla) {
        const dx = accessory.c[0] - accessory.ancla[0];
        const dy = accessory.c[1] - accessory.ancla[1];
        const cosine = Math.cos(position.giro), sine = Math.sin(position.giro);
        handle.position.set(
          position.p[0] + dx * cosine - dy * sine,
          position.p[1] + dx * sine + dy * cosine,
          data.z,
        );
      } else {
        handle.position.set(point.x, point.y, data.z);
      }
      this.cb.alMoverAccesorio?.(data.n, fraction);
      this.pedirDibujo();
    };

    const moveRotationHandle = (event, drag) => {
      const { data, handle } = drag;
      const point = intersectHorizontalPlane(event, -data.z);
      if (!point) return;
      const dx = point.x - data.a.ancla[0];
      const dy = point.y - data.a.ancla[1];
      if (Math.hypot(dx, dy) < 1) return;
      const radians = Math.atan2(data.n0[0] * dy - data.n0[1] * dx, data.n0[0] * dx + data.n0[1] * dy);
      const increment = event.altKey ? 1 : 10;
      const degrees = Math.max(-GIRO_MAX, Math.min(GIRO_MAX, Math.round(radians * 180 / Math.PI / increment) * increment));
      drag.value = degrees;
      const direction = girarV(data.n0, degrees);
      handle.children[1].position.set(direction[0] * data.radio, direction[1] * data.radio, 0);
      this._girarFantasma(degrees - data.inicio);
      this.cb.alMoverGiro?.(data.n, degrees);
      this.pedirDibujo();
    };

    const moveLengthHandle = (event, drag) => {
      const { data, handle } = drag;
      const distance = this._sobreNormal(event, data);
      if (distance == null || drag.normalStart == null) return;
      const length = Math.max(0, Math.min(data.max,
        Math.round((data.inicio + distance - drag.normalStart) * 2) / 2));
      drag.value = length;
      const delta = length - data.inicio;
      handle.position.set(
        drag.origin.x + data.a.n[0] * delta,
        drag.origin.y + data.a.n[1] * delta,
        data.z,
      );
      this._moverFantasma(null, delta);
      this.cb.alMoverLargo?.(data.n, length);
      this.pedirDibujo();
    };

    const moveDrag = (event) => {
      if (!activeDrag) { updateHover(event); return; }
      switch (activeDrag.data.tipo) {
        case 'altura': moveHeightHandle(event, activeDrag); break;
        case 'altura-accesorio': moveHeightHandle(event, activeDrag, true); break;
        case 'accesorio': moveAccessoryHandle(event, activeDrag); break;
        case 'giro': moveRotationHandle(event, activeDrag); break;
        case 'largo': moveLengthHandle(event, activeDrag); break;
      }
    };

    const finishDrag = () => {
      this._apretado = false;
      if (!activeDrag) return;
      const drag = activeDrag;
      activeDrag = null;
      this.orbit.enabled = true;
      const { data, value } = drag;
      const unchanged = value == null || (
        ['largo', 'giro', 'altura-accesorio'].includes(data.tipo) && value === data.inicio
      );
      if (unchanged) {
        this._quitarFantasma();
        this.asas.children.forEach((handle) => { handle.visible = true; });
        return;
      }
      const commit = {
        altura: () => this.cb.alCambiarAltura?.(data.color, value, true),
        'altura-accesorio': () => this.cb.alSoltarAlturaAccesorio?.(data.n, value),
        largo: () => this.cb.alSoltarLargo?.(data.n, value),
        giro: () => this.cb.alSoltarGiro?.(data.n, value),
        accesorio: () => this.cb.alSoltarAccesorio?.(data.n, value),
      };
      commit[data.tipo]?.();
      if (this._fantasma) {
        const ghost = this._fantasma;
        scheduleGhostExpiry(ghost, () => {
          if (this._fantasma === ghost) this._quitarFantasma();
        }, 60_000);
      }
    };

    listen('pointerdown', startDrag);
    listen('pointermove', moveDrag);
    listen('pointerup', (event) => {
      this._apretado = false;
      const candidate = clickCandidate;
      clickCandidate = null;
      if (candidate && event.button === 0 && Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) <= 5 && this.grupoForma.visible && this.forma) {
        const rect = canvas.getBoundingClientRect();
        this.cb.alElegir?.(this.zonaEn(event.clientX, event.clientY), {
          sumar: event.ctrlKey || event.metaKey || event.shiftKey,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      }
      finishDrag();
    });
    listen('pointercancel', finishDrag);
    listen('pointerleave', () => { this._mirar = null; this._ponerPasando(null); });
  }

  // ---------- elegir un color con el mouse (Pieza final) ----------
  // Selección por GPU: la pieza se dibuja aparte en un solo píxel, con un color plano por zona (su número + 1; los sólidos
  // en negro, solo tapan), y se lee ese píxel. Cuesta lo mismo con 3 que con 15 colores y no recorre el millón de
  // triángulos como haría un rayo.
  _armarSeleccion() {
    const pickScene = this._escenaPick || (this._escenaPick = new THREE.Scene());
    vaciarGrupo(pickScene, { geometria: false });
    for (const sourceMesh of this.grupoForma.children) {
      const encoded = sourceMesh.userData.solido ? 0 : sourceMesh.userData.color + 1;
      const channels = [encoded & 255, (encoded >>> 8) & 255, (encoded >>> 16) & 255];
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
      material.color.setRGB(channels[0] / 255, channels[1] / 255, channels[2] / 255, THREE.LinearSRGBColorSpace);
      pickScene.add(new THREE.Mesh(sourceMesh.geometry, material));
    }
  }

  colorEn(clientX, clientY) {
    const renderer = this.renderer;
    const pickScene = this._escenaPick;
    if (!this.forma || !this.grupoForma.visible || !pickScene?.children.length) return null;

    const rect = renderer.domElement.getBoundingClientRect();
    const pixelX = clientX - rect.left;
    const pixelY = clientY - rect.top;
    if (pixelX < 0 || pixelY < 0 || pixelX >= rect.width || pixelY >= rect.height) return null;

    const target = this._rtPick || (this._rtPick = new THREE.WebGLRenderTarget(1, 1));
    const camera = this.camera;
    const oldTarget = renderer.getRenderTarget();
    const oldColour = renderer.getClearColor(new THREE.Color());
    const oldAlpha = renderer.getClearAlpha();
    let rgba;
    try {
      camera.setViewOffset(rect.width, rect.height, pixelX, pixelY, 1, 1);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 1);
      renderer.render(pickScene, camera);
      rgba = new Uint8Array(4);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, rgba);
    } finally {
      renderer.setClearColor(oldColour, oldAlpha);
      renderer.setRenderTarget(oldTarget);
      camera.clearViewOffset();
    }
    const encoded = rgba[0] | (rgba[1] << 8) | (rgba[2] << 16);
    return encoded ? encoded - 1 : null;
  }

  zonaEn(clientX, clientY) {
    const colourIndex = this.colorEn(clientX, clientY);
    const contours = this.forma?.contornos;
    if (colourIndex == null || !contours) return null;

    const matches = [];
    contours.forEach((contour, index) => {
      if (contour.color === colourIndex) matches.push({ contour, index });
    });
    if (!matches.length) return null;

    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -matches[0].contour.z);
    const point = new THREE.Vector3();
    if (!this._rayo({ clientX, clientY }).ray.intersectPlane(plane, point)) return null;
    const position = [point.x, point.y];

    let closest = null;
    let nearestDistance = Infinity;
    for (const match of matches) {
      const rings = match.contour.anillos;
      if (dentroDe(rings, position)) return { zona: match.index, k: colourIndex, p: position };
      const distance = distanciaA(rings, position);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        closest = match.index;
      }
    }
    if (closest == null) return null;
    const safeInterior = puntoDentro(contours[closest].anillos);
    return safeInterior ? { zona: closest, k: colourIndex, p: safeInterior } : null;
  }

  // zona (índice de forma.contornos) que contiene el punto p (en mm de la vista), o null
  zonaDelPunto(point) {
    const index = (this.forma?.contornos || []).findIndex((contour) => dentroDe(contour.anillos, point));
    return index < 0 ? null : index;
  }

  _ponerPasando(index) {
    if (this.pasando === index) return;
    this.pasando = index;
    const pointer = index != null;
    this.renderer.domElement.style.cursor = pointer ? 'pointer' : '';
    this._pintarElegidos();
    this.cb.alPasar?.(index);
  }

  ponerElegidos(selection = {}) {
    const selectedZones = selection.zonas || [];
    const selectedColours = selection.colores || [];
    this.elegidos = {
      zonas: new Set(selectedZones),
      colores: new Set(selectedColours),
    };
    this._pintarElegidos();
  }

  _pintarElegidos() {
    for (const mesh of this.grupoForma.children) {
      const data = mesh.userData;
      const materialData = mesh.material?.userData;
      if (data.solido || !materialData?.tinte) continue;
      materialData.tinte.value.copy(TINTE_ELEGIDO);
      materialData.fuerza.value = this.elegidos.colores.has(data.color) ? 0.22 : 0;
    }

    vaciarGrupo(this.grupoElegidos, { material: false });
    const contours = this.forma?.contornos || [];
    const addLine = (selected, material, renderOrder) => {
      const positions = buildContourSegments(contours, selected);
      if (!positions.length) return;
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(positions);
      const line = new LineSegments2(geometry, material);
      line.renderOrder = renderOrder;
      this.grupoElegidos.add(line);
    };

    const chosen = [...this.elegidos.zonas];
    addLine(chosen, this._lineas[0], 10);
    addLine(chosen, this._lineas[1], 11);
    const hovered = this.pasando;
    if (hovered != null && !this.elegidos.zonas.has(hovered)) addLine([hovered], this._lineas[2], 12);
    this.pedirDibujo();
  }

  captura() {
    if (this._disposed) throw new Error('El visor ya está cerrado.');
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  // Cierre completo: detiene RAF/ResizeObserver, desacopla eventos y libera
  // las mallas, materiales, render targets y controles que pertenecen al visor.
  destroy() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._frameId != null) cancelAnimationFrame(this._frameId);
    this._frameId = null;
    this._resizeObserver?.disconnect();
    this._abortController?.abort();
    if (this._orbitChange) this.orbit.removeEventListener('change', this._orbitChange);
    this.orbit.dispose();
    if (this._fantasma) {
      clearTimeout(this._fantasma.userData?.espera);
      const fantasma = this._fantasma;
      this._fantasma = null;
      vaciarGrupo(fantasma);
      fantasma.removeFromParent();
    }
    this._limpiarTour();
    this._limpiar();
    for (const grupo of [this.grupoForma, this.espaldaPadre, this.grupoElegidos, this._escenaPick, this.asas, this.grupoGuiaFormado, this._tourMarks]) {
      if (grupo) vaciarGrupo(grupo, grupo === this.grupoElegidos ? { material: false } : grupo === this._escenaPick ? { geometria: false } : undefined);
    }
    if (this.rejilla) { liberarArbol(this.rejilla); this.rejilla = null; }
    if (this._rtPick) { this._rtPick.dispose(); this._rtPick = null; }
    for (const material of this._lineas || []) material.dispose?.();
    this.scene.environment?.dispose?.();
    this.scene.environment = null;
    this.orbit = null;
    this.renderer.renderLists?.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.resultado = this.forma = null;
    this.colores = [];
  }

  dispose() { this.destroy(); }
}
