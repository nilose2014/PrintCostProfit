/** Merge an incremental accessory-worker response without rebuilding the artwork meshes. */
export function mergeHardwarePreviewPatch(workflow, patch) {
  if (patch?.schema !== 'pcp-moldlab-hardware-preview-delta-1.0' || !workflow?.preview?.forma) {
    throw new Error('La respuesta incremental de herrajes no tiene un formato válido.');
  }
  const basePieces = (workflow.preview.forma.piezas ?? []).filter((piece) => piece.herraje !== true);
  const frontPieces = [...basePieces, ...(Array.isArray(patch.pieces) ? patch.pieces : [])];
  const baseRearPieces = workflow.preview.posterior?.piezas ?? [];
  const preview = {
    ...workflow.preview,
    forma: { ...workflow.preview.forma, piezas: frontPieces, totalCuerpos: frontPieces.length },
    hardwareAccessories: {
      front: Array.isArray(patch.loosePieces) ? patch.loosePieces : [],
      rear: Array.isArray(patch.rearPieces) ? patch.rearPieces : [],
    },
    colores: patch.colors ?? workflow.preview.colores,
  };
  if (baseRearPieces.length) {
    preview.posterior = { ...workflow.preview.posterior, piezas: baseRearPieces, totalCuerpos: baseRearPieces.length };
  } else {
    delete preview.posterior;
  }
  return {
    ...workflow,
    preview,
    automaticWorkflow: patch.automaticWorkflow ?? workflow.automaticWorkflow,
    materialEstimate: patch.materialEstimate ?? workflow.materialEstimate,
    previewParity: patch.previewParity ?? workflow.previewParity,
  };
}
