/**
 * PCP MoldLab background worker.
 * Keeps Manifold/WASM geometry, segmentation and export work off the UI thread.
 * Solid handles never cross the worker boundary; only reports and preview meshes do.
 */
import { analyzeRasterImage } from './image-analysis.mjs';
import { buildAutomaticThermoformFromRaster, refreshAutomaticThermoformHardwarePreview, completeAutomaticThermoformTooling } from './automatic-thermoform.mjs?build=2.1.0';
import { applyRasterRegionEdits } from './raster-region-edits.mjs?build=2.1.0';
import { applyRasterTopologyEdit } from './raster-topology-edits.mjs?build=2.1.0';
import { loadManifoldRuntime } from '../geometry/manifold-runtime.mjs';
import { manifoldSolidToTriangleMesh } from '../geometry/manifold-mesh.mjs?build=2.1.0';
import { segmentRasterMouldSet } from '../fabrication/segmented-mould.mjs';
import { buildSmartToolingPlan } from '../analysis/smart-tooling-plan.mjs?build=2.1.0';
import { inspectPhysicalManufacturingPreflight } from '../validation/physical-manufacturing-preflight.mjs?build=2.1.0';
import {
  exportBinaryStlBrowser,
  exportRasterMould3mfBrowser,
  exportAutomaticThermoform3mfBrowser,
  exportAutomaticThermoformProject3mfBrowser,
  exportAutomaticThermoformKitBrowser,
} from '../export/browser-3mf.mjs';

let runtimePromise;
let currentAnalysis = null;
let originalAnalysis = null;
let currentResult = null;
let currentGeneration = null;
let queue = Promise.resolve();

const runtime = () => (runtimePromise ??= loadManifoldRuntime());

function disposeResult(result) {
  if (!result) return;
  try { result.segmentation?.dispose?.(); } catch { /* best-effort WASM cleanup */ }
  try { result.dispose?.(); } catch { /* best-effort WASM cleanup */ }
}

function snapshot(result) {
  const segmentation = result.segmentation?.enabled ? {
    enabled: true,
    summary: result.segmentation.summary,
    warnings: result.segmentation.warnings,
    printLayout: result.segmentation.printLayout,
  } : null;
  return {
    schema: 'pcp-moldlab-worker-snapshot-1.0',
    source: result.source,
    scaling: result.scaling,
    project: result.project,
    notices: result.notices,
    readiness: result.readiness,
    releaseAnalysis: result.releaseAnalysis,
    releaseAnalysisState: result.releaseAnalysisState ?? 'unknown',
    metadata: result.metadata,
    // Transfer copies to the renderer. Keep the worker's original mesh buffers
    // alive so later axis/segmentation updates can publish another preview.
    preview: result.preview ? {
      ...result.preview,
      forma: result.preview.forma ? {
        ...result.preview.forma,
        piezas: (result.preview.forma.piezas ?? []).map((piece) => ({
          ...piece,
          malla: piece.malla ? {
            ...piece.malla,
            vert: piece.malla.vert?.slice?.() ?? piece.malla.vert,
            tri: piece.malla.tri?.slice?.() ?? piece.malla.tri,
            norm: piece.malla.norm?.slice?.() ?? piece.malla.norm,
          } : piece.malla,
        })),
      } : result.preview.forma,
      posterior: result.preview.posterior ? {
        ...result.preview.posterior,
        piezas: (result.preview.posterior.piezas ?? []).map((piece) => ({
          ...piece,
          malla: piece.malla ? {
            ...piece.malla,
            vert: piece.malla.vert?.slice?.() ?? piece.malla.vert,
            tri: piece.malla.tri?.slice?.() ?? piece.malla.tri,
            norm: piece.malla.norm?.slice?.() ?? piece.malla.norm,
          } : piece.malla,
        })),
      } : null,
      hardwareAccessories: result.preview.hardwareAccessories ? {
        front: (result.preview.hardwareAccessories.front ?? []).map((piece) => ({
          ...piece,
          malla: piece.malla ? {
            ...piece.malla,
            vert: piece.malla.vert?.slice?.() ?? piece.malla.vert,
            tri: piece.malla.tri?.slice?.() ?? piece.malla.tri,
            norm: piece.malla.norm?.slice?.() ?? piece.malla.norm,
          } : piece.malla,
        })),
        rear: (result.preview.hardwareAccessories.rear ?? []).map((piece) => ({
          ...piece,
          malla: piece.malla ? {
            ...piece.malla,
            vert: piece.malla.vert?.slice?.() ?? piece.malla.vert,
            tri: piece.malla.tri?.slice?.() ?? piece.malla.tri,
            norm: piece.malla.norm?.slice?.() ?? piece.malla.norm,
          } : piece.malla,
        })),
      } : { front: [], rear: [] },
    } : null,
    automaticWorkflow: result.automaticWorkflow,
    materialEstimate: result.materialEstimate,
    qualityReport: result.qualityReport,
    manufacturingIntegrity: result.manufacturingIntegrity,
    physicalManufacturingPreflight: result.physicalManufacturingPreflight ?? null,
    smartToolingPlan: result.smartToolingPlan,
    pullAxisOrientation: result.pullAxisOrientation ?? null,
    automaticPlan: result.automaticPlan,
    segmentation,
    segmentationError: result.segmentationError ?? null,
  };
}

