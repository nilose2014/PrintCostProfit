export { squaredRgbDistance } from './color/rgb-distance.mjs?build=2.1.0';
export { createProject, validateProject, normaliseChannelCount, MAX_COLOR_CHANNELS } from './domain/project-schema.mjs';
export { normaliseRing, orientRing, signedArea, findSelfIntersections, pointInRing, boundsOfRing, ringWithinRectangle } from './geometry/polygon.mjs';
export { loadManifoldRuntime, withWasmArena, describeSolid } from './geometry/manifold-runtime.mjs';
export { buildColourModel, joinBodies } from './geometry/build-colour-model.mjs';
export { combineRegions, offsetRegion, measureRegion } from './geometry/region-booleans.mjs';
export { buildMouldSet } from './geometry/build-mould-set.mjs';
export { exportBinaryStl, inspectMesh } from './export/mesh-export.mjs';
export { normalizarPerfilCama, writeProfessional3MF, writeProfessionalProject3MF, normalizarDestinoSlicer, generarAjustesProyecto } from './export/professional-3mf.mjs?build=2.1.0';
export { meshToBinaryStl, placeMeshOnZ0, flipMeshForPrinting, formatFilamentChanges } from './export/stl-mesh.mjs?build=2.1.0';
export { createStoredZip } from './export/stored-zip.mjs?build=2.1.0';
export { createProfessionalMouldProject, createProfessionalMouldDeliveryPackage } from './export/professional-mould-package.mjs?build=2.1.0';
export { create3mfPackage, buildColourObjects, buildMouldObjects, exportColourModel3mf, exportMouldSet3mf } from './export/three-mf.mjs';
export { inspectManufacturingReadiness } from './validation/manufacturing-checks.mjs';
export { sanitizeThermoformMeshPayload, validateThermoformMeshPayload, inspectThermoformSolid, auditThermoformMeshAssembly } from './validation/thermoform-mesh-audit.mjs?build=2.1.0';

export { buildScrewBoss, buildThreadedStud, buildThreadedBoss, buildHingeAssembly } from './hardware/parametric-components.mjs';
export { buildCatalogueHardware, CATALOGUE_HARDWARE_TYPES, CATALOGUE_HARDWARE_DEFAULTS } from './hardware/catalogue-components.mjs?build=2.1.0';
export { buildThermoformHinge } from './hardware/thermoform-hinge.mjs';
export { medidasUnion, addThermoformAccessory, removeThermoformAccessory, MEDIDAS_BISAGRA, PASADOR_BISAGRA, SEPARACION_DEF, ENTRE_DEF, LARGOS_BISAGRA, POSICIONES_ACCESORIO, ACCESSORY_NAME_KEYS, ACCESSORY_LENGTH_KEYS, LID_HANDLE_OPTIONS, DEFAULT_LID_HANDLE, LID_HANDLE_NAME_KEYS, ACCESSORY_DIMENSION_DEFAULTS, ACCESSORY_SIZE_FACTORS } from './hardware/accessory-config.mjs?build=2.1.0';
export { AccessoryPanelController } from './hardware/accessory-panel-controller.mjs?build=2.1.0';
export { MIN_HUECO, MIN_AREA_HUECO, GROSOR_LAMINA, normalizarAnilloBorde, areaAnillo as areaAnilloBorde, puntoDentroAnillo, puntoInteriorAnillo, fraccionEnDireccion, siluetaLlena, giroEnBorde, enBorde } from './hardware/accessory-edge-geometry.mjs?build=2.1.0';
export { normaliseRegionContours, createRegionCrossSection } from './geometry/region-shape.mjs?build=2.1.0';

export { createMouldDeliveryPackage } from './export/delivery-package.mjs';
export { createZipArchive } from './export/zip-archive.mjs';

export { FEATURE_TYPES, createFeature, createFeatureTree, addFeature, updateFeature, removeFeature, moveFeature, suppressFeature, validateFeatureTree, rebuildFeatureTree, featureTreeSummary } from './parametric/feature-tree.mjs';
export { generateGridVents, filterVentsByExclusion, validateVentLayout } from './geometry/ventilation-layout.mjs';
export { planVacuumVentilation } from './geometry/vacuum-ventilation.mjs';

