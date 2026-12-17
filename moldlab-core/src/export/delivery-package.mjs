import { exportBinaryStl, inspectMesh } from './mesh-export.mjs';
import { exportMouldSet3mf } from './three-mf.mjs';
import { createZipArchive } from './zip-archive.mjs';

function formatMm(value) { return `${Number(value).toFixed(2).replace(/\.00$/, '')} mm`; }

function fabricationGuide(project, mouldSet, readiness, meshChecks) {
  const tooling = { wall: 8, base: 8, clearance: 0.25, alignmentPins: true, pinDiameter: 4, pinHeight: 6, fastenersEnabled: true, screwDiameter: 3, screwPitch: 0.5, screwThreadDepth: 0.32, screwThreadClearance: 0.08, screwBossDiameter: 6, screwBossHeight: 5, ...project.tooling };
  const pins = mouldSet.metadata.alignmentPins.length;
  const bosses = mouldSet.metadata.screwBosses.length;
  return `# PCP MoldLab — fabrication pack\n\n` +
    `Project: ${project.name}\n\n` +
    `## Included files\n\n` +
    `- Mould-set.3mf: positive and negative tooling halves as separate objects.\n` +
    `- Positive-former.stl: positive former, with backing plate${tooling.alignmentPinMode === 'integrated' || (tooling.alignmentPinMode == null && tooling.alignmentPins !== false) ? ', integrated registration pins' : ''} and threaded bosses.\n` +
    `- Negative-cavity.stl: female cavity block with clearance, registration holes and screw access.\n` +
    (mouldSet.loosePinsSolid ? `- Registration-pins.stl: ${mouldSet.metadata.loosePins.count} separate pins for both mould halves.\n` : '') +
    `- project.json: editable source dimensions and regions.\n` +
    `- generation-report.json: geometry summary and validation output.\n\n` +
    `## Design dimensions\n\n` +
    `- Base artwork: ${formatMm(project.plate.width)} × ${formatMm(project.plate.depth)}.\n` +
    `- Artwork thickness: ${formatMm(project.plate.thickness)}.\n` +
    `- Mould flange: ${formatMm(tooling.wall)}.\n` +
    `- Backing/base thickness: ${formatMm(tooling.base)}.\n` +
    `- Designed release clearance: ${formatMm(tooling.clearance)} (radial 2D offset used for the cavity).\n` +
    `- Registration features: ${pins} pin(s), mode ${mouldSet.metadata.alignmentPinMode ?? 'integrated'}, diameter ${formatMm(mouldSet.metadata.loosePins?.diameterMm ?? tooling.pinDiameter)}, engagement ${formatMm(mouldSet.metadata.loosePins?.lengthMm ?? tooling.pinHeight)}.\n` +
    `- Threaded bosses: ${bosses}; nominal screw ${formatMm(tooling.screwDiameter)}, pitch ${formatMm(tooling.screwPitch)}, thread depth ${formatMm(tooling.screwThreadDepth)}, radial thread clearance ${formatMm(tooling.screwThreadClearance)}.\n\n` +
    `## Slicer setup\n\n` +
    `1. Import the 3MF and confirm that both mould halves are separate objects${mouldSet.loosePinsSolid ? ' and the registration-pin group is a third object' : ''}.\n` +
    `2. Keep the supplied placement initially; both STL files are also provided separately if you prefer to arrange the halves manually.\n` +
    `3. The flat backing/base face is intended to sit on the build plate (Z minimum). Inspect orientation and supports in your slicer before printing.\n` +
    `4. Choose a material suitable for the intended forming temperature and pressure. Material suitability is not inferred by this geometry engine.\n` +
    `5. Check the screw and alignment-pin fit with a small test piece before printing the complete mould.\n\n` +
    `## Important fit note\n\n` +
    `The ${formatMm(tooling.clearance)} clearance is a geometric starting value, not a guaranteed fit for every printer, material or process. ` +
    `Calibrate it with a coupon and adjust the project before production. Threaded features are modelled geometry; verify the selected fastener against the generated thread.\n\n` +
    `## Geometry checks\n\n` +
    `- Manufacturing readiness: ${readiness.ok ? 'PASS' : 'FAIL'}.\n` +
    `- Positive former: ${mouldSet.male.summary.status}; ${mouldSet.male.summary.triangles.toLocaleString('en-US')} triangles; watertight: ${meshChecks.male.watertight}.\n` +
    `- Negative cavity: ${mouldSet.female.summary.status}; ${mouldSet.female.summary.triangles.toLocaleString('en-US')} triangles; watertight: ${meshChecks.female.watertight}.\n` +
    `- Regions: ${project.regions.length}; print mode: ${project.printMode}; configured channels: ${project.channelCount}.\n\n` +
    `This pack contains geometry and design data. It does not contain a validated machine profile or guarantee a successful thermoforming cycle.\n`;
}

/** Build one ZIP containing the 3MF, individual STL parts, editable project and reports. */
export function createMouldDeliveryPackage({ project, mouldSet, readiness, title } = {}) {
  if (!project || !mouldSet?.male?.solid || !mouldSet?.female?.solid) {
    throw new TypeError('A source project and a complete positive/negative mould set are required.');
  }
  const checks = readiness ?? { ok: true, errors: [], warnings: [] };
  if (checks.ok === false) {
    const error = new Error('Manufacturing checks failed; the delivery package was not created.');
    error.code = 'MANUFACTURING_READINESS_FAILED';
    error.details = checks.errors ?? [];
    throw error;
  }
  const meshChecks = { male: inspectMesh(mouldSet.male.solid), female: inspectMesh(mouldSet.female.solid) };
  const report = {
    title: title ?? project.name,
    generatedBy: 'PCP MoldLab Independent Engine 0.2.0',
    units: 'mm',
    readiness: checks,
    mould: mouldSet.metadata,
    male: mouldSet.male.summary,
    female: mouldSet.female.summary,
    meshChecks,
  };
  return createZipArchive({
    'Mould-set.3mf': exportMouldSet3mf(mouldSet, { title: title ?? project.name }),
    'Positive-former.stl': exportBinaryStl(mouldSet.male.solid, { header: 'PCP MoldLab Positive Former' }),
    'Negative-cavity.stl': exportBinaryStl(mouldSet.female.solid, { header: 'PCP MoldLab Negative Cavity' }),
    ...(mouldSet.loosePinsSolid ? { 'Registration-pins.stl': exportBinaryStl(mouldSet.loosePinsSolid, { header: 'PCP MoldLab Separate Registration Pins' }) } : {}),
    'project.json': JSON.stringify(project, null, 2),
    'generation-report.json': JSON.stringify(report, null, 2),
    'FABRICATION-GUIDE.md': fabricationGuide(project, mouldSet, checks, meshChecks),
  });
}
