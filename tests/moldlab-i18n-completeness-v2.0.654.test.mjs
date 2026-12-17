import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildTranslationIndex, lookupTranslationValues, normalizeTranslationKey } from '../moldlab-workspace/translation-matching.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function findBalancedEnd(source, start, openChar, closeChar) {
  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i += 1; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  throw new Error(`Unclosed ${openChar}${closeChar} expression at ${start}`);
}

function readExportedArray(relative, exportName) {
  const source = read(relative);
  const marker = `export const ${exportName}`;
  const declaration = source.indexOf(marker);
  assert.notEqual(declaration, -1, `${relative} must export ${exportName}`);
  const open = source.indexOf('[', declaration);
  const end = findBalancedEnd(source, open, '[', ']');
  return vm.runInNewContext(source.slice(open, end), Object.create(null), { timeout: 1000 });
}


function readManualPhraseStrings() {
  const source = read('moldlab-workspace/workspace.mjs');
  const marker = 'const phraseList = [';
  const declaration = source.indexOf(marker);
  assert.notEqual(declaration, -1, 'workspace must declare its parent translation request list');
  const start = declaration + marker.length;
  const end = source.indexOf('];', start);
  assert.notEqual(end, -1, 'workspace phraseList must close');
  const block = source.slice(start, end);
  return [...block.matchAll(/'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\"/g)]
    .map((match) => match[1] ?? match[2]);
}


function readDirectTranslationCalls() {
  const roots = ['moldlab-workspace', 'moldlab-core/src'];
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const relative = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) walk(relative);
      else if (/\.(?:mjs|js)$/.test(entry.name)) files.push(relative);
    }
  };
  roots.forEach(walk);
  const phrases = new Set();
  const pattern = /(?:this\.)?(?:translate|tr)\s*\(\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g;
  for (const file of files) {
    const source = read(file);
    let match;
    while ((match = pattern.exec(source))) {
      const phrase = (match[2] ?? '').replace(/\\'/g, "'").replace(/\\\"/g, '"').trim();
      if (phrase.length > 3 && !/^[a-z0-9._-]+$/i.test(phrase)) phrases.add(phrase);
    }
  }
  return [...phrases];
}

function readGeneratorPhrases() {
  const source = read('moldlab-core/src/editor/pattern-generator-ui.mjs');
  const marker = 'const GENERATOR_TEXT = Object.freeze(';
  const declaration = source.indexOf(marker);
  assert.notEqual(declaration, -1, 'pattern generator must expose its text catalogue');
  const open = source.indexOf('{', declaration);
  const end = findBalancedEnd(source, open, '{', '}');
  const catalogue = vm.runInNewContext(`(${source.slice(open, end)})`, Object.create(null), { timeout: 1000 });
  return [...new Set(Object.values(catalogue))];
}

function loadTranslationApi() {
  const context = {
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    Promise,
    Intl,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Object,
    Array,
    String,
    Number,
    Math,
    Date,
    RegExp,
    Error,
    JSON,
    Event: function Event() {},
    CustomEvent: function CustomEvent() {},
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 },
    performance: { now: () => 0 },
    localStorage: { getItem: () => null, setItem: () => {} },
    document: { readyState: 'loading', addEventListener() {}, body: null },
    MutationObserver: function MutationObserver() {},
  };
  context.window = context;
  Object.assign(context, {
    alert() {}, confirm() { return true; }, dispatchEvent() {}, addEventListener() {},
  });
  vm.createContext(context);
  vm.runInContext(read('js/traducciones.js'), context, { timeout: 15000 });
  return context.PCP_I18N;
}

const visiblePhraseSources = [
  ['moldlab-core/src/editor/design-editor-shell.mjs', 'DESIGN_EDITOR_SHELL_PHRASES'],
  ['moldlab-workspace/foldable-workspace.mjs', 'FOLDABLE_WORKSPACE_PHRASES'],
  ['moldlab-workspace/thermoform-workspace.mjs', 'THERMOFORM_WORKSPACE_PHRASES'],
  ['moldlab-workspace/mold-studio-workspace.mjs', 'MOLD_STUDIO_WORKSPACE_PHRASES'],
  ['moldlab-workspace/modeling-studio.mjs', 'MODELING_STUDIO_PHRASES'],
];

