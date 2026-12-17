'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const monitor = read('js/monitor-u1-interfaz.js');
const inventory = read('js/calculo-costes-y-presupuestos.js');
const alerts = read('js/centro-avisos.js');
const main = read('desktop/electron/main.cjs');
const nativeSound = read('desktop/electron/printer-event-sound.cjs');
const html = read('Print_Cost_Profit.html');
const translations = read('js/traducciones.js');

// A completed print is the only path that applies a spool deduction.
const completeStart = monitor.indexOf('function u1CompleteJob(file,identity={}){');
const completeEnd = monitor.indexOf('\nfunction u1RetryPendingCompletedDeduction', completeStart);
assert.ok(completeStart >= 0 && completeEnd > completeStart, 'u1CompleteJob exists');
const complete = monitor.slice(completeStart, completeEnd);
assert.match(complete, /if\(!job\|\|job\.file!==file\|\|job\.deducted\)return/);
assert.match(complete, /job\.completedAt=new Date\(\)\.toISOString\(\)/);
assert.match(complete, /if\(shortages\.length\)[\s\S]*?return;/, 'shortages abort the entire deduction');
assert.ok(complete.indexOf('if(shortages.length)') < complete.indexOf('u1SaveSpools(spools)'), 'no inventory is saved before all spool shortages pass');
assert.match(complete, /job\.deductionState='prepared'/);
assert.match(complete, /job\.deductionState='applied'/);
assert.match(complete, /u1PublishCompletionNotice\(job\)/, 'deduction success refreshes completion notice');