function previewTransferables(value) {
  const transfer = [];
  for (const piece of [
    ...(value?.preview?.forma?.piezas ?? []),
    ...(value?.preview?.posterior?.piezas ?? []),
    ...(value?.preview?.hardwareAccessories?.front ?? []),
    ...(value?.preview?.hardwareAccessories?.rear ?? []),
  ]) {
    const vertices = piece?.malla?.vert?.buffer;
    const triangles = piece?.malla?.tri?.buffer;
    if (vertices instanceof ArrayBuffer) transfer.push(vertices);
    if (triangles instanceof ArrayBuffer) transfer.push(triangles);
    const normals = piece?.malla?.norm?.buffer;
    if (normals instanceof ArrayBuffer) transfer.push(normals);
  }
  return [...new Set(transfer)];
}

function postSnapshot(id) {
  const data = snapshot(currentResult);
  self.postMessage({ id, result: data }, previewTransferables(data));
}

function segmentationOptions(settings = {}) {
  return {
    printerBedMm: [settings.printerBedXmm ?? 220, settings.printerBedYmm ?? 220, settings.printerBedZmm ?? 250],
    marginMm: settings.segmentMarginMm ?? 5,
    addRegistration: true,
    connectorCount: settings.connectorCount ?? 2,
    connectorDiameterMm: settings.connectorDiameterMm ?? 5,
    connectorPinLengthMm: settings.connectorPinLengthMm ?? 8,
    connectorClearanceMm: settings.connectorClearanceMm ?? 0.3,
    connectorProfile: settings.connectorProfile ?? 'hex',
    footprintResolutionMm: settings.footprintResolutionMm ?? 0.5,
    minimumOverhangAngleDeg: settings.minimumOverhangAngleDeg ?? 45,
    printSpacingMm: settings.printSpacingMm ?? 3,
    maxPrintPlates: settings.maxPrintPlates ?? 64,
  };
}

function applyPreflightToWorkflow(result, report) {
  result.physicalManufacturingPreflight = report;
  const workflow = result.automaticWorkflow;
  if (!workflow) return;
  workflow.stages.physicalManufacturingPreflight = report.ok ? 'complete' : 'review-required';
  workflow.physicalManufacturingPreflight = report;
  const errors = [
    ...(result.readiness?.errors ?? []),
    ...(result.qualityReport?.errors ?? []),
    ...(result.manufacturingIntegrity?.errors ?? []),
    ...(result.previewParity?.errors ?? []),
    ...(report.errors ?? []),
  ];
  const warnings = [
    ...(result.readiness?.warnings ?? []),
    ...(result.qualityReport?.warnings ?? []),
    ...(result.manufacturingIntegrity?.warnings ?? []),
    ...(report.warnings ?? []),
  ];
  workflow.status = errors.length || warnings.length ? 'review-required' : 'ready';
  workflow.reviewRequired = errors.length > 0 || warnings.length > 0;
  workflow.readyForExport = errors.length === 0;
  workflow.reviewSummary = { blockingErrors: errors.length, warnings: warnings.length };
}

