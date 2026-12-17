# MoldLab Core — Diseños plegables

**Versión del paquete MoldLab Core: 2.1.0**

Este documento describe los módulos internos de MoldLab; las referencias 2.0.x que aparecen en la nota de procedencia son hitos históricos de desarrollo, no la versión actual del paquete.

`src/foldable/` contiene los contratos, geometría, cinemática y exportadores que utiliza el workspace de Diseños plegables. La interfaz consume la API pública del Core y el visor WebGL del Workspace; no carga ni importa runtimes externos de aplicaciones de diseño anteriores.

## Bloques técnicos actuales

- `foldable-options.mjs`: campos, límites, presets y dimensiones del producto Apilado.
- `foldable-model-architectures.mjs`: solucionador dimensional propio para torres Compacto (anidamiento radial hacia fuera) y Antena (anidamiento hacia dentro). Las dimensiones se resuelven desde diámetros, espesores, holguras, carreras, apoyos y asientos.
- `foldable-geometry.mjs`: constructores Manifold para la arquitectura Apilado y el núcleo telescópico Compacto.
- `foldable-kinematics.mjs`: poses de montaje, despliegue de torre, giros de bayoneta y movimientos de las piezas articuladas.
- `foldable-export.mjs`: proyectos JSON nativos, kits STL con manifiestos y exportación 3MF con perfiles activos.

## Límite de procedencia

La ausencia de imports de una aplicación anterior demuestra independencia de runtime, no la autoría independiente de cada algoritmo. El solucionador dimensional de Compacto/Antena se reescribió en 2.0.540 y se conectó al workspace en 2.0.541 con un contrato y una formulación propios. Los constructores geométricos de Compacto y Apilado, los presets y ciertos parámetros históricos siguen en auditoría de procedencia. No debe interpretarse este README como una certificación legal ni como autorización de redistribución de código de terceros; véase `../THIRD_PARTY_NOTICES.md`.
