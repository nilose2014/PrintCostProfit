/**
 * Public compatibility facade for edge accessory composition.
 * Geometry is implemented in focused frame, reinforcement and connector
 * modules; this facade keeps the stable API consumed by PCP and the Workspace.
 */
export {
  EDGE_ATTACHMENT_FILLET_MM,
  EDGE_ATTACHMENT_UNDERLAP_MM,
  EDGE_ATTACHMENT_MIN_INSERTION_MM,
  EDGE_ATTACHMENT_MAX_INSERTION_MM,
  EDGE_ATTACHMENT_INSERTION_FACTOR,
  EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM,
  EDGE_HOOK_TIP_DEGREES,
  calculateEdgeFrameInsertion,
  clampEdgeAccessoryOutwardOffset,
  normaliseEdgeAccessoryRotation,
  rotateEdgeVector2,
  calculateEdgeRotationClearance,
  isThermoformBoundaryStraight,
  normaliseThermoformEdgeFrame,
  getThermoformEdgeFrameRotation,
  buildThermoformEdgeFrameBox,
} from './accessory-edge-frame.mjs';
export {
  EDGE_REINFORCEMENT_INSIDE_MM,
  buildThermoformAccessoryEdgeFoot,
  buildRotatedThermoformEdgeFill,
  buildThermoformReinforcementWall,
  subtractThermoformReinforcementCuts,
  applyThermoformEdgeAttachmentCuts,
} from './accessory-edge-reinforcement.mjs';
export {
  buildQuestionHookEdgeGeometry,
  buildCircularThermoformEdgeConnector,
} from './accessory-edge-connectors.mjs';
