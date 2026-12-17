import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../moldlab-core/src/geometry/manifold-runtime.mjs';
import { buildMoldStudioWorkspaceProject, resolveSlidingRearEntryGeometry } from '../../moldlab-core/src/advanced/mold-studio-workspace-230.mjs';
import { MOLD_STUDIO_PARAMETRIC_PROFILES } from '../mold-studio-workspace.mjs';

test('all twenty-four parametric mould and box presets generate valid Manifold solids', async () => {
  const runtime = await loadManifoldRuntime();
  for (const [id, profile] of Object.entries(MOLD_STUDIO_PARAMETRIC_PROFILES)) {
    const project = buildMoldStudioWorkspaceProject(runtime, { ...profile, name: profile.label });
    try {
      assert.ok(project.parts.length > 0, `${id} has no generated parts`);
      assert.ok(project.summary.triangles > 0, `${id} has no triangles`);
      assert.ok(project.summary.volumeMm3 > 0, `${id} has no volume`);
      assert.ok(project.reports.every((part) => part.status === 'NoError' && part.volumeMm3 > 0), `${id} contains an invalid solid`);
    } finally {
      project.dispose();
    }
  }
});

test('all five lid closures generate separate valid printable Manifold parts', async () => {
  const runtime = await loadManifoldRuntime();
  const base = { kind: 'silicone-box', widthMm: 120, depthMm: 90, heightMm: 35, wallMm: 3, baseMm: 3, clearanceMm: 0.35, lidThicknessMm: 3, includeLid: true, accessory: 'none' };
  const projects = new Map();
  try {
    for (const closureStyle of ['friction', 'snap-fit', 'screws', 'hinged', 'sliding']) {
      const project = buildMoldStudioWorkspaceProject(runtime, { ...base, closureStyle, name: closureStyle, closureScrewDiameterMm: 3.2 });
      projects.set(closureStyle, project);
      assert.ok(project.parts.length >= 2, `${closureStyle} must include body and lid`);
      assert.ok(project.reports.every((part) => part.status === 'NoError' && part.volumeMm3 > 0), `${closureStyle} contains invalid geometry`);
      assert.ok(project.parts.some((part) => /Tapa/.test(part.name)), `${closureStyle} has a lid part`);
    }
    assert.equal(projects.get('hinged').parts.length, 3, 'integrated hinge must be fused into body and lid, with only the pin separate');
    assert.deepEqual(projects.get('hinged').parts.map((part) => part.id), ['container-body', 'closure-hinge-pin', 'container-lid']);
    assert.equal(projects.get('sliding').parts.length, 2, 'sliding closure must include body and guided lid');
    const hingedBody = projects.get('hinged').parts.find((part) => part.id === 'container-body').solid;
    const hingedLid = projects.get('hinged').parts.find((part) => part.id === 'container-lid').solid;
    const hingedPin = projects.get('hinged').parts.find((part) => part.id === 'closure-hinge-pin').solid;
    for (const [label, left, right] of [['body/lid', hingedBody, hingedLid], ['body/pin', hingedBody, hingedPin], ['lid/pin', hingedLid, hingedPin]]) {
      const overlap = left.intersect(right);
      try { assert.ok(overlap.volume() < 1e-5, `integrated hinge ${label} must have clearance, not intersecting solids`); }
      finally { overlap.delete(); }
    }
    assert.ok(hingedBody.boundingBox().max[2] > base.heightMm, 'body must include its integrated hinge knuckles');
    assert.ok(hingedLid.boundingBox().max[2] > base.heightMm + base.lidThicknessMm, 'lid must include its integrated hinge knuckles');
    const slidingBody = projects.get('sliding').parts.find((part) => part.id === 'container-body').solid;
    const slidingLid = projects.get('sliding').parts.find((part) => part.id === 'container-lid').solid;
    const slidingOverlap = slidingBody.intersect(slidingLid);
    try { assert.ok(slidingOverlap.volume() < 1e-5, 'sliding lid runners must travel through the side channels without colliding'); }
    finally { slidingOverlap.delete(); }
    assert.ok(Math.abs(slidingLid.boundingBox().max[2] - base.heightMm) < 1e-5, 'sliding lid must finish flush with the body rim');
    assert.ok(Math.abs((slidingLid.boundingBox().max[1] - slidingLid.boundingBox().min[1]) - base.depthMm) < 1e-5, 'sliding lid panel must have the same outside length as the box');
    assert.ok(slidingLid.boundingBox().max[0] > base.widthMm / 2 - base.wallMm, 'sliding rails must extend into both side-wall tracks');
    assert.ok(projects.get('snap-fit').parts[0].solid.volume() < projects.get('friction').parts[0].solid.volume(), 'snap-fit body must contain retention reliefs');
    assert.ok(projects.get('screws').parts[1].solid.volume() < projects.get('friction').parts[1].solid.volume(), 'screw lid must contain clearance/counterbore holes');
    assert.ok(projects.get('hinged').parts.find((part) => part.id === 'closure-hinge-pin'), 'integrated hinge pin remains separately printable');
  } finally { for (const project of projects.values()) project.dispose(); }
});

