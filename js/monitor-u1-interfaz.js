
(function(){'use strict';const $=id=>document.getElementById(id);
 // Electron puede ejecutar el renderer sin el diálogo global alert. Mantener una salida segura
 // para que una notificación nunca interrumpa el sondeo de la impresora.
 function alert(message){const text=String(message??'');try{if(typeof window.alert==='function'){window.alert(text);return;}}catch(e){}try{const note=$('u1-error');if(note)note.textContent=text;else console.warn('[PCP Monitor]',text);}catch(e){console.warn('[PCP Monitor]',text)}}
 let minimized=false;
let u1ManualRefreshProgressObserver=null;
let u1ManualRefreshHideTimer=0;
function u1RenderRefreshProgress({active=true,phase='scan',current=0,total=0,ip='',detail='',error=false}={}){
 const panel=$('u1-refresh-status'),label=$('u1-refresh-label'),count=$('u1-refresh-count'),bar=$('u1-refresh-bar'),track=$('u1-refresh-track'),note=$('u1-refresh-detail');
 if(!panel||!label||!count||!bar||!track||!note)return;
 track.setAttribute('aria-label',window.PCP_I18N?.t('Progreso de actualización')||'Progreso de actualización');
 clearTimeout(u1ManualRefreshHideTimer);
 panel.hidden=false;panel.classList.toggle('is-done',phase==='done');panel.classList.toggle('is-error',!!error);panel.setAttribute('aria-busy',String(!!active));
 const text=phase==='scan'?'Actualizando lista de impresoras…':phase==='selected'?'Consultando impresora seleccionada…':phase==='printer'?'Consultando impresoras…':phase==='done'?'Actualización completada':phase==='error'?'No se pudo completar la actualización':'Preparando actualización…';
 label.textContent=window.PCP_I18N?.t(text)||text;
 const safeTotal=Math.max(0,Number(total)||0),safeCurrent=Math.max(0,Math.min(safeTotal,Number(current)||0));
 count.textContent=safeTotal?`${safeCurrent}/${safeTotal}`:(active?'…':'0/0');
 const pct=phase==='done'?100:(safeTotal?Math.round(safeCurrent/safeTotal*100):0);
 track.setAttribute('aria-valuenow',String(pct));bar.classList.toggle('is-indeterminate',!!active&&phase==='scan');bar.style.width=bar.classList.contains('is-indeterminate')?'38%':pct+'%';
 const alias=ip?(u1BackgroundAlias(ip)||ip):'';
 const detailText=detail|| (phase==='scan'?(window.PCP_I18N?.t('Buscando las impresoras guardadas y actualizando la lista…')||'Buscando las impresoras guardadas y actualizando la lista…'):phase==='selected'?(alias||'') :phase==='done'?(window.PCP_I18N?.t('Todas las impresoras configuradas han respondido a la consulta.')||'Todas las impresoras configuradas han respondido a la consulta.'):phase==='error'?(window.PCP_I18N?.t('Revisa la conexión con el puente local y las impresoras.')||'Revisa la conexión con el puente local y las impresoras.'):(alias||(window.PCP_I18N?.t('Preparando consultas de impresoras secundarias…')||'Preparando consultas de impresoras secundarias…')));
 note.textContent=detailText;
 if(!active)u1ManualRefreshHideTimer=setTimeout(()=>{if(!panel.classList.contains('is-error'))panel.hidden=true;},2200);
}

// Keep monitor outside tab panes: some app navigation hides/rebuilds the active section.
function pinPanelToBody(){const panel=document.getElementById('u1-monitor-panel');if(panel&&panel.parentElement!==document.body){document.body.appendChild(panel);}}
pinPanelToBody();window.addEventListener('DOMContentLoaded',pinPanelToBody);setTimeout(pinPanelToBody,0);
const u1Observer=new MutationObserver(()=>{if(!document.getElementById('u1-monitor-panel')){return;}pinPanelToBody();});u1Observer.observe(document.documentElement,{childList:true,subtree:true});
function duration(n){if(!Number.isFinite(n)||n<0)return '—';return Math.floor(n/3600)+' h '+String(Math.floor(n%3600/60)).padStart(2,'0')+' min'}
function u1AgeLabel(value){const stamp=Date.parse(value||'');if(!Number.isFinite(stamp)||stamp>Date.now()+60000)return 'fecha de estado desconocida';const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds<60?'hace '+seconds+' s':seconds<3600?'hace '+Math.floor(seconds/60)+' min':'hace '+Math.floor(seconds/3600)+' h '+String(Math.floor(seconds%3600/60)).padStart(2,'0')+' min'}
let u1MetadataFile='';let u1GcodeReadDone='';let u1GcodeReadInFlight='';let u1GcodeRetryAfter=0;let u1BambuJobToken='';let u1PollBusy=false;let u1PollRequested=false;let u1PollForceRequested=false;let u1PollController=null;let u1PollWaiters=[];const u1GcodeJobs=new Map();let u1GcodeReadGeneration=0;let u1PollGeneration=0;
// v1.409: cerrar registros provisionales antiguos al confirmar otro archivo activo en la U1.
let lastU1State='', lastU1File='', u1LastProgress=0;
function u1RefreshMonitorTitle(ipHint){
 const title=$('u1-monitor-title');if(!title)return;
 let ip=String(ipHint||'').trim();
 if(!ip){const sel=$('pcpU1PrinterSelect');ip=String((sel&&sel.value)||localStorage.getItem('pcp_u1_manual_ip_v180')||localStorage.getItem('pcp_u1_manual_ip_v178')||localStorage.getItem('pcp_u1_manual_ip')||'').trim();}
 let aliases={};try{aliases=JSON.parse(localStorage.getItem('pcp_u1_printer_aliases')||'{}')}catch(_){}
 const alias=ip&&typeof aliases[ip]==='string'?aliases[ip].trim():'';
 const selected=$('pcpU1PrinterSelect'),selectedOption=selected&&selected.selectedOptions&&selected.selectedOptions[0];
 const model=selectedOption&&selectedOption.dataset?String(selectedOption.dataset.model||'').trim():'';
 title.textContent=(alias||model||'Snapmaker U1')+' · MONITOR';
 title.title=ip?(window.PCP_I18N?.format('Impresora seleccionada · {ip}',{ip})||('Impresora seleccionada · '+ip)):(window.PCP_I18N?.t('Impresora seleccionada')||'Impresora seleccionada');
}
u1RefreshMonitorTitle();
window.addEventListener('storage',function(e){if(!e.key||e.key==='pcp_u1_printer_aliases'||e.key.indexOf('pcp_u1_manual_ip')===0)u1RefreshMonitorTitle();});
window.addEventListener('pcp-u1-printer-changed',function(e){u1RefreshMonitorTitle(e.detail&&e.detail.ip);});
function u1CancelGcodeJob(jobId){
 const id=String(jobId||'').trim();if(!/^[a-f0-9]{32}$/i.test(id))return;
 const apiBase=String(($('pcpPrinterUrl')&&$('pcpPrinterUrl').value)||'http://127.0.0.1:8700').trim().replace(/\/+$/,'')||'http://127.0.0.1:8700';
 (window.PCP_PRINTER_DIRECT?window.PCP_PRINTER_DIRECT.fetch(apiBase+'/api/u1/filaments/cancel?id='+encodeURIComponent(id)+'&t='+Date.now()):fetch(apiBase+'/api/u1/filaments/cancel?id='+encodeURIComponent(id)+'&t='+Date.now(),{cache:'no-store',keepalive:true})).catch(()=>{});
}
function u1CancelActiveGcodeRead(){
 for(const [generation,jobId] of u1GcodeJobs){u1GcodeJobs.delete(generation);u1CancelGcodeJob(jobId);}
}
window.addEventListener('pcp-u1-printer-changed',function(e){
  u1CancelActiveGcodeRead();
  // Cancelar el sondeo anterior antes de invalidar su generación.
  if(u1PollController){try{u1PollController.abort()}catch(e){}u1PollController=null;}
 u1GcodeReadGeneration++;u1PollGeneration++;
 lastU1State='';lastU1File='';u1MetadataFile='';u1GcodeReadDone='';u1GcodeReadInFlight='';u1GcodeRetryAfter=0;u1BambuJobToken='';u1LastProgress=0;
 const active=u1ReadActive();
 // Mostrar inmediatamente el trabajo guardado para la impresora seleccionada.
 if(active)u1RenderConsumption(active);
 else{
  const rows=$('u1-consumption-rows');if(rows)rows.innerHTML='<tr><td colspan="3">'+(window.PCP_I18N?.t('Sin datos de consumo para esta impresora.')||'Sin datos de consumo para esta impresora.')+'</td></tr>';
  const summary=$('u1-consumption-summary');if(summary)summary.textContent=window.PCP_I18N?.t('No hay un trabajo guardado para esta impresora.')||'No hay un trabajo guardado para esta impresora.';
  const total=$('u1-consumption-total');if(total)total.textContent=window.PCP_I18N?.t('Total previsto: —')||'Total previsto: —';
 }
 // Mantener la identidad original del trabajo; cambiar de impresora no debe reasignarlo.
 if(active&&!active.printerName){active.printerName=u1ResolvePrinterAlias();try{u1WriteActive(active)}catch(e){}}
 ['u1-state','u1-file','u1-progress','u1-layers','u1-duration','u1-filament'].forEach(id=>{const node=$(id);if(node)node.textContent='—'});
 const conn=$('u1-connection');if(conn)conn.textContent=window.PCP_I18N?.t('La impresora cambió. Esperando el estado actualizado.')||'La impresora cambió. Esperando el estado actualizado.';
 const dot=$('u1-dot');if(dot)dot.className='u1-dot warn';
 const rows=$('u1-consumption-rows');if(rows)rows.innerHTML='<tr><td colspan="3">'+(window.PCP_I18N?.t('Consultando el consumo de la impresora seleccionada…')||'Consultando el consumo de la impresora seleccionada…')+'</td></tr>';
 const summary=$('u1-consumption-summary');if(summary)summary.textContent=window.PCP_I18N?.t('Esperando datos de la nueva impresora.')||'Esperando datos de la nueva impresora.';
 const total=$('u1-consumption-total');if(total)total.textContent=window.PCP_I18N?.t('Total previsto: —')||'Total previsto: —';
 u1SetNote(window.PCP_I18N?.t('La impresora cambió. Esperando el estado actualizado.')||'La impresora cambió. Esperando el estado actualizado.');
 // Mientras el puente configura la nueva IP no se consulta /status, porque
 // ese endpoint todavía podría devolver datos de la impresora anterior.
 if(e&&e.detail&&e.detail.pending)return;
 if(e&&e.detail&&e.detail.failed){const error=$('u1-error');if(error)error.textContent=String(e.detail.error||'No se pudo configurar la impresora seleccionada.');return;}
 setTimeout(poll,150);
});
async function u1LoadPrinterGcode(file,runtime={}){const runtimeState=String(runtime?.state||'').toLowerCase(),runtimeSeconds=Math.max(0,Number(runtime?.actualSeconds)||0),sourceFile=String(file||'').trim().replace(/\\/g,'/'),fn=sourceFile.split('/').pop();if(!fn)return;const printerIp=u1SelectedPrinterIp();const trackedAtRead=u1ReadActive(),trackedJobIdAtRead=trackedAtRead&&trackedAtRead.file===fn?String(trackedAtRead.id||''):'';const readStartedAt=Date.now();const identity=printerIp+'|'+sourceFile.toLowerCase();if(identity===u1GcodeReadDone||identity===u1GcodeReadInFlight)return;if(identity===u1MetadataFile&&Date.now()<u1GcodeRetryAfter)return;const readGeneration=++u1GcodeReadGeneration;const isCurrentRead=()=>readGeneration===u1GcodeReadGeneration&&printerIp===u1SelectedPrinterIp();u1MetadataFile=identity;u1GcodeReadInFlight=identity;u1UpdateSendCalculateButton();const src=document.getElementById('u1-source-file');if(src)src.textContent=window.PCP_I18N.format('Fuente: leyendo G-code activo de {printer}: {file}',{printer:u1ResolvePrinterAlias(),file:fn});try{const wrap=document.getElementById('u1-read-progress-wrap'),bar=document.getElementById('u1-read-progress'),label=document.getElementById('u1-read-progress-label');if(wrap)wrap.style.display='block';if(bar)bar.value=0;if(label)label.textContent=window.PCP_I18N.format('Leyendo datos del G-code… {progress}%',{progress:0});const startUrl='/api/u1/filaments?ip='+encodeURIComponent(printerIp)+'&filenameB64='+encodeURIComponent(btoa(unescape(encodeURIComponent(sourceFile))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''))+'&t='+Date.now();const r=window.PCP_PRINTER_DIRECT?await window.PCP_PRINTER_DIRECT.fetch(startUrl):await fetch(startUrl,{cache:'no-store'});if(!r.ok){let detail='';try{const err=await r.json();detail=err.error||err.message||''}catch{}throw new Error('HTTP '+r.status+(detail?' · '+detail:''))}const started=await r.json();if(!started.ok||!started.jobId)throw new Error(started.error||window.PCP_I18N.t('No se pudo iniciar la lectura del G-code'));u1GcodeJobs.set(readGeneration,String(started.jobId));if(!isCurrentRead()){u1GcodeJobs.delete(readGeneration);u1CancelGcodeJob(started.jobId);return;}let d=null,lastProgress=-1,unchangedProgress=0;const readDeadline=Date.now()+15*60*1000;for(let attempt=0;attempt<900&&Date.now()<readDeadline;attempt++){await new Promise(resolve=>setTimeout(resolve,unchangedProgress>=8?2000:(unchangedProgress>=4?1000:500)));if(!isCurrentRead())return;const progressUrl='/api/u1/filaments/progress?id='+encodeURIComponent(started.jobId)+'&t='+Date.now();const progressController=new AbortController(),progressTimeout=setTimeout(()=>progressController.abort(),12000);let pr;try{pr=window.PCP_PRINTER_DIRECT?await window.PCP_PRINTER_DIRECT.fetch(progressUrl):await fetch(progressUrl,{cache:'no-store',signal:progressController.signal})}finally{clearTimeout(progressTimeout)}if(!pr.ok){let detail='';try{const err=await pr.json();detail=err.error||err.message||''}catch{}throw new Error((window.PCP_I18N?.format('Error consultando el progreso: HTTP {status}',{status:pr.status})||('Error consultando el progreso: HTTP '+pr.status))+(detail?' · '+detail:''))}const pd=await pr.json();if(!isCurrentRead())return;const progressPct=Math.max(0,Math.min(100,Number(pd.progress)||0));if(progressPct>lastProgress){lastProgress=progressPct;unchangedProgress=0}else{unchangedProgress++}if(bar)bar.value=progressPct;const rawProgressMessage=String(pd.message||'').replace(/G-codeâ€¦/gi,'G-code…').replace(/â€¦/g,'…').replace(/â€”/g,'—').replace(/â€“/g,'–').replace(/Ã¡/g,'á').replace(/Ã©/g,'é').replace(/Ã­/g,'í').replace(/Ã³/g,'ó').replace(/Ãº/g,'ú').replace(/Ã±/g,'ñ');let progressMessage='';if(/^Leyendo datos del G-code…(?:\\s*\\d+%)?$/i.test(rawProgressMessage)){progressMessage=window.PCP_I18N.format('Leyendo datos del G-code… {progress}%',{progress:progressPct});}else if(/^Analizando los metadatos de los filamentos…$/i.test(rawProgressMessage)){progressMessage=window.PCP_I18N.t('Analizando los metadatos de los filamentos…');}else{progressMessage=window.PCP_I18N.t(rawProgressMessage)||rawProgressMessage||window.PCP_I18N.t('Leyendo datos del G-code…');}if(label)label.textContent=progressMessage;if(src)src.textContent=window.PCP_I18N.format('Fuente: {message} · {file}',{message:progressMessage,file:fn});if(pd.state==='completed'){d=pd;break}if(pd.state==='error'||pd.ok===false)throw new Error(pd.error||pd.message||window.PCP_I18N.t('Falló la lectura completa del G-code'))}if(!d)throw new Error(window.PCP_I18N.t('La lectura del G-code supera los 15 minutos y se ha detenido la espera.'));u1GcodeJobs.delete(readGeneration);if(!Array.isArray(d.items)||!d.items.length)throw new Error(d.error||window.PCP_I18N.t('El G-code activo no contiene metadatos de filamento'));if(wrap)wrap.style.display='none';if(!isCurrentRead())return;if(String(d.filename||'')!==fn)throw new Error(window.PCP_I18N.t('El puente devolvió un archivo distinto del activo'));const old=u1ReadActive();const spools=u1Spools();const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9+]/g,'');const hx=v=>window.PCPColorUtils?.parseHex(String(v||'').trim())?.rgb||'';const items=d.items.map((f,rowIndex)=>{
 const material=f.material||f.name||'Filamento',color=f.color||f.hex||'',grams=Math.max(0,Number(f.grams)||0);
 const filamentIndex=Number.isInteger(Number(f.filamentIndex))&&f.filamentIndex!==null?Number(f.filamentIndex):rowIndex;
 const toolId=f.toolId!==null&&f.toolId!==undefined&&Number.isInteger(Number(f.toolId))?Number(f.toolId):null;
 let spoolIndex=null,priorRow=null;
 if(old&&old.file===fn&&Array.isArray(old.items)){
  const prior=old.items.filter((x,index)=>Number(x.filamentIndex??index)===filamentIndex);
  if(prior.length===1){priorRow=prior[0];if(priorRow.spoolIndex!==null&&priorRow.spoolIndex!==''&&Number.isInteger(Number(priorRow.spoolIndex)))spoolIndex=Number(priorRow.spoolIndex);}
 }
 const fc=hx(color),fm=norm(material);
 if(spoolIndex===null){
  const matches=spools.map((sp,i)=>({sp,i})).filter(({sp})=>{
   const sc=hx(window.PCPMonitorU1Utils?.spoolColorHex?.(sp)||sp.hex||sp.colorHex||sp.rgb||sp.color||sp.colorName||''),sm=norm(sp.material);
   return fc&&sc===fc&&(!fm||!sm||(window.PCPMonitorU1Utils?.materialCompatible?.(material,sp.material)??(fm===sm||fm.startsWith(sm)||sm.startsWith(fm))))&&Number(sp.remaining)>0;
  });
  if(matches.length===1)spoolIndex=matches[0].i;
 }
 const parsed=window.PCPColorUtils?.parseHex(color||f.hex||''),supplied=String(f.colorName||'').trim();
 const colorName=supplied&&!window.PCPColorUtils?.parseHex(supplied)?supplied:(parsed?window.PCPColorUtils.namedColor(parsed.rgb):'');
 const assignedSpool=spoolIndex!==null?spools[spoolIndex]:null;
 return {
  name:f.name||material,material,color:parsed?.full||color,colorName,grams,filamentIndex,toolId,
  // El extrusor físico y el Tn lógico se conservan como campos distintos.
  extruder:Number.isInteger(Number(f.extruder))&&Number(f.extruder)>0?Number(f.extruder):null,
  spoolIndex,spoolId:assignedSpool?.id??priorRow?.spoolId??null,
  selectedSpoolId:assignedSpool?.id??priorRow?.selectedSpoolId??null,
  alternateSpoolSelected:priorRow?.alternateSpoolSelected===true,
  physicalSpoolSlot:priorRow?.physicalSpoolSlot||'',
  physicalSpoolSource:priorRow?.physicalSpoolSource||'',
  physicalSpoolManual:priorRow?.physicalSpoolManual===true,
  channel:(window.PCPMonitorU1Utils?.normalizeFilamentChannel?.(f)??f.channel??f.slot??null)
 };
});const pendingBambuSession=!!(old&&old.manualGcodePending===true&&old.printerAdapter==='bambu-lan'&&(!old.bambuJobToken||!u1BambuJobToken||String(old.bambuJobToken)===String(u1BambuJobToken)));const sameCurrentSession=!!(old&&old.file===fn&&String(old.printerIp||'')===String(printerIp||'')&&(pendingBambuSession||(trackedJobIdAtRead&&String(old.id||'')===trackedJobIdAtRead)||(!trackedJobIdAtRead&&Number.isFinite(Date.parse(old.startedAt||''))&&Date.parse(old.startedAt)>=readStartedAt-3000)));const sameLiveSession=sameCurrentSession&&!old.completedAt&&!old.deducted;const sessionStamp=sameCurrentSession&&old.startedAt?old.startedAt:new Date().toISOString();const pendingAssignmentsApplied=u1ApplyPendingLiveSpoolAssignments(items,spools,printerIp);const restoredSlotAssignments=Object.fromEntries(items.filter(item=>item.physicalSpoolSlot&&item.spoolId).map(item=>[String(item.physicalSpoolSlot),String(item.spoolId)]));const startedAt=sameCurrentSession&&old.startedAt?old.startedAt:(runtimeSeconds>0?new Date(Date.now()-runtimeSeconds*1000).toISOString():sessionStamp);const isAlreadyComplete=['complete','completed','finished'].includes(runtimeState);const job={id:sameCurrentSession&&old.id?old.id:fn+'|'+(sameLiveSession?sessionStamp:Date.now()+'-'+Math.random().toString(36).slice(2,8)),file:fn,startedAt,actualPrintSeconds:runtimeSeconds||Number(old?.actualPrintSeconds)||0,lastPrintStatsAt:runtimeSeconds?new Date().toISOString():null,printingState:runtimeState||String(old?.printingState||'printing'),printerName:u1ResolvePrinterAlias(),printerIp,printerAdapter:u1IsSelectedBambuA1()?'bambu-lan':(old?.printerAdapter||'moonraker'),bambuJobToken:sameCurrentSession?(old?.bambuJobToken||u1BambuJobToken):u1BambuJobToken,manualGcodePending:false,gcodeValidated:true,thumbnailData:typeof d.thumbnailData==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(d.thumbnailData)?d.thumbnailData:'',items,liveSlotSpoolAssignments:restoredSlotAssignments,deducted:sameCurrentSession?old.deducted===true:false,completedAt:sameCurrentSession?old.completedAt:(isAlreadyComplete?new Date().toISOString():undefined),printCompleted:sameCurrentSession?old.printCompleted:isAlreadyComplete,cancelledAt:sameCurrentSession?old.cancelledAt:undefined,deductionState:sameCurrentSession?old.deductionState||'':'',deductionResultSpools:sameCurrentSession?old.deductionResultSpools:undefined,deductionBySpool:sameCurrentSession?old.deductionBySpool:undefined,deductionRetryAt:sameCurrentSession?old.deductionRetryAt:undefined,completionNoticeCreated:sameCurrentSession?old.completionNoticeCreated:false,completionNoticeDeductionState:sameCurrentSession?old.completionNoticeDeductionState:undefined,completionSoundSent:sameCurrentSession?old.completionSoundSent:false,source:String(d.source||window.PCP_I18N?.t('G-code activo en impresora')||'G-code activo en impresora'),gcodeSourceEntry:String(d.sourceEntry||''),remoteGcodePath:String(d.remotePath||''),estimatedTimeSeconds:Math.max(0,Number(d.estimatedTimeSeconds)||0),hours:Math.max(0,Number(d.hours)||0),totalGrams:Number(d.totalGrams)||items.reduce((a,x)=>a+x.grams,0)};try{u1WriteActive(job)}catch(e){}u1RenderConsumption(job);u1GcodeReadDone=identity;u1GcodeReadInFlight='';u1GcodeRetryAfter=0;u1UpdateSendCalculateButton();if(job.completedAt&&!job.deducted&&!job.cancelledAt){job.deductionRetryAt=Date.now();u1WriteActive(job,true);u1CompleteJob(fn);const refreshed=u1ReadActive();if(refreshed)u1PublishCompletionNotice(refreshed)}if(src)src.textContent=window.PCP_I18N.format('Fuente confirmada: G-code activo de {printer} · {file}',{printer:job.printerName,file:fn});const assigned=items.filter(x=>x.spoolIndex!==null&&x.grams>0).length;u1SetNote((window.PCP_I18N?.t('Consumo leído del G-code activo: ')||'Consumo leído del G-code activo: ')+job.totalGrams.toFixed(2)+' g previstos. '+(window.PCP_I18N?.format('Bobinas asignadas: {assigned}/{total}. Comprueba las asignaciones antes del descuento.',{assigned,total:items.filter(x=>x.grams>0).length})||('Bobinas asignadas: '+assigned+'/'+items.filter(x=>x.grams>0).length+'. Comprueba las asignaciones antes del descuento.'))+(pendingAssignmentsApplied?' · '+(window.PCP_I18N?.format('Se recuperaron {count} asignaciones pendientes del monitor.',{count:pendingAssignmentsApplied})||('Se recuperaron '+pendingAssignmentsApplied+' asignaciones pendientes del monitor.')):''))}catch(e){u1GcodeJobs.delete(readGeneration);if(!isCurrentRead())return;u1GcodeReadInFlight='';u1GcodeRetryAfter=Date.now()+30000;u1UpdateSendCalculateButton();const wrap=document.getElementById('u1-read-progress-wrap');if(wrap)wrap.style.display='block';if(src)src.textContent=window.PCP_I18N?.format('Fuente no confirmada para {file}: {message}',{file:fn,message:e&&e.message?e.message:String(e)})||('Fuente no confirmada para '+fn+' · '+(e&&e.message?e.message:String(e)));const rows=document.getElementById('u1-consumption-rows');if(rows)rows.innerHTML='<tr><td colspan="3">'+(window.PCP_I18N?.t('No se muestran gramos: no se pudo leer el G-code activo de la impresora.')||'No se muestran gramos: no se pudo leer el G-code activo de la impresora.')+'</td></tr>';const sum=document.getElementById('u1-consumption-summary');if(sum)sum.textContent=window.PCP_I18N.t('Consumo no disponible. No se debe descontar usando datos del cálculo cargado.');const diagnostic=String(e&&e.message?e.message:e||'Error desconocido').replace(/\s+/g,' ').slice(0,240);u1SetNote(window.PCP_I18N?.format('No se pudo leer el G-code activo. Motivo: {message}. No se aplicará el descuento.',{message:diagnostic})||('No se pudo leer el G-code activo. Motivo: '+diagnostic+'. No se aplicará el descuento.'))}}

 const u1PrinterFaultStates=new Map();
 function u1ReportPrinterIssue(payload,status,identity={}){
  try{
   const ip=String(identity.printerIp||payload?.printerIp||u1SelectedPrinterIp()||'').trim();
   const printer=String(identity.printerName||u1ResolvePrinterAlias(ip)||ip||'Impresora').trim();
   const webhooks=status&&status.webhooks||{},printStats=status&&status.print_stats||{};
   const states=[webhooks.state,printStats.state,status&&status.klippy_state,status&&status.printer_state,payload&&payload.state,payload&&payload.printerState].map(v=>String(v||'').trim()).filter(Boolean);
   const faultState=states.find(v=>/^(error|fault|alarm|shutdown|emergency_stop|emergency stop|halted|failed)$/i.test(v));
   const rawMessage=[payload&&payload.error,status&&status.error,webhooks.error,(faultState?webhooks.message:''),(faultState?webhooks.state_message:''),status&&status.klippy_message].map(v=>String(v||'').trim()).find(value=>value&&!/^(none|no error|ok|false|null)$/i.test(value))||'';
   const offline=!!(payload&&(payload.printerOffline||payload.online===false));
   const message=offline?(window.PCP_I18N?.t('La impresora no está conectada o no responde.')||'La impresora no está conectada o no responde.'):(rawMessage||faultState||'');
   window.PCPNotifications?.reportPrinterIssue?.({printer,ip,message});
   const eventKey=offline?'disconnected':'error';
   const signature=message?eventKey+'|'+String(message).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase():'';
   const previous=u1PrinterFaultStates.get(ip||printer)||'';
   if(signature&&signature!==previous){window.PCPNotifications?.printerEventAlert?.(eventKey,printer,message,(ip||printer)+'|'+signature);u1PrinterFaultStates.set(ip||printer,signature);}
   else if(!signature)u1PrinterFaultStates.delete(ip||printer);
  }catch(e){console.warn('[PCP] No se pudo actualizar el aviso de impresora:',e)}
 }
