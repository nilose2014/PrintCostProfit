# Third-party software notices — PCP 2.0.622

This maintenance release does not add, remove or upgrade third-party runtime dependencies. The dependency inventory and license texts remain as listed below and in the `licenses/` and `moldlab-core/licenses/` directories. Windows `extraResources` preflights verify those source files are included; the installed-tree check still requires a real Windows build.

# PCP 2.0.620 — distribución de licencias y avisos de terceros

## Corrección de empaquetado

La regla `extraResources` de MoldLab Core incluye ahora `moldlab-core/licenses/**/*`. Así, los avisos MIT de OpenType.js, tiny-inflate y codePointAt viajan con los binarios `opentype.module.js` y con el resto de recursos del Core. Las licencias de Manifold y fuentes ya se copiaban desde `licenses/**/*` en la raíz de recursos.

La verificación post-compilación comprueba también que el árbol `dist/win-unpacked` conserva `LICENSE.electron.txt` y `LICENSES.chromium.html` del runtime Electron/Chromium, además de `THIRD_PARTY_NOTICES.md`, GPL y licencias de las dependencias. Esta prueba solo puede completarse una vez generado el paquete Windows.

No se han añadido dependencias nuevas. Licencias relevantes de runtime: Three.js 0.180.0 (MIT), Manifold 3D 3.5.5 (Apache-2.0), OpenType.js y sus componentes (MIT), DejaVu y Noto (licencias de fuentes respectivas). Electron 45.2.3 es herramienta/runtime del empaquetado; electron-builder conserva los archivos de licencia del runtime Electron y Chromium en la aplicación distribuida.

## Licencia del proyecto

PCP y MoldLab Core mantienen GPL-3.0-only. Los archivos `LICENSE` de raíz y Core deben ser idénticos byte a byte. El instalador NSIS muestra el `LICENSE` raíz y el paquete conserva también `moldlab-core/LICENSE`.

---

# PCP 2.0.616 — procedencia y avisos de software de terceros

## Estado de reimplementación de MoldLab

En esta entrega se incorporan módulos propios para las primitivas de presentación del visor, las operaciones de paletas, la actualización del editor 2D y las métricas geométricas planas. También se reestructuraron el importador SVG, los transformadores de taladros plegables y el planificador de conectores. La comparación de código conserva cadenas y plantillas y elimina únicamente comentarios: 312 módulos de producción PCP/MoldLab frente a 93 módulos fuente no-vendor de referencia; queda una secuencia exacta de 44 tokens que corresponde a imports públicos de Three.js, no a lógica de la aplicación. Véase `MOLDLAB_SOURCE_INDEPENDENCE_2.0.616.md`.

La comparación es una herramienta técnica y no un dictamen jurídico. La preparación pública sigue condicionada a la compilación/instalación real en Windows, validación física y revisión jurídica de derechos externos cuando corresponda.

## Licencia del proyecto

Print Cost & Profit y MoldLab Core mantienen **GPL-3.0-only**. Los archivos `LICENSE` de raíz y `moldlab-core/LICENSE` deben permanecer idénticos byte a byte.

## Dependencias de terceros

No se añadieron dependencias de terceros en PCP 2.0.616. Three.js 0.180.0 (MIT), Manifold 3D (Apache-2.0), OpenType.js y sus componentes (MIT), y las fuentes DejaVu/Noto mantienen sus respectivos avisos y textos de licencia. No se presentan como código creado por MoldLab.

Los mensajes internos de validación del editor y de geometría añadidos en esta entrega se incorporaron a `js/traducciones.js` en español, inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.

---

# PCP 2.0.615 — procedencia y avisos de software de terceros

## Estado de reimplementación de MoldLab

Esta revisión compara 272 módulos de producción PCP/MoldLab con 93 módulos fuente no-vendor del ZIP de referencia. Se inspeccionaron las 24 parejas que presentan secuencias léxicas superiores a 32 tokens: máximo 44 y ninguna de 48 o más. Los detalles, clasificaciones y límites metodológicos están en `MOLDLAB_SOURCE_INDEPENDENCE_2.0.615.md`.