test('hinged and sliding closures preserve mechanical clearances across small, standard and large box sizes', async () => {
  const runtime = await loadManifoldRuntime();
  const sizes = [
    { widthMm: 80, depthMm: 60, heightMm: 24, wallMm: 2.4, baseMm: 2.4, lidThicknessMm: 2.4, hingeLengthMm: 30, hingeDiameterMm: 7, hingePinDiameterMm: 2.5 },
    { widthMm: 120, depthMm: 90, heightMm: 35, wallMm: 3, baseMm: 3, lidThicknessMm: 3, hingeLengthMm: 42, hingeDiameterMm: 7, hingePinDiameterMm: 2.5 },
    { widthMm: 180, depthMm: 120, heightMm: 45, wallMm: 4, baseMm: 4, lidThicknessMm: 4, hingeLengthMm: 60, hingeDiameterMm: 9, hingePinDiameterMm: 3 },
  ];
  for (const dimensions of sizes) {
    for (const closureStyle of ['hinged', 'sliding']) {
      const project = buildMoldStudioWorkspaceProject(runtime, {
        kind: 'silicone-box', includeLid: true, closureStyle, accessory: 'none', ...dimensions,
      });
      try {
        const body = project.parts.find((part) => part.id === 'container-body').solid;
        const lid = project.parts.find((part) => part.id === 'container-lid').solid;
        const intersection = body.intersect(lid);
        try {
          assert.ok(intersection.volume() < 1e-5, `${closureStyle} ${dimensions.widthMm} mm: body and lid must not collide`);
        } finally { intersection.delete(); }
        if (closureStyle === 'hinged') {
          const pin = project.parts.find((part) => part.id === 'closure-hinge-pin').solid;
          for (const [label, left, right] of [['body/pin', body, pin], ['lid/pin', lid, pin]]) {
            const overlap = left.intersect(right);
            try { assert.ok(overlap.volume() < 1e-5, `${label} must preserve pin clearance at ${dimensions.widthMm} mm`); }
            finally { overlap.delete(); }
          }
          assert.ok(body.boundingBox().max[1] > dimensions.depthMm / 2, 'integrated body knuckles must extend behind the rear wall');
          assert.ok(lid.boundingBox().max[1] > dimensions.depthMm / 2, 'integrated lid knuckles must extend behind the rear wall');
        } else {
          const lidBounds = lid.boundingBox();
          assert.ok(Math.abs(lidBounds.max[2] - dimensions.heightMm) < 1e-5, 'sliding lid must be flush with the body rim');
          assert.ok(Math.abs((lidBounds.max[1] - lidBounds.min[1]) - dimensions.depthMm) < 1e-5, 'sliding lid must span the complete outside depth of the box');
          assert.ok(lidBounds.max[0] > dimensions.widthMm / 2 - dimensions.wallMm, 'sliding runners must enter both side tracks');
        }
      } finally { project.dispose(); }
    }
  }
});

