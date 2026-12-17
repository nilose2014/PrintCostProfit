'use strict';

const { app, BrowserWindow, shell, ipcMain, dialog, screen, Notification, safeStorage } = require('electron');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const net = require('node:net');
const http = require('node:http');
const os = require('node:os');
const { fileURLToPath } = require('node:url');
const { Worker } = require('node:worker_threads');
const { createMoldlabAssetServerHandler } = require('./moldlab-assets-server.cjs');
const { createMoldLabExportSaveHandler } = require('./moldlab-export-save.cjs');
const { extractUsedGcodeTools, parseGcodeFilamentMap } = require('./gcode-tool-index.cjs');
const { buildCrealityCfsToolSlotMap } = require('./creality-cfs-tool-map.cjs');
const { createPrinterEventWav, PRINTER_EVENT_SOUND_PATTERNS } = require('./printer-event-sound.cjs');
const { BambuLanClient, normalizeBambuReport } = require('./bambu-lan-client.cjs');
const { downloadActiveBambuGcode, extractActiveGcode, normalizeJobName: normalizeBambuJobName } = require('./bambu-ftps-client.cjs');
const { resolveMoonrakerGcodeSource, fetchMoonrakerGcodeSource } = require('./moonraker-gcode-source.cjs');
const { parseBambuGcodeMetadata } = require('./bambu-gcode-metadata.cjs');
const { BambuCameraClient } = require('./bambu-camera-client.cjs');

const APP_NAME = 'Print Cost & Profit';
const PUBLIC_VERSION = '2.1.0';
const APP_URL = 'http://127.0.0.1:8700/';
const APP_ORIGIN = new URL(APP_URL).origin;
const isWindows = process.platform === 'win32';

// Profile discovery can read thousands of Bambu/Orca preset files. Keep this
// work outside Electron's main thread so IPC, postMessage and the UI stay live.
function resolveSlicerBedProfileInWorker(options, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const workerPath = app.isPackaged
      ? path.join(process.resourcesPath, 'app.asar.unpacked', 'desktop', 'electron', 'orca-bed-profile-worker.cjs')
      : path.join(__dirname, 'orca-bed-profile-worker.cjs');
    let settled = false;
    let timer = null;
    let worker;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };
    try {
      worker = new Worker(workerPath, { workerData: options });
    } catch (error) {
      finish(error);
      return;
    }
    timer = setTimeout(() => {
      finish(new Error('La lectura de perfiles del laminador ha superado el límite de tiempo.'));
      void worker.terminate();
    }, timeoutMs);
    worker.once('message', (message) => {
      if (message?.ok === true) finish(null, message.profile ?? null);
      else finish(new Error(String(message?.error || 'No se pudo resolver el perfil del laminador.')));
    });
    worker.once('error', (error) => finish(error));
    worker.once('exit', (code) => {
      if (!settled) finish(new Error(`El proceso de lectura de perfiles terminó sin respuesta (código ${code}).`));
    });
  });
}

