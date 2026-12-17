"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const locales = ['es', 'en', 'fr', 'de', 'it', 'pl', 'ar', 'zh-CN'];

test('all localized Help pages exist and are valid self-contained HTML documents', () => {
  for (const locale of locales) {
    const relative = `documentacion/documentacion-${locale}.html`;
    const file = path.join(root, relative);
    assert.ok(fs.existsSync(file), `missing localized Help page: ${relative}`);
    const html = read(relative);
    assert.match(html, /<!doctype html>/i);
    assert.match(html, new RegExp(`<html[^>]+lang=["']${locale}["']`, 'i'));
    assert.match(html, /<main[\s>]/i);
    assert.match(html, /GitHub Releases|GitHub|Release|Releases/i);
    const images = [...html.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1]);
    assert.ok(images.length >= 5, `${locale} help has too few screenshots (${images.length})`);
    for (const src of images) {
      assert.ok(!/^https?:/i.test(src), `${locale} help must use bundled screenshot: ${src}`);
      const target = path.resolve(path.dirname(file), decodeURIComponent(src));
      assert.ok(target.startsWith(path.join(root, 'docs', 'screenshots') + path.sep), `image escapes screenshot folder: ${src}`);
      assert.ok(fs.existsSync(target), `missing screenshot ${src} from ${relative}`);
    }
  }
});

test('Help button routes all supported languages to an existing local page', () => {
  const js = read('js/documentacion-opciones.js');
  for (const locale of ['es','en','fr','de','it','pl','ar','zh-CN']) {
    assert.ok(fs.existsSync(path.join(root, `documentacion/documentacion-${locale}.html`)));
  }
  assert.match(js, /documentacion\/\'\+files\[code\]/);
  assert.match(read('Print_Cost_Profit.html'), /id="pcpDocumentationLink"/);
  const main = read('desktop/electron/main.cjs');
  assert.match(main, /function isLocalOrBlobUrl\(value\)/);
  assert.match(main, /target\.startsWith\(root\+path\.sep\)/);
  assert.match(main, /if \(isLocalOrBlobUrl\(url\)\) return \{ action: 'allow' \}/);
  const pkg = JSON.parse(read('package.json'));
  const filters = pkg.build.extraResources[0].filter;
  assert.ok(filters.includes('documentacion/**/*'), 'localized Help HTML must be packaged');
  assert.ok(filters.includes('docs/screenshots/**/*'), 'Help screenshots must be packaged');
});

test('GitHub README variants and screenshots are integrated into the source project', () => {
  for (const file of ['README.md','README_ES.md','README_EN.md','README_FR.md','README_DE.md','README_IT.md','README_PL.md','README_AR.md','README_ZH.md','README_ZH_CN.md','README_ESCRITORIO.md','README_DESKTOP_EN.md']) {
    assert.ok(fs.existsSync(path.join(root, file)), `missing ${file}`);
  }
  const screenshots = fs.readdirSync(path.join(root,'docs','screenshots')).filter(x => /\.(png|jpe?g|webp)$/i.test(x));
  assert.equal(screenshots.length, 32, 'all user-provided screenshots must be included');
});
