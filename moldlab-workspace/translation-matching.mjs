/* PCP 2.0.654 — resolución robusta de traducciones para texto dinámico del Workspace. */
export function normalizeTranslationKey(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function buildTranslationIndex(translations) {
  const index = new Map();
  for (const [source, values] of Object.entries(translations || {})) {
    if (!Array.isArray(values)) continue;
    const normalized = normalizeTranslationKey(source);
    if (normalized && !index.has(normalized)) index.set(normalized, values);
  }
  return index;
}

export function lookupTranslationValues(translations, index, phrase) {
  const exact = translations && translations[phrase];
  if (Array.isArray(exact)) return exact;
  const normalized = normalizeTranslationKey(phrase);
  const candidate = index instanceof Map ? index.get(normalized) : null;
  return Array.isArray(candidate) ? candidate : null;
}