// MoldLab 0.6.0 tooling, analysis and fabrication planning
export { generatePerimeterHolePoints, generateChannelGrid, createBasePlate, createCylinderHoleCutters, drillSolid, createVacuumChannelCutters, subtractChannels, splitSolidByPlane, unionSolids, subtractSolids, intersectSolids, translateSolid, rotateSolid, scaleSolid } from './geometry/tooling-operations.mjs';
export { analyseSolid, estimateMaterialMass, estimatePrintTime, inspectMeshTopology, computeDraftAngleReport } from './analysis/geometry-analysis.mjs';
export { manifoldSolidToTriangleMesh, extrudeCrossSectionToTriangleMesh, reflectTriangleMesh, triangleMeshBounds, triangleMeshVerticalBounds } from './geometry/manifold-mesh.mjs?build=2.1.0';
export { THERMOFORM_FRONT_GRID_SEAT_ROLES, THERMOFORM_REAR_GRID_SEAT_ROLES, projectThermoformAccessoryFootprint, measureThermoformFemaleSurfaceRange } from './hardware/thermoform-grid-seat-geometry.mjs?build=2.1.0';
export { cutThermoformFrontGridHardwareSeats, cutThermoformRearGridHardwareSeats } from './hardware/thermoform-grid-hardware-seat-cuts.mjs?build=2.1.0';
export { analyzePrintability } from './analysis/printability-analysis.mjs';
export { planSplitGrid, planRegistrationConnectors, generateScrewPattern } from './fabrication/split-planner.mjs';
export { PATRONES as PRINT_ZONE_PATTERNS, RELLENO as PRINT_ZONE_INFILL, RELLENO_LAMINA as PRINT_SHEET_INFILL, PAREDES_CIMA as PRINT_TOP_WALLS, PAREDES_BORDE as PRINT_BORDER_WALLS, zonasPorColor, ajustesDeZona } from './fabrication/print-zones.mjs?build=2.1.0';
export { polygonBounds, rasterizeEvenOddGrid, createThermoformHeightField, measureHeightFieldSlope, findUnreachedHeightRegions, findHeightFieldPeaks } from './fabrication/laminate-field.mjs?build=2.1.0';
export { blurHeightField, shrinkSignedRelief, smoothHeightField, dilateHeightFieldBall, buildClosedHeightFieldMesh } from './geometry/height-field-grid.mjs?build=2.1.0';
export { MOULD_PRESETS, getMouldPreset, listMouldPresets } from './presets/mould-presets.mjs';
export { createManifoldFeatureHandlers } from './parametric/operation-handlers.mjs';
export { analyzePotentialUndercuts, estimateSheetDraw, planAssemblyLayout, planCutPlanes, splitManifoldSolid, createSplitConnectorSpecs, buildSplitRegistration, attachSplitRegistration, makeFastenerSpecs } from './advanced/manufacturing-suite.mjs';

// Mold Studio 0.8.0: advanced mold planning, readiness and fabrication helpers
export { generateAdaptiveVentGrid, recommendVentDensity, generateCoolingPathGrid, planEdgeConnectors, detectFootprintCollisions, rankPrintOrientations, buildMoldReadinessChecklist, createMoldProjectManifest, estimateMoldMaterial, classifyDrawRiskZones, makeMeshHealthReport } from './advanced/mold-studio-080.mjs';

// Mold Studio 0.9.0: advanced manufacturing, job cards, material comparison and packing helpers
export { analyseMoldZones, planAdaptiveSplit, layoutFasteners, packRectangularParts, createManufacturingJob, validateManufacturingJob, generateAnalysisGrid, compareMoldMaterials } from './advanced/mold-studio-090.mjs';

