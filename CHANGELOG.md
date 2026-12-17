# PCP 2.1.0 — Corrección de validadores de caché del Monitor

- Corregida la prueba `monitor-refresh-progress`: la clave de caché usa el identificador compacto de la versión completa (`2.1.0` → `210`), no únicamente el último segmento (`0`).
- Alineadas las pruebas de integración de cámara Bambu y publicación MoldLab con el mismo contrato de caché.
- No se modifica la hoja CSS ni el comportamiento de actualización del Monitor; se corrige la expectativa obsoleta de los validadores.
- Corregidos contratos heredados que todavía restringían `BUILD_ID` y `package.json` a la serie `2.0.x`; ahora aceptan versiones semánticas actuales sin relajar la comprobación de sincronización con los manifiestos.

# PCP 2.1.0 — MoldLab Core 2.1.0

## Publicación unificada Windows y Linux

PCP y MoldLab Core comparten ahora la versión pública **2.1.0**. Se sincronizan los manifiestos, lockfile, `VERSION`, `BUILD_ID`, Electron, etiquetas de interfaz, exportador 3MF y claves de caché de MoldLab.

## Novedades y correcciones incluidas

- Monitor y conexión de impresoras: recuperación de rutas G-code Moonraker/Klipper mediante `virtual_sdcard.file_path`, fallback a `print_stats.filename`, índice recursivo de `gcodes` y protección frente a nombres duplicados.
- Bambu Lab A1: asociación del trabajo MQTT con el proyecto FTPS, lectura de placa activa y búsqueda acotada en subcarpetas cuando el G-code no está en la raíz o en `/cache`.
- Contabilidad de Bambu A1: registro manual de gasto personal y venta permitido aunque la lectura del G-code siga pendiente; no se inventan gramos ni se descuenta inventario antes de validar el consumo.
- Cámaras, avisos y monitor: se mantienen las integraciones y mejoras de estado, eventos y traducciones incorporadas durante la serie 2.0.
- MoldLab: editor 2D, modelado 3D, operaciones geométricas, Mold Studio, perfiles paramétricos, cierres de tapas y exportación STL/3MF conservados en el núcleo independiente.
- Ayuda integrada: manuales HTML locales en ocho idiomas y capturas organizadas por apartado.
- Instalador Windows: la guía post-instalación de Snapmaker Orca se abre desde la carpeta real de instalación.
- Registro de cambios: `CHANGELOG.md` se incorpora como recurso junto a `Print_Cost_Profit.html`, para que el diálogo de cambios pueda cargarlo en la aplicación instalada.
- Limpieza del repositorio: retirada de archivos históricos no referenciados, conservando pruebas activas, recursos de ejecución, licencias y documentación.
- Contratos de versión de pruebas activos: editor 2D, interfaz de paletas, plantillas, operaciones vectoriales, zonas de impresión, algoritmos independientes y Diseños plegables ahora comprueban que PCP y MoldLab Core comparten 2.1.0; se eliminan expectativas obsoletas de la serie Core 2.172.x sin alterar pruebas históricas de releases anteriores.

## Descargas

Los binarios Windows (instalador/portable) y Linux (AppImage/DEB/TAR.GZ), cuando estén publicados, se adjuntan como assets a GitHub Releases:

https://github.com/nilose2014/PrintCostProfit/releases

El repositorio contiene el código fuente y los recursos de compilación; no confundirlo con los instaladores.

## Versiones

- Print Cost & Profit: `2.1.0`
- MoldLab Core: `2.1.0`
- Licencia: `GPL-3.0-only`

---

# PCP 2.0.692 — MoldLab Core 2.172.216

- Restaura la ventana de Ayuda: se incorporan manuales HTML locales en ocho idiomas y las 32 capturas vinculadas en sus apartados. Las imágenes se empaquetan junto con el programa, por lo que la documentación no depende de una conexión a GitHub.
- Corrige la instalación de la integración con Snapmaker Orca: al terminar de copiar los archivos, NSIS abre la guía de configuración y espera a que el usuario la cierre antes de mostrar la página final.
- La guía obtiene automáticamente la ruta real de `Integracion_Orca_Postprocesado.bat` desde su propia carpeta; funciona también si el usuario elige otra unidad o una carpeta con espacios.
- Mantiene la integración relativa del BAT y el script PowerShell, sin depender de `C:\\PrintCostProfit`.
- Limpia 152 hojas CSS históricas del indicador de actualización del Monitor que no estaban referenciadas por la aplicación; conserva la hoja activa versionada 2.0.692.
- Añade pruebas para los ocho manuales, las 32 capturas, el botón Ayuda, el hook NSIS y la ruta real del script Orca.
- PCP avanza de 2.0.691 a 2.0.692. MoldLab Core permanece en 2.172.216; no se modifica su geometría ni sus herramientas.

# PCP 2.0.690 — MoldLab Core 2.172.216

- Corrige el registro manual de una impresión de Bambu Lab A1 como gasto personal o pedido de venta cuando la lectura automática del G-code todavía está en curso.
- El registro ya no se bloquea por falta temporal de gramos: el gasto personal solicita el coste total real y la venta solicita el importe cobrado al cliente y el coste real de fabricación.
- El movimiento queda identificado con el archivo y la sesión MQTT de la A1 para evitar duplicados al repetir el registro o cuando termina la lectura.
- Si la lectura automática ya había comenzado antes de registrar el movimiento, el lector conserva igualmente la sesión manual pendiente cuando coincide la tarea de Bambu A1; evita que G-code y contabilidad queden asociados a trabajos distintos por una diferencia de tiempo.
- Se conserva la lectura automática del G-code. Hasta que se validen los gramos reales no se inventan consumos, desglose de filamento ni descuentos de inventario.
- Se añaden traducciones a los ocho idiomas y pruebas de regresión específicas para el registro pendiente de G-code.
- Los avisos de confirmación contable dejan de mencionar exclusivamente Snapmaker U1 y utilizan textos genéricos correctos para la impresora activa, incluida la Bambu Lab A1.
- PCP pasa de 2.0.689 a 2.0.690. MoldLab Core permanece en 2.172.216 porque este cambio no modifica su código.

# PCP 2.0.689 — MoldLab Core 2.172.216

- Corrige el acordeón de herramientas de Modelado 3D: los paneles desplegados ya no se encogen dentro de la columna flex ni recortan sus controles.
- Las tarjetas del menú lateral conservan su altura natural (`flex: 0 0 auto`) y la columna izquierda es la única que gestiona el desplazamiento vertical.
- Añade una regresión de interfaz que verifica el scroll del lateral, la altura completa de las tarjetas y la conservación de los controles de plantillas, matrices, importación, operaciones, edición y acabados.
- No se modifican los IDs, eventos, lógica de herramientas ni traducciones; PCP y MoldLab Core, cachés, CSS versionado y validadores Windows quedan sincronizados.

# PCP 2.0.688 — MoldLab Core 2.172.215

- Corrige el encabezado principal de MoldLab para que respete el tema claro de PCP: fondo claro, texto legible y emblema con contraste adecuado.
- Conserva el degradado y la paleta originales cuando el tema oscuro está activo.
- Añade una regresión específica para ambos temas y la incorpora al grupo de pruebas de menús profesionales.
- Sin textos, campos ni diálogos nuevos; no requiere cambios en `js/traducciones.js`.
- Versiones, claves de caché, CSS de Monitor y validadores Windows sincronizados.

# PCP 2.0.687 — MoldLab Core 2.172.214

- Corrige el flujo de exportación nativa de Mold Studio: leer o aplicar perfiles reales del laminador ya no marca la geometría generada como modificada ni exige regenerarla.
- El selector muestra el nombre real de la impresora resuelta; cuando los perfiles de proceso/filamento compatibles identifican una única máquina instalada, el nombre se resuelve automáticamente sin usar nombres de proyectos 3MF.
- Permite reutilizar uno o varios perfiles reales de filamento para los colores del modelo cuando el laminador tiene menos perfiles seleccionados que colores. No se crean perfiles ni presets ficticios; el manifiesto indica cuándo se reutiliza el mismo perfil.
- Los proyectos que no caben en una sola cama se exportan como un 3MF nativo de varias placas, conservando las posiciones locales y los identificadores de placa.
- El panel de perfiles y exportación respeta el tema claro/oscuro de PCP y elimina el tinte oscuro/acento forzado en el tema claro.
- Se añaden pruebas de regresión para reutilización de perfiles, inferencia segura de impresora, estado limpio de geometría, tema visual y exportación multiplaca.

# PCP 2.0.686 — MoldLab Core 2.172.213

- Reorganiza los menús de MoldLab en grupos desplegables y coherentes para Modelado 3D, Mold Studio y Termoformado.
- Añade jerarquía visual con encabezados de panel, numeración, descripciones breves, estados abiertos/cerrados, foco de teclado y diseño adaptable.
- Conserva los identificadores, controles, operaciones, selectores y lógica condicional existentes.
- Centraliza los nuevos títulos y descripciones en `js/traducciones.js`, con siete traducciones adicionales por frase.
- Añade una prueba de contrato para comprobar grupos, controles, rutas de workspace, IDs únicos, accesibilidad y traducciones.

# PCP 2.0.685 — MoldLab Core 2.172.212

- Modelado 3D: la plantilla «Caja con tapa deslizante» genera ahora un panel de tapa cuya longitud exterior es exactamente igual a la profundidad exterior de la caja. Los carriles inferiores mantienen la longitud interior necesaria para desplazarse dentro de sus guías.
- La entrada delantera y el apoyo trasero se ajustan a la altura de la tapa: se conserva la pared inferior como apoyo y se libera el paso del panel de longitud completa.
- Mold Studio: las cajas y bandejas con tapa deslizante aplican el mismo dimensionamiento de panel exterior completo, carriles interiores y rebajes de entrada en ambos extremos.
- Añadidas regresiones geométricas con sólidos Manifold que verifican la longitud exacta de la tapa, ausencia de intersección en posición final y recorrido de inserción sin colisiones en varios tamaños.
- No se añaden textos, campos ni diálogos; no requiere nuevas claves de traducción. Transportes i7/Bambu, inventario y contabilidad no se modifican.
- PCP y MoldLab Core, cachés, CSS del Monitor, manifiestos, lockfile, workspace, BUILD_ID y validadores Windows sincronizados.

# PCP 2.0.684 — MoldLab Core 2.172.211

- Corrige la pestaña residual de las esquinas en la entrada trasera de las tapas deslizantes: la boca se dimensiona ahora respecto al extremo real de los carriles con al menos 0,9 mm de holgura adicional, manteniendo un puente estructural de esquina.
- Añade una validación para configuraciones demasiado estrechas y pruebas de recorrido de 64 posiciones para bandejas compartimentadas y cajas abiertas.
- Traduce el nuevo mensaje de validación a los siete idiomas secundarios en `js/traducciones.js`.
- Versiones, claves de caché, CSS de Monitor, manifiestos y validadores Windows sincronizados.

# PCP 2.0.683 — MoldLab Core 2.172.210

- Creality i7: reintenta el nombre 3MF sin punto inicial cuando la ruta virtual oculta recibe HTTP 403, sin ocultar errores 403 de otras rutas.
- Bambu A1: cuando el índice del paquete activo es ZIP64 y no admite lectura selectiva por rangos, pasa a descarga completa acotada y extrae la placa identificada mediante los metadatos del proyecto.
- Añadidas regresiones conjuntas para la recuperación HTTP 403 de i7 y el fallback ZIP64 de Bambu A1.
- Se conservan MQTT, FTPS, cámara, AMS, traducciones existentes y el flujo de cálculo/contabilidad. Sin nuevos diálogos o campos.

# PCP 2.0.682 — MoldLab Core 2.172.209

- Corrige la lectura de trabajos Creality i7 empaquetados en 3MF ZIP64. El lector anterior solo interpretaba los campos ZIP clásicos de 32 bits, mientras que Creality Print genera 3MF en modo ZIP64.
- Añade soporte ZIP64 para el localizador y registro de fin ZIP64, directorio central y campos extra 0x0001, con validación de límites, volúmenes, CRC y rutas.
- Añade una regresión con un paquete ZIP64 de varias placas y comprueba que se extrae exclusivamente `Metadata/plate_1.gcode` para la ruta activa comunicada por la i7.
- El aviso de fallo del Monitor muestra el motivo técnico concreto y Electron lo registra en el log local para evitar nuevas correcciones a ciegas.
- Añade la frase de diagnóstico a `js/traducciones.js` en los siete idiomas secundarios.
- PCP y MoldLab Core, cachés, CSS del Monitor, manifiestos, lockfile, workspace, build ID y validador de sincronización avanzan a 2.0.682 / 2.172.209.

# PCP 2.0.681 — MoldLab Core 2.172.208

- Corrige la recuperación de paquetes G-code 3MF de Moonraker: el cliente permite inspeccionar específicamente HTTP 404 y entonces prueba la variante segura del nombre sin el punto inicial. Los errores 403/500 no activan el fallback.
- Interpreta el nombre virtual comunicado por Creality/Klipper (`..._plate_N.gcode`) y extrae exactamente `Metadata/plate_N.gcode` del paquete 3MF. No elige la primera placa ni confunde el nombre virtual con la ruta interna real.
- Añade pruebas con un 3MF de varias placas, recuperación de ruta tras HTTP 404, protección frente a errores HTTP distintos y conexión real de la ruta desde el proceso Electron.
- Sin nuevos textos, campos ni diálogos; no requiere nuevas claves en `js/traducciones.js`.

# PCP 2.0.680 — MoldLab Core 2.172.207

- Corrige el manifiesto explícito de Electron Builder: añade `desktop/electron/moonraker-gcode-source.cjs` a `build.files`, porque `desktop/electron/main.cjs` lo requiere en tiempo de ejecución.
- Añade una regresión para verificar que todas las dependencias locales directas del proceso principal existen y están incluidas en `app.asar`.
- No cambia el transporte Moonraker, la lectura G-code ni la lógica de impresoras.
- Sin textos, campos ni diálogos nuevos; no requiere claves adicionales en `js/traducciones.js`.

# PCP 2.0.678 — MoldLab Core 2.172.205

- Monitor/AMS: cost resolution now recognises a manually selected physical spool slot when the G-code row retains its valid spool index but the stable spool ID has not yet been persisted. The zero-stock accounting exception remains limited to an existing indexed physical assignment; automatic assignment still requires positive stock.
- Mold Studio: native slicer export no longer discards usable selected filament presets solely because the slicer omitted optional colour metadata. Coloured presets are preferred; colourless usable presets fill only the remaining required project channels in saved order. Export metadata records whether a profile actually supplied a colour.
- Added regression coverage for manually assigned AMS rows with zero remaining stock and native Mold Studio export with four real colourless profiles and a two-channel project.
- No new visible fields, dialogs or messages were introduced; `js/traducciones.js` remains unchanged. GPL-3.0-only and third-party notices are retained.