async function handle(message) {
  const { id, action, payload = {} } = message ?? {};
  try {
    if (action === 'analyse') {
      self.postMessage({ id, progress: { stage: 'analysing' } });
      const data = payload.data instanceof Uint8Array || payload.data instanceof Uint8ClampedArray
        ? payload.data : new Uint8ClampedArray(payload.data ?? []);
      currentAnalysis = analyzeRasterImage({
        data, width: payload.width, height: payload.height,
        maxColors: payload.maxColors ?? 8,
        minRegionPixels: payload.minRegionPixels ?? 1,
        minStripWidthPixels: payload.minStripWidthPixels ?? 0,
        minAlpha: payload.minAlpha ?? 16,
      });
      originalAnalysis = structuredClone(currentAnalysis);
      self.postMessage({ id, result: currentAnalysis });
      return;
    }

    if (action === 'restore-analysis') {
      const restored = payload.analysis;
      const restoredOriginal = payload.originalAnalysis ?? restored;
      const pixelCount = Number(restored?.width) * Number(restored?.height);
      if (!restored || !String(restored.schema || '').startsWith('pcp-moldlab-image-analysis-')
        || !Number.isInteger(restored.width) || !Number.isInteger(restored.height)
        || !Number.isSafeInteger(pixelCount) || pixelCount < 1 || pixelCount > 1_000_000
        || !Array.isArray(restored.palette) || !Array.isArray(restored.regions) || !restored.regions.length) {
        throw new TypeError('El análisis guardado no es válido o está incompleto.');
      }
      if (restored.regions.length > pixelCount || restored.regions.some((region) => !Array.isArray(region.contoursPixel) || !region.contoursPixel.length)) {
        throw new TypeError('El análisis guardado contiene regiones no válidas.');
      }
      const originalPixelCount = Number(restoredOriginal?.width) * Number(restoredOriginal?.height);
      if (!restoredOriginal || !String(restoredOriginal.schema || '').startsWith('pcp-moldlab-image-analysis-')
        || !Number.isInteger(restoredOriginal.width) || !Number.isInteger(restoredOriginal.height)
        || !Number.isSafeInteger(originalPixelCount) || originalPixelCount < 1 || originalPixelCount > 1_000_000
        || !Array.isArray(restoredOriginal.palette) || !Array.isArray(restoredOriginal.regions) || !restoredOriginal.regions.length
        || restoredOriginal.regions.length > originalPixelCount
        || restoredOriginal.regions.some((region) => !Array.isArray(region.contoursPixel) || !region.contoursPixel.length)) {
        throw new TypeError('El análisis original guardado no es válido.');
      }
      disposeResult(currentResult);
      currentResult = null;
      currentGeneration = null;
      currentAnalysis = restored;
      originalAnalysis = structuredClone(restoredOriginal);
      self.postMessage({ id, result: { schema: restored.schema, summary: restored.summary, width: restored.width, height: restored.height } });
      return;
    }

    if (action === 'topology-edit') {
      if (!currentAnalysis?.regions?.length) throw new Error('Analiza la imagen antes de editar sus regiones.');
      const edited = applyRasterTopologyEdit(await runtime(), currentAnalysis, payload.operation ?? {});
      currentAnalysis = edited.analysis;
      disposeResult(currentResult);
      currentResult = null;
      currentGeneration = null;
      self.postMessage({ id, result: edited });
      return;
    }

    if (action === 'reset-topology') {
      if (!originalAnalysis?.regions?.length) throw new Error('No hay un análisis original que restaurar.');
      disposeResult(currentResult);
      currentResult = null;
      currentGeneration = null;
      currentAnalysis = structuredClone(originalAnalysis);
      self.postMessage({ id, result: { analysis: currentAnalysis, summary: currentAnalysis.summary, restored: true } });
      return;
    }

    if (action === 'generate-preview') {
      if (!currentAnalysis?.regions?.length) throw new Error('No hay un análisis raster válido para generar la vista previa.');
      self.postMessage({ id, progress: { stage: 'building' } });
      const regionEdits = payload.regionEdits ?? {};
      const edits = applyRasterRegionEdits(currentAnalysis, regionEdits);
      const settings = { ...(payload.settings ?? {}), deferTooling: true };
      if (settings.heightMode === 'individual') settings.regionHeightMm = edits.regionHeightMm;
      const next = buildAutomaticThermoformFromRaster(await runtime(), edits.analysis, {
        ...settings,
        onProgress: (stage) => self.postMessage({ id, progress: { stage } }),
      });
      const previous = currentResult;
      currentResult = next;
      currentGeneration = { settings: { ...settings }, regionEdits: structuredClone(regionEdits), toolingCompleted: false };
      disposeResult(previous);
      self.postMessage({ id, progress: { stage: 'preview-ready' } });
      postSnapshot(id);
      return;
    }

    if (action === 'update-hardware-preview') {
      if (!currentResult || !currentGeneration || currentResult._ownershipState?.toolingCompleted) {
        throw new Error('La vista previa de herrajes ya no está disponible; vuelve a generar la pieza antes de modificarlos.');
      }
      self.postMessage({ id, progress: { stage: 'updating-hardware' } });
      refreshAutomaticThermoformHardwarePreview(currentResult, payload.accessories ?? []);
      currentGeneration.settings.accessories = structuredClone(payload.accessories ?? []);
      const delta = currentResult._hardwarePreviewDelta;
      if (!delta) throw new Error('MoldLab Core no ha preparado la actualización incremental de herrajes.');
      const clonePreviewPieces = (source) => (source ?? []).map((piece) => ({
        ...piece,
        malla: piece.malla ? {
          ...piece.malla,
          vert: piece.malla.vert?.slice?.() ?? piece.malla.vert,
          tri: piece.malla.tri?.slice?.() ?? piece.malla.tri,
          norm: piece.malla.norm?.slice?.() ?? piece.malla.norm,
        } : piece.malla,
      }));
      const pieces = clonePreviewPieces(delta.pieces);
      const loosePieces = clonePreviewPieces(delta.loosePieces);
      const rearPieces = clonePreviewPieces(delta.rearPieces);
      const wire = {
        schema: 'pcp-moldlab-hardware-preview-delta-1.0',
        pieces,
        loosePieces,
        rearPieces,
        colors: delta.colors,
        previewParity: delta.previewParity,
        automaticWorkflow: currentResult.automaticWorkflow,
        materialEstimate: currentResult.materialEstimate,
      };
      self.postMessage({ id, progress: { stage: 'preview-ready' } });
      const transfer = [];
      for (const piece of [...pieces, ...loosePieces, ...rearPieces]) {
        if (piece?.malla?.vert?.buffer instanceof ArrayBuffer) transfer.push(piece.malla.vert.buffer);
        if (piece?.malla?.tri?.buffer instanceof ArrayBuffer) transfer.push(piece.malla.tri.buffer);
        if (piece?.malla?.norm?.buffer instanceof ArrayBuffer) transfer.push(piece.malla.norm.buffer);
      }
      self.postMessage({ id, result: wire }, [...new Set(transfer)]);
      return;
    }

    if (action === 'complete-tooling') {
      if (!currentResult || !currentGeneration) throw new Error('Primero genera la vista previa de la pieza.');
      if (currentResult._ownershipState?.toolingCompleted) { postSnapshot(id); return; }
      self.postMessage({ id, progress: { stage: 'building-moulds' } });
      completeAutomaticThermoformTooling(currentResult, {
        ...currentGeneration.settings,
        onProgress: (stage) => self.postMessage({ id, progress: { stage } }),
      });
      currentGeneration.toolingCompleted = true;
      self.postMessage({ id, progress: { stage: 'ready' } });
      postSnapshot(id);
      return;
    }

    if (action === 'generate') {
      if (!currentAnalysis?.regions?.length) throw new Error('No hay un análisis raster válido para generar las matrices.');
      self.postMessage({ id, progress: { stage: 'building' } });
      // Initial generation is deliberately preview-first. Bed-fit segmentation can
      // involve expensive mesh slicing, footprint extraction and multi-plate packing;
      // it must never hold the first positive/negative mould preview hostage.
      const regionEdits = payload.regionEdits ?? {};
      const edits = applyRasterRegionEdits(currentAnalysis, regionEdits);
      const settings = { ...(payload.settings ?? {}) };
      if (settings.heightMode === 'individual') settings.regionHeightMm = edits.regionHeightMm;
      const next = buildAutomaticThermoformFromRaster(await runtime(), edits.analysis, {
        ...settings,
        onProgress: (stage) => self.postMessage({ id, progress: { stage } }),
      });
      const previous = currentResult;
      currentResult = next;
      currentGeneration = { settings: { ...settings }, regionEdits: structuredClone(regionEdits) };
      disposeResult(previous);
      self.postMessage({ id, progress: { stage: 'ready' } });
      postSnapshot(id);
      return;
    }

    if (action === 'select-axis') {
      if (!currentResult || !currentAnalysis?.regions?.length || !currentGeneration) throw new Error('Primero genera las matrices a partir de una imagen.');
      if (!currentResult._ownershipState?.toolingCompleted) throw new Error('Termina primero la fabricación de las matrices antes de cambiar el eje de extracción.');
      const axis = String(payload.axis ?? 'auto').toLowerCase();
      const allowedAxes = new Set(['auto', 'x+', 'x-', 'y+', 'y-', 'z+', 'z-']);
      if (!allowedAxes.has(axis)) throw new RangeError(`Unsupported pull axis: ${axis}`);
      self.postMessage({ id, progress: { stage: 'rebuilding-pull-axis' } });
      const edits = applyRasterRegionEdits(currentAnalysis, currentGeneration.regionEdits ?? {});
      const settings = { ...currentGeneration.settings, deferTooling: false, pullDirection: axis, deferReleaseAnalysis: false };
      if (settings.heightMode === 'individual') settings.regionHeightMm = edits.regionHeightMm;
      const next = buildAutomaticThermoformFromRaster(await runtime(), edits.analysis, settings);
      const previous = currentResult;
      currentResult = next;
      currentGeneration = { settings: { ...settings }, regionEdits: structuredClone(currentGeneration.regionEdits ?? {}), toolingCompleted: true };
      disposeResult(previous);
      currentResult.automaticWorkflow.stages.physicalPullAxis = currentResult.pullAxisOrientation?.applied ? 'complete' : 'review-required';
      currentResult.automaticWorkflow.physicalPullAxis = currentResult.pullAxisOrientation ?? null;
      currentResult.automaticWorkflow.smartToolingPlanSummary = {
        available: currentResult.smartToolingPlan.available,
        recommendedAxis: currentResult.smartToolingPlan.recommendedAxis,
        selectedAxis: currentResult.smartToolingPlan.selectedAxis,
        confidence: currentResult.smartToolingPlan.confidence,
        candidateCount: currentResult.smartToolingPlan.candidateCount ?? 0,
        status: currentResult.smartToolingPlan.status,
      };
      self.postMessage({ id, progress: { stage: 'ready' } });
      postSnapshot(id);
      return;
    }

    if (action === 'manufacturing-preflight') {
      if (!currentResult) throw new Error('Primero genera la geometría del Termoformado.');
      if (!currentResult._ownershipState?.toolingCompleted) throw new Error('Termina primero la fabricación de las matrices antes de ejecutar el preflight.');
      const report = inspectPhysicalManufacturingPreflight(await runtime(), currentResult, {
        bedProfile: payload.bedProfile ?? null,
        exportKind: payload.exportKind ?? null,
        minimumOverhangAngleDeg: currentGeneration?.settings?.minimumOverhangAngleDeg ?? 45,
      });
      applyPreflightToWorkflow(currentResult, report);
      postSnapshot(id);
      return;
    }

    if (action === 'tooling-preview-pair') {
      if (!currentResult?.male?.solid || !currentResult?.female?.solid) throw new Error('Primero genera las dos matrices del proyecto.');
      const male = manifoldSolidToTriangleMesh(currentResult.male.solid);
      const female = manifoldSolidToTriangleMesh(currentResult.female.solid);
      self.postMessage({ id, result: { male, female } }, [
        male.vert.buffer, male.tri.buffer, male.norm.buffer,
        female.vert.buffer, female.tri.buffer, female.norm.buffer,
      ]);
      return;
    }

    if (action === 'tooling-preview') {
      if (!currentResult) throw new Error('Primero genera las matrices a partir de una imagen.');
      const key = payload.part === 'female' ? 'female' : payload.part === 'male' ? 'male' : null;
      if (!key || !currentResult[key]?.solid) throw new RangeError('Selecciona una matriz válida para la vista 3D.');
      const mesh = manifoldSolidToTriangleMesh(currentResult[key].solid);
      self.postMessage({ id, result: mesh }, [mesh.vert.buffer, mesh.tri.buffer, mesh.norm.buffer]);
      return;
    }

    if (action === 'segment') {
      if (!currentResult) throw new Error('Primero genera las matrices a partir de una imagen.');
      if (payload.settings?.splitForBed === false) {
        try { currentResult.segmentation?.dispose?.(); } catch { /* cleanup */ }
        currentResult.segmentation = null;
        currentResult.segmentationError = null;
      } else {
        self.postMessage({ id, progress: { stage: 'segmenting' } });
        const next = segmentRasterMouldSet(await runtime(), currentResult, segmentationOptions(payload.settings));
        try { currentResult.segmentation?.dispose?.(); } catch { /* cleanup */ }
        currentResult.segmentation = next;
        currentResult.segmentationError = null;
      }
      postSnapshot(id);
      return;
    }

    if (action === 'export') {
      if (!currentResult) throw new Error('No hay un proyecto MoldLab generado para exportar.');
      self.postMessage({ id, progress: { stage: 'export-preparing' } });
      const title = String(payload.title ?? 'moldlab-imagen').slice(0, 120);
      let bytes;
      const bedProfile = payload.bedProfile ?? null;
      const targetSlicer = payload.targetSlicer ?? bedProfile?.slicer ?? 'auto';
      const preflight = inspectPhysicalManufacturingPreflight(await runtime(), currentResult, {
        bedProfile, exportKind: payload.kind ?? null, minimumOverhangAngleDeg: currentGeneration?.settings?.minimumOverhangAngleDeg ?? 45,
      });
      applyPreflightToWorkflow(currentResult, preflight);
      if (!preflight.ok) {
        const error = new Error('La validación geométrica de fabricación ha detectado errores que bloquean la exportación.');
        error.code = 'PCP_MOLDLAB_MANUFACTURING_PREFLIGHT_BLOCKED';
        error.details = preflight.errors;
        throw error;
      }
      switch (payload.kind) {
        case '3mf': bytes = await exportAutomaticThermoform3mfBrowser(currentResult, { title, bedProfile, targetSlicer }); break;
        case 'project-3mf': bytes = await exportAutomaticThermoformProject3mfBrowser(currentResult, { title, bedProfile, targetSlicer }); break;
        case 'matrices-3mf': bytes = exportRasterMould3mfBrowser(currentResult, { title: `${title} · matrices`, bedProfile, targetSlicer }); break;
        case 'kit': bytes = await exportAutomaticThermoformKitBrowser(currentResult, { title, bedProfile, targetSlicer }); break;
        case 'macho': bytes = exportBinaryStlBrowser(currentResult.male.solid, 'PCP MoldLab positive former'); break;
        case 'hembra': bytes = exportBinaryStlBrowser(currentResult.female.solid, 'PCP MoldLab negative cavity'); break;
        default: throw new RangeError(`Tipo de exportación no admitido: ${payload.kind}`);
      }
      self.postMessage({ id, progress: { stage: 'export-saving' } });
      self.postMessage({ id, result: bytes }, [bytes.buffer]);
      return;
    }

    if (action === 'reset') {
      disposeResult(currentResult);
      currentResult = null;
      currentGeneration = null;
      currentAnalysis = null;
      originalAnalysis = null;
      self.postMessage({ id, result: true });
      return;
    }

    throw new RangeError(`Acción de trabajador MoldLab no admitida: ${action}`);
  } catch (error) {
    self.postMessage({ id, error: error?.message || String(error), code: error?.code ?? null, details: error?.details ?? null });
  }
}

self.onmessage = (event) => {
  const message = event.data;
  queue = queue.then(() => handle(message)).catch((error) => {
    self.postMessage({ id: message?.id, error: error?.message || String(error) });
  });
};