// Mold Studio 1.0.0 integrated workflow
export { splitAndRegisterSolid, createMoldHandoff, disposeSolids } from './advanced/mold-studio-100.mjs';
// Mold Studio 1.1.0: automated vent/manifold planning and mold design records
export { planVentNetwork, planVacuumManifold, calculateMoldShell, createMoldDesign, buildMoldReviewChecklist, summarizeMoldDesign } from './advanced/mold-studio-110.mjs';
// Mold Studio 1.2.0: balanced vacuum routing, reinforcement planning and assembly validation
export { buildBalancedVacuumTree, planShellReinforcements, planMoldAssemblySequence, validateMoldDesign120, createMoldStudio120Report } from './advanced/mold-studio-120.mjs';
// Mold Studio 1.3.0: solid-generation recipes, port cutters, rib solids and clearance checks
export { generateVacuumPortSpec, createVacuumPortCutter, createRibSolids, validateVacuumAndVentClearance, buildMoldGeometryRecipe, exportMoldComponentManifest } from './advanced/mold-studio-130.mjs';
// Mold Studio 1.4.0: direct solid operations, AABB collision screening and STL component export.
export { applyMoldManufacturingOperations, checkSolidAabbCollisions, exportSolidComponentsStl, createManufacturingOperationReport } from './advanced/mold-studio-140.mjs';

// Mold Studio 1.5.0: automated feature application, split, registration and export workflow.
export { buildAutomaticMold, summarizeAutomaticMold, disposeAutomaticMold } from './advanced/mold-studio-150.mjs';
// Mold Studio 1.6.0: MoldBench testing, PCP handoff, print estimation and QC.
export { createMoldBenchProfile, inspectMoldBenchParts, estimateMoldPrintPlan, createPCPHandoff, validatePCPHandoff, createMoldQCPlan, recordMoldQCResult, createMoldBenchReport } from './advanced/mold-studio-160.mjs';
export { createPCPImportPackage } from './advanced/mold-studio-160.mjs';
// Mold Studio 1.7.0: automatic thermoforming mold generation from a source solid.
export { buildAutoThermoformingMold, summarizeAutoThermoformingMold, disposeAutoThermoformingMold, createAutoMoldPCPManifest } from './advanced/mold-studio-170.mjs';

// Mold Studio 1.8.0: contour-aware vents and routed vacuum branches.
export { buildAutoThermoformingMold as buildAutoThermoformingMold180, summarizeAutoThermoformingMold as summarizeAutoThermoformingMold180, disposeAutoThermoformingMold as disposeAutoThermoformingMold180, createAutoMoldPCPManifest as createAutoMoldPCPManifest180 } from './advanced/mold-studio-180.mjs';

// Mold Studio 1.8.1: fix negative mold with four through mounting holes.
export { buildAutoThermoformingMold as buildAutoThermoformingMold181, summarizeAutoThermoformingMold as summarizeAutoThermoformingMold181, disposeAutoThermoformingMold as disposeAutoThermoformingMold181, createAutoMoldPCPManifest as createAutoMoldPCPManifest181 } from './advanced/mold-studio-181.mjs';

// Mold Studio 2.1.0: pull-axis candidate ranking and surface-zone diagnostics.
export { buildAutoThermoformingMold210, summarizeAutoThermoformingMold210, disposeAutoThermoformingMold210, createAutoMoldPCPManifest210, analyzePullCandidates, surfaceZones } from './advanced/mold-studio-210.mjs';
// MoldLab 2.2.0 consolidated geometric diagnostics.
export { buildMoldLab220Analysis, analyzeCrossSections, analyzeDepthAndRisk, recommendVentZones } from './advanced/mold-studio-220.mjs';
export { buildMoldReadinessReport } from './analysis/mold-readiness-report.mjs';
export { createMoldLabSession } from './workflow/moldlab-session.mjs';

// MoldLab 2.5.0: automatic raster palette and connected-region analysis.
export { analyzeRasterImage } from './automatic/image-analysis.mjs';

// MoldLab 2.5.0: raster-to-vector conversion and automatic positive/negative tooling.
export { createRasterMouldProject, buildRasterMouldSet, runRasterMouldReleaseAnalysis } from './automatic/raster-mould.mjs';
export { exportBinaryStlBrowser, exportRasterMould3mfBrowser, exportRasterMouldPackageBrowser } from './export/browser-3mf.mjs';