---

# PCP 2.0.673 — MoldLab Core 2.172.201

- Optimizada la lectura automática de trabajos Bambu A1: lectura FTPS por rangos del final ZIP, índice central y G-code de la placa activa. Se evita descargar el proyecto 3MF completo cuando el servidor FTPS acepta `REST`.
- Añadido fallback seguro a descarga completa cuando el FTPS de la impresora no admite rangos; no se adivina la placa activa si hay varias y no existe identificador de placa. Se conserva la validación CRC y la comprobación de identidad del trabajo antes y después de la lectura.
- El Monitor permite registrar el gasto personal con bobinas sin precio si el usuario introduce el importe total real. El movimiento indica que el coste de filamento es incompleto y enumera los materiales sin precio. Los pedidos siguen bloqueados si falta precio de compra.
- Las tarjetas del Monitor distinguen la bobina asignada sin precio y permiten editar la misma bobina. El editor conserva color/nombre, stock restante, cantidades, datos RFID y asignaciones; también soporta bobinas heredadas sin ID mediante índice verificado.
- Añadidas pruebas de lectura FTPS parcial, orden REST/RETR/TLS, fallback, gasto manual con coste incompleto, bloqueo de pedidos y edición de bobina sin alterar stock.
- Actualizadas versiones PCP/Core, package-lock, claves de caché y pruebas integradas en los scripts de compilación Windows. Sin nuevas dependencias.

## Pruebas dirigidas 2.0.673

- FTPS y lectura selectiva G-code: 16/16.
- Integración Bambu MQTT/FTPS: 23/23; asociación de trabajo: 10/10; asignación de bobinas: 5/5.
- Gasto personal sin precio y edición segura de bobina: 6/6.
- Monitor U1 y protección de bobinas: 18/18; identidad de impresoras en segundo plano: 4/4.
- Monitor CFS/asignaciones y colores: 104 comprobaciones PASS.
- Voz y secuencia melodía-antes-de-voz: 9/9; cámara Bambu: 5/5.
- Traducciones MoldLab: 3/3; progreso del Monitor: PASS.
- Sincronización de versiones: 357 rutas; pipeline Windows estático, licencias del paquete y NSIS: PASS.

## Límites de validación 2.0.673

El entorno de preparación no tiene instaladas las dependencias de Electron y Three.js, por lo que no se ha generado aquí el EXE. El script de Windows prepara la caché de dependencias mediante `npm ci` cuando es necesario. FTPS por rangos y contabilidad se han validado con pruebas automatizadas; la compatibilidad `REST` de la A1 y la escritura en la SQLite del usuario requieren comprobación en el equipo físico.

## Límites de validación

La lectura selectiva se valida con un servidor FTPS simulado y el contrato REST/RETR/TLS; no se ha probado aún contra la A1 física. Si el FTPS real no admite `REST`, se utiliza la descarga completa de respaldo, por lo que la mejora de velocidad depende de que la impresora acepte rangos. No se ha generado el EXE real de Windows.

---

# PCP 2.0.672 — MoldLab Core 2.172.200

- Mold Studio selecciona Snapmaker Orca de forma predeterminada y permite elegir perfiles instalados de máquina, proceso y filamentos cuando la configuración activa está incompleta.
- El puente de escritorio transmite las selecciones explícitas al resolvedor de Snapmaker Orca. Se mantiene la validación de perfiles reales y el mapeo de cabezales de la U1.
- Se añaden pruebas del exportador Snapmaker Orca, el selector por canal y la internacionalización.
- Se sincronizan versiones, `package-lock.json` y claves de caché. Sin dependencias nuevas.

# PCP 2.0.669 — MoldLab Core 2.172.197

- Corregida la lectura de colores de perfiles reales de Bambu Studio, OrcaSlicer y Snapmaker Orca: reconoce `default_filament_colour`, `filament_colour` y variantes en color hexadecimal, `rgb()/rgba()` y RGB numérico.
- El exportador nativo asigna cada color del proyecto a un perfil seleccionado con color válido; escribe las listas de color de proyecto de forma coherente y mantiene la validación de perfiles reales (no inventa colores ni filamentos).
- Los avisos de finalización reproducen primero la melodía completa y después anuncian por voz local el alias configurado de la impresora y el nombre de la operación. Las finalizaciones se serializan para impedir que se mezclen los avisos de varias impresoras.
- Volumen de voz configurable de 0 a 100 %, con 100 % como valor inicial; preferencia guardada y traducida en ocho idiomas.
- La ruta de audio Web Audio espera a que termine la melodía antes de iniciar la voz, igual que la reproducción síncrona nativa de Windows.
- Versiones, cachés, manifiestos y `package-lock.json` sincronizados. Sin nuevas dependencias.

## Pruebas dirigidas 2.0.669

- Exportación nativa Bambu/Orca y campos de color: 5/5.
- Resolución de perfiles y colores seleccionados: 2/2.
- Secuencia de melodía y voz, volumen y deduplicación: 9/9.
- Internacionalización MoldLab: 3/3 (1.849 frases únicas y siete idiomas secundarios).
- Identidad de impresora en sondeo en segundo plano: 4/4.
- Cámara Bambu A1: 5/5; contrato de integración PASS.
- Sincronización de versiones: PASS (356 rutas).
- Licencias de terceros empaquetadas: PASS.

**Límites de validación:** no se ha generado el EXE real con Electron Builder ni se ha probado el volumen/voz en el equipo físico. La voz usa el nivel máximo admitido por SpeechSynthesis (100 %) y también depende del volumen de salida de Windows.

---

# PCP 2.0.668 — MoldLab Core 2.172.196

- Verificación de trayectoria: la tapa entra por el frontal y recorre los canales laterales sin colisionar con el cuerpo, comprobado con Manifold durante el desplazamiento.
- Exportación multipieza: cuerpos y tapas se colocan separados y con Z mínimo en 0. STL descarga ZIP con cada pieza; 3MF declara objetos independientes. Aviso persistente con instrucciones de laminado.
- Avisos hablados locales al completar: nombre personalizado por impresora/IP y operación terminada; con prueba de voz y opción independiente.
- Los avisos de eventos en segundo plano conservan la IP/alias de la impresora que originó el evento, incluso si otra está seleccionada.
- Traducciones de las nuevas cadenas integradas en `js/traducciones.js` para ocho idiomas.

# Cambios PCP 2.0.666 — MoldLab Core 2.172.195

- Ajustada la caja con tapa deslizante a la geometría del 3MF `Caja_compacta_atornillada2.3mf`: cuerpo de 100 × 65 × 30 mm y tapa independiente con dos carriles laterales que se insertan desde el frontal y se desplazan longitudinalmente por canales rebajados.
- Conservados los topes traseros y una holgura geométrica controlada; cuerpo y tapa se unen por separado con Manifold y se validan como sólidos cerrados sin interferencia.
- El modelador registra cuerpo y tapa como dos objetos seleccionables, con la tapa identificada para su movimiento por el eje Y.
- La exportación STL de varios objetos descarga un ZIP con un archivo STL por pieza y una nota de impresión. La exportación 3MF mantiene cada malla como objeto/build item independiente y añade metadatos/aviso para «Separar en objetos» en Bambu Studio u OrcaSlicer.
- Corregida la atribución de avisos del Monitor: si la A1 está seleccionada y la i7 termina o falla, el aviso conserva el nombre/IP de la i7 sondeada.
- Añadidas pruebas de exportación multipieza, metadatos 3MF, identidad de impresora, geometría Manifold y traducciones en ocho idiomas.
- PCP, MoldLab Core, package-lock, Electron, recursos, cachés e índices de versión quedan sincronizados. Sin nuevas dependencias.

---

# Cambios PCP 2.0.665 — MoldLab Core 2.172.194

- Rehecha la plantilla de bandeja compartimentada con pestañas a presión a partir del 3MF suministrado: ranuras de pared, tapa de 4,8 mm y cuatro cierres divididos en ocho dedos flexibles para dejar paso a las divisiones cruzadas.
- Rehecha la plantilla de caja con tapa deslizante a partir del segundo 3MF: canales laterales rebajados (no abiertos a través de toda la pared), entrada frontal, tope trasero y tapa independiente con dos carriles.
- Ajustadas las cotas de referencia de ambos cierres: cuerpo 100 × 80 × 30 mm; tapa snap-fit 100 × 80 × 4,8 mm; tapa deslizante 94,5 × 74,6 × 2,4 mm.
- Cada conjunto se convierte en dos sólidos cerrados mediante Manifold (cuerpo y tapa). Se añade prueba de intersección cuerpo/tapa para comprobar que no se solapan al montarlos y prueba de validez geométrica en cuatro configuraciones.
- Corregida la atribución de eventos del Monitor: finalizaciones y errores identifican la impresora que se está sondeando, incluso cuando la selección visible del Monitor corresponde a otra máquina.
- Añadidas cuatro pruebas de regresión para la identidad de la impresora en segundo plano. Los nombres visibles y textos existentes continúan centralizados en `js/traducciones.js` para los ocho idiomas.

# Cambios PCP 2.0.664 — MoldLab Core 2.172.193

- Corregidos los valores predeterminados de las cuatro últimas plantillas paramétricas de Modelado 3D.
- Cremallera: valores iniciales dimensionados para una cremallera real y control editable de número de dientes y altura de diente.
- Caja compartimentada, bandeja apilable y caja con tapa: alturas iniciales de 28–35 mm, paredes de 2,4 mm y bases con espesor válido, evitando que se generen como placas de 3 mm.
- Asignado material MoldLab a cada malla de los conjuntos paramétricos; ya no heredan el material blanco por defecto de Three.js.
- Corregidos los nombres visibles de Caja compartimentada, Bandeja apilable y Caja con tapa y pestaña en la lista de objetos.
- Añadida traducción de «Altura de diente (mm)» en los siete idiomas secundarios.
- Añadidas pruebas de geometría, controles, nombres y traducciones para las cuatro plantillas.

# PCP 2.0.663 — MoldLab Core 2.172.192

- Corregido el modelador 3D: las cajas compartimentadas usan divisiones X/Y dedicadas (0–12); el número de dientes queda reservado a engranajes.
- Añadidas traducciones para los nuevos controles en los siete idiomas secundarios.

# PCP 2.0.663 — MoldLab Core 2.172.191

- Corregida la vista previa de las tapas abatibles y deslizantes: ambas permanecen en su posición real de montaje.
- Rehecha la bisagra integrada con nudillos unidos al cuerpo y a la tapa; se conserva un pasador independiente para impresión y montaje.
- Reajustados los carriles y canales de la tapa deslizante para que encajen con holgura y queden a ras del borde superior.
- Añadidas pruebas dimensionales de cierres pequeños, estándar y grandes, además de pruebas de exportación 3MF/STL.
- Actualizadas las traducciones del texto explicativo de cierres en los ocho idiomas.

# PCP 2.0.661 — MoldLab Core 2.172.190

- Mejorado el contraste del aviso de trabajo detectado en el Monitor U1: texto oscuro sobre fondo ámbar claro en tema claro y texto claro sobre fondo oscuro en tema oscuro.
- Añadida prueba de regresión para ambos esquemas de contraste y persistencia del aviso.
- Incorporada la plantilla paramétrica 3D «Placa de sobremesa para regalo»: base, panel inclinado y dos refuerzos posteriores.
- Añadido campo de texto personalizable; la inscripción se convierte en geometría extruida con la fuente DejaVu Sans incluida, por lo que forma parte de las exportaciones 3D.
- Corregido el mensaje de resultado cuando la fuente no se puede cargar: la placa sin inscripción se conserva y se notifica como advertencia.
- Añadidas todas las etiquetas y mensajes nuevos a `js/traducciones.js`, con siete traducciones adicionales además del español.
- Sincronizadas PCP 2.0.661, MoldLab Core 2.172.190, manifiestos, claves de caché y hoja de estilos del Monitor.

---

## PCP 2.0.660 — MoldLab Core 2.172.189

- Corregida la prueba de integración Bambu A1 para validar coherencia de versiones, no números históricos fijos.
- Actualizadas las pruebas y claves de caché para la nueva versión.
- Conservado el transporte nativo TLS/JPEG de la cámara Bambu y sus comprobaciones.

# PCP 2.0.660 — MoldLab Core 2.172.188

- Corregida la prueba de contrato de Diseños plegables: ya no exige descripciones del antiguo organizador ni que el Workspace active una herramienta que el usuario pidió dejar desactivada.
- Se conserva la tarjeta «Diseños plegables» con estado «EN CONSTRUCCIÓN» y botón deshabilitado.
- Añadida una barrera de navegación: cualquier petición heredada para abrir la vista `foldable` vuelve a la pantalla principal.
- Se mantienen los módulos geométricos, las traducciones y las pruebas internas para continuar el rediseño posteriormente.
- Actualizadas PCP a 2.0.660, MoldLab Core a 2.172.188 y las claves de caché a 20261215-660. No se añaden nuevas cadenas de interfaz ni dependencias.
- Corregida la llamada de la suite de cámara Bambu: el contrato ejecutado ahora corresponde a PCP 2.0.660. El transporte TLS/JPEG no se ha modificado.
- Retirados de la raíz del paquete 125 informes históricos y duplicados; se conservan todos los módulos de la aplicación, pruebas vigentes y textos de licencia.

# PCP 2.0.657 — MoldLab Core 2.172.186

- Corregida la prueba del catálogo imprimible 2D: ahora reconoce las 22 plantillas disponibles, incluidas tarjetas, placas, llaveros y medallas.
- Sincronizadas las claves de importación de los tests MoldLab para evitar instancias ESM duplicadas al comprobar referencias compartidas.
- Añadida una regresión que verifica que las 22 etiquetas visibles del catálogo están solicitadas por el editor y cuentan con siete traducciones secundarias en `js/traducciones.js`.
- No se han eliminado ni alterado las diez plantillas añadidas en la versión anterior.
- Sincronizadas las versiones PCP/MoldLab Core, los módulos versionados, las claves de caché y las comprobaciones del instalador.

# PCP 2.0.654 — MoldLab Core 2.172.183

