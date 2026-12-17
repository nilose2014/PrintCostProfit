const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('js/monitor-u1-interfaz.js', 'utf8');

// A completed job with the same filename must not be treated as the live session.
const guard = source.match(/const sameLiveSession=([^;]+);/);
assert.ok(guard, 'sameLiveSession guard exists');
const isSameLiveSession = new Function('old', 'sameCurrentSession', `return !!(${guard[1]});`);
const completed = { file: 'piece.gcode', deducted: false, completedAt: '2026-12-01T10:00:00Z', startedAt: '2026-12-01T09:00:00Z' };
const live = { file: 'piece.gcode', deducted: false, startedAt: '2026-12-01T10:30:00Z' };
assert.equal(isSameLiveSession(completed, true), false, 'completed same-file job must not reuse session identity');
assert.equal(isSameLiveSession(live, true), true, 'unfinished same-file session may retain identity');
assert.equal(isSameLiveSession({...live, deducted: true}, true), false, 'deducted job cannot retain identity');

// Prior completed entries must not trigger a filename-only repeat confirmation.
assert.ok(source.includes('Los trabajos repetidos se distinguen por startedAt dentro de jobKey'), 'new exact-job identity rationale present');
assert.ok(!source.includes('priorCompleted=moves.filter'), 'filename-only priorCompleted confirmation removed');
assert.ok(source.includes("job.startedAt+'|printer:'"), 'accounting key includes session timestamp and printer');
console.log('monitor print-job identity: 6/6 checks passed');
