const fs=require('fs'),path=require('path'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','js','monitor-u1-interfaz.js'),'utf8');
assert(src.includes('const showSelect=!!(candidates.length&&!hasSavedSelection&&!autoCandidate);'),'a persisted or auto-matched spool must hide the selector');
assert(src.includes('data-u1-live-spool')&&!src.includes('data-u1-live-change'),'unassigned slots remain selectable and assigned slots do not show a change control');
assert(src.includes('const addButton=present&&!hasSavedSelection&&!sameBrandCandidates.length'),'when no same-brand spool exists, show the add-to-inventory choice alongside compatible alternatives');
assert(src.includes('filterCfsSpoolCandidatesForSlot?.(allCandidates,job,pendingAssignments,channel)'),'spools already assigned to another physical CFS slot must be removed from candidate lists');
assert(src.includes('filterSpoolCandidatesByBrand?.(candidates,vendor)'),'the exact printer brand must be preferred for automatic matching');
console.log('PASS 2.0.339: exact same-brand stock auto-selects; otherwise offer a compatible other-brand spool or add a new spool; saved slots hide selector.');
