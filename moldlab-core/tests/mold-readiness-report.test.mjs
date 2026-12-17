import test from 'node:test'; import assert from 'node:assert/strict';
import { buildMoldReadinessReport } from '../src/analysis/mold-readiness-report.mjs';
const verts=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const triVerts=[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7];
const mesh={triVerts, numVert:()=>8, vertProperties:verts.flat(), position:i=>verts[i]};
test('readiness report returns consistent bounds, topology and recommendations',()=>{const r=buildMoldReadinessReport(mesh);assert.equal(r.schema,'pcp-mold-readiness-report/2');assert.equal(r.uniqueVertexCount,8);assert.ok(Math.abs(r.surfaceAreaMm2-6)<1e-9);assert.ok(r.boundingDiagonalMm>1.7&&r.boundingDiagonalMm<1.8);assert.ok(r.surfaceCentroidMm.every(v=>Math.abs(v-0.5)<1e-9));assert.equal(r.degenerateTriangleCount,0);assert.equal(r.boundsMm[0].size,1);assert.equal(r.boundsMm[1].size,1);assert.equal(r.boundsMm[2].size,1);assert.equal(r.topology.triangleCount,12);assert.ok(r.score>=0&&r.score<=100);assert.ok(Array.isArray(r.issues));assert.ok(r.recommendations.some(x=>x.includes('thickness')));});
test('invalid draft and wall options are rejected',()=>{assert.throws(()=>buildMoldReadinessReport(mesh,{minimumDraftDegrees:91}),RangeError);assert.throws(()=>buildMoldReadinessReport(mesh,{minWallMm:0}),RangeError);assert.throws(()=>buildMoldReadinessReport(mesh,{pullDirection:[0,0,0]}),RangeError);});
test('invalid mesh is rejected',()=>{assert.throws(()=>buildMoldReadinessReport(null),TypeError);});

test('surface diagnostics flag degenerate triangles',()=>{const bad={...mesh,triVerts:[...mesh.triVerts,0,0,0]};const r=buildMoldReadinessReport(bad);assert.equal(r.degenerateTriangleCount,1);assert.ok(r.issues.some(i=>i.code==='degenerate-triangles'));});
