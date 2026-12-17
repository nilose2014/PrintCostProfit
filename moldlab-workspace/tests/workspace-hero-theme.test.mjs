import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../workspace.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../workspace.mjs', import.meta.url), 'utf8');

test('MoldLab landing hero follows the light theme instead of retaining the dark gradient', () => {
  assert.match(css, /:root\[data-theme="light"\] \.hero-panel\s*\{/);
  const lightHero = css.match(/:root\[data-theme="light"\] \.hero-panel\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(lightHero, /linear-gradient\([^)]*#ffffff/i);
  assert.match(lightHero, /border-color:\s*#cbd8e8/i);
  assert.match(css, /:root\[data-theme="light"\] \.hero-panel \.hero-copy p\s*\{[^}]*color:#536980/i);
  assert.match(css, /:root\[data-theme="light"\] \.hero-panel \.hero-emblem b\s*\{[^}]*color:#42627d/i);
});

test('MoldLab preserves the dark hero in dark mode and applies host theme changes to the iframe document', () => {
  assert.match(css, /\.hero-panel\s*\{[^}]*linear-gradient\(115deg,#222345,#172f43 80%\)/);
  assert.match(runtime, /document\.documentElement\.dataset\.theme = state\.theme/);
  assert.match(runtime, /document\.body\.dataset\.theme = state\.theme/);
  assert.match(html, /<html lang="es" data-theme="light">/);
});