test('sliding rear entries clear the complete runner envelope while retaining a structural corner web', () => {
  for (const dimensions of [
    { width: 140, wall: 2.6, runnerOuter: 68.346, clearance: 0.3 },
    { width: 180, wall: 3, runnerOuter: 88.13, clearance: 0.35 },
    { width: 80, wall: 2.4, runnerOuter: 38.454, clearance: 0.3 },
  ]) {
    const entry = resolveSlidingRearEntryGeometry(dimensions);
    assert.ok(entry.clearanceMm >= 0.9 - 1e-6, 'rear corner relief must leave at least 0.9 mm beyond the runner');
    assert.ok(entry.remainingCornerWebMm >= 0.55 - 1e-6, 'rear entry must retain the minimum structural corner web');
    assert.ok(entry.halfWidthMm > entry.runnerOuterMm, 'rear opening must be wider than the complete runner envelope');
  }
  assert.throws(() => resolveSlidingRearEntryGeometry({ width: 80, wall: 1, runnerOuter: 39.4, clearance: 0.8 }), /holgura suficiente/, 'un undersized wall must fail clearly instead of generating an obstructed lid');
});

test('sliding lids enter from the rear without striking corner tabs, side tracks or full-height dividers', async () => {
  const runtime = await loadManifoldRuntime();
  const slidingProfiles = Object.entries(MOLD_STUDIO_PARAMETRIC_PROFILES).filter(([, profile]) => profile.closureStyle === 'sliding');
  assert.ok(slidingProfiles.length >= 2, 'the regression set must include both divided trays and open boxes');
  for (const [id, profile] of slidingProfiles) {
    const project = buildMoldStudioWorkspaceProject(runtime, { ...profile, name: profile.label });
    try {
      const body = project.parts.find((part) => part.id === 'container-body').solid;
      const lid = project.parts.find((part) => part.id === 'container-lid').solid;
      const bodyBounds = body.boundingBox();
      const lidBounds = lid.boundingBox();
      const entry = project.analysis.slidingTrack;
      assert.ok(entry, `${id}: generated sliding track must expose its mechanical entry audit`);
      assert.ok(Math.abs(entry.lidPanelLengthMm - Number(profile.depthMm ?? profile.depth ?? project.dimensions.depthMm)) < 1e-5, `${id}: lid panel length must equal the box outside length`);
      assert.ok(entry.runnerTrackLengthMm < entry.lidPanelLengthMm, `${id}: guide runners must remain shorter than the full-length lid panel`);
      assert.ok(Math.abs((lidBounds.max[1] - lidBounds.min[1]) - Number(profile.depthMm ?? profile.depth ?? project.dimensions.depthMm)) < 1e-5, `${id}: actual lid solid must cover the entire box length`);
      assert.ok(entry.rearEntryClearanceMm >= 0.9 - 1e-6, `${id}: rear corner tab must be relieved at least 0.9 mm beyond the runner`);
      assert.ok(entry.remainingRearCornerWebMm >= 0.55 - 1e-6, `${id}: rear corner must retain a structural web`);
      const startOffsetY = bodyBounds.max[1] - lidBounds.min[1] + 1;
      for (let step = 0; step <= 64; step += 1) {
        const offsetY = startOffsetY * (1 - step / 64);
        const movingLid = lid.translate([0, offsetY, 0]);
        const overlap = body.intersect(movingLid);
        try {
          assert.equal(overlap.status(), 'NoError', `${id}: insertion intersection must remain valid at step ${step}/24`);
          assert.ok(overlap.isEmpty() || overlap.volume() < 0.001,
            `${id}: lid must slide through the complete rear entry at step ${step}/64; collision volume ${overlap.volume()} at Y=${offsetY}`);
        } finally {
          overlap.delete();
          movingLid.delete();
        }
      }
    } finally {
      project.dispose();
    }
  }
});