Se rehicieron los registros de ajustes de laminador, el registro de unidades SVG, la resolución de títulos de paleta y la validación compartida de límites de malla. Las suites específicas de paletas, editor 2D, visor 3D, patrones, geometría plegable, exportación y termoformado se ejecutaron sin fallos en los alcances indicados en `RELEASE_AUDIT_2.0.615.md`.

La comparación es evidencia técnica heurística; no certifica por sí sola titularidad o autoría absoluta de cada línea. La distribución pública sigue condicionada a la compilación/instalación Windows, pruebas físicas y revisión jurídica de procedencia y derechos de diseño.

## Licencia del proyecto

Print Cost & Profit y MoldLab Core mantienen **GPL-3.0-only**. Los archivos `LICENSE` de raíz y `moldlab-core/LICENSE` se comprueban idénticos byte a byte.

## Dependencias de terceros

No se añadieron dependencias de terceros en PCP 2.0.615. Manifold 3D (Apache-2.0), Three.js 0.180.0 (MIT), OpenType.js y sus componentes (MIT), y las fuentes DejaVu/Noto (licencias de sus proyectos) siguen identificadas con sus avisos. No se presentan como código creado por MoldLab. No se añadieron cadenas visibles ni claves nuevas en `js/traducciones.js`; se conservan los ocho idiomas. Los adaptadores de interoperabilidad de PCP para OrcaSlicer, Snapmaker, Bambu y Creality no redistribuyen sus aplicaciones completas.

---

## Licencia del proyecto

Print Cost & Profit y MoldLab Core mantienen la licencia **GPL-3.0-only**. Los archivos `LICENSE` de raíz y `moldlab-core/LICENSE` se verifican idénticos byte a byte.

## Dependencias de terceros identificadas

- Manifold 3D — Apache-2.0.
- OpenType.js y componentes `tiny-inflate` / `codePointAt` — MIT, con avisos incluidos.
- Fuentes DejaVu y Noto — se conservan sus textos de licencia y avisos incluidos.

Las dependencias anteriores se atribuyen a sus proyectos respectivos y no se presentan como código creado por MoldLab. Los adaptadores para OrcaSlicer, Snapmaker, Bambu y Creality son código de interoperabilidad de PCP; no incluyen aplicaciones completas de esos fabricantes.

---

# Avisos de terceros y procedencia — PCP 2.0.600 / MoldLab Core 2.172.129

## Cambios de esta entrega

Se reimplementaron flujos de presentación del visor 3D, carga inicial de paletas, transición de modos del visor, visibilidad del editor 2D y cálculo de envolvente convexa. Los componentes siguen usando los contratos públicos de MoldLab Core; no se incorporan rutas ni imports de CreateLab3D.

Se declara `three` **0.180.0** como dependencia de ejecución porque el visor WebGL importa Three.js y sus módulos `addons`. La versión se fija para que `npm ci` instale una API conocida y reproducible; se incluye su hash de integridad en `package-lock.json`. Three.js se distribuye bajo licencia MIT y su aviso debe conservarse junto con el paquete.

### Aviso MIT — Three.js 0.180.0

Copyright © 2010–2025 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Estado de reimplementación

Los cambios de código de esta entrega afectan a `color-palette-controller.mjs`, `thermoform-viewer.mjs`, `pattern-generator-ui.mjs`, `design-editor-controller.mjs`, `print-layout.mjs` y `accessory-boundary-frame.mjs`. No se añadieron diálogos ni campos visibles nuevos; por tanto, no fue necesario añadir claves de interfaz nuevas a `js/traducciones.js`. La prueba del generador continúa comprobando la presencia de las frases en los ocho idiomas.

La comparación literal preserva comentarios fuera del análisis y conserva cadenas, plantillas, identificadores, números y operadores. Los bloques comunes restantes se clasifican por contexto: constantes/catálogos de datos, rangos de parámetros, matemáticas geométricas canónicas o pequeños fragmentos de infraestructura. Ningún bloque de lógica funcional grande se acepta solo por haber cambiado de nombre o haberse movido de archivo. El informe detallado es `PROCEDENCIA_GLOBAL_BLOCKS_2.0.598.json`.