test('MoldLab requests the dynamic 2D editor shell labels as part of the complete phrase catalogue', () => {
  const phraseSources = visiblePhraseSources.flatMap(([file, name]) => readExportedArray(file, name));
  const manualPhrases = readManualPhraseStrings();
  const generatorPhrases = readGeneratorPhrases();
  const phraseListSource = read('moldlab-workspace/workspace.mjs');
  const parentBridge = read('Print_Cost_Profit.html');
  assert.match(phraseListSource, /\.\.\.THERMOFORM_WORKSPACE_PHRASES/);
  assert.match(phraseListSource, /\.\.\.MOLD_STUDIO_WORKSPACE_PHRASES/);
  assert.match(phraseListSource, /\.\.\.FOLDABLE_WORKSPACE_PHRASES/);
  assert.match(phraseListSource, /\.\.\.MODELING_STUDIO_PHRASES/);
  assert.match(phraseListSource, /\.\.\.FRASES_GENERADOR/);
  assert.match(phraseListSource, /\.\.\.DESIGN_EDITOR_SHELL_PHRASES/);
  assert.doesNotMatch(parentBridge, /data\.phrases\.slice\(0\s*,\s*1500\)/);
  assert.match(parentBridge, /new Set\(data\.phrases\.filter\(phrase=>typeof phrase==='string'&&phrase\.trim\(\)\)\)/);
  const orderedCatalogue = [...manualPhrases, ...phraseSources, ...generatorPhrases];
  const directPhrases = readDirectTranslationCalls();
  const markupPhrases = [...read('moldlab-workspace/index.html').matchAll(/\bdata-ml="([^"]+)"/g)]
    .map((match) => match[1]).filter((phrase) => !phrase.includes('${') && phrase.trim());
  const unique = new Set([...orderedCatalogue, ...directPhrases, ...markupPhrases]);
  const firstLimitUnique = new Set(orderedCatalogue.slice(0, 1500));
  console.log(`MoldLab translation catalogue: ${orderedCatalogue.length} phrase entries, ${unique.size} unique including ${directPhrases.length} direct translate() strings and ${markupPhrases.length} markup labels; a 1,500-entry prefix would omit ${unique.size - firstLimitUnique.size} unique phrases.`);
  assert.ok(unique.size > 1600, `expected full catalogue over 1,600 phrases, got ${unique.size}`);
  assert.ok(unique.size - firstLimitUnique.size > 0, 'test must prove that a limited phrase prefix cannot cover the full dynamic catalogue');
  for (const phrase of directPhrases) assert.ok(orderedCatalogue.includes(phrase), `direct translation call omitted from requested catalogue: ${phrase}`);
  assert.ok(phraseListSource.includes('document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)'), 'Workspace must collect all visible initial HTML text nodes dynamically');
  assert.ok(phraseListSource.includes("for (const attr of ['title', 'aria-label', 'placeholder', 'alt', 'data-ml'])"), 'Workspace must request translatable HTML attributes and data-ml labels dynamically');
});

test('all visible MoldLab and dynamically-created 2D editor phrases have seven secondary-language translations', () => {
  const api = loadTranslationApi();
  const dictionary = api.dictionary;
  const phrases = new Set([
    ...readManualPhraseStrings(),
    ...visiblePhraseSources.flatMap(([file, name]) => readExportedArray(file, name)),
    ...readGeneratorPhrases(),
    ...readDirectTranslationCalls(),
  ]);
  const html = read('moldlab-workspace/index.html');
  for (const match of html.matchAll(/\b(?:data-ml|title|aria-label|placeholder|alt)="([^"]+)"/g)) {
    const value = match[1];
    if (!value.includes('${') && value.trim() && !/^PCP \d+\.\d+\.\d+$/.test(value) && value !== 'MoldLab' && !/^[\d\s.,%°·×x-]+(?:mm|cm|m)?$/i.test(value)) phrases.add(value);
  }

  const nonLanguageTokens = /^(?:[a-z0-9._-]+|NFKD)$/i;
  const missing = [];
  for (const phrase of phrases) {
    if (!phrase || nonLanguageTokens.test(phrase.trim())) continue;
    const values = dictionary[phrase];
    if (!Array.isArray(values) || values.length < 7 || values.slice(0, 7).some((value) => typeof value !== 'string' || !value.trim())) {
      missing.push(phrase);
    }
  }
  assert.deepEqual(missing, [], `MoldLab has untranslated phrases:\n${missing.slice(0, 50).join('\n')}`);

  const audit = api.audit();
  assert.deepEqual(audit.missing, { en: 0, fr: 0, de: 0, it: 0, pl: 0, ar: 0, 'zh-CN': 0 });
});


test('dynamic 2D editor labels resolve translations despite uppercase CSS/text casing and accents', () => {
  const dictionary = {
    'Formas básicas': ['Basic shapes', 'Formes de base', 'Grundformen', 'Forme di base', 'Podstawowe kształty', 'الأشكال الأساسية', '基本形状'],
    'Operaciones vectoriales': ['Vector operations', 'Opérations vectorielles', 'Vektoroperationen', 'Operazioni vettoriali', 'Operacje wektorowe', 'العمليات المتجهة', '矢量运算'],
  };
  const index = buildTranslationIndex(dictionary);
  assert.equal(lookupTranslationValues(dictionary, index, 'FORMAS BÁSICAS')[0], 'Basic shapes');
  assert.equal(lookupTranslationValues(dictionary, index, 'OPERACIONES VECTORIALES')[0], 'Vector operations');
  assert.equal(normalizeTranslationKey('Símbolos y decoración'), normalizeTranslationKey('SÍMBOLOS Y DECORACIÓN'));
  assert.equal(lookupTranslationValues(dictionary, index, 'No existe'), null);
  const liveApi = loadTranslationApi();
  const liveIndex = buildTranslationIndex(liveApi.dictionary);
  assert.equal(lookupTranslationValues(liveApi.dictionary, liveIndex, 'FORMAS BÁSICAS')?.[0], 'Basic shapes');
  assert.equal(lookupTranslationValues(liveApi.dictionary, liveIndex, 'POLÍGONOS')?.[0], 'Polygons');
  assert.equal(lookupTranslationValues(liveApi.dictionary, liveIndex, 'OPERACIONES VECTORIALES')?.[0], 'Vector operations');
  assert.equal(lookupTranslationValues(liveApi.dictionary, liveIndex, 'MATRIZ 2D')?.[0], '2D array');
  const workspace = read('moldlab-workspace/workspace.mjs');
  assert.match(workspace, /lookupTranslationValues\(translations, translationIndex, key\)/,
    'the live workspace translator must use the normalized index for dynamic labels');
  assert.match(workspace, /translationIndex = buildTranslationIndex\(translations\)/,
    'the index must be rebuilt whenever the parent sends the current language dictionary');
});