- Añadido `DESIGN_EDITOR_SHELL_PHRASES` al catálogo solicitado por MoldLab Workspace para que los títulos y controles que el editor 2D crea dinámicamente (Formas básicas, Polígonos, Operaciones vectoriales, Matriz 2D, etc.) reciban traducciones desde `js/traducciones.js`.
- Añadido `translation-matching.mjs`: la resolución de traducciones usa primero la clave exacta y después una búsqueda normalizada por mayúsculas/minúsculas, acentos y separadores. Esto corrige cadenas mostradas en mayúsculas por CSS que no coincidían con la clave en el diccionario.
- Añadida cobertura permanente de etiquetas del editor 2D y comprobaciones de traducción para los ocho idiomas.
- Corregido el error del Monitor al actualizar impresoras: la lista de bobinas compatibles se transforma a `{sp, i}`, y el resumen de consumo ahora usa `i` para recuperar el índice original. Antes intentaba leer `spools[undefined].quantity`.
- Endurecido el tratamiento de registros de inventario antiguos con huecos `null`/`undefined` en el buscador de candidatas, resolución de bobinas, suma de stock y asignación del consumo. Se preservan las posiciones originales; no se compacta el inventario.
- Añadidas pruebas de regresión para el error exacto del Monitor y la resolución de títulos 2D con mayúsculas y acentos.
- Sin cambios en el protocolo Bambu/FTPS ni en las reglas de cálculo de stock de la versión 2.0.653.
- PCP `2.0.654`, MoldLab Core `2.172.183`; se conserva `GPL-3.0-only`.

---

# PCP 2.0.653 — lectura automática del G-code Bambu A1 por LAN

## PCP 2.0.653 — Corrección global de traducciones MoldLab

- Eliminado el límite de 1.500 frases del puente PCP → MoldLab.
- Solicitadas también las 42 frases directas de código que no estaban en el catálogo, junto con todas las etiquetas `data-ml` del HTML.
- Corregidos textos visibles que estaban en el diccionario pero no llegaban al Workspace.
- Completadas traducciones faltantes y añadido un test de cobertura de ocho idiomas.
- Resultado del test: 2/2; catálogo de 1.707 frases únicas y 630 valores `data-ml` distintos cubiertos.


## PCP 2.0.653 — Cobertura completa de traducciones MoldLab

- Eliminado el límite de 1.500 frases del puente de traducciones entre PCP y MoldLab Workspace. Ahora se envía la lista completa, deduplicada y validada.
- Añadidas las traducciones que faltaban en los avisos del Acordeón estabilizado, la ficha de MoldLab, la ayuda contextual de Termoformado y el límite de informes.
- Completadas las tres entradas heredadas que solo tenían cinco idiomas; el catálogo vuelve a tener siete idiomas secundarios completos (inglés, francés, alemán, italiano, polaco, árabe y chino simplificado).
- Añadida una prueba de cobertura del catálogo y de las frases dinámicas de los módulos Diseño 2D, Modelado 3D, Termoformado, Estudio de moldes, Diseños plegables y Generador de patrones.

- Sustituida la ruta manual de exportación/importación de G-code por descarga automática del paquete activo de la Bambu A1 a través de FTPS LAN (MQTT identifica el trabajo; FTPS obtiene el archivo).
- Añadida extracción de la placa G-code activa desde el paquete `.gcode.3mf`, usando la ruta de placa informada por MQTT o `Metadata/model_settings.config`; no se elige al azar cuando hay varias placas.
- Añadido parser para la sintaxis de Bambu Studio `total filament weight [g] : ...`, listas de gramos/materiales/colores y tiempo estimado. El resultado pasa por el contrato común de G-code/Monitor y el diálogo habitual de costes PCP.
- Revalidada la identidad MQTT después de descargar el proyecto para impedir que el trabajo cambie durante la transferencia y se asocie un G-code equivocado.
- Corregido el orden del canal de datos FTPS: PASV y TCP, envío de LIST/RETR, espera de `125/150`, después TLS con la sesión del canal de control y lectura de la respuesta final. La IP PASV queda fijada a la IP de la impresora autenticada.
- Eliminada la dependencia de exportar manualmente desde Bambu Studio; se mantiene el flujo Snapmaker/Moonraker sin cambios. No se infieren gramos desde RFID ni porcentajes.
- Nuevas pruebas de asociación automática, parser Bambu, extracción 3MF/placa, CRC, canal FTPS y regresiones de inventario.
- No se añaden nuevas cadenas de interfaz en esta versión: se reutilizan las claves de estado de lectura automática ya traducidas en los ocho idiomas.
- Versión PCP `2.0.653`, MoldLab Core `2.172.182`; licencias `GPL-3.0-only` conservadas.

# PCP 2.0.653 — MoldLab Core 2.172.182

- La Bambu Lab A1 deja de depender de una exportación manual desde Bambu Studio: PCP consulta MQTT para identificar el trabajo activo y descarga automáticamente su paquete `.gcode.3mf` por FTPS LAN (TLS implícito, puerto 990), extrae la placa G-code indicada por la impresora o por `Metadata/model_settings.config` y analiza sus materiales, gramos y tiempo.
- La lectura automática se integra en el mismo seguimiento de trabajos, calculadora y cuadro de contabilidad que utilizan las demás impresoras: filamento, electricidad, desgaste, mantenimiento, mano de obra/extras y reserva de fallos. Durante la impresión se utiliza el tiempo estimado del G-code; al finalizar se utiliza el tiempo real informado por la telemetría cuando está disponible.
- La asociación verifica el nombre y la identidad MQTT del trabajo antes y después de la descarga; si cambia la tarea, si el paquete es ambiguo o si faltan gramos positivos, se descarta la lectura y no se calcula ni descuenta inventario. No se infieren gramos desde RFID, porcentaje de capas ni longitud de filamento.
- El analizador reconoce la sintaxis de Bambu `total filament weight [g] : ...`, listas de `filament_type` y `filament_colour`; prioriza `total estimated time` sobre `model printing time` cuando ambos aparecen en una misma línea.
- Corregido el renderizado del porcentaje restante de bobina para que los parámetros `{percent}` se interpolen y no se muestren literalmente.
- Los módulos FTPS y metadata de Bambu se incluyen explícitamente en `build.files` para que estén disponibles en `app.asar`; añadidas pruebas de paquete, selección exacta de placa, CRC, identidad de tarea y flujo automático.
- Actualizadas versiones, claves de caché, contratos de Windows y traducciones en ocho idiomas. Se conserva GPL-3.0-only y no se añaden dependencias externas.
- El canal de datos FTPS se fija a la IP autenticada de la impresora y no confía en la IP PASV anunciada, evitando redirecciones a otros hosts.
- Sincronizada la versión del exportador 3MF del navegador con MoldLab Core 2.172.182.
- Actualizada la regresión de contabilidad para verificar que la lectura automática tardía conserva el estado de finalización y no duplica descuentos.
- No se ha podido probar una conexión FTPS contra la A1 física ni generar Electron Builder/EXE en este entorno; la prueba con la impresora real y la comprobación de `win-unpacked` siguen pendientes.

# PCP 2.0.651 — MoldLab Core 2.172.180

- Corregidos dos comprobadores heredados de Diseños plegables que exigían la descripción antigua del Acordeón con dos montantes y travesaños. Ahora validan el bastidor de escalera, los cuatro brazos estabilizadores desmontables, las tapas articuladas y la advertencia de seguridad actuales.
- Añadida una regresión para confirmar que la descripción completa del Acordeón está traducida a los ocho idiomas.
- Sincronizados PCP 2.0.651 / MoldLab Core 2.172.180, manifiestos, lockfile, `VERSION`, `BUILD_ID`, Electron, Workspace y claves de caché.
- Añadido el recurso CSS del Monitor versionado y preflight de NSIS/licencias para 2.0.651.
- Pruebas: Acordeón dirigido 51/51; contrato de Workspace 20/20; los dos comprobadores heredados PASS; sincronización Windows PASS (340 rutas).
- Límite: la batería global `test:moldlab-foldable` alcanzó el límite de 300 segundos después de 119 pruebas con resultado correcto, sin resumen final; queda incompleta. No se generó EXE ni se realizó impresión física. GPL-3.0-only conservada.

# PCP 2.0.650 — Acordeón con apoyo perimetral, tapas articuladas y asignación Bambu más estricta

- MoldLab Core actualizado a **2.172.179**.
- El Acordeón incorpora cuatro brazos estabilizadores diagonales desmontables, con espiga inferior, hombro de asiento, collar de bloqueo y patas TPU; el alcance se calcula según la envolvente de las bandejas en su apertura máxima. La geometría amplía la huella de apoyo, pero no sustituye una prueba física de vuelco/carga.
- Las tapas son articuladas mediante bisagra trasera de tres nudillos, pasador pasante con retén y cierre frontal flexible liberable. Se han añadido pruebas de alojamiento, holguras y exportación.
- Se conserva el frente de bandeja a altura completa, separadores extraíbles y exportación de piezas separadas STL / conjunto 3MF.
- En Bambu/Monitor, las bobinas automáticas requieren una familia de color más estricta (12° de diferencia de tono) para no confundir rojo oscuro con naranja. Una asignación manual de color distinto queda limitada a esa bobina concreta; no se descuentan además bobinas de otro color no confirmadas.
- La vista de consumo muestra el stock compatible combinado, gramos disponibles y faltantes incluso cuando aún no hay una bobina seleccionada. Si el total no cubre el consumo, el descuento sigue siendo atómico: no modifica ninguna bobina.
- Se añade una regresión para la selección manual, el reparto entre variantes compatibles y el caso de falta de stock.
- Nuevas cadenas traducidas en los ocho idiomas. Se conserva GPL-3.0-only y los avisos de terceros.
- Pendiente: batería global completa del núcleo plegable, compilación real del EXE en Windows e impresión física / ensayo de vuelco y carga.

# PCP 2.0.649 — MoldLab Core 2.172.178

- Acordeón lateral: añadidas tapas protectoras individuales encajables para cada bandeja, con techo de cobertura, faldón localizador, cuatro clips elásticos y pestaña de liberación. Las tapas se exportan como componentes STL independientes y en el conjunto 3MF, y siguen la cinemática de su bandeja.
- Añadida opción «Tapas individuales» (encajables / sin tapas) y ajustes de grosor, profundidad de encaje y holgura. Se validan la profundidad útil y la holgura vertical para evitar interferencias entre niveles.
- La guía de montaje y el visor de despiece incluyen un paso por tapa. La vista de resumen muestra tapas protectoras y clips de retención.
- Bambu A1: aclarada la guía de importación del G-code; PCP solo asocia materiales cuando coinciden el nombre y los gramos válidos del archivo. No calcula costes ni descuenta filamento sin datos fiables.
- Añadidas traducciones de todos los campos, etiquetas e instrucciones nuevos en los siete idiomas adicionales. GPL-3.0-only se mantiene; no se añaden dependencias externas.
- Validación: geometría cerrada Manifold, cuatro clips por tapa, encaje con intersección acotada en las cavidades, modo sin tapas, cinemática, guía y exportación STL/3MF. La prueba física, el EXE Windows y la validación de la batería global quedan pendientes.

# PCP 2.0.648 — paredes frontales completas y aviso Bambu no modal

- PCP **2.0.648** y MoldLab Core **2.172.177**. Versiones, manifests, lockfile, Electron, BUILD_ID y cachés sincronizados.
- Acordeón lateral PRO: eliminados el rebaje y la muesca superior que reducían la pared frontal. Las cuatro paredes de cada bandeja alcanzan ahora el mismo plano superior; la placa frontal extraíble se mantiene.
- Retirado el campo avanzado obsoleto «Altura del frente bajo». Los proyectos guardados que aún contengan `accordionFrontLipMm` siguen cargándose; el valor antiguo ya no modifica la geometría.
- Añadida prueba geométrica Manifold para paredes delanteras a altura completa, perfiles redondeado y trapezoidal, alturas mínima y máxima y compatibilidad con el ajuste heredado.
- Bambu A1: la falta de asociación del G-code ya no abre un `alert()` modal al intentar registrar contabilidad. La guía aparece como estado accesible en línea y mantiene el botón explícito «Importar G-code». No se estiman gramos ni se descuenta inventario sin G-code coincidente.
- No se añaden campos ni diálogos nuevos; la guía existente conserva traducciones en ocho idiomas. GPL-3.0-only y avisos de terceros sin cambios.
- Pruebas ejecutadas: Acordeón Core/kinemática/Workspace **22/22**; regresión Bambu no modal **PASS**.
- Pendiente: suite global, instalador EXE en Windows e impresión física.

# PCP 2.0.647 — asociación G-code con Bambu A1

- Corregida la diferencia del Monitor Bambu: el estado MQTT puede indicar que se está imprimiendo aunque no exista un G-code/gramos contables dentro de PCP.
- La calculadora publica el G-code importado; el Monitor lo vincula al trabajo A1 solo cuando coincide el nombre normalizado exacto y los gramos son positivos.
- El Monitor y el registro contable muestran instrucciones Bambu específicas cuando falta el G-code coincidente.
- Los porcentajes RFID/AMS no se transforman en gramos ni provocan descuentos automáticos.
- Añadidas ocho pruebas de regresión de asociación, coincidencia de nombres, seguridad de pesos y traducciones.
- PCP 2.0.647 / MoldLab Core 2.172.176; ocho idiomas y GPL-3.0-only conservados.

# PCP 2.0.646 — MoldLab Core 2.172.175

- Corregido el bloqueo de `test:bambu-camera`: el script npm deja de invocar el contrato histórico `bambu-camera-integration-v2.0.642.cjs` y usa el contrato versionado de 2.0.646.
- El nuevo contrato obtiene la clave de caché desde la versión de `package.json` y comprueba la coincidencia con `desktop-api.js` y `storage-client.js`, evitando repetir el problema al incrementar versión.
- Actualizadas las claves `?build=` de los módulos de producción para PCP 2.0.646.
- Actualizados PCP/Core, manifests, lockfile, `VERSION`, `BUILD_ID`, versión Electron, scripts Windows y documentación de entrega.
- Cámara Bambu A1: 5/5 pruebas automatizadas de cliente TLS/JPEG y contrato de integración PASS. Sin cambios en el transporte ni nuevas dependencias.
- Sin nuevos textos visibles; se conservan las traducciones existentes y GPL-3.0-only.
- La compilación real Electron Builder/NSIS y la validación de cámara física continúan pendientes de Windows.

# PCP 2.0.645 — MoldLab Core 2.172.174

- Corregidos los contratos de versión heredados del editor 2D: `design-editor-feature-suite-v2.0.642.cjs` ahora valida la sincronización de `package.json`, `package-lock.json`, `VERSION`, `BUILD_ID` y MoldLab Core, sin fijarse a PCP 2.0.642.
- Revisados también los contratos de versión/caché de la lista de paletas y de los algoritmos de zonas de impresión, eliminando otras aserciones históricas que podían bloquear compilaciones posteriores.
- PCP actualizado a **2.0.645** y MoldLab Core a **2.172.174**; actualizados módulos runtime, cachés, manifiestos, lockfile, versión Electron, etiquetas de interfaz y scripts de compilación Windows.
- No se añaden dependencias ni se cambia GPL-3.0-only.
- Se conservan las traducciones existentes; esta corrección no introduce nuevos textos visibles.
- Validación del compilador Windows aún requiere ejecución en Windows real.

