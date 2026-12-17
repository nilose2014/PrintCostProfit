# Auditoría de entrega PCP 2.0.692

## Cambios
- Manual de Ayuda disponible en ocho idiomas como HTML local.
- Las 32 capturas de `docs/screenshots` se incluyen en el paquete y quedan referenciadas desde las guías.
- El instalador NSIS abre la guía de configuración de Snapmaker Orca al finalizar la copia de archivos.
- La ruta del BAT se calcula a partir de la ubicación real del HTA, sin asumir `C:\\PrintCostProfit`.
- Se retiran nueve hojas CSS históricas del indicador del Monitor sin referencias activas; la hoja 2.0.692 queda conservada. La revisión de los 110 CSS restantes confirma que todos están referenciados por el código, estilos o documentos del proyecto.

## Pruebas que deben ejecutarse
- `node --test tests/help-documents-v2.0.692.test.cjs`
- `node --test tests/orca-postinstall-wizard-v2.0.692.test.cjs`
- `node tests/installer-nsis-resource-v2.0.692.cjs`
- `node tests/windows-build-version-sync-v2.0.692.cjs`
- Regresión del registro manual A1 y rutas G-code U1/A1 existentes.

La compilación del EXE y la apertura real del HTA deben confirmarse en Windows.


## Recuperación de rutas G-code de los monitores


Esta revisión corrige el error «El servidor no encontró el archivo G-code solicitado» para el flujo común Moonraker/Klipper y la búsqueda FTPS de Bambu Lab A1.

## Snapmaker U1 y demás impresoras Moonraker

1. El monitor toma `virtual_sdcard.file_path`, que identifica la ruta cargada en la impresora.
2. Si el firmware no la proporciona, utiliza `print_stats.filename`.
3. El lector normaliza las rutas con prefijo `gcodes/` o absolutas bajo el root `gcodes`.
4. Si el endpoint devuelve 404, consulta el índice recursivo de Moonraker `server.files.list?root=gcodes` y reintenta con la ruta relativa única que coincida con el archivo activo.
5. Si existen nombres duplicados, no selecciona automáticamente un archivo alternativo.

Moonraker documenta que `server.files.list` recorre subdirectorios, devuelve rutas relativas al root y que la descarga debe incluir la ruta relativa cuando el archivo no está en la raíz: [File Management API](https://moonraker.readthedocs.io/en/latest/external_api/file_manager/).

## Bambu Lab A1

La búsqueda FTPS consulta primero `/cache` y la raíz. Si encuentra ahí una coincidencia única devuelve el proyecto sin recorrer el resto de la tarjeta, evitando demoras innecesarias. Solo cuando no aparece el proyecto en esas ubicaciones amplía la búsqueda a subcarpetas, con límites máximos de directorios, profundidad y entradas. Si MQTT añade un sufijo `_plate_N`, solo se elimina ese sufijo para resolver el proyecto cuando existe una única coincidencia; si hay más de una, se rechaza la asociación.

La descarga sigue verificando que la identidad MQTT no haya cambiado durante la lectura y extrae la placa activa del paquete 3MF. No calcula gramos a partir de RFID, longitud o porcentaje de impresión.

## Estado de validación

- Rutas Moonraker, recuperación 404 y nombres duplicados: PASS.
- Búsqueda FTPS Bambu en subcarpetas y sufijos de placa: PASS.
- Registro manual A1 con G-code pendiente: PASS.
- Compilación real del instalador y prueba física de ambas impresoras: pendiente en Windows.


## Limpieza de estructura
- 726 archivos retirados: 667 pruebas antiguas no conectadas, 46 auditorías históricas, nueve CSS sin referencias y archivos de la arquitectura SQLite Python anterior, una nota de migración y una ficha de rutas integrada.
- Se conservan 509 archivos de prueba repartidos entre `tests`, `moldlab-core/tests`, `moldlab-workspace/tests` y `desktop/electron/tests`; los comandos activos de `package.json` mantienen sus dependencias.
- Se actualizó el validador histórico de distribución para comprobar el uso actual de `virtual_sdcard.file_path` con fallback a `print_stats.filename`, y las importaciones MoldLab con la clave `?build=2.0.692`.

- Se retiraron 667 pruebas históricas no conectadas a los scripts activos, al descubrimiento de `node --test` ni a otras pruebas. Se conservan todas las pruebas alcanzables desde `package.json` y los validadores Windows.
- Se retiraron las auditorías de builds antiguos; el historial funcional permanece en `CHANGELOG.md`.
- Se retiraron hojas CSS antiguas no referenciadas y el adaptador SQLite Python de la arquitectura anterior.
- Se eliminaron patrones de empaquetado que apuntaban a archivos/carpetas inexistentes.
- Se conservaron las 32 capturas, los ocho manuales locales, las fuentes Unicode, las licencias, las pruebas activas y los recursos usados por PCP/MoldLab.
