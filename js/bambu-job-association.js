/* PCP 2.0.654 — Identidad segura del trabajo Bambu frente al G-code importado. */
(function (root) {
  'use strict';
  const EXTENSIONS = /\.(?:gcode|gco|gc|bgcode|txt|3mf)$/i;
  function normalizePrintFilename(value) {
    const base = String(value || '').trim().split(/[\\/]/).pop().replace(EXTENSIONS, '');
    return base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }
  function matchesPrintFilename(activeName, importedName) {
    const active = normalizePrintFilename(activeName);
    const imported = normalizePrintFilename(importedName);
    return !!active && !!imported && active === imported;
  }
  function hasUsableFilamentWeights(items) {
    return Array.isArray(items) && items.some(item => Number.isFinite(Number(item && item.grams)) && Number(item.grams) > 0);
  }
  const api = Object.freeze({ normalizePrintFilename, matchesPrintFilename, hasUsableFilamentWeights });
  root.PCPBambuJobAssociation = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window === 'object' ? window : globalThis);