# PCP 2.0.644 — MoldLab Core 2.172.173

## Corrección de montaje del asa y cierre del fallo de compilación

- Eliminada la interferencia volumétrica entre los dos soportes desmontables del asa y el travesaño superior: el bastidor incorpora ahora dos mortajas mecanizadas y cada soporte incorpora una espiga rectangular inferior.
- El acoplamiento utiliza una holgura nominal de 0,25 mm por lado; los soportes conservan sus taladros transversales para el eje del asa y siguen exportándose como piezas independientes.
- Añadida una regresión geométrica que convierte el bastidor y cada soporte a Manifold y mide su intersección; exige menos de 0,0001 mm³ de solapamiento positivo.
- Actualizada la guía de montaje y añadida su traducción en los ocho idiomas. No se añaden campos visibles ni dependencias.
- Corregidos cuatro comprobadores históricos del editor que exigían PCP 2.0.642 / MoldLab 2.172.171. Ahora verifican sincronización entre `package.json`, `package-lock.json`, `VERSION`, `BUILD_ID` y el manifiesto Core, sin bloquear versiones posteriores.
- Sincronizados PCP 2.0.644, MoldLab Core 2.172.173, cachés `?build=`, etiquetas de interfaz, scripts de Windows y pruebas versionadas de NSIS/licencias.
- Se conserva GPL-3.0-only y la distribución de avisos de terceros.

## Validación efectuada en este entorno

- Acordeón Core + cinemática + Workspace: 20/20 PASS, incluida la prueba de intersección Manifold entre soportes y bastidor para asas de 40, 72 y 100 mm.
- Editor 2D, patrones y transformaciones: 46/46 PASS.
- Comprobadores de editor, migración, regresión de clon, interfaz heredada, editor de producto y diseño compacto: PASS.
- Sincronización de versión Windows y 337 rutas de prueba: PASS.
- Auditoría estática del paquete y licencias, NSIS, recursos locales, Three.js y pipeline Windows: PASS.
- Contrato de integración Bambu A1: PASS.
- La suite plegable agregada se inició en serie, pero alcanzó el límite de ejecución de 120 segundos después de emitir 105 subpruebas; no se declara completa.
- EXE/NSIS real en Windows, auditoría de aplicación instalada y validación física: no realizados en este entorno.

---

# PCP 2.0.643 — MoldLab Core 2.172.172

## Refuerzo mecánico de bisagras y asa de transporte

- Añadido retén transversal inferior desmontable a cada pasador de bisagra. El pasador incorpora taladro transversal y topes de extremo en el retén; la cabeza superior y el retén inferior limitan el desplazamiento axial.
- Expuesta y aplicada la holgura axial de la pila de bisagra. El nudillo central móvil mantiene separación configurable respecto a los dos casquillos fijos, también en la altura mínima de bandeja.
- Parametrizados ancho, altura y grosor del asa; también diámetro y holgura de su eje transversal.
- Ajustada la geometría interior del asa para conservar paredes positivas con combinaciones extremas de altura y grosor.
- Añadido interbloqueo cinemático: el asa no puede plegarse mientras las bandejas estén desplegadas. La interfaz ya exige devolver el asa a su posición elevada antes de mover las bandejas.
- Actualizada la guía de montaje para instalar el retén inferior de cada pasador.
- Nuevas etiquetas y guía traducidas en `js/traducciones.js` para los ocho idiomas.
- Sin dependencias nuevas; GPL-3.0-only conservada.

## Validación

- Acordeón Core + cinemática + Workspace: 19/19 PASS.
- Sólidos Manifold cerrados, volumen positivo, exportación STL/3MF y parámetros extremos de bandeja/asa: PASS en el grupo dirigido.
- Suite plegable agregada: se inició en serie para evitar contención Manifold/WASM; el proceso alcanzó el límite de tiempo del entorno durante los grupos posteriores. No se declara suite completa.
- EXE/NSIS Windows y prueba física: pendientes.

---

# PCP 2.0.642 — MoldLab Core 2.172.171

## Acordeón lateral PRO: revisión mecánica y estructural

- Bastidor abierto con dos montantes y travesaños, sin panel trasero macizo.
- Bandejas laterales independientes, redondeadas o trapezoidales, con patrón de giro configurable.
- Doble seguidor cautivo en pistas concéntricas reforzadas y secuencia de apertura/cierre escalonada.
- Placas de identificación extraíbles y separadores modulares con medias ranuras.
- Cuatro patas TPU independientes con vástago, apoyo inferior y reborde de retención superior.
- Corregida la ubicación de los cuatro taladros: ahora se mecanizan en la placa base real y no en un montante del bastidor.
- Guía de montaje, piezas separadas STL y paquete 3MF actualizados.
- Pruebas añadidas para verificar la retirada de material de la base, la coincidencia entre taladros y patas y la geometría cerrada de las piezas.
- Corregidos contratos de pruebas de Workspace que seguían esperando el nombre/etapa de una arquitectura anterior.

La geometría se ha validado con Manifold y las pruebas automáticas; el ajuste final de las bisagras, patas TPU y holguras requiere una impresión física. La compilación e instalación del EXE deben ejecutarse en Windows.

---

# PCP 2.0.641 — MoldLab Core 2.172.170

## Acordeón lateral v3: bastidor abierto y piezas modulares

- Sustituida la placa trasera maciza por un bastidor abierto tipo escalera con dos montantes y travesaños estructurales.
- Añadidos dos perfiles de bandeja: redondeado y trapezoidal.
- Añadidos cuatro patrones de bisagra: alternado izquierda/derecha, todas a la izquierda, todas a la derecha y por parejas.
- Añadidas placas frontales extraíbles con dos tetones de localización para identificar cada bandeja.
- Añadidas cuatro patas antideslizantes separadas, preparadas para TPU 95A y ajustadas a los anclajes de la base.
- Las placas y los separadores siguen la cinemática de su bandeja durante el despliegue.
- Guía de montaje, vista explosionada, métricas y exportación STL/3MF actualizadas para las nuevas piezas.
- Campos, opciones y textos nuevos traducidos a los ocho idiomas en `js/traducciones.js`.
- Conservados los modelos históricos Apilado, Compacto y Antena.

## Validación

- Acordeón: 15 pruebas específicas del núcleo, cinemática, interfaz, perfiles, patrones y exportación.
- Manifold: todas las piezas nuevas se verifican como sólidos cerrados con volumen positivo.
- Pendiente de comprobación física: tolerancias reales de los tetones, patas y bisagras deben confirmarse con una impresión de prueba.
- El instalador EXE requiere compilación en Windows con el árbol completo de dependencias de Electron.

---

# PCP 2.0.640 — MoldLab Core 2.172.169

- Nuevo diseño plegable original **Acordeón lateral**: espina trasera rectangular y bandejas rectangulares articuladas en ejes verticales alternos; no utiliza mástil central, coronas radiales ni niveles telescópicos.
- Geometría Manifold de base/espina, bandejas, bisagras, pasadores y palanca de bloqueo de cuarto de vuelta.
- Animación mecánica independiente para desplegar bandejas, girar/retornar la palanca y plegar el conjunto.
- Campos paramétricos del Acordeón lateral y guía de montaje con cobertura de todas las piezas.
- El Acordeón lateral pasa a ser el modelo inicial del Estudio de diseños plegables; los proyectos Apilado, Compacto y Antena conservan sus rutas y valores anteriores.
- Traducciones nuevas en los ocho idiomas y pruebas específicas de geometría, cinemática, guía y contrato de interfaz.

# PCP 2.0.639 — escala con ratón, cierres mecánicos y catálogo de moldes ampliado

- Modelador 3D: el modo Mover/Rotar/Escalar se conserva aunque se seleccione antes de inicializar el visor; al crear TransformControls se aplica el modo seleccionado y se conecta la malla activa. Añadido el acceso «Escalar con ratón» y ayuda para los tiradores X/Y/Z y el escalado uniforme.
- Modelador 3D: añadidas plantillas paramétricas de caja compartimentada, bandeja apilable y caja con tapa.
- Estudio de moldes: catálogo ampliado a 24 perfiles paramétricos de cajas y bandejas.
- Estudio de moldes: cinco cierres configurables con geometría independiente: encaje perimetral, pestañas a presión, tornillos, bisagra integrada y tapa deslizante. Las bisagras y pasadores se exportan como piezas separadas; las cajas atornilladas generan torres y taladros; las tapas deslizantes generan guías.
- Corregidos los taladros de las tapas atornilladas y evitada la duplicación de accesorios cuando el cierre ya produce sus propios componentes.
- Actualizadas las traducciones nuevas en `js/traducciones.js` a español, inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.
- Actualizadas pruebas antiguas que aún fijaban la versión 2.0.638/2.0.589 o recuentos de cuatro ejemplos/dieciséis perfiles. El validador ahora comprueba 10 ejemplos y 24 perfiles.
- Sincronizados `PUBLIC_VERSION` de Electron, etiqueta de versión, cachés, CSS del Monitor, exportador 3MF, scripts y validadores Windows a PCP 2.0.639 / MoldLab Core 2.172.168.
- No se añaden dependencias externas. GPL-3.0-only y avisos de terceros se conservan.
- Pruebas dirigidas del modelador, editor 2D, Mold Studio, geometría Manifold, Bambu, Three.js, pipeline, NSIS, licencias y auditoría de paquete: PASS. La compilación/instalación real del EXE en Windows permanece pendiente.

---

# PCP 2.0.638 — corrección de validación del catálogo de ejemplos 2D

- Corregido el test base del editor 2D que seguía esperando cuatro ejemplos aunque el catálogo actual ya contiene diez.
- La prueba ahora comprueba un mínimo de diez ejemplos, IDs únicos y geometría editable normalizable para cada plantilla.
- Corregido el smoke test de Termoformado que reutilizaba la misma expectativa antigua de cuatro ejemplos.
- El test de biblioteca de ejemplos permite ampliar el catálogo sin volver a bloquear la compilación por un recuento fijo.
- PCP actualizado a 2.0.638 y MoldLab Core a 2.172.167; sincronizados manifiestos, lockfile, versión, cachés, Electron, Workspace y scripts de Windows.
- No se añaden nuevas funciones ni dependencias. Se conservan las licencias y traducciones existentes.

# PCP 2.0.637 — MoldLab Core 2.172.166

- Editor 2D: campo de altura/grosor físico (0,4–60 mm), transferido al flujo de Termoformado como altura inicial del relieve.
- Añadido «Borrar todo» con confirmación y deshacer/rehacer.
- Catálogo de ejemplos del editor 2D ampliado a 10 diseños editables, incluidos molde de monedas y bandeja de piezas.
- Estudio de moldes ampliado a 16 perfiles paramétricos de cajas, bandejas, organizadores, cubiteras, moldes de jabón, caramelos, velas y colada de silicona.
- Añadido acceso «Crear molde desde una imagen»: envía PNG/JPEG/WebP/BMP al flujo de Termoformado, analiza las regiones y permite ajustar alturas, paredes y base antes de exportar. La imagen no se convierte directamente en una cavidad física sin revisar los parámetros.
- La apertura desde imagen devuelve el resultado real del análisis; si no detecta regiones imprimibles, la acción informa del fallo en vez de comunicar un éxito falso.
- Todas las etiquetas nuevas están en `js/traducciones.js` en español, inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.
- Pruebas nuevas: borrado y deshacer, biblioteca de ejemplos, traducciones, 16 perfiles y generación real con Manifold para todos los perfiles.

# PCP 2.0.636 — Diseño 2D compacto y adaptable a la altura de pantalla

- Reorganizada la barra izquierda del editor 2D en grupos plegables: formas básicas, polígonos, símbolos/decoración, otras formas y texto/edición. Los grupos usan rejillas de tres columnas para evitar una columna excesivamente alta de botones.
- Convertidas las secciones extensas del inspector derecho en paneles desplegables; se mantienen abiertas las secciones principales y se pueden expandir las herramientas avanzadas bajo demanda.
- Bloqueada la altura del editor al espacio real disponible entre la cabecera y el pie del Workspace. El lienzo ya no impone un mínimo de 480/650 px ni fuerza el crecimiento vertical de la página.
- Añadido desplazamiento interno independiente a la paleta de herramientas y al inspector; el lienzo central conserva el espacio restante y no aumenta la altura del Workspace.
- Añadidos estilos adaptativos para ventanas más estrechas y pantallas con poca altura.
- Añadidas cinco etiquetas de grupos al catálogo central `js/traducciones.js`, traducidas a inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.
- Añadida prueba `design-editor-compact-layout` para comprobar los límites de altura, agrupación, paneles desplegables y cobertura de traducciones.
- PCP actualizado a **2.0.636** y MoldLab Core a **2.172.165**. Sin nuevas dependencias y sin cambios en las licencias.
- Pruebas dirigidas del editor 2D, productos/imágenes, operaciones vectoriales, sincronización de versiones, recursos de escritorio, Three.js, pipeline, NSIS, licencias y auditoría de paquete: PASS.
- Pendiente: validación visual dentro del EXE instalado en Windows; no se ha generado un instalador Electron en este entorno.

---

# PCP 2.0.635 — Corrección del validador de traducciones del modelador 3D

- Corregido el falso fallo de `test:modeling-studio`: la prueba buscaba un bloque `PCP 2.0.634` nuevo en `js/traducciones.js`, aunque las traducciones del modelador estaban correctamente registradas en su bloque funcional 2.0.633.
- La prueba ahora examina el catálogo central completo y valida la última definición de cada frase, manteniendo el requisito de siete traducciones adicionales para todas las etiquetas y mensajes.
- Reproducido el fallo antes del cambio (4/5 pruebas) y comprobado después (5/5); suite completa dirigida de modelado: 20/20 PASS.
- Revisada la cadena de compilación rápida tras reproducir el siguiente bloqueo: actualizados los validadores versionados de algoritmos heredados, editor de diseño, paletas, Bambu A1/cámara, prioridad de zonas y recursos de escritorio que seguían exigiendo versiones/cachés 2.0.633 o contratos de módulos ya movidos.
- Corregido el preflight `desktop-runtime-assets` para validar la resolución de recursos en `moldlab-assets-server.cjs`, que es el manejador compartido usado por Electron, en lugar de exigir que el resolvedor antiguo permaneciera en `main.cjs`.
- Verificación enfocada posterior: editor 2D, modelador 3D, operaciones Manifold, algoritmos raster, plegables, regresiones actuales de Workspace, Monitor, Bambu, versiones, pipeline, recursos Three.js, NSIS, licencias y auditoría de paquete: PASS.
- PCP actualizado a **2.0.635** y MoldLab Core a **2.172.164**; sincronizados manifiestos, lockfile, VERSION, BUILD_ID, Electron, Workspace, importaciones, cachés, CSS y scripts/pruebas Windows.
- No se eliminan etiquetas ni se añaden dependencias; las licencias GPL/MIT y la corrección de recursos Three.js se conservan.
- Pendiente: compilación/instalación real del EXE y verificación del árbol instalado en Windows.

