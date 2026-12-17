import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { workflowContainsConfiguredHardware } from '../hardware-workflow-contract.mjs';

const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');

function previewFixture({ rearNeck = true, rearHinge = true, frontNeck = true, frontHinge = true, frontClip = true } = {}) {
  const front = [];
  const frontLoose = [];
  const rear = [];
  if (frontNeck) front.push({ accessoryRole: 'neck-front' });
  if (frontHinge) front.push({ accessoryRole: 'hinge' });
  if (frontClip) frontLoose.push({ accessoryRole: 'grapa-clip' });
  if (rearNeck) rear.push({ accessoryRole: 'neck-rear' });
  if (rearHinge) rear.push({ accessoryRole: 'hinge-rear' });
  return {
    automaticWorkflow: {
      previewReady: true,
      rearFace: { enabled: true },
      hardware: {
        types: ['cuello', 'bisagra', 'grapa'],
        components: [
          { type: 'cuello', role: 'neck-front', side: 'front' },
          { type: 'cuello', role: 'neck-rear', side: 'rear' },
          { type: 'bisagra', role: 'hinge', side: 'front' },
          { type: 'bisagra', role: 'hinge-rear', side: 'rear' },
        ],
      },
    },
    preview: { forma: { piezas: front }, hardwareAccessories: { front: frontLoose, rear } },
  };
}

test('a standalone threaded connector needs both neck halves but no hinge', () => {
  const configured = [{ tipo: 'cuello', dir: 90, connectorComplemento: 'none' }];
  assert.equal(workflowContainsConfiguredHardware(previewFixture(), configured), true);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ rearNeck: false }), configured), false);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ frontNeck: false }), configured), false);
});

test('a threaded connector requires both hinge knuckles only when hinge is selected', () => {
  const configured = [{ tipo: 'cuello', dir: 90, connectorComplemento: 'bisagra' }, { tipo: 'bisagra', dir: 270 }];
  assert.equal(workflowContainsConfiguredHardware(previewFixture(), configured), true);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ rearHinge: false }), configured), false);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ frontHinge: false }), configured), false);
});


test('connector companion selection is read from connectorComplemento and requires the matching fitted part', () => {
  const clipConnector = [{ tipo: 'cuello', dir: 90, connectorComplemento: 'grapa' }];
  assert.equal(workflowContainsConfiguredHardware(previewFixture(), clipConnector), true);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ frontClip: false }), clipConnector), false);
  const hingeConnector = [{ tipo: 'cuello', dir: 90, connectorComplemento: 'bisagra' }];
  assert.equal(workflowContainsConfiguredHardware(previewFixture(), hingeConnector), true);
  assert.equal(workflowContainsConfiguredHardware(previewFixture({ frontHinge: false }), hingeConnector), false);
});

test('the hardware button is bound directly and closure edits force a full rebuild', () => {
  assert.match(workspace, /Object\.entries\(accessoryButtonTypes\)\.forEach\(\(\[buttonId, type\]\) => \{[\s\S]*?\$\('thermoform-add-' \+ buttonId, root\)[\s\S]*?button\?\.addEventListener\('click'/);
  assert.match(workspace, /queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: \['cuello', 'bisagra'\]\.includes\(type\) \}\)/);
  assert.match(workspace, /if \(workflow && !workflowContainsConfiguredHardware\(workflow, accessories\)\)[\s\S]*?workflowStaleKind = 'geometry'/);
  assert.match(workspace, /if \(pairedClosure\)[\s\S]*?workflowStaleKind = 'geometry'[\s\S]*?hardwareRefreshQueued = true/);
  assert.match(workspace, /const queuedHardwareKind = hardwareRefreshQueued[\s\S]*?workflowStale = true;[\s\S]*?workflowStaleKind = queuedHardwareKind/);
  assert.match(workspace, /if \(!workflowContainsConfiguredHardware\(workflow, accessories\)\)[\s\S]*?complete-tooling/);
});
