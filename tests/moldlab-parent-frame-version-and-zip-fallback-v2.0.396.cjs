// PCP 2.0.414 — host must load the current MoldLab build and own the download fallback.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const core = JSON.parse(fs.readFileSync(path.join(root, 'moldlab-core/package.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
const workspaceHtml = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const exporter = fs.readFileSync(path.join(root, 'moldlab-core/src/export/browser-3mf.mjs'), 'utf8');
const electronMain = fs.readFileSync(path.join(root, 'desktop/electron/main.cjs'), 'utf8');

const currentPcpVersion = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
assert.equal(pkg.version, currentPcpVersion);
assert.equal(lock.version, currentPcpVersion);
assert.equal(lock.packages[''].version, currentPcpVersion);
assert.equal(lock.packages['moldlab-core'].version, core.version);

assert.ok(electronMain.includes(`const PUBLIC_VERSION = '${pkg.version}'`), 'the Windows desktop runtime must advertise the same PCP version');
assert.ok(html.includes(`id="pcpInstalledVersion">${pkg.version}</strong>`), 'the installed-version field must match package.json');
const frameBuild = html.match(/frame\.src=new URL\('index\.html\?pcpEmbed=1&build=([0-9.]+)/);
assert.ok(frameBuild, 'PCP host must define the embedded MoldLab cache key');
assert.equal(frameBuild[1], pkg.version, 'the parent must not load a stale MoldLab iframe build');
assert.ok(workspaceHtml.includes(`workspace.mjs?build=${pkg.version}`), 'the workspace module must use the current cache key');
assert.ok(workspace.includes(`PCP ${pkg.version}`), 'the Workspace footer must advertise the current PCP version');
assert.ok(exporter.includes(`MOLDLAB_CORE_PACKAGE_VERSION = '${core.version}'`), '3MF exporter must identify the currently packaged MoldLab Core version');

assert.match(html, /function downloadMoldLabExportInParent\(fileName, bytes\)/);
assert.match(html, /new Blob\(\[payload\], \{type:mime\}\)/);
assert.match(html, /URL\.createObjectURL\(blob\)/);
assert.match(html, /link\.download = safeName/);
assert.match(html, /link\.click\(\)/);
assert.match(html, /URL\.revokeObjectURL\(url\)/);
assert.match(html, /if\(event\.source!==frame\.contentWindow\)return/,
  'the host must accept export messages only from its MoldLab iframe');
const bridgeStart = html.indexOf("if(data.type==='pcp-thermoform-save-file')");
const bridgeEnd = html.indexOf("}else if(data.type==='pcp-thermoform-request-bed-profile')", bridgeStart);
assert.ok(bridgeStart >= 0 && bridgeEnd > bridgeStart, 'parent save-message handler must exist');
const saveBridge = html.slice(bridgeStart, bridgeEnd);
assert.match(saveBridge, /typeof window\.PCP_MOLDLAB_EXPORT\?\.save!=='function'[\s\S]*?downloadMoldLabExportInParent/,
  'parent Blob download must be used when the native Windows save bridge is unavailable');
assert.match(saveBridge, /if\(result\?\.canceled === true\)[\s\S]*?return;[\s\S]*?if\(result\?\.ok === true\)[\s\S]*?return;[\s\S]*?downloadMoldLabExportInParent/,
  'explicit cancellation must not be converted into a browser download');
assert.match(saveBridge, /catch\(error\)[\s\S]*?downloadMoldLabExportInParent/,
  'native save errors must fall back to a parent-window browser download');
assert.match(controller, /nativeSave\.result\?\.method === 'browser-download' \? 'Archivo preparado\.'/,
  'the child must distinguish a triggered browser download from a native file save');
assert.match(controller, /kind === '3mf' \|\| kind === 'project-3mf' \|\| kind === 'matrices-3mf' \|\| kind === 'kit'/, 'kit and 3MF exports must resolve a real target slicer profile');
assert.match(controller, /bedProfile = await resolveCompleteExportProfile\(targetSlicer\)/, 'all native project exports require a complete active profile');
assert.match(controller, /workerRequest\('manufacturing-preflight', \{ bedProfile, exportKind: kind \}\)/, 'physical preflight must use the resolved printer limits');
assert.doesNotMatch(controller, /generic-kit-layout-fallback/, 'kit export must not invent a provisional bed profile');
assert.match(controller, /workflowStale/);
assert.match(controller, /const interactiveHardwareObjects = createInteractiveTwoSidedThermoformPreviewObjects\(frontPieces, rearPieces, colours\)/, 'the hardware view must receive the interactive front/rear preview objects');
assert.match(controller, /hardwareViewer\.setObjects\(interactiveHardwareObjects/, 'hardware interaction preview must be rendered in its dedicated viewer');
assert.match(controller, /viewer\.setObjects\(combined/, 'the complete assembly remains in the standard result viewer');
assert.match(controller, /bytes: transferBytes/);
assert.match(controller, /postMessage\(payload, '\*', \[transferBytes\.buffer\]\)/,
  'only a cloned copy may be transferred to the parent');

// Exercise the real parent fallback function with a tiny ZIP-like payload.
const helperMatch = html.match(/  function downloadMoldLabExportInParent\(fileName, bytes\)[\s\S]*?\n  }\n  window\.addEventListener/);
assert.ok(helperMatch, 'download helper source must be extractable for a runtime contract test');
const helperSource = helperMatch[0].replace(/\n  window\.addEventListener$/, '');
const actions = { appended: null, clicked: false, removed: false, createdBlob: null, revoked: null, delay: null };
const fakeDocument = {
  body: { append(node) { actions.appended = node; } },
  createElement(tag) {
    assert.equal(tag, 'a');
    return { style: {}, click() { actions.clicked = true; }, remove() { actions.removed = true; } };
  },
};
const fakeURL = {
  createObjectURL(blob) { actions.createdBlob = blob; return 'blob:pcp-test'; },
  revokeObjectURL(url) { actions.revoked = url; },
};
const sandbox = {
  ArrayBuffer, Uint8Array, Blob, Error,
  document: fakeDocument, URL: fakeURL,
  setTimeout(callback, delay) { actions.revokeCallback = callback; actions.delay = delay; return 1; },
};
vm.runInNewContext(`${helperSource}\nglobalThis.runDownload = downloadMoldLabExportInParent;`, sandbox);
const result = sandbox.runDownload('tree-kit.zip', new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
assert.equal(result.ok, true);
assert.equal(result.method, 'browser-download');
assert.equal(result.bytes, 4);
assert.equal(actions.appended.download, 'tree-kit.zip');
assert.equal(actions.appended.href, 'blob:pcp-test');
assert.equal(actions.clicked, true);
assert.equal(actions.removed, true);
assert.equal(actions.createdBlob.type, 'application/zip');
assert.equal(actions.createdBlob.size, 4);
assert.equal(actions.delay, 30000);
assert.throws(() => sandbox.runDownload('empty.zip', new Uint8Array()), /EMPTY_EXPORT_BUFFER/);
console.log('PASS PCP 2.0.414: synchronized host/iframe build, Step 2 live preview, strict active-slicer profile resolution, Blob download and export-buffer preservation.');