La suite dirigida de paletas, editor, generador, visor, vectorización, envolvente y colocación pasa. La suite global y la instalación real del EXE en Windows deben finalizarse antes de aprobar la publicación. La compilación de Windows no se ha ejecutado en este entorno.

---

# PCP 2.0.597 — actualización de procedencia

La revisión de esta entrega comparó 274 módulos de producción con los 95 módulos JavaScript del ZIP de referencia. En la comparación con comentarios eliminados y cadenas literales conservadas no aparece ningún bloque común de 200 tokens o más. Los mayores bloques restantes son configuración del generador (162 tokens), catálogo de accesorios (120) y rangos de parámetros del editor (100); los bloques de lógica de paletas, editor y visor son de 95, 90 y 70 tokens respectivamente. La comparación completa y sus offsets están en `PROCEDENCIA_GLOBAL_BLOCKS_2.0.597.json`.

Los únicos archivos idénticos byte a byte con la referencia son `moldlab-core/vendor/manifold.js`, `moldlab-core/vendor/manifold.wasm` y `moldlab-core/vendor/opentype.module.js`. Son dependencias de terceros, no código propio de CreateLab3D: Manifold 3D está bajo Apache-2.0 y OpenType.js bajo MIT; los textos de licencia y avisos correspondientes permanecen incluidos.

No se han encontrado imports, dependencias activas, carpetas ni rutas de ejecución de CreateLab3D en el código de producción. Esta conclusión es una comprobación técnica de los archivos examinados, no una opinión legal sobre derechos de diseño, marcas o cualquier material externo.

La suite dirigida está superada; la suite global MoldLab Core y la compilación/instalación real del EXE en Windows siguen pendientes. Por ello, esta versión aún no se declara aprobada para publicación pública.

---

# Avisos de terceros y estado de distribución — PCP 2.0.596

## Licencia del proyecto

Print Cost & Profit y MoldLab Core se distribuyen bajo GPL-3.0-only. No se ha cambiado la licencia del proyecto. Los archivos `LICENSE` de raíz y Core deben permanecer idénticos.

## Dependencias de terceros

Se conservan las dependencias externas aprobadas y sus avisos/licencias incluidos en el paquete: Manifold 3D (Apache-2.0), OpenType.js y sus componentes MIT, DejaVu Sans y Noto Sans bajo SIL OFL 1.1. No se han añadido dependencias en esta entrega.

## Procedencia del código de perfiles

Se retiró el objeto de parámetros PLA que contenía valores atribuidos a un perfil externo MakerWorld/Bambu y se eliminó su uso como perfil de reserva. Los valores de máquina, proceso y filamento solo se toman de perfiles activos seleccionados en el laminador. El módulo de compatibilidad `filamento-pla.mjs` ya no distribuye parámetros de perfiles de terceros.

## Estado de la auditoría de módulos

**La auditoría de procedencia sigue abierta y esta versión no está aprobada para publicación pública.** En 2.0.578 se identificaron 17 módulos con coincidencias elevadas respecto al ZIP de referencia. Los bloques de vectorización, raster, patrones, paletas, controlador/editor, regiones, fabricación por zonas, visor, serialización, piel/niveles y accesorios han recibido reimplementaciones por lotes y pruebas dirigidas hasta PCP 2.0.595. Sin embargo, la comparación integral contra el ZIP original de referencia no se ha repetido en esta sesión y no se afirma que la auditoría de similitud esté cerrada. Es necesario disponer del ZIP de referencia exacto y revisar manualmente cualquier coincidencia residual. Consulta `SOURCE_REIMPLEMENTATION_PLAN_2.0.595.md`.

# Historial de avisos de software de terceros (entradas anteriores a PCP 2.0.578)

## Cambios de PCP 2.0.559

Esta entrega migra pruebas para consumir directamente los exportadores y módulos de visor propios de MoldLab Core. No se añaden, eliminan ni actualizan dependencias de terceros; se conservan los avisos y licencias existentes.

# Third-party software notices — PCP 2.0.557

## Cambios de PCP 2.0.557