// MoldLab 2.6.0: ray-cast undercut visibility, draft and pull-axis ranking.
export { analyzeToolRelease, rankToolPullDirections, buildToolReleaseReport, TOOL_PULL_AXES } from './analysis/tool-release-analysis.mjs';

// MoldLab 2.7.0: actual printer-envelope segmentation with mechanical registration joints.
export { splitSolidToPrinterBed, segmentRasterMouldSet, summariseSegmentation } from './fabrication/segmented-mould.mjs';

// MoldLab 2.9.0: automatic print orientation, plate nesting and per-plate 3MF hand-off.
export { choosePrintOrientation, planPrintPlates, convexHull2D, createSolidPrintFootprint, normaliseFootprintPolygon } from './fabrication/print-layout.mjs';
export { createSolidConcavePrintFootprint } from './fabrication/concave-footprint.mjs';
export { exportSegmentedPrintPlate3mfBrowser } from './export/browser-3mf.mjs';

// MoldLab 2.12.0: concave silhouette nesting, keyed split connectors and structural backing ribs.
export { planBackingRibs, buildBackingRibs, summariseBackingReinforcement } from './fabrication/structural-reinforcement.mjs';

// Professional Thermoform integration: vector editor → native MoldLab tooling.
export { buildThermoformVectorMoulds, thermoformVectorBridgeSupport } from './integration/thermoform-vector-bridge.mjs';

// MoldLab 2.12.0: professional Thermoform vector-to-tooling bridge (worker-integrated).

// MoldLab 2.19.0 — native vector document, SVG colour-region geometry and editable zone maps.
export {
  buildPaintedVectorRegions, mergeVectorRegions, borderVectorRegions,
  buildVectorZoneMap, buildVectorZoneMapFromRegions, restoreVectorZoneMap,
  vectorZoneMapRegions, recolourVectorZoneMap, stretchVectorZoneMap,
  borderVectorZoneMap, analyseVectorDocument, VECTOR_MAP_OUTSIDE,
} from './editor/vector-document.mjs';

// PCP Thermoform native SVG/vector editor integration.
export { buildThermoformSvgEditorMap, rebuildThermoformSvgEditorMap } from './integration/thermoform-vector-editor-bridge.mjs';

// PCP Thermoform native raster editing and colour-region map integration.
export { buildThermoformRasterEditorMap, rebuildThermoformRasterEditorMap } from './integration/thermoform-raster-editor-bridge.mjs';

// MoldLab 2.19.0: native raster label-to-vector map for Thermoform image editing.

// MoldLab 2.19.0 — end-to-end automatic raster-to-thermoform workflow.
export { buildAutomaticThermoformFromRaster } from './automatic/automatic-thermoform.mjs';
export { inspectAutomaticPreviewParity, assertAutomaticPreviewParity } from './automatic/preview-integrity.mjs?build=2.1.0';
export { exportAutomaticThermoform3mfBrowser, exportAutomaticThermoformProject3mfBrowser, exportAutomaticThermoformKitBrowser } from './export/browser-3mf.mjs';

// MoldLab 2.19.0 — automatic raster planning, quality checks and material estimates.
export { recommendAutomaticThermoformSettings, getAutomaticMaterialProfiles } from './automatic/thermoform-planner.mjs';
export { estimateSolidEquivalentMaterial } from './automatic/material-estimator.mjs';
export { inspectRasterManufacturingQuality } from './automatic/raster-quality-report.mjs';

// MoldLab 2.21.0 — geometry integrity preflight for automatic manufacturing.
export { inspectManufacturingIntegrity } from './automatic/manufacturing-integrity.mjs';

// MoldLab 2.63.0 — smart six-axis tooling release comparison and actionable plan.
export { buildSmartToolingPlan } from './analysis/smart-tooling-plan.mjs';

export { buildThermoformNeck, THERMOFORM_NECK_DEFAULTS, THERMOFORM_NECK_HANDLE_TYPES } from './hardware/thermoform-neck.mjs';
export { buildThermoformAccessorySolids } from './hardware/thermoform-accessory-builder.mjs?build=2.1.0';
export { assembleThermoformAccessoryMeshes } from './hardware/thermoform-accessory-assembly.mjs?build=2.1.0';

