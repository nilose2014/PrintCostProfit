/**
 * Validate that a deferred MoldLab preview contains every configured accessory.
 * A threaded neck always needs front and rear halves. A hinge is required
 * only when the connector's explicit closure selection is `bisagra`; a clip
 * selection requires the clip geometry instead.
 */
export function workflowContainsConfiguredHardware(result, configured = []) {
  if (!Array.isArray(configured) || configured.length === 0) return true;
  const hardware = result?.automaticWorkflow?.hardware;
  if (!hardware) return false;
  const types = new Set(Array.isArray(hardware.types) ? hardware.types.map(String) : []);
  const front = [
    ...(result?.preview?.forma?.piezas ?? []),
    ...(result?.preview?.hardwareAccessories?.front ?? []),
  ];
  const rear = [
    ...(result?.preview?.posterior?.piezas ?? []),
    ...(result?.preview?.hardwareAccessories?.rear ?? []),
  ];
  for (const accessory of configured) {
    const type = String(accessory?.tipo ?? '');
    if (!types.has(type)) return false;
    if (type === 'cuello') {
      const frontNeck = front.some((part) => part.accessoryRole === 'neck-front');
      // Once tooling is complete, the rear threaded half is fused into the rear
      // frame body and is reported as integratedHardware rather than a loose mesh.
      const rearNeck = rear.some((part) => part.accessoryRole === 'neck-rear'
        || part.integratedHardware?.some((item) => item.accessoryRole === 'neck-rear'));
      const closure = String(accessory.connectorComplemento || 'none');
      const frontHinge = front.some((part) => part.accessoryRole === 'hinge');
      const rearHinge = rear.some((part) => part.accessoryRole === 'hinge-rear');
      const hasClip = front.some((part) => part.accessoryRole === 'grapa-clip')
        || rear.some((part) => part.accessoryRole === 'grapa-clip');
      if (result?.automaticWorkflow?.rearFace?.enabled !== true || !frontNeck || !rearNeck) return false;
      if (closure === 'bisagra' && (!frontHinge || !rearHinge)) return false;
      if (closure === 'grapa' && !hasClip) return false;
    } else if (type === 'bisagra') {
      const frontHinge = front.some((part) => part.accessoryRole === 'hinge');
      const rearHinge = rear.some((part) => part.accessoryRole === 'hinge-rear');
      if (!frontHinge || !rearHinge) return false;
    }
  }
  return true;
}
