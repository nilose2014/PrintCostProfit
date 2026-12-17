// Validates the NSIS include before electron-builder reaches NSIS compilation.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const include = pkg.build?.nsis?.include;
assert.equal(include, 'build/installer.nsh', 'electron-builder NSIS include path must remain explicit and project-relative');
assert.ok(!path.isAbsolute(include) && !include.split(/[\\/]+/).includes('..'), 'NSIS include must not escape the project folder');
const includePath = path.join(root, include);
assert.ok(fs.existsSync(includePath), `Configured NSIS resource is missing: ${include}`);
const source = fs.readFileSync(includePath, 'utf8');
assert.ok(source.trim().length > 0, 'NSIS include must not be an empty/missing placeholder');
const activeLines = source.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith(';'));
assert.deepEqual(activeLines, [], 'PCP does not require custom NSIS execution hooks; keep this include comment-only until tested hooks are deliberately added');
assert.ok(pkg.scripts['test:installer-nsis-resource']?.includes(path.basename(__filename)), 'package.json must expose the NSIS-resource preflight');
console.log(`PASS PCP ${pkg.version}: configured NSIS include ${include} exists and contains no unreviewed installer commands.`);
