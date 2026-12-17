import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const translations = readFileSync(new URL('../../../js/traducciones.js', import.meta.url), 'utf8');

test('MoldLab side-latch cap label and mechanism instructions are translated into all eight languages', () => {
  const keys = [
    'Tapa desmontable con pestillo lateral',
    'Se retira primero la tapa desmontable con pestillo lateral y después se elevan los pisos telescópicos. El giro de bloqueo sigue pendiente.',
    '1. Abrir: se retira la tapa desmontable con pestillo lateral y se elevan los pisos telescópicos. Los cajones permanecen cerrados.',
    '4. Cerrar: los pisos bajan en orden inverso y la tapa con pestillo lateral vuelve a su posición.',
  ];
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`['"]${escaped}['"]\\s*:\\s*\\[([^\\]]+)\\]`, 'g');
    const matches = [...translations.matchAll(pattern)];
    assert.ok(matches.length, `missing translation key: ${key}`);
    const last = matches.at(-1)[1];
    const values = [...last.matchAll(/'((?:[^'\\]|\\.)*)'/g)];
    assert.equal(values.length, 7, `expected seven translations for: ${key}`);
  }
});


test('Apilado base controls are translated into all eight application languages', () => {
  const keys = [
    'Altura máxima de la pared interior de la base',
    'Ángulo de entrada de los separadores de la base',
    'Ángulo de apertura de la pared exterior de la base',
    'Ancho de los apoyos interiores de la base',
  ];
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`['"]${escaped}['"]\\s*:\\s*\\[([^\\]]+)\\]`, 'g');
    const matches = [...translations.matchAll(pattern)];
    assert.ok(matches.length, `missing translation key: ${key}`);
    const values = [...matches.at(-1)[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)];
    assert.equal(values.length, 7, `expected seven translations for: ${key}`);
  }
});
