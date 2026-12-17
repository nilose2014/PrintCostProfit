import test from 'node:test';import assert from 'node:assert/strict';import {estimateMaterialMass,estimatePrintTime} from '../src/analysis/geometry-analysis.mjs';
test('mass estimation converts mm3 to cm3',()=>assert.equal(estimateMaterialMass(10000,1.2),12));
test('print time estimate validates inputs and reports assumptions',()=>{const t=estimatePrintTime({volumeMm3:4800,printerFlowMm3PerSecond:8,setupMinutes:2});assert.equal(t.minutes,12);assert.ok(t.accuracy.includes('rough'));assert.throws(()=>estimatePrintTime({volumeMm3:10,printerFlowMm3PerSecond:0}))});
