// PCP-authored editable design collections and parametric pattern presets.
// Colecciones originales de PCP para «Diseñar con formas y texto».
// La primera colección abre composiciones editables; la segunda abre patrones geométricos generados por el motor PCP.

export const TEMAS = [
  { id: 'libre', clave: 'tf.tema.coleccion', libre: true },
  {
    id: 'patrones', clave: 'tf.tema.patrones',
    herramientas: [
      { id: 'patron-personalizado', clave: 'tf.gen.patron-personalizado', gen: { gen: 'franjas', festilo: 'ondas', fcant: 5, famp: 5, tam: 90, marco: true, forma: 'circulo', gros: 2.2, semilla: 9301 }, colores: { fondo: '#17424A', figura: '#EDE4D0', patron: '#D98745' } },
    ],
    prediseños: [
      { id: 'ondas-ritmicas', clave: 'tf.gen.pre-ondas', gen: { gen: 'franjas', festilo: 'ondas', fcant: 5, famp: 5, tam: 90, marco: true, forma: 'circulo', gros: 2.2, semilla: 314 }, colores: { fondo: '#17424A', figura: '#EDE4D0', patron: '#D98745' } },
      { id: 'trama-angular', clave: 'tf.gen.pre-trama', gen: { gen: 'franjas', festilo: 'zigzag', fcant: 6, famp: 4, tam: 90, marco: true, forma: 'circulo', gros: 2.2, semilla: 728 }, colores: { fondo: '#263D59', figura: '#DCE6E8', patron: '#6E9BA2' } },
      { id: 'puntos-tecnicos', clave: 'tf.gen.pre-puntos', gen: { gen: 'franjas', festilo: 'puntos', fcant: 5, famp: 6, tam: 90, marco: true, forma: 'circulo', gros: 2.4, semilla: 1805 }, colores: { fondo: '#3E4B48', figura: '#EEE5D2', patron: '#D2A15D' } },
      { id: 'bandas-diagonales', clave: 'tf.gen.pre-diagonal', gen: { gen: 'franjas', festilo: 'diagonal', fcant: 5, famp: 5, tam: 90, marco: true, forma: 'circulo', gros: 2.2, semilla: 2241 }, colores: { fondo: '#4B354B', figura: '#EFE4D1', patron: '#C77E64' } },
      { id: 'anillos-concentricos', clave: 'tf.gen.pre-anillos', gen: { gen: 'mandala', ramas: 12, anillos: 4, gros: 2.2, tam: 90, marco: true, forma: 'circulo', semilla: 819 }, colores: { fondo: '#244C48', figura: '#E2D9C6', patron: '#D79A57' } },
    ],
  },
];