// Original Thermoform catalogue export roles: attached bodies versus removable fittings.
export { isSeparatelyPrintableThermoformAccessory, describeThermoformAccessoryForExport, prepareThermoformAccessoryExportParts, validateThermoformAccessoryExport, validateThermoformHardwareSeatCoverage, buildThermoformHardwareExportManifest } from './hardware/accessory-export.mjs?build=2.1.0';

// MoldLab 2.63.0 — parametric mechanical fit and minimum-section screening.
export { THERMOFORM_FIT_DEFAULTS, inspectThermoformHingeFit, inspectThermoformNeckFit } from './analysis/hardware-fit-analysis.mjs?build=2.1.0';

// MoldLab Core-owned 2D design primitives, typography outlines and document operations (PCP 2.0.317).
export { DESIGN_CURVE_TOLERANCE_MM, DESIGN_SHAPES, DESIGN_SHAPE_IDS, FORMAS as DESIGN_FORMAS, TOLERANCIA as DESIGN_TOLERANCIA, contornoForma, colocar as colocarDiseno, cajaDe as cajaDeDiseno, areaAnillo as areaAnilloDiseno, quitarRepetidos as quitarPuntosRepetidos } from './editor/design-shapes.mjs?build=2.1.0';
export { DESIGN_FONT_CATALOGUE, FUENTE_PREDEFINIDA, leerFuente, contornosTexto, letrasTexto } from './editor/design-text.mjs?build=2.1.0';
export { contornosDe as contornosDeDiseno, disenoASVG, ejemploEtiquetaTecnica, EJEMPLOS_DISENO } from './editor/design-svg.mjs?build=2.1.0';
export { normaliseDesignElements, createDesignShape, createDesignText, duplicateDesignElement, removeDesignElement, reorderDesignElement, setDesignElementColour, snapshotDesignDocument, restoreDesignSnapshot, cloneDesignElements } from './editor/design-document.mjs?build=2.1.0';

// PCP-authored parametric pattern engine is part of MoldLab Core (PCP 2.0.317).
export { GROSOR_MIN as DESIGN_GROSOR_MIN, PASO as DESIGN_PATTERN_STEP, COLORES_GEN as DESIGN_PATTERN_COLOURS, PREDEFINIDO as DESIGN_PATTERN_DEFAULTS, NOMBRE_MIN as DESIGN_PATTERN_NAME_MIN, nuevoGenerador, rng as seededPatternRandom, alAzar as randomisePattern, contornoBola, generar as generateDesignPattern, elementosDeGenerador } from './editor/pattern-generator.mjs?build=2.1.0';
export { EditorDiseno2D, dentro as puntoDentroDiseno2D, estirar as estirarDiseno2D, PALETA as PALETA_DISENO2D, MAX_PRINCIPIANTE as MAX_COLORES_DISENO2D } from './editor/design-editor-controller.mjs?build=2.1.0';
export { VentanaGenerador, CONTROLES as CONTROLES_GENERADOR, pintarCapas as pintarCapasGenerador, svgDeGenerador, fuenteGen, miniaturaGenerador, ponerEstilo as ponerEstiloGenerador } from './editor/pattern-generator-ui.mjs?build=2.1.0';
export { TEMAS as DESIGN_COLLECTIONS } from './editor/design-presets.mjs?build=2.1.0';


// MoldLab Core-owned 3D thermoform viewer and shared accessory placement (PCP 2.0.317).
export { VisorTermo, ETAPAS as THERMOFORM_VIEW_STAGES, puntoDentro as pointInsideThermoform } from './viewer/thermoform-viewer.mjs?build=2.1.0';
export { ACCESORIOS as THERMOFORM_ACCESSORIES, LARGO_3D as THERMOFORM_ACCESSORY_LENGTH, SEPARACION_MAX as THERMOFORM_HINGE_SEPARATION_MAX, GIRO_MAX as THERMOFORM_ACCESSORY_ROTATION_MAX, GIRAN as ROTATABLE_THERMOFORM_ACCESSORIES, puntoEnBorde as pointOnThermoformBoundary, fraccionMasCercana as nearestThermoformBoundaryFraction } from './viewer/accessory-placement.mjs?build=2.1.0';


