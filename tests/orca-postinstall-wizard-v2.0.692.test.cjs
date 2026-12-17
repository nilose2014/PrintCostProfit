"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');

test('NSIS launches the Orca setup guide from the actual install resources folder', () => {
  const nsis = read('build/installer.nsh');
  assert.match(nsis, /!macro\s+customInstall[\s\S]*?!macroend/);
  assert.match(nsis, /IfSilent\s+pcp_orca_setup_done/);
  assert.match(nsis, /\$INSTDIR\\resources\\pcp-app\\INSTALADOR_ORCA_AYUDA\.hta/);
  assert.match(nsis, /\$SYSDIR\\mshta\.exe/);
  assert.match(nsis, /ExecWait/);
  const filters = JSON.parse(read('package.json')).build.extraResources[0].filter;
  for (const file of ['Integracion_Orca_Postprocesado.bat','Integracion_Print_Cost_Profit.ps1','INSTALADOR_ORCA_AYUDA.hta']) {
    assert.ok(filters.includes(file), `${file} must be copied to resources/pcp-app`);
    assert.ok(fs.existsSync(path.join(root,file)), `${file} missing from source`);
  }
});

test('HTA derives the post-processing script path from its installed location', () => {
  const hta = read('INSTALADOR_ORCA_AYUDA.hta');
  assert.match(hta, /function\s+resolveScriptPath\s*\(/);
  assert.match(hta, /window\.location\.pathname/);
  assert.match(hta, /GetParentFolderName\(htaPath\)/);
  assert.match(hta, /BuildPath\(folder,'Integracion_Orca_Postprocesado\.bat'\)/);
  assert.match(hta, /route\.innerText=scriptPath/);
  assert.doesNotMatch(hta, /var\s+scriptPath\s*=\s*'C:\\\\PrintCostProfit/i, 'do not hard-code C:\\PrintCostProfit');
  assert.doesNotMatch(hta, /C:\\\\PrintCostProfit\\\\installer-language\.txt/i);
});

test('HTA resolves the BAT in the selected installation directory, including spaces', () => {
  const hta = read('INSTALADOR_ORCA_AYUDA.hta');
  const start = hta.indexOf('function resolveScriptPath(){');
  const end = hta.indexOf('\nvar scriptPath=resolveScriptPath();', start);
  assert.ok(start >= 0 && end > start, 'resolveScriptPath source block must exist');
  const source = hta.slice(start, end);
  const winPath = path.win32;
  const context = {
    window: { location: { pathname: '/C:/Program%20Files/Print%20Cost%20%26%20Profit/resources/pcp-app/INSTALADOR_ORCA_AYUDA.hta' } },
    decodeURIComponent,
    ActiveXObject: function () {
      return {
        GetParentFolderName: value => winPath.dirname(value),
        BuildPath: (folder, name) => winPath.join(folder, name)
      };
    }
  };
  vm.runInNewContext(source + '\nresult = resolveScriptPath();', context);
  assert.equal(context.result, 'C:\\Program Files\\Print Cost & Profit\\resources\\pcp-app\\Integracion_Orca_Postprocesado.bat');
});

test('Orca post-processor resolves its PowerShell script relative to its own folder', () => {
  const bat = read('Integracion_Orca_Postprocesado.bat');
  assert.match(bat, /%~dp0Integracion_Print_Cost_Profit\.ps1/i);
  assert.match(read('Integracion_Print_Cost_Profit.ps1'), /integration-inbox/);
});