---

# PCP 2.0.634 — Three.js runtime packaging fix

- Corregidos de raíz los 404 de Three.js causados por depender de un patrón `extraResources` dentro de la junction `node_modules` de Windows.
- Añadido staging físico `build/three-runtime/three` previo a electron-builder; copia el paquete completo y sus add-ons al directorio `resources/pcp-app/node_modules/three`.
- Extraído el manejador HTTP local para que se pruebe la misma implementación que utiliza Electron.
- El servidor verifica los recursos WebGL requeridos y falla con un mensaje explícito si el instalador está incompleto.
- Actualizadas las 82 referencias de caché antiguas de la página principal a `20261213-634`.
- Sin nuevas dependencias; GPL-3.0-only y avisos MIT/terceros conservados.

# PCP 2.0.633 — Ampliación del editor 2D y reparación de rutas Three.js

- Conectadas al controlador del editor 2D las operaciones de unión, resta e intersección de contornos cerrados mediante Manifold `CrossSection`, con validación de contornos y liberación de recursos WASM.
- Añadido desfase geométrico positivo/negativo con uniones redondeadas, en inglete o biseladas; espejo horizontal/vertical; simplificación de nodos; matrices cartesianas y radiales.
- Añadidas cuatro primitivas paramétricas (octógono, paralelogramo, cruz y doble flecha) y cuatro plantillas de producto (placa para puerta, marco para foto, etiqueta para cables y ficha de inventario), para un catálogo total de 12 plantillas.
- Incorporadas 32 cadenas adicionales del editor de productos y sus siete traducciones en `js/traducciones.js`, completando los ocho idiomas.
- Corregidos los 404 de Three.js en el modelador 3D: import map con rutas same-origin y montaje allowlist limitado a `node_modules/three`, sin exponer otros paquetes ni rutas externas.
- Limpieza: retirados cinco informes antiguos de 2.0.632 y 131 validadores huérfanos de empaquetado/compilación (778.573 bytes); se conservan licencias, avisos, pruebas funcionales y migraciones activas.
- PCP 2.0.633 / MoldLab Core 2.172.162. No se añaden dependencias externas ni se modifican las licencias.
- Pruebas: editor 2D 46/46; presets e importación de imagen 6/6; operaciones vectoriales 10/10 con Manifold WASM; algoritmos raster/zonas 42/42; Bambu A1 7/7; cámara 5/5; ruta Three.js, pipeline, NSIS, licencias y auditoría de paquete PASS.
- Pendiente: ejecutar el instalador Electron/NSIS real en Windows y comprobar los recursos cargados en el EXE instalado; la prueba de ruta es de contrato/servidor y empaquetado.

---

# PCP 2.0.632 — Corrección de validación de algoritmos heredados y compilación Windows

- Corregido el bloqueo de `test:inherited-algorithm-reimplementation`: el script de PCP 2.0.631 seguía invocando `independent-algorithm-reimplementation-v2.0.629.cjs`, que exigía claves de caché y versiones de 2.0.629.
- Añadido el validador específico `tests/independent-algorithm-reimplementation-v2.0.632.cjs`, que verifica la clave de caché activa y las versiones actuales de PCP/MoldLab Core.
- Hecha dinámica la comprobación de traducciones del modelador para que lea todos los bloques de idioma de la versión actual y no dependa de la etiqueta 2.0.631.
- Sincronizados PCP 2.0.632 / MoldLab Core 2.172.161, manifiestos, lockfile, `VERSION`, `BUILD_ID`, Electron, HTML, cachés, CSS del Monitor, scripts Windows y pruebas versionadas.
- Conservado el modelador 3D y el editor 2D existentes. No se han añadido dependencias externas ni se han cambiado licencias o avisos.
- Pruebas: algoritmos heredados 42/42 + validador PASS; modelado 20/20; editor 2D 46/46; productos/imágenes 6/6; Bambu A1 7/7; cámara 5/5; preflight de versiones, pipeline, NSIS, licencias y auditoría PASS.
- Pendiente: ejecutar el instalador Electron/NSIS real en Windows y comprobar `dist/win-unpacked` con el validador de licencias instaladas.

---

# PCP 2.0.631 — Suite visual de modelado 3D

- Añadida una vista de modelado 3D al Workspace con manipulador interactivo para mover, rotar y escalar en X/Y/Z.
- Incorporado inspector de posición XYZ (mm), rotación XYZ (grados) y dimensiones físicas X/Y/Z, con redimensionado independiente o proporcional y colocación sobre la cama.
- Añadidas primitivas paramétricas con medidas físicas por eje: caja, esfera/elipsoide, cilindro y cono elípticos y toroide.
- Añadidas plantillas paramétricas: llavero con agujero pasante, placa, engranaje simplificado, arandela, separador, bandeja/caja abierta y escuadra.
- Añadida importación STL, OBJ, 3MF, GLB y SVG con extrusión configurable de perfiles SVG.
- Conectadas operaciones de unión, resta, intersección y división por plano mediante el Manifold ya incluido.
- Añadidas matrices de copias X/Y/Z, exportación STL y guardado/reapertura de proyecto GLB.
- Traducidos todos los nuevos controles y estados en los ocho idiomas mediante `js/traducciones.js`.
- Añadidas pruebas de geometría, integración real Manifold, UI y traducciones: 20/20 PASS.
- PCP 2.0.631 / MoldLab Core 2.172.160. Sin nuevas dependencias npm.
- Pendiente: validación visual interactiva, ciclo GLB y compilación/instalación de Electron/NSIS en Windows.

---

# PCP 2.0.629 — Diseño 2D ampliado: plantillas e imágenes vectoriales

- PCP actualizado a **2.0.629** y MoldLab Core a **2.172.158**; sincronizados manifiestos, lockfile, VERSION, BUILD_ID, Electron, HTML, cachés, CSS y validadores Windows.
- Añadido un catálogo de plantillas originales para marcapáginas, llaveros redondos y rectangulares, placas de mascota, imanes de nevera, posavasos, etiquetas de plantas y etiquetas de equipaje.
- Añadida importación de imágenes PNG/JPEG/WebP/BMP/GIF desde el equipo, con reducción segura de resolución, paleta configurable de 2 a 8 colores y conversión a capas vectoriales editables por color mediante el vectorizador raster propio de MoldLab Core.
- Cada capa importada se conserva como geometría editable, seleccionable, movible, recoloreable, redimensionable y exportable a SVG para el paso de fabricación.
- Los perfiles de marcapáginas y llaveros incluyen agujeros pasantes con contornos compuestos y sentido de anillo opuesto para mantener el hueco en la geometría.
- Añadidas pruebas de plantillas, agujeros, exportación SVG, vectorización de imagen, proporción física y redimensionado.
- Incorporadas las nuevas etiquetas y mensajes a `js/traducciones.js` en español, inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.
- No se añaden dependencias externas ni se altera la licencia GPL-3.0-only ni los avisos de terceros.

# PCP 2.0.628 — MoldLab Core 2.172.157

- Corregida la clave cache-busting de la hoja de progreso del Monitor: el HTML cargaba CSS v2.0.627 con `?b=20261213-626`, lo que hacía fallar `monitor-refresh-progress-v2.0.500.cjs`.
- Actualizadas a `20261213-628` las claves de los recursos activos del Monitor, traducciones, puente Bambu y cámaras; añadida la hoja CSS versionada `app-33-monitor-refresh-animation-v2.0.628.css`.
- Sincronizados PCP 2.0.628 / MoldLab Core 2.172.157, cachés, manifests, lockfiles y validadores Windows.
- Corregidas las expectativas de los validadores de versión para las nuevas claves y referencias de distribución.
- No se modifica la lógica de impresoras ni se añaden diálogos, campos o textos visibles; `js/traducciones.js` permanece igual.

# Changelog

# PCP 2.0.627 — MoldLab Core 2.172.156

- Corregida la prueba `independent-algorithm-reimplementation`: comprobaba por error la clave de caché `2.0.625`, mientras que el módulo de producción ya utilizaba correctamente `2.0.626`.
- La prueba de esta versión valida la clave actual `2.0.627` tras la sincronización de cachés de producción. No se modifica la lógica geométrica ni el comportamiento de usuario.
- Versiones, manifests, lockfile, HTML, Electron, Workspace, cachés, CSS de Monitor y validadores Windows sincronizados.
- No se añaden textos visibles, diálogos ni campos; `js/traducciones.js` permanece sin cambios.

## PCP 2.0.626 — MoldLab Core 2.172.155

- Ampliado el editor de diseño 2D con selección múltiple por Mayús+clic y marco, movimiento conjunto, zoom anclado al cursor, desplazamiento de vista y ajuste a la mesa.
- Añadidas herramientas de alineación por bordes y centros, distribución horizontal/vertical, centrado X/Y, alineación al perímetro del área de trabajo y giro agrupado de 90°.
- La mesa de trabajo se puede configurar en milímetros; la malla ahora representa el paso de ajuste configurado y muestra coordenadas X/Y del cursor.
- Añadidas las formas Triángulo, Pentágono y Rombo con geometría nativa de MoldLab.
- Añadidas y verificadas las nuevas cadenas de interfaz en español, inglés, francés, alemán, italiano, polaco, árabe y chino simplificado mediante `js/traducciones.js`.
- Incorporadas pruebas de alineación, distribución, centrado, zoom, malla, coordenadas, primitivas y traducciones.
- No se añaden dependencias externas ni se altera la integración de exportación SVG hacia Termoformado.

## PCP 2.0.625 — MoldLab Core 2.172.154

- Corregida la distribución de la licencia MIT de Three.js: Electron Builder copia expresamente `node_modules/three/LICENSE` a `resources/pcp-app/node_modules/three/LICENSE`, además de los módulos runtime de Three.js.
- Endurecida la prueba de preflight para exigir la regla explícita de copia de ese archivo. La prueba posterior a la compilación sigue comprobando que la licencia existe dentro de `dist/win-unpacked`.
- No se modifica la aplicación, la geometría ni la interfaz; no se añaden textos visibles ni claves de traducción.
- La compilación Windows debe repetirse con esta versión para verificar el árbol instalado.

## PCP 2.0.624 — MoldLab Core 2.172.153

- Eliminada la tabla de nombres y valores de color SVG coincidente con la referencia; MoldLab utiliza `Color.NAMES` de Three.js 0.180.0, dependencia existente con aviso MIT.
- Reimplementado el aplanado de curvas Bézier SVG con subdivisión adaptativa de De Casteljau, acotada a 256 segmentos por curva.
- Añadidas regresiones para nombres de color CSS y ampliada la prueba de importación SVG para incluir el puente vectorial.
- Repetida la comparación AST frente al archivo externo de referencia: 287 módulos propios y 93 de referencia; cuatro coincidencias genéricas de 33–45 tokens, sin bloques de 48 tokens o más.
- Sin nuevos campos, diálogos ni textos visibles; se mantienen `js/traducciones.js`, los ocho idiomas y GPL-3.0-only.
- Pendientes de esta entrega: instalación limpia de dependencias, suite integral y compilación/instalación real del EXE Windows.

## PCP 2.0.623 — MoldLab Core 2.172.152

## PCP 2.0.623 — MoldLab Core 2.172.152

- Fixed the Step 2 hardware-preview regression test to inspect the manufacturing-axis resolver in `accessory-axis-resolution.mjs`, rather than searching for its implementation inside the compatibility facade `thermoform-accessory-placement.mjs`.
- Retained explicit checks that the facade re-exports the resolver and that hinge-axis selection precedes the neck fallback.
- Advanced PCP/Core versions, package lock, runtime cache keys, Monitor stylesheet cache key, Electron version and release validators.
- No new visible UI strings were introduced; `js/traducciones.js` remains unchanged.

# PCP 2.0.622 — MoldLab Core 2.172.151

- Corregido el test de flujo directo de herrajes: la fachada `thermoform-accessory-placement.mjs` se valida como fachada y el cálculo de `offsetOutMm` se verifica en `accessory-pointer-projection.mjs`.
- La resolución del eje de fabricación se verifica en `accessory-axis-resolution.mjs`.
- Eliminadas referencias de tests a la versión histórica fija de MoldLab Core `2.172.103`; ahora se comprueba la coherencia semántica entre manifiesto y lockfile.
- Sincronizados package.json, package-lock.json, VERSION, BUILD_ID, cachés de producción, CSS del Monitor y validadores Windows a PCP 2.0.622.
- No se añaden textos de interfaz ni nuevas claves de traducción. Se mantienen los ocho idiomas y GPL-3.0-only.

# PCP 2.0.621 — 2026-12-13

- Stabilized the portable Node test-name-pattern launcher by forcing the TAP reporter for child processes.
- Added regression assertions for names containing spaces and literal `|` characters.
- Synchronized PCP 2.0.621 / MoldLab Core 2.172.150 across manifests, lockfile, Electron metadata, runtime cache keys, stylesheet and Windows preflight scripts.
- Added current-release source-independence, licence-distribution, reference-rights and release audit notes.
- No new UI strings were introduced; `js/traducciones.js` is unchanged.
- Windows EXE compilation, full MoldLab suite and third-party licence checks against the installed package remain outstanding.

# PCP 2.0.620 — MoldLab Core 2.172.149

- Corrige la ejecución de filtros `--test-name-pattern` en Windows: los scripts npm pasan los patrones codificados en Base64 a `tests/run-test-name-pattern.cjs`, que invoca Node con `spawnSync` y sin shell; así los espacios y `|` no se interpretan como comandos o tuberías.
- Añade una prueba multiplataforma del lanzador con espacios y barra vertical literal y la incorpora a los preflight de compilación rápida y validación completa.
- Actualiza las pruebas antiguas de migración de alojamientos de herrajes para validar las API actuales de MoldLab Core y sus puentes de producción, en vez de exigir versiones o rutas retiradas.
- Sustituye la dependencia de la herramienta externa `unzip` en las pruebas de exportación por `moldlab-core/tests/zip-test-utils.mjs`, que comprueba directorio central, tamaños, DEFLATE y CRC-32 usando únicamente módulos nativos de Node.
- Mantiene la creación de ZIP/3MF de producción; estos cambios corrigen el entorno y las comprobaciones de prueba, sin cambiar el formato de exportación.
- Sin textos, campos ni diálogos nuevos en la interfaz; no requiere nuevas claves en `js/traducciones.js`. Se conservan GPL-3.0-only y los avisos de dependencias.