Se corrige el despacho de geometría de catálogo y se actualizan pruebas de integración de MoldLab Core. No se incorporan ni actualizan dependencias de terceros; se conservan los avisos y licencias existentes.

# Third-party software notices — PCP 2.0.556

## Cambios de PCP 2.0.556

El kit de ensayo cíclico de bayoneta se implementa en MoldLab Core y reutiliza su propio constructor geométrico y exportador STL/ZIP. No incorpora ni actualiza dependencias de terceros en esta entrega.

# Third-party software notices — PCP 2.0.554

## Cambios de PCP 2.0.554

Esta entrega añade un contrato geométrico propio de MoldLab Core para topes de bayoneta. No incorpora ni actualiza dependencias de terceros. La validación no certifica la resistencia mecánica de las piezas.

---

# Third-party software notices — PCP 2.0.553

## Cambios de PCP 2.0.553

Se ajusta la cinemática de bayoneta en MoldLab Core para modelar progresivamente la liberación y el asiento axial de los pasadores. No se añaden ni actualizan dependencias de terceros en esta entrega.

# Third-party software notices — PCP 2.0.552

## Cambios de PCP 2.0.552

Se refuerza el contrato geométrico axial de la base y la primera unión telescópica en MoldLab Core. Se reutilizan Manifold y las dependencias ya presentes; no se añade ni actualiza ninguna dependencia de terceros en esta entrega.

# Third-party software notices — PCP 2.0.551

## Cambios de PCP 2.0.551

Se incorpora el contrato geométrico y el generador de probetas de la unión base/pie telescópico en MoldLab Core. Las mallas de prueba se generan mediante Manifold, dependencia ya presente en el proyecto. No se añade ni actualiza ninguna dependencia de terceros en esa entrega.

# Third-party software notices — PCP 2.0.550

## Cambios de PCP 2.0.550

Se incorpora un generador MoldLab de probetas STL para comprobar el ajuste radial y el cierre en L del mecanismo telescópico Apilado. Las mallas se generan con el motor Manifold ya incluido en el proyecto y con dimensiones derivadas del contrato geométrico de MoldLab. No se añade ni actualiza ninguna dependencia de terceros en esta entrega.

# Third-party software notices — PCP 2.0.549

## Cambios de PCP 2.0.549

La vista de Diseños plegables restablece poses temporales no guardadas al entrar y etiqueta el estado de retirada de la tapa; las poses guardadas/importadas se conservan. No se cambian dependencias de terceros en esta entrega.

## Cambios de PCP 2.0.548

El solver de apertura de Apilado se ha ajustado para usar el contrato de dimensiones propio de MoldLab Core y no contiene dependencias runtime de software externo.


## Historial de auditorías de procedencia anteriores a PCP 2.0.578

PCP 2.0.362 ya no contiene el árbol de aplicación `thermoform-engine/`: no existe en el árbol del proyecto, no lo carga el Workspace y no está incluido en `extraResources` de Electron. El nuevo `moldlab-workspace/` es una interfaz creada para esta aplicación y no copia las pantallas, el `app.js`, los controladores ni los recursos de aquella carpeta.

**Aclaración de procedencia:** en versiones anteriores se trasladaron a `moldlab-core/` algoritmos y operaciones geométricas que se habían integrado desde un archivo de aplicación suministrado por el usuario. Cambiar esos módulos de ubicación o interfaz no demuestra por sí solo que su texto fuente sea una implementación clean-room ni resuelve los derechos de autor. La documentación original de esa entrega no incluía una licencia ni una concesión expresa de redistribución del software de referencia. Antes de distribuir públicamente cualquier parte derivada de esos algoritmos debe confirmarse la autorización o sustituirse por una implementación independiente. Esta nota no afecta a los componentes de terceros identificados individualmente abajo.

## Referencia funcional externa de Diseños plegables

El archivo externo de referencia aportado para comparar el comportamiento del Plegable no incluye un archivo de licencia ni una concesión expresa para redistribuir su código o recursos. Por tanto, este archivo no se considera una dependencia redistribuible de PCP.