// MoldLab Core-owned colour palette/editor and image-region pipeline (PCP 2.0.325).
export { ColoresTermo } from './editor/color-palette-controller.mjs?build=2.1.0';
export { createPaletteListUI } from './editor/palette-list-ui.mjs?build=2.1.0';
export { contarColores, estadoNuevo, etiquetasDe, zonaEn, quitarFondoDeAfuera, sugerirFondo, sugerirFondoSVG, aplicarBorde, resumen, cajaPieza, colorPromedio, masOscuro } from './editor/palette-raster.mjs?build=2.1.0';
export { sugerirPaleta, etiquetar, limpiarEtiquetas, contornosDeMascara, simplificar, suavizarLazo, formasDeEtiquetas } from './editor/palette-image.mjs?build=2.1.0';
export { regionesDeFormas, rgb, hex, lab, distanciaColor, UMBRAL_TONO, familiasDeColores, sugerirGrupos, juntarRegiones, bordearRegiones, nombreColor, identificadorColor } from './vector/color-regions.mjs?build=2.1.0';
export { AFUERA, NIVELES, ALISADO, parametrosAlisado, vectorizarImagen, etiquetarImagen, vectorizarEtiquetas, vectorizarSVG, coser, areaAnillo, armarZonas, recolorear, estirarMapa, bordearMapa, regionesDelMapa, revisarMapa } from './vector/raster-vectorizer.mjs?build=2.1.0';
export { enTramos, deTramos, enRangos, deRangos } from './workflow/thermoform-project-serialization.mjs?build=2.1.0';

// Core-owned accessory edge solid construction (PCP 2.0.325).
export { argollaRedonda, cejaGrapa, grapaU, pestanaSaliente, pinzaSaliente, torreRosca, solidosDeAccesorio } from './hardware/accessory-edge-solids.mjs?build=2.1.0';
export { GRAPA_REFERENCE_BASE_MM, GRAPA_REFERENCE_CLEARANCE_MM, GRAPA_REFERENCE_WALL_MM, resolveGrapaUFit, resolveSalienteClipFit, resolveFemaleThreadDimensions } from './hardware/accessory-edge-fit.mjs?build=2.1.0';
export { THERMOFORM_GRAPA_REFERENCE_BASE_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM, THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM, resolveThermoformGrapaClipDimensions, createThermoformGrapaClipProfile, buildThermoformGrapaClip } from './hardware/thermoform-grapa-clip.mjs?build=2.1.0';
export { createThermoformGrapaHoleRing, thermoformGrapaHoleMetrics, THERMOFORM_GRAPA_HOLE_POINT_COUNT } from './fabrication/thermoform-grapa-hole-profile.mjs?build=2.1.0';

// Core-owned printed laminate body assembly (PCP 2.0.342).
export { buildThermoformLaminateBodies, repartirLamina as repartirLaminaLegacy, LAMINATE_LAYER_EPSILON_MM } from './fabrication/laminate-body-builder.mjs?build=2.1.0';

// Core-owned thermoform frame, flexible strip and expansion ring geometry (PCP 2.0.343).
export { buildThermoformFrameBand, splitThermoformFlexibleFrame, buildThermoformExpansionGeometry, resolveThermoformPerimeterHeightMm, LAMINATE_FRAME_MIN_SOLID_MM, LAMINATE_FRAME_OFFSET_SEGMENTS } from './fabrication/laminate-border-geometry.mjs?build=2.1.0';
export { buildThermoformExpansionDesign, THERMOFORM_EXPANSION_OFFSET_SEGMENTS } from './fabrication/laminate-expansion-design.mjs?build=2.1.0';