# PCP 2.0.618 — MoldLab Core 2.172.147

- Replaced external `unzip` calls in MoldLab export tests with a Node built-in ZIP reader/validator that checks the central directory, DEFLATE data, entry sizes and CRC-32.
- Added cross-platform tests for 3MF and manufacturing-delivery ZIP contents; the tests no longer require a Unix-only executable on Windows.
- Kept production archive creation unchanged; this release changes test tooling and release verification only.
- PCP and MoldLab versions, cache keys, version-pinned test scripts and Monitor stylesheet cache key advanced together.
- No new UI text, labels or dialogs; `js/traducciones.js` did not require additional keys.

# CHANGELOG

## PCP 2.0.617 — MoldLab Core 2.172.146

- Corrige la distribución de licencias: `moldlab-core/licenses/**/*` se copia ahora al paquete instalado junto con el código y vendor de MoldLab Core.
- Añade una prueba previa de configuración de recursos y otra de verificación del árbol instalado.
- El compilador rápido de Windows comprueba después de generar `win-unpacked` que están presentes las licencias Electron/Chromium y todas las licencias de dependencias incluidas.
- No se añaden dependencias de terceros ni cambian los módulos de runtime; se conserva GPL-3.0-only.

# CHANGELOG — PCP 2.0.616

## 2.0.616 — Reimplementación independiente de MoldLab

- PCP actualizado a **2.0.616** y MoldLab Core a **2.172.145**; sincronizados manifiestos, lockfile, `VERSION`, `BUILD_ID`, versión Electron, etiquetas HTML/Workspace, claves de caché, CSS de Monitor y validadores Windows.
- Añadido `interaction-primitives.mjs` para estado de presentación, controles, marcadores, material de lámina y previsualización del visor 3D.
- Añadido `palette-operations.mjs` para orden de colores, selección de familias y restauración de grupos de paleta.
- Añadido `design-editor-refresh.mjs` para publicación de cambios y refresco ordenado del editor 2D.
- Añadido `point-metrics.mjs` para distancia euclídea, distancia punto-segmento, punto medio y centro de límites 2D.
- Reestructurado el clasificador de contenido SVG no dibujable; normaliza nombres SVG antes de identificar clipPath, máscaras, degradados y foreignObject.
- Rehechos los pasos de transformación de taladros plegables, construcción de cajas desde límites y planificación de conectores por borde.
- Añadidas pruebas específicas de los nuevos módulos y de exclusión de definiciones SVG no dibujables.
- Incorporadas a `js/traducciones.js` las cuatro nuevas validaciones internas de editor/geometría en los ocho idiomas.
- Comparados 312 módulos de producción frente a 93 módulos fuente no-vendor de referencia con cadenas literales conservadas. Solo queda una secuencia exacta de 44 tokens, correspondiente a imports públicos de Three.js; no se detectan otros bloques exactos de 33 tokens o más.
- GPL-3.0-only permanece sin cambios. No se añaden dependencias externas.
- Informe: `MOLDLAB_SOURCE_INDEPENDENCE_2.0.616.md`; informe de entrega: `RELEASE_AUDIT_2.0.616.md`.
- Las pruebas dirigidas de paletas, editor, patrones, visor, geometría plegable, módulos avanzados y SVG se registran en el informe. La instalación real del EXE en Windows y la validación física siguen pendientes.

# PCP 2.0.615 — revisión de procedencia y reimplementación de MoldLab

- Actualizado PCP a **2.0.615** y MoldLab Core a **2.172.144**; sincronizados manifiestos, lockfile, `VERSION`, `BUILD_ID`, versión Electron, HTML/Workspace, importaciones con `?build=`, CSS del Monitor, comprobadores y preflight Windows.
- Rehechos los ajustes de laminador con registros/constructores propios; se conserva el contrato y el orden de los parámetros exportados.
- Reemplazado el registro SVG de unidades por `Map` y función de escala; añadidas pruebas para px, pt, pc, mm, cm, in y q, más fallback para unidad desconocida.
- Revisado el controlador de paletas: títulos de modos enlazados a claves de `js/traducciones.js`; no se añaden textos visibles ni claves nuevas.
- Unificado el cálculo de límites AABB de mallas y añadida validación estricta de buffers malformados/no finitos en la geometría plegable.
- Corregido el escáner de referencias de marca para excluir solo informes legales/de procedencia del escaneo textual; se siguen escaneando nombres de archivo y código runtime.
- Comparados **272 módulos** de producción PCP/MoldLab con **93 módulos** fuente no-vendor de referencia. Se inspeccionaron las 24 parejas superiores a 32 tokens: máximo 44; ninguna de 48 o más. Informe `MOLDLAB_SOURCE_INDEPENDENCE_2.0.615.md`.
- Suite principal: 147/147 archivos; 799 pruebas, 798 PASS, 1 SKIP, 0 FAIL. Suite avanzada 185/185, termoformado automático 23/23, puente 3MF 4/4 y grupo geometría plegable/malla/SVG 238/238 PASS. El runner agregado principal+automático+avanzado termina con 1.007 pruebas: 1.006 PASS, 1 SKIP y 0 FAIL.
- Se conservan GPL-3.0-only, los avisos de terceros y los ocho idiomas. No se añaden nuevos diálogos/campos/etiquetas.
- Pendiente: `npm ci` limpio y compilación/instalación EXE/NSIS en Windows, validación física de impresoras y revisión jurídica. Esta entrega no se declara lista para publicación pública.

# PCP 2.0.614 — auditoría y reimplementación de procedencia

- Actualizado PCP a **2.0.614** y MoldLab Core a **2.172.143**; sincronizadas las referencias de caché, versión Electron, exportador Core y preflight de Windows.
- Rehechos catálogos de parámetros de patrones, accesorios, rangos de editor, opciones de dirección y valores predeterminados de cuello.
- Reorganizado el flujo del controlador de paletas para separar validación, cola de solicitudes y actualización de mapas.
- Aisladas las transformaciones de coordenadas y visibilidad del editor 2D.
- Centralizado `cross3Into` en MoldLab Core y compartido entre visor y previsualizaciones para evitar duplicar cálculo de normales.
- Comparados 272 módulos de producción con 93 módulos fuente no-vendor de la referencia. Revisadas todas las 27 parejas con secuencia común superior a 32 tokens; máxima 44, ninguna de 48 o más.
- Informe: `MOLDLAB_SOURCE_INDEPENDENCE_2.0.614.md`; auditoría de entrega: `RELEASE_AUDIT_2.0.614.md`.
- Pruebas dirigidas: 81/81 combinadas, paletas 69/69, patrones 16/16, editor 23/23, visor 19/19, contratos declarativos 8/8. Versiones/pipeline/NSIS y Bambu A1 pasan.
- Suite principal completada en procesos aislados: 147/147 archivos, 799 pruebas (798 PASS, 1 SKIP, 0 FAIL); suite avanzada 185/185 PASS y flujo automático de termoformado 23/23 PASS. Puente de producción/descarga 3MF seleccionado: 4/4 PASS. Runner principal+automático+avanzado: 1.007 pruebas, 1.006 PASS, 1 SKIP, 0 FAIL.
- No se añaden textos visibles: `js/traducciones.js` mantiene los ocho idiomas sin nuevas claves.
- Licencia GPL-3.0-only sin cambios; avisos de terceros conservados.
- El EXE Windows no se ha compilado aquí. Esta entrega no se declara aprobada para publicación pública.

# PCP 2.0.600 — reimplementación adicional de procedencia

- Reorganizada la inicialización de estado del controlador de paletas y separado el flujo de carga de imagen de la aplicación de su clasificación inicial.
- Rehecho el encuadre inicial del visor y el ajuste de emisión de materiales; la transición de modo ya no conserva el bloque de control anterior.
- Rehecha la espera de renderizado y la confirmación del generador de patrones; el estado ocupado se pinta mediante `requestAnimationFrame` cuando está disponible.
- Sustituido el casco convexo monotónico por un barrido Graham con normalización de puntos colineales.
- Centralizado el producto vectorial 3D en `geometry/vector3.mjs` para que el visor WebGL, el análisis de desmoldeo y el planificador de fabricación consuman una única implementación MoldLab.
- Centralizada también la orientación geométrica 2D y la inclusión en triángulos en `geometry/orientation2d.mjs`; polígonos, planificador de placas y huellas cóncavas comparten esos predicados.
- Pruebas dirigidas de predicados 2D, polígonos y planificación de placas: 24/24 PASS.
- Separada la intersección rayo-segmento del cálculo de colocación de accesorios y reforzado el cierre del editor 2D.
- Corregida la exportación 3MF: ahora conserva los colores de canal reales en `filament_colour`, los grupos de piezas por placa y las transformaciones de colocación del plan de segmentación; el margen seguro del exportador coincide con el del planificador.
- Añadidos nombres a los objetos de ensamblaje en el modelo 3MF.
- Declarado Three.js 0.180.0 como dependencia de ejecución del visor y fijada su integridad en el lockfile.
- Actualizadas las rutas de prueba NSIS en los scripts PowerShell de compilación/validación a PCP 2.0.600; la prueba de sincronización ahora inspecciona todos los módulos de producción y ambos scripts Windows.
- Versión PCP 2.0.600; MoldLab Core 2.172.129.
- Suite dirigida ejecutada: paletas 49/49, editor 19/19, generador 16/16, visor 19/19, colocación de accesorios 6/6, envolvente de impresión 7/7. Los controles de sincronización, auditoría de paquete y recurso NSIS pasan.
- Suite global aún pendiente de finalización y EXE de Windows no compilado en este entorno.

# CHANGELOG — PCP 2.0.597

## 2.0.597 — Reimplementación de procedencia y validación

- Reestructurado `color-palette-controller.mjs`: lectura de imagen, etiquetado, caché de bases, agrupación, overrides, cálculo de bordes, vectorización SVG, previsualización, historial y serialización de proyecto.
- Sustituido `design-editor-shell.mjs` por un constructor DOM declarativo con controles accesibles y sin plantillas HTML heredadas.
- Reimplementado el runtime del visor 3D: escena, capas, planificador de render adaptativo, selección GPU, gestos, manipuladores, reflexión posterior, alturas y cálculo de distancias.
- Rehecha la interfaz del generador de patrones con definición de controles y estilos propios; conserva el contrato de parámetros y el traductor central.
- Reimplementados bloques adicionales de `raster-vectorizer.mjs`, `design-editor-controller.mjs` y `thermoform-config.mjs`; eliminada la configuración de termoformado no utilizada que coincidía con el árbol de referencia.
- Comparados 274 módulos de producción con los 95 módulos JavaScript del ZIP original. La comparación que conserva literales no detecta bloques compartidos de 200 tokens o más; las coincidencias restantes superiores a 100 tokens corresponden a valores/configuración de patrones, catálogo de accesorios y fragmentos cortos de utilidades.
- Verificados los dos binarios de terceros que coinciden byte a byte con la referencia: Manifold 3D y OpenType.js. Se mantienen sus licencias y avisos.
- Sin nuevos diálogos, campos ni etiquetas visibles: no se requieren nuevas claves de traducción. La prueba del generador valida sus frases contra el diccionario central de ocho idiomas.
- Incrementadas las versiones PCP a 2.0.597 y MoldLab Core a 2.172.126; sincronizados 286 recursos/rutas de build y caché.

**Validación:** suites dirigidas de paletas (49/49), editor 2D (19/19), visor 3D (19/19), generador de patrones (16/16) y serialización (14/14), además de validación de Termoformado, auditoría de paquete, independencia de Diseños plegables y sincronización de build: PASS.

**Pendiente:** la suite global `test:moldlab-core` no terminó dentro del límite de ejecución y la compilación/instalación real del EXE debe repetirse en Windows. Esta versión no se declara todavía lista para publicación pública.

---

# CHANGELOG — PCP 2.0.596

## 2.0.596 — Corrección del recurso NSIS y preflight de instalador

- Corregido el fallo de `electron-builder` causado por la referencia a `build/installer.nsh` cuando el archivo no estaba incluido en el ZIP.
- Añadido `build/installer.nsh` como include NSIS intencionalmente sin hooks propios: las opciones del instalador siguen centralizadas en `package.json`.
- Añadida la prueba `test:installer-nsis-resource` y ejecución obligatoria antes de compilar el EXE y durante la validación completa.
- Actualizadas las pruebas de auditoría de la entrega para que comparen versiones y claves de caché con los manifiestos actuales en vez de fijar 2.0.595.
- Actualizadas las claves de caché del código activo, CSS del Monitor, Electron y Workspace.
- Sin cambios de interfaz: no se añaden diálogos ni campos y no se requieren nuevas entradas de traducción.

# Changelog

## PCP 2.0.594 — Reimplementación amplia de catálogo, colocación, ensamblaje y sólidos de accesorios

- Separado el catálogo paramétrico de accesorios en módulos por familia: grapas, ganchos, salientes/pestañas, anillos y torres roscadas. `catalogue-components.mjs` mantiene la fachada pública estable.
- Separada la colocación perimetral en cálculo matemático de frontera, construcción de marco local, proyección del puntero y resolución del eje/sección. `thermoform-accessory-placement.mjs` conserva la API existente.
- Separado el ensamblaje de accesorios en elevación sobre la superficie y anotaciones de malla. `thermoform-accessory-assembly.mjs` continúa siendo la fachada compatible.
- Reorganizado `accessory-edge-solids.mjs` como fachada estable sobre módulos específicos para anillos, uniones fijas, uniones salientes, torres roscadas y primitivas compartidas.
- Conservadas las identidades de constructores públicos y las llamadas existentes desde Workspace, puente de producción y exportadores. Las familias no importan la fachada ni el puente de integración.
- La grapa PCP paramétrica C, los alojamientos D, las pinzas adaptativas y las torres M3 introducidas en entregas anteriores permanecen en la ruta activa; las dimensiones siguen derivándose del grosor real de la lámina/base y las bases frontal y trasera conservan sus cortes de anclaje correspondientes.
- Sincronizadas las claves `build=2.0.594` de los imports activos de Core/Workspace, el CSS del Monitor, HTML principal, iframe, Electron, scripts Windows, paquete y lockfile.
- Actualizadas pruebas de migración que todavía inspeccionaban implementaciones inline o rutas antiguas: ahora comprueban las fachadas públicas y los módulos responsables, sin eliminar los contratos funcionales.
- Añadidas pruebas de contrato para las familias de sólidos y los nuevos límites entre catálogo, colocación y ensamblaje.
- Sin diálogos, campos ni etiquetas visibles nuevos; `js/traducciones.js` no requiere cambios en esta entrega. No se añaden dependencias externas.

