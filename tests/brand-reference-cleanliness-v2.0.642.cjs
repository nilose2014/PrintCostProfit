'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const forbidden = new RegExp(['create', 'lab', '3d'].join('[\\s_-]*'), 'i');
const ignored = new Set(['node_modules', '.git']);
const textExtensions = new Set(['.js','.mjs','.cjs','.ts','.tsx','.jsx','.html','.css','.json','.md','.txt','.yml','.yaml','.xml','.svg','.ps1','.bat','.cmd','.sh','.py','.toml','.ini','.config','.properties','.sql']);
const legalAuditDocument = (relative) => {
  const name = path.basename(relative);
  return name === 'THIRD_PARTY_NOTICES.md'
    || name === 'MIGRATION_STATUS.md'
    || /^RELEASE_AUDIT_.*\.md$/i.test(name)
    || /^MOLDLAB_SOURCE_INDEPENDENCE_.*\.md$/i.test(name)
    || /^SOURCE_REIMPLEMENTATION_PLAN_.*\.md$/i.test(name)
    || /^PROCEDENCIA_.*\.json$/i.test(name)
    || /^AUDITORIA_PROCEDENCIA_.*\.md$/i.test(name)
    || /^REFERENCE_RIGHTS_STATUS_.*\.md$/i.test(name)
    || /^LICENSE_DISTRIBUTION_AUDIT_.*\.md$/i.test(name);
};
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) files.push(full);
  }
}
walk(root);
const findings = [];
for (const file of files) {
  const relative = path.relative(root, file).replaceAll(path.sep, '/');
  if (forbidden.test(relative)) findings.push(`${relative}: filename`);
  const ext = path.extname(file).toLowerCase();
  if (legalAuditDocument(relative)) continue; // historical mentions are provenance records, not runtime branding
  if (!textExtensions.has(ext) && path.basename(file) !== 'VERSION' && path.basename(file) !== 'BUILD_ID') continue;
  const content = fs.readFileSync(file, 'utf8');
  if (forbidden.test(content)) findings.push(`${relative}: content`);
}
if (findings.length) {
  process.stderr.write(`FAIL: legacy product references remain:\n${findings.join('\n')}\n`);
  process.exit(1);
}
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
console.log(`PASS PCP ${version}: scanned ${files.length} file paths; source/runtime files are clean; excluded only explicit historical provenance/legal reports.`);