// Core-owned reusable composition of thermoform boundary walls, attachment feet and accessory connectors (PCP 2.0.345).
export { EDGE_ATTACHMENT_FILLET_MM, EDGE_ATTACHMENT_UNDERLAP_MM, EDGE_ATTACHMENT_MIN_INSERTION_MM, EDGE_ATTACHMENT_MAX_INSERTION_MM, EDGE_ATTACHMENT_INSERTION_FACTOR, EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM, EDGE_REINFORCEMENT_INSIDE_MM, EDGE_HOOK_TIP_DEGREES, calculateEdgeFrameInsertion, clampEdgeAccessoryOutwardOffset, normaliseEdgeAccessoryRotation, rotateEdgeVector2, calculateEdgeRotationClearance, isThermoformBoundaryStraight, normaliseThermoformEdgeFrame, getThermoformEdgeFrameRotation, buildThermoformEdgeFrameBox, buildThermoformAccessoryEdgeFoot, buildRotatedThermoformEdgeFill, buildThermoformReinforcementWall, subtractThermoformReinforcementCuts, applyThermoformEdgeAttachmentCuts, buildQuestionHookEdgeGeometry, buildCircularThermoformEdgeConnector } from './hardware/accessory-edge-composition.mjs?build=2.1.0';

// Core-owned classification and boolean composition of thermoform edge regions (PCP 2.0.346).
export { analyzeThermoformEdgeRegions } from './hardware/accessory-edge-regions.mjs?build=2.1.0';

// Core-owned alignment pin and vacuum vent geometry for sampled-grid tooling (PCP 2.0.350).
export { applyThermoformGridMouldDetails, findThermoformGridExtrema } from './fabrication/grid-mould-details.mjs?build=2.1.0';
export { resolveThermoformToolingDimensions } from './fabrication/thermoform-tooling-dimensions.mjs?build=2.1.0';
export { buildThermoformHeightField } from './fabrication/thermoform-height-field.mjs?build=2.1.0';

// PCP 2.0.351: Core-owned native modifier mesh composition for 3MF print zones.
export { buildThermoformNativePrintZones } from './fabrication/native-print-zones.mjs?build=2.1.0';

// PCP 2.0.352: visible pressed-part skin mesh construction.
export { ThermoformSkinBuilder } from './fabrication/thermoform-skin.mjs?build=2.1.0';

// PCP 2.0.353: Core-owned stepped thermoform level and transition geometry.
export { buildThermoformLevelGeometry, radiosDelEscalon } from './fabrication/thermoform-level-geometry.mjs?build=2.1.0';

// PCP 2.0.354: Core-owned 2D thermoform section layout for production assemblies.
export { buildThermoformSectionLayout } from './fabrication/thermoform-section-layout.mjs?build=2.1.0';

// PCP 2.0.357: Core-owned image-expander ramp and annular support foot.
export { buildThermoformImageExpanderRamp, thermoformSignedFormedHeight } from './fabrication/thermoform-image-expander-ramp.mjs?build=2.1.0';

// PCP 2.0.361 — Core-owned placement of thermoform edge accessories and closure axis.
export { canonicalizeThermoformBoundaryRing, resolveThermoformAccessoriesAndAxis } from './hardware/thermoform-accessory-placement.mjs?build=2.1.0';

// PCP 2.0.369 — post-orientation manufacturing validation for formed parts and tooling.
export { pullAxisRotation, transformSolidForPullAxis, applyPhysicalPullAxisOrientation } from './geometry/pull-axis-orientation.mjs?build=2.1.0';

// PCP 2.0.369 — post-orientation manufacturing preflight for independent thermoforming.
export { inspectPhysicalManufacturingPreflight } from './validation/physical-manufacturing-preflight.mjs?build=2.1.0';
export { DEFAULT_3MF_COORDINATE_PRECISION_MM, DEFAULT_MAX_MESH_ISSUES, meshBounds, dimensionsFromBounds, boundsFromManifoldSolid, positiveAabbOverlap, meshPayloadFromManifoldSolid, analyzeMeshPayload, compareMeshBuffers } from './validation/mesh-buffer-analysis.mjs?build=2.1.0';
export { MAX_PROJECT_REGION_COUNT, MAX_PROJECT_CONTOUR_POINTS, MAX_PROJECT_TOTAL_CONTOUR_POINTS, MAX_PROJECT_COORDINATE_MM } from './domain/project-region-validation.mjs?build=2.1.0';