app.setName(APP_NAME);
app.setAppUserModelId('com.printcostprofit.desktop');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  let mainWindow = null;
  let splashWindow = null;
  let starting = false;
  let integrationInboxWatcher = null;
  let pendingIntegrationPayload = null;
  let orcaProcess = null;
  let orcaExternalProcess = null;
  let orcaWindowHandle = null;
  let orcaWindowProcessId = null;
  let orcaExecutable = null;
  let orcaResizeTimer = null;
  let directStorageDb = null;
  let shutdownInProgress = false;


  // Almacenamiento directo de Electron: el renderer conserva su API localStorage,
  // pero las lecturas/escrituras se ejecutan en el proceso principal mediante IPC.
  // Comparte el archivo y el control optimista de revisiones con el servidor Orca/U1.
  function getDirectStorageDb() {
    if (directStorageDb) return directStorageDb;
    const base = process.env.LOCALAPPDATA || app.getPath('userData');
    const dataDir = path.join(base, 'PrintCostProfit_SQLite_v1.249', 'data');
    const dbPath = path.join(dataDir, 'printcostprofit.db');

    // Primera ejecución: preparar SQLite en la misma ubicación y con el mismo
    // esquema que utiliza el servidor local/Orca. Nunca borrar ni reemplazar
    // una base de datos existente.
    fs.mkdirSync(dataDir, { recursive: true });
    const existed = fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0;
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout=15000; PRAGMA foreign_keys=ON;');
      const currentTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('kv','meta')").all().map(row => String(row.name));
      if (!currentTables.includes('kv') || !currentTables.includes('meta')) {
        // No se modifica una base ajena/no reconocida que ya contenga datos.
        const existingUserTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
        if (existed && existingUserTables.length && (!currentTables.includes('kv') || !currentTables.includes('meta'))) {
          throw new Error('La base SQLite existente no tiene el esquema PCP esperado. Se ha conservado intacta para evitar pérdida de datos.');
        }
        db.exec('PRAGMA journal_mode=WAL;');
        db.exec(`CREATE TABLE IF NOT EXISTS kv (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          revision INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        )`);
        db.exec(`CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        )`);
      }
      const requiredKv = db.prepare("PRAGMA table_info('kv')").all().map(row => String(row.name));
      const requiredMeta = db.prepare("PRAGMA table_info('meta')").all().map(row => String(row.name));
      if (!['key','value','revision','updated_at'].every(name => requiredKv.includes(name)) ||
          !['key','value'].every(name => requiredMeta.includes(name))) {
        throw new Error('El esquema de la base SQLite PCP no es compatible. No se han modificado ni eliminado sus datos.');
      }
      const insertMeta = db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)');
      for (const [key, value] of [
        ['schema_version','1'],
        ['global_revision','0'],
        ['last_backup_epoch','0'],
        ['backup_interval_seconds','300'],
        ['max_backups','100']
      ]) insertMeta.run(key, value);
      // MoldLab: trabajos persistentes en el MISMO archivo SQLite de PCP.
      // La tabla kv existente no se altera; los proyectos usan una tabla propia
      // para admitir documentos grandes y transacciones atómicas de lista+datos.
      db.exec(`CREATE TABLE IF NOT EXISTS moldlab_works (
        store TEXT NOT NULL CHECK(store IN ('lista','datos')),
        id TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        PRIMARY KEY(store,id)
      ) WITHOUT ROWID`);
      db.exec(`CREATE TABLE IF NOT EXISTS moldlab_legacy_migrations (
        origin TEXT PRIMARY KEY NOT NULL,
        imported_count INTEGER NOT NULL DEFAULT 0,
        found_database INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )`);
      directStorageDb = db;
      return directStorageDb;
    } catch (error) {
      try { db.close(); } catch (_) {}
      throw error;
    }
  }
  function directSnapshot() {
    const db = getDirectStorageDb();
    const rows = db.prepare('SELECT key,value,revision FROM kv ORDER BY key').all();
    const values = Object.create(null), revisions = Object.create(null);
    for (const row of rows) { values[String(row.key)] = String(row.value); revisions[String(row.key)] = Number(row.revision) || 0; }
    const meta = db.prepare("SELECT value FROM meta WHERE key='global_revision'").get();
    return {ok:true,count:rows.length,revision:Number(meta && meta.value) || 0,values,revisions};
  }
  function directWriteBatch(items) {
    if (!Array.isArray(items) || !items.length || items.length > 50) throw new Error('Lote de almacenamiento no válido (1-50 operaciones).');
    const db = getDirectStorageDb(), results = [], conflicts = [], seen = new Set();
    db.exec('BEGIN IMMEDIATE');
    try {
      const select = db.prepare('SELECT revision FROM kv WHERE key=?');
      const put = db.prepare("INSERT INTO kv(key,value,revision,updated_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,revision=excluded.revision,updated_at=excluded.updated_at");
      const del = db.prepare('DELETE FROM kv WHERE key=?');
      const bump = db.prepare("UPDATE meta SET value=CAST(value AS INTEGER)+1 WHERE key='global_revision'");
      for (const item of items) {
        if (!item || typeof item !== 'object') throw new Error('Operación del lote no válida.');
        const key = String(item.key || ''), operation = String(item.operation || 'write');
        if (!key || key.length > 500 || seen.has(key) || !['write','remove'].includes(operation)) throw new Error('Clave u operación duplicada/no válida en el lote.');
        seen.add(key);
        const row = select.get(key), actual = row ? Number(row.revision) : 0;
        if (actual !== Number(item.expectedRevision || 0)) { conflicts.push({key,currentRevision:actual,currentExists:!!row}); continue; }
        if (operation === 'remove') { del.run(key); results.push({key,revision:0,operation}); }
        else { const next = actual + 1; put.run(key,String(item.value ?? ''),next); results.push({key,revision:next,operation}); }
        bump.run();
      }
      db.exec('COMMIT');
    } catch (error) { try { db.exec('ROLLBACK'); } catch (_) {} throw error; }
    const meta = db.prepare("SELECT value FROM meta WHERE key='global_revision'").get();
    return {ok:true,results,conflicts,globalRevision:Number(meta && meta.value) || 0};
  }
  ipcMain.on('pcp-storage:snapshot-sync', event => {
    try { event.returnValue = directSnapshot(); }
    catch (error) { event.returnValue = {ok:false,error:error.message}; }
  });
  ipcMain.handle('pcp-storage:request', async (_event, method, urlPath, body) => {
    try {
      if (method === 'GET' && urlPath === '/api/storage/snapshot') return directSnapshot();
      if (method === 'POST' && urlPath === '/api/storage/batch') return directWriteBatch(body && body.items);
      throw new Error(`Operación IPC de almacenamiento no admitida: ${method} ${urlPath}`);
    } catch (error) {
      if (error && /busy|locked/i.test(error.message || '')) writeLog(`[SQLite IPC] base ocupada: ${error.message}`);
      const wrapped = new Error(error.message || String(error));
      wrapped.status = error && error.currentRevision !== undefined ? 409 : 500;
      throw wrapped;
    }
  });

  // API de trabajos de MoldLab. Solo se expone a la ventana principal; el iframe
  // no recibe IPC directo y debe pasar por el puente postMessage validado del padre.
  ipcMain.handle('pcp-moldlab-works:request', async (event, action, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Origen no autorizado para el almacén de trabajos MoldLab.');
    }
    const db = getDirectStorageDb();
    const storeName = (value) => {
      const v = String(value || '');
      if (v !== 'lista' && v !== 'datos') throw new Error('Almacén de trabajos no válido.');
      return v;
    };
    const safeId = (value) => {
      const v = String(value || '');
      if (!v || v.length > 256 || /[\u0000-\u001f]/.test(v)) throw new Error('Identificador de trabajo no válido.');
      return v;
    };
    switch (String(action || '')) {
      case 'read': {
        const store = storeName(payload.store), id = safeId(payload.id);
        const row = db.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get(store, id);
        return row ? String(row.value) : null;
      }
      case 'all': {
        const store = storeName(payload.store);
        return db.prepare('SELECT value FROM moldlab_works WHERE store=? ORDER BY updated_at DESC,id').all(store).map(r => String(r.value));
      }
      case 'write': {
        const ops = payload.ops;
        if (!Array.isArray(ops) || !ops.length || ops.length > 500) throw new Error('Lote de trabajos no válido (1–500 operaciones).');
        const normalized = ops.map(op => {
          if (!op || typeof op !== 'object') throw new Error('Operación de trabajo no válida.');
          const store = storeName(op.store), id = safeId(op.id), operation = String(op.operation || 'put');
          if (operation === 'put') {
            if (typeof op.value !== 'string') throw new Error('El contenido del trabajo debe estar serializado.');
            if (Buffer.byteLength(op.value, 'utf8') > 96 * 1024 * 1024) throw new Error('El trabajo supera el límite seguro de 96 MB.');
            return {store,id,operation,value:op.value};
          }
          if (operation === 'delete') return {store,id,operation};
          throw new Error('Operación de trabajo desconocida.');
        });
        db.exec('BEGIN IMMEDIATE');
        try {
          const put = db.prepare("INSERT INTO moldlab_works(store,id,value,updated_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(store,id) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at");
          const del = db.prepare('DELETE FROM moldlab_works WHERE store=? AND id=?');
          for (const op of normalized) {
            if (op.operation === 'put') put.run(op.store, op.id, op.value);
            else del.run(op.store, op.id);
          }
          db.exec('COMMIT');
        } catch (error) { try { db.exec('ROLLBACK'); } catch (_) {} throw error; }
        return {ok:true,count:normalized.length};
      }
      case 'migration-status': {
        return db.prepare('SELECT origin FROM moldlab_legacy_migrations').all().map(r => String(r.origin));
      }
      case 'mark-migrated': {
        const origin = String(payload.origin || '');
        if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Origen de migración no válido.');
        const imported = Math.max(0, Math.min(100000, Number(payload.importedCount) || 0));
        const found = payload.foundDatabase ? 1 : 0;
        db.prepare("INSERT INTO moldlab_legacy_migrations(origin,imported_count,found_database,completed_at) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(origin) DO UPDATE SET imported_count=excluded.imported_count,found_database=excluded.found_database,completed_at=excluded.completed_at").run(origin, imported, found);
        writeLog(`[MOLDLAB_TRABAJOS] Origen ${origin}: base antigua=${!!found}; trabajos importados=${imported}.`);
        return {ok:true,origin,importedCount:imported,foundDatabase:!!found};
      }
      case 'migration-report': {
        const level = ['info','warn','error'].includes(String(payload.level)) ? String(payload.level) : 'info';
        const message = String(payload.message || '').replace(/[\r\n\t]+/g,' ').slice(0,900);
        if (!message) return {ok:true};
        writeLog(`[MOLDLAB_TRABAJOS][${level.toUpperCase()}] ${message}`);
        return {ok:true};
      }
      default: throw new Error('Acción de trabajos MoldLab no permitida.');
    }
  });


  // API local de escritorio: reemplaza los antiguos endpoints HTTP del puente.
  // Todo se ejecuta en el proceso principal y usa la misma base SQLite.
  const localLogFile = () => path.join(app.getPath('userData'), 'printcostprofit_app.jsonl');
  const backupDirectory = () => path.join((process.env.LOCALAPPDATA || app.getPath('userData')), 'PrintCostProfit_SQLite_v1.249', 'data', 'backups');
  function readLocalLogs() {
    const file=localLogFile(); if(!fs.existsSync(file)) return [];
    return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).slice(-1000).flatMap(line=>{try{const item=JSON.parse(line);return item&&item.level==='error'?[item]:[];}catch(_){return [];}}).slice(-500);
  }
  function appendLocalLog(entry) {
    if(!entry || !entry.message) throw new Error('El mensaje del registro está vacío.');
    // El registro de actividad se reserva exclusivamente para fallos y errores.
    if(String(entry.level||'error').toLowerCase()!=='error') return {ok:true,ignored:true,reason:'errors-only'};
    fs.mkdirSync(path.dirname(localLogFile()),{recursive:true});
    const normalized={...entry,level:'error',timestamp:entry.timestamp||new Date().toISOString()};
    try { const tail=fs.existsSync(localLogFile())?fs.readFileSync(localLogFile(),'utf8').split(/\r?\n/).filter(Boolean).slice(-12):[]; const now=Date.parse(normalized.timestamp)||Date.now(); for(const line of tail){try{const old=JSON.parse(line);if(old.level==='error'&&old.module===normalized.module&&old.message===normalized.message&&Math.abs(now-(Date.parse(old.timestamp)||0))<2500)return {ok:true,deduplicated:true};}catch(_){}} } catch(_){}
    fs.appendFileSync(localLogFile(),JSON.stringify(normalized)+'\n','utf8');
    return {ok:true};
  }
  function listDirectBackups() {
    const dir=backupDirectory(); fs.mkdirSync(dir,{recursive:true});
    const backups=fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isFile()&&/^printcostprofit_.*\.db$/i.test(x.name)).map(x=>{const p=path.join(dir,x.name),st=fs.statSync(p);return {name:x.name,bytes:st.size,modifiedAt:st.mtime.toLocaleString('sv-SE')};}).sort((a,b)=>b.modifiedAt.localeCompare(a.modifiedAt));
    let interval=300,limit=100;try{const db=getDirectStorageDb();const rows=db.prepare("SELECT key,value FROM meta WHERE key IN ('backup_interval_seconds','max_backups')").all();for(const r of rows){if(r.key==='backup_interval_seconds')interval=Number(r.value)||300;if(r.key==='max_backups')limit=Number(r.value)||100;}}catch(_){}
    return {ok:true,backups,backupDirectory:dir,backupIntervalMinutes:Math.max(1,Math.round(interval/60)),maxBackups:limit};
  }
  function validateDirectBackup(name) {
    const safe=path.basename(String(name||'')); if(!/^printcostprofit_.*\.db$/i.test(safe))throw new Error('Nombre de copia no válido.');
    const file=path.join(backupDirectory(),safe); if(!fs.existsSync(file))throw new Error('No se encuentra esa copia de seguridad.');
    const db=new DatabaseSync(file); try {
      const result=db.prepare('PRAGMA integrity_check').all().map(x=>Object.values(x)[0]);
      const count=result[0]==='ok'?Number(db.prepare('SELECT COUNT(*) AS n FROM kv').get().n):0;
      return {ok:result.length===1&&result[0]==='ok',name:safe,result,count,bytes:fs.statSync(file).size,modifiedAt:fs.statSync(file).mtime.toLocaleString('sv-SE')};
    } finally {db.close();}
  }
  function createDirectBackup() {
    const dir=backupDirectory();fs.mkdirSync(dir,{recursive:true});
    const db=getDirectStorageDb(); try{db.exec('PRAGMA wal_checkpoint(FULL)');}catch(_){}
    db.close();directStorageDb=null;
    const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z').replace('T','_');
    const name=`printcostprofit_${stamp}_${Date.now()%1000000}.db`,target=path.join(dir,name);
    fs.copyFileSync(path.join((process.env.LOCALAPPDATA||app.getPath('userData')),'PrintCostProfit_SQLite_v1.249','data','printcostprofit.db'),target);
    const check=validateDirectBackup(name);
    if(!check.ok){fs.unlinkSync(target);throw new Error('La copia creada no ha superado la comprobación de integridad.');}
    const active=getDirectStorageDb();active.prepare("INSERT INTO meta(key,value) VALUES('last_backup_epoch',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(Math.floor(Date.now()/1000)));
    const max=listDirectBackups().maxBackups;for(const old of listDirectBackups().backups.slice(max)){try{fs.rmSync(path.join(dir,old.name),{force:true});}catch(_){}}
    return {ok:true,name,path:target,bytes:check.bytes,createdAt:new Date().toLocaleString('sv-SE'),integrity:'ok'};
  }
  function restoreDirectBackup(name) {
    const check=validateDirectBackup(name);if(!check.ok)throw new Error('La copia seleccionada no supera la comprobación de integridad.');
    const safety=createDirectBackup();
    const base=(process.env.LOCALAPPDATA||app.getPath('userData')),dbPath=path.join(base,'PrintCostProfit_SQLite_v1.249','data','printcostprofit.db');
    if(directStorageDb){try{directStorageDb.close();}catch(_){}directStorageDb=null;}
    for(const suffix of ['-wal','-shm']){try{fs.rmSync(dbPath+suffix,{force:true});}catch(_){}}
    fs.copyFileSync(path.join(backupDirectory(),path.basename(name)),dbPath);
    const finalDb=getDirectStorageDb();const integrity=finalDb.prepare('PRAGMA integrity_check').all().map(x=>Object.values(x)[0]);
    if(integrity.length!==1||integrity[0]!=='ok')throw new Error('La base restaurada no ha superado la comprobación final.');
    return {ok:true,restored:path.basename(name),safetyBackup:safety.name,count:Number(finalDb.prepare('SELECT COUNT(*) AS n FROM kv').get().n),integrity:{ok:true,result:integrity}};
  }
  const saveMoldLabExport = createMoldLabExportSaveHandler({
    app, dialog, fs, path,
    isAuthorized: (event) => Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents),
    getWindow: () => mainWindow,
    onSaved: (filePath) => shell.showItemInFolder(filePath),
  });
  ipcMain.handle('pcp-moldlab-export:save', (event, payload = {}) => saveMoldLabExport(event, payload));

  ipcMain.handle('pcp-local-api:request',async(_event,method,rawPath,body)=>{
    const parsed=new URL(String(rawPath||'/'), 'http://pcp.local'), route=parsed.pathname, verb=String(method||'GET').toUpperCase();
    try {
      if(route==='/api/storage/snapshot'&&verb==='GET')return directSnapshot();
      if(route==='/api/version'&&verb==='GET')return {ok:true,version:PUBLIC_VERSION,build:'v'+PUBLIC_VERSION,desktopDirect:true};
      if(route==='/api/logs'){
        if(verb==='POST')return appendLocalLog(body);
        if(verb==='GET')return {ok:true,entries:readLocalLogs(),path:localLogFile(),exists:fs.existsSync(localLogFile())};
        if(verb==='DELETE'){try{fs.writeFileSync(localLogFile(),'','utf8');}catch(_){}return {ok:true};}
      }
      if(route==='/api/storage/health'&&verb==='GET'){
        const db=getDirectStorageDb(), integrity=db.prepare('PRAGMA integrity_check').all().map(x=>Object.values(x)[0]);
        const dbPath=path.join((process.env.LOCALAPPDATA||app.getPath('userData')),'PrintCostProfit_SQLite_v1.249','data','printcostprofit.db');
        const backups=listDirectBackups();
        return {ok:integrity.length===1&&integrity[0]==='ok',version:PUBLIC_VERSION,database:dbPath,databaseExists:fs.existsSync(dbPath),databaseBytes:fs.statSync(dbPath).size,integrity:{ok:integrity.length===1&&integrity[0]==='ok',result:integrity},backupDirectory:backups.backupDirectory,backupCount:backups.backups.length,latestBackup:backups.backups[0]?.modifiedAt||null,maxBackups:100,backupIntervalMinutes:5,checkedAt:new Date().toLocaleString('sv-SE')};
      }
      if(route==='/api/storage/backups'&&verb==='GET')return listDirectBackups();
      if(route==='/api/storage/backup/create'&&verb==='POST')return createDirectBackup();
      if(route==='/api/storage/backup/auto'&&verb==='POST'){
        const db=getDirectStorageDb(),meta=db.prepare("SELECT key,value FROM meta WHERE key IN ('last_backup_epoch','backup_interval_seconds')").all(),values=Object.fromEntries(meta.map(x=>[x.key,Number(x.value)||0]));
        if(Date.now()/1000-(values.last_backup_epoch||0)<Math.max(60,values.backup_interval_seconds||300))return {ok:true,skipped:true};
        return createDirectBackup();
      }
      if(route==='/api/storage/backup/config'&&verb==='POST'){
        const db=getDirectStorageDb(),interval=Math.max(1,Math.min(1440,Number(body?.intervalMinutes)||5)),limit=Math.max(5,Math.min(500,Number(body?.maxBackups)||100));
        db.prepare("INSERT INTO meta(key,value) VALUES('backup_interval_seconds',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(interval*60));
        db.prepare("INSERT INTO meta(key,value) VALUES('max_backups',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(limit));
        return {ok:true,backupIntervalMinutes:interval,maxBackups:limit};
      }
      if(route==='/api/storage/backup/validate'&&verb==='POST')return validateDirectBackup(body?.name);
      if(route==='/api/storage/backup/restore'&&verb==='POST')return restoreDirectBackup(body?.name);
      if(route==='/api/printers/logs'&&verb==='GET')return {ok:true,entries:readPrinterEvents(parsed.searchParams.get('ip')||'')};
      throw new Error(`Operación local no compatible: ${verb} ${route}`);
    } catch(error) { const e=new Error(error.message||String(error));e.status=500;throw e; }
  });


  function integrationInboxPath() {
    return path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'PrintCostProfit', 'integration-inbox');
  }
  function deliverIntegrationPayload(payload) {
    if(!payload||!Array.isArray(payload.filaments))return;
    if(!mainWindow||mainWindow.isDestroyed()||mainWindow.webContents.isLoading()){pendingIntegrationPayload=payload;return;}
    mainWindow.webContents.executeJavaScript("window.dispatchEvent(new CustomEvent('pcp-integration-data',{detail:"+JSON.stringify(payload)+"}));")
      .then(()=>{
        writeLog(`[GCODE] Datos importados desde Orca: ${payload.filename||'archivo sin nombre'}.`);
        // No forzar RedrawWindow/UpdateWindow sobre las superficies nativas.
        // Ese repintado cruzado provocaba el oscurecimiento de la ventana Electron.
      })
      .catch(error=>{pendingIntegrationPayload=payload;writeLog(`[GCODE] No se pudo entregar el G-code a la interfaz: ${error.message}`);});
  }
  function processIntegrationInbox() {
    const dir=integrationInboxPath();try{fs.mkdirSync(dir,{recursive:true});}catch(error){writeLog(`[GCODE] No se pudo preparar la bandeja de integración: ${error.message}`);return;}
    let files=[];try{files=fs.readdirSync(dir).filter(name=>/^gcode_.*\.json$/i.test(name)).sort();}catch(_){}
    for(const name of files){
      const file=path.join(dir,name);
      try{const payload=JSON.parse(fs.readFileSync(file,'utf8'));deliverIntegrationPayload(payload);fs.rmSync(file,{force:true});}
      catch(error){writeLog(`[GCODE] Archivo de integración no válido (${name}): ${error.message}`);try{fs.renameSync(file,file+'.error');}catch(_){}}
    }
  }
  function startIntegrationInboxWatcher() {
    if(integrationInboxWatcher)return;
    const dir=integrationInboxPath();fs.mkdirSync(dir,{recursive:true});
    try{integrationInboxWatcher=fs.watch(dir,()=>setTimeout(processIntegrationInbox,120));}
    catch(error){writeLog(`[GCODE] No se pudo vigilar la bandeja de integración: ${error.message}`);}
    processIntegrationInbox();
  }

  function projectRoot() {
    return app.isPackaged
      ? path.join(process.resourcesPath, 'pcp-app')
      : path.resolve(__dirname, '..', '..');
  }

  // Servidor de recursos de MoldLab. En versiones anteriores se usaba listen(0),
  // por lo que cada arranque cambiaba el ORIGEN (puerto) y creaba otra IndexedDB.
  // Reutilizamos los puertos anotados en desktop-shell.log y mantenemos activos
  // los orígenes históricos para poder migrar sus trabajos al SQLite persistente.
  let thermoformAssetServer = null;
  let thermoformAssetBaseUrl = '';
  const thermoformLegacyServers = [];
  let thermoformAssetPorts = [];
  function loggedThermoformPorts() {
    try {
      const file = logFile();
      if (!fs.existsSync(file)) return [];
      const content = fs.readFileSync(file, 'utf8');
      const found = [...content.matchAll(/Servidor de recursos iniciado en http:\/\/127\.0\.0\.1:(\d+)\//g)]
        .map(match => Number(match[1])).filter(port => Number.isInteger(port) && port > 0 && port <= 65535);
      return [...new Set(found.reverse())].slice(0, 64);
    } catch (_) { return []; }
  }
  async function startAssetServerOn(port, handler) {
    const server = http.createServer(handler);
    await new Promise((resolve, reject) => {
      const onError = error => { server.removeListener('listening', onListening); try { server.close(); } catch (_) {} reject(error); };
      const onListening = () => { server.removeListener('error', onError); resolve(); };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    });
    return server;
  }
  async function startThermoformAssetServer() {
    if (thermoformAssetServer && thermoformAssetBaseUrl) return thermoformAssetBaseUrl;
    const appRoot = projectRoot();
    const root = path.resolve(appRoot, 'moldlab-workspace');
    const moldlabRoot = path.resolve(appRoot, 'moldlab-core');
    const requiredWorkspaceAssets = ['index.html', 'workspace.css', 'workspace.mjs', 'assets/fonts/DejaVuSans.ttf'];
    const missingWorkspaceAssets = requiredWorkspaceAssets.filter(relative => !fs.existsSync(path.join(root, relative)));
    if (missingWorkspaceAssets.length) throw new Error(`Faltan recursos del Workspace MoldLab: ${missingWorkspaceAssets.join(', ')}`);
    const requiredMoldlabAssets = [
      'src/automatic/image-analysis.mjs','src/automatic/automatic-thermoform.worker.mjs','src/automatic/automatic-thermoform.mjs',
      'src/domain/filamento-pla.mjs','src/automatic/raster-mould.mjs','src/geometry/manifold-runtime.mjs',
      'src/export/browser-3mf.mjs','vendor/manifold.js','vendor/manifold.wasm'
    ];
    const missingMoldlabAssets = requiredMoldlabAssets.filter(relative => !fs.existsSync(path.join(moldlabRoot, relative)));
    if (missingMoldlabAssets.length) throw new Error(`Faltan recursos del motor MoldLab: ${missingMoldlabAssets.join(', ')}`);
    const requiredThreeAssets = [
      'build/three.module.js',
      'examples/jsm/controls/OrbitControls.js',
      'examples/jsm/controls/TransformControls.js',
      'examples/jsm/loaders/STLLoader.js',
      'examples/jsm/loaders/3MFLoader.js',
      'examples/jsm/loaders/OBJLoader.js',
      'examples/jsm/loaders/SVGLoader.js',
      'examples/jsm/exporters/STLExporter.js',
      'examples/jsm/exporters/GLTFExporter.js',
      'examples/jsm/loaders/GLTFLoader.js',
      'LICENSE'
    ];
    const threeRoot = path.join(appRoot, 'node_modules', 'three');
    const missingThreeAssets = requiredThreeAssets.filter(relative => !fs.existsSync(path.join(threeRoot, relative)));
    if (missingThreeAssets.length) {
      throw new Error(`Faltan recursos WebGL de Three.js en ${threeRoot}: ${missingThreeAssets.join(', ')}. Vuelve a preparar y compilar el instalador.`);
    }
    const handler = createMoldlabAssetServerHandler({ projectRoot: appRoot, log: writeLog });
    const candidates = loggedThermoformPorts();
    // El origen más reciente es el que normalmente contiene el último trabajo guardado.
    // Lo reutilizamos como origen principal; si está ocupado, probamos los anteriores.
    for (const port of candidates) {
      try { thermoformAssetServer = await startAssetServerOn(port, handler); break; }
      catch (error) { writeLog(`[THERMOFORM] No se pudo recuperar el origen histórico ${port}: ${error.code || error.message}`); }
    }
    if (!thermoformAssetServer) thermoformAssetServer = await startAssetServerOn(0, handler);
    const primaryPort = Number(thermoformAssetServer.address().port);
    thermoformAssetBaseUrl = `http://127.0.0.1:${primaryPort}/`;
    thermoformAssetPorts = [primaryPort];
    // Los demás puertos históricos se vuelven a servir temporalmente para que la
    // página de migración pueda leer las IndexedDB antiguas sin alterar sus datos.
    for (const port of candidates) {
      if (port === primaryPort) continue;
      try {
        const server = await startAssetServerOn(port, handler);
        thermoformLegacyServers.push(server);
        thermoformAssetPorts.push(port);
      } catch (error) {
        writeLog(`[THERMOFORM] Origen antiguo no disponible para migración ${port}: ${error.code || error.message}`);
      }
    }
    writeLog(`[THERMOFORM] Servidor de recursos iniciado en ${thermoformAssetBaseUrl} (origen persistente; ${thermoformAssetPorts.length} puertos históricos disponibles para migración).`);
    return thermoformAssetBaseUrl;
  }
  ipcMain.handle('pcp-thermoform:get-url', async () => startThermoformAssetServer());
  ipcMain.handle('pcp-thermoform:get-legacy-origins', async () => {
    await startThermoformAssetServer();
    return thermoformAssetPorts.map(port => `http://127.0.0.1:${port}`);
  });

  function logFile() {
    return path.join(app.getPath('userData'), 'desktop-shell.log');
  }


  // Acceso directo a Moonraker desde Electron. Las consultas de impresoras
  // no pasan por el servidor HttpListener/PowerShell de localhost.
  const directPrinterCache = new Map();
  const directHistoryCache = new Map();
  const directPrinterInflight = new Map();
  const directGcodeJobs = new Map();
  const directGcodeJobsByKey = new Map();
  const directPrinterLastLog = new Map();
  const bambuClients = new Map();
  const bambuStatusInflight = new Map();
  const bambuCameraClient = new BambuCameraClient();
  const bambuCameraInflight = new Map();
  let bambuConfigs = null;
  const bambuConfigFile = () => path.join(app.getPath('userData'), 'bambu-lan-printers-v1.enc');
  function readBambuConfigs() {
    if (bambuConfigs) return bambuConfigs;
    const file = bambuConfigFile();
    if (!fs.existsSync(file)) { bambuConfigs = {}; return bambuConfigs; }
    if (!safeStorage.isEncryptionAvailable()) throw new Error('El almacenamiento seguro de Windows no está disponible para descifrar la configuración Bambu.');
    try {
      const encrypted = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
      const parsed = JSON.parse(safeStorage.decryptString(encrypted));
      bambuConfigs = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      return bambuConfigs;
    } catch (error) {
      throw new Error('No se pudo descifrar la configuración Bambu guardada. No se ha eliminado ningún dato.');
    }
  }
  function writeBambuConfigs() {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('El almacenamiento seguro de Windows no está disponible para guardar el código LAN de Bambu.');
    const file = bambuConfigFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = file + '.tmp';
    const encrypted = safeStorage.encryptString(JSON.stringify(readBambuConfigs())).toString('base64');
    fs.writeFileSync(temporary, encrypted, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temporary, file);
  }
  function bambuConfigFor(ip) { return readBambuConfigs()[validatePrinterIp(ip)] || null; }
  function getBambuClient(config) {
    let client = bambuClients.get(config.ip);
    if (!client) {
      client = new BambuLanClient({ host: config.ip, serial: config.serial, accessCode: config.accessCode });
      bambuClients.set(config.ip, client);
    }
    return client;
  }
  function safeBambuIdentity(config, online = null) {
    return { ip: config.ip, hostname: config.name || 'Bambu Lab A1', name: config.name || 'Bambu Lab A1', model: 'Bambu Lab A1', serial: config.serial, protocol: 'bambu-mqtts', online, state: online === false ? 'offline' : 'ready' };
  }
  async function getBambuStatus(ip, force = false) {
    const key = validatePrinterIp(ip), config = bambuConfigFor(key);
    if (!config) throw new Error('No hay una Bambu Lab A1 configurada para esta IP.');
    const cached = directPrinterCache.get(key);
    if (!force && cached && cached.value?.printerAdapter === 'bambu-lan' && Date.now() - cached.at < 1200) return { ...cached.value, cached: true };
    if (bambuStatusInflight.has(key)) return bambuStatusInflight.get(key);
    const task = (async () => {
      const client = getBambuClient(config);
      const report = await client.getReport({ force: !!force, waitMs: 7500 });
      if (!report || !report.print || typeof report.print !== 'object') throw new Error('La Bambu Lab se ha conectado, pero no ha entregado un informe de estado válido.');
      const value = normalizeBambuReport(report, { ip: key, serial: config.serial, name: config.name || 'Bambu Lab A1' });
      directPrinterCache.set(key, { at: Date.now(), value });
      appendPrinterEvent(key, value);
      return value;
    })();
    bambuStatusInflight.set(key, task);
    try { return await task; } finally { if (bambuStatusInflight.get(key) === task) bambuStatusInflight.delete(key); }
  }
  async function configureBambuPrinter(payload = {}) {
    const ip = validatePrinterIp(payload.ip);
    const serial = String(payload.serial || '').trim().toUpperCase();
    const accessCode = String(payload.accessCode || '').trim();
    const name = String(payload.name || 'Bambu Lab A1').trim().slice(0, 60) || 'Bambu Lab A1';
    if (!/^[A-Z0-9-]{8,40}$/.test(serial)) throw new Error('El número de serie de Bambu no tiene un formato válido.');
    if (!/^[A-Za-z0-9]{8}$/.test(accessCode)) throw new Error('El código de acceso LAN debe tener exactamente 8 letras o números.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows no ofrece almacenamiento seguro para proteger el código de acceso LAN.');
    const candidate = new BambuLanClient({ host: ip, serial, accessCode, connectTimeoutMs: 9000, statusTimeoutMs: 9000 });
    let report;
    try {
      report = await candidate.getReport({ force: true, waitMs: 9000 });
      if (!report?.print || typeof report.print !== 'object') throw new Error('La impresora ha conectado, pero no ha enviado sus datos de estado.');
    } catch (error) {
      candidate.close();
      throw error;
    }
    const configs = readBambuConfigs();
    const previous = configs[ip];
    configs[ip] = { ip, serial, name, accessCode };
    try { writeBambuConfigs(); }
    catch (error) { if (previous) configs[ip] = previous; else delete configs[ip]; candidate.close(); throw error; }
    const oldClient = bambuClients.get(ip);
    if (oldClient && oldClient !== candidate) oldClient.close();
    bambuClients.set(ip, candidate);
    const value = normalizeBambuReport(report, { ip, serial, name });
    directPrinterCache.set(ip, { at: Date.now(), value });
    appendPrinterEvent(ip, value);
    return { ok: true, ...safeBambuIdentity(configs[ip], true), status: value.status, printerFilaments: value.printerFilaments, source: value.source };
  }
  function listBambuPrinters() {
    return Object.values(readBambuConfigs()).filter(config => config && config.ip && config.serial).map(config => safeBambuIdentity(config, bambuClients.get(config.ip)?.connected === true ? true : null));
  }
  function removeBambuPrinter(ip) {
    const key = validatePrinterIp(ip), configs = readBambuConfigs();
    if (!configs[key]) return { ok: true, removed: false, ip: key };
    const client = bambuClients.get(key); if (client) client.close();
    bambuClients.delete(key); directPrinterCache.delete(key); bambuStatusInflight.delete(key);
    delete configs[key]; writeBambuConfigs();
    return { ok: true, removed: true, ip: key };
  }
  const printerEventLogFile = () => path.join(app.getPath('userData'),'printer-events.jsonl');
  function appendPrinterEvent(ip,value) {
    const status=value?.status||{},stats=status.print_stats||{},state=String(stats.state||status.webhooks?.state||'unknown'),filename=String(stats.filename||'');
    const previous=directPrinterLastLog.get(ip);
    if(previous&&previous.state===state&&previous.filename===filename)return;
    const entry={ip,state,filename,at:new Date().toISOString(),online:true};
    directPrinterLastLog.set(ip,{state,filename});
    try{fs.mkdirSync(path.dirname(printerEventLogFile()),{recursive:true});fs.appendFileSync(printerEventLogFile(),JSON.stringify(entry)+'\n','utf8');}catch(_){}
  }
  function readPrinterEvents(ip) {
    const file=printerEventLogFile();if(!fs.existsSync(file))return [];
    return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).flatMap(line=>{try{const e=JSON.parse(line);return !ip||e.ip===ip?[e]:[];}catch(_){return [];}}).slice(-500);
  }
  function defaultPrinterIp() {
    try{const db=getDirectStorageDb();for(const key of ['pcp_u1_manual_ip_v180','pcp_u1_manual_ip_v178','pcp_u1_manual_ip','pcp_printers_detail_selected_ip']){const row=db.prepare('SELECT value FROM kv WHERE key=?').get(key);if(row){const value=String(row.value||'').trim();if(/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(value))return value;}}}catch(_){}return '';
  }
  function validatePrinterIp(ip) {
    const value = String(ip || '').trim();
    if (!/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(value)) throw new Error('Dirección IPv4 de impresora no válida.');
    return value;
  }
  function printerBase(ip) { return `http://${validatePrinterIp(ip)}:7125`; }
  async function moonrakerFetch(ip, route, options = {}) {
    if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//')) throw new Error('Ruta Moonraker no válida.');
    const controller = options.controller || new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Tiempo de espera agotado al conectar con la impresora.')), Math.max(1000, Number(options.timeout) || 6500));
    try {
      const response = await fetch(printerBase(ip) + route, { method: options.method || 'GET', headers: options.headers || {}, body: options.body, signal: controller.signal, cache: 'no-store' });
      if (!response.ok) {
        // The Creality i7 can expose a hidden-style .gcode.3mf path while the
        // stored Moonraker file omits the leading dot. Let the caller inspect
        // only that 404 and try the safe, precomputed fallback path.
        if (response.status === 404 && options.allowNotFound === true) { try { await response.body?.cancel(); } catch (_) {} return response; }
        // Creality's hidden-style virtual 3MF filename may be rejected by
        // Moonraker as HTTP 403 before path lookup. Only the exact, prevalidated
        // dot-prefixed source path may expose this response for its no-dot retry.
        if (response.status === 403 && options.allowHiddenPathForbidden === true) { try { await response.body?.cancel(); } catch (_) {} return response; }
        let detail=''; try { detail=(await response.text()).slice(0,400); } catch (_) {}
        throw new Error(`Moonraker HTTP ${response.status}${detail ? ': '+detail : ''}`);
      }
      return response;
    } finally { clearTimeout(timeout); }
  }
  async function moonrakerJson(ip, route, options={}) { return (await moonrakerFetch(ip,route,options)).json(); }
  async function directPrinterStatus(ip, force=false) {
    const key=validatePrinterIp(ip), old=directPrinterCache.get(key);
    if (!force && old && Date.now()-old.at<1200) return {...old.value,cached:true};
    if (directPrinterInflight.has(key)) return directPrinterInflight.get(key);
    const task=(async()=>{
      const listed=await moonrakerJson(key,'/printer/objects/list');
      const available=Array.isArray(listed?.result?.objects)?listed.result.objects:[];
      const wanted=available.filter(name=>/^(print_stats|display_status|virtual_sdcard|webhooks|toolhead|gcode_move|heater_bed|extruder\d*|fan|fan_generic .+|heater_fan .+|temperature_sensor .+|temperature_fan .+|filament_switch_sensor .+|filament_motion_sensor .+|bed_mesh|probe|configfile|print_task_config|filament_detect|filament_inventory_manager|box)$/i.test(name));
      if(!wanted.includes('print_stats')) throw new Error('Moonraker no publica el objeto print_stats.');
      const data=await moonrakerJson(key,'/printer/objects/query?'+wanted.map(encodeURIComponent).join('&'));
      const status=data?.result?.status;
      if(!status||!Object.keys(status).length) throw new Error('Moonraker devolvió un estado vacío.');
      const stamp=new Date().toISOString();
      // El historial es un endpoint independiente de Moonraker. Se consulta de forma
      // tolerante: impresoras sin el componente history siguen mostrando su estado.
      let historyTotals={},historyJobs=[];
      const cachedHistory=directHistoryCache.get(key);
      if(cachedHistory&&Date.now()-cachedHistory.at<30000){historyTotals=cachedHistory.historyTotals;historyJobs=cachedHistory.historyJobs;}
      else{
        const historyResults=await Promise.allSettled([
          moonrakerJson(key,'/server/history/totals',{timeout:5000}),
          moonrakerJson(key,'/server/history/list?limit=8&start=0',{timeout:5000})
        ]);
        if(historyResults[0].status==='fulfilled')historyTotals=historyResults[0].value?.result||historyResults[0].value||{};
        if(historyResults[1].status==='fulfilled'){
          const result=historyResults[1].value?.result||historyResults[1].value||{};
          historyJobs=Array.isArray(result)?result:(Array.isArray(result.jobs)?result.jobs:Array.isArray(result.history)?result.history:[]);
        }
        directHistoryCache.set(key,{at:Date.now(),historyTotals,historyJobs});
      }
      // Snapmaker U1 publica los cuatro canales en objetos propios de su firmware.
      // Solo lectura: no se envían comandos ni se modifica la configuración de la máquina.
      const taskConfig=status.print_task_config||{},detect=status.filament_detect||{};
      const asArray=v=>Array.isArray(v)?v:[];
      const infoSlots=asArray(detect.info);
      const boolAt=(v,i)=>Array.isArray(v)?v[i]===true:(v&&typeof v==='object'?v[i]===true:false);
      const valueAt=(v,i)=>Array.isArray(v)?v[i]:undefined;
      const colorHex=(raw)=>{
        if(raw===undefined||raw===null||raw==='')return '';
        let n=String(raw).trim().replace(/^#/,'');
        if(/^\d+$/.test(n)){const num=Number(n)>>>0;n=(num&0xFFFFFF).toString(16).padStart(6,'0');}
        else if(/^[0-9a-f]{8}$/i.test(n))n=n.slice(0,6);
        return /^[0-9a-f]{6}$/i.test(n)?('#'+n.toUpperCase()):'';
      };
      const u1Filaments=Array.from({length:4},(_,i)=>{
        const info=infoSlots[i]&&typeof infoSlots[i]==='object'?infoSlots[i]:{};
        const material=String(valueAt(taskConfig.filament_type,i)||info.MAIN_TYPE||'').trim();
        const subtype=String(valueAt(taskConfig.filament_sub_type,i)||info.SUB_TYPE||'').trim();
        const vendor=String(valueAt(taskConfig.filament_vendor,i)||info.MANUFACTURER||info.VENDOR||'').trim();
        const color=colorHex(valueAt(taskConfig.filament_color_rgba,i)??info.RGB_1??info.ARGB_COLOR);
        const exists=boolAt(taskConfig.filament_exist,i)||boolAt(taskConfig.extruders_used,i)||boolAt(detect.filament_exist,i)||!!(material||vendor||info.CARD_UID);
        const official=boolAt(taskConfig.filament_official,i)||info.OFFICIAL===true;
        const weight=Number(info.WEIGHT);
        const sku=valueAt(taskConfig.filament_sku,i)??info.SKU??null;
        return {channel:i+1,exists,material,subtype,vendor,color,official,sku:sku===null?null:String(sku),tagWeightGrams:Number.isFinite(weight)&&weight>0?weight:null,rfidDetected:!!(info.CARD_UID||info.SKU||info.MAIN_TYPE||info.MANUFACTURER),scanState:valueAt(detect.state,i)??null};
      });
      // Modelo universal: los extrusores y sensores estándar de Klipper/Moonraker
      // se exponen aunque la máquina no sea Snapmaker. No inventamos material/color:
      // solo se declaran si el firmware publica esos metadatos.
      const sensorNames=available.filter(name=>/^filament_(switch|motion)_sensor\s+.+$/i.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
      const genericFilaments=[];
      const extruderNames=available.filter(name=>/^extruder\d*$/i.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
      const sensorIndex=(sensorName)=>{const tail=String(sensorName).replace(/^filament_(?:switch|motion)_sensor\s+/i,'').toLowerCase();const m=tail.match(/(?:extruder|tool|filament)?[_ -]?(\d+)$/i);return m?Math.max(0,Number(m[1])):(/^(?:filament_sensor|filament|runout|runout_sensor)$/i.test(tail)?0:-1);};
      const sensorForExtruder=(extruderName,index)=>{
        const explicit=sensorNames.find(n=>sensorIndex(n)===index);
        if(explicit)return explicit;
        // En impresoras Creality de un solo extrusor suele llamarse simplemente
        // "filament_sensor". Solo asociamos por defecto si no hay ambigüedad.
        if(extruderNames.length===1&&sensorNames.length===1)return sensorNames[0];
        return sensorNames.length===extruderNames.length?sensorNames[index]||'':'';
      };
      const sensorDetected=(sensor)=>{
        for(const key of ['filament_detected','filament_present','has_filament','detected'])if(typeof sensor[key]==='boolean')return sensor[key];
        if(typeof sensor.filament==='boolean')return sensor.filament;
        return null;
      };
      extruderNames.forEach((name,index)=>{
        const sensorName=sensorForExtruder(name,index);
        const sensor=sensorName?status[sensorName]||{}:{};
        const extruder=status[name]||{};
        const material=String(extruder.filament_type||extruder.material||extruder.filament_material||'').trim();
        const color=colorHex(extruder.filament_colour||extruder.filament_color||extruder.color||'');
        const detected=sensorName?sensorDetected(sensor):null;
        const channelName='Extrusor '+(index+1);
        genericFilaments.push({channel:index+1,channelName,exists:detected===true||(!sensorName&&!!(material||color)),presenceKnown:detected!==null,material,subtype:'',vendor:'',color,sku:null,official:false,tagWeightGrams:null,rfidDetected:false,sensor:sensorName||null,sensorEnabled:typeof sensor.enabled==='boolean'?sensor.enabled:null,sensorDetected:detected,source:'klipper-generic'});
      });
      // Adaptador multibobina: un solo extrusor puede recibir filamento desde
      // varios slots (CFS/AMS u otros sistemas). Buscamos estructuras publicadas
      // por Moonraker sin asumir un nombre/modelo concreto ni enviar comandos.
      const multiSlots=[];
      const normKey=k=>String(k||'').toLowerCase().replace(/[^a-z0-9]/g,'');
      const pick=(o,keys)=>{for(const k of keys){if(o&&o[k]!==undefined&&o[k]!==null&&o[k]!=='')return o[k];const found=Object.keys(o||{}).find(x=>normKey(x)===normKey(k));if(found&&o[found]!==undefined&&o[found]!==null&&o[found]!=='')return o[found];}return undefined;};
      const walkSlots=(node,path,depth=0)=>{
        if(depth>5||node==null)return;
        if(Array.isArray(node)){node.forEach((v,i)=>walkSlots(v,path+'['+i+']',depth+1));return;}
        if(typeof node!=='object')return;
        const material=pick(node,['material','filament_type','type','材质']);
        const colorRaw=pick(node,['color','colour','filament_color','filament_colour','rgb','color_hex']);
        const vendor=pick(node,['vendor','brand','manufacturer']);
        const slot=pick(node,['slot','slot_id','index','position','tray_id','filament_id']);
        const state=pick(node,['存在','filament_exist','loaded','present','detected','is_loaded']);
        const color=colorHex(colorRaw);
        const hasSpoolMeta=material!==undefined||color!==''||vendor!==undefined;
        // Los objetos raíz de algunos firmwares (p. ej. CFS-mini) describen el
        // módulo y pueden publicar slot=-1. No son una bobina ni una posición.
        // Solo aceptamos posiciones explícitas válidas o elementos dentro de un
        // array de slots; nunca inventamos un índice secuencial para un módulo.
        const slotNumber=slot!==undefined?Number(slot):NaN;
        const arrayMatch=String(path).match(/\[(\d+)\]/);
        const arrayIndex=arrayMatch?Number(arrayMatch[1]):NaN;
        const hasExplicitSlot=slot!==undefined&&Number.isInteger(slotNumber)&&slotNumber>=0&&slotNumber<32;
        const hasArraySlot=slot===undefined&&Number.isInteger(arrayIndex)&&arrayIndex>=0&&arrayIndex<32;
        const isSlot=hasExplicitSlot||hasArraySlot;
        const slotIndex=hasExplicitSlot?slotNumber:arrayIndex;
        const rawSku=pick(node,['sku','serial','uuid']);
        const skuText=String(rawSku??'').trim();
        const validSku=skuText&&!/^(none|null|undefined|-1|n\/a)$/i.test(skuText)?skuText:null;
        const hasRfid=!!pick(node,['rfid','tag_uid','card_uid']);
        if(isSlot&&(hasSpoolMeta||typeof state==='boolean'||validSku||hasRfid)){
          const channel=slotIndex+1;
          const slotName=pick(node,['slot_name','label','tray_name']);
          multiSlots.push({channel,channelName:String(slotName||('Bobina '+channel)),exists:state===false?false:(state===true||hasSpoolMeta||!!validSku||hasRfid),presenceKnown:typeof state==='boolean',material:String(material||'').trim(),subtype:String(pick(node,['subtype','material_type'])||'').trim(),vendor:String(vendor||'').trim(),color,sku:validSku,official:false,tagWeightGrams:null,rfidDetected:!!(hasRfid||validSku),source:'klipper-multispool',sourcePath:path});
        }
        for(const [k,v] of Object.entries(node))if(/slot|spool|filament|material|cfs|ams|rack|tray|bay/i.test(k))walkSlots(v,path+'.'+k,depth+1);
      };
      for(const objectName of wanted.filter(n=>/^(cfs|ams|spool|multi.?color|filament_hub)(?:[_ .-].*)?$/i.test(n))){if(status[objectName]!==undefined)walkSlots(status[objectName],objectName);}
      // Creality CFS (Moonraker box object): one physical extruder can be fed
      // by 4 slots per connected CFS unit. The firmware publishes T1..T4,
      // each with arrays material_type[4] and color_value[4].
      let crealityBoxStatus=null;
      try {
        const boxResponse=await moonrakerJson(key,'/printer/objects/query?box',{timeout:6000});
        crealityBoxStatus=boxResponse?.result?.status?.box||null;
      } catch (_) {}
      const crealitySlots=[];
      const crealityCfsToolSlotMap=crealityBoxStatus&&typeof crealityBoxStatus==='object'
        ?buildCrealityCfsToolSlotMap(crealityBoxStatus.map):{};
      if(crealityBoxStatus&&typeof crealityBoxStatus==='object'){
        const materialTypes={
          '000001':'PLA','000002':'ABS','000003':'PETG','000004':'TPU',
          '000005':'ASA','000006':'PA','000007':'PC','000008':'PLA-CF',
          '000009':'PETG-CF','000010':'PA-CF'
        };
        const sameMaterialTypes=new Map();
        if(Array.isArray(crealityBoxStatus.same_material)){
          for(const entry of crealityBoxStatus.same_material){
            if(Array.isArray(entry)&&entry.length>=4&&typeof entry[0]==='string'&&typeof entry[3]==='string'&&entry[0]&&entry[3]){
              sameMaterialTypes.set(entry[0],entry[3]);
            }
          }
        }
        for(let unit=1;unit<=4;unit++){
          const tray=crealityBoxStatus['T'+unit];
          if(!tray||typeof tray!=='object'||String(tray.state||'').toLowerCase()!=='connect')continue;
          for(let slot=0;slot<4;slot++){
            const materialId=String(Array.isArray(tray.material_type)?(tray.material_type[slot]??''):'').trim();
            let material=materialTypes[materialId]||sameMaterialTypes.get(materialId)||'';
            const rawColor=String(Array.isArray(tray.color_value)?(tray.color_value[slot]??''):'').trim();
            let color='';
            if(rawColor&&rawColor!=='-1'&&rawColor!=='0'&&rawColor!=='00000000'){
              const normalized=rawColor.replace(/^0(?=[0-9a-fA-F]{6}$)/,'').replace(/^#|^0x/i,'');
              if(/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(normalized))color='#'+normalized.slice(0,6).toUpperCase();
            }
            const hasFilament=!!material||!!color;
            const channel=(unit-1)*4+slot+1;
            crealitySlots.push({
              channel,channelName:'Slot '+unit+String.fromCharCode(65+slot),
              exists:hasFilament,presenceKnown:true,material,subtype:'',
              vendor:'Creality',color,sku:null,official:false,
              tagWeightGrams:null,rfidDetected:!!materialId&&materialId!=='-1',
              source:'creality-cfs-box',sourcePath:'box.T'+unit,
              statusLabel:hasFilament?'Filamento detectado':'Slot vacío'
            });
          }
        }
      }
      // Deduplicar por ubicación de origen y posición; limitar por seguridad.
      const multicolorPattern=/^(box|filament_inventory_manager)$/i;
      const multicolorObjects=[...new Set([...wanted.filter(n=>multicolorPattern.test(n)),...Object.keys(status).filter(n=>multicolorPattern.test(n))])];
      const byChannel=new Map();
      for(const f of multiSlots){
        const channel=Number(f.channel);
        if(!Number.isInteger(channel)||channel<1||channel>32)continue;
        const prior=byChannel.get(channel);
        const score=x=>(x.material?1:0)+(x.color?1:0)+(x.vendor?1:0)+(x.sku?1:0)+(x.presenceKnown?1:0);
        if(!prior||score(f)>score(prior))byChannel.set(channel,f);
      }
      const detectedMulti=[...byChannel.values()].sort((a,b)=>a.channel-b.channel);
      // Obtener el número real de posiciones declarado por el módulo/firmware.
      // CFS-mini dispone de cuatro alojamientos; no confundirlos con el único extrusor.
      let slotCountHint=0;
      const inspectSlotCount=(node,depth=0)=>{
        if(depth>6||!node||typeof node!=='object')return;
        if(Array.isArray(node)){for(const v of node)inspectSlotCount(v,depth+1);return;}
        for(const [k,v] of Object.entries(node)){
          const nk=normKey(k);
          if(/^(slotcount|slotscount|numslots|numberofslots|traycount|spoolcount|filamentcount|capacity)$/.test(nk)){
            const n=Number(v);if(Number.isInteger(n)&&n>slotCountHint&&n<=32)slotCountHint=n;
          }
          if(/^(slots|trays|spools|filaments|filamentslots|cfs_slots|ams_slots)$/i.test(k)&&Array.isArray(v)&&v.length>slotCountHint&&v.length<=32)slotCountHint=v.length;
          if(v&&typeof v==='object')inspectSlotCount(v,depth+1);
        }
      };
      for(const objectName of multicolorObjects)inspectSlotCount(status[objectName]);
      const moduleText=(multicolorObjects.join(' ')+' '+JSON.stringify(status)).toLowerCase();
      const cfsMiniDetected=/cfs[\s_-]*mini/.test(moduleText);
      if(!slotCountHint&&cfsMiniDetected)slotCountHint=4;
      if(!slotCountHint&&/(?:^|[^a-z])(?:cfs|ams)(?:$|[^a-z])/.test(multicolorObjects.join(' ').toLowerCase()))slotCountHint=4;
      slotCountHint=Math.max(slotCountHint,detectedMulti.reduce((n,f)=>Math.max(n,Number(f.channel)||0),0));
      if(multicolorObjects.length&&slotCountHint>0){
        const existing=new Set(detectedMulti.map(f=>Number(f.channel)));
        for(let channel=1;channel<=Math.min(slotCountHint,32);channel++){
          if(existing.has(channel))continue;
          detectedMulti.push({
            channel,channelName:'Slot '+channel,exists:false,presenceKnown:false,
            material:'',subtype:'',vendor:'',color:'',sku:null,official:false,
            tagWeightGrams:null,rfidDetected:false,source:'klipper-multispool-slot',
            statusLabel:'Posición detectada; datos de bobina no disponibles',
            detailText:'El módulo tiene esta posición, pero el firmware no ha comunicado los datos de la bobina'
          });
        }
        detectedMulti.sort((a,b)=>a.channel-b.channel);
      }
      const hasU1=u1Filaments.some(f=>f.rfidDetected||f.material||f.vendor||f.exists);
      const multicolorSystemDetected=multicolorObjects.length>0||/(?:cfs|ams)[\s_-]*(?:mini|\w*)|filament_hub|filament_manager/i.test(JSON.stringify(status));
      // Un sensor situado junto al extrusor solo informa del filamento que llega
      // al cabezal; no representa las bobinas almacenadas en un CFS/AMS.
      if(multicolorSystemDetected&&!detectedMulti.length){
        for(const f of genericFilaments){f.presenceKnown=false;f.statusLabel='Sensor del extrusor: estado no representativo de las bobinas';f.detailText='Sistema multicolor detectado; posiciones de bobina aún no identificadas';}
      }
      const printerFilaments=hasU1?u1Filaments:(crealitySlots.length?crealitySlots:(multicolorSystemDetected?detectedMulti:genericFilaments));
      const filamentAdapter=hasU1?'snapmaker-u1':crealitySlots.length?'creality-cfs-box':multicolorSystemDetected?(detectedMulti.length?'klipper-multispool':'klipper-multicolor-pending'):'klipper-generic';
      const printerFilamentObjectNames=available.filter(name=>/^(box|filament_inventory_manager|filament_detect|print_task_config)$/i.test(name)||/^(cfs|ams|filament_hub|filament_manager)(?:[_ .-].*)?$/i.test(name));
      const printerFilamentObjectSummary={};
      for(const name of printerFilamentObjectNames){
        const value=status[name];
        if(value&&typeof value==='object'&&!Array.isArray(value)){
          printerFilamentObjectSummary[name]=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,Array.isArray(v)?'array['+v.length+']':v===null?'null':typeof v==='object'?'object':typeof v]));
        }else if(value!==undefined)printerFilamentObjectSummary[name]=typeof value;
      }
      const value={ok:true,online:true,printerOffline:false,status,historyTotals,historyJobs,u1Filaments,printerFilaments,filamentAdapter,crealityCfsToolSlotMap,extruderCount:extruderNames.length,multicolorSlotCount:crealitySlots.length||detectedMulti.length,multicolorSystemDetected:multicolorSystemDetected||crealitySlots.length>0,multicolorObjects,printerFilamentObjectNames,printerFilamentObjectSummary,crealityBoxDetected:!!crealityBoxStatus,printerStatusKeys:Object.keys(status),updatedAt:stamp,lastSuccessAt:stamp,source:'electron-direct-moonraker',printerIp:key};
      directPrinterCache.set(key,{at:Date.now(),value}); appendPrinterEvent(key,value); return value;
    })();
    directPrinterInflight.set(key,task);
    try { return await task; } finally { if(directPrinterInflight.get(key)===task) directPrinterInflight.delete(key); }
  }

  function parseDirectGcode(buffer,filename,{ source = 'Metadatos del archivo G-code completo leídos directamente de la impresora', sourceEntry = '', remotePath = '' } = {}) {
    // Se analiza el G-code completo: Orca, Bambu Studio, Cura y otros
    // laminadores no comparten una cabecera única. No se estiman gramos a partir
    // de longitud, porcentaje de capas ni datos RFID.
    const text=buffer.toString('utf8');
    const lines=text.split(/\r?\n/);
    const bambu=parseBambuGcodeMetadata(text);
    const firstValue=(patterns)=>{
      for(const pattern of patterns){const line=lines.find(x=>pattern.test(x));if(line){const m=line.match(pattern);if(m&&m[1])return m[1].trim();}}
      return '';
    };
    const list=value=>String(value||'').split(/[;,]/).map(x=>x.trim()).filter(Boolean);
    const numericList=value=>list(value).map(x=>Number(String(x).replace(',','.'))).filter(x=>Number.isFinite(x)&&x>=0);
    const gramsPatterns=[
      /^;\s*total\s+filament\s+weight\s*\[g\]\s*[:=]\s*(.+)$/i,
      /^;\s*(?:total\s+)?filament\s+used\s*\[g\]\s*[:=]\s*(.+)$/i,
      /^;\s*filament\s+(?:weight|mass)\s*(?:\[g\]|\(g\)|\(grams?\))?\s*[:=]\s*(.+)$/i,
      /^;\s*filament_weights\s*[:=]\s*(.+)$/i,
      /^;\s*filament\s+used\s*[:=]\s*(.+?)\s*g\b/i,
      /^;\s*material\s+weight\s*[:=]\s*(.+?)\s*g\b/i
    ];
    const gramsRaw=bambu.gramsRaw||firstValue(gramsPatterns);
    const grams=bambu.grams.length?bambu.grams:numericList(gramsRaw);
    if(!grams.length) throw new Error('El archivo se ha leído completo, pero no contiene metadatos de gramos reconocibles. No se estimará ni se inventará el consumo.');
    const colorsRaw=firstValue([/^;\s*filament_colour\s*[:=]\s*(.+)$/i,/^;\s*filament_color\s*[:=]\s*(.+)$/i,/^;\s*filament\s+colour\s*[:=]\s*(.+)$/i,/^;\s*extruder_colour\s*[:=]\s*(.+)$/i])||bambu.colors.join(';');
    const typesRaw=firstValue([/^;\s*filament_type\s*[:=]\s*(.+)$/i,/^;\s*filament\s+type\s*[:=]\s*(.+)$/i,/^;\s*material_type\s*[:=]\s*(.+)$/i])||bambu.types.join(';');
    const colors=list(colorsRaw),types=list(typesRaw);
    // Conservar el índice de filamento del laminador y los Tn presentes en el
    // archivo. Un Tn es una herramienta lógica, no un slot físico AMS.
    const usedGcodeTools=extractUsedGcodeTools(text);
    const filamentExtruderMap=parseGcodeFilamentMap(text,grams.length);
    const items=grams.map((g,i)=>{const color=String(colors[i]||'').trim(),material=String(types[i]||types[0]||'Filamento').trim()||'Filamento';return {extruder:filamentExtruderMap.extruders[i],filamentIndex:i,toolId:usedGcodeTools.has(i)?i:null,material,name:`${material} ${color}`.trim(),color,colorName:color,grams:g};});
    let thumbnailData='', bestArea=0; const re=/^;\s*thumbnail(?:\s+begin)?\s+(\d+)x(\d+)(?:\s+\d+)?\s*\r?\n([\s\S]*?)^;\s*thumbnail\s+end\s*$/gim; let m;
    while((m=re.exec(text))){const area=Number(m[1])*Number(m[2]);if(!Number.isFinite(area)||area<=bestArea)continue;const b64=m[3].split(/\r?\n/).map(x=>x.replace(/^;\s?/,'').replace(/\s/g,'')).join('');if(!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))continue;try{const b=Buffer.from(b64,'base64');let mime='';if(b.length>12&&b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)mime='image/png';else if(b.length>4&&b[0]===255&&b[1]===216)mime='image/jpeg';else if(b.length>12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')mime='image/webp';if(mime){thumbnailData=`data:${mime};base64,${b.toString('base64')}`;bestArea=area;}}catch(_){}}
    const genericTimeRaw=firstValue([/^;\s*estimated\s+printing\s+time(?:\s*\([^)]*\))?\s*[:=]\s*(.+)$/i,/^;\s*total\s+estimated\s+time\s*[:=]\s*(.+)$/i,/^;\s*model\s+printing\s+time\s*[:=]\s*(.+)$/i]);
    const estimatedTimeSeconds=bambu.estimatedTimeSeconds||0;
    const hours=estimatedTimeSeconds>0?estimatedTimeSeconds/3600:(Number(parseGcodeDurationSeconds(genericTimeRaw))||0);
    return {ok:true,state:'completed',progress:100,filename,items,totalGrams:Number(items.reduce((a,x)=>a+x.grams,0).toFixed(2)),hours,estimatedTimeSeconds:hours*3600,thumbnailData,source,sourceEntry,remotePath,message:'Lectura completada.'};
  }
  function parseGcodeDurationSeconds(raw) {
    const value=String(raw||'').trim().toLowerCase();if(!value)return 0;
    const tokens=[...value.matchAll(/(\d+(?:\.\d+)?)\s*(d|day|days|h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g)];
    if(tokens.length)return tokens.reduce((sum,m)=>sum+Number(m[1])*(/^d/.test(m[2])?86400:(/^(?:h|hr|hour)/.test(m[2])?3600:(/^(?:m|min|minute)/.test(m[2])?60:1))),0);
    const clock=value.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);return clock?Number(clock[1])*3600+Number(clock[2])*60+Number(clock[3]):0;
  }
  async function startDirectGcodeRead(ip,filename) {
    const key=validatePrinterIp(ip),source=resolveMoonrakerGcodeSource(filename),name=source.displayFilename;
    const jobKey=key+'|'+source.identity;
    const existingId=directGcodeJobsByKey.get(jobKey), existing=existingId&&directGcodeJobs.get(existingId);
    if(existing&&(['reading','completed'].includes(existing.state))&&Date.now()-(existing.createdAt||0)<10*60*1000)return {ok:true,started:true,shared:true,jobId:existing.id,filename:name,direct:true};
    const id=require('node:crypto').randomBytes(16).toString('hex'), controller=new AbortController();
    const job={id,ip:key,filename:name,state:'reading',progress:0,message:'Conectando directamente con Moonraker…',controller,result:null,createdAt:Date.now()};directGcodeJobs.set(id,job);directGcodeJobsByKey.set(jobKey,id);
    const hardTimeout=setTimeout(()=>controller.abort(new Error('La lectura completa del G-code superó 300 segundos.')),300000);
    (async()=>{try{
      const fetchedSource = await fetchMoonrakerGcodeSource(source, remotePath => {
        const route='/server/files/gcodes/'+remotePath.split('/').map(encodeURIComponent).join('/');
        return moonrakerFetch(key,route,{controller,timeout:300000,allowNotFound:true,allowHiddenPathForbidden:remotePath===source.remotePath&&source.remotePath.split('/').pop().startsWith('.')&&source.fallbackRemotePath!==source.remotePath});
      }, () => moonrakerJson(key,'/server/files/list?root=gcodes',{timeout:15000}));
      const response = fetchedSource.response;
      const reader=response.body?.getReader?.();if(!reader)throw new Error('No se pudo leer progresivamente la respuesta completa de Moonraker.');
      const chunks=[];let total=0;const maxBytes=512*1024*1024,contentLength=Number(response.headers?.get?.('content-length'))||0;
      if(contentLength>maxBytes)throw new Error('El G-code o paquete 3MF supera el límite de seguridad de 512 MiB.');
      while(true){const {done,value}=await reader.read();if(done)break;if(value?.byteLength){total+=value.byteLength;if(total>maxBytes){try{await reader.cancel();}catch(_){}throw new Error('El G-code o paquete 3MF supera el límite de seguridad de 512 MiB.');}chunks.push(Buffer.from(value));job.progress=contentLength?Math.min(90,Math.max(5,Math.floor(total*90/contentLength))):Math.min(85,Math.max(5,Math.floor(total/(total+16*1024*1024)*85)));job.message=contentLength?`Lectura del G-code completo en curso… ${job.progress}%`:`Lectura del G-code completo en curso… ${(total/1024/1024).toFixed(1)} MiB`;}}
      const downloaded=Buffer.concat(chunks,total);
      const gcode=source.archiveEntry?extractActiveGcode(downloaded,{gcodeFile:source.archiveEntry,activeName:name,plateIndex:source.plateIndex}):{buffer:downloaded,entryName:''};
      const parsed=parseDirectGcode(gcode.buffer,name,{source:source.archiveEntry?'G-code extraído del paquete 3MF activo de Moonraker':'G-code descargado directamente de Moonraker',sourceEntry:gcode.entryName,remotePath:fetchedSource.remotePath});
      Object.assign(job,parsed,{state:'completed',progress:100,result:parsed,controller:null});
    }catch(error){job.state=controller.signal.aborted?'cancelled':'error';job.error=error.message||String(error);if(job.state==='error')writeLog('[Moonraker G-code] '+job.filename+' · '+job.error);job.message=job.state==='cancelled'?'Lectura cancelada.':'No se pudo leer el G-code.';job.controller=null;}finally{clearTimeout(hardTimeout);if(job.state!=='completed'&&directGcodeJobsByKey.get(jobKey)===id)directGcodeJobsByKey.delete(jobKey);}})();
    return {ok:true,started:true,jobId:id,filename:name,direct:true};
  }
  async function startBambuGcodeRead(ip,requestedFilename) {
    const key=validatePrinterIp(ip),requested=String(requestedFilename||'').split(/[\\/]/).pop().trim();
    if(!requested||requested.includes('..'))throw new Error('Nombre del trabajo Bambu no válido.');
    const config=bambuConfigFor(key);if(!config?.accessCode)throw new Error('No hay un código LAN guardado para descargar el G-code de Bambu.');
    const status=await getBambuStatus(key,true),print=status.status?.print_stats||{},bambu=status.status?.bambu||{};
    const activeName=String(bambu.activeSubtaskName||print.filename||'').split(/[\\/]/).pop().trim();
    const activeState=String(print.state||status.status?.webhooks?.state||'').toLowerCase();
    if(!activeName)throw new Error('La Bambu está conectada, pero MQTT no ha identificado el nombre del trabajo activo.');
    if(normalizeBambuJobName(activeName)!==normalizeBambuJobName(requested))throw new Error(`El trabajo Bambu ha cambiado: ahora está activo ${activeName}, no ${requested}. No se asociará un G-code distinto.`);
    if(!['printing','paused','complete'].includes(activeState))throw new Error(`La Bambu no está en una impresión activa (estado: ${activeState||'desconocido'}).`);
    const gcodeFile=String(bambu.gcodeFile||'');
    // Distinguish repeated prints with the same filename. Prefer the printer's
    // task/subtask IDs and G-code start timestamp; never reuse an old parsed job
    // solely because the basename happens to match.
    const taskIdentity=[bambu.taskId,bambu.subtaskId,bambu.gcodeStartTime,gcodeFile].filter(value=>value!==null&&value!==undefined&&String(value)!=='').join('|')||activeName.toLowerCase();
    const jobKey=key+'|'+activeName.toLowerCase()+'|'+taskIdentity,existingId=directGcodeJobsByKey.get(jobKey),existing=existingId&&directGcodeJobs.get(existingId);
    if(existing&&(['reading','completed'].includes(existing.state))&&Date.now()-(existing.createdAt||0)<10*60*1000)return {ok:true,started:true,shared:true,jobId:existing.id,filename:activeName,direct:true,source:'bambu-ftps'};
    const id=require('node:crypto').randomBytes(16).toString('hex'),controller=new AbortController();
    const job={id,ip:key,filename:activeName,state:'reading',progress:0,message:'Conectando por FTPS al almacenamiento local de Bambu…',controller,result:null,createdAt:Date.now(),source:'bambu-ftps',taskIdentity};
    directGcodeJobs.set(id,job);directGcodeJobsByKey.set(jobKey,id);
    const hardTimeout=setTimeout(()=>controller.abort(new Error('La descarga del G-code Bambu superó el límite de tiempo de lectura.')),360000);
    (async()=>{try{
      job.message='Buscando el paquete del trabajo activo en la Bambu…';job.progress=2;
      const downloaded=await downloadActiveBambuGcode({host:key,accessCode:config.accessCode,activeName,gcodeFile,signal:controller.signal,onPhase:phase=>{if(controller.signal.aborted)return;job.progress=Math.max(job.progress,Math.min(8,job.progress+1));job.message=String(phase||'Leyendo el trabajo activo de la Bambu…');},onProgress:(received,total)=>{if(controller.signal.aborted)return;const ratio=total>0?Math.min(1,received/total):0;job.progress=Math.max(job.progress,10+Math.floor(ratio*65));job.message='Descargando la placa G-code activa desde la Bambu…';}});
      if(controller.signal.aborted)throw controller.signal.reason||new Error('Lectura cancelada.');
      job.progress=86;job.message='Analizando materiales, gramos y tiempo del G-code de Bambu…';
      // Releer MQTT al finalizar evita asociar un paquete descargado al trabajo
      // siguiente si la impresora cambió de archivo durante la transferencia.
      const latest=await getBambuStatus(key,true),latestPrint=latest.status?.print_stats||{},latestBambu=latest.status?.bambu||{},latestFile=String(latestBambu.activeSubtaskName||latestPrint.filename||'').split(/[\\/]/).pop().trim();
      if(normalizeBambuJobName(latestFile)!==normalizeBambuJobName(activeName))throw new Error(`La impresión Bambu cambió a ${latestFile||'otro trabajo'} durante la descarga. Se descartó el G-code para evitar asociar materiales incorrectos.`);
      // Same basename is not sufficient: the user can print the same project
      // twice. Compare every task identity field reported on both MQTT reads.
      for(const field of ['taskId','subtaskId','gcodeStartTime','gcodeFile']){
        const before=bambu[field],after=latestBambu[field];
        if(before!==null&&before!==undefined&&String(before)!==''&&after!==null&&after!==undefined&&String(after)!==''&&String(before)!==String(after)){
          throw new Error('La Bambu ha iniciado otro trabajo con el mismo nombre durante la descarga. Se descartó el G-code para no asociar datos de otra impresión.');
        }
      }
      const parsed=parseDirectGcode(downloaded.buffer,activeName,{source:'G-code del trabajo activo descargado automáticamente por FTPS LAN de Bambu',sourceEntry:downloaded.entryName,remotePath:downloaded.remotePath});
      if(!parsed.items.length||!parsed.totalGrams||parsed.items.every(item=>!(item.grams>0)))throw new Error('El G-code de Bambu no contiene gramos positivos por material. No se calcularán costes ni se descontará inventario.');
      Object.assign(job,parsed,{state:'completed',progress:100,result:parsed,controller:null,projectBytes:downloaded.projectBytes,taskIdentity});
      job.message='G-code de Bambu leído y asociado al trabajo activo.';
    }catch(error){job.state=controller.signal.aborted?'cancelled':'error';job.error=error.message||String(error);job.message=job.state==='cancelled'?'Lectura cancelada.':'No se pudo leer automáticamente el G-code de Bambu.';job.controller=null;}finally{clearTimeout(hardTimeout);if(job.state!=='completed'&&directGcodeJobsByKey.get(jobKey)===id)directGcodeJobsByKey.delete(jobKey);}})();
    return {ok:true,started:true,jobId:id,filename:activeName,direct:true,source:'bambu-ftps'};
  }
  async function scanDirectPrinters() {
    const prefixes=new Set();for(const entries of Object.values(os.networkInterfaces()))for(const item of entries||[]){if(item.family==='IPv4'&&!item.internal){const p=item.address.split('.');if(p.length===4)prefixes.add(p.slice(0,3).join('.'));}}
    const queue=[];for(const prefix of prefixes)for(let i=1;i<=254;i++)queue.push(`${prefix}.${i}`);
    const found=[];let active=0;await new Promise(resolve=>{const pump=()=>{while(active<48&&queue.length){const ip=queue.shift();active++;const socket=new net.Socket();let done=false;const finish=async connected=>{if(done)return;done=true;socket.destroy();active--;if(connected){try{const info=await moonrakerJson(ip,'/printer/info',{timeout:1800});if(info?.result)found.push({ip,hostname:info.result.hostname||'',softwareVersion:info.result.software_version||'',state:info.result.state||'ready',online:true});}catch(_){}}if(!queue.length&&!active)resolve();else pump();};socket.setTimeout(650);socket.once('connect',()=>finish(true));socket.once('timeout',()=>finish(false));socket.once('error',()=>finish(false));socket.connect(7125,ip);}if(!queue.length&&!active)resolve();};pump();});
    return {ok:true,printers:found,ip:found[0]?.ip||'',printerInfo:found[0]||null,message:found.length?'':'No se encontraron impresoras Moonraker en la red local.'};
  }
  ipcMain.handle('pcp-printer-event:sound', async (_event, eventKey='completed') => {
    if (!isWindows) return {ok:false,unsupported:true};
    const key=String(eventKey||'completed').toLowerCase();
    // Louder native WAV is built and unit-tested independently of Electron IPC.
    const soundResult=createPrinterEventWav(key);
    const wav=soundResult.wav;
    const soundPath=path.join(os.tmpdir(),`pcp-printer-event-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2,8)}.wav`);
    try {
      await fs.promises.writeFile(soundPath,wav);
      const safePath=soundPath.replace(/'/g,"''");
      const command=`$ErrorActionPreference='Stop'; $player=New-Object System.Media.SoundPlayer('${safePath}'); $player.Load(); $player.PlaySync(); $player.Dispose();`;
      await execFileAsync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:10000,maxBuffer:16384});
      return {ok:true,method:'System.Media.SoundPlayer',event:key};
    } catch (error) {
      console.warn('[PCP] SoundPlayer no disponible; se probará el tono nativo de Windows:',error?.message||error);
      try {
        const fallbackTones=PRINTER_EVENT_SOUND_PATTERNS[key]||PRINTER_EVENT_SOUND_PATTERNS.completed;
        const beepScript=[...fallbackTones,...fallbackTones,...fallbackTones].map(({hz,ms})=>`[Console]::Beep(${hz},${ms})`).join('; Start-Sleep -Milliseconds 180; ');
        await execFileAsync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$ErrorActionPreference='Stop'; ${beepScript}`],{windowsHide:true,timeout:10000,maxBuffer:16384});
        return {ok:true,method:'Windows Console.Beep fallback',event:key};
      } catch (fallbackError) {
        console.error('[PCP] No se pudo reproducir el aviso sonoro de impresión:',fallbackError?.message||fallbackError);
        return {ok:false,error:String(fallbackError?.message||error?.message||'No se pudo reproducir el sonido')};
      }
    } finally {
      try { await fs.promises.unlink(soundPath); } catch (_) {}
    }
  });
  ipcMain.handle('pcp-notification:show', async (_event, payload={}) => {
    if (!Notification.isSupported()) return {ok:false, unsupported:true};
    const title=String(payload.title||APP_NAME).slice(0,180), body=String(payload.body||'').slice(0,900);
    const notification=new Notification({title,body,silent:true});
    notification.show();
    return {ok:true};
  });

  // v2.0.14 — consulta de cámaras registradas Moonraker; U1 original keepalive + JPEG.
  // Los tokens se cifran con safeStorage y nunca se guardan en localStorage.
  const cameraMonitorLastStart = new Map();
  function cameraTokenFile(){return path.join(app.getPath('userData'),'camera-tokens.enc');}
  function readCameraTokens(){
    try{const file=cameraTokenFile();if(!fs.existsSync(file)||!safeStorage.isEncryptionAvailable())return {};return JSON.parse(safeStorage.decryptString(Buffer.from(fs.readFileSync(file,'utf8'),'base64')))||{};}catch(_){return {};}
  }
  function writeCameraTokens(tokens){
    if(!safeStorage.isEncryptionAvailable())throw new Error('El almacenamiento seguro de Windows no está disponible.');
    fs.writeFileSync(cameraTokenFile(),safeStorage.encryptString(JSON.stringify(tokens)).toString('base64'),'utf8');
  }
  ipcMain.handle('pcp-camera:token-get',(_event,ip)=>{const key=validatePrinterIp(ip);return readCameraTokens()[key]||'';});
  ipcMain.handle('pcp-camera:token-set',(_event,ip,token)=>{const key=validatePrinterIp(ip),value=String(token||'').trim();if(value.length>1024)throw new Error('Token demasiado largo.');const tokens=readCameraTokens();if(value)tokens[key]=value;else delete tokens[key];writeCameraTokens(tokens);return {ok:true};});
  async function cameraStartMonitor(ip,token){
    const key=ip+'|'+(token||''),now=Date.now(),last=cameraMonitorLastStart.get(key)||0;
    if(now-last<7000)return {ok:true,cached:true};
    cameraMonitorLastStart.set(key,now);
    const wsUrl=`ws://${ip}/websocket${token?`?token=${encodeURIComponent(token)}`:''}`;
    return await new Promise((resolve,reject)=>{
      let settled=false,ws,commandId=Math.floor(now%1000000);
      const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timeout);try{ws?.close();}catch(_){};err?reject(err):resolve(result||{ok:true});};
      const timeout=setTimeout(()=>finish(new Error('La impresora no respondió al comando de cámara.')),6000);
      try{ws=new WebSocket(wsUrl);}catch(e){finish(e);return;}
      ws.addEventListener('open',()=>{try{ws.send(JSON.stringify({jsonrpc:'2.0',id:commandId,method:'camera.start_monitor',params:{domain:'lan',interval:0}}));}catch(e){finish(e);}});
      ws.addEventListener('message',ev=>{try{const msg=JSON.parse(String(ev.data));if(msg.id===commandId){if(msg.error)finish(new Error(msg.error.message||'La impresora rechazó camera.start_monitor.'));else finish(null,{ok:true,started:true});}}catch(_){} });
      ws.addEventListener('error',()=>finish(new Error('No se pudo conectar al WebSocket de la impresora.')));
      ws.addEventListener('close',ev=>{if(!settled&&ev.code!==1000)finish(new Error('La conexión WebSocket de cámara se cerró.'));});
    });
  }

  // v2.0.16 — señalización WebRTC Creality K2 desde PCP, sin CORS ni cambios en impresora.
  ipcMain.handle('pcp-camera:creality-signal', async (_event, ip, request, encryptedProtocol) => {
    const key = validatePrinterIp(ip);
    if (!request || typeof request !== 'object' || request.type !== 'offer' || typeof request.sdp !== 'string' || request.sdp.length > 160000) throw new Error('Oferta WebRTC no válida.');
    if (request.token !== undefined && (typeof request.token !== 'string' || request.token.length > 2048)) throw new Error('Token de cámara no válido.');
    const payload = Buffer.from(JSON.stringify(request), 'utf8').toString('base64');
    const endpoint = encryptedProtocol ? `http://${key}/call/webrtc_local` : `http://${key}:8000/call/webrtc_local`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'plain/text' }, body: payload, signal: controller.signal });
      const text = (await response.text()).trim();
      if (!response.ok) throw new Error(`La impresora respondió HTTP ${response.status}.`);
      if (!text || text === '{}') throw new Error('La impresora no devolvió la respuesta WebRTC.');
      let answer; try { answer = JSON.parse(Buffer.from(text, 'base64').toString('utf8')); } catch (_) { throw new Error('Respuesta de cámara inválida.'); }
      if (!answer || answer.type !== 'answer' || typeof answer.sdp !== 'string') throw new Error('La respuesta WebRTC no contiene SDP válido.');
      return answer;
    } finally { clearTimeout(timer); }
  });
  ipcMain.handle('pcp-camera:webcams-list',async(_event,ip)=>{const key=validatePrinterIp(ip);try{const response=await moonrakerJson(key,'/server/webcams/list',{timeout:5000});return response?.result||response||{};}catch(error){return {ok:false,error:String(error.message||error)};}});
  ipcMain.handle('pcp-camera:bambu-frame', async (_event, rawIp) => {
    const key = validatePrinterIp(rawIp);
    const config = bambuConfigFor(key);
    if (!config || !config.accessCode) throw new Error('No hay credenciales LAN guardadas para esta cámara Bambu.');
    if (bambuCameraInflight.has(key)) return bambuCameraInflight.get(key);
    const task = (async () => {
      const jpeg = await bambuCameraClient.readFrame({ host: key, accessCode: config.accessCode });
      return { ok: true, data: jpeg.toString('base64'), contentType: 'image/jpeg', capturedAt: Date.now() };
    })();
    bambuCameraInflight.set(key, task);
    try { return await task; } finally { if (bambuCameraInflight.get(key) === task) bambuCameraInflight.delete(key); }
  });
  ipcMain.handle('pcp-camera:frame',async(_event,ip,cameraPath='/server/files/camera/monitor.jpg')=>{
    const key=validatePrinterIp(ip),token=readCameraTokens()[key]||'';
    const safePath=String(cameraPath||'/server/files/camera/monitor.jpg');if(!safePath.startsWith('/')||safePath.includes('..')||safePath.length>256||/[\\\r\n]/.test(safePath))throw new Error('Ruta de cámara no válida.');
    await cameraStartMonitor(key,token);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
    try{const response=await fetch(`http://${key}${safePath}${safePath.includes('?')?'&':'?'}pcp=${Date.now()}`,{signal:controller.signal,cache:'no-store',headers:{'Cache-Control':'no-cache'}});if(!response.ok)throw new Error(`La cámara respondió HTTP ${response.status}`);const buffer=Buffer.from(await response.arrayBuffer());if(buffer.length<100||buffer.length>8*1024*1024)throw new Error('Imagen de cámara no válida.');return {ok:true,data:buffer.toString('base64'),contentType:'image/jpeg',capturedAt:Date.now()};}finally{clearTimeout(timer);}
  });

  ipcMain.handle('pcp-printer:request',async(_event,ip,action,params={})=>{
    const operation=String(action||'');
    if(operation==='bambu-list') return { ok: true, printers: listBambuPrinters() };
    if(operation==='bambu-configure') return configureBambuPrinter({ ...params, ip: params.ip || ip });
    if(operation==='bambu-remove') return removeBambuPrinter(params.ip || ip);
    if(operation==='discover') {
      const discovered = await scanDirectPrinters();
      const bambu = listBambuPrinters();
      const merged = new Map((discovered.printers || []).map(printer => [printer.ip, printer]));
      for (const printer of bambu) merged.set(printer.ip, printer);
      const printers = Array.from(merged.values());
      return { ...discovered, printers, ip: discovered.ip || printers[0]?.ip || '', message: printers.length ? '' : discovered.message };
    }
    const job=String(params.id||'')?directGcodeJobs.get(String(params.id)):null;
    const key=validatePrinterIp(ip||job?.ip||defaultPrinterIp());
    const bambuConfig = bambuConfigFor(key);
    switch(operation){
      case 'config': return bambuConfig ? { ok:true, ip:key, online:bambuClients.get(key)?.connected===true, direct:true, model:'Bambu Lab A1', protocol:'bambu-mqtts' } : {ok:true,ip:key,online:null,direct:true};
      case 'status': return bambuConfig ? getBambuStatus(key,!!params.force) : directPrinterStatus(key,!!params.force);
      case 'printer': { if (bambuConfig) { const status=await getBambuStatus(key,true),ps=status.status?.print_stats||{},wh=status.status?.webhooks||{};return { ...safeBambuIdentity(bambuConfig,true), ok:true, online:true, printerOffline:false, state:ps.state||wh.state||'ready', filename:ps.filename||'', status:status.status, printerAdapter:'bambu-lan', source:status.source }; } const info=await moonrakerJson(key,'/printer/info'),status=await directPrinterStatus(key,true),ps=status.status?.print_stats||{},wh=status.status?.webhooks||{};return {ok:true,online:true,printerOffline:false,ip:key,baseUrl:printerBase(key),name:info.result?.hostname||key,softwareVersion:info.result?.software_version||'',state:ps.state||wh.state||'ready',filename:ps.filename||'',status:status.status,direct:true};}
      case 'gcode-start': return bambuConfig ? startBambuGcodeRead(key,params.filename) : startDirectGcodeRead(key,params.filename);
      case 'gcode-progress': {if(!job||job.ip!==key)return {ok:false,state:'error',progress:0,error:'La lectura G-code ya no está disponible.'};const {controller,...safe}=job;return safe.state==='completed'?{...safe,...safe.result}:safe;}
      case 'gcode-cancel': {if(job&&job.ip===key&&job.controller){job.controller.abort();job.state='cancelled';job.progress=0;job.message='Lectura cancelada.';for(const [jobKey,value] of directGcodeJobsByKey)if(value===job.id)directGcodeJobsByKey.delete(jobKey);}return {ok:true,cancelled:true};}
      default: throw new Error('Operación directa de impresora no permitida.');
    }
  });

  function writeLog(message) {
    try {
      fs.mkdirSync(path.dirname(logFile()), { recursive: true });
      fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${message}\n`, 'utf8');
    } catch (_) {
      // Logging must never prevent the desktop app from starting.
    }
  }

  function startupTranslations() {
    const fallback = {
      preparing: 'Preparando Print Cost & Profit...',
      checking: 'Preparando almacenamiento local SQLite...',
      opening: 'Abriendo la aplicación...',
      delayed: 'Iniciando el programa, espera por favor…'
    };
    try {
      const source = fs.readFileSync(path.join(projectRoot(), 'js', 'traducciones.js'), 'utf8');
      const start = source.indexOf('const D={');
      if (start < 0) return fallback;
      const objectStart = source.indexOf('{', start);
      let depth = 0;
      let quote = null;
      let escaped = false;
      let objectEnd = -1;
      for (let i = objectStart; i < source.length; i++) {
        const ch = source[i];
        if (quote) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) { objectEnd = i + 1; break; }
      }
      if (objectEnd < 0) return fallback;
      const dictionary = vm.runInNewContext(`(${source.slice(objectStart, objectEnd)})`, Object.create(null), { timeout: 1000 });
      const locale = String(app.getLocale() || 'es').toLowerCase();
      const language = locale.startsWith('zh') ? 'zh-CN' : locale.startsWith('ar') ? 'ar' : locale.slice(0, 2);
      const index = ({ en: 0, fr: 1, de: 2, it: 3, pl: 4, ar: 5, 'zh-CN': 6 })[language];
      const get = key => {
        const values = dictionary[key];
        return language === 'es' || index === undefined ? key : (Array.isArray(values) && values[index]) || key;
      };
      return {
        preparing: get('Preparando Print Cost & Profit...'),
        checking: get('Preparando almacenamiento local SQLite...'),
        opening: get('Abriendo la aplicación...'),
        delayed: get('Iniciando el programa, espera por favor…')
      };
    } catch (error) {
      writeLog(`No se pudieron cargar las traducciones de la pantalla inicial: ${error.message}`);
      return fallback;
    }
  }

  function showStartupSplash() {
    const labels = startupTranslations();
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${APP_NAME}</title><style>
      *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;font-family:Segoe UI,Arial,sans-serif;background:#0b1220;color:#eef4ff}
      body{display:flex;align-items:center;justify-content:center;border:1px solid #263954;border-radius:14px;overflow:hidden}
      .wrap{width:100%;padding:34px 38px;text-align:center}.mark{width:64px;height:64px;margin:0 auto 18px;border-radius:18px;background:linear-gradient(145deg,#16b8a6,#5865df);display:flex;align-items:center;justify-content:center;font-size:29px;font-weight:800;color:white;box-shadow:0 10px 30px #0006}
      h1{font-size:21px;letter-spacing:.2px;margin:0 0 24px;font-weight:650}.status{font-size:13px;color:#c2d0e4;min-height:20px}.track{height:5px;margin:22px auto 0;max-width:300px;background:#1c2b43;border-radius:9px;overflow:hidden}.bar{height:100%;width:35%;border-radius:9px;background:linear-gradient(90deg,#18b8a6,#7184ff);animation:move 1.5s ease-in-out infinite alternate}@keyframes move{from{transform:translateX(-10%)}to{transform:translateX(205%)}}
      .hint{font-size:11px;color:#7489a7;margin-top:17px}
    </style></head><body><main class="wrap"><div class="mark">PCP</div><h1>Print Cost &amp; Profit</h1><div id="status" class="status">${labels.preparing}</div><div class="track"><div class="bar"></div></div><div class="hint">${labels.delayed}</div></main><script>window.setStatus=t=>{document.getElementById('status').textContent=t};</script></body></html>`;
    splashWindow = new BrowserWindow({
      width: 500, height: 330, frame: false, resizable: false, movable: true,
      minimizable: false, maximizable: false, show: false, center: true,
      alwaysOnTop: true, backgroundColor: '#0b1220',
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
    });
    splashWindow.once('ready-to-show', () => { if (splashWindow) splashWindow.show(); });
    splashWindow.on('closed', () => { splashWindow = null; });
    splashWindow.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(html)}`).catch(error => {
      writeLog(`No se pudo mostrar la pantalla de carga: ${error.message}`);
      if (splashWindow) { splashWindow.destroy(); splashWindow = null; }
    });
  }

  function updateStartupSplash(stage) {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    const labels = startupTranslations();
    const message = labels[stage] || labels.preparing;
    splashWindow.webContents.executeJavaScript(`window.setStatus(${JSON.stringify(message)})`).catch(() => {});
  }

  function closeStartupSplash() {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    splashWindow = null;
  }

  function isLocalOrBlobUrl(value) {
    if (value.startsWith('file://')) {
      try { const target=path.resolve(fileURLToPath(value)); const root=path.resolve(projectRoot()); return target===root || target.startsWith(root+path.sep); } catch (_) { return false; }
    }
    if (value === APP_ORIGIN || value.startsWith(`${APP_ORIGIN}/`)) return true;
    return value.startsWith(`blob:${APP_ORIGIN}/`) || value.startsWith('blob:file://');
  }

  function createMainWindow() {
    mainWindow = new BrowserWindow({
      width: 1480,
      height: 940,
      minWidth: 760,
      minHeight: 520,
      show: false,
      title: APP_NAME,
      backgroundColor: '#0b1220',
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(__dirname, 'preload.cjs'),
        webSecurity: true,
        spellcheck: true,
        backgroundThrottling: false
      }
    });

    mainWindow.setMenuBarVisibility(false);
    // Orca permanece como ventana Qt de nivel superior propiedad de PCP.
    // Es necesario para que sus diálogos modales (Crear proyecto, Abrir, Guardar)
    // sigan funcionando. Se reposiciona y limita al área visible de PCP.
    const scheduleOrcaBoundsSync=()=>{
      if(!orcaWindowHandle||!mainWindow||mainWindow.isDestroyed()||mainWindow.isMinimized())return;
      if(orcaResizeTimer)clearTimeout(orcaResizeTimer);
      orcaResizeTimer=setTimeout(()=>{
        orcaResizeTimer=null;
        if(orcaWindowHandle&&orcaLastRect)runOrcaEmbed('Resize',orcaLastRect).catch(error=>writeLog(`[ORCA] No se pudo sincronizar el laminador: ${error.message}`));
      },140);
    };
    mainWindow.on('move',scheduleOrcaBoundsSync);
    mainWindow.on('resize',scheduleOrcaBoundsSync);
    mainWindow.on('maximize',scheduleOrcaBoundsSync);
    mainWindow.on('unmaximize',scheduleOrcaBoundsSync);
    mainWindow.on('minimize',()=>{if(orcaWindowHandle)runOrcaEmbed('Hide').catch(()=>{});});
    mainWindow.on('restore',()=>{if(orcaWindowHandle){runOrcaEmbed('Show').then(()=>scheduleOrcaBoundsSync()).catch(()=>{});}});

    mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
      // Los documentos PDF se preparan en una ventana about:blank y después
      // navegan a un blob: del mismo origen. Electron bloquea about:blank
      // por defecto si no se autoriza explícitamente aquí.
      if (url === 'about:blank') {
        writeLog(`Ventana auxiliar local autorizada para documento (frame=${frameName || 'sin nombre'}).`);
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 980,
            height: 760,
            minWidth: 640,
            minHeight: 480,
            autoHideMenuBar: true,
            backgroundColor: '#0b1220',
            webPreferences: {
              nodeIntegration: false,
              contextIsolation: true,
              sandbox: true,
              webSecurity: true
            }
          }
        };
      }
      if (isLocalOrBlobUrl(url)) return { action: 'allow' };
      try {
        const parsed = new URL(url);
        if (['https:', 'http:', 'mailto:'].includes(parsed.protocol)) {
          shell.openExternal(url).catch(error => writeLog(`No se pudo abrir enlace externo: ${error.message}`));
        }
      } catch (_) {
        // Reject malformed or unsupported URL schemes.
      }
      return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (isLocalOrBlobUrl(url)) return;
      event.preventDefault();
      try {
        const parsed = new URL(url);
        if (['https:', 'http:', 'mailto:'].includes(parsed.protocol)) {
          shell.openExternal(url).catch(error => writeLog(`No se pudo abrir navegación externa: ${error.message}`));
        }
      } catch (_) {
        writeLog(`Navegación bloqueada: ${url}`);
      }
    });

    // Diagnóstico persistente del proceso de renderizado. Captura errores que
    // dejan la interfaz sin interacción aunque los archivos se descarguen bien.
    mainWindow.webContents.on('console-message', (_event, details) => {
      const level = details && details.level !== undefined ? details.level : 'desconocido';
      const message = details && details.message ? details.message : String(details || 'Mensaje de consola vacío');
      const source = details && details.sourceId ? details.sourceId : 'origen desconocido';
      const line = details && details.lineNumber ? details.lineNumber : '?';
      writeLog(`[RENDERER][console:${level}] ${message} (${source}:${line})`);
    });

    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      writeLog(`[RENDERER][process-gone] reason=${details && details.reason}; exitCode=${details && details.exitCode}`);
    });
    mainWindow.webContents.on('unresponsive', () => writeLog('[RENDERER] La interfaz ha dejado de responder.'));
    mainWindow.webContents.on('responsive', () => writeLog('[RENDERER] La interfaz ha recuperado la respuesta.'));

    mainWindow.webContents.on('dom-ready', () => {
      writeLog('[RENDERER] DOM listo; documento principal cargado y analizado.');
      mainWindow.webContents.executeJavaScript(`(() => {
        if (window.__pcpRuntimeDiagnosticsInstalled) return;
        window.__pcpRuntimeDiagnosticsInstalled = true;
        window.addEventListener('error', event => {
          try { console.error('[PCP_RUNTIME_ERROR]', event.message || 'Error sin mensaje', event.filename || '', event.lineno || 0, event.colno || 0, event.error && event.error.stack ? event.error.stack : ''); } catch (_) {}
        }, true);
        window.addEventListener('unhandledrejection', event => {
          try { const reason = event.reason; console.error('[PCP_UNHANDLED_REJECTION]', reason && reason.stack ? reason.stack : String(reason)); } catch (_) {}
        });
        console.info('[PCP_DIAGNOSTICS] Captura de errores de ejecución instalada.');
      })();`).catch(error => writeLog(`[RENDERER] No se pudo instalar captura adicional: ${error.message}`));
    });

    mainWindow.webContents.on('did-fail-load', (_event, code, description, validatedURL, isMainFrame) => {
      writeLog(`[RENDERER][did-fail-load] code=${code}; description=${description}; url=${validatedURL}; mainFrame=${isMainFrame}`);
    });
    mainWindow.webContents.on('did-finish-load', () => {
      writeLog('[RENDERER] Carga principal finalizada.');
      if(pendingIntegrationPayload){const payload=pendingIntegrationPayload;pendingIntegrationPayload=null;deliverIntegrationPayload(payload);}
      processIntegrationInbox();
    });

    // DevTools disponibles también en la versión instalada.
    // Ctrl+Shift+I o F12 abre/cierra las herramientas sin compilación especial.
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const isDevToolsShortcut = input.key === 'F12' || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i');
      if (!isDevToolsShortcut) return;
      event.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.webContents.isDevToolsOpened()) mainWindow.webContents.closeDevTools();
        else mainWindow.webContents.openDevTools({ mode: 'detach' });
      }
    });

    mainWindow.once('ready-to-show', () => {
      if (mainWindow) mainWindow.show();
      closeStartupSplash();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    mainWindow.loadFile(path.join(projectRoot(), 'Print_Cost_Profit.html')).catch(error => {
      writeLog(`No se pudo cargar la interfaz: ${error.message}`);
    });

    if (!app.isPackaged && process.env.PCP_DESKTOP_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
    writeLog('Diagnóstico del renderizador activo. DevTools: Ctrl+Shift+I o F12.');
  }


  function nativeHandleToHex(buffer) {
    try { return `0x${buffer.readBigUInt64LE(0).toString(16)}`; } catch (_) { return '0x0'; }
  }

  function orcaScreenRect(rect) {
    if (!mainWindow || mainWindow.isDestroyed()) throw new Error('La ventana principal no está disponible.');
    const content=mainWindow.getContentBounds();
    if(!rect||![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.width<100||rect.height<100)throw new Error('El área del laminador todavía no tiene un tamaño válido.');
    if(mainWindow.isMinimized())throw new Error('La ventana principal está minimizada; se pospondrá la colocación de Orca.');
    const display=screen.getDisplayMatching(content);
    const scale=display && display.scaleFactor ? display.scaleFactor : 1;
    const left=Math.max(0,Math.min(content.width-1,Number(rect.x)||0));
    const top=Math.max(0,Math.min(content.height-1,Number(rect.y)||0));
    const width=Math.max(1,Math.min(Number(rect.width)||1,content.width-left));
    const height=Math.max(1,Math.min(Number(rect.height)||1,content.height-top));
    return {
      x:Math.round((content.x + left)*scale),
      y:Math.round((content.y + top)*scale),
      width:Math.max(1,Math.round(width*scale)),
      height:Math.max(1,Math.round(height*scale))
    };
  }

  async function runOrcaEmbed(action, rect = null, scrollSteps = 0) {
    if (!isWindows) throw new Error('La integración nativa de Orca está disponible actualmente en Windows.');
    const script=path.join(projectRoot(),'desktop','electron','orca-window.ps1');
    if(!fs.existsSync(script))throw new Error('No se encuentra el componente de integración de ventana de Orca.');
    const args=['-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-Action',action];
    if(action==='ScrollOptions')args.push('-ScrollSteps',String(scrollSteps));
    if(action==='Attach'){
      if(!orcaProcess||!mainWindow||mainWindow.isDestroyed())throw new Error('Orca o la ventana principal no están preparados.');
      const r=orcaScreenRect(rect||orcaLastRect);
      args.push('-ProcessId',String(orcaProcess.pid),'-OwnerHandle',nativeHandleToHex(mainWindow.getNativeWindowHandle()),'-ExecutablePath',orcaExecutable,
        '-X',String(r.x),'-Y',String(r.y),'-Width',String(r.width),'-Height',String(r.height));
    }else if(orcaWindowHandle){
      args.push('-WindowHandle',orcaWindowHandle);
      if(action==='Refresh'&&mainWindow&&!mainWindow.isDestroyed())args.push('-OwnerHandle',nativeHandleToHex(mainWindow.getNativeWindowHandle()));
      if(action==='Resize'){
        if(!mainWindow||mainWindow.isDestroyed())throw new Error('La ventana principal no está disponible.');
        const r=orcaScreenRect(rect||orcaLastRect);
        args.push('-OwnerHandle',nativeHandleToHex(mainWindow.getNativeWindowHandle()),
          '-X',String(r.x),'-Y',String(r.y),'-Width',String(r.width),'-Height',String(r.height));
      }
    }
    const {stdout,stderr}=await execFileAsync('powershell.exe',args,{windowsHide:true,timeout:105000,maxBuffer:1024*1024});
    const match=String(stdout||'').match(/HWND=(0x[0-9a-f]+)/i);
    const pidMatch=String(stdout||'').match(/(?:^|;)PID=(\d+)/i);
    const titleMatch=String(stdout||'').match(/(?:^|;)TITLE=([^;\r\n]+)/i);
    if(action==='Attach'&&(!match||!pidMatch))throw new Error('Orca respondió sin un identificador de ventana o proceso válido.');
    if(match)orcaWindowHandle=match[1];
    if(pidMatch)orcaWindowProcessId=Number(pidMatch[1]);
    if(stderr&&String(stderr).trim())writeLog(`[ORCA] ${String(stderr).trim()}`);
    writeLog(`[ORCA] ${action} completado. ${String(stdout||'').trim()}`);
    return {ok:true,output:String(stdout||'').trim(),windowTitle:titleMatch?.[1]?.trim()||''};
  }

  ipcMain.handle('pcp-orca:launch', async () => {
    if (!isWindows) return {ok:false,error:'La integración nativa está disponible actualmente en Windows.'};
    if (orcaWindowProcessId && orcaWindowHandle) {
      try { await runOrcaEmbed('Show'); return {ok:true,alreadyRunning:true}; } catch (_) {}
    }
    const candidates=[
      path.join(process.env.ProgramFiles||'C:\\Program Files','Snapmaker_Orca','snapmaker-orca.exe'),
      path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Snapmaker_Orca','snapmaker-orca.exe'),
      path.join(process.env.LOCALAPPDATA||'','Programs','Snapmaker Orca','snapmaker-orca.exe')
    ];
    const detected=candidates.find(candidate=>candidate&&fs.existsSync(candidate));
    if(detected){orcaExecutable=detected;writeLog(`[ORCA] Ejecutable detectado automáticamente: ${orcaExecutable}`);}
    else{
      const picked=await dialog.showOpenDialog(mainWindow,{title:'Seleccionar Snapmaker Orca',properties:['openFile'],filters:[{name:'Aplicación Windows',extensions:['exe']}]});
      if(picked.canceled||!picked.filePaths[0])return {ok:false,canceled:true};
      orcaExecutable=picked.filePaths[0];
    }
    try{
      writeLog(`[ORCA] Inicio integrado mediante ventana nativa superpuesta solicitado. Ejecutable=${orcaExecutable}`);
      orcaProcess=spawn(orcaExecutable,[],{cwd:path.dirname(orcaExecutable),detached:false,windowsHide:false,stdio:'ignore'});
      writeLog(`[ORCA] Proceso lanzador creado. PID=${orcaProcess.pid||'desconocido'}`);
      orcaProcess.once('error',e=>writeLog(`[ORCA] Error al iniciar: ${e.message}`));
      orcaProcess.once('exit',(code,signal)=>writeLog(`[ORCA] Proceso lanzador finalizado: código=${code}; señal=${signal||'ninguna'}; PID=${orcaProcess?.pid||'desconocido'}; ventana=${orcaWindowHandle||'no asociada'}; PID ventana=${orcaWindowProcessId||'desconocido'}.`));
      const attached=await runOrcaEmbed('Attach',orcaLastRect);
      if(mainWindow&&!mainWindow.isDestroyed())mainWindow.focus();
      return {ok:true,path:orcaExecutable,windowHandle:orcaWindowHandle,windowPid:orcaWindowProcessId,windowTitle:attached.windowTitle||''};
    }catch(error){
      writeLog(`[ORCA] No se pudo mostrar el laminador en el área integrada: ${error.stack||error.message}`);
      orcaWindowHandle=null;orcaWindowProcessId=null;
      return {ok:false,error:error.message};
    }
  });

  // Modo de diagnóstico: inicia Orca como ventana independiente, sin SetParent entre Qt y Electron.
  ipcMain.handle('pcp-orca:launch-external', async () => {
    if (!isWindows) return { ok:false, error:'La apertura independiente está disponible actualmente en Windows.' };
    if (orcaExternalProcess && orcaExternalProcess.exitCode === null && !orcaExternalProcess.killed) {
      try { orcaExternalProcess.kill(0); return {ok:true,alreadyRunning:true}; } catch (_) {}
    }
    if (orcaWindowProcessId) return {ok:false,error:'Cierra o separa primero la instancia integrada de Orca antes de abrir otra ventana.'};
    const picked = await dialog.showOpenDialog(mainWindow,{title:'Seleccionar Snapmaker Orca para abrir en ventana independiente',properties:['openFile'],filters:[{name:'Aplicación Windows',extensions:['exe']}]});
    if (picked.canceled || !picked.filePaths[0]) return {ok:false,canceled:true};
    const executable=picked.filePaths[0];
    try {
      const child=spawn(executable,[],{cwd:path.dirname(executable),detached:true,windowsHide:false,stdio:'ignore'});
      orcaExternalProcess=child;
      child.once('error',error=>writeLog(`[ORCA-EXTERNO] Error al iniciar ${executable}: ${error.message}`));
      child.once('exit',(code,signal)=>{writeLog(`[ORCA-EXTERNO] Proceso lanzador finalizado. código=${code}; señal=${signal||'ninguna'}; ejecutable=${executable}`);if(orcaExternalProcess===child)orcaExternalProcess=null;});
      child.unref();
      writeLog(`[ORCA-EXTERNO] Inicio solicitado sin reparentar ventana. Ejecutable=${executable}; PID=${child.pid||'desconocido'}`);
      return {ok:true,path:executable,pid:child.pid||null};
    } catch(error) {writeLog(`[ORCA-EXTERNO] No se pudo iniciar: ${error.stack||error.message}`);return {ok:false,error:error.message};}
  });

  // Read-only: obtain the selected Orca machine's actual printable polygon.
  // MoldLab uses these live profile dimensions for all printer brands; it never writes
  // profile settings back to Orca or changes the selected printer/filaments.
  ipcMain.handle('pcp-orca:bed-profile', async (_event, requestedTarget = 'auto', selectionOverrides = null) => {
    const startedAt = Date.now();
    try {
      const profile = await resolveSlicerBedProfileInWorker({
        appDataPath: app.getPath('appData'),
        roamingPath: process.env.APPDATA,
        executablePath: orcaExecutable,
        targetSlicer: requestedTarget,
        selectionOverrides,
      });
      const elapsedMs = Date.now() - startedAt;
      if (!profile.ok) writeLog(`[MOLDLAB/3MF] No se pudo resolver la cama (${requestedTarget}) en ${elapsedMs} ms: ${profile.error}`);
      else writeLog(`[MOLDLAB/3MF] Cama ${profile.slicer}/${profile.printer}: ${profile.width.toFixed(2)} x ${profile.depth.toFixed(2)} mm; perfil=${profile.profilePath}; lectura=${elapsedMs} ms`);
      return profile;
    } catch (error) {
      const elapsedMs = Date.now() - startedAt;
      writeLog(`[MOLDLAB/3MF] Error leyendo el perfil de cama (${requestedTarget}) en ${elapsedMs} ms: ${error.stack || error.message}`);
      return { ok: false, error: error?.message || 'No se pudo leer el perfil de cama del laminador seleccionado.' };
    }
  });

  ipcMain.handle('pcp-orca:detach', async () => {
    try{await runOrcaEmbed('Detach');return {ok:true};}
    catch(error){return {ok:false,error:error.message};}
  });
  ipcMain.handle('pcp-orca:close', async () => {
    try{if(orcaWindowHandle)await runOrcaEmbed('Detach');}catch(error){writeLog(`[ORCA] No se pudo separar antes de cerrar: ${error.message}`);}
    if(orcaWindowProcessId&&isWindows){
      try{await execFileAsync('taskkill.exe',['/PID',String(orcaWindowProcessId),'/T','/F'],{windowsHide:true,timeout:8000});}
      catch(error){writeLog(`[ORCA] No se pudo finalizar el proceso de ventana ${orcaWindowProcessId}: ${error.message}`);}
    }
    if(orcaProcess&&!orcaProcess.killed){try{orcaProcess.kill();}catch(_){}}
    orcaProcess=null;orcaWindowHandle=null;orcaWindowProcessId=null;
    return {ok:true};
  });
  let orcaLastRect={x:220,y:110,width:900,height:650};
  ipcMain.handle('pcp-orca:place', async (_event,rect) => {
    if(!mainWindow||mainWindow.isDestroyed()||mainWindow.isMinimized()||!rect||typeof rect!=='object')return {ok:false};
    const b=mainWindow.getContentBounds();
    if(![rect.x,rect.y,rect.width,rect.height].every(v=>Number.isFinite(Number(v))))return {ok:false,error:'Medidas del panel no válidas.'};
    const x=Math.max(0,Math.round(Number(rect.x)||0));
    const y=Math.max(0,Math.round(Number(rect.y)||0));
    const width=Math.max(1,Math.min(Math.max(1,b.width-x),Math.round(Number(rect.width)||1)));
    const height=Math.max(1,Math.min(Math.max(1,b.height-y),Math.round(Number(rect.height)||1)));
    orcaLastRect={x,y,width,height};
    if(orcaWindowHandle){
      try{await runOrcaEmbed('Resize',orcaLastRect);}
      catch(error){
        writeLog(`[ORCA] El identificador anterior dejó de ser válido; se volverá a localizar la ventana estable de Orca: ${error.message}`);
        orcaWindowHandle=null;orcaWindowProcessId=null;
        try{await runOrcaEmbed('Attach',orcaLastRect);}
        catch(recoveryError){writeLog(`[ORCA] No se pudo recuperar la ventana principal de Orca: ${recoveryError.message}`);return {ok:false,error:recoveryError.message};}
      }
    }
    return {ok:true,bounds:orcaLastRect};
  });
  ipcMain.handle('pcp-orca:scroll-options', async (_event,steps) => {
    if(!orcaWindowHandle||!mainWindow||mainWindow.isDestroyed()||mainWindow.isMinimized())return {ok:false,error:'Laminador no iniciado'};
    const amount=Math.max(-12,Math.min(12,Math.trunc(Number(steps)||0)));
    if(!amount)return {ok:true};
    try{return await runOrcaEmbed('ScrollOptions',null,amount);}
    catch(error){writeLog(`[ORCA] No se pudieron desplazar las opciones de impresión: ${error.message}`);return {ok:false,error:error.message};}
  });
  ipcMain.handle('pcp-orca:visibility', async (_event,visible) => {
    if(orcaWindowHandle){
      try{await runOrcaEmbed(visible?'Show':'Hide');}
      catch(error){writeLog(`[ORCA] Error al cambiar visibilidad: ${error.message}`);}
    }
    return {ok:true,running:Boolean(orcaProcess||orcaWindowProcessId)};
  });

  function showStartupError() {
    closeStartupSplash();
    try {
      const errorPage = path.join(projectRoot(), 'desktop-error.html');
      if (!fs.existsSync(errorPage)) return;
      mainWindow = new BrowserWindow({
        width: 720,
        height: 520,
        minWidth: 520,
        minHeight: 420,
        resizable: true,
        show: false,
        title: APP_NAME,
        backgroundColor: '#0b1220',
        autoHideMenuBar: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webSecurity: true
        }
      });
      mainWindow.setMenuBarVisibility(false);
      mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());
      mainWindow.on('closed', () => { mainWindow = null; });
      mainWindow.loadFile(errorPage).catch(loadError => {
        writeLog(`No se pudo mostrar la pantalla de error: ${loadError.message}`);
        app.quit();
      });
    } catch (error) {
      writeLog(`No se pudo crear la pantalla de error: ${error.message}`);
      app.quit();
    }
  }

  async function startDesktopApp() {
    if (starting) return;
    starting = true;
    try {
      writeLog(`Inicio de ${APP_NAME} ${PUBLIC_VERSION}.`);
      updateStartupSplash('checking');
      await startThermoformAssetServer();
      // v2.0.265: Electron carga el HTML local y atiende SQLite/servicios por IPC.
      // No se inicia, consulta ni detiene ningún servidor HTTP de localhost.
      getDirectStorageDb();
      updateStartupSplash('opening');
      createMainWindow();
      startIntegrationInboxWatcher();
    } catch (error) {
      writeLog(`No se pudo iniciar la aplicación de escritorio: ${error.stack || error.message}`);
      // La pantalla de error está centralizada en traducciones.js y no toca SQLite.
      showStartupError();
    } finally {
      starting = false;
    }
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // Registra cierres inesperados de procesos Chromium asociados a la aplicación.
  // Es especialmente útil para distinguir un fallo de la interfaz PCP de un
  // cierre del proceso anfitrión durante las pruebas del laminador integrado.
  app.on('child-process-gone', (_event, details) => {
    const type = details && details.type ? details.type : 'desconocido';
    const reason = details && details.reason ? details.reason : 'desconocido';
    const exitCode = details && details.exitCode !== undefined ? details.exitCode : 'desconocido';
    writeLog(`[CHILD-PROCESS-GONE] type=${type}; reason=${reason}; exitCode=${exitCode}.`);
  });

  app.whenReady().then(() => {
    showStartupSplash();
    startDesktopApp();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) startDesktopApp();
  });

  app.on('before-quit', event => {
    // Cierre coordinado: finalizar Orca y sus procesos descendientes antes de salir.
    if (shutdownInProgress) return;
    event.preventDefault();
    shutdownInProgress = true;
    (async () => {
      if (orcaResizeTimer) { clearTimeout(orcaResizeTimer); orcaResizeTimer = null; }
      if (integrationInboxWatcher) { try { integrationInboxWatcher.close(); } catch (_) {} integrationInboxWatcher = null; }
      for (const client of bambuClients.values()) { try { client.close(); } catch (_) {} }
      bambuClients.clear();
      // No ejecutar PowerShell de separación durante el cierre: terminar el árbol
      // del proceso de Orca libera también su ventana Qt sin bloquear la salida.
      const pids = [...new Set([orcaWindowProcessId, orcaProcess?.pid, orcaExternalProcess?.pid].map(Number).filter(pid => Number.isInteger(pid) && pid > 0 && pid !== process.pid))];
      for (const pid of pids) {
        try {
          await execFileAsync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 10000 });
          writeLog(`[CIERRE] Árbol de procesos finalizado: PID ${pid}.`);
        } catch (error) { writeLog(`[CIERRE] PID ${pid}: ${error.message}`); }
      }
      if (orcaProcess && !orcaProcess.killed) { try { orcaProcess.kill(); } catch (_) {} }
      if (orcaExternalProcess && !orcaExternalProcess.killed) { try { orcaExternalProcess.kill(); } catch (_) {} }
      orcaProcess = null; orcaExternalProcess = null; orcaWindowHandle = null; orcaWindowProcessId = null;
      if (directStorageDb) { try { directStorageDb.close(); } catch (_) {} directStorageDb = null; }
      if (thermoformAssetServer) { try { await new Promise(resolve => thermoformAssetServer.close(resolve)); } catch (_) {} thermoformAssetServer = null; thermoformAssetBaseUrl = ''; }
      for (const server of thermoformLegacyServers.splice(0)) { try { await new Promise(resolve => server.close(resolve)); } catch (_) {} }
      thermoformAssetPorts = [];
    })().catch(error => writeLog(`[CIERRE] Error durante la limpieza: ${error.stack || error.message}`)).finally(() => app.quit());
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