// A blocked completed job can be retried after stock or assignments are corrected.
assert.match(monitor, /function u1RetryPendingCompletedDeduction\(force=false,expectedFile=''\)/);
const retryStart = monitor.indexOf('function u1RetryPendingCompletedDeduction(');
const retryEnd = monitor.indexOf('\nfunction u1FinalizeAccountingMoves', retryStart);
const retry = monitor.slice(retryStart, retryEnd);
assert.match(retry, /!job\.completedAt\|\|job\.deducted\|\|job\.cancelledAt/);
assert.match(retry, /now-last<20000/);
assert.match(retry, /u1CompleteJob\(job\.file\)/);
assert.match(monitor, /pcp-spools-updated',[\s\S]*?u1RetryPendingCompletedDeduction\(true/);
assert.match(monitor, /u1RetryPendingCompletedDeduction\(false,fn\|\|lastU1File\)/);
assert.match(inventory, /data-spool-remaining[\s\S]*?pcp-spools-updated/);
assert.match(inventory, /data-spool-unit-remaining[\s\S]*?pcp-spools-updated/);
assert.match(monitor, /u1RetryPendingCompletedDeduction\(true,job\.file\)/);

// The async G-code reader cannot erase completion/deduction state of the same print session.
assert.match(monitor, /trackedJobIdAtRead/);
assert.match(monitor, /sameCurrentSession=!!\(old&&old\.file===fn/);
assert.match(monitor, /completedAt:sameCurrentSession\?old\.completedAt:\(isAlreadyComplete\?new Date\(\)\.toISOString\(\):undefined\)/);
assert.match(monitor, /deductionResultSpools:sameCurrentSession\?old\.deductionResultSpools:undefined/);
assert.match(monitor, /if\(job\.completedAt&&!job\.deducted&&!job\.cancelledAt\)\{job\.deductionRetryAt=Date\.now\(\);u1WriteActive\(job,true\);u1CompleteJob\(fn\)/);

// Cancelled/failed prints retain partial accounting but do not enter u1CompleteJob.
const trackStart = monitor.indexOf('function u1TrackJob(state,file,identity={}){');
const trackEnd = monitor.indexOf('\nfunction u1ShowCostDialog', trackStart);
const track = monitor.slice(trackStart, trackEnd);
assert.match(track, /const cancelled=\['cancelled','canceled'\]/);
assert.match(track, /printerEventAlert\?\.\('cancelled'/);
assert.match(track, /activeJob\.cancelledAt=activeJob\.cancelledAt\|\|new Date\(\)\.toISOString\(\)/);
const cancelledStart = track.indexOf('if(cancelled){');
const completedStart = track.indexOf('if(completed){', cancelledStart);
assert.ok(cancelledStart >= 0 && completedStart > cancelledStart);
assert.ok(!track.slice(cancelledStart, completedStart).includes('u1CompleteJob('), 'cancelled print must not deduct filament');

// Native Windows event sound waits for the actual process result and has a fallback.
assert.match(main, /ipcMain\.handle\('pcp-printer-event:sound',[\s\S]*?await execFileAsync\('powershell\.exe'/);
assert.match(main, /System\.Media\.SoundPlayer/);
assert.match(main, /Console\]::Beep/);
assert.match(main, /\.PlaySync\(\)/);
assert.match(main, /fs\.promises\.writeFile\(soundPath,wav\)/);
assert.match(nativeSound, /wav\.write\('RIFF'/);
assert.match(main, /createPrinterEventWav\(key\)/);
assert.match(main, /PRINTER_EVENT_SOUND_PATTERNS\[key\]/);
assert.match(nativeSound, /cancelled: Object\.freeze\(\[\{ hz: 880, ms: 380 \}, \{ hz: 587, ms: 560 \}\]\)/);
assert.match(nativeSound, /PEAK_AMPLITUDE = 0\.995/);
assert.match(nativeSound, /REPEATS = 3/);
assert.match(nativeSound, /SATURATION_DRIVE = 6\.0/);
assert.match(nativeSound, /speakerRichTone \* PEAK_AMPLITUDE/);
assert.match(main, /fallbackTones,\.\.\.fallbackTones,\.\.\.fallbackTones/);
assert.match(alerts, /async function playPrinterEventSound\(eventKey\)/);
assert.match(alerts, /if\(settings\[soundKey\]\)\{[\s\S]*?return playPrinterEventSound\(eventKey\)\.then/);
assert.match(monitor, /playback\.then\(played=>\{if\(played===true\)job\.completionSoundSent=true/);
assert.match(alerts, /await window\.PCP_DESKTOP_NOTIFY\.sound\(eventKey\)/);
assert.match(alerts, /AudioContext/);
assert.match(alerts, /cancelled:\[\[880,\.42\],\[587,\.60\]\]/);
assert.match(alerts, /repeats=3/);
assert.match(alerts, /osc\.type='square'/);
assert.match(alerts, /exponentialRampToValueAtTime\(\.96,start\+\.018\)/);
assert.match(alerts, /createDynamicsCompressor/);
assert.match(alerts, /eventCancelledNotify:true,eventCancelledSound:true/);
assert.match(alerts, /eventCancelledNotify:!!\$\('pcpEventCancelledNotify'\)\?\.checked/);
assert.match(alerts, /pcpEventCancelledSound:settings\.eventCancelledSound/);
assert.match(html, /id="pcpEventCancelledNotify"/);
assert.match(html, /id="pcpEventCancelledSound"/);

// New UI strings are translated for the seven secondary languages.
for (const key of [
  'Windows: impresión cancelada',
  'Sonido: impresión cancelada',
  'Impresión cancelada',
  'La impresora {printer} ha cancelado la impresión: {detail}',
  'Descuento pendiente: revisa las asignaciones o el stock'
]) assert.ok(translations.includes(JSON.stringify(key)), `translation exists: ${key}`);
assert.match(translations, /PCP 2\.0\.493/);

// Version metadata and cache-busting agree.
const currentVersion = JSON.parse(read('package.json')).version;
assert.equal(fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim(), currentVersion);
assert.equal(fs.readFileSync(path.join(root, 'BUILD_ID'), 'utf8').trim(), currentVersion);
assert.equal(JSON.parse(read('package-lock.json')).version, currentVersion);
assert.match(main, new RegExp(`PUBLIC_VERSION = '${currentVersion.replaceAll('.', '\\.')}'`));
assert.ok(html.includes(`pcpHeaderVersion\">v${currentVersion}`));
assert.match(html, new RegExp(`pcp-version-footer[\\s\\S]*?${currentVersion.replaceAll('.', '\\.')}`));
assert.match(html, /[?&]b=202612\d{2}-\d{3}/);

console.log('PASS: monitor stock deduction retry, G-code session preservation, sound events, cancellation settings, translations and version sync');