La separación del runtime ya está hecha: PCP no carga ni importa la aplicación antigua. Eso, por sí solo, no acredita que cada algoritmo trasladado en versiones anteriores sea de autoría independiente. En la revisión se localizaron expresiones y contratos marcados como ports directos. Esos bloques se están sustituyendo progresivamente por implementaciones MoldLab nuevas, conservando requisitos dimensionales y comportamiento como especificaciones funcionales, no como código fuente.

**Avance 2.0.540:** el solucionador dimensional de las torres Compacto y Antena se ha reescrito con un contrato geométrico propio, nuevos nombres de datos, construcción radial por etapas y validaciones de fabricación. También se retiraron los alias `invertido`/`sourceModel` y las referencias a ficheros internos antiguos de los módulos de geometría, cinemática y exportación revisados.

**Estado histórico:** en aquella entrega todavía quedaban pendientes la auditoría de los constructores y la comparación de todos los algoritmos. La revisión posterior de PCP 2.0.578 documentó el cierre de esos puntos para el código de Diseños plegables. El informe histórico se ha retirado del árbol de trabajo actual junto con otros informes de versiones antiguas; no se elimina ni modifica ninguna licencia de terceros.


## Cambios de PCP 2.0.547

La corona central y el acoplamiento de bisagras de Apilado se han implementado y dimensionado dentro de MoldLab Core. Esta versión no incorpora nuevas dependencias de terceros ni modifica los avisos o licencias de las dependencias existentes. La auditoría global de procedencia del módulo Plegables sigue abierta, tal como se indica arriba.


## Corona estructural y anclaje de bisagras Apilado — PCP 2.0.547

`moldlab-core/src/foldable/foldable-apilado-crown.mjs` define el anillo de apoyo de la corona central dentro de MoldLab. El eje de bisagra se ha alineado con la pestaña del cajón y se ha actualizado el espacio de la pared interior. Estos cambios no añaden bibliotecas ni código ejecutable de software externo de referencia. La revisión de procedencia es específica de los módulos modificados y no reemplaza la auditoría global pendiente.

## DejaVu Sans — fuente local

- Archivos: `moldlab-workspace/assets/fonts/DejaVuSans.ttf` y `assets/fonts/DejaVuSans.ttf`.
- Licencia: Bitstream Vera / DejaVu; aviso completo en `moldlab-workspace/licenses/DEJAVU-FONT-LICENSE.txt` y `licenses/DEJAVU-FONT-LICENSE.txt`.
- La fuente se utiliza para los contornos de texto de Diseño 2D y para documentos de PCP. No se vende como producto independiente.

## Manifold 3D — manifold-3d 3.5.5

- Archivos: `moldlab-core/vendor/manifold.js` y `moldlab-core/vendor/manifold.wasm`.
- Licencia upstream: Apache License, Version 2.0; texto completo en `licenses/manifold-3d-LICENSE.txt`.
- Proyecto: https://github.com/elalish/manifold
- Paquete: https://www.npmjs.com/package/manifold-3d

El runtime Manifold es un componente de terceros independiente. Su licencia se aplica a esos archivos y no cambia la licencia del código propio de Print Cost & Profit o MoldLab.

## OpenType.js 1.3.4

- Archivo: `moldlab-core/vendor/opentype.module.js`.
- Licencia: MIT; texto completo en `moldlab-core/licenses/OPENTYPE-MIT-LICENSE.txt`.
- Incluye los avisos de tiny-inflate de Devon Govett y del polyfill codepoint-at de Mathias Bynens indicados en el encabezado del archivo.
- Proyecto: https://opentype.js.org/

## Compatibilidad con laminadores

La exportación 3MF puede conservar nombres de rutas, identificadores de objetos y metadatos de proyecto necesarios para la interoperabilidad con OrcaSlicer, Bambu Studio y otros laminadores. La compatibilidad con un formato o esquema de metadatos no implica que se incluya código de la aplicación externa de referencia.

## Estado de disponibilidad del Workspace

En PCP 2.0.363 están activas la portada propia de MoldLab, Diseño 2D y la ruta automática inicial de Termoformado. Esta última importa imágenes/SVG, analiza y genera con MoldLab Core, presenta pieza/macho/hembra, permite revisión, exportación 3MF/kit/STL y persiste trabajos vía SQLite. No representa todavía todas las funciones de la interfaz anterior. Estudio de moldes y Diseños plegables siguen en migración y deshabilitados.