### Versiones y licencia
- PCP: 2.0.594
- MoldLab Core: 2.172.123
- Licencia: GPL-3.0-only, sin cambios.

### Validación de 2.0.594
- Contratos de catálogo, colocación y ensamblaje: 9/9.
- Geometría de borde, herrajes y colocación: 38/38; composición: 17/17; regiones con Manifold: 5/5; cortes: 2/2.
- Sólidos de accesorios por familia, ajuste proporcional, grapas U/C y torre hembra M3: 14/14.
- Regresiones actuales del Workspace: 62/62; WebGL: 9/9; visor y ciclo de vida: 19/19.
- Editor 2D/patrones, SVG y raster: suites específicas completadas correctamente; paletas/gestión de estado: 43/43.
- Serialización: 14/14; piel/topología: 8/8; geometría/perfiles de nivel: 10/10; rutas profesionales 3MF seleccionadas: 4/4.
- Fabricación: ajuste mecánico y herrajes/roscas: 40/40; exportación de accesorios: 17/17; interacción: 7/7; panel: 12/12; exportación nativa 3MF: 6/6; integridad de mallas: 7/7.
- Perfiles activos de Bambu Studio, Orca/Snapmaker, OrcaSlicer y Creality Print: pruebas dirigidas PASS, incluyendo proyecto Bambu de cuatro placas y rechazo de perfiles incompletos.
- Diseños plegables: 274/274; Compacto y cinemática: 11/11; auditoría de independencia de fuentes PASS.
- Monitor, sincronización Windows, auditoría de distribución, dependencias estáticas del instalador y recursos locales Electron: PASS.

### Pendiente de 2.0.594
- `npm run check:build-deps` no pasa en este entorno porque faltan `electron`, `electron-builder` y `ms`; no se ha generado ni ejecutado el EXE real de Windows.
- No se ha ejecutado la suite global completa de MoldLab Core.
- No se ha repetido la comparación integral de similitud con el ZIP de referencia ni se ha cerrado toda la revisión manual de procedencia.
- Las piezas mecánicas requieren probetas impresas para validar encaje, retención y fatiga.

## PCP 2.0.595 — Manufacturing assurance pipeline

- Added a shared, non-mutating mesh-buffer analysis layer for XYZ bounds, dimensions, Manifold-to-3MF buffers, triangle indices, 3MF coordinate precision and preview/export parity.
- Refactored thermoform mesh auditing and physical manufacturing preflight to consume the shared mesh utilities instead of maintaining separate buffer/bounds implementations.
- Added front/rear automatic-preview parity checks for vertex coordinates, vertex counts, triangle indices/order, normals, palette mapping, part identifiers and plate dimensions.
- Extracted project-region schema validation into a bounded domain module. It rejects duplicate/empty IDs, malformed contours/holes, non-finite/out-of-range coordinates and excessive region/contour collections before deep traversal.
- Reused the canonical polygon geometry functions in automatic manufacturing-integrity analysis for ring bounds, signed areas, containment and intersections.
- Float32 conversion now rejects finite Float64 coordinates that overflow the actual 3MF vertex-buffer format.
- Exported the new assurance utilities and project-region limits through MoldLab Core's public entry point.
- Added `test:mesh-manufacturing-assurance` and `test:manufacturing-assurance` aggregate scripts.
- Synchronized PCP 2.0.595, MoldLab Core 2.172.124, package/lock, Electron, Workspace, module cache keys and Monitor stylesheet/cache key.
- No new third-party dependencies and no new visible controls, fields or dialogs; `traducciones.js` did not require changes in this batch.


## PCP 2.0.605 — reimplementación de paletas, SVG y estación de matrices

- MoldLab Core sube a 2.172.134.
- Nueva caché de mapas etiquetados con política de recencia propia; retirada la caché local anterior del controlador.
- Petición SVG separada en un servicio Core inyectable, con cancelación y gestión central de errores/estado ocupado.
- Nueva medición geométrica de estación de matrices para el visor 3D.
- Reorganizados fusión de colores, regeneración de fuente y descarga SVG.
- Pruebas dirigidas focalizadas: 101/101 y 41/41 PASS en ejecuciones separadas. Suite global incompleta por límite de ejecución.
- Auditoría delta de seis módulos: máximo 44 tokens conservando literales; la auditoría global 2.0.605 sigue pendiente.
- Sin textos visibles nuevos; traducciones sin cambios. GPL-3.0-only conservada.


## PCP 2.0.605 — MoldLab Core 2.172.134

- Extraído el historial de paletas a un módulo de dominio propio para capturar y restaurar frames con reglas explícitas.
- Separada la serialización raster de proyectos del controlador de interfaz.
- Añadidas pruebas unitarias para snapshots, buffers copy-on-write y restauración de dimensiones.
- Auditoría delta: tres módulos semánticamente modificados comparados contra 93 fuentes originales; máximo literal-preservante de 35 tokens.
- Suite global excedió el límite de ejecución del entorno; no se declara completa.

## PCP 2.0.605 — corrección de validación de compilación Windows

- MoldLab Core: 2.172.134.
- Corregida la comprobación de la canalización Windows: el test obtiene el nombre del preflight NSIS desde `package.json` y verifica que exista y que ambos scripts PowerShell lo ejecuten.
- Actualizadas las versiones, claves de caché y recursos de compilación de la entrega.
- Sin cambios de interfaz; `js/traducciones.js` no requiere nuevas entradas.
- Licencia GPL-3.0-only preservada.

## PCP 2.0.605 — identidad estable de colores y procedencia de paletas

- MoldLab Core: 2.172.134.
- La identificación de muestras de color ahora devuelve un ID semántico estable independiente del idioma; las etiquetas visibles se mantienen y se traducen desde el catálogo central.
- Eliminada la correspondencia interna basada en nombres españoles dentro del controlador de paletas.
- Añadidas pruebas de identidad, etiquetas y cobertura de traducciones existentes.
- Sin nuevas etiquetas, campos ni diálogos; no se requieren nuevas entradas en `js/traducciones.js`.
- GPL-3.0-only preservada.


## PCP 2.0.605 — revisión de coincidencias y métrica RGB propia

- Revisadas manualmente las coincidencias literales de 16 tokens o más del informe 2.0.604. Los bloques largos examinados son configuraciones de parámetros (preajustes de patrones, metadatos de controles y descriptores de posición), no algoritmos.
- Los solapamientos menores de geometría son fórmulas matemáticas elementales y contratos de integración; no se han encontrado bloques ejecutables largos adicionales que justifiquen atribuirlos a lógica heredada.
- Centralizada la distancia RGB cuadrática en `moldlab-core/src/color/rgb-distance.mjs`, de autoría PCP, y migrados análisis raster, vectorización, conversión a molde y puente del editor raster.
- Añadidas pruebas del contrato numérico y de delegación de los cuatro consumidores.
- Sin cambios de interfaz ni nuevas cadenas; `js/traducciones.js` no requiere modificaciones.


## PCP 2.0.606 — reimplementación de algoritmos de zonas y raster

- MoldLab Core: `2.172.135`.
- Sustituido el cálculo heredado de propiedad de zonas mediante unión geométrica acumulativa por `priority-zone-partitioner.mjs`, que recorta candidatos inferiores con regiones de mayor prioridad.
- Sustituido el barrido chamfer de dos pasadas por la transformada euclídea exacta `raster-distance-transform.mjs`.
- Sustituido el filtro heredado de mayoría 3×3 por `raster-region-merger.mjs`, que fusiona componentes pequeños según la longitud de su frontera compartida.
- Pruebas: algoritmos 42/42; regresiones raster/paleta 66/66; zonas/laminado 22/22; integración de fabricación 3MF 4/4.
- Comparación global: 278 módulos PCP frente a 93 módulos fuente; tres coincidencias largas restantes inspeccionadas y clasificadas como datos declarativos, no algoritmos.
- Sin nuevos textos visibles ni cambios en `js/traducciones.js`; GPL-3.0-only preservada.
- La suite global sin filtros y la compilación/ejecución del EXE Windows siguen pendientes.

## PCP 2.0.607 — reimplementación de interfaz y revisión de coincidencias menores

- MoldLab Core: `2.172.136`.
- Sustituido el constructor imperativo de filas y grupos de paleta por descriptores de vista y un materializador DOM propio, conservando la API pública y las traducciones existentes.
- Extraído el proceso de carga de fuente del editor 2D a `font-resource-loader.mjs`, con comprobación HTTP, decodificación y recuperación segura ante errores.
- Se mantienen los reemplazos de algoritmos 2.0.606: particionado de zonas por prioridad, transformada euclídea exacta de distancia raster y fusión de componentes raster por frontera compartida.
- Revisión global: 279 módulos PCP / 93 módulos fuente; 44 pares de coincidencias literales desde 32 tokens. Los únicos tres bloques de 100 tokens o más son datos de configuración/rangos, no procedimientos.
- Retirado un helper de distancia vectorial sin uso de `mold-studio-080.mjs`; fórmulas geométricas 2D y Lab se conservan según su semántica.
- Pruebas dirigidas de editor, paletas, algoritmos, zonas, fabricación 3MF, pipeline Windows estático, NSIS y sincronización: PASS.
- `js/traducciones.js` sin cambios porque no se añadieron textos visibles; GPL-3.0-only preservada.
- Pendientes de publicación: suite global sin filtros, `npm ci`, EXE compilado/instalado/ejecutado en Windows y validación física de impresión.

## PCP 2.0.608 · Bambu Lab A1 LAN

- Añadida conexión directa de solo lectura para Bambu Lab A1 mediante MQTT sobre TLS en la red local.
- Añadida gestión del código de acceso LAN con cifrado de Electron `safeStorage`; nunca se guarda en `localStorage` ni se devuelve al renderer.
- Integrados estado de impresión, progreso, capas, temperaturas, tiempo transcurrido, AMS Lite y bobina externa en el Monitor de PCP.
- Identificadas las ranuras físicas AMS Lite por separado de las herramientas/canales del G-code; asociación de inventario por identidad física y compatibilidad real de material/color.
- El porcentaje restante de la bobina se muestra como porcentaje, sin convertirlo en gramos inventados.
- La A1 no descarga el G-code activo en este adaptador; se debe importar el G-code/3MF en PCP para obtener el consumo exacto en gramos.
- Añadidas traducciones de los nuevos campos, diálogos y mensajes en ocho idiomas.
- Añadidas pruebas de protocolo MQTT, normalización, integración del Monitor, almacenamiento seguro, empaquetado Electron y sincronización de versiones.

## PCP 2.0.609 — corrección del análisis raster

Se corrigieron cuatro referencias indefinidas `distance2` en `moldlab-core/src/automatic/image-analysis.mjs`, sustituyéndolas por la función compartida e importada `squaredRgbDistance`. Se añadió una prueba de regresión de asignación de paleta y limpieza de islas. No se añadieron textos de interfaz; el catálogo `js/traducciones.js` no requiere nuevas claves.

## PCP 2.0.609 — corrección de regresión en análisis raster

- Sustituidas las cuatro llamadas residuales a `distance2` por `squaredRgbDistance`, que ya estaba importada en el analizador raster.
- Añadida una prueba de regresión para asignación de paleta y regiones conectadas.
- Actualizadas las pruebas versionadas que aún esperaban claves de caché y Core 2.172.136/137.
- Verificadas las suites nativas, raster, zonas, paletas, editor 2D y Bambu A1.

## PCP 2.0.610 — Corrección del renderizado de filamentos en vivo

- Corregida la llamada a un helper `tr()` inexistente en `u1RenderLiveFilaments`; el renderizador utiliza su helper local `t()`.
- El helper local acepta ahora parámetros y delega en `PCP_I18N.format`, por lo que `Restante en la bobina: {percent}%` se traduce y sustituye correctamente.
- Añadidas pruebas ejecutables del renderizador para porcentajes presentes y ausentes y comprobación de ámbito de traducción.
- La prueba de regresión se integra en la validación del Monitor y en la compilación rápida de Windows.
- Sin nuevos textos de interfaz: se reutiliza la entrada de traducción ya existente.

## PCP 2.0.611 — cámara LAN nativa para Bambu Lab A1

- Corregido el enrutamiento del panel de cámaras: una impresora identificada como `bambu-lan`, protocolo `bambu-mqtts` o Bambu Lab A1 usa el transporte Bambu y no el detector automático de webcams Moonraker.
- Añadido `desktop/electron/bambu-camera-client.cjs`: autenticación de cámara LAN en paquete de 80 bytes sobre TLS TCP 6000 y decodificación de fotogramas JPEG con cabecera de 16 bytes, admitiendo paquetes TCP fragmentados y límites de tamaño.
- Añadido IPC Electron protegido que obtiene el código LAN desde la configuración cifrada con `safeStorage`; el código no se expone al renderer.
- Añadido el modo de cámara **Bambu Lab A1 (LAN)** al selector, conservando los transportes Moonraker/Snapmaker y Creality.
- Añadidas cinco entradas de traducción para el selector, ayuda, estado y error de cámara en los ocho idiomas.
- Añadidas pruebas de protocolo TLS/JPEG simulado, rechazo de IP pública, integración de renderer/IPC, sincronización de versiones, empaquetado Electron y pipeline Windows.
- La cámara real de la A1 queda pendiente de validación física; las pruebas locales usan un socket TLS simulado.

## PCP 2.0.613 — MoldLab Core 2.172.142

- Fixed stale PCP 2.0.610 assertions in the inherited independent-algorithm checks so they validate the current release and current cache key.
- Synchronized PCP version metadata across package manifests, lockfile, Electron runtime, HTML, MoldLab workspace, and production module cache keys.
- Added the versioned 2.0.613 Windows build, installer, release-audit, and integration preflight test entry points.
- Refreshed the Monitor stylesheet filename and cache key for this release.
- Preserved the GPL-3.0-only declarations and matching root/Core license files.
- No new user-facing strings were introduced; `js/traducciones.js` therefore required no new translation keys.

## PCP 2.0.613 — MoldLab Core 2.172.142

- Fixed the Monitor refresh-progress regression test: cache-key validation now accepts the current YYYYMMDD build date instead of hard-coding 20261211.
- Advanced package, Core, Electron, HTML, stylesheet, runtime cache keys and release preflight references to the current versions.
- No new user-facing strings or fields; `js/traducciones.js` remains unchanged. GPL-3.0-only retained.