function u1CfsSelectedSpoolsBySlot(job,spools,pendingAssignments){
 const stock=Array.isArray(spools)?spools:[],result={};
 const add=(channel,spoolId)=>{
  const key=String(channel||'').trim(),id=String(spoolId||'');if(!key||!id)return;
  const spool=stock.find(item=>String(item?.id||'')===id);if(spool)result[key]=spool;
 };
 for(const [channel,spoolId] of Object.entries(job?.liveSlotSpoolAssignments||{}))add(channel,spoolId);
 for(const item of Array.isArray(job?.items)?job.items:[]){
  if(item?.physicalSpoolSlot&&item?.spoolId)add(item.physicalSpoolSlot,item.spoolId);
 }
 for(const [channel,entry] of Object.entries(pendingAssignments||{}))if(entry)add(entry.channel||channel,entry.spoolId);
 return result;
}

function u1RenderLiveFilaments(channels){
  const grid=$('u1-live-filament-grid');if(!grid)return;
  const list=Array.isArray(channels)?channels:[],spools=u1Spools(),t=(k,values)=>{
    const translated=values&&typeof window.PCP_I18N?.format==='function'
      ? window.PCP_I18N.format(k,values)
      : (window.PCP_I18N?.t?.(k)||k);
    // The monitor may render before the language formatter finishes loading.
    // Never leave a raw {placeholder} token visible in the live AMS panel.
    return String(translated??k).replace(/\{([A-Za-z0-9_]+)\}/g,(_,name)=>values&&values[name]!=null?String(values[name]):'');
  },job=u1ReadActive(),utils=window.PCPMonitorU1Utils;
  // Leer asignaciones pendientes antes de usarlas para construir el mapa CFS.
  // En 2.0.335 la declaración estaba después de u1CfsSelectedSpoolsBySlot(),
  // lo que provocaba un ReferenceError por la zona temporal muerta (TDZ).
  let pendingAssignments={};
  try{pendingAssignments=JSON.parse(localStorage.getItem('pcp_u1_live_spool_pending_assignments_v331')||'{}')?.[u1SelectedPrinterIp()]||{}}catch(_){pendingAssignments={}}
  const hasPhysicalSlots=list.some(f=>utils?.isPhysicalSlotSource?.(f));
  const hasCrealityCfsSlots=list.some(f=>String(f?.source||'').toLowerCase()==='creality-cfs-box');
  const selectedCfsSpools=u1CfsSelectedSpoolsBySlot(job,spools,pendingAssignments);
  const cfsMapping=job&&Array.isArray(job.items)?(utils?.matchCrealityCfsSlotsToFilaments?.(job.items,list,{selectedSpoolsBySlot:selectedCfsSpools,toolSlotMap:window.PCP_CREALITY_CFS_TOOL_SLOT_MAP})||{bySlot:{}}):{bySlot:{}};
  // Older builds stored CFS slot numbers in liveChannelSpoolAssignments, which
  // is reserved for actual printer extruders. Discard that conflated map once
  // the firmware identifies a physical multi-spool adapter.
  if(hasPhysicalSlots&&job&&Array.isArray(job.items)&&job.items.length){
    let migrated=false;job.liveSlotSpoolAssignments=job.liveSlotSpoolAssignments||{};
    // Reconstruir el vínculo slot físico → fila G-code en trabajos guardados por
    // versiones anteriores, usando la pareja material/color y solo si es única.
    for(const slot of list){
      if(!utils?.isPhysicalSlotSource?.(slot))continue;
      const slotChannel=String(utils.normalizeFilamentChannel(slot)||slot.channel||slot.slot||'');
      if(!slotChannel)continue;
      const matched=(String(slot.source||'').toLowerCase()==='creality-cfs-box'?cfsMapping.bySlot?.[slotChannel]:null)||utils.findFilamentMatches(job.items,{...slot,channel:slotChannel,source:slot.source},{maxHueDifference:12,maxNeutralValueDifference:0.08});
      if(matched.length!==1)continue;
      const item=job.items[matched[0]],resolved=u1ResolveSpool(item,spools);
      if(!item||!resolved.spool)continue;
      if(!utils.materialCompatible(slot.material||slot.subtype,resolved.spool.material))continue;
      const slotHex=String(slot.color||slot.hex||''),savedHex=utils.spoolColorHex(resolved.spool);
      if(slotHex&&savedHex&&!utils.sameColorFamily(slotHex,savedHex))continue;
      if(item.physicalSpoolSlot&&String(item.physicalSpoolSlot)!==slotChannel)continue;
      if(String(item.physicalSpoolSlot||'')!==slotChannel||String(job.liveSlotSpoolAssignments[slotChannel]||'')!==String(resolved.spool.id||'')){
        item.physicalSpoolSlot=slotChannel;item.physicalSpoolSource=String(slot.source||'creality-cfs-box');
        job.liveSlotSpoolAssignments[slotChannel]=String(resolved.spool.id||'');migrated=true;
      }
    }
    // Versiones anteriores guardaban 1A..1D dentro del mapa de extrusores.
    // Limpiar ese mapa tras recuperar las filas existentes por metadatos.
    if(hasCrealityCfsSlots&&job.liveChannelSpoolAssignments&&Object.keys(job.liveChannelSpoolAssignments).length){job.liveChannelSpoolAssignments={};migrated=true;}
    if(migrated)try{u1WriteActive(job,true)}catch(error){console.warn('[PCP Monitor] No se pudieron normalizar las asignaciones antiguas CFS',error)}
  }
  const signature=JSON.stringify({
    language:window.PCP_I18N?.language||'es',
    channels:list.map(f=>({channel:f.channel??f.slot,material:f.material,subtype:f.subtype,vendor:f.vendor,color:f.color,colorName:f.colorName,sku:f.sku,exists:!!f.exists,presenceKnown:f.presenceKnown,statusLabel:f.statusLabel,detailText:f.detailText,tagWeightGrams:f.tagWeightGrams,remainingPercent:f.remainingPercent})),
    formatterReady:typeof window.PCP_I18N?.format==='function',
    spools:spools.map(sp=>({id:sp.id,brand:sp.brand,material:sp.material,hex:sp.hex||sp.colorHex||sp.color,colorName:sp.colorName||sp.color,remaining:sp.remaining,remainingBySpool:sp.remainingBySpool,initial:sp.initial,price:sp.price,initial:sp.initial,initialGrams:sp.initialGrams,quantity:sp.quantity})),
    extruderAssignments:job?.liveChannelSpoolAssignments||{},
    physicalSlotAssignments:job?.liveSlotSpoolAssignments||{},
    jobId:job?.id||'',
    jobItems:(Array.isArray(job?.items)?job.items:[]).map(item=>({channel:window.PCPMonitorU1Utils?.normalizeFilamentChannel?.(item)||'',material:item.material||item.name||'',color:item.color||item.hex||'',spoolId:item.spoolId||item.selectedSpoolId||'',physicalSpoolSlot:item.physicalSpoolSlot||''})),
    pendingAssignments
  });
  const focusedSelect=grid.dataset.liveSelectFocused==='1'||(grid.contains(document.activeElement)&&document.activeElement.matches('select[data-u1-live-spool]'));
  // El monitor consulta Moonraker cada 5 s. No sustituir el DOM mientras el
  // usuario tiene abierto un <select>, porque Chromium cierra el desplegable.
  if(focusedSelect){grid.dataset.liveRenderPending='1';return;}
  if(grid.dataset.liveSignature===signature)return;
  if(!list.length){
   const diag=window.PCP_PRINTER_DIAGNOSTICS||{},names=Array.isArray(diag.objects)?diag.objects:[];
   const summary=names.length?names.join(' · '):(window.PCP_I18N?.t('La impresora no publica objetos de bobinas o sistema multicolor')||'La impresora no publica objetos de bobinas o sistema multicolor');
   const shape=diag.summary&&Object.keys(diag.summary).length?JSON.stringify(diag.summary):'';
   grid.innerHTML='<div>'+u1Esc(t('Lectura de filamentos no disponible'))+'</div><small style="display:block;margin-top:7px;color:#b9c9df;overflow-wrap:anywhere"><b>'+u1Esc(t('Objetos de filamento publicados por la impresora:'))+'</b> '+u1Esc(summary)+(shape?'<br><b>'+u1Esc(t('Estructura comunicada:'))+'</b> '+u1Esc(shape):'')+'</small>';
   grid.dataset.liveSignature=signature;return;
  }
  const colorLabel=(hexValue,providedName)=>{
   const supplied=String(providedName||'').trim(),providedIsHex=!!window.PCPColorUtils?.parseHex(supplied);
   const parsed=window.PCPColorUtils?.parseHex(hexValue||supplied);
   const raw=supplied&&!providedIsHex?supplied:(parsed?window.PCPColorUtils?.namedColor(parsed.rgb):String(hexValue||''));
   return raw?(window.PCP_I18N?.colorDisplay?.(raw)||raw):'';
  };
  // Una misma bobina del inventario no debe asignarse a dos posiciones físicas.
  // Durante este render reservamos también las selecciones automáticas pendientes,
  // para distribuir bobinas idénticas (mismo material/color/marca) entre slots sin
  // ofrecer un selector ni reutilizar el mismo ID en dos posiciones.
  const autoReservedCfsSpools=new Set();
  grid.innerHTML=list.map((f,i)=>{
   const material=String(f.material||'').trim(),subtype=String(f.subtype||'').trim(),vendor=String(f.vendor||'').trim(),color=String(f.color||'').trim(),sku=String(f.sku||'').trim(),present=!!f.exists;
   const channel=String(utils?.normalizeFilamentChannel?.(f)||utils?.normalizeChannelLabel?.(f.channel??f.slot??(i+1))||i+1),physicalSlot=!!utils?.isPhysicalSlotSource?.(f),crealityCfs=String(f.source||'').toLowerCase()==='creality-cfs-box';
   const alternateColorOptions=crealityCfs?{maxHueDifference:30,maxNeutralValueDifference:0.10}:{};
   const allCandidates=present?u1SpoolCandidates({material:[material,subtype].filter(Boolean).join(' '),color},spools,alternateColorOptions):[];
   let candidates=physicalSlot&&crealityCfs?(utils?.filterCfsSpoolCandidatesForSlot?.(allCandidates,job,pendingAssignments,channel)||allCandidates):allCandidates;
   if(physicalSlot&&autoReservedCfsSpools.size)candidates=candidates.filter(candidate=>!autoReservedCfsSpools.has(String(candidate.spool?.id??candidate.index)));
   const exact=candidates.filter(x=>x.exact),matchInput={...f,channel,material:[material,subtype].filter(Boolean).join(' '),color};
   const matchedRows=job&&Array.isArray(job.items)?(physicalSlot&&crealityCfs?(cfsMapping.bySlot?.[channel]||[]):(utils?.findFilamentMatches?.(job.items,matchInput)||[])):[];
   const rowAssignment=matchedRows.map(row=>u1ResolveSpool(job.items[row],spools)).find(resolved=>resolved.spool);
   const pendingId=String(pendingAssignments?.[channel]?.spoolId||'');
   const savedId=String((physicalSlot?job?.liveSlotSpoolAssignments?.[channel]:job?.liveChannelSpoolAssignments?.[channel])||rowAssignment?.spool?.id||pendingId||'');
   const savedSpoolIndex=savedId?spools.findIndex(sp=>String(sp?.id||'')===savedId):-1;
   const savedCandidate=candidates.find(x=>String(x.spool.id??x.index)===savedId);
   // Prioridad: bobina del mismo fabricante + material + familia de color.
   // Las alternativas de otras marcas solo se muestran; nunca se autoasignan.
   const sameBrandCandidates=utils?.filterSpoolCandidatesByBrand?.(candidates,vendor)||[];
   let autoCandidate=null;
   if(!savedId&&sameBrandCandidates.length){
    autoCandidate=physicalSlot?(utils?.takeNextUnreservedSpoolCandidate?.(sameBrandCandidates,autoReservedCfsSpools)||null):(sameBrandCandidates[0]||null);
   }
   const selected=savedCandidate||(savedSpoolIndex>=0?{spool:spools[savedSpoolIndex],index:savedSpoolIndex,remaining:utils?.spoolRemaining?.(spools[savedSpoolIndex])||0}:(!savedId?autoCandidate:null));
   let selectedMapped=false;
   if(selected){
    const selectedId=String(selected.spool.id??selected.index);
    selectedMapped=matchedRows.some(row=>{const resolved=u1ResolveSpool(job.items[row],spools);return resolved.spool&&String(resolved.spool.id??resolved.index)===selectedId;});
    // Autoasignar solo coincidencias únicas que no puedan pertenecer a otro slot.
    // Una selección ya guardada (aunque esté pendiente de asociar al G-code) no
    // debe volver a mostrar el desplegable en cada sondeo.
    if(!savedId&&autoCandidate&&!selectedMapped&&!pendingId)setTimeout(()=>u1AssignLiveSpoolToJob({...f,channel},selected.index),0);
   }
   const hasSavedSelection=!!(savedId&&selected),selectedHasCost=!!(selected&&utils?.spoolHasValidCost?.(selected.spool));
   const label=f.statusLabel?(t(f.statusLabel)):(f.presenceKnown===false?t('Sensor de filamento no disponible'):t(present?'Filamento detectado':'Sin filamento detectado'));
   const displayColorName=colorLabel(color,f.colorName||f.color_name||'');
   const baseDetail=f.detailText?t(f.detailText):([vendor,material,subtype].filter(Boolean).join(' · ')||(present?'Sin identificación RFID':(f.presenceKnown===false?'Extrusor detectado; sin sensor de filamento':'Sin filamento detectado')));const detail=Array.from(new Set([baseDetail,displayColorName].filter(Boolean))).join(' · ');
   const hasRemain=f.remainingPercent!==null&&f.remainingPercent!==undefined&&String(f.remainingPercent).trim()!=='';
   const remain=hasRemain?Number(f.remainingPercent):NaN;
   const remainPercent=Math.max(0,Math.min(100,Math.round(remain)));
   const remainLabel=present&&Number.isFinite(remain)?(window.PCP_I18N?.format?.('Restante en la bobina: {percent}%',{percent:remainPercent})||('Restante en la bobina: '+remainPercent+'%')):'';
   const meta=[color,sku?'SKU '+sku:'',f.official?'Filamento oficial':'',f.sensor?t('Sensor:')+' '+f.sensor:'',remainLabel].filter(Boolean).join(' · ');
   const weight=Number(f.tagWeightGrams)>0?'<small style="display:block;color:#b9c9df">'+u1Esc(t('Peso indicado en etiqueta'))+': '+Number(f.tagWeightGrams).toFixed(0)+' g</small>':'';
   const showSelect=!!(candidates.length&&!hasSavedSelection&&!autoCandidate);
   const select=showSelect?'<label style="display:block;margin-top:6px;font-size:10px;color:#dbeafe">'+u1Esc(t('Selecciona marca y tono compatible'))+'<select data-u1-live-spool="'+i+'" data-u1-live-channel="'+u1Esc(channel)+'" aria-label="'+u1Esc(t('Seleccionar bobina compatible'))+'" style="display:block;width:100%;box-sizing:border-box;margin-top:3px;padding:5px;border:1px solid #64748b;border-radius:6px;background:#172033;color:#f8fafc;font-size:11px"><option value="">'+u1Esc(t('Seleccionar bobina compatible'))+'</option>'+candidates.map(x=>{
     const spoolHex=window.PCPMonitorU1Utils?.spoolColorHex?.(x.spool)||x.spool.hex||x.spool.colorHex||x.spool.color||'';
     const spoolColor=colorLabel(spoolHex,x.spool.colorName||'');
     return '<option value="'+x.index+'">'+u1Esc([x.spool.brand||t('Sin marca'),x.spool.material||material,spoolColor,x.remaining.toFixed(0)+' g',Number(x.spool.price)>0?Number(x.spool.price).toFixed(2)+' €':t('Sin precio')].filter(Boolean).join(' · '))+'</option>';
   }).join('')+'</select></label>':'';
   const status=hasSavedSelection?(selectedHasCost?t('Bobina seleccionada para este canal'):t('Bobina asignada, pero falta el precio de compra o el peso inicial')):(autoCandidate?t('Bobina encontrada en inventario'):(candidates.length?t('Hay varias bobinas compatibles. Selecciona marca y tono.'):(allCandidates.length&&physicalSlot&&crealityCfs?t('Las bobinas compatibles ya están asignadas a otro slot del CFS.'):t('No existe bobina coincidente en inventario'))));
   const channelLabel=f.channelName?u1Esc(f.channelName):u1Esc(window.PCP_I18N?.format('Canal {number}',{number:f.channel||i+1})||('Canal '+(f.channel||i+1)));
   const addButton=present&&!hasSavedSelection&&!sameBrandCandidates.length&&/^#[0-9a-f]{6}$/i.test(color)?'<button type="button" data-u1-live-create="'+i+'" style="margin-top:6px;padding:4px 7px;border-radius:6px;border:1px solid #14b8a6;background:#164e45;color:#fff;font-size:11px">＋ '+u1Esc(t('Añadir bobina al inventario'))+'</button>':'';
   const editButton=present&&hasSavedSelection&&!selectedHasCost?'<button type="button" data-u1-live-edit="'+i+'" data-u1-spool-id="'+u1Esc(String(selected.spool.id||''))+'" data-u1-spool-index="'+Number(selected.index)+'" style="margin-top:6px;padding:4px 7px;border-radius:6px;border:1px solid #d69e2e;background:#594018;color:#fff7df;font-size:11px">'+u1Esc(t('Completar precio de esta bobina'))+'</button>':'';
   const statusColor=hasSavedSelection&&!selectedHasCost?'#fbbf24':(hasSavedSelection||autoCandidate||candidates.length?'#5eead4':'#fbbf24');
   return '<article style="min-width:0;padding:8px;border:1px solid #344b67;border-radius:8px;background:#17283f"><div style="display:flex;justify-content:space-between;gap:5px;font-size:11px"><b>'+channelLabel+'</b><span style="color:'+(present?'#5eead4':'#fbbf24')+'">'+u1Esc(label)+'</span></div><div style="margin-top:5px;font-size:12px;overflow-wrap:anywhere">'+(color?'<i style="display:inline-block;width:12px;height:12px;border-radius:4px;background:'+u1Esc(color)+';border:1px solid #94a3b8;margin-right:5px;vertical-align:middle"></i>':'')+u1Esc(detail)+'</div><small style="display:block;color:#b9c9df;margin-top:3px">'+u1Esc(meta||t('Color no disponible'))+'</small>'+weight+(present?'<small style="display:block;color:'+statusColor+';margin-top:4px">'+u1Esc(status)+'</small>':'')+select+addButton+editButton+'</article>';
  }).join('');
  grid.dataset.liveSignature=signature;delete grid.dataset.liveRenderPending;
  if(!grid.dataset.liveHandler){grid.dataset.liveHandler='1';
   grid.addEventListener('focusin',e=>{if(e.target.matches('select[data-u1-live-spool]'))grid.dataset.liveSelectFocused='1';});
   grid.addEventListener('click',e=>{const edit=e.target.closest('[data-u1-live-edit]');if(edit){const spoolIndex=Number(edit.dataset.u1SpoolIndex),allSpools=u1Spools(),spool=allSpools.find(sp=>String(sp?.id??'')===String(edit.dataset.u1SpoolId||''))||(Number.isInteger(spoolIndex)?allSpools[spoolIndex]:null);if(!spool)return;const i=Number(edit.dataset.u1LiveEdit),f=(window.PCP_U1_LIVE_FILAMENTS||[])[i]||{};window.PCPOpenQuickSpoolDialog?.({source:'monitor-edit',editSpoolId:String(spool.id||''),editSpoolIndex:spoolIndex,index:i,material:spool.material||f.material||f.subtype||'PETG',hex:spool.hex||spool.colorHex||f.color||'#888888',brand:spool.brand||f.vendor||'',initialGrams:Number(spool.initial??spool.initialGrams)||1000,defaultPrice:Number(spool.price??spool.purchasePrice??spool.buyPrice)||0,channel:String(f.channel??f.slot??(i+1)),slotSource:String(f.source||'')});return;}const btn=e.target.closest('[data-u1-live-create]');if(!btn)return;const i=Number(btn.dataset.u1LiveCreate),f=(window.PCP_U1_LIVE_FILAMENTS||[])[i];if(!f||!f.exists)return;const color=String(f.color||'');if(!/^#[0-9a-f]{6}$/i.test(color)){u1SetNote(t('No se puede crear la bobina porque el firmware no ha proporcionado un color válido.'));return;}window.PCPOpenQuickSpoolDialog?.({index:i,material:[f.material,f.subtype].filter(Boolean).join(' ')||'PLA',hex:color,grams:0,source:'monitor-live',channel:String(f.channel??f.slot??(i+1)),slotSource:String(f.source||''),brand:f.vendor||'',tagWeightGrams:Number(f.tagWeightGrams)||0});});
   grid.addEventListener('change',e=>{const select=e.target.closest('[data-u1-live-spool]');if(!select||select.value==='')return;const i=Number(select.dataset.u1LiveSpool),f=(window.PCP_U1_LIVE_FILAMENTS||[])[i];if(!f)return;const channel=String(window.PCPMonitorU1Utils?.normalizeFilamentChannel?.(f)||window.PCPMonitorU1Utils?.normalizeChannelLabel?.(f.channel??f.slot??(i+1))||i+1);u1AssignLiveSpoolToJob({...f,channel},Number(select.value));});
   grid.addEventListener('focusout',e=>{if(!e.target.matches('select[data-u1-live-spool]'))return;setTimeout(()=>{const active=grid.contains(document.activeElement)&&document.activeElement.matches('select[data-u1-live-spool]');if(active)return;delete grid.dataset.liveSelectFocused;if(grid.dataset.liveRenderPending==='1'){delete grid.dataset.liveRenderPending;u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS||[]);}},120);});
  }
 }

 async function poll(forceRefresh=false){if(document.visibilityState==='hidden')return false;if(u1PollBusy){if(!forceRefresh)return false;u1PollRequested=true;u1PollForceRequested=true;return new Promise(resolve=>u1PollWaiters.push(resolve));}const applyForce=!!forceRefresh||u1PollForceRequested;u1PollForceRequested=false;u1PollBusy=true;const pollGeneration=++u1PollGeneration,pollIp=u1SelectedPrinterIp(),c=new AbortController();let printerStatusReceived=false;u1PollController=c;try{const t=setTimeout(()=>c.abort(),10000);let r;try{const apiBase=String(($('pcpPrinterUrl')&&$('pcpPrinterUrl').value)||'http://127.0.0.1:8700').trim().replace(/\/+$/,'');const statusUrl=(apiBase||'http://127.0.0.1:8700')+'/api/u1/status?ip='+encodeURIComponent(pollIp)+'&t='+Date.now()+(applyForce?'&force=1':'');r=window.PCP_PRINTER_DIRECT?await window.PCP_PRINTER_DIRECT.fetch(statusUrl):await fetch(statusUrl,{cache:'no-store',signal:c.signal})}finally{clearTimeout(t)}let d;try{d=await r.json()}catch{d={}}if(pollGeneration!==u1PollGeneration||pollIp!==u1SelectedPrinterIp())return;if(d.printerIp&&String(d.printerIp)!==pollIp)return;if(!d.connecting)u1ReportPrinterIssue(d,d.status||{},{printerIp:pollIp,printerName:u1ResolvePrinterAlias(pollIp)});if(d.connecting){$('u1-connection').textContent=window.PCP_I18N?.t('Comprobando conexión con la impresora…')||'Comprobando conexión con la impresora…';$('u1-dot').className='u1-dot warn';$('u1-state').textContent='—';$('u1-file').textContent='—';$('u1-progress').textContent='—';$('u1-layers').textContent='— / —';$('u1-duration').textContent='—';$('u1-filament').textContent='—';const source=$('u1-source-file');if(source)source.textContent=window.PCP_I18N?.t('Esperando datos de la impresora seleccionada…')||'Esperando datos de la impresora seleccionada…';u1MetadataFile='';u1GcodeReadDone='';u1GcodeReadInFlight='';return}if(d.printerOffline||d.online===false){const offlineText=window.PCP_I18N?.t('Impresora sin conexión')||'Impresora sin conexión';$('u1-connection').textContent=offlineText;$('u1-dot').className='u1-dot warn';$('u1-error').textContent=offlineText+'. '+(u1LocalizeRuntimeError(d.error)||window.PCP_I18N?.t('La impresora está apagada o no responde. Se conserva su configuración.')||'La impresora está apagada o no responde. Se conserva su configuración.');if(!d.status){$('u1-state').textContent=offlineText;$('u1-file').textContent=window.PCP_I18N?.t('Sin archivo')||'Sin archivo';$('u1-progress').textContent='0.0%';$('u1-layers').textContent='— / —';$('u1-duration').textContent=duration(0);$('u1-filament').textContent='—';u1MetadataFile='';const wrap=$('u1-read-progress-wrap');if(wrap)wrap.style.display='none';return}}if(!r.ok||d.ok===false)throw new Error((d.error||d.message||(window.PCP_I18N?.format('Puente HTTP {status}',{status:r.status})||('Puente HTTP '+r.status)))+(d.updatedAt?' · estado actualizado '+u1AgeLabel(d.updatedAt):''));const s=d.status||{},p=s.print_stats||{},v=s.virtual_sdcard||{};const selectedNow=$('pcpU1PrinterSelect')?.selectedOptions?.[0],selectedIsBambu=selectedNow?.dataset?.printerAdapter==='bambu-lan'||selectedNow?.dataset?.protocol==='bambu-mqtts';if(selectedIsBambu){const b=s.bambu||{},token=[pollIp,b.taskId,b.subtaskId,b.gcodeStartTime,b.gcodeFile,p.filename].filter(value=>value!==null&&value!==undefined&&String(value)!=='').join('|');if(token&&u1BambuJobToken&&token!==u1BambuJobToken){const priorRead=u1GcodeJobs.get(u1GcodeReadGeneration);if(priorRead)u1CancelGcodeJob(priorRead);u1GcodeReadGeneration++;u1GcodeJobs.clear();u1MetadataFile='';u1GcodeReadDone='';u1GcodeReadInFlight='';u1GcodeRetryAfter=0;}if(token)u1BambuJobToken=token;}else u1BambuJobToken='';window.PCP_PRINTER_DIAGNOSTICS={objects:Array.isArray(d.printerFilamentObjectNames)?d.printerFilamentObjectNames:[],summary:d.printerFilamentObjectSummary||{},statusKeys:Array.isArray(d.printerStatusKeys)?d.printerStatusKeys:[]};window.PCP_U1_LIVE_FILAMENTS=Array.isArray(d.printerFilaments)?d.printerFilaments:(Array.isArray(d.u1Filaments)?d.u1Filaments:[]);window.PCP_CREALITY_CFS_TOOL_SLOT_MAP=d.crealityCfsToolSlotMap&&typeof d.crealityCfsToolSlotMap==='object'?d.crealityCfsToolSlotMap:null;printerStatusReceived=true;u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS);try{u1RepairCancelledAccountingAliases()}catch(postError){console.warn('[PCP Monitor] Error reparando movimientos antiguos:',postError)}const statusStamp=Date.parse(d.lastSuccessAt||d.updatedAt||'');const statusNow=Date.now();const statusAge=Number.isFinite(statusStamp)&&statusStamp<=statusNow+60000?Math.max(0,Math.floor((statusNow-statusStamp)/1000)):null;$('u1-connection').textContent=(d.online===false?(window.PCP_I18N?.t('Impresora sin conexión')||'Impresora sin conexión'):(window.PCP_I18N?.t('Conectada')||'Conectada'))+(statusAge===null?' · '+(window.PCP_I18N?.t('fecha de estado desconocida')||'fecha de estado desconocida'):statusAge>10?' · '+(window.PCP_I18N?.t('datos de hace')||'datos de hace')+' '+statusAge+' s':'');const rawState=String(p.state||s.webhooks?.state||'').trim();$('u1-state').dataset.rawState=rawState.toLowerCase();$('u1-state').textContent=rawState?(window.PCP_I18N?.t(rawState.toLowerCase())||rawState):(window.PCP_I18N?.t('Desconocido')||'Desconocido');$('u1-file').dataset.rawFilename=String(p.filename||'');$('u1-file').textContent=p.filename||(window.PCP_I18N?.t('Sin archivo')||'Sin archivo');$('u1-progress').textContent=(Math.max(0,Math.min(100,(Number(v.progress)||0)*100))).toFixed(1)+'%';$('u1-layers').textContent=((p.info&&p.info.current_layer)!=null?p.info.current_layer:'—')+' / '+((p.info&&p.info.total_layer)!=null?p.info.total_layer:'—');$('u1-duration').textContent=duration(Number(p.total_duration));$('u1-filament').textContent=Number.isFinite(Number(p.filament_used))?(Number(p.filament_used)/1000).toFixed(2)+' m':'—';$('u1-dot').className='u1-dot '+(d.online===false||statusAge===null||statusAge>10?'warn':'ok');u1LastProgress=Math.max(u1LastProgress,Math.max(0,Math.min(1,Number(v.progress)||0)));/* duration telemetry is persisted before state transition handlers finalize the job */
if(p.filename){
 const activeJob=u1ReadActive(),stateNow=String(p.state||s.webhooks?.state||'').toLowerCase();
 // Moonraker print_stats.filament_used is reported in millimetres.
 // Persist the highest value observed for this print so completion can use
 // printer telemetry rather than relying only on the G-code estimate.
 const reportedFilamentMm=Number(p.filament_used);
 if(activeJob&&activeJob.file===String(p.filename).split(/[\\\\/]/).pop()&&Number.isFinite(reportedFilamentMm)&&reportedFilamentMm>0&&['printing','paused','complete','completed','cancelled','canceled','cancel','canceling','cancelling','standby','ready','idle'].includes(stateNow)){
  const previousMm=Number(activeJob.actualFilamentUsedMm)||0;
  if(reportedFilamentMm>previousMm+0.01){
   activeJob.actualFilamentUsedMm=reportedFilamentMm;
   activeJob.actualFilamentUsedMeters=Number((reportedFilamentMm/1000).toFixed(3));
   activeJob.actualFilamentSource='moonraker.print_stats.filament_used';
   u1WriteActive(activeJob,true);
  }
 }
 const reportedSeconds=Number(p.print_duration)>0?Number(p.print_duration):Number(p.total_duration);
 if(activeJob&&activeJob.file===String(p.filename).split(/[\\\\/]/).pop()&&Number.isFinite(reportedSeconds)&&reportedSeconds>0&&['printing','paused','complete','completed','cancelled','canceled','cancel','canceling','cancelling','standby','ready','idle'].includes(stateNow)){
  const previousSeconds=Number(activeJob.actualPrintSeconds)||0;
  const nextSeconds=Math.max(previousSeconds,reportedSeconds);
  const previousState=String(activeJob.printingState||'').toLowerCase();
  const stateChanged=previousState!==stateNow;
  // lastPrintStatsAt es efímero; no se usa para detectar la primera escritura
  // porque se excluye deliberadamente del registro persistido.
  const firstTelemetry=!(Number(activeJob.actualPrintSeconds)>0);
  const fiveMinuteAdvanced=Math.floor(nextSeconds/300)>Math.floor(previousSeconds/300);
  if(stateChanged||fiveMinuteAdvanced||firstTelemetry){
   activeJob.actualPrintSeconds=nextSeconds;
   activeJob.lastPrintStatsAt=new Date().toISOString();
   activeJob.printingState=stateNow;
   // Los cambios de estado son críticos y se guardan inmediatamente; el tiempo
   // transcurrido se persiste cada cinco minutos, no en cada minuto de sondeo.
   u1WriteActive(activeJob, stateChanged||firstTelemetry);
  }
 }
 if(['printing','paused','complete','completed','finished'].includes(stateNow)){const activeGcodePath=String(v.file_path||p.filename||'').trim();u1LoadPrinterGcode(activeGcodePath,{state:stateNow,actualSeconds:Number(p.total_duration)||Number(p.print_duration)||0});}
}
try{u1TrackJob(p.state||s.webhooks?.state||'',p.filename||'')}catch(trackError){console.error('[PCP Monitor] Error procesando el estado del trabajo:',trackError);u1SetNote(window.PCP_I18N?.format('La impresora responde, pero no se pudo actualizar el seguimiento del trabajo: {error}',{error:trackError&&trackError.message?trackError.message:String(trackError)})||('La impresora responde, pero no se pudo actualizar el seguimiento del trabajo: '+(trackError&&trackError.message?trackError.message:String(trackError))))}u1UpdateSendCalculateButton();if(!$('u1-error').dataset.persistentNote&&!$('u1-error').textContent.startsWith('Trabajo registrado')&&!$('u1-error').textContent.startsWith('Descuento aplicado')&&!$('u1-error').textContent.startsWith('Impresión finalizada')&&!$('u1-error').textContent.startsWith('La impresión terminó'))$('u1-error').textContent='';return true;}catch(e){const aborted=e&&(/AbortError/i.test(String(e.name||''))||/signal is aborted|aborted without reason|the operation was aborted/i.test(String(e.message||e)));if(!aborted&&pollGeneration===u1PollGeneration&&pollIp===u1SelectedPrinterIp()){if(printerStatusReceived){console.error('[PCP Monitor] Moonraker respondió, pero falló el procesamiento de los datos del monitor:',e);$('u1-error').textContent=window.PCP_I18N?.format('Error al actualizar el Monitor: {error}',{error:e.message||String(e)})||('Error al actualizar el Monitor: '+(e.message||String(e)));}else{$('u1-connection').textContent=window.PCP_I18N?.t('Sin conexión')||'Sin conexión';$('u1-dot').className='u1-dot bad';const selectedOption=$('pcpU1PrinterSelect')?.selectedOptions?.[0],isBambu=selectedOption?.dataset?.protocol==='bambu-mqtts';const errorText=isBambu?(window.PCP_I18N?.format('No se pudo consultar la Bambu Lab A1 por la red local: {error}. Comprueba IP, número de serie, código LAN y que la impresora esté encendida.',{error:e.message||String(e)})||('No se pudo consultar la Bambu Lab A1 por la red local: '+(e.message||String(e))+'. Comprueba IP, número de serie, código LAN y que la impresora esté encendida.')):window.PCP_PRINTER_DIRECT?(window.PCP_I18N?.format('No se pudo consultar la impresora directamente mediante Moonraker: {error}. Comprueba la IP y que Moonraker responda en el puerto 7125.',{error:e.message||String(e)})||('No se pudo consultar la impresora directamente mediante Moonraker: '+(e.message||String(e))+'. Comprueba la IP y que Moonraker responda en el puerto 7125.')):(window.PCP_I18N?.format('Puente no disponible: {error} · Comprueba que el puente local está iniciado y que responde en http://127.0.0.1:8700/.',{error:e.message||String(e)})||('Puente no disponible: '+(e.message||String(e))+' · Comprueba que el puente local está iniciado y que responde en http://127.0.0.1:8700/.'));$('u1-error').textContent=errorText;}}return false;}finally{if(u1PollController===c)u1PollController=null;const rerun=u1PollRequested||pollGeneration!==u1PollGeneration||pollIp!==u1SelectedPrinterIp();const rerunForce=u1PollForceRequested;u1PollRequested=false;u1PollForceRequested=false;u1PollBusy=false;if(rerun&&document.visibilityState!=='hidden')setTimeout(()=>poll(rerunForce).then(result=>{const waiters=u1PollWaiters.splice(0);waiters.forEach(resolve=>resolve(result));}),100);else{const waiters=u1PollWaiters.splice(0);waiters.forEach(resolve=>resolve(true));}}}

// v1.157: previsualización de consumo y seguimiento idempotente de trabajos U1 y descuento estimado de bobinas al completar.
const JOB_KEY='pcp_u1_active_job_v156', DONE_KEY='pcp_u1_deducted_jobs_v156';
// v1.579: la contabilidad conserva la impresora histórica; no resolver alias por selección actual.
function u1SelectedPrinterIp(){const sel=document.getElementById('pcpU1PrinterSelect');let ip=String(sel&&sel.value||'').trim();if(!ip)for(const k of ['pcp_u1_manual_ip_v180','pcp_u1_manual_ip_v178','pcp_u1_manual_ip']){ip=String(localStorage.getItem(k)||'').trim();if(ip)break;}return ip;}
function u1JobKeyForIp(ip){const normalized=String(ip||'sin-endpoint').trim().toLowerCase().replace(/[^a-z0-9.-]+/g,'_');return 'pcp_active_job_by_printer_v1577_'+normalized;}
const u1ActiveWriteState=new Map();
function u1JobThumbnailKeyForIp(ip){const normalized=String(ip||'sin-endpoint').trim().toLowerCase().replace(/[^a-z0-9.-]+/g,'_');return 'pcp_active_job_thumbnail_by_printer_v1_'+normalized;}
function u1WriteActive(job,force=false){
 if(!job)return;
 const ip=String(job.printerIp||u1SelectedPrinterIp()).trim();
 if(!job.printerIp&&ip)job.printerIp=ip;
 if(!job.printerName)job.printerName=u1ResolvePrinterAlias();
 const key=u1JobKeyForIp(ip),thumbnailKey=u1JobThumbnailKeyForIp(ip),now=Date.now();
 // La miniatura base64 se guarda aparte y solo cuando cambia, no en cada
 // actualización periódica del progreso de impresión.
 const thumbnail=typeof job.thumbnailData==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(job.thumbnailData)?job.thumbnailData:'';
 const stable={...job};delete stable.thumbnailData;
 // Persistir telemetría en bloques de cinco minutos; el sondeo frecuente no debe saturar SQLite.
 stable.actualPrintMinute=Math.floor((Number(job.actualPrintSeconds)||0)/300)*5;
 delete stable.actualPrintSeconds;delete stable.lastPrintStatsAt;
 const signature=JSON.stringify(stable),previous=u1ActiveWriteState.get(key);
 const stateChanged=!previous||previous.signature!==signature;
 const thumbnailRecord=thumbnail?JSON.stringify({file:String(job.file||''),data:thumbnail}):'';
 let thumbnailChanged=false;
 try{thumbnailChanged=!!thumbnail&&localStorage.getItem(thumbnailKey)!==thumbnailRecord}catch(_){}
 if(!force&&previous&&(!stateChanged||now-previous.at<30000)&&!thumbnailChanged)return;
 try{
  if(thumbnailChanged)localStorage.setItem(thumbnailKey,thumbnailRecord);
  const persisted={...job};delete persisted.thumbnailData;delete persisted.lastPrintStatsAt;
  localStorage.setItem(key,JSON.stringify(persisted));
  u1ActiveWriteState.set(key,{signature,at:now});
 }catch(e){console.warn('[PCP] No se pudo guardar trabajo por impresora',e);}
}
function u1LocalizeRuntimeError(value){
 const raw=String(value||'').trim();if(!raw)return '';
 const t=k=>window.PCP_I18N?.t(k)||k;
 if(/(?:GetResponse|Error en el servidor remoto|remote server returned|404|not found|no se encontr[oó])/i.test(raw)&&/(?:404|no se encontr[oó]|not found)/i.test(raw))return t('El servidor no encontró el archivo G-code solicitado. Comprueba la ruta del archivo y vuelve a intentarlo.');
 if(/(?:502|bad gateway|gateway error|puente no disponible)/i.test(raw))return t('El servidor local de la impresora no responde (error 502). Comprueba que esté iniciado y vuelve a intentarlo.');
 if(/(?:AbortError|aborted|timed out|timeout|tiempo de espera)/i.test(raw))return t('Se agotó el tiempo de espera al consultar la impresora. Comprueba la conexión y vuelve a intentarlo.');
 if(/(?:Failed to fetch|NetworkError|fetch failed|error de red)/i.test(raw))return t('No se pudo conectar con el servidor local de la impresora. Comprueba la conexión.');
 const translated=window.PCP_I18N?.t(raw);return translated&&translated!==raw?translated:raw;
}
function u1SetNote(msg){const el=$('u1-error');if(!el)return;let text=u1LocalizeRuntimeError(msg);const translated=window.PCP_I18N?.t('impresión cancelada · coste parcial');if(translated&&translated!=='impresión cancelada · coste parcial')text=text.replace(/impresión cancelada · coste parcial/gi,translated);el.textContent=text;el.dataset.persistentNote='true';}
function u1Esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function u1SpoolUnitGrams(sp){if(!sp||typeof sp!=='object')return [];const q=Math.max(1,Math.floor(Number(sp.quantity)||1));if(Array.isArray(sp.remainingBySpool)&&sp.remainingBySpool.length===q)return sp.remainingBySpool.map(v=>Math.max(0,Number(v)||0));return Array(q).fill(Math.max(0,Number(sp.remaining)||0));}
function u1RenderConsumption(jobOverride){
 const body=$('u1-consumption-rows'),summary=$('u1-consumption-summary'),total=$('u1-consumption-total');if(!body||!summary||!total)return;
 let rows=[];try{rows=(jobOverride&&Array.isArray(jobOverride.items)&&jobOverride.items.length)?jobOverride.items:((typeof getFilaments==='function')?getFilaments():[])}catch(e){}
 if(!rows.length){try{const d=window.PCP_INTEGRATION_DATA||(window.PCP_INTEGRATION_DATA&&window.PCP_INTEGRATION_DATA.data);if(d&&Array.isArray(d.filaments)){rows=d.filaments.map(f=>({name:f.name||f.material||'Filamento',material:f.material||f.name||'Filamento',grams:Math.max(0,Number(f.grams)||0),color:f.color||f.hex||f.colorHex||'',colorName:f.colorName||'',spoolIndex:''}));}}catch(e){}}
 const spools=u1Spools();
 const t=k=>window.PCP_I18N?.t(k)||k;
 // Recuperar selecciones pendientes y sincronizar las elecciones de slots
 // con cada fila de consumo antes de calcular el coste mostrado.
 if(jobOverride&&Array.isArray(jobOverride.items)&&jobOverride.items.length){
  const printerIp=String(jobOverride.printerIp||u1SelectedPrinterIp()||'');
  let pendingApplied=0;try{pendingApplied=u1ApplyPendingLiveSpoolAssignments(jobOverride.items,spools,printerIp)}catch(error){console.warn('[PCP Monitor] No se pudieron recuperar asignaciones pendientes al mostrar el consumo',error)}
  const physicalAssignments=(jobOverride.items||[]).filter(item=>item&&item.physicalSpoolSlot&&item.spoolId).map(item=>[String(item.physicalSpoolSlot),String(item.spoolId)]);
  if(physicalAssignments.length){jobOverride.liveSlotSpoolAssignments=jobOverride.liveSlotSpoolAssignments||{};for(const [slot,id] of physicalAssignments)jobOverride.liveSlotSpoolAssignments[slot]=id;}
  const mappedApplied=u1SyncLiveChannelAssignments(jobOverride,spools);
  if(pendingApplied||mappedApplied||physicalAssignments.length)try{u1WriteActive(jobOverride,true)}catch(error){console.warn('[PCP Monitor] No se pudieron persistir las bobinas sincronizadas con el consumo',error)}
 }
 let sum=0,assigned=0,missing=0,autoAssigned=false;
 const html=rows.map((f,rowIndex)=>{const grams=Math.max(0,Number(f.grams)||0);sum+=grams;let idx=null;const resolvedSpool=u1ResolveSpool(f,spools);if(resolvedSpool.spool){idx=resolvedSpool.index;if(resolvedSpool.spool.id!=null){f.spoolId=resolvedSpool.spool.id;f.selectedSpoolId=resolvedSpool.spool.id;f.spoolIndex=idx;}}
 const compatible=grams>0?u1SpoolCandidates(f,spools).map(x=>({sp:x.spool,i:x.index,d:x.distance,exact:x.exact,familyMatch:x.familyMatch})):[];const costResolution=grams>0?window.PCPMonitorU1Utils?.resolveSpoolForCost?.(f,spools,{maxHueDifference:12,maxNeutralValueDifference:0.08}):null;if(costResolution?.ready&&costResolution.spool){idx=costResolution.index;f.spoolIndex=idx;f.spoolId=costResolution.spool.id??null;f.selectedSpoolId=costResolution.spool.id??null;if(costResolution.autoAssigned)autoAssigned=true;}
 // Una selección manual es explícita: debe prevalecer aunque el HEX de la bobina
 // sea distinto del G-code (por ejemplo, rojo intenso para un rojo aproximado).
 const selectedSpool=idx!==null?spools[idx]:null;const selectedUnits=selectedSpool?u1SpoolUnitGrams(selectedSpool):[];const selectedStock=selectedUnits.reduce((a,v)=>a+v,0);
 const gcodeColor=f.color||f.hex||f.colorHex||f.colorName||'';
 const selectedColor=selectedSpool?window.PCPMonitorU1Utils?.spoolColorHex?.(selectedSpool)||'':'';
 const selectedMatchesGcode=!!(selectedSpool&&selectedColor&&gcodeColor
   &&window.PCPMonitorU1Utils?.materialCompatible?.(f.material||f.name,selectedSpool.material)
   &&window.PCPMonitorU1Utils?.sameColorFamily?.(gcodeColor,selectedColor,{maxHueDifference:12,maxNeutralValueDifference:0.08}));
 const candidateIndexes=selectedSpool
   ?(selectedMatchesGcode?[idx,...compatible.map(x=>x.i)]:[idx])
   :compatible.map(x=>x.i);
 // Keep the original inventory indexes (assignments persist by index), but
 // discard invalid indexes or empty legacy slots before reading spool fields.
 const combinedCandidateIndexes=[...new Set(candidateIndexes)].filter(index=>
   Number.isInteger(index)&&index>=0&&index<spools.length&&spools[index]&&typeof spools[index]==='object'
 );
 const combinedCompatibleStock=combinedCandidateIndexes.reduce((sum,index)=>sum+u1SpoolUnitGrams(spools[index]).reduce((a,v)=>a+v,0),0);
 const combinedCompatibleCount=combinedCandidateIndexes.filter(index=>u1SpoolUnitGrams(spools[index]).reduce((a,v)=>a+v,0)>0).length;
 const combinedShortage=Math.max(0,grams-combinedCompatibleStock);
 let spoolName=window.PCP_I18N?.t('Sin asignar')||'Sin asignar',status=window.PCP_I18N?.t('Sin asignar')||'Sin asignar',stock=0,isAssigned=false;const selectedHasCost=!!(selectedSpool&&window.PCPMonitorU1Utils?.spoolHasValidCost?.(selectedSpool));if(selectedSpool){const rawColor=String(selectedSpool.colorName||selectedSpool.color||'');const displayColor=window.PCP_I18N?.colorDisplay?window.PCP_I18N.colorDisplay(rawColor):rawColor;spoolName=[selectedSpool.brand||'',selectedSpool.material||'',displayColor].filter(Boolean).join(' · ');if(!selectedHasCost){status=window.PCP_I18N?.t('Sin precio')||'Sin precio';missing++}else if(combinedCompatibleStock+0.0001>=grams){isAssigned=true;status=window.PCP_I18N?.t('Asignada')||'Asignada';assigned++}else{status=window.PCP_I18N?.t('Stock insuficiente')||'Stock insuficiente';missing++}}else if(compatible.length){spoolName=window.PCP_I18N?.format('Variantes compatibles disponibles: {count}',{count:compatible.length})||('Variantes compatibles disponibles: '+compatible.length);status=window.PCP_I18N?.t('Selecciona marca y tono de la bobina')||'Selecciona marca y tono de la bobina';missing++}else if(grams>0){missing++}
 const needsChoice=grams>0&&(!selectedSpool||!selectedHasCost||combinedShortage>0);
 const alternateAlreadySelected=!!(jobOverride&&jobOverride.items&&jobOverride.items[rowIndex]&&jobOverride.items[rowIndex].alternateSpoolSelected);
 // La alternativa manual sigue disponible si la bobina elegida no cubre todo
 // el consumo. Se muestran primero tonos similares y, por separado, otros tonos
 // del mismo material que el usuario puede confirmar explícitamente.
 const choicePending=needsChoice&&!alternateAlreadySelected;
 const alternatives=choicePending?u1SpoolCandidates(f,spools).filter(x=>x.index!==idx).slice(0,8).map(x=>({sp:x.spool,i:x.index,d:x.distance,exact:x.exact})):[];
 const utilsForManual=window.PCPMonitorU1Utils;
 const compatibleMaterial=String(f.material||f.name||'');
 const manualAlternatives=choicePending?spools.map((sp,i)=>({sp,i,remaining:u1SpoolUnitGrams(sp).reduce((a,v)=>a+v,0)}))
  .filter(x=>x.sp&&typeof x.sp==='object'&&x.i!==idx&&x.remaining>0&&!alternatives.some(a=>a.i===x.i)&&!!utilsForManual?.materialCompatible?.(compatibleMaterial,x.sp.material||''))
  .sort((a,b)=>b.remaining-a.remaining).slice(0,10):[];
 const createSpoolBtn=choicePending&&!selectedSpool?`<button type="button" data-u1-create-spool="${rowIndex}" style="display:block;margin-top:5px;font-size:11px;padding:5px 7px;border:1px solid #0f766e;border-radius:6px;background:#d1fae5;color:#064e3b;cursor:pointer">${t("＋ Crear bobina en inventario")}</button>`:'';
 const editSpoolBtn=selectedSpool&&!selectedHasCost?`<button type="button" data-u1-edit-spool="${rowIndex}" data-u1-spool-id="${u1Esc(String(selectedSpool.id||''))}" data-u1-spool-index="${Number(idx)}" style="display:block;margin-top:5px;font-size:11px;padding:5px 7px;border:1px solid #d69e2e;border-radius:6px;background:#594018;color:#fff7df;cursor:pointer">${t("Completar precio de esta bobina")}</button>`:'';
 const similarSelect=alternatives.length?`<div style="margin-top:5px;font-size:10px;color:#b9c9df">${t("Bobinas alternativas por material y color similar")}</div><select data-u1-alt-select="${rowIndex}" aria-label="${t("Bobinas alternativas por material y color similar")}" style="display:block;box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin-top:4px;padding:5px 6px;border:1px solid #64748b;border-radius:6px;background:#172033;color:#f8fafc;font-size:11px"><option value="">${t("Bobinas alternativas por material y color similar")}</option>${alternatives.map(({sp,i})=>`<option value="${i}">${u1Esc([sp.brand||'Sin marca',sp.material||f.material||'',sp.colorName||sp.color||''].filter(Boolean).join(' · '))} · ${(u1SpoolUnitGrams(sp).reduce((a,v)=>a+v,0)).toFixed(1)} g</option>`).join('')}</select>`:'';
 const manualSelect=manualAlternatives.length?`<div style="margin-top:6px;font-size:10px;color:#fbbf24">${t("Asignación manual: confirma que esta es la bobina realmente utilizada")}</div><select data-u1-alt-select="${rowIndex}" aria-label="${t("Asignación manual: confirma que esta es la bobina realmente utilizada")}" style="display:block;box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin-top:4px;padding:5px 6px;border:1px solid #b7791f;border-radius:6px;background:#332719;color:#fff7ed;font-size:11px"><option value="">${t("Elegir otra bobina del mismo material")}</option>${manualAlternatives.map(({sp,i,remaining})=>`<option value="${i}">${u1Esc([sp.brand||'Sin marca',sp.material||f.material||'',sp.colorName||sp.color||''].filter(Boolean).join(' · '))} · ${remaining.toFixed(1)} g</option>`).join('')}</select>`:'';
 const buttons=choicePending?(editSpoolBtn+similarSelect+manualSelect+(!selectedSpool&&!alternatives.length&&!manualAlternatives.length?`<div style="font-size:10px;color:#fbbf24;margin-top:4px">${t("No hay bobinas alternativas con stock y color similar.")}</div>`:'')+createSpoolBtn):'';
 const selectedNote=jobOverride&&jobOverride.items&&jobOverride.items[rowIndex]&&jobOverride.items[rowIndex].alternateSpoolSelected?`<div style="font-size:11px;color:#86efac;margin-top:4px">${t("Alternativa seleccionada para esta impresión")}</div>`:'';
 const stockDetail=grams>0
   ?`<small style="display:block;color:${combinedShortage>0?'#fbbf24':'#6ee7b7'};margin-top:4px">${u1Esc(window.PCP_I18N?.format?.('Stock compatible combinado: {available} g de {count} bobinas',{available:combinedCompatibleStock.toFixed(1),count:combinedCompatibleCount})||('Stock compatible combinado: '+combinedCompatibleStock.toFixed(1)+' g de '+combinedCompatibleCount+' bobinas'))}${combinedShortage>0?u1Esc(window.PCP_I18N?.format?.('; faltan {missing} g',{missing:combinedShortage.toFixed(1)})||('; faltan '+combinedShortage.toFixed(1)+' g')):''}</small>`:'';
 const rawMaterial=String(f.material||f.name||'Filamento');
 const colorValue=String(f.color||f.hex||f.colorHex||'');
 const parsedColor=window.PCPColorUtils?.parseHex(colorValue)||window.PCPColorUtils?.parseHex(rawMaterial);
 const displayHex=parsedColor?.rgb||'';
 const materialLabel=rawMaterial.replace(/\s*[·|,/:-]?\s*#?[0-9a-f]{6}(?:[0-9a-f]{2})?\b/ig,'').trim()||'Filamento';
 const suppliedName=String(f.colorName||'').trim();
 const assignedSpool=idx!==null?spools[idx]:null;const spoolColorName=assignedSpool?String(assignedSpool.colorName||assignedSpool.color||'').trim():'';const colorName=suppliedName&&!window.PCPColorUtils?.parseHex(suppliedName)?suppliedName:(spoolColorName&&!window.PCPColorUtils?.parseHex(spoolColorName)?spoolColorName:(parsedColor?window.PCPColorUtils.namedColor(parsedColor.rgb):''));
 const cleanMaterial=materialLabel.replace(/(?:\s*[·|,/:-]?\s*#?[0-9a-f]{3,8}\b)+/ig,'').trim()||'Filamento';
 const label=[cleanMaterial,colorName,displayHex].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
 return `<tr><td>${u1Esc(label)}<div class="${(isAssigned?'u1-ok':'u1-warn')}">${u1Esc(status)}</div></td><td>${u1Esc(spoolName)}${stockDetail}${selectedNote}${buttons}</td><td>${grams.toFixed(1)}</td></tr>`}).join('');
 body.innerHTML=html||'<tr><td colspan="3">'+(window.PCP_I18N?.t('No hay filamentos del trabajo disponibles. Carga o vuelve a enviar el G-code desde Orca.')||'No hay filamentos del trabajo disponibles. Carga o vuelve a enviar el G-code desde Orca.')+'</td></tr>';
 summary.textContent=rows.length?(window.PCP_I18N?.format('Resumen de filamentos: {count} · asignados correctamente: {assigned} · pendientes de revisar: {missing}',{count:rows.length,assigned,missing})||`${rows.length} ${t('filamento(s)')} · ${assigned} ${t("asignación(es) correctas")} · ${missing} ${t("pendiente(s) de revisar")}`):(window.PCP_I18N?.t('Orca aún no ha proporcionado los materiales de este trabajo.')||'Orca aún no ha proporcionado los materiales de este trabajo.');
 total.textContent=rows.length?(window.PCP_I18N?.format('Total previsto: {grams} g',{grams:sum.toFixed(1)})||`${t('Total previsto')}: ${sum.toFixed(1)} g`):`${t('Total previsto')}: —`;if(autoAssigned&&jobOverride&&Array.isArray(jobOverride.items))try{u1WriteActive(jobOverride,true)}catch(_){}
 if(!body.dataset.altHandler){body.dataset.altHandler='1';body.addEventListener('click',e=>{const edit=e.target.closest('[data-u1-edit-spool]');if(edit){const row=Number(edit.dataset.u1EditSpool),job=u1ReadActive(),allSpools=u1Spools(),spoolIndex=Number(edit.dataset.u1SpoolIndex),spool=allSpools.find(sp=>String(sp?.id??'')===String(edit.dataset.u1SpoolId||''))||(Number.isInteger(spoolIndex)?allSpools[spoolIndex]:null);if(!spool)return;const f=job?.items?.[row]||{};window.PCPOpenQuickSpoolDialog?.({source:'monitor-edit',editSpoolId:String(spool.id||''),editSpoolIndex:spoolIndex,index:row,material:spool.material||f.material||f.name||'PETG',hex:spool.hex||spool.colorHex||f.color||f.hex||'#888888',brand:spool.brand||'',initialGrams:Number(spool.initial??spool.initialGrams)||1000,defaultPrice:Number(spool.price??spool.purchasePrice??spool.buyPrice)||0});return;}const create=e.target.closest('[data-u1-create-spool]');if(create){const row=Number(create.dataset.u1CreateSpool),job=u1ReadActive();if(!job||!Array.isArray(job.items)||!job.items[row])return;const f=job.items[row];let hex=String(f.color||f.hex||'').trim().toUpperCase().replace(/^#/,'');if(/^[0-9A-F]{8}$/.test(hex))hex=hex.slice(0,6);if(!/^[0-9A-F]{6}$/.test(hex)){alert(t('No se puede crear la bobina: el color del G-code no es un HEX válido de 6 u 8 dígitos.'));return;}const colorHex='#'+hex;const materialRaw=String(f.material||f.name||'PLA').trim();const material=materialRaw.replace(/\s*#?[0-9A-F]{6}\b/ig,'').replace(/[·|,:-]+$/,'').trim()||'PLA';window.PCPOpenQuickSpoolDialog?.({index:row,material,hex:colorHex,grams:Number(f.grams)||0,source:'monitor',jobId:job.id});return;}const btn=e.target.closest('[data-u1-alt-spool]');if(!btn)return;const idx=Number(btn.dataset.u1AltSpool),row=Number(btn.dataset.u1AltRow),job=u1ReadActive();if(!job||!Array.isArray(job.items)||!job.items[row]||!spools[idx])return;job.items[row].spoolIndex=idx;job.items[row].spoolId=spools[idx].id??null;job.items[row].selectedSpoolId=spools[idx].id??null;job.items[row].alternateSpoolSelected=true;try{u1WriteActive(job,true);}catch(_){}u1RenderConsumption(job);u1SetNote(t('Bobina alternativa asignada a este material para la impresión actual.'));});}
 if(!body.dataset.altChangeHandler){body.dataset.altChangeHandler='1';body.addEventListener('change',e=>{const sel=e.target.closest('[data-u1-alt-select]');if(!sel||sel.value==='')return;const idx=Number(sel.value),row=Number(sel.dataset.u1AltSelect),job=u1ReadActive();if(!job||!Array.isArray(job.items)||!job.items[row]||!spools[idx])return;job.items[row].spoolIndex=idx;job.items[row].spoolId=spools[idx].id??null;job.items[row].selectedSpoolId=spools[idx].id??null;job.items[row].alternateSpoolSelected=true;try{u1WriteActive(job,true);}catch(_){}u1RenderConsumption(job);u1SetNote(t('Bobina alternativa asignada a este material para la impresión actual.'));});}
}

function u1ReadActive(){try{const ip=u1SelectedPrinterIp(),key=u1JobKeyForIp(ip),saved=localStorage.getItem(key);if(saved){const job=JSON.parse(saved);if(job&&((!ip&&!job.printerIp)||(ip&&String(job.printerIp||'').trim()===ip))){if(!job.thumbnailData){try{const rawThumb=localStorage.getItem(u1JobThumbnailKeyForIp(ip));if(rawThumb){if(/^data:image\/(?:png|jpeg|webp);base64,/i.test(rawThumb))job.thumbnailData=rawThumb;else{const thumbRecord=JSON.parse(rawThumb);if(thumbRecord&&String(thumbRecord.file||'')===String(job.file||''))job.thumbnailData=String(thumbRecord.data||'')}}}catch(_){}}return job;}}const legacy=JSON.parse(localStorage.getItem(JOB_KEY)||'null');if(legacy){const legacyIp=String(legacy.printerIp||'').trim();if(legacyIp&&ip&&legacyIp===ip){u1WriteActive(legacy);return legacy;} /* Los trabajos heredados sin IP no se reasignan automáticamente al cambiar de impresora. */}return null;}catch(e){return null}}
function u1Spools(){try{return JSON.parse(localStorage.getItem('pcp_spools')||'[]')}catch(e){return []}}
function u1ResolveSpool(item,spools){const utils=window.PCPMonitorU1Utils;if(utils)return utils.resolveSpool(item,spools||u1Spools());const list=spools||u1Spools();const id=item&&(item.spoolId??item.selectedSpoolId);if(id!=null&&id!==''){const at=list.findIndex(x=>String(x.id??'')===String(id));if(at>=0)return {spool:list[at],index:at}}const n=item&&item.spoolIndex;if(n!==''&&n!=null&&Number.isInteger(Number(n))&&Number(n)>=0&&Number(n)<list.length)return {spool:list[Number(n)],index:Number(n)};return {spool:null,index:-1}}
function u1SpoolCandidates(filament,spools,options={}){const utils=window.PCPMonitorU1Utils;if(utils)return utils.findSpoolCandidates(filament,spools,{maxHueDifference:Number(options.maxHueDifference??12),maxNeutralValueDifference:Number(options.maxNeutralValueDifference??0.08)}).filter(item=>utils.spoolHasValidCost?.(item.spool)&&item.remaining>0);return []}
// Los slots CFS físicos se guardan por separado de los canales de extrusor.
// La selección se materializa en la fila de consumo antes de calcular o registrar.
function u1SyncLiveChannelAssignments(job,spools){
 if(!job||!Array.isArray(job.items)||!job.items.length)return 0;
 const utils=window.PCPMonitorU1Utils;
 return Number(utils?.applyChannelAssignments?.(job.items,Array.isArray(spools)?spools:u1Spools(),job.liveChannelSpoolAssignments||{}))||0;
}
function u1AssignLiveSpoolToJob(filament,spoolIndex){
 const spools=u1Spools();let spool=spools[Number(spoolIndex)];if(!spool)return false;
 if(!spool.id){spool.id=window.PCPMonitorU1Utils?.createSpoolId?.()||('spool-'+Date.now().toString(36));u1SaveSpools(spools);}
 const utils=window.PCPMonitorU1Utils,ip=u1SelectedPrinterIp(),channel=String(utils?.normalizeFilamentChannel?.(filament)||(filament?.channel??filament?.slot??''));
 const physicalSlot=!!utils?.isPhysicalSlotSource?.(filament),crealityCfs=String(filament?.source||'').toLowerCase()==='creality-cfs-box';
 const job=u1ReadActive(),pendingKey='pcp_u1_live_spool_pending_assignments_v331';
 let currentPending={};try{currentPending=JSON.parse(localStorage.getItem(pendingKey)||'{}')?.[ip]||{}}catch(_){currentPending={}}
 const persistPending=()=>{try{const all=JSON.parse(localStorage.getItem(pendingKey)||'{}');all[ip]=all[ip]||{};all[ip][channel||'unknown']={spoolId:String(spool.id),material:String(filament?.material||spool.material||''),color:String(filament?.color||filament?.hex||utils?.spoolColorHex?.(spool)||spool.hex||spool.colorHex||spool.color||''),channel,source:String(filament?.source||''),channelKind:physicalSlot?'physical-slot':'extruder-channel',createdAt:Date.now()};localStorage.setItem(pendingKey,JSON.stringify(all));}catch(e){console.warn('[PCP Monitor] No se pudo guardar la asignación pendiente',e)}const grid=typeof document!=='undefined'?document.getElementById('u1-live-filament-grid'):null;if(grid){grid.dataset.liveSignature='';u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS||[]);}};
 const clearPending=()=>{try{const all=JSON.parse(localStorage.getItem(pendingKey)||'{}');if(all[ip]){delete all[ip][channel||'unknown'];if(!Object.keys(all[ip]).length)delete all[ip];localStorage.setItem(pendingKey,JSON.stringify(all));}}catch(e){console.warn('[PCP Monitor] No se pudo limpiar la asignación pendiente',e)}};
 if(physicalSlot&&utils?.getCfsSpoolReservationChannels){
  const reservations=utils.getCfsSpoolReservationChannels(job,currentPending),occupied=reservations.get(String(spool.id||''));
  const otherSlot=occupied&&Array.from(occupied).find(slot=>String(slot)!==channel);
  if(otherSlot){u1SetNote(window.PCP_I18N?.format('Esta bobina ya está asignada al slot {slot} de la impresora. Selecciona otra bobina.',{slot:otherSlot})||('Esta bobina ya está asignada al slot '+otherSlot+' de la impresora. Selecciona otra bobina.'));return false;}
 }
 if(!job||!Array.isArray(job.items)||!job.items.length){persistPending();u1SetNote(window.PCP_I18N?.t('Bobina guardada para este canal. Se asociará al G-code cuando se lea su consumo.')||'Bobina guardada para este canal. Se asociará al G-code cuando se lea su consumo.');return true;}
 const matchInput={...filament,channel,source:String(filament?.source||''),material:filament?.material||spool.material,color:filament?.color||filament?.hex||utils?.spoolColorHex?.(spool)||spool.hex||spool.colorHex||spool.color||''};
 const selectedCfsSpools=u1CfsSelectedSpoolsBySlot(job,spools,currentPending);if(crealityCfs)selectedCfsSpools[channel]=spool;
 const globalMap=crealityCfs?(utils?.matchCrealityCfsSlotsToFilaments?.(job.items,window.PCP_U1_LIVE_FILAMENTS||[],{selectedSpoolsBySlot:selectedCfsSpools,toolSlotMap:window.PCP_CREALITY_CFS_TOOL_SLOT_MAP})||{bySlot:{}}):null;
 const matched=crealityCfs?(globalMap?.bySlot?.[channel]||[]):(utils?.findFilamentMatches?.(job.items,matchInput)||[]);
 if(!matched.length){persistPending();u1SetNote(window.PCP_I18N?.t('Bobina guardada para este canal, pero no se ha podido identificar una línea de consumo compatible todavía. Se volverá a intentar al leer el G-code.')||'Bobina guardada para este canal, pero no se ha podido identificar una línea de consumo compatible todavía. Se volverá a intentar al leer el G-code.');return true;}
 const assigned=[];
 for(const rowIndex of matched){
  const item=job.items[rowIndex];if(!item)continue;
  if(physicalSlot&&item.physicalSpoolManual===true&&String(item.physicalSpoolSlot||'')!==channel)continue;
  item.spoolIndex=Number(spoolIndex);item.spoolId=spool.id;item.selectedSpoolId=spool.id;item.alternateSpoolSelected=true;
  if(physicalSlot){
   // CFS = posición de bobina. No escribir el número del slot como Tn/extrusor.
   item.physicalSpoolSlot=channel;item.physicalSpoolSource=String(filament.source||'creality-cfs-box');
  }
  assigned.push(rowIndex);
 }
 if(assigned.length){
  if(physicalSlot){
   // El slot solo puede tener una fila de consumo asociada. Limpiar asociaciones
   // automáticas antiguas del mismo slot sin tocar vínculos manuales de otros.
   for(let i=0;i<job.items.length;i++){
    const item=job.items[i];if(assigned.includes(i)||String(item?.physicalSpoolSlot||'')!==channel)continue;
    if(item.physicalSpoolManual===true)continue;
    delete item.physicalSpoolSlot;delete item.physicalSpoolSource;
    if(String(item.spoolId??item.selectedSpoolId??'')!==String(spool.id)){
     item.spoolIndex=null;item.spoolId=null;item.selectedSpoolId=null;item.alternateSpoolSelected=false;
    }
   }
   job.liveChannelSpoolAssignments={};job.liveSlotSpoolAssignments=job.liveSlotSpoolAssignments||{};job.liveSlotSpoolAssignments[channel]=String(spool.id);
  }else{
   job.liveChannelSpoolAssignments=job.liveChannelSpoolAssignments||{};if(channel)job.liveChannelSpoolAssignments[channel]=String(spool.id);
  }
  clearPending();u1WriteActive(job,true);u1RenderConsumption(job);if(typeof u1RetryPendingCompletedDeduction==='function')u1RetryPendingCompletedDeduction(true,job.file);const grid=typeof document!=='undefined'?document.getElementById('u1-live-filament-grid'):null;if(grid){grid.dataset.liveSignature='';u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS||[])}u1SetNote(window.PCP_I18N?.format('Bobina asignada al consumo: {brand} · {color}.',{brand:spool.brand||'—',color:spool.colorName||spool.color||'—'})||('Bobina asignada al consumo: '+(spool.brand||'—')+' · '+(spool.colorName||spool.color||'—')));return true;
 }
 persistPending();u1SetNote(window.PCP_I18N?.t('La bobina se guardó, pero las líneas compatibles ya tienen otra bobina asignada. Revisa el consumo antes de contabilizar.')||'La bobina se guardó, pero las líneas compatibles ya tienen otra bobina asignada. Revisa el consumo antes de contabilizar.');return true;
}
function u1ApplyPendingLiveSpoolAssignments(items,spools,printerIp){
 const key='pcp_u1_live_spool_pending_assignments_v331';let all={};try{all=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch(_){ }
 const ip=String(printerIp||''),pending={...(all[ip]||{})},utils=window.PCPMonitorU1Utils,stock=Array.isArray(spools)?spools:u1Spools();
 if(!Object.keys(pending).length||!utils?.applyPendingAssignments)return 0;
 let applied=0;
 // Recuperar primero las selecciones de CFS usando el mapa global material/color.
 const cfsEntries=Object.entries(pending).filter(([,entry])=>entry&&String(entry.source||'').toLowerCase()==='creality-cfs-box');
 if(cfsEntries.length){
  const selectedCfsSpools=u1CfsSelectedSpoolsBySlot({items},stock,pending);
  const mapping=utils.matchCrealityCfsSlotsToFilaments?.(items,window.PCP_U1_LIVE_FILAMENTS||[],{selectedSpoolsBySlot:selectedCfsSpools,toolSlotMap:window.PCP_CREALITY_CFS_TOOL_SLOT_MAP})||{bySlot:{}};
  for(const [keyChannel,entry] of cfsEntries){
   const channel=String(entry.channel||keyChannel||'');
   const spoolIndex=stock.findIndex(spool=>String(spool?.id||'')===String(entry.spoolId||''));
   const indexes=mapping.bySlot?.[channel]||[];
   if(spoolIndex<0||!indexes.length)continue;
   let appliedForSlot=0;
   for(const rowIndex of indexes){
    const item=items[rowIndex];if(!item||Number(item.grams)<=0)continue;
    if(item.physicalSpoolManual===true&&String(item.physicalSpoolSlot||'')!==channel)continue;
    item.spoolIndex=spoolIndex;item.spoolId=stock[spoolIndex].id;item.selectedSpoolId=stock[spoolIndex].id;
    item.alternateSpoolSelected=true;item.physicalSpoolSlot=channel;item.physicalSpoolSource='creality-cfs-box';
    appliedForSlot++;applied++;
   }
   if(appliedForSlot)delete pending[keyChannel];
  }
 }
 // Las asignaciones de extrusores y otros sistemas multicolor conservan su
 // comportamiento histórico; se excluyen del paso genérico las entradas CFS.
 const ordinary={};for(const [keyChannel,entry] of Object.entries(pending)){
  if(entry&&String(entry.source||'').toLowerCase()==='creality-cfs-box')continue;
  ordinary[keyChannel]=entry;
 }
 const result=utils.applyPendingAssignments(items,stock,ordinary,Date.now());
 applied+=Number(result.applied)||0;
 const remaining={...result.pending};
 for(const [keyChannel,entry] of Object.entries(pending)){
  if(entry&&String(entry.source||'').toLowerCase()==='creality-cfs-box'){
   const channel=String(entry.channel||keyChannel||'');
   if(remaining[keyChannel]===undefined&&!(mappingHasPhysicalPending(items,channel,entry.spoolId)))continue;
   remaining[keyChannel]=entry;
  }
 }
 if(Object.keys(remaining).length)all[ip]=remaining;else delete all[ip];
 try{localStorage.setItem(key,JSON.stringify(all))}catch(_){ }
 return applied;
}
function mappingHasPhysicalPending(items,channel,spoolId){
 return !(Array.isArray(items)?items:[]).some(item=>String(item?.physicalSpoolSlot||'')===String(channel)&&String(item?.spoolId??item?.selectedSpoolId??'')===String(spoolId||''));
}
function u1SaveSpools(a){try{if(window.STORE&&typeof STORE.set==='function')return STORE.set('pcp_spools',JSON.stringify(a));localStorage.setItem('pcp_spools',JSON.stringify(a));return true}catch(e){return false}}
function u1RepairCancelledAccountingAliases(){
 try{
  const raw=localStorage.getItem('pcp_accounting_moves');if(!raw)return false;
  const moves=JSON.parse(raw);if(!Array.isArray(moves))return false;
  const alias=u1ResolvePrinterAlias();if(!alias)return false;
  let changed=false;
  for(const move of moves){
   if(!move||!(move.cancelled===true||/impresi[oó]n cancelada|cancelled print|impression annul[ée]e|druck abgebrochen|stampa annullata/i.test(String(move.concept||'')+' '+String(move.notes||''))))continue;
   const current=String(move.printerName||move.printer||move.machineName||'').trim();
   if(!current||/^(sin impresora asignada|unassigned|no printer assigned)$/i.test(current)){
    move.printerName=alias;move.printer=alias;move.machineName=alias;
    if(typeof move.notes==='string')move.notes=move.notes.replace(/^(?:Snapmaker\s*U1|Sin impresora asignada|Unassigned|No printer assigned)\s*·/i,alias+' ·');
    changed=true;
   }
  }
  if(changed){localStorage.setItem('pcp_accounting_moves',JSON.stringify(moves));try{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'))}catch(_){}}
  return changed;
 }catch(e){console.warn('[PCP] No se pudieron reparar los alias de impresiones canceladas',e);return false}
}
function u1PrinterOptionName(ip){
 try{
  const select=document.getElementById('pcpU1PrinterSelect');
  const option=Array.from(select?.options||[]).find(item=>String(item.value||'').trim()===String(ip||'').trim());
  if(!option)return '';
  const explicit=String(option.dataset?.printerName||option.dataset?.alias||option.dataset?.name||'').trim();
  if(explicit)return explicit;
  const label=String(option.textContent||option.label||'').trim();
  if(!label||label===String(ip||'').trim())return '';
  return label.replace(/\s*[—–|]\s*(?:https?:\/\/)?(?:\d{1,3}\.){3}\d{1,3}.*$/,'').trim()||label;
 }catch(_){return '';}
}
function u1ResolvePrinterAlias(ipHint=''){
 try{
  const aliases=JSON.parse(localStorage.getItem('pcp_u1_printer_aliases')||'{}');
  const selected=document.getElementById('pcpU1PrinterSelect');
  const selectedIp=String(selected?.value||'').trim();
  const ip=String(ipHint||selectedIp||'').trim();
  // An explicit printer IP always wins over the visible monitor title. The title
  // can still belong to the A1/U1 while the background poll is checking the i7.
  if(ip&&typeof aliases[ip]==='string'&&aliases[ip].trim())return aliases[ip].trim();
  if(ip){
   const optionName=u1PrinterOptionName(ip);
   if(optionName)return optionName;
   if(ipHint)return ip;
  }
  const title=String(document.getElementById('u1-monitor-title')?.textContent||'').replace(/\s*[·|]\s*MONITOR\s*$/i,'').trim();
  if(title&&!/^(snapmaker\s*u1|monitor)$/i.test(title))return title;
  if(!ip){
   const values=Object.values(aliases).filter(value=>typeof value==='string'&&value.trim());
   if(values.length===1)return values[0].trim();
  }
 }catch(_){}
 return 'Snapmaker U1';
}
function u1NormalizeLogicalToolId(...values){
 for(const value of values){
  if(value===null||value===undefined||String(value).trim()==='')continue;
  if(typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=15)return value;
  const raw=String(value).trim();
  const match=raw.match(/^T?(\d{1,2})$/i);
  if(match){const id=Number(match[1]);if(Number.isInteger(id)&&id>=0&&id<=15)return id;}
 }
 return null;
}
function u1MakeJob(file,identity={}){
 let rows=[];try{if(typeof getFilaments==='function')rows=getFilaments()}catch(e){}
 const clean=String(file||'').split(/[\\/]/).pop();
 // Conserva en el trabajo activo los metadatos visuales y el tiempo que Orca
 // incrustó al abrir la calculadora mediante el puente de integración.
 const integration=window.PCP_INTEGRATION_DATA||{};
 const integrationFilaments=Array.isArray(integration.filaments)?integration.filaments:[];
 const normalizeChannel=window.PCPMonitorU1Utils?.normalizeFilamentChannel;
 const filenameHours=(()=>{const m=clean.match(/(?:^|[_\s-])(?=\d)(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?(?=\.(?:gcode|gco|gc|bgcode)$|$)/i);return m&&m[0]&&/[dhms]/i.test(m[0])?(Number(m[1]||0)*24+Number(m[2]||0)+Number(m[3]||0)/60+Number(m[4]||0)/3600):0})();
 const hours=Math.max(0,Number(integration.hours)||filenameHours);
 const thumbnailData=typeof integration.thumbnailData==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(integration.thumbnailData)?integration.thumbnailData:'';
 const printerIp=String(identity.printerIp||u1SelectedPrinterIp()||'').trim();
 const printerName=String(identity.printerName||u1ResolvePrinterAlias(printerIp)||'').trim();
 return {id:clean+'|'+printerIp+'|'+Date.now(),file:clean,startedAt:new Date().toISOString(),actualPrintSeconds:0,lastPrintStatsAt:null,printingState:'printing',printerName,printerIp,hours,thumbnailData,pieceName:String(integration.pieceName||clean.replace(/\.(gcode|gco|gc|bgcode)$/i,'')).trim(),items:rows.map((f,index)=>{const integrated=integrationFilaments[index]||{};const parsed=window.PCPColorUtils?.parseHex(f.color||integrated.color||integrated.hex||'');const spoolIndex=(f.spoolIndex!==''&&f.spoolIndex!=null&&Number.isInteger(Number(f.spoolIndex)))?Number(f.spoolIndex):null;const spool=(spoolIndex!==null)?u1Spools()[spoolIndex]:null;const channel=normalizeChannel?.(f)??normalizeChannel?.(integrated)??null;const rawToolId=integrated.toolId??integrated.tool_index??integrated.toolIndex??integrated.tool??f.toolId??f.tool_index??f.toolIndex??f.tool;const toolId=u1NormalizeLogicalToolId(rawToolId);const rawFilamentIndex=integrated.filamentIndex??integrated.filament_index??f.filamentIndex??f.filament_index??integrated.tool??f.tool??index;const filamentIndex=Number.isInteger(Number(rawFilamentIndex))&&Number(rawFilamentIndex)>=0?Number(rawFilamentIndex):index;return {name:f.name||integrated.name||'Filamento',grams:Math.max(0,Number(f.grams)||0),spoolIndex,spoolId:spool?.id??null,selectedSpoolId:spool?.id??null,color:parsed?.full||f.color||integrated.color||integrated.hex||'',colorName:f.colorName||integrated.colorName||((parsed)?window.PCPColorUtils.namedColor(parsed.rgb):''),material:f.material||integrated.material||f.name||'Filamento',filamentIndex,toolId,channel,channelName:integrated.channelName??f.channelName??null,channelId:integrated.channelId??f.channelId??null,slot:integrated.slot??f.slot??null,slotId:integrated.slotId??f.slotId??null,filamentChannel:integrated.filamentChannel??f.filamentChannel??integrated.filament_channel??f.filament_channel??null,tool:integrated.tool??f.tool??null,toolIndex:integrated.toolIndex??f.toolIndex??null,extruder:integrated.extruder??f.extruder??null,extruderIndex:integrated.extruderIndex??f.extruderIndex??null}}),deducted:false};
}
function u1StartJob(file,identity={}){
 const printerIp=String(identity.printerIp||u1SelectedPrinterIp()||'').trim();
 const existing=u1ReadActive(); if(existing&&existing.file===file&&String(existing.printerIp||'')===printerIp&&!existing.deducted&&!existing.completedAt)return;
 const job=u1MakeJob(file,identity); if(!job.items.length){u1RenderConsumption(null);u1SetNote(window.PCP_I18N?.format('Trabajo detectado ({file}), pero aún no hay gramos válidos del G-code. PCP volverá a leer el trabajo activo automáticamente y no descontará inventario hasta completar esa lectura.',{file:String(file||'').split(/[\\/]/).pop()})||('Trabajo detectado ('+String(file||'').split(/[\\/]/).pop()+'), pero aún no hay gramos válidos del G-code. PCP volverá a leer el trabajo activo automáticamente y no descontará inventario hasta completar esa lectura.'));return}
 try{u1WriteActive(job);}catch(e){}
 const mapped=job.items.filter(x=>x.spoolIndex!==null&&x.grams>0).length;
 const unmapped=job.items.filter(x=>(x.spoolIndex===null)&&x.grams>0).length;
 u1RenderConsumption(job);u1SetNote((window.PCP_I18N?.format('Trabajo registrado. Bobinas asignadas: {mapped}/{total}. El descuento se intentará al finalizar; consumo estimado del G-code.',{mapped,total:job.items.filter(x=>x.grams>0).length})||('Trabajo registrado. Bobinas asignadas: '+mapped+'/'+job.items.filter(x=>x.grams>0).length+'. El descuento se intentará al finalizar; consumo estimado del G-code.'))+(unmapped?' '+(window.PCP_I18N?.t('Hay filamentos sin bobina asignada y no se descontarán.')||'Hay filamentos sin bobina asignada y no se descontarán.'):''));
}
function u1CompleteJob(file,identity={}){
 let job=u1ReadActive(); if(!job||job.file!==file||job.deducted)return;
 const expectedPrinterIp=String(identity.printerIp||'').trim();
 if(expectedPrinterIp&&String(job.printerIp||'').trim()!==expectedPrinterIp)return;
 // La finalización se registra antes de cualquier intento de descuento.
 if(!job.completedAt){job.completedAt=new Date().toISOString();job.printCompleted=true;try{u1WriteActive(job,true)}catch(e){}}
 // La impresión está terminada aunque el descuento no pueda aplicarse por falta de stock.
 if(!job.completedAt){job.completedAt=new Date().toISOString();job.printCompleted=true;try{u1WriteActive(job,true)}catch(e){}}
 let done=[];try{done=JSON.parse(localStorage.getItem(DONE_KEY)||'[]')}catch(e){}
 if(done.includes(job.id)||job.deductionState==='applied'){job.deducted=true;job.deductionState='applied';try{u1WriteActive(job,true)}catch(e){}u1PublishCompletionNotice(job);return}
 // Reconstruir las asignaciones explícitas del monitor antes de preparar el
 // descuento. El mismo spool elegido en el canal debe recibir el descuento.
 const assignmentSpools=u1Spools();
 const pendingCompletionAssignments=u1ApplyPendingLiveSpoolAssignments(job.items,assignmentSpools,job.printerIp||u1SelectedPrinterIp());
 const mappedCompletionAssignments=u1SyncLiveChannelAssignments(job,assignmentSpools);
 if(pendingCompletionAssignments||mappedCompletionAssignments)try{u1WriteActive(job,true)}catch(e){console.warn('[PCP Monitor] No se pudieron persistir las asignaciones previas al descuento',e)}
 // Recuperación idempotente: si PCP se cerró entre guardar el inventario y confirmar
 // el descuento, se vuelve a escribir el resultado calculado, nunca se resta otra vez.
 if(job.deductionState==='prepared'&&Array.isArray(job.deductionResultSpools)){
  if(!u1SaveSpools(job.deductionResultSpools)){u1SetNote(window.PCP_I18N?.t('No se pudo recuperar el descuento pendiente. El inventario no se ha vuelto a modificar.')||'No se pudo recuperar el descuento pendiente. El inventario no se ha vuelto a modificar.');return}
  done.push(job.id);try{localStorage.setItem(DONE_KEY,JSON.stringify([...new Set(done)].slice(-200)))}catch(_){}
  job.deducted=true;job.deductionState='applied';job.deductionBySpool=job.deductionBySpool||{};delete job.deductionResultSpools;try{u1WriteActive(job,true)}catch(_){}
  u1PublishCompletionNotice(job);return;
 }
 // Reescala el reparto estimado por color/material con la longitud total
 // realmente consumida que informa Moonraker. Se conserva la proporción por
 // material del G-code, pero el total procede de la impresora.
 if(!job.actualConsumptionApplied&&Number(job.actualFilamentUsedMm)>0&&Array.isArray(job.items)&&job.items.length){
  const densityFor=material=>{
   const v=String(material||'').toUpperCase();
   if(/\b(ABS)\b/.test(v))return 1.04;
   if(/\bASA\b/.test(v))return 1.07;
   if(/\bTPU|TPE\b/.test(v))return 1.21;
   if(/\bPA|NYLON\b/.test(v))return 1.14;
   if(/\bPC\b/.test(v))return 1.20;
   if(/\bPETG\b/.test(v))return 1.27;
   return 1.24; // PLA por defecto
  };
  const area=Math.PI*Math.pow(1.75/2,2);
  let predictedLengthMm=0,predictedGrams=0;
  for(const item of job.items){
   const grams=Math.max(0,Number(item.grams)||0);
   if(!grams)continue;
   const gramsPerMm=area*densityFor(item.material||item.name)/1000;
   predictedLengthMm+=grams/gramsPerMm;
   predictedGrams+=grams;
  }
  if(predictedLengthMm>0&&predictedGrams>0){
   const actualLengthMm=Math.max(0,Number(job.actualFilamentUsedMm)||0);
   const correction=Math.max(0,actualLengthMm/predictedLengthMm);
   for(const item of job.items)item.grams=Number((Math.max(0,Number(item.grams)||0)*correction).toFixed(3));
   job.actualConsumptionApplied=true;
   job.actualConsumptionSource='moonraker.print_stats.filament_used';
   job.actualConsumptionCorrection=Number(correction.toFixed(5));
   job.actualConsumptionGrams=Number((predictedGrams*correction).toFixed(2));
   try{u1WriteActive(job,true)}catch(_){}
  }
 }
 const items=job.items.filter(x=>x.grams>0);
 if(!items.length){u1SetNote(t('Impresión finalizada, pero no había consumo de filamento válido. No se modificó el inventario.'));return}
 const spools=u1Spools(), planned={}, remaining=spools.map(sp=>u1SpoolUnitGrams(sp).reduce((a,v)=>a+v,0));
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9+]/g,'');
 const hx=v=>{const raw=String(v||'').trim().toUpperCase();const m=raw.match(/#?([0-9A-F]{8}|[0-9A-F]{6})/);if(!m)return '';let x=m[1];if(x.length===8)x=x.slice(0,6);return /^[0-9A-F]{6}$/.test(x)?'#'+x:''};
 const spoolColor=sp=>window.PCPMonitorU1Utils?.spoolColorHex?.(sp)||window.PCPColorUtils?.resolveSpoolColor?.(sp)||hx(sp.hex||sp.colorHex||sp.rgb||sp.color||sp.colorName)||norm(sp.colorName||sp.color);
 const itemColor=it=>window.PCPColorUtils?.parseHex?.(it.color||it.hex||it.colorHex||it.colorName||'')?.rgb||hx(it.color||it.hex||it.colorHex)||norm(it.colorName||it.color);
 const sameFilament=(it,sp,index)=>{
  if(!sp||typeof sp!=='object')return false;
  // Una selección manual del monitor es autoritativa para este canal. No se
  // permite sustituirla silenciosamente por otra bobina del mismo color.
  if(it?.alternateSpoolSelected===true){
   const explicit=window.PCPMonitorU1Utils?.isExplicitSpoolAssignment?.(it,sp,index);
   if(explicit===true)return true;
   const assignedId=it.spoolId??it.selectedSpoolId;
   const selectedMatch=assignedId!==null&&assignedId!==undefined&&assignedId!==''
    ?String(sp?.id??'')===String(assignedId):Number(it.spoolIndex)===Number(index);
   if(selectedMatch)return true;
   // Si la bobina elegida manualmente no pertenece a la familia de color del
   // G-code, esa asignación explícita sustituye el color esperado para esta fila:
   // no se deben descontar además bobinas naranjas que no se han confirmado como
   // utilizadas. Si sí coincide, se permite repartir entre el stock combinado.
   const assignedSpool=assignedId!==null&&assignedId!==undefined&&assignedId!==''
    ?spools.find(candidate=>String(candidate?.id??'')===String(assignedId))
    :spools[Number(it.spoolIndex)];
   if(assignedSpool){
    const expectedColor=itemColor(it),assignedColor=spoolColor(assignedSpool);
    const assignedMatchesExpected=!!expectedColor&&!!assignedColor&&(
     norm(expectedColor)===norm(assignedColor)||
     !!window.PCPMonitorU1Utils?.sameColorFamily?.(expectedColor,assignedColor,{maxHueDifference:12,maxNeutralValueDifference:0.08})
    );
    if(!assignedMatchesExpected)return false;
   }
  }
  const ic=itemColor(it),sc=spoolColor(sp),im=it.material||it.name||'',sm=sp.material||'';
  const materialOK=window.PCPMonitorU1Utils?.materialCompatible?.(im,sm)??(!norm(im)||!norm(sm)||norm(im)===norm(sm)||norm(im).startsWith(norm(sm))||norm(sm).startsWith(norm(im)));
  const exactColor=!!ic&&!!sc&&norm(ic)===norm(sc);
  const familyColor=!!ic&&!!sc&&!!window.PCPMonitorU1Utils?.sameColorFamily?.(ic,sc,{maxHueDifference:12,maxNeutralValueDifference:0.08});
  // Match the candidate selector's colour-family rules. Manual assignments
  // above remain authoritative; automatic matching never ignores material.
  return !!ic&&!!sc&&(exactColor||familyColor)&&materialOK;
 };
 const shortages=[];
 for(const it of items){
  let need=Math.max(0,Number(it.grams)||0);
  if(!need)continue;
  const preferred=Number.isInteger(Number(it.spoolIndex))&&it.spoolIndex!==''&&it.spoolIndex!=null?Number(it.spoolIndex):-1;
  const candidates=[];
  if(preferred>=0&&preferred<spools.length&&sameFilament(it,spools[preferred],preferred))candidates.push(preferred);
  for(let i=0;i<spools.length;i++){
   if(!candidates.includes(i)&&sameFilament(it,spools[i],i))candidates.push(i);
  }
  const availableCompatible=candidates.reduce((sum,index)=>sum+Math.max(0,remaining[index]||0),0);
  const requiredGrams=need;
  // Never substitute a different material/color. The explicitly assigned spool is tried first;
  // remaining demand may be split across other matching spools in inventory order.
  for(const i of candidates){
   if(need<=0.0001)break;
   const available=remaining[i];
   if(available<=0)continue;
   const take=Math.min(available,need);
   remaining[i]-=take;need-=take;
   planned[i]=(planned[i]||0)+take;
  }
  if(need>0.0001){
   const label=[it.material||it.name||'Filamento',it.colorName||it.color||''].filter(Boolean).join(' · ');
   const values={filament:label,required:requiredGrams.toFixed(1),available:availableCompatible.toFixed(1),missing:need.toFixed(1)};
   const detail=window.PCP_I18N?.format?.('{filament}: necesita {required} g; hay {available} g compatibles; faltan {missing} g.',values)
     ||(label+': necesita '+values.required+' g; hay '+values.available+' g compatibles; faltan '+values.missing+' g.');
   shortages.push(String(detail).replace(/\{([A-Za-z0-9_]+)\}/g,(_,key)=>values[key]??''));
  }
 }
 if(shortages.length){
  const details=shortages.join(' · ');
  const note=window.PCP_I18N?.format?.('No se descontó ninguna bobina porque el stock compatible no cubre todo el consumo. {details} Revisa la asignación y añade stock del color correcto. El inventario no se ha modificado.',{details})
    ||('No se descontó ninguna bobina porque el stock compatible no cubre todo el consumo. '+details+' Revisa la asignación y añade stock del color correcto. El inventario no se ha modificado.');
  u1SetNote(String(note).replace(/\{([A-Za-z0-9_]+)\}/g,(_,key)=>key==='details'?details:''));
  return;
 }
 if(!Object.keys(planned).length){u1SetNote(window.PCP_I18N?.t('Impresión finalizada, pero no se pudo asociar el consumo a ninguna bobina. No se descontó nada.')||'Impresión finalizada, pero no se pudo asociar el consumo a ninguna bobina. No se descontó nada.');return}
 const changes=[];
 for(const [key,grams] of Object.entries(planned)){
  const i=Number(key),sp=spools[i];if(!sp||typeof sp!=='object')continue;const quantity=Math.max(1,Math.floor(Number(sp.quantity)||1)),units=u1SpoolUnitGrams(sp);if(!units.length)continue;let toDeduct=grams;for(let u=0;u<units.length&&toDeduct>0.0001;u++){const take=Math.min(units[u],toDeduct);units[u]=Number((units[u]-take).toFixed(2));toDeduct-=take;}sp.remainingBySpool=units;sp.remaining=Number((units.reduce((a,v)=>a+v,0)/quantity).toFixed(2));
  changes.push((sp.brand||'')+' '+(sp.material||'')+' '+(sp.colorName||sp.color||'')+': −'+grams.toFixed(1)+' g total ('+quantity+' bobinas; quedan '+(units.reduce((a,v)=>a+v,0)).toFixed(1)+' g en conjunto)');
 }
 // Primero se persiste el resultado exacto previsto. Si la aplicación se cierra
 // durante el guardado, la siguiente ejecución reescribe ese mismo resultado sin restar otra vez.
 job.deductionState='prepared';job.deductionResultSpools=spools;job.deductionBySpool=planned;try{u1WriteActive(job,true)}catch(_){}
 if(!u1SaveSpools(spools)){job.deductionState='';delete job.deductionResultSpools;delete job.deductionBySpool;try{u1WriteActive(job,true)}catch(_){}u1SetNote(window.PCP_I18N?.t('La impresión terminó, pero no se pudo guardar el inventario. No cierres la aplicación; revisa almacenamiento local.')||'La impresión terminó, pero no se pudo guardar el inventario. No cierres la aplicación; revisa almacenamiento local.');return}
 try{done.push(job.id);localStorage.setItem(DONE_KEY,JSON.stringify([...new Set(done)].slice(-200)));job.deducted=true;job.deductionState='applied';job.completedAt=job.completedAt||new Date().toISOString();delete job.deductionResultSpools;u1WriteActive(job,true);}catch(e){}
 // Vincula el descuento real de bobinas al movimiento U1 de Contabilidad para que el centro de avisos solo notifique consumos confirmados.
 try{
  const moves=JSON.parse(localStorage.getItem('pcp_accounting_moves')||'[]');
  const cleanFile=value=>String(value||'').split(/[\\/]/).pop().trim().toLocaleLowerCase();
  const jobStartedAt=String(job.startedAt||'').trim();
  const deductions=Object.entries(planned).map(([index,grams])=>{const spool=spools[Number(index)]||{};return {index:Number(index),spoolId:spool.id??null,brand:spool.brand||'',material:spool.material||'',hex:spool.hex||spool.colorHex||'',color:spool.colorName||spool.color||'',grams:Number(grams)||0};}).filter(item=>item.grams>0);
  let linked=false;
  for(const move of moves){
   const key=String(move?.jobKey||'');
   const keyParts=key.startsWith('u1:')?key.slice(3).split('|'):[];
   // Exigir archivo y marca temporal de la sesión: el mismo G-code puede haberse impreso en varias máquinas o intentos.
   if(!jobStartedAt||!key.startsWith('u1:')||cleanFile(keyParts[0])!==cleanFile(file)||String(keyParts[1]||'').trim()!==jobStartedAt||key.endsWith('|commission')||key.endsWith('|sale'))continue;
   move.filamentDeductions=deductions;move.filamentInventoryApplied=deductions.length>0;move.filamentDeductedAt=job.completedAt;move.filamentDeductionGrams=deductions.reduce((sum,item)=>sum+item.grams,0);linked=true;
  }
  if(linked){localStorage.setItem('pcp_accounting_moves',JSON.stringify(moves));window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));}
 }catch(e){console.warn('[PCP] No se pudo asociar el descuento de filamento al movimiento contable',e)}
 try{if(typeof renderSpools==='function')renderSpools()}catch(e){}
 try{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));window.dispatchEvent(new CustomEvent('pcp-spools-updated'))}catch(e){}
 u1SetNote((window.PCP_I18N?.format('Descuento aplicado (estimación del G-code): {details}',{details:changes.join(' · ')})||'G-code estimated deduction applied: '+changes.join(' · '))+(job.items.some(x=>x.spoolIndex===null&&x.grams>0)?' · '+(window.PCP_I18N?.t('Se ha repartido el consumo entre bobinas compatibles cuando ha sido necesario.')||'Se ha repartido el consumo entre bobinas compatibles cuando ha sido necesario.') :''));
 u1PublishCompletionNotice(job);
 
}

function u1RetryPendingCompletedDeduction(force=false,expectedFile=''){
 const job=u1ReadActive();
 if(!job||!job.completedAt||job.deducted||job.cancelledAt||!job.file)return false;
 const clean=value=>String(value||'').split(/[\\/]/).pop().trim();
 if(expectedFile&&clean(job.file)!==clean(expectedFile))return false;
 const now=Date.now(),last=Number(job.deductionRetryAt)||0;
 if(!force&&now-last<20000)return false;
 job.deductionRetryAt=now;
 try{u1WriteActive(job,true)}catch(e){console.warn('[PCP Monitor] No se pudo guardar la hora del reintento de descuento',e)}
 u1CompleteJob(job.file);
 const updated=u1ReadActive();
 if(updated&&updated.completedAt){u1PublishCompletionNotice(updated);u1RenderConsumption(updated)}
 return !!updated?.deducted;
}

function u1FinalizeAccountingMoves(file, options={}){
 try{
  const clean=v=>String(v||'').split(/[\\/]/).pop().trim();
  const requested=clean(file), activeFile=clean(options.activeFile||'');
  const closeOlder=!!activeFile;
  const moves=JSON.parse(localStorage.getItem('pcp_accounting_moves')||'[]');
  const trackedJob=u1ReadActive(),trackedSeconds=trackedJob&&(!requested||clean(trackedJob.file)===requested)?Math.max(0,Number(trackedJob.actualPrintSeconds)||0):0;
  let candidates=requested?[requested]:[];
  if(!candidates.length&&!closeOlder){
   const names=[...new Set(moves.filter(m=>m&&m.provisional!==false&&typeof m.jobKey==='string'&&m.jobKey.startsWith('u1:')).map(m=>clean(m.jobKey.slice(3).split('|')[0])).filter(Boolean))];
   if(names.length===1)candidates=names;
  }
  if(!candidates.length&&!closeOlder)return false;
  let changed=false;
  for(const move of moves){
   if(!move||typeof move.jobKey!=='string'||!move.jobKey.startsWith('u1:'))continue;
   const keyFile=clean(move.jobKey.slice(3).split('|')[0]);
   if(closeOlder ? (!keyFile||keyFile===activeFile) : !candidates.includes(keyFile))continue;
   const selectedEndpoint=String(u1SelectedPrinterIp()||'').trim().toLowerCase();
   const moveEndpoint=String(move.printerIp||'').trim().toLowerCase();
   if(moveEndpoint&&selectedEndpoint&&moveEndpoint!==selectedEndpoint)continue;
   // Legacy movements with no endpoint are not relabelled or finalized by a different printer session.
   if(!moveEndpoint&&selectedEndpoint&&move.printerIdentityLocked)continue;
   const oldConcept=String(move.concept||''), oldNotes=String(move.notes||'');
   const newConcept=oldConcept.replace(/ · impresión en curso \(provisional\)$/i,' · impresión finalizada');
   const newNotes=oldNotes.replace(/^Snapmaker U1 · provisional ·/i,'Snapmaker U1 · finalizada ·');
   if(move.provisional!==false||newConcept!==oldConcept||newNotes!==oldNotes){move.provisional=false;if(typeof move.concept==='string')move.concept=newConcept;if(typeof move.notes==='string')move.notes=newNotes;changed=true;}if(trackedSeconds>0&&(!move.printerIp||!trackedJob?.printerIp||String(move.printerIp).trim()===String(trackedJob.printerIp).trim())){move.actualPrintSeconds=Math.max(Number(move.actualPrintSeconds)||0,trackedSeconds);move.actualPrintHours=move.actualPrintSeconds/3600;move.actualPrintDurationSource='moonraker.print_stats';changed=true;}
  }
  if(changed){localStorage.setItem('pcp_accounting_moves',JSON.stringify(moves));try{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));}catch(_){}}
  return changed;
 }catch(e){console.warn('[PCP] No se pudo actualizar el estado contable de la impresión finalizada',e);return false}
}

function u1CancelAccountingMoves(file, progressValue){
 try{
  const clean=v=>String(v||'').split(/[\\/]/).pop().trim(), target=clean(file);
  if(!target)return false;
  const moves=JSON.parse(localStorage.getItem('pcp_accounting_moves')||'[]'), ratio=Math.max(0,Math.min(1,Number(progressValue)||0)),trackedJob=u1ReadActive(),trackedSeconds=trackedJob&&clean(trackedJob.file)===target?Math.max(0,Number(trackedJob.actualPrintSeconds)||0):0;
  let changed=false,found=false; const keep=[];
  for(const move of moves){
   const key=String(move?.jobKey||'');
   if(!key.startsWith('u1:')||clean(key.slice(3).split('|')[0])!==target){keep.push(move);continue;}
   if(key.endsWith('|commission')||key.endsWith('|sale')){changed=true;continue;}
   if(move.provisional!==true){keep.push(move);continue;}
   found=true;changed=true;
   const b=move.breakdown&&typeof move.breakdown==='object'?move.breakdown:{};
   const original={filament:Number(b.filament)||0,electricity:Number(b.electricity)||0,wear:Number(b.wear)||0,maintenance:Number(b.maintenance)||0,laborAndExtras:Number(b.laborAndExtras)||0,failureReserve:Number(b.failureReserve)||0,hours:Number(b.hours)||0};
   const partial={};for(const [k,v] of Object.entries(original))partial[k]=v*ratio;
   const amount=partial.filament+partial.electricity+partial.wear+partial.maintenance+partial.laborAndExtras+partial.failureReserve, fmt=n=>n.toFixed(2);
   move.kind='personalExpense';move.amount=Math.max(0,amount);move.customerCharge=null;move.profit=0;delete move.saleDetails;move.breakdown=partial;move.provisional=false;move.cancelled=true;move.cancelledAt=new Date().toISOString();if(trackedSeconds>0){move.actualPrintSeconds=Math.max(Number(move.actualPrintSeconds)||0,trackedSeconds);move.actualPrintHours=move.actualPrintSeconds/3600;move.actualPrintDurationSource='moonraker.print_stats';if(trackedJob){trackedJob.cancelledAt=move.cancelledAt;u1WriteActive(trackedJob);}}
   const existingName=String(move.printerName||move.printer||move.machineName||'').trim();const printerName=!/^(sin impresora asignada|unassigned|no printer assigned)$/i.test(existingName)?existingName:u1ResolvePrinterAlias();
   move.printerName=printerName;move.printer=printerName;move.machineName=printerName;
   const i18n=window.PCP_I18N;
   const concept=i18n?.t('impresión cancelada · coste parcial')||'impresión cancelada · coste parcial';
   move.concept=target+' · '+concept;
   const noteKey="{printer} · cancelada · progreso estimado {progress}% · {hours} h · DESGLOSE: Filamento {filament} €; electricidad {electricity} €; desgaste {wear} €; mantenimiento/recambios {maintenance} €; mano de obra y extras {labor} €; reserva fallos {reserve} €. Coste parcial estimado hasta la cancelación; sin venta ni beneficio.";
   const noteValues={printer:printerName,progress:(ratio*100).toFixed(1),hours:partial.hours.toFixed(2),filament:fmt(partial.filament),electricity:fmt(partial.electricity),wear:fmt(partial.wear),maintenance:fmt(partial.maintenance),labor:fmt(partial.laborAndExtras),reserve:fmt(partial.failureReserve)};
   move.notes=i18n?.format(noteKey,noteValues)||`${printerName} · cancelada · progreso estimado ${noteValues.progress}% · ${noteValues.hours} h · DESGLOSE: Filamento ${noteValues.filament} €; electricidad ${noteValues.electricity} €; desgaste ${noteValues.wear} €; mantenimiento/recambios ${noteValues.maintenance} €; mano de obra y extras ${noteValues.labor} €; reserva fallos ${noteValues.reserve} €. Coste parcial estimado hasta la cancelación; sin venta ni beneficio.`;
   keep.push(move);
  }
  if(changed){localStorage.setItem('pcp_accounting_moves',JSON.stringify(keep));try{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));}catch(_){}}
  return found;
 }catch(e){console.warn('[PCP] No se pudo recalcular el coste parcial de la impresión cancelada',e);return false}
}


function u1PublishCompletionNotice(job){
 if(!job||!job.completedAt)return;
 const deductionState=job.deducted?'applied':'pending';
 const needsNoticeUpdate=!job.completionNoticeCreated||job.completionNoticeDeductionState!==deductionState;
 const needsSound=!job.completionSoundSent;
 if(!needsNoticeUpdate&&!needsSound)return;
 const grams=(job.items||[]).reduce((sum,item)=>sum+Math.max(0,Number(item.grams)||0),0);
 const seconds=Math.max(0,Number(job.actualPrintSeconds)||0),time=Math.floor(seconds/3600)+' h '+String(Math.floor(seconds%3600/60)).padStart(2,'0')+' min';
 const printer=String(job.printerName||u1ResolvePrinterAlias()||'—');
 try{
  if(needsNoticeUpdate){
   const notice=window.PCPNotifications?.add({type:'accounting',titleKey:'Impresión finalizada',messageKey:'La impresora {printer} ha terminado {file}. Consumo: {grams} g. Tiempo real: {time}. {deduction}',params:{printer,file:job.file||'—',grams:grams.toFixed(1),time,deduction:job.deducted?'Descuento aplicado':'Descuento pendiente: revisa las asignaciones o el stock'},action:'spools',dedupeKey:'print-completed:'+String(job.id),priority:'normal'});
   if(notice){job.completionNoticeCreated=true;job.completionNoticeDeductionState=deductionState;}
  }
  if(needsSound&&typeof window.PCPNotifications?.printerEventAlert==='function'){
   const playback=window.PCPNotifications.printerEventAlert('completed',printer,job.file||'',job.id||'');
   if(playback&&typeof playback.then==='function'){
    playback.then(played=>{if(played===true)job.completionSoundSent=true;u1WriteActive(job,true);})
      .catch(error=>console.warn('[PCP] No se pudo confirmar el sonido de finalización:',error));
   }else if(playback===true){job.completionSoundSent=true;}
  }
  u1WriteActive(job,true);
 }catch(error){console.warn('[PCP] No se pudo publicar el aviso de finalización:',error)}
}

function u1ShowCompletionSummary(job){
 if(!job||!job.completedAt||!job.id)return;
 const shownKey='pcp_u1_completion_summary_shown_v1';
 let shown=[];try{shown=JSON.parse(localStorage.getItem(shownKey)||'[]')}catch(e){}
 if(shown.includes(job.id))return;
 shown.push(job.id);try{localStorage.setItem(shownKey,JSON.stringify(shown.slice(-200)))}catch(e){}
 const words={"title": "Impresión finalizada · Resumen de costes", "file": "Archivo", "filament": "Filamento", "electricity": "Electricidad", "wear": "Desgaste de impresora", "maintenance": "Mantenimiento", "labor": "Mano de obra y extras", "failure": "Reserva por fallos", "total": "Coste total estimado", "grams": "Consumo de filamento", "close": "Cerrar", "note": "Resumen informativo: no se ha registrado ningún gasto ni pedido."};

 const t=k=>window.PCP_I18N?.t(words[k]||k)||words[k]||k, money=n=>{try{return typeof formatMoney==='function'?formatMoney(n,document.getElementById('currency')?.value||'EUR'):Number(n||0).toFixed(2)+' €'}catch(e){return Number(n||0).toFixed(2)+' €'}};
 const printerName=String(job.printerName||u1ResolvePrinterAlias()||'—');
 const seconds=Math.max(0,Number(job.actualPrintSeconds)||0),elapsed=Math.floor(seconds/3600)+' h '+String(Math.floor(seconds%3600/60)).padStart(2,'0')+' min';
 const spools=(()=>{try{return JSON.parse(localStorage.getItem('pcp_spools')||'[]')}catch(e){return []}})();
 let filament=0,grams=0;for(const it of job.items||[]){const g=Math.max(0,Number(it.grams)||0);grams+=g;const resolved=u1ResolveSpool(it,spools),sp=resolved.spool;if(sp&&Number(sp.initial)>0&&Number(sp.price)>0)filament+=g*Number(sp.price)/Number(sp.initial)}
 const val=id=>Math.max(0,Number(document.getElementById(id)?.value)||0);
 const hours=(()=>{const n=String(job.file||'').match(/(?:^|[_\s-])(?=\d)(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?(?=\.gcode$|$)/i);if(n&&n[0]&&/[dhms]/i.test(n[0]))return Number(n[1]||0)*24+Number(n[2]||0)+Number(n[3]||0)/60+Number(n[4]||0)/3600;return val('printHours')})();
 const electricity=hours*val('watts')/1000*val('electricity'),wear=hours*val('wear'),maintenance=hours*val('maintenanceHour');
 const labor=val('labor')+val('extra')+val('packing')*Math.max(1,Math.floor(val('qty')||1))+((val('postMinutes')+val('assemblyMinutes'))/60*val('hourlyLabor')*Math.max(1,Math.floor(val('qty')||1)))+val('finishCost')*Math.max(1,Math.floor(val('qty')||1));
 const reserve=(filament+electricity+wear+maintenance+labor)*val('failurePct')/100,total=filament+electricity+wear+maintenance+labor+reserve;
 const overlay=document.createElement('div');overlay.id='pcp-u1-completion-summary';overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(4,10,20,.78);display:flex;align-items:center;justify-content:center;padding:18px;font:14px Arial,sans-serif;color:#eaf1fb';
 const rows=[['filament',filament],['electricity',electricity],['wear',wear],['maintenance',maintenance],['labor',labor],['failure',reserve]];
 overlay.innerHTML='<section class="pcp-print-completion-dialog" role="dialog" aria-modal="true" style="width:min(520px,100%);max-height:90vh;overflow:auto;background:#142238;border:1px solid #55708f;border-radius:14px;box-shadow:0 20px 70px #000;padding:22px"><h2 style="margin:0 0 8px;font-size:20px">'+t('title')+'</h2><p class="pcp-completion-muted" style="margin:0 0 8px;color:#b9c9df">'+t('Impresora')+': <strong>'+u1Esc(printerName)+'</strong></p><p class="pcp-completion-muted" style="margin:0 0 8px;color:#b9c9df;overflow-wrap:anywhere">'+t("Archivo")+': '+u1Esc(job.file||'—')+'</p><p style="margin:0 0 8px;color:#b9c9df">'+t('Tiempo real')+': <strong>'+u1Esc(elapsed)+'</strong></p><p class="pcp-completion-muted" style="margin:0 0 12px;color:#b9c9df">'+t('Filamento consumido')+': <strong>'+grams.toFixed(1)+' g</strong></p><p class="pcp-completion-muted" style="margin:0 0 12px;color:#b9c9df">'+t(job.deducted?'Descuento aplicado':'Descuento no aplicado')+'</p><div>'+rows.map(r=>'<div class="pcp-completion-row" style="display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid #34465e"><span>'+t(r[0])+'</span><strong>'+u1Esc(money(r[1]))+'</strong></div>').join('')+'</div><div style="display:flex;justify-content:space-between;gap:16px;padding:15px 0;font-size:18px"><strong>'+t('total')+'</strong><strong>'+u1Esc(money(total))+'</strong></div><p class="pcp-completion-muted" style="font-size:12px;color:#b9c9df">'+t('note')+'</p><button type="button" style="width:100%;padding:11px;border-radius:8px;border:1px solid #65d6c4;background:#164e45;color:white;font-weight:bold;cursor:pointer">'+t('close')+'</button></section>';
 const close=()=>{overlay.remove()};
 overlay.querySelector('button').addEventListener('click',close);overlay.addEventListener('click',e=>{if(e.target===overlay)close()});document.addEventListener('keydown',function esc(e){if(e.key==='Escape'&&overlay.isConnected){close();document.removeEventListener('keydown',esc)}});document.body.appendChild(overlay);
}

function u1ShowCancellationSummary(job, progressValue){
 const shownKey='pcp_u1_cancellation_summary_shown_v1';
 const id=String(job?.id||job?.file||'');if(!id)return;
 let shown=[];try{shown=JSON.parse(localStorage.getItem(shownKey)||'[]')}catch(_){}
 if(shown.includes(id))return;
 shown.push(id);try{localStorage.setItem(shownKey,JSON.stringify(shown.slice(-200)))}catch(_){}
 const t=k=>window.PCP_I18N?.t(k)||k;
 const pct=Math.max(0,Math.min(100,Number(progressValue)||0));
 const overlay=document.createElement('div');overlay.id='pcp-u1-cancellation-summary';
 overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(4,10,20,.78);display:flex;align-items:center;justify-content:center;padding:18px;font:14px Arial,sans-serif;color:#eaf1fb';
 overlay.innerHTML='<section role="dialog" aria-modal="true" style="width:min(480px,100%);background:#142238;border:1px solid #55708f;border-radius:14px;box-shadow:0 20px 70px #000;padding:22px"><h2 style="margin:0 0 10px;font-size:20px">'+u1Esc(t('Impresión cancelada'))+'</h2><p style="margin:0 0 10px;color:#d5e1f0;overflow-wrap:anywhere">'+u1Esc(job.file||'—')+'</p><p style="margin:0 0 16px;color:#b9c9df">'+u1Esc(t('La impresión se ha cancelado. Se ha conservado el coste parcial estimado y no se ha registrado ninguna venta.'))+'</p><p style="margin:0 0 18px;color:#b9c9df">'+u1Esc(t('Progreso al cancelar'))+': <strong>'+pct.toFixed(0)+'%</strong></p><button type="button" style="width:100%;padding:11px;border-radius:8px;border:1px solid #65d6c4;background:#164e45;color:white;font-weight:bold;cursor:pointer">'+u1Esc(t('Cerrar'))+'</button></section>';
 const close=()=>overlay.remove();overlay.querySelector('button').addEventListener('click',close);overlay.addEventListener('click',e=>{if(e.target===overlay)close()});document.addEventListener('keydown',function esc(e){if(e.key==='Escape'&&overlay.isConnected){close();document.removeEventListener('keydown',esc)}});document.body.appendChild(overlay);
}

// v2.0.4-local: alertas de eventos para impresoras secundarias, sin depender del monitor visible.
const U1_BACKGROUND_TRACK_KEY='pcp_u1_background_tracker_v204';let u1BackgroundTrackBusy=false;let u1BackgroundForceRequested=false;let u1BackgroundQueuedOptions={};let u1BackgroundWaiters=[];
function u1BackgroundTrackRead(){try{const v=JSON.parse(localStorage.getItem(U1_BACKGROUND_TRACK_KEY)||'{}');return v&&typeof v==='object'?v:{}}catch(_){return {}}}
function u1BackgroundTrackWrite(v){try{localStorage.setItem(U1_BACKGROUND_TRACK_KEY,JSON.stringify(v))}catch(e){console.warn('[PCP Monitor] No se pudo persistir seguimiento multiimpresora',e)}}
function u1BackgroundPrinterList(){const select=$('pcpU1PrinterSelect');const ips=[];if(select)for(const opt of select.options){const ip=String(opt.value||'').trim();if(ip&&/^https?:\/\//i.test(ip))continue;if(ip&&ips.indexOf(ip)<0)ips.push(ip)}return ips}
function u1BackgroundAlias(ip){try{const a=JSON.parse(localStorage.getItem('pcp_u1_printer_aliases')||'{}');return String(a[ip]||'').trim()}catch(_){return ''}}
async function u1BackgroundPollPrinter(ip,forceRefresh=false){
 if(!ip)return;
 const trackers=u1BackgroundTrackRead(),previous=trackers[ip]||{},alias=u1BackgroundAlias(ip)||u1PrinterOptionName(ip)||ip;
 const apiBase=String(($('pcpPrinterUrl')&&$('pcpPrinterUrl').value)||'http://127.0.0.1:8700').trim().replace(/\/+$/,'')||'http://127.0.0.1:8700';
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);let response,data;
 try{
  const url=apiBase+'/api/u1/status?ip='+encodeURIComponent(ip)+'&t='+Date.now()+(forceRefresh?'&force=1':'');
  response=window.PCP_PRINTER_DIRECT?await window.PCP_PRINTER_DIRECT.fetch(url):await fetch(url,{cache:'no-store',signal:controller.signal});
  if(!response.ok)throw new Error('HTTP '+response.status);
  data=await response.json();
 }catch(error){
  if(!previous.offline)window.PCPNotifications?.printerEventAlert?.('disconnected',alias,String(error&&error.message||ip),ip+'-offline');
  trackers[ip]={...previous,offline:true,updatedAt:new Date().toISOString()};u1BackgroundTrackWrite(trackers);return;
 }finally{clearTimeout(timeout)}
 if(!data||data.connecting)return;
 if(data.printerOffline||data.online===false||data.ok===false){
  if(!previous.offline)window.PCPNotifications?.printerEventAlert?.('disconnected',alias,String(data.error||ip),ip+'-offline');
  trackers[ip]={...previous,offline:true,updatedAt:new Date().toISOString()};u1BackgroundTrackWrite(trackers);return;
 }
 if(previous.offline)trackers[ip]={...previous,offline:false,updatedAt:new Date().toISOString()};
 const status=data.status||{},stats=status.print_stats||{},sd=status.virtual_sdcard||{},state=String(stats.state||status.webhooks?.state||'').trim().toLowerCase(),file=String(stats.filename||'').split(/[\\/]/).pop(),progress=Math.max(0,Math.min(1,Number(sd.progress)||0));if(!state)return;
 const prevState=String(previous.state||'').toLowerCase(),prevFile=String(previous.file||'');
 const wasPrinting=['printing','paused'].includes(prevState),isPrinting=['printing','paused'].includes(state);
 const sessionId=String(previous.sessionId||'');
 const select=$('pcpU1PrinterSelect'),oldSelected=select?select.value:'',oldState=lastU1State,oldFile=lastU1File,oldProgress=u1LastProgress;
 // No basta con vigilar print_stats.state: Klipper también comunica fallos en
 // klippy_state, webhooks y campos error aunque print_stats siga en printing.
 const faultStates=[state,status.klippy_state,status.printer_state,status.webhooks?.state].map(value=>String(value||'').trim().toLowerCase());
 const faultText=[stats.message,stats.error,status.error,status.webhooks?.error,status.webhooks?.message,status.webhooks?.state_message,data.error,data.message].map(value=>typeof value==='string'?value.trim():(value&&typeof value==='object'?JSON.stringify(value):'')).find(value=>value&&!/^(none|no error|ok|false|null)$/i.test(value))||'';
 const isFault=faultStates.some(value=>/^(error|fault|alarm|shutdown|emergency_stop|emergency stop|halted|failed)$/.test(value))||!!faultText;
 const errorSignature=isFault?(faultStates.find(value=>/^(error|fault|alarm|shutdown|emergency_stop|emergency stop|halted|failed)$/.test(value))||'error')+'|'+(faultText||'Error de impresora'):'';
 if(errorSignature&&errorSignature!==String(previous.errorSignature||''))window.PCPNotifications?.printerEventAlert?.('error',alias,faultText||'Error de impresora',ip+'|fault|'+(sessionId||file||'')+'|'+errorSignature);
 try{
  if(select)select.value=ip;lastU1State=prevState;lastU1File=prevFile;u1LastProgress=Math.max(Number(previous.progress)||0,progress);
  const printerIdentity={printerIp:ip,printerName:alias};
  if(isPrinting&&file&&(!prevState||!['printing','paused'].includes(prevState)||file!==prevFile))u1StartJob(file,printerIdentity);
  u1TrackJob(state,file||prevFile,printerIdentity);
  const active=u1ReadActive();if(active&&active.printerIp===ip){const correctName=alias;if(active.printerName!==correctName){active.printerName=correctName;u1WriteActive(active,true)}}
  // La transición de finalización ya se notificó desde u1TrackJob, también
  // para impresoras secundarias sin un registro G-code en el panel principal.
 }catch(err){console.warn('[PCP Monitor] Error en seguimiento de impresora secundaria '+ip,err)}finally{lastU1State=oldState;lastU1File=oldFile;u1LastProgress=oldProgress;if(select)select.value=oldSelected;const visible=u1ReadActive();if(visible)u1RenderConsumption(visible)}
 const nextSession=isPrinting&&file&&(!wasPrinting||file!==prevFile)?ip+'|'+file+'|'+Date.now():(sessionId||'');
 trackers[ip]={state,file:file||prevFile,progress,sessionId:nextSession,offline:false,errorSignature,updatedAt:new Date().toISOString()};u1BackgroundTrackWrite(trackers);
}
async function u1BackgroundPollAll(forceRefresh=false,onProgress=null,options={}){const progress=onProgress||u1ManualRefreshProgressObserver;if(u1BackgroundTrackBusy){if(!forceRefresh)return 0;u1BackgroundForceRequested=true;u1BackgroundQueuedOptions={...u1BackgroundQueuedOptions,...options};return new Promise(resolve=>u1BackgroundWaiters.push(count=>{progress?.({phase:'done',current:count,total:count,detail:window.PCP_I18N?.t('Consulta de impresoras secundarias completada.')||'Consulta de impresoras secundarias completada.'});resolve(count)}));}u1BackgroundTrackBusy=true;let refreshed=0;try{const hidden=document.visibilityState==='hidden',selectedIp=u1SelectedPrinterIp(),ips=u1BackgroundPrinterList().filter(ip=>options.skipSelectedIp?ip!==selectedIp:(hidden||ip!==selectedIp));progress?.({phase:'printer',current:0,total:ips.length,detail:ips.length?'Preparando consultas de impresoras secundarias…':'No hay otras impresoras configuradas.'});for(let index=0;index<ips.length;index++){const ip=ips[index];progress?.({phase:'printer',current:index,total:ips.length,ip,detail:window.PCP_I18N?.format('Consultando {printer}…',{printer:u1BackgroundAlias(ip)||ip})||('Consultando '+(u1BackgroundAlias(ip)||ip)+'…')});await u1BackgroundPollPrinter(ip,forceRefresh||u1BackgroundForceRequested);refreshed++;progress?.({phase:'printer',current:refreshed,total:ips.length,ip,detail:window.PCP_I18N?.format('Consulta recibida de {printer}.',{printer:u1BackgroundAlias(ip)||ip})||('Consulta recibida de '+(u1BackgroundAlias(ip)||ip)+'.')});}return refreshed}finally{u1BackgroundTrackBusy=false;if(u1BackgroundForceRequested){u1BackgroundForceRequested=false;const rerunOptions={...options,...u1BackgroundQueuedOptions};u1BackgroundQueuedOptions={};setTimeout(()=>u1BackgroundPollAll(true,progress||u1ManualRefreshProgressObserver,rerunOptions).then(count=>{const waiters=u1BackgroundWaiters.splice(0);waiters.forEach(resolve=>resolve(count))}),100)}else{u1BackgroundForceRequested=false;const waiters=u1BackgroundWaiters.splice(0);waiters.forEach(resolve=>resolve(refreshed));}}}
 async function u1ManualRefreshPrinters(){
 const button=$('u1-refresh');let selectedDone=0,total=1,actual=0;
 const update=(extra={})=>{const current=Math.max(0,Math.min(total,selectedDone+Number(extra.current||0)));u1RenderRefreshProgress({active:true,total,current,phase:extra.phase||'printer',ip:extra.ip||'',detail:extra.detail||''});};
 u1ManualRefreshProgressObserver=update;
 if(button){button.disabled=true;button.textContent=window.PCP_I18N?.t('Actualizando impresoras…')||'Actualizando impresoras…';button.setAttribute('aria-busy','true');}
 u1RenderRefreshProgress({active:true,phase:'scan',current:0,total:0});
 try{
  if(typeof window.PCPRefreshPrinters==='function')await window.PCPRefreshPrinters();
  const ips=u1BackgroundPrinterList(),selectedIp=u1SelectedPrinterIp(),hasSelected=!!selectedIp;
  const hasSelectedInList=hasSelected&&ips.includes(selectedIp);
  const secondaryIps=ips.filter(ip=>ip!==selectedIp);
  total=secondaryIps.length+(hasSelectedInList?1:0);actual=ips.length;
  u1RenderRefreshProgress({active:true,phase:'selected',current:0,total,ip:selectedIp,detail:selectedIp?(window.PCP_I18N?.format('Consultando {printer}…',{printer:u1BackgroundAlias(selectedIp)||u1ResolvePrinterAlias()||selectedIp})||('Consultando '+(u1BackgroundAlias(selectedIp)||u1ResolvePrinterAlias()||selectedIp)+'…')):(window.PCP_I18N?.t('No hay una impresora principal seleccionada; se consultarán las guardadas.')||'No hay una impresora principal seleccionada; se consultarán las guardadas.')});
  if(selectedIp&&ips.includes(selectedIp)){await poll(true);selectedDone=1;update({phase:'selected',current:0,ip:selectedIp,detail:window.PCP_I18N?.format('Consulta recibida de {printer}.',{printer:u1BackgroundAlias(selectedIp)||u1ResolvePrinterAlias()||selectedIp})||('Consulta recibida de '+(u1BackgroundAlias(selectedIp)||u1ResolvePrinterAlias()||selectedIp)+'.')});}
  await u1BackgroundPollAll(true,detail=>{const current=selectedDone+Number(detail.current||0);u1RenderRefreshProgress({active:true,phase:'printer',current,total,ip:detail.ip||'',detail:detail.detail||''});},{skipSelectedIp:true});
  u1RenderConsumption(u1ReadActive());const count=actual;
  u1SetNote(window.PCP_I18N?.format('Actualización solicitada a {count} impresoras configuradas.',{count})||('Actualización solicitada a '+count+' impresoras configuradas.'));
  u1RenderRefreshProgress({active:false,phase:'done',current:total,total,detail:window.PCP_I18N?.format('Consultadas {count} impresoras configuradas.',{count})||('Consultadas '+count+' impresoras configuradas.')});
 }catch(error){const message=window.PCP_I18N?.format('No se pudieron actualizar todas las impresoras: {message}',{message:error?.message||String(error)})||('No se pudieron actualizar todas las impresoras: '+(error?.message||String(error)));u1SetNote(message);u1RenderRefreshProgress({active:false,phase:'error',error:true,current:0,total,detail:message});}
 finally{u1ManualRefreshProgressObserver=null;if(button){button.disabled=false;button.textContent=window.PCP_I18N?.t('Actualizar impresoras')||'Actualizar impresoras';button.removeAttribute('aria-busy');}}
}
function u1IsSelectedBambuA1(){const option=$('pcpU1PrinterSelect')?.selectedOptions?.[0];return option?.dataset?.printerAdapter==='bambu-lan'||option?.dataset?.protocol==='bambu-mqtts';}
function u1BambuJobReadyForCalculator(file){const clean=String(file||'').split(/[\\/]/).pop().trim(),job=u1ReadActive();return !!(clean&&job&&job.file===clean&&!job.cancelledAt&&String(job.printerIp||'').trim()===String(u1SelectedPrinterIp()||'').trim()&&window.PCPBambuJobAssociation?.hasUsableFilamentWeights(job.items));}
function u1EnsureBambuPendingAccountingJob(file){
 const clean=String(file||'').replace(/\\/g,'/').split('/').pop().trim(),printerIp=String(u1SelectedPrinterIp()||'').trim(),token=String(u1BambuJobToken||'');
 if(!clean||!printerIp)return null;
 const existing=u1ReadActive(),sameSession=!!(existing&&existing.file===clean&&String(existing.printerIp||'').trim()===printerIp&&!existing.completedAt&&!existing.cancelledAt&&!existing.deducted&&(!token||!existing.bambuJobToken||String(existing.bambuJobToken)===token));
 const now=new Date().toISOString(),state=String($('u1-state')?.dataset?.rawState||'printing').trim().toLowerCase();
 const job=sameSession?existing:{id:'bambu-a1:'+printerIp+':'+(token||clean+'|'+Date.now()),file:clean,startedAt:now,actualPrintSeconds:0,lastPrintStatsAt:null,printingState:state,printerName:u1ResolvePrinterAlias(printerIp)||'Bambu Lab A1',printerIp,printerAdapter:'bambu-lan',items:[],hours:0,deducted:false,completedAt:undefined,cancelledAt:undefined};
 // The LAN telemetry identifies the active file, but does not contain trustworthy
 // per-material weights. Keep an empty item list until the FTPS G-code is validated.
 job.file=clean;job.printerIp=printerIp;job.printerName=job.printerName||u1ResolvePrinterAlias(printerIp)||'Bambu Lab A1';job.printerAdapter='bambu-lan';job.bambuJobToken=token||String(job.bambuJobToken||'');job.printingState=state||job.printingState||'printing';job.items=[];job.manualGcodePending=true;job.gcodeValidated=false;
 job.source='Bambu A1 LAN · registro manual pendiente de G-code';
 try{u1WriteActive(job,true)}catch(error){console.warn('[PCP Bambu A1] No se pudo guardar el trabajo pendiente para registro manual',error)}
 return job;
}
function u1UpdateSendCalculateButton(){const button=$('u1-send-calculate');if(!button)return;const bambu=u1IsSelectedBambuA1(),file=String($('u1-file')?.dataset?.rawFilename||'').trim(),identity=u1SelectedPrinterIp()+'|'+file,reading=!!(bambu&&file&&u1GcodeReadInFlight===identity),ready=!bambu||u1BambuJobReadyForCalculator(file);const key=reading?'Leyendo G-code automáticamente…':(bambu&&!ready?'Esperando lectura automática del G-code…':'Enviar a calcular');const label=window.PCP_I18N?.t(key)||key;button.dataset.i18n=key;button.textContent=label;button.setAttribute('aria-label',label);button.title=reading?(window.PCP_I18N?.t('PCP está descargando y analizando el G-code del trabajo activo de la impresora.')||'PCP está descargando y analizando el G-code del trabajo activo de la impresora.'):(!ready?(window.PCP_I18N?.t('PCP leerá automáticamente los materiales, gramos y tiempo desde el G-code del trabajo activo.')||'PCP leerá automáticamente los materiales, gramos y tiempo desde el G-code del trabajo activo.'):label);button.disabled=!!(bambu&&(reading||!ready));}
function u1TrackJob(state,file,identity={}){
 const st=String(state||'').trim().toLowerCase(), fn=String(file||'').split(/[\\/]/).pop();
 const printerIp=String(identity.printerIp||u1SelectedPrinterIp()||'').trim();
 const printerName=String(identity.printerName||u1ResolvePrinterAlias(printerIp)||'Snapmaker U1').trim();
 const printing=['printing','paused'].includes(st);
 // MQTT informa del estado; la lectura automática FTPS se ejecuta en cada sondeo
 // mientras imprime. No crear movimientos ni aplicar descuentos hasta que esa
 // lectura haya generado un trabajo de este archivo, esta impresora y gramos reales.
 const selectedPrinter=$('pcpU1PrinterSelect')?.selectedOptions?.[0];
 const isBambuA1=selectedPrinter?.dataset?.printerAdapter==='bambu-lan'||selectedPrinter?.dataset?.protocol==='bambu-mqtts';
 if(isBambuA1){
  const known=u1ReadActive();
  const hasGcodeJob=!!(known&&known.file===fn&&String(known.printerIp||'')===String(printerIp||'')
   &&Array.isArray(known.items)&&known.items.some(item=>Number(item?.grams)>0)
   &&!known.deducted&&!known.completedAt&&!known.cancelledAt);
  if(!hasGcodeJob){
   lastU1State=st;if(fn)lastU1File=fn;
   return;
  }
 }
 if(st==='paused'&&lastU1State!=='paused')window.PCPNotifications?.printerEventAlert?.('paused',printerName,fn||'',printerIp+'|paused|'+(fn||'')+'|'+Date.now());
 if(printing&&fn){
  u1FinalizeAccountingMoves('',{activeFile:fn});
 }
 if(printing&&fn&&(!lastU1State||!['printing','paused'].includes(lastU1State)||fn!==lastU1File)){
  if(fn!==lastU1File||!['printing','paused'].includes(lastU1State))u1MetadataFile='';
  u1StartJob(fn,{printerIp,printerName});
 }
 // "canceling/cancelling" es una transición, no una cancelación confirmada.
 const cancelled=['cancelled','canceled'].includes(st);
 // No interpretar standby/ready/idle como fin: son estados normales entre trabajos
 // y pueden aparecer mientras el trabajo anterior sigue activo o al cambiar de impresora.
 const completed=['complete','completed','finished'].includes(st) || (['standby','ready','idle'].includes(st) && ['printing','paused'].includes(lastU1State) && u1LastProgress >= 0.995);
 if(cancelled){
  const candidate=fn||lastU1File, activeJob=u1ReadActive();
  if(!['cancelled','canceled'].includes(String(lastU1State||'')))window.PCPNotifications?.printerEventAlert?.('cancelled',printerName,candidate||'',printerIp+'|cancelled|'+(candidate||'')+'|'+Date.now());
  if(activeJob&&candidate&&activeJob.file===candidate&&(!activeJob.printerIp||String(activeJob.printerIp)===printerIp)){activeJob.cancelledAt=activeJob.cancelledAt||new Date().toISOString();u1WriteActive(activeJob,true)}
  const saved=candidate&&u1CancelAccountingMoves(candidate,u1LastProgress);
  u1SetNote(saved?(window.PCP_I18N?.t('Impresión cancelada: coste parcial estimado guardado, sin venta ni beneficio.')||'Impresión cancelada: coste parcial estimado guardado, sin venta ni beneficio.'):(window.PCP_I18N?.t('Impresión cancelada: no se encontró gasto provisional para recalcular.')||'Impresión cancelada: no se encontró gasto provisional para recalcular.'));
  if(activeJob&&candidate&&activeJob.file===candidate&&(!activeJob.printerIp||String(activeJob.printerIp)===printerIp))u1ShowCancellationSummary(activeJob,u1LastProgress);
  lastU1State=st;if(fn)lastU1File=fn;u1LastProgress=0;u1RenderConsumption(u1ReadActive());return;
 }
 if(completed){
  const activeJob=u1ReadActive();
  const candidate=fn||lastU1File||(activeJob&&activeJob.file)||'';
  const completionTransition=['printing','paused'].includes(String(lastU1State||'').toLowerCase());
  if(completionTransition){
   const matchingJob=activeJob&&activeJob.file===candidate&&String(activeJob.printerIp||'')===String(printerIp||'');
   const eventId=matchingJob?String(activeJob.id||candidate):(String(printerIp||'printer')+'|'+candidate+'|'+Date.now());
   window.PCPNotifications?.printerEventAlert?.('completed',printerName,candidate||'',eventId);
  }
  if(activeJob&&candidate&&activeJob.file===candidate&&(!activeJob.printerIp||String(activeJob.printerIp)===printerIp)&&!activeJob.deducted){
   u1FinalizeAccountingMoves(candidate);
   const lastAttempt=Number(activeJob.deductionRetryAt)||0;
   if(!activeJob.completedAt||Date.now()-lastAttempt>=20000){activeJob.deductionRetryAt=Date.now();u1WriteActive(activeJob,true);u1CompleteJob(candidate,{printerIp,printerName});}
  }
  const completedJob=u1ReadActive();
  if(completedJob&&candidate&&completedJob.file===candidate&&(!completedJob.printerIp||String(completedJob.printerIp)===printerIp)&&completedJob.completedAt){
   u1PublishCompletionNotice(completedJob);
   u1ShowCompletionSummary(completedJob);
  }
 }else if(['standby','ready','idle'].includes(st)){u1RetryPendingCompletedDeduction(false,fn||lastU1File)}
 lastU1State=st;if(fn)lastU1File=fn;u1RenderConsumption(u1ReadActive());
}
function u1ShowCostDialog(options){
 const t=key=>window.PCP_I18N?.t(key)||key,format=n=>options.formatMoney(n,options.currency),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),minutesTotal=Math.round(Math.max(0,Number(options.hours)||0)*60),hoursText=Math.floor(minutesTotal/60)+' '+t('h')+(minutesTotal%60?' '+(minutesTotal%60)+' '+t('min'):'');
 return new Promise(resolve=>{
  const overlay=document.createElement('div');overlay.className='u1-cost-overlay';
  const missingMaterials=Array.isArray(options.missingFilamentMaterials)?options.missingFilamentMaterials:[];
  const missingWarning=!options.gcodePending&&missingMaterials.length?'<div class="u1-cost-warning" role="alert" style="padding:10px 12px;border:1px solid #d69e2e;border-radius:8px;background:#fff2cf;color:#68430b;margin:10px 0;font-size:13px;line-height:1.45"><strong>'+esc(t('Coste de filamento incompleto'))+'</strong><p style="margin:4px 0 0">'+esc(t('No se pudo completar el coste de estas bobinas: {materials}. Comprueba que estén asignadas y que tengan un peso inicial y un precio de compra válidos.').replace('{materials}',missingMaterials.join(', ')))+'</p></div>':'';
  const pendingWarning=options.gcodePending?'<div class="u1-cost-warning" role="alert" style="padding:12px;border:1px solid #d69e2e;border-radius:9px;background:#fff2cf;color:#68430b;margin:10px 0;font-size:13px;line-height:1.5"><strong>'+esc(t('G-code de Bambu A1 pendiente de validar'))+'</strong><p style="margin:5px 0 0">'+esc(t('El G-code de la Bambu A1 todavía no está validado. No se conoce el consumo real de filamento y no se modificará el inventario con datos incompletos. Puedes registrar ahora el movimiento introduciendo los importes reales. PCP asociará el G-code cuando termine la lectura.'))+'</p></div>':'';
  const amountValue=options.requireManualTotal?'':(options.defaultAmount===null||options.defaultAmount===undefined?'':(Number.isFinite(Number(options.defaultAmount))?Number(options.defaultAmount).toFixed(2):''));
  const costBreakdown=options.gcodePending?'<p class="u1-cost-hint">'+esc(t('El desglose de filamento y los costes automáticos quedan pendientes de la validación del G-code.'))+'</p>':'<span class="u1-cost-label">'+esc(t('Desglose del coste de fabricación'))+'</span><div class="u1-cost-grid">'+(options.lines||[]).map(x=>'<div class="u1-cost-item"><span>'+esc(t(x[0]))+'</span><strong>'+esc(format(x[1]))+'</strong></div>').join('')+'</div><p class="u1-cost-time">'+esc(t('Tiempo de impresión'))+': <strong>'+esc(hoursText)+'</strong></p>';
  const saleSummary=options.kind==='order'&&!options.gcodePending?'<section class="u1-cost-sale"><span class="u1-cost-label">'+esc(t('Resumen de venta'))+'</span><div class="u1-cost-sale-grid"><div class="u1-cost-item"><span>'+esc(t('Precio configurado por unidad'))+'</span><strong>'+esc(format(options.configured))+'</strong></div><div class="u1-cost-item"><span>'+esc(t('Precio recomendado con impuestos'))+'</span><strong>'+esc(format(options.recommended))+'</strong></div><div class="u1-cost-item"><span>'+esc(t('Base sin impuestos'))+'</span><strong>'+esc(format(options.net))+'</strong></div><div class="u1-cost-item"><span>'+esc(t('Impuestos'))+'</span><strong>'+esc(format(options.tax))+' · '+Number(options.taxPercent||0).toLocaleString(window.PCP_LOCALE||'es-ES',{maximumFractionDigits:2})+'%</strong></div><div class="u1-cost-item"><span>'+esc(t('Comisión'))+'</span><strong>'+esc(format(options.commission))+' · '+Number(options.commissionPercent||0).toLocaleString(window.PCP_LOCALE||'es-ES',{maximumFractionDigits:2})+'%</strong></div></div><p class="u1-cost-hint">'+esc(t('Objetivo de beneficio'))+': '+Number(options.targetMarginPercent||0).toLocaleString(window.PCP_LOCALE||'es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+'% '+t('o')+' '+esc(format(options.targetProfit||0))+' '+t('mínimo')+'</p><div class="u1-cost-profit" data-profit>'+esc(t('Beneficio estimado'))+': '+esc(format(options.profit))+'</div></section>':'';
  const manualCostField=options.manualCostRequired?'<div class="u1-cost-entry"><label for="u1CostManualTotal">'+esc(t('Coste total real de fabricación'))+'</label><input id="u1CostManualTotal" type="number" min="0" step="0.01" required placeholder="'+esc(t('Introduce el coste total real de fabricación'))+'" inputmode="decimal"></div>':'';
  const amountLabel=options.manualCostRequired?'Importe cobrado al cliente':(options.kind==='order'?'Importe cobrado':'Coste a registrar');
  overlay.innerHTML='<section class="u1-cost-dialog" role="dialog" aria-modal="true" aria-labelledby="u1CostTitle"><header class="u1-cost-head"><div class="u1-cost-mark" aria-hidden="true">'+(options.kind==='order'?'€':'▣')+'</div><div><h2 id="u1CostTitle">'+esc(t(options.kind==='order'?'Registrar impresión como pedido':'Registrar impresión como gasto personal'))+'</h2><p>'+esc(t(options.gcodePending?'Registra el movimiento con los importes reales mientras termina la lectura del G-code.':(options.kind==='order'?'Revisa el precio cobrado y el desglose antes de registrar el pedido.':'Revisa el coste de fabricación antes de registrarlo en Contabilidad.')))+'</p></div></header><div class="u1-cost-body"><div class="u1-cost-file"><strong>'+esc(t('Archivo'))+':</strong> '+esc(options.file)+'</div>'+pendingWarning+missingWarning+costBreakdown+saleSummary+(options.gcodePending&&options.kind==='personal'?'<p class="u1-cost-hint">'+esc(t('Este registro solo contabiliza el gasto. No añade ventas ni beneficio.'))+'</p>':'')+'<div class="u1-cost-entry"><label for="u1CostAmount">'+esc(t(amountLabel))+'</label><input id="u1CostAmount" type="number" min="0" step="0.01" value="'+amountValue+'" '+(options.requireManualTotal?'placeholder="'+esc(t('Introduce el importe total real'))+'" required':'')+' inputmode="decimal"></div>'+manualCostField+'</div><footer class="u1-cost-actions"><button type="button" data-cancel>'+esc(t('Cancelar'))+'</button><button type="button" class="primary" data-accept>'+esc(t(options.kind==='order'?'Confirmar pedido':'Confirmar gasto personal'))+'</button></footer></section>';
  const input=overlay.querySelector('#u1CostAmount'),manualCostInput=overlay.querySelector('#u1CostManualTotal');
  const finish=value=>{overlay.remove();document.removeEventListener('keydown',onKey);resolve(value)};
  const onKey=e=>{if(e.key==='Escape')finish(null);if(e.key==='Enter'){e.preventDefault();accept()}};
  const accept=()=>{
   const raw=String(input.value).trim(),n=Number(raw.replace(',','.'));input.setCustomValidity('');
   if(raw===''||!Number.isFinite(n)||n<0||(options.requireManualTotal&&n<=0)||(options.manualCostRequired&&n<=0)){input.setCustomValidity(options.manualCostRequired?t('Introduce el importe cobrado al cliente.'):t(options.requireManualTotal?'Introduce el importe total real del gasto, incluyendo los filamentos sin precio.':'Introduce un importe válido igual o mayor que cero.'));input.reportValidity();return}
   if(options.manualCostRequired){const costRaw=String(manualCostInput?.value||'').trim(),manualCost=Number(costRaw.replace(',','.'));manualCostInput?.setCustomValidity('');if(costRaw===''||!Number.isFinite(manualCost)||manualCost<0){manualCostInput?.setCustomValidity(t('Introduce el coste total real de fabricación.'));manualCostInput?.reportValidity();return}finish({customerCharge:n,manualCost});return;}
   finish(n);
  };
  overlay.addEventListener('click',e=>{if(e.target===overlay)finish(null)});overlay.querySelector('[data-cancel]').addEventListener('click',()=>finish(null));overlay.querySelector('[data-accept]').addEventListener('click',accept);document.addEventListener('keydown',onKey);document.body.appendChild(overlay);
  (manualCostInput||input).focus();(manualCostInput||input).select();
  if(options.kind==='order'&&!options.gcodePending){const profitEl=overlay.querySelector('[data-profit]');input.addEventListener('input',()=>{const gross=Math.max(0,Number(input.value)||0),net=options.taxRate>0?gross/(1+options.taxRate):gross,fee=gross*options.commissionRate+options.fixedFee*options.quantity,profit=net-fee-options.cost;if(profitEl)profitEl.textContent=t('Beneficio estimado')+': '+format(profit)})}
 });
}
async function u1RegisterAccounting(kind){
 const t=key=>window.PCP_I18N?.t(key)||key;
 const formatMoney=(n,c='EUR')=>{const value=Number(n);try{return new Intl.NumberFormat(window.PCP_LOCALE||'es-ES',{style:'currency',currency:c||'EUR'}).format(Number.isFinite(value)?value:0)}catch(e){return (Number.isFinite(value)?value:0).toFixed(2)+' '+(c||'EUR')}};
 let job=u1ReadActive();const bambuSelected=u1IsSelectedBambuA1(),liveBambuFile=String($('u1-file')?.dataset?.rawFilename||'').trim();let bambuGcodePending=false;if(bambuSelected&&!u1BambuJobReadyForCalculator(liveBambuFile))bambuGcodePending=true;
 if(bambuSelected&&!liveBambuFile){const message=t('No se puede registrar el movimiento porque la Bambu A1 todavía no muestra un archivo de impresión activo.');u1SetNote(message);return;}
 if(bambuGcodePending){job=u1EnsureBambuPendingAccountingJob(liveBambuFile);if(!job){const message=t('No se pudo preparar el registro manual de la Bambu A1. Comprueba la impresora seleccionada e inténtalo de nuevo.');u1SetNote(message);return;}const identity=u1SelectedPrinterIp()+'|'+liveBambuFile;if(u1GcodeReadInFlight!==identity&&u1GcodeReadDone!==identity)void u1LoadPrinterGcode(liveBambuFile);u1SetNote(t('La Bambu A1 sigue leyendo el G-code. Puedes registrar el movimiento con los importes reales; el inventario no se modificará hasta validar el consumo.'));u1UpdateSendCalculateButton();}
 if(!job||!job.file){alert(window.PCP_I18N?.t(t('Todavía no hay una impresión activa detectada. Espera a que el panel muestre el archivo.'))||t('Todavía no hay una impresión activa detectada. Espera a que el panel muestre el archivo.'));return;}
 const stateRaw=String(($('u1-state')&&$('u1-state').textContent)||'').trim().toLowerCase();
 const state=stateRaw.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');
 // El estado visible está traducido según el idioma seleccionado. Aceptar sus equivalentes para no pedir confirmación provisional durante una impresión activa.
 const knownState=/printing|imprim|druckt|stampa|打印|印刷|طباعة|paused|pause|pausad|pausiert|in pausa|暂停|مؤقت|complete|completed|finished|terminad|finaliz|termine|abgesch|complet|fertig|已完成|完成|standby|ready|listo|prepar|bereit|pronto|espera|attente|待机|就绪|idle|inactivo|inactif|inattivo|leerlauf|空闲|خامل/.test(state);
 if(!knownState){if(!await window.PCPConfirm(window.PCP_I18N?.t(t('El estado de la impresora no está claro. ¿Quieres registrar este trabajo igualmente como provisional?'))||t('El estado de la impresora no está claro. ¿Quieres registrar este trabajo igualmente como provisional?')))return;}
 const moves=(()=>{try{return JSON.parse(localStorage.getItem('pcp_accounting_moves')||'[]')}catch(e){return []}})();
  // Cada trabajo se identifica también por la impresora. El nombre de archivo/startedAt por sí solo no es único entre máquinas.
  const printerIdentity=String(job.printerName||u1ReadActive()?.printerName||u1ResolvePrinterAlias()||'Sin impresora asignada').trim();
  const printerIdentityKey=printerIdentity.toLocaleLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-z0-9_-]+/g,'_');
  const printerEndpoint=String(job.printerIp||document.getElementById('pcpU1PrinterSelect')?.value||localStorage.getItem('pcp_u1_manual_ip_v180')||localStorage.getItem('pcp_u1_manual_ip_v178')||localStorage.getItem('pcp_u1_manual_ip')||'').trim().toLowerCase();
  let key='u1:'+job.file+'|'+job.startedAt+'|printer:'+printerIdentityKey+(printerEndpoint?'|endpoint:'+printerEndpoint:'');
 const isCancelledPartial=x=>!!x&&(x.cancelled===true||/impresi[oó]n cancelada|cancelled print|impression annul[ée]e|druck abgebrochen|stampa annullata/i.test(String(x.concept||'')+' '+String(x.notes||'')));
 const isCompletedRecord=x=>!!x&&!isCancelledPartial(x)&&/impresi[oó]n finalizada|finished print|impression terminée|druck abgeschlossen|stampa completata/i.test(String(x.concept||'')+' '+String(x.notes||''));
 // Los trabajos repetidos se distinguen por startedAt dentro de jobKey; no se alerta por coincidencia de nombre de archivo.
 let previous=moves.find(x=>x.jobKey===key);
 // Una cancelación conserva su coste parcial, pero no bloquea un nuevo intento del mismo archivo.
 if(previous&&isCancelledPartial(previous)){key=key+'|retry:'+String(job.startedAt||Date.now());previous=moves.find(x=>x.jobKey===key);}
 if(previous){const previousType=previous.kind==='personalExpense'?'personal':'pedido',nextType=kind==='order'?'pedido':'personal';if(previousType===nextType){try{const accountingTab=document.querySelector('[data-tab="accountingView"]');if(accountingTab)accountingTab.click();setTimeout(()=>{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));const accountingRows=document.getElementById('accountingRows');if(accountingRows&&!accountingRows.querySelector('tbody tr')){const count=(()=>{try{return JSON.parse(localStorage.getItem('pcp_accounting_moves')||'[]').length}catch(_){return -1}})();accountingRows.className='empty';accountingRows.textContent=count>0?(window.PCP_I18N?.format('Se han encontrado {count} movimientos guardados, pero no se han podido mostrar. Recarga la página para sincronizar Contabilidad.',{count})||('Se han encontrado '+count+' movimientos guardados, pero no se han podido mostrar. Recarga la página para sincronizar Contabilidad.')): 'El trabajo figura como registrado, pero no se encuentran movimientos contables guardados. Comprueba la copia de seguridad y el almacenamiento SQLite.';}},80);}catch(e){console.error('[PCP Contabilidad] no se pudo actualizar la vista',e)}alert(window.PCP_I18N?.t('Este trabajo ya figura como registrado. He abierto Contabilidad y solicitado actualizar la lista. Si no aparece el movimiento, no vuelvas a registrarlo: revisa el estado del almacenamiento y la copia de seguridad.')||'Este trabajo ya figura como registrado. He abierto Contabilidad y solicitado actualizar la lista. Si no aparece el movimiento, no vuelvas a registrarlo: revisa el estado del almacenamiento y la copia de seguridad.');return;}const typeLabel=value=>window.PCP_I18N?.t(value==='pedido'?'Pedido de venta':'Gasto propio')||value;const switchMessage=window.PCP_I18N?.format('Este trabajo ya está registrado como {previous}. ¿Quieres cambiarlo a {next}? Se sustituirán las entradas anteriores de este G-code.',{previous:typeLabel(previousType),next:typeLabel(nextType)})||'Este trabajo ya está registrado como '+previousType+'. ¿Quieres cambiarlo a '+nextType+'? Se sustituirán las entradas anteriores de este G-code.';if(!await window.PCPConfirm(switchMessage))return;for(let j=moves.length-1;j>=0;j--)if([key,key+'|sale',key+'|commission'].includes(moves[j].jobKey))moves.splice(j,1)}
 let spools=[];try{spools=JSON.parse(localStorage.getItem('pcp_spools')||'[]')}catch(e){}
 // A live slot choice may have been stored as pending because the active G-code
 // did not expose a channel index. Retry that explicit choice immediately before
 // accounting, using channel first and then an unambiguous material/color row.
 const pendingLiveApplied=Array.isArray(job.items)?u1ApplyPendingLiveSpoolAssignments(job.items,spools,printerEndpoint):0;
 const mappedLiveApplied=u1SyncLiveChannelAssignments(job,spools);
 if(pendingLiveApplied>0||mappedLiveApplied>0){try{u1WriteActive(job,true)}catch(e){console.warn('[PCP Monitor] No se pudieron guardar las asignaciones recuperadas del monitor',e)}}
 let grams=0,filamentCost=0,autoSpoolAssignmentsChanged=pendingLiveApplied>0||mappedLiveApplied>0;const parts=[],unresolved=[];(job.items||[]).forEach((it,index)=>{const g=Math.max(0,Number(it.grams)||0);grams+=g;if(!g)return;const utils=window.PCPMonitorU1Utils,channel=String(utils?.normalizeFilamentChannel?.(it)||(it.channel??it.slot??''));const assignments=job.liveChannelSpoolAssignments||{},liveId=channel?String(assignments[channel]||Object.entries(assignments).find(([key])=>String(utils?.normalizeChannelLabel?.(key)||key)===channel)?.[1]||''):'';if(liveId){const liveIndex=spools.findIndex(sp=>String(sp.id??'')===liveId);if(liveIndex>=0){it.spoolIndex=liveIndex;it.spoolId=liveId;it.selectedSpoolId=liveId;it.alternateSpoolSelected=true;it.channel=channel||it.channel;autoSpoolAssignmentsChanged=true;}}
  const resolved=window.PCPMonitorU1Utils?.resolveSpoolForCost?.(it,spools,{maxHueDifference:job.printerAdapter==='bambu-lan'?10:18,maxNeutralValueDifference:0.08,allowExplicitEmptyStock:true})||{...u1ResolveSpool(it,spools),ready:false,autoAssigned:false};const sp=resolved.spool;
  const number=v=>{const n=typeof v==='string'?Number(v.trim().replace(',','.')):Number(v);return Number.isFinite(n)?n:0};const initial=window.PCPMonitorU1Utils?.spoolInitialGrams?.(sp)??number(sp?.initial??sp?.initialGrams),price=window.PCPMonitorU1Utils?.spoolPurchasePrice?.(sp)??number(sp?.price??sp?.purchasePrice??sp?.buyPrice??sp?.purchase_price);
  if(sp&&resolved.ready!==false&&initial>0&&price>0){if(it.spoolIndex!==resolved.index||String(it.spoolId??'')!==String(sp.id??'')){autoSpoolAssignmentsChanged=true;}it.spoolIndex=resolved.index;it.spoolId=sp.id??it.spoolId??null;it.selectedSpoolId=it.spoolId;filamentCost+=g*price/initial;parts.push((it.material||it.name||'Filamento')+' '+g.toFixed(1)+' g · '+(sp.brand||'')+' '+(sp.colorName||sp.color||''));}
  else{unresolved.push({index,item:it,reason:resolved.reason||(!sp?'unassigned':(initial<=0?'weight':'price'))});parts.push((it.material||it.name||'Filamento')+' '+g.toFixed(1)+' g (bobina o precio sin asignar)');}
 });if(autoSpoolAssignmentsChanged){job.items=job.items;try{u1WriteActive(job,true)}catch(e){console.warn('[PCP Monitor] No se pudieron guardar las asignaciones automáticas inequívocas',e)}}if(unresolved.length&&kind==='order'){u1RenderConsumption(job);const labels=unresolved.map(x=>String(x.item.material||x.item.name||'Filamento')).join(', ');const message=window.PCP_I18N?.format('No se puede registrar el pedido: falta asignar una bobina con precio de compra válido para {materials}. Completa el precio de la bobina o selecciona otra con precio registrado.',{materials:labels})||('No se puede registrar el pedido: falta asignar una bobina con precio de compra válido para '+labels+'. Completa el precio de la bobina o selecciona otra con precio registrado.');u1SetNote(message);alert(message);return;}if(unresolved.length&&kind==='personal'){u1RenderConsumption(job);u1SetNote(window.PCP_I18N?.t('Hay filamentos cuyo coste no se ha podido resolver. Puedes registrar el gasto personal introduciendo el importe real; no se inventará el coste del material.')||'Hay filamentos cuyo coste no se ha podido resolver. Puedes registrar el gasto personal introduciendo el importe real; no se inventará el coste del material.');}
 // Calcula el coste completo usando los parámetros actuales de la calculadora.
 // Las horas no las proporciona de forma fiable el monitor en todos los estados, por eso se toma el tiempo configurado en Inicio y se pide revisar el desglose.
 const filenameTime=(()=>{const n=String(job.file||'');const m=n.match(/(?:^|[_\s-])(?=\d)(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?(?=\.gcode$|$)/i);if(!m||!m[0]||!/[dhms]/i.test(m[0]))return 0;return (Number(m[1]||0)*24)+Number(m[2]||0)+Number(m[3]||0)/60+Number(m[4]||0)/3600;})();const actualHours=job.completedAt&&Number(job.actualPrintSeconds)>0?Number(job.actualPrintSeconds)/3600:0,gcodeHours=Math.max(0,Number(job.hours)||0),hours=Math.max(0,actualHours||gcodeHours||filenameTime||Number($('printHours')?.value)||0), watts=Math.max(0,Number($('watts')?.value)||0), electricityRate=Math.max(0,Number($('electricity')?.value)||0), wearRate=Math.max(0,Number($('wear')?.value)||0), maintenanceRate=Math.max(0,Number($('maintenanceHour')?.value)||0), laborJob=Math.max(0,Number($('labor')?.value)||0), extras=Math.max(0,Number($('extra')?.value)||0), packing=Math.max(0,Number($('packing')?.value)||0), qty=Math.max(1,Math.floor(Number($('qty')?.value)||1)), postMinutes=Math.max(0,Number($('postMinutes')?.value)||0), assemblyMinutes=Math.max(0,Number($('assemblyMinutes')?.value)||0), hourlyLabor=Math.max(0,Number($('hourlyLabor')?.value)||0), finishCost=Math.max(0,Number($('finishCost')?.value)||0), failurePct=Math.max(0,Number($('failurePct')?.value)||0);
 const electricityCost=hours*watts/1000*electricityRate, wearCost=hours*wearRate, maintenanceCost=hours*maintenanceRate, laborCost=laborJob+extras+packing*qty+((postMinutes+assemblyMinutes)/60*hourlyLabor*qty)+(finishCost*qty), failureCost=(filamentCost+electricityCost+wearCost+maintenanceCost+laborCost)*failurePct/100, estimatedTotal=filamentCost+electricityCost+wearCost+maintenanceCost+laborCost+failureCost;
 const unpricedMaterials=[...new Map(unresolved.map(x=>[String(x.item.material||x.item.name||'Filamento'),{material:String(x.item.material||x.item.name||'Filamento'),grams:Math.max(0,Number(x.item.grams)||0),reason:String(x.reason||'price')}])).values()];
 if(filenameTime>0&&!(actualHours>0)&&!(gcodeHours>0)&&$('printHours'))$('printHours').value=filenameTime.toFixed(3);const timeOrigin=actualHours>0?'tiempo real informado por la impresora':gcodeHours>0?'tiempo estimado leído del G-code':filenameTime>0?'tiempo detectado del nombre del archivo':'campo de tiempo de Inicio';const breakdown='Filamento '+filamentCost.toFixed(2)+' €; electricidad '+electricityCost.toFixed(2)+' €; desgaste '+wearCost.toFixed(2)+' €; mantenimiento/recambios '+maintenanceCost.toFixed(2)+' €; mano de obra y extras '+laborCost.toFixed(2)+' €; reserva fallos '+failureCost.toFixed(2)+' €; tiempo usado '+hours.toFixed(2)+' h ('+timeOrigin+')';
 const currencyCode=$('currency')?.value||'EUR',orderQty=Math.max(1,Math.floor(Number($('qty')?.value)||1)),configuredSalePrice=Math.max(0,Number($('salePrice')?.value)||0),taxPercent=$('taxEnabled')?.checked?Math.min(100,Math.max(0,Number($('taxRate')?.value)||0)):0,taxRate=taxPercent/100,commissionPercent=Math.min(99,Math.max(0,Number($('commission')?.value)||0)),commissionRate=commissionPercent/100,fixedFee=Math.max(0,Number($('fixedCommission')?.value)||0),targetMarginPercent=Math.max(0,Number($('targetMargin')?.value)||0),targetMargin=targetMarginPercent/100,targetProfit=Math.max(0,Number($('targetProfit')?.value)||0),taxCountry=($('taxCountry')?.selectedOptions?.[0]?.textContent||'').trim(),roundingMode=$('priceRounding')?.value||'none';
 const roundGross=value=>{if(!Number.isFinite(value)||value<=0||roundingMode==='none')return value;const cents=Math.round(value*100);if(roundingMode==='up99'||roundingMode==='up95'||roundingMode==='up49'){const ending=roundingMode==='up99'?99:(roundingMode==='up95'?95:49);let whole=Math.floor(cents/100),candidate=whole*100+ending;if(candidate<cents)candidate+=100;return candidate/100;}if(roundingMode==='half')return Math.ceil((value-1e-9)*2)/2;if(roundingMode==='whole')return Math.ceil(value-1e-9);return value;};
 const recommendedForCost=cost=>{const unitCost=Math.max(0,cost)/orderQty,denominator=1-commissionRate*(1+taxRate);if(denominator<=0)return configuredSalePrice;const markupNet=(unitCost*(1+targetMargin)+fixedFee)/denominator,minimumNet=(unitCost+targetProfit+fixedFee)/denominator,requiredGross=roundGross(Math.max(markupNet,minimumNet)*(1+taxRate));return requiredGross/(1+taxRate);};
 let salePrice=kind==='order'?Math.max(configuredSalePrice,recommendedForCost(estimatedTotal)):0,revenue=0,taxAmount=0,grossRevenue=0,commissionAmount=0;
 const refreshSaleTotals=()=>{revenue=kind==='order'?salePrice*orderQty:0;taxAmount=revenue*taxRate;grossRevenue=revenue+taxAmount;commissionAmount=kind==='order'?grossRevenue*commissionRate+fixedFee*orderQty:0;};refreshSaleTotals();
 const buildOrderContext=cost=>{if(kind!=='order')return window.PCP_I18N?.t('No registra ventas, IVA ni beneficios.')||'No registra ventas, IVA ni beneficios.';const applied=Math.max(configuredSalePrice,recommendedForCost(cost)),net=applied*orderQty,tax=net*taxRate,gross=net+tax,fee=gross*commissionRate+fixedFee*orderQty,profit=net-fee-cost;return window.PCP_I18N?.format('Punto 04: precio introducido {entered}; objetivo {margin}% o mínimo {minimum}; precio base aplicado {applied}; venta base total {net}; impuesto {tax} ({rate}%); total al cliente {gross}; comisión {commission}; beneficio estimado {profit}.',{entered:formatMoney(configuredSalePrice,currencyCode),margin:targetMarginPercent.toFixed(2),minimum:formatMoney(targetProfit,currencyCode),applied:formatMoney(applied,currencyCode),net:formatMoney(net,currencyCode),tax:formatMoney(tax,currencyCode),rate:taxPercent.toFixed(2),gross:formatMoney(gross,currencyCode),commission:formatMoney(fee,currencyCode),profit:formatMoney(profit,currencyCode)})||'Punto 04: precio introducido '+formatMoney(configuredSalePrice,currencyCode)+'; objetivo '+targetMarginPercent.toFixed(2)+'% o mínimo '+formatMoney(targetProfit,currencyCode)+'; precio base aplicado '+formatMoney(applied,currencyCode)+'; venta base total '+formatMoney(net,currencyCode)+'; impuesto '+formatMoney(tax,currencyCode)+' ('+taxPercent.toFixed(2)+'%); total al cliente '+formatMoney(gross,currencyCode)+'; comisión '+formatMoney(fee,currencyCode)+'; beneficio estimado '+formatMoney(profit,currencyCode)+'.';};
  const promptDefault=kind==='order'?(bambuGcodePending?null:grossRevenue):(unresolved.length||bambuGcodePending?null:estimatedTotal),dialogResult=await u1ShowCostDialog({kind,file:job.file,currency:currencyCode,formatMoney,defaultAmount:promptDefault,requireManualTotal:kind==='personal'&&unresolved.length>0||kind==='personal'&&bambuGcodePending,manualCostRequired:kind==='order'&&bambuGcodePending,gcodePending:bambuGcodePending,missingFilamentMaterials:unpricedMaterials.map(x=>x.material),lines:[[unresolved.length?'Filamento (parcial; faltan precios)':'Filamento',filamentCost],['Electricidad',electricityCost],['Desgaste de impresora',wearCost],['Mantenimiento',maintenanceCost],['Mano de obra y extras',laborCost],['Reserva por fallos',failureCost]],hours,recommended:grossRevenue,configured:configuredSalePrice,net:revenue,tax:taxAmount,taxPercent,taxCountry,commission:commissionAmount,commissionPercent,profit:revenue-commissionAmount-estimatedTotal,targetMarginPercent,targetProfit,taxRate,fixedFee,commissionRate,quantity:orderQty,cost:estimatedTotal});if(dialogResult===null)return;
  const inputAmount=bambuGcodePending&&kind==='order'?Number(dialogResult.customerCharge):dialogResult,manualCostAmount=bambuGcodePending&&kind==='order'?Number(dialogResult.manualCost):null;
  let amount=kind==='order'?(bambuGcodePending?manualCostAmount:estimatedTotal):inputAmount;
  if(kind==='order'){grossRevenue=inputAmount;revenue=taxRate>0?grossRevenue/(1+taxRate):grossRevenue;taxAmount=grossRevenue-revenue;salePrice=revenue/orderQty;commissionAmount=grossRevenue*commissionRate+fixedFee*orderQty;}

  const profitEstimate=kind==='order'?revenue-commissionAmount-amount:0;const date=new Date().toISOString().slice(0,10),concept=job.file+(job.completedAt?' · impresión finalizada':' · impresión en curso (provisional)'),provisional=!job.completedAt,partialFilamentNote=bambuGcodePending?' · '+t('G-code pendiente de validar; el importe/coste se ha introducido manualmente y el inventario no se ha modificado.'):unresolved.length?' · COSTE DE FILAMENTO INCOMPLETO: '+unpricedMaterials.map(x=>x.material+' ('+x.grams.toFixed(1)+' g)').join(', ')+' · el importe total fue introducido manualmente':'',accountingNotes=printerIdentity+' · '+(job.completedAt?'finalizada':'provisional')+' · '+(bambuGcodePending?t('Consumo de filamento pendiente de validar.'):grams.toFixed(1)+' g · '+parts.join(', '))+partialFilamentNote+(bambuGcodePending?'':' · DESGLOSE: '+breakdown);const orderSaleDetails=kind==='order'?{unitPrice:salePrice,configuredUnitPrice:configuredSalePrice,appliedUnitPrice:salePrice,quantity:orderQty,currency:currencyCode,taxPercent,taxAmount,grossRevenue,commissionPercent,commissionAmount,taxCountry,targetMarginPercent,targetProfit,achievedMarginPercent:amount>0?profitEstimate/amount*100:0}:undefined;const accountingMove={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),date,kind:kind==='order'?'orderExpense':'personalExpense',printerName:printerIdentity,printer:printerIdentity,machineName:printerIdentity,printerIp:printerEndpoint,printerIdentityLocked:true,concept,amount,currency:currencyCode,customerCharge:kind==='order'?grossRevenue:null,collectedRevenue:kind==='order'?grossRevenue:null,profit:profitEstimate,notes:accountingNotes,breakdown:bambuGcodePending?{gcodePending:true,manualCostEntry:true,manualCost:amount,filamentCostComplete:false,unpricedMaterials:[]}: {filament:filamentCost,filamentCostComplete:unresolved.length===0,unpricedMaterials:unpricedMaterials,electricity:electricityCost,wear:wearCost,maintenance:maintenanceCost,laborAndExtras:laborCost,failureReserve:failureCost,hours},gcodePending:bambuGcodePending,manualCostEntry:bambuGcodePending,filamentCostComplete:!bambuGcodePending&&unresolved.length===0,unpricedMaterials:unpricedMaterials,saleDetails:orderSaleDetails,jobKey:key,provisional};
 if(job.deducted&&job.deductionBySpool&&typeof job.deductionBySpool==='object'){
  const currentSpools=u1Spools();
  accountingMove.filamentDeductions=Object.entries(job.deductionBySpool).map(([index,grams])=>{const spool=currentSpools[Number(index)]||{};return {index:Number(index),spoolId:spool.id??null,brand:spool.brand||'',material:spool.material||'',hex:spool.hex||spool.colorHex||'',color:spool.colorName||spool.color||'',grams:Number(grams)||0};}).filter(item=>item.grams>0);
  accountingMove.filamentInventoryApplied=accountingMove.filamentDeductions.length>0;
  accountingMove.filamentDeductedAt=job.completedAt||new Date().toISOString();
  accountingMove.filamentDeductionGrams=accountingMove.filamentDeductions.reduce((sum,item)=>sum+item.grams,0);
 }
 moves.unshift(accountingMove);if(kind==='order'&&commissionAmount>0)moves.unshift({id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),date,kind:'orderExpense',concept:'Comisión estimada · '+job.file,amount:commissionAmount,currency:currencyCode,notes:'Comisión del punto 04 · '+commissionPercent.toFixed(2)+'% sobre '+grossRevenue.toFixed(2)+' '+currencyCode+' cobrado estimado.',jobKey:key+'|commission',provisional});localStorage.setItem('pcp_accounting_moves',JSON.stringify(moves));try{window.dispatchEvent(new CustomEvent('pcp-external-storage-sync'));}catch(_){}const cur=n=>formatMoney(n,currencyCode);const notice=kind==='order'?(window.PCP_I18N?.format('Pedido de venta registrado. Coste de fabricación: {cost}. Venta base sin impuestos: {net}. Impuesto: {tax}. Total cobrado: {gross}. Comisión: {commission}. Beneficio estimado: {profit}.',{cost:cur(amount),net:cur(revenue),tax:cur(taxAmount),gross:cur(grossRevenue),commission:cur(commissionAmount),profit:cur(profitEstimate)})||window.PCP_I18N?.t('Pedido de venta registrado.')||'Pedido de venta registrado.'): (window.PCP_I18N?.format('Impresión registrada como gasto personal. Coste total de fabricación: {cost}.',{cost:cur(amount)})||window.PCP_I18N?.t('Impresión registrada como gasto personal.')||'Impresión registrada como gasto personal.');alert(notice+(unresolved.length?' '+(window.PCP_I18N?.t('Atención: el desglose de filamento está incompleto. El total guardado es el importe manual que has introducido.')||'Atención: el desglose de filamento está incompleto. El total guardado es el importe manual que has introducido.'):'')+(provisional?' '+(window.PCP_I18N?.t('Está marcada como provisional; revísala cuando termine la impresión.')||'Está marcada como provisional; revísala cuando termine la impresión.'):'') );try{document.querySelector('[data-tab="accountingView"]')?.click()}catch(e){}
 }
  const regPersonal=$('u1-register-personal'),regOrder=$('u1-register-order');if(regPersonal)regPersonal.addEventListener('click',async()=>{try{await u1RegisterAccounting('personal')}catch(e){console.error('Registro personal U1:',e);alert(window.PCP_I18N?.format('No se pudo registrar como personal: {message}',{message:e&&e.message?e.message:'error inesperado'})||('No se pudo registrar como personal: '+(e&&e.message?e.message:'error inesperado')))}});if(regOrder)regOrder.addEventListener('click',async()=>{try{await u1RegisterAccounting('order')}catch(e){console.error('Registro de pedido U1:',e);alert(window.PCP_I18N?.format('No se pudo registrar como pedido: {message}',{message:e&&e.message?e.message:'error inesperado'})||('No se pudo registrar como pedido: '+(e&&e.message?e.message:'error inesperado')))}});
 const sendCalc=$('u1-send-calculate');if(sendCalc)sendCalc.addEventListener('click',()=>{const job=u1ReadActive();if(!job||!Array.isArray(job.items)||!job.items.length){u1SetNote(window.PCP_I18N?.t('No hay un G-code activo con filamentos para enviar a la calculadora.')||'No hay un G-code activo con filamentos para enviar a la calculadora.');return;}if(typeof window.PCPImportMonitorJob!=='function'){u1SetNote(window.PCP_I18N?.t('La calculadora todavía no está preparada para recibir los datos.')||'La calculadora todavía no está preparada para recibir los datos.');return;}window.PCPImportMonitorJob(job);});
 $('u1-refresh').addEventListener('click',()=>u1ManualRefreshPrinters());const fr=document.getElementById('filamentRows');if(fr){fr.addEventListener('input',()=>u1RenderConsumption(u1ReadActive()));fr.addEventListener('change',()=>u1RenderConsumption(u1ReadActive()));}u1RenderConsumption(u1ReadActive());const syncMinimizeButton=()=>{const button=$('u1-minimize'),content=$('u1-monitor-content');if(!button||!content)return;content.style.display=minimized?'none':'';const key=minimized?'Mostrar':'Ocultar';button.dataset.i18n=key;button.textContent=window.PCP_I18N?.t(key)||key;button.setAttribute('aria-expanded',String(!minimized));button.setAttribute('aria-label',window.PCP_I18N?.t(key)||key);};
syncMinimizeButton();u1UpdateSendCalculateButton();
window.addEventListener('pcp-calculator-gcode-loaded',()=>u1UpdateSendCalculateButton());
$('u1-minimize').addEventListener('click',()=>{minimized=!minimized;syncMinimizeButton();});
window.addEventListener('pcp-language-changed',()=>{syncMinimizeButton();u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS||[]);u1RenderConsumption(u1ReadActive());u1UpdateSendCalculateButton()});window.addEventListener('pcp-app-resumed',()=>{poll()});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){poll()}});$('u1-hide').addEventListener('click',()=>{$('u1-monitor-panel').hidden=true;$('u1-restore-floating').style.display='block'});$('u1-restore-floating').addEventListener('click',()=>{$('u1-monitor-panel').hidden=false;$('u1-restore-floating').style.display='none';poll()});poll();setInterval(poll,5000);u1BackgroundPollAll();setInterval(u1BackgroundPollAll,10000);window.addEventListener('pcp-spools-updated',()=>{u1RenderLiveFilaments(window.PCP_U1_LIVE_FILAMENTS||[]);const job=u1ReadActive();u1RenderConsumption(job);u1RetryPendingCompletedDeduction(true,job?.file||'')});window.addEventListener('pcp-u1-live-spool-created',event=>{const detail=event.detail||{},idx=Number(detail.spoolIndex),f={channel:detail.channel,material:detail.material,color:detail.hex,source:detail.slotSource||''};if(!Number.isInteger(idx))return;u1AssignLiveSpoolToJob(f,idx);});window.addEventListener('pcp-u1-spool-assigned',event=>{const detail=event.detail||{},job=u1ReadActive(),row=Number(detail.row),index=Number(detail.spoolIndex),sp=u1Spools()[index];if(!job||!Array.isArray(job.items)||!job.items[row]||(detail.jobId&&job.id!==detail.jobId)||!sp)return;job.items[row].spoolIndex=index;job.items[row].spoolId=detail.spoolId??sp.id??null;job.items[row].selectedSpoolId=job.items[row].spoolId;job.items[row].alternateSpoolSelected=true;u1WriteActive(job,true);u1RenderConsumption(job);u1RetryPendingCompletedDeduction(true,job.file);u1SetNote(window.PCP_I18N?.t('Bobina creada y asignada. Se descontará el consumo al finalizar la impresión.')||'Bobina creada y asignada. Se descontará el consumo al finalizar la impresión.');});})();