El flujo usa Manifold del paquete local de Core, y el perfil activo de cama Orca para exportaciones 3MF/kit en Electron. En modo navegador se permiten dimensiones manuales explícitas.

Los avisos de licencia de cada componente permanecen sin cambios. No se modificó el sistema de licencias de PCP.


**Avance 2.0.541:** la arquitectura Compacto quedó integrada en el workspace MoldLab con campos, ensamblaje, cinemática y exportadores propios. La integración no constituye una certificación de autoría independiente ni sustituye la auditoría global pendiente de procedencia y licencias.


**Avance 2.0.544:** Antena ya dispone de constructores de geometría, cinemática y exportadores propios en MoldLab Core, además de interfaz y traducciones. Los módulos de Antena revisados no importan runtimes externos ni usan alias del modelo anterior. Esto documenta el estado técnico de ese bloque, no una conclusión legal global: los demás constructores heredados y todas las dependencias deben auditarse antes de publicar PCP.


## Implementaciones internas de MoldLab Core — PCP 2.0.544

El módulo `moldlab-core/src/foldable/foldable-apilado-hinge.mjs` contiene reglas dimensionales propias de MoldLab para las uniones de bisagra de Apilado. No incorpora código ejecutable externo. Las pruebas verifican las cotas derivadas, sus límites de fabricación, el flujo hacia la geometría y la cobertura de traducciones. La validación física de los encajes sigue pendiente.


## Solucionador de apertura de cajones Apilado — PCP 2.0.545

`moldlab-core/src/foldable/foldable-clearance.mjs` implementa un solver de envolventes barridas propio de MoldLab. Se basa en las superficies geométricas producidas por los constructores actuales de MoldLab y no importa ni ejecuta módulos externos. Se ha ampliado la prueba de procedencia para cubrir este módulo y el contrato propio de bisagras.


## Geometría paramétrica de cajones Apilado — PCP 2.0.546

`moldlab-core/src/foldable/foldable-apilado-drawer.mjs` define las cotas paramétricas propias para construir los cajones y sus apoyos interiores. El constructor utiliza este contrato y no importa código ejecutable externo. Esta comprobación de procedencia es específica de los módulos revisados; no constituye una auditoría global de licencias ni de todas las dependencias del producto.

## PCP 2.0.556 — seguimiento de procedencia

La versión 2.0.556 no añade bibliotecas de terceros. Manifold 3D, OpenType.js y DejaVu Sans mantienen sus avisos existentes. Se han retirado dos dependencias de pruebas hacia rutas de ejecución/exportación eliminadas y se han conectado esas pruebas con APIs de MoldLab Core. La auditoría de procedencia global sigue abierta: quedan pruebas antiguas que deben migrarse y la nota de autorización/reimplementación independiente de algoritmos heredados sigue vigente.

## PCP 2.0.595 source/validation update

The 2.0.595 manufacturing-assurance layer adds no new third-party packages. Mesh analysis, preview/export buffer comparison, project-region validation and polygon preflight are PCP/MoldLab-authored source modules. Existing Manifold, OpenType.js, font and other third-party notices above continue to apply unchanged.


## PCP 2.0.596 installer resource update

- No se añaden dependencias externas ni se modifican las licencias de terceros.
- Se incorpora `build/installer.nsh`, un include NSIS intencionadamente sin hooks ejecutables: las opciones del instalador siguen definidas en `package.json`.
- Se añade un preflight que exige que el recurso exista antes de ejecutar electron-builder.
- La licencia del producto continúa siendo GPL-3.0-only.
## Three.js licence packaging

The Windows build materializes the complete installed `three@0.180.0` package into the physical staging directory `build/three-runtime/three` before invoking electron-builder. This avoids relying on electron-builder traversing the shared Windows `node_modules` junction. The staged package, including `LICENSE`, is copied to `resources/pcp-app/node_modules/three` and supplies the WebGL runtime modules used by MoldLab.