# PCP 2.0.630 — Transformaciones paramétricas de malla 3D

- Añadido motor Core para mover, rotar y escalar mallas en X/Y/Z con unidades mm y grados.
- Añadida medición y redimensionado físico por dimensiones X/Y/Z, ajuste al plano Z=0, centrado y duplicación en matriz 3D.
- Añadidas 5 pruebas unitarias para transformaciones, dimensiones, duplicación y validación de escala.
- Actualizadas versiones PCP 2.0.630 / MoldLab Core 2.172.159 y traducciones en ocho idiomas.
- Pendiente conectar el motor al panel visual del inspector de mallas; no se declara compilación real de Windows.

# PCP 2.0.655 — MoldLab Core 2.172.184

- Monitor: se mueve la región amarilla de aviso a la parte superior del panel, antes del contenido desplazable. Los avisos persistentes ya no se borran tras un sondeo correcto; el texto envuelve líneas y no deja una franja vacía cuando no hay mensaje.
- Diseños plegables: se desactiva temporalmente la tarjeta de acceso y se muestra «En construcción». El Workspace del módulo no se instancia hasta que se reactive; se conserva su catálogo de traducciones.
- Editor 2D: la presentación se orienta a crear llaveros, marcapáginas, tarjetas, placas personalizadas y otros productos con plantillas o diseños propios.
- Ampliado el catálogo de plantillas editables con tarjeta de visita, tarjeta de felicitación, placa para mensaje, placa para buzón, placa de escritorio, tarjeta regalo, placa de identificación, llavero corazón, llavero con inicial y medalla/premio.
- Editor 2D: se mantienen SVG y se añaden exportaciones STL, 3MF y OBJ/MTL desde la geometría vectorial extruida usando el grosor definido para la pieza.
- Modelado 3D: se añaden exportaciones 3MF del objeto seleccionado y del conjunto completo; se conservan las mallas/objetos separados, unidades milimétricas y colores/materiales.
- Añadidas pruebas de estructura 3MF, referencias OBJ/MTL, geometría vacía/no finita, catálogo de plantillas, estado desactivado de Diseños plegables y persistencia/ubicación del aviso del Monitor.
- Actualizadas las traducciones nuevas en `js/traducciones.js` para los ocho idiomas. La prueba MoldLab detecta 2.046 entradas y 1.826 frases únicas; cero claves secundarias ausentes en el conjunto auditado.
- Versión PCP `2.0.655`, MoldLab Core `2.172.184`; se conservan GPL-3.0-only y avisos de dependencias.
- No se ha generado el EXE real ni se han comprobado las exportaciones mediante laminador/impresión física en este entorno.


# PCP 2.0.656 — MoldLab Core 2.172.185

- Corregido el catálogo de frases de Modelado 3D: ahora solicita explícitamente las etiquetas de exportación STL de pieza seleccionada y de todos los objetos.
- Completadas en `js/traducciones.js` las traducciones de exportación STL/3MF y los mensajes de estado 3MF para inglés, francés, alemán, italiano, polaco, árabe y chino simplificado.
- Actualizadas las versiones, claves de caché y recursos versionados para PCP 2.0.656 / MoldLab Core 2.172.185.
- Validación de Modelado 3D: 28/28 PASS. Internacionalización MoldLab: 3/3 PASS. Monitor U1 null-slot: 2/2 PASS. Exportaciones/UI PCP: 10/10 PASS. Sincronización de versiones: PASS. NSIS estático y auditoría de licencias empaquetadas: PASS.
- No se ha generado el instalador Windows desde este entorno; debe ejecutarse `COMPILAR_RAPIDO_WINDOWS.bat` en Windows para completar esa validación.

## PCP 2.0.667

- Añadido aviso hablado opcional al terminar una impresión, con nombre personalizado de impresora y operación/archivo.
- Utiliza la síntesis de voz del sistema mediante una voz local de Windows; no añade dependencias ni servicios externos.
- Añadidos control para activar/desactivar y botón «Probar voz» en las preferencias de avisos.
- Las frases habladas y controles nuevos están en `js/traducciones.js` para los ocho idiomas.
- La voz de finalización tiene control independiente del sonido y de la notificación de Windows, y evita repetir el anuncio de un mismo trabajo.


## PCP 2.0.670 — Corrección de colores en exportación nativa del Estudio de moldes

- Corregido el adaptador entre los perfiles activos del laminador y el exportador nativo: ahora se utiliza el color normalizado de `activeProfiles.filaments[].color`, generado por el resolvedor de PCP.
- Se conservan los campos `default_filament_colour`, `filament_colour`, variantes US/RGBA y otros colores del perfil como alternativas.
- Unificada la validación de temperaturas: los valores de primera capa se utilizan cuando la temperatura normal está vacía o es cero, igual que hace el resolvedor de perfiles.
- Añadida una regresión que reproduce el caso de presets con primer valor de color vacío/no válido y color normalizado disponible, además de temperatura principal cero y temperatura de primera capa válida.
- No se crean filamentos, colores ni perfiles ficticios.
- Actualizadas PCP a 2.0.670, MoldLab Core a 2.172.198 y las claves de caché.
- No hay nuevas cadenas de interfaz; `js/traducciones.js` mantiene los ocho idiomas sin nuevas claves.
- El EXE real y la prueba con los perfiles instalados del usuario quedan pendientes de ejecutar en Windows.

## PCP 2.0.671 — Corrección del exportador nativo del Estudio de moldes

- Corregido el adaptador de exportación para priorizar `activeProfiles.filaments[].color`, el color normalizado que PCP ya obtiene del preset activo; los campos sin procesar del perfil se conservan como alternativas.
- Unificada la validación de temperatura de boquilla y cama con el resolvedor de PCP: se buscan valores positivos normales y, cuando proceda, valores de primera capa.
- Añadida regresión que reproduce el traspaso real del resolvedor al exportador, incluyendo `record.color` normalizado, campos raw ausentes y temperaturas normales a cero.
- El test de exportación nativa del Estudio de moldes se ejecuta ahora tanto en `COMPILAR_RAPIDO_WINDOWS.ps1` como en `VALIDAR_VERSION_COMPLETA_WINDOWS.ps1`, antes de intentar generar el instalador.
- Sincronizados todos los metadatos de scripts en `package-lock.json` con `package.json`.
- Actualizadas PCP a `2.0.671`, MoldLab Core a `2.172.199` y las claves de caché.
- Tests dirigidos: exportador nativo 6/6; resolución explícita de perfiles 2/2; voz 9/9; traducciones 3/3; identidad de impresora en segundo plano 4/4; sincronización de versiones, auditoría de paquete, NSIS y licencias empaquetadas: PASS.
- No se añaden cadenas de interfaz. No se ha generado el EXE real ni se han podido probar los perfiles instalados en el PC del usuario.


# PCP 2.0.674 — MoldLab Core 2.172.202

- Corregido el falso aviso de bobinas sin precio en el registro contable del Monitor: el resolvedor de costes exigía `remaining > 0` incluso para una bobina que ya estaba seleccionada explícitamente y cuyo precio de compra y peso inicial eran válidos.
- El registro de gasto/pedido ahora valora una bobina explícitamente seleccionada aunque el inventario indique 0 g restantes. Se utiliza su precio de compra y peso inicial; el valor de stock no se altera.
- La excepción no permite autoasignar bobinas agotadas: las coincidencias automáticas siguen exigiendo existencias positivas. Una bobina realmente sin precio o peso inicial válido continúa marcada como incompleta; los pedidos no se habilitan con costes inventados.
- Añadida regresión con canales múltiples, bobinas seleccionadas por ID, precio europeo (`24,90 €`), stock cero, bobina sin precio y bloqueo de autoasignación agotada.
- El script `test:monitor-unpriced-spool-expense` incluye la nueva regresión y ya forma parte de las compilaciones rápida y completa de Windows.
- Versiones PCP `2.0.674`, MoldLab Core `2.172.202`, manifiestos, cachés y `package-lock.json` sincronizados. Sin nuevas dependencias ni nuevas cadenas de interfaz.

## Pruebas dirigidas 2.0.674

- Selección explícita de bobina con 0 g restantes: 1/1.
- No asignar automáticamente bobinas agotadas: 1/1.
- Bobina realmente sin precio continúa incompleta: 1/1.
- Integración del resolvedor de costes en el registro contable: 1/1.
- Pruebas de gasto personal sin precio y protección de pedidos: se ejecutan junto con la nueva regresión.

## Límites de validación 2.0.674

No se ha generado el EXE real ni se ha conectado este paquete a la base SQLite del PC del usuario. La corrección se ha comprobado con el registro del inventario y los casos de asignación simulados; la instalación y los datos reales deben verificarse ejecutando el instalador en Windows.


## PCP 2.0.675 — Monitor: conservar selección de bobina por índice

- Corregido el falso aviso de bobinas sin precio cuando el Monitor había guardado la selección del canal AMS mediante `spoolIndex`, pero el trabajo aún no tenía `spoolId` estable.
- El gasto personal valora esa bobina si material y color son compatibles y existen peso inicial y precio de compra válidos, aunque el saldo esté en cero.
- Se mantiene la protección: no se asignan automáticamente bobinas agotadas, no se modifica el stock y no se permiten deducciones negativas.
- Añadidas regresiones para selección indexada, compatibilidad de color/material, cuatro canales AMS y bobinas realmente sin precio.
- EXE real y validación con la SQLite del usuario pendientes de comprobar en Windows.

## PCP 2.0.681 — MoldLab Core 2.172.208
- Corregida la referencia obsoleta al test de sincronización de versiones en los scripts de compilación rápida y validación completa de Windows.
- Añadidas aserciones para impedir que ambos scripts vuelvan a invocar la prueba antigua.
- Incorporada la hoja CSS versionada del progreso de actualización del Monitor que estaba enlazada pero no empaquetada.
- Verificadas dependencias locales de Electron, pipeline, auditoría de paquete/licencias, lectura G-code 3MF de i7 y regresiones de bobinas.

## PCP 2.0.690 — Registro manual Bambu Lab A1 y coherencia de módulos versionados

- Corregido el bloqueo que impedía abrir los formularios de **Gasto personal** y **Venta / pedido** de la Bambu Lab A1 cuando la lectura automática del G-code todavía estaba pendiente.
- El gasto manual pendiente solicita el coste real de fabricación; la venta solicita por separado el coste real y el importe cobrado. No se inventan gramos ni precios.
- Los registros pendientes conservan la identidad de la tarea A1, incluso si la lectura automática ya había comenzado, y no descuentan inventario hasta validar el consumo real del G-code.
- Añadidas regresiones específicas para ambos formularios, asociación de trabajos, lecturas iniciadas previamente, protección de inventario y los ocho idiomas.
- Corregidas las claves de caché del controlador del editor 2D, Workspace y Core index que seguían identificadas como `2.0.689`; corregida también la clave del módulo `raster-distance-transform` y el número de versión visible en el pie de MoldLab.
- PCP queda en `2.0.690`; MoldLab Core se mantiene en `2.172.216`. Manifiestos, lockfile, `VERSION` y `BUILD_ID` continúan sincronizados.
- Validaciones dirigidas: registro manual A1 10/10; `test:design-editor-reimplementation` PASS; `test:inherited-algorithm-reimplementation` 42/42 más contrato estático PASS; Modelado 3D, menús profesionales, exportación nativa, Mold Studio, i18n, avisos, cámaras, G-code FTPS, Creality i7, sincronización Windows, NSIS estático y licencias empaquetadas PASS.
- La prueba extensa `test:moldlab-foldable` no terminó dentro del límite de ejecución de este entorno; no se marca como PASS. No se ha generado el EXE real: la compilación y prueba instalada deben completarse en Windows.


## PCP 2.0.691 — recuperación de rutas G-code (17-12-2026)

- Monitor Moonraker: el lector usa `virtual_sdcard.file_path` cuando el firmware lo publica y normaliza rutas relativas al root `gcodes`, prefijos `gcodes/` y rutas absolutas bajo ese root.
- Si Moonraker devuelve 404, consulta `server.files.list?root=gcodes` (índice recursivo) y reintenta solo si encuentra una coincidencia única por ruta o nombre. Si existen duplicados, no selecciona otro trabajo.
- Bambu Lab A1: la búsqueda FTPS incluye subcarpetas de la tarjeta SD con límites de profundidad, directorios y entradas. Se conserva la búsqueda prioritaria de `/cache` y `/`.
- Bambu Lab A1: permite asociar un nombre MQTT con sufijo `_plate_N` al proyecto base solo si existe una coincidencia única; no adivina entre proyectos.
- Se mantiene el registro manual de gasto/venta con G-code pendiente y el inventario no se descuenta hasta validar gramos.

## PCP 2.0.691 — recuperación del G-code de U1 y Bambu A1 (17-12-2026)

- **Monitor Moonraker/U1:** el lector usa `virtual_sdcard.file_path`, que contiene la ruta del archivo cargado, y deja `print_stats.filename` como alternativa cuando no existe la ruta virtual.
- Normaliza rutas relativas `gcodes/...` y rutas absolutas que pertenecen al root `gcodes`, evitando construir URLs que repiten la raíz o apuntan a otra carpeta.
- Ante un 404, consulta el índice recursivo `server.files.list?root=gcodes` y reintenta solo si el nombre identifica un archivo único. Si hay duplicados, no adivina ni lee una impresión distinta.
- **Bambu Lab A1:** la búsqueda FTPS del proyecto activo abarca `/cache`, raíz y subcarpetas de la tarjeta SD con límites de profundidad/directorios/entradas.
- La asociación de subtask MQTT con sufijo `_plate_N` solo se acepta si encuentra un proyecto base único; se conserva la comprobación de identidad antes y después de la descarga.
- Se conserva el registro manual corregido en 2.0.690: gasto personal y venta pueden abrirse mientras se lee el G-code; no se inventan gramos ni se descuenta inventario sin datos válidos.
- Sin cambios funcionales en MoldLab Core: permanece en `2.172.216`. PCP, `VERSION`, `BUILD_ID`, lockfile, recursos y claves de caché quedan en `2.0.691`.
- Pruebas dirigidas: Moonraker/Creality 16/16; registro manual A1 10/10; cámara Bambu 5/5; gastos sin precio 16/16; algoritmos MoldLab 42/42; Mold Studio 11/11; monitor, editor 2D, exportaciones, traducciones y validadores estáticos: PASS.
- No se ha generado un EXE real ni se han podido probar físicamente la U1 y la A1 desde este entorno.