// Native raster editing: region attributes plus real Manifold topology operations.
export { applyRasterRegionEdits } from './automatic/raster-region-edits.mjs?build=2.1.0';
export { applyRasterTopologyEdit } from './automatic/raster-topology-edits.mjs?build=2.1.0';
export { buildMoldStudioWorkspaceProject, summariseMoldStudioWorkspaceProject, importMoldStudioStl } from './advanced/mold-studio-workspace-230.mjs';
export { exportMoldStudio3mf230, exportMoldStudioStlKit230 } from './export/mold-studio-export-230.mjs';

// PCP 2.0.370 — browser-safe local 3MF writer for the independent offline splitter.

// PCP 2.0.496 — Core-owned structural seating dimensions and Manifold cuts.
export { resolveThermoformHingePlacementEnvelope, cutThermoformStructuralSeatsFromContext } from './hardware/thermoform-structural-seats.mjs?build=2.1.0';

// PCP 2.0.496 — independent foldable-design domain and native project format owned by MoldLab Core.
export { FOLDABLE_PROJECT_SCHEMA, FOLDABLE_PROJECT_SCHEMA_VERSION, FOLDABLE_DEFAULTS, FOLDABLE_PRESETS, FOLDABLE_FIELDS, normaliseFoldableOptions, validateFoldableOptions, resolveFoldableDimensions, resolveFoldableTubeSizing, applyFoldablePreset, serialiseFoldableProject, parseFoldableProject } from './foldable/foldable-options.mjs?build=2.1.0';
export { buildFoldableAssembly, layoutFoldablePartsForPrint, inspectFoldableMesh } from './foldable/foldable-geometry.mjs?build=2.1.0';
export { createFoldableStlKit, createFoldable3MF, createFoldableProjectJson } from './foldable/foldable-export.mjs?build=2.1.0';
export { createFoldableKinematicPose, transformFoldableMesh, createFoldablePoseParts } from './foldable/foldable-kinematics.mjs?build=2.1.0';
export { foldableBayonetCalibrationClearances, createFoldableBayonetCalibrationKit } from './foldable/foldable-bayonet-calibration.mjs?build=2.1.0';
export { FOLDABLE_BAYONET_WEAR_TEST_SCHEMA, FOLDABLE_BAYONET_WEAR_TEST_SCHEMA_VERSION, FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS, normaliseFoldableBayonetWearCheckpoints, createFoldableBayonetWearTestKit } from './foldable/foldable-bayonet-wear-test.mjs?build=2.1.0';
export { FOLDABLE_BAYONET_STOP_SCHEMA, FOLDABLE_BAYONET_STOP_VERSION, FOLDABLE_BAYONET_MIN_BACKING_WALL_MM, FOLDABLE_BAYONET_MIN_GROOVE_DEPTH_MM, resolveFoldableBayonetStopDesign } from './foldable/foldable-bayonet-stops.mjs?build=2.1.0';

// PCP 2D printable product presets and local raster-to-vector design import.
export { DESIGN_PRODUCT_OPTIONS, createDesignProductPreset } from './editor/design-product-presets.mjs?build=2.1.0';
export { booleanDesignContours, offsetDesignContours, mirrorDesignContours, simplifyDesignContours, createDesignArrayOffsets, createDesignRadialArrayAngles } from './editor/design-operations.mjs?build=2.1.0';
export { imageDataToDesignElements, decodeDesignImageFile } from './editor/design-image-import.mjs?build=2.1.0';

// Editable 3D mesh transforms: world-space dimensions, XYZ positioning and array duplication.
export { readMeshTransform, setMeshTransform, measureMeshDimensions, resizeMeshToDimensions, placeMeshOnBed, duplicateMeshArray } from './viewer/mesh-transform.mjs?build=2.1.0';

export { createPrimitiveGeometry, createParametricTemplateGeometry, collectWorldTriangleMesh, triangleMeshToGeometry, booleanMeshOperation, splitMeshByPlane, createModelingProjectSnapshot } from './modeling/modeling-operations.mjs?build=2.1.0';
