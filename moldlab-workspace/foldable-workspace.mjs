import {
  FOLDABLE_DEFAULTS,
  FOLDABLE_FIELDS,
  ACCORDION_FIELDS,
  COMPACT_TOWER_FIELDS,
  ANTENNA_TOWER_FIELDS,
  applyFoldablePreset,
  buildFoldableAssembly,
  buildFoldableCompactAssembly,
  buildFoldableAntennaAssembly,
  buildFoldableAccordionAssembly,
  createFoldableProjectJson,
  createFoldableStlKit,
  createFoldableCompactTowerStlKit,
  createFoldableCompactTower3MF,
  createFoldableAntennaTowerStlKit,
  createFoldableAntennaTower3MF,
  createFoldable3MF,
  createFoldablePrintLayout,
  createFoldableHingeCalibrationKit,
  createFoldableBayonetCalibrationKit,
  createFoldableApiladoBaseCalibrationKit,
  createFoldableBayonetWearTestKit,
  createFoldableCalibrationProfile,
  parseFoldableCalibrationProfile,
  compareFoldableCalibrationContext,
  applyFoldableCalibrationProfile,
  createFoldableMechanicalTestReport,
  parseFoldableMechanicalTestReport,
  parseFoldableMechanicalTestExport,
  fingerprintFoldableMechanicalTestReport,
  getFoldableMechanicalTestContext,
  filterFoldableMechanicalTestEntries,
  compareFoldableMechanicalTestReports,
  createFoldableMechanicalTestBatchExport,
  parseFoldableMechanicalTestBatchExport,
  summarizeFoldableMechanicalTestsByProfile,
  buildFoldableMechanicalTestMatrix,
  createFoldableKinematicPose,
  buildFoldableAssemblyGuide,
  createFoldableAssemblyStepTransforms,
  parseFoldableProject,
  resolveFoldableDimensions,
  validateFoldableOptions,
  normaliseFoldableOptions,
} from '../moldlab-core/src/foldable/index.mjs?build=2.1.0';
import { ThermoformWebGLViewer } from './thermoform-webgl-viewer.mjs?build=2.1.0';
import { loadManifoldRuntime } from '../moldlab-core/src/geometry/manifold-runtime.mjs?build=2.1.0';

export const FOLDABLE_WORKSPACE_PHRASES = Object.freeze([
  'Diseños plegables', 'Configuración plegable', 'RECONSTRUCCIÓN DE CAJONES', 'Reconstrucción del organizador: cajones abiertos articulados, seis cajones fijos en la base, tubos telescópicos y tapa integral.', 'Abrir módulo de cajones', 'Motor propio MoldLab Core · Fase 18', 'La fase 18 alinea los seis cajones de cada piso con los ejes de 0°, 60°, 120°, 180°, 240° y 300°; las divisiones de la base quedan a mitad de esos ejes. La altura total y la altura extendida se calculan según el tamaño y el número de pisos seleccionados.', 'El 3MF incluye cada componente como objeto independiente, varias placas cuando hacen falta y los perfiles reales de máquina, proceso y filamento del laminador seleccionado.', 'Exportar proyecto 3MF', 'Proyecto 3MF generado correctamente.', 'No se pudo generar el proyecto 3MF.', 'Comprobar perfiles de impresión', 'Leyendo los perfiles del laminador seleccionado…', 'Perfiles completos listos · Máquina: {machine} · Proceso: {process} · Filamentos: {filaments}', 'El puente de escritorio del laminador no está disponible. Se podrá exportar el 3MF sin perfiles reales.', 'No se exportará un 3MF genérico sin parámetros de impresión. Comprueba que la máquina, el proceso y los filamentos están guardados en el laminador.', 'El perfil detectado no coincide con el laminador seleccionado.', 'No se encontraron perfiles completos. Faltan ajustes de máquina, proceso o filamentos.', 'Los perfiles reales de máquina, proceso y filamentos se leen del laminador seleccionado y se guardan dentro del 3MF. Si el puente de escritorio no está disponible, la exportación se indicará como genérica.',
  'Volver al espacio', 'PARÁMETROS DEL DISEÑO', 'Nombre del diseño', 'Modelo', 'Apilado', 'Número de cajones por piso', 'Profundidad de los cajones fijos de la base', 'Altura máxima de la pared interior de la base', 'Ángulo de entrada de los separadores de la base', 'Ángulo de apertura de la pared exterior de la base', 'Ancho de los apoyos interiores de la base', 'Espesor de las paredes de los cajones',
  'Tamaño inicial', 'Pequeño', 'Mediano', 'Grande', 'Personalizado', 'Material', 'Normal', 'Eco',
  'Modo de edición', 'Sencillo', 'Avanzado', 'Incluir tapa y asa', 'Generar geometría', 'Regenerar diseño',
  'VISTA 3D', 'Vista que se muestra', 'Conjunto montado', 'Distribución para imprimir', 'Placa de impresión', 'Placa {index} · {count} piezas',
  'Arrastra para girar · rueda para acercar · botón derecho para desplazar.', 'RESUMEN DE FABRICACIÓN',
  'Piezas', 'Cajones', 'Cajones articulados', 'Cajones fijos de base', 'Pisos', 'Bisagras', 'Pasadores', 'Altura total', 'Diámetro exterior estimado', 'Triángulos',
  'Avisos de fabricación', 'No hay avisos de fabricación.', 'Exportar kit STL ZIP', 'Guardar proyecto JSON',
  'Abrir proyecto JSON', 'El proyecto se ha generado con MoldLab Core.', 'Generando geometría plegable…',
  'Geometría generada correctamente.', 'No se pudo generar la geometría plegable.', 'Se retira primero la tapa desmontable con pestillo lateral y después se elevan los pisos telescópicos. El giro de bloqueo sigue pendiente.', 'El cajón no tiene espacio suficiente para sus paredes y fondo.', 'No hay un diseño generado para exportar.',
  'Se debe indicar al menos una holgura de prueba, entre 0,1 y 1,5 mm.',
  'Exportar kit de ensayo cíclico de bayoneta', 'Kit de ensayo cíclico generado correctamente.', 'No se pudo generar el kit de ensayo cíclico.', 'El kit de ensayo cíclico solo está disponible para el modelo Apilado.', 'El kit reproduce las uniones telescópicas reales con la holgura configurada en el proyecto. Incluye probetas cortas, puntos de inspección de 0 a 500 ciclos y una hoja CSV para anotar medidas observadas. No predice vida útil ni certifica resistencia.',
  'Kit STL generado correctamente.', 'Exportar probeta de calibración de bisagra', 'Probeta de calibración generada correctamente.', 'Exportar probetas de ajuste telescópico', 'Probetas de ajuste telescópico generadas correctamente.', 'Exportar probetas de unión de base y pie telescópico', 'Probetas de unión de base y pie generadas correctamente.', 'No se pudieron generar las probetas de unión de base y pie.', 'Las probetas verifican el alojamiento en D de la varilla central y la entrada del pie hexagonal del primer tubo sobre el soporte de la base. Incluyen cinco holguras para cada unión y usan las cotas reales del proyecto Apilado.', 'No se pudieron generar las probetas de ajuste telescópico.', 'Las probetas reproducen las ranuras en L y los pasadores de cada unión telescópica. Incluyen cinco holguras alternativas y un recorrido corto de 6 mm para comprobar deslizamiento, giro y asiento antes de imprimir la torre completa.', 'No se pudo generar la probeta de calibración.', 'Antes de generar la probeta, comprueba los perfiles de impresión. MoldLab guardará la boquilla, la altura de capa y las temperaturas disponibles, además de la impresora y el filamento. Imprime la probeta con el mismo perfil que utilizarás en el mecanismo. Los casquillos reproducen la orientación horizontal de las bisagras reales.', 'Holgura radial', 'Proyecto 3MF generado correctamente.', 'No se pudo generar el proyecto 3MF.', 'Proyecto JSON guardado.', 'Proyecto JSON cargado.', 'El archivo no es un proyecto plegable compatible de MoldLab.',
  'Guardar en SQLite', 'BIBLIOTECA', 'Última modificación', 'Guardado en SQLite', 'Mis diseños plegables guardados', 'Todavía no hay diseños plegables guardados. Guarda un proyecto para que aparezca aquí.', 'Actualizar trabajos', 'Cargar diseño', 'Diseño guardado en SQLite.', 'No se ha podido guardar el diseño.', 'No se han podido consultar los diseños guardados.', 'Cargando diseños guardados…', 'El diseño guardado no es compatible o está incompleto.', 'No se ha podido cargar el diseño.', 'El puente SQLite de MoldLab no está disponible.', 'La solicitud al almacén SQLite ha agotado el tiempo de espera.', 'El almacén SQLite ha rechazado la operación.', 'Tus diseños plegables se guardan en la base SQLite local de PCP, se incluyen en las copias de seguridad y no se suben a Internet.',
  'WebGL2 no está disponible en este equipo. Puedes generar y exportar el proyecto, pero no ver la vista 3D.',
  'La vista 3D se ha actualizado.', 'Distribución orientativa: revisa las piezas marcadas y el laminado antes de imprimir.',
  'Opciones avanzadas', 'El 3MF incluye cada componente como objeto independiente, varias placas cuando hacen falta y los perfiles reales de máquina, proceso y filamento del laminador seleccionado.', 'Exportar proyecto 3MF', 'Proyecto 3MF generado correctamente.', 'No se pudo generar el proyecto 3MF.', 'Comprobar perfiles de impresión', 'Leyendo los perfiles del laminador seleccionado…', 'Perfiles completos listos · Máquina: {machine} · Proceso: {process} · Filamentos: {filaments}', 'El puente de escritorio del laminador no está disponible. Se podrá exportar el 3MF sin perfiles reales.', 'No se exportará un 3MF genérico sin parámetros de impresión. Comprueba que la máquina, el proceso y los filamentos están guardados en el laminador.', 'El perfil detectado no coincide con el laminador seleccionado.', 'No se encontraron perfiles completos. Faltan ajustes de máquina, proceso o filamentos.', 'Los perfiles reales de máquina, proceso y filamentos se leen del laminador seleccionado y se guardan dentro del 3MF. Si el puente de escritorio no está disponible, la exportación se indicará como genérica.',
  'La vista previa muestra cajones abiertos reales y mueve cada cajón completo alrededor de su bisagra. Cada cajón tiene fondo, pared interior, pared exterior y dos laterales; la parte superior queda abierta para guardar objetos. La base incorpora seis cajones fijos y la tapa es una pieza integral. Se exporta la misma geometría que aparece en el visor.',
  'AJUSTE MECÁNICO', 'Resultados de calibración guardados', 'Registra la muestra que mejor funcionó después de imprimir la probeta. La holgura medida y las condiciones de impresión se guardarán en SQLite para reutilizarlas con perfiles equivalentes.', 'Muestra que ha funcionado mejor', 'Genera primero la probeta de calibración', 'Impresora', 'Material / filamento', 'Guardar calibración', 'Guardar resultado de calibración', 'Calibración guardada en SQLite.', 'No se ha podido guardar la calibración.', 'No hay calibraciones guardadas. Imprime una probeta y registra el resultado.', 'Calibraciones guardadas', 'Aplicar al diseño', 'Calibración aplicada. Regenera la geometría y guarda el proyecto para conservar el ajuste.', 'No se ha podido aplicar la calibración.', 'El perfil de calibración guardado no es válido.', 'Muestra {index} · {clearance} mm radial · agujero {bore} mm', 'Holgura radial aplicada: {clearance} mm', 'Impresora sin especificar', 'Material sin especificar', 'Selecciona la muestra que ha funcionado mejor.', 'Ej. Snapmaker U1', 'Ej. PLA / PETG', 'Holgura radial', 'Perfil de máquina', 'Perfil de proceso', 'Boquilla', 'Altura de capa', 'Temperatura de boquilla', 'Temperatura de cama', 'La calibración guardada se obtuvo con condiciones de impresión diferentes ({details}). ¿Quieres aplicarla de todos modos?', 'No se puede comprobar que la calibración guardada corresponda al perfil activo. ¿Quieres aplicarla igualmente?', 'Calibración no aplicada porque se canceló la confirmación.',
  'Cómo funciona el mecanismo',
  '1. Abrir: se retira la tapa desmontable con pestillo lateral y se elevan los pisos telescópicos. Los cajones permanecen cerrados.',
  '2. Trabar girando: cuando la torre llegue arriba, pulsa este botón. Los pasadores recorren las ranuras en L, giran 90° y bajan 2,4 mm hasta su asiento.',
  '3. Destrabar: primero se libera el asiento y los pasadores giran en sentido contrario.',
  '4. Cerrar: los pisos bajan en orden inverso y la tapa con pestillo lateral vuelve a su posición.',
  'La torre debe estar completamente levantada antes de trabarla. Pulsa Abrir y espera a que termine la elevación.',
  'Animar plegado y desplegado', 'Pausar animación', 'Reiniciar movimiento', 'Vista plegada', 'Vista desplegada', 'Movimiento mecánico de vista previa', 'La vista mecánica se ha actualizado desde MoldLab Core.',
  'Despiece y montaje', 'Vista explosionada', 'Guía de montaje', 'Paso anterior', 'Paso siguiente', 'Animar montaje', 'Pausar montaje', 'Volver al conjunto montado', 'Paso {current} de {total}', 'Componentes de este paso', 'Este paso no contiene componentes fabricables.', 'Vista explosionada: los desplazamientos son solo de visualización; no cambian la posición de fabricación.',
  'Preparar la base', 'Coloca la base integral sobre una superficie plana. Los seis alojamientos inferiores, el pedestal y el tubo fijo forman una sola pieza fabricable.', 'Introducir la varilla central', 'Introduce la varilla por el eje central y asienta su cabeza con cara en D en el alojamiento de la base. Comprueba que el taladro transversal queda orientado hacia el cierre superior.',
  'Montar el tubo y la corona del piso {floor}', 'Desliza el tubo telescópico {floor} sobre la etapa inferior. Presenta la corona hexagonal en su asiento y alinea los soportes de bisagra antes de continuar.', 'Colocar los pasadores de bayoneta {floor}', 'Introduce el par de pasadores opuestos en los alojamientos de esta unión. Comprueba que recorren las ranuras en L sin forzar y que alcanzan sus topes.',
  'Fijar los soportes de bisagra del piso {floor}', 'Coloca los soportes sobre las posiciones previstas de la corona. Alinea sus taladros de modo que cada eje de bisagra quede libre.', 'Montar los cajones del piso {floor}', 'Presenta cada cajón entre las hojas de su soporte con la disposición hoja–anclaje–hoja. Introduce el pasador por el eje y coloca la arandela retenedora. Comprueba el giro individual.',
  'Montar la tapa y el asa', 'Asienta la tapa sobre la última etapa telescópica, alinea los orificios y coloca sus pasadores laterales. Monta el asa con sus pasadores de bisagra y, al final, encaja el cierre desmontable.',
  'Insertar el tubo telescópico {floor}', 'Introduce el tubo dentro de la etapa anterior manteniendo alineados los pies hexagonales y la holgura de deslizamiento.', 'Instalar los pasadores de bloqueo {floor}', 'Coloca los dos pasadores opuestos y comprueba su recorrido por las ranuras en L y el asiento final.', 'Montar la perilla superior', 'Encaja la perilla sobre el último tubo y pasa el pasador transversal por los taladros alineados.',
  'Insertar el tubo interior {floor}', 'Introduce el tubo interior dentro de la camisa anterior. Comprueba que se desliza sin atascarse y que las ranuras quedan orientadas con sus pasadores.', 'Montar el cabezal superior', 'Presenta la perilla sobre el tubo más estrecho, alinea los taladros y coloca el pasador transversal.', 'Colocar los componentes restantes', 'Consulta los nombres de las piezas de este paso y preséntalas en sus alojamientos correspondientes. Si una unión no coincide, detén el montaje y revisa la versión del proyecto.',
  'Diámetro exterior objetivo', 'Número de pisos', 'Número de cajones por piso', 'Altura de cada piso',
  'Tapa desmontable con pestillo lateral', 'Compacto', 'Altura del tubo fijo', 'Altura del apoyo hexagonal', 'Desplazamiento axial del pasador', 'Holgura tangencial de la ranura', 'Profundidad de la ranura', 'Caída adicional del asiento', 'Lado de la base', 'Diámetro del taladro del pasador', 'Diámetro de la perilla', 'Espesor de la perilla', 'Longitud del casquillo', 'Carrera telescópica por tubo',
  'Compacto utiliza únicamente un núcleo telescópico: no incluye cajones, pétalos, coronas, tapa ni asa.', 'La torre Compacto se eleva por etapas empezando por el tubo superior. Después puedes girar los pasadores para bloquear cada unión.', 'Compacto no utiliza la probeta de bisagras de Apilado.', 'Compacto requiere perfiles completos de máquina, proceso y filamento para generar un 3MF.', 'Torre telescópica', 'Tubos telescópicos', 'Pasadores de bloqueo', 'Altura recogida', 'Altura extendida', 'Carrera total', 'Diámetro exterior del tubo fijo', 'La exportación de Compacto necesita una torre generada en MoldLab Core.',
  'NÚCLEO TELESCÓPICO', 'PARÁMETROS DEL NÚCLEO', 'Compacto: Abrir eleva los tubos telescópicos por etapas, empezando por el tubo superior.', 'Compacto: Trabar girando solo se permite cuando todos los tubos han completado su recorrido; los pasadores giran y descienden hasta sus asientos.', 'Compacto: Destrabar libera primero los asientos y devuelve los pasadores a la entrada de las ranuras.', 'Compacto: Cerrar recoge los tubos en orden inverso hasta la posición inicial.', 'La torre Compacto se está elevando por etapas desde el tubo superior.', 'La torre Compacto se está recogiendo en orden inverso.', 'Compacto no se exportará a 3MF sin perfiles completos de máquina, proceso y filamento.', 'El modelo ha cambiado. Genera la geometría para actualizar la vista y las exportaciones.',
  'Ángulo de apertura', 'Apertura de los cajones', 'Extensión telescópica de la torre', 'Espesor de las paredes de los cajones', 'Grosor de la base',
  'Holgura radial de bisagras', 'Diámetro del pasador', 'Espesor de tubos centrales', 'Holgura entre tubos', 'Altura del asa', 'Ancho útil de la cama', 'Profundidad útil de la cama', 'Laminador de destino', 'Snapmaker Orca', 'OrcaSlicer', 'Bambu Studio', 'Creality Print', 'Automático',
  'El diámetro desplegado estimado supera el ancho útil de la cama.',
  'El diámetro desplegado estimado ({diameter} mm) supera el ancho útil de cama ({bed} mm).',
  'El campo {field} debe estar entre {min} y {max}{unit}.', 'El pasador es demasiado grueso para la altura disponible de la bisagra.',
  'Las paredes de los cajones tienen menos de 1 mm de espesor; revisa el material y el número de perímetros.',
  'La pieza supera el ancho de cama.', 'No queda espacio en esta cama; exporta la pieza en una placa aparte.',
  'La pieza supera las dimensiones útiles de la cama.', 'La pieza cabe individualmente, pero no queda espacio en esta placa; se debe colocar en otra placa.', 'La pieza supera las dimensiones útiles de la cama incluso girada 90°.', 'La pieza no pudo asignarse a una placa por un error de distribución; vuelve a generar la distribución.',
  '{part}: La pieza supera el ancho de cama.', '{part}: No queda espacio en esta cama; exporta la pieza en una placa aparte.',
  'Hay piezas que necesitan una placa adicional.',
  'El proyecto está modificado. Regenera la geometría antes de exportar.', 'Selecciona un archivo JSON de MoldLab Foldable.',
  'Historial de pruebas mecánicas', 'Registra lo que has comprobado en el conjunto impreso. Cada informe queda vinculado a una calibración y conserva sus parámetros de origen.', 'Calibración relacionada', 'Selecciona una calibración guardada', 'Movimiento de la articulación', 'Giro libre', 'Giro con resistencia', 'Bloqueado', 'Retención del pasador', 'Firme', 'Floja', 'No retiene', 'Holgura radial medida (mm)', 'Ciclos de apertura/cierre probados', 'Desgaste observado', 'Sin desgaste visible', 'Leve', 'Moderado', 'Severo', 'Valoración manual', 'Apto según comprobación manual', 'Requiere ajuste', 'No apto', 'Fecha de prueba', 'Observaciones', 'Guardar informe mecánico', 'El informe se ha guardado en SQLite.', 'No se ha podido guardar el informe mecánico.', 'Todavía no hay pruebas mecánicas registradas.', 'Ver informe', 'Ocultar informe', 'Informe mecánico', 'Calibración de origen', 'Muestra utilizada', 'Resultado del giro', 'Retención', 'Holgura radial medida', 'Ciclos registrados', 'Desgaste', 'Valoración manual', 'No se ha podido cargar el informe.', 'Este registro conserva observaciones introducidas por el usuario. No certifica resistencia, carga máxima ni vida útil.', 'No se ha seleccionado una calibración válida para esta prueba.', 'Introduzca una fecha de prueba válida.', 'VERIFICACIÓN MECÁNICA', 'Selecciona un resultado', 'Selecciona una valoración', 'Protocolo de ensayo', 'Condición de montaje', 'Montaje final', 'Fijado en soporte de ensayo', 'Sujeto manualmente', 'Otro montaje', 'Descripción del soporte', 'Carga aplicada (N)', 'Dirección de carga', 'Sin carga aplicada', 'Axial', 'Radial', 'Tangencial', 'Método de ciclos', 'Manual', 'Lento y controlado', 'Continuo', 'No se han probado ciclos', 'No registrado', 'Exportar informe JSON', 'Informe mecánico exportado.', 'No se ha podido exportar el informe mecánico.', 'Carga aplicada', 'Condición de montaje', 'Soporte de ensayo', 'Dirección', 'Método de ciclos',
  'Importar informe mecánico', 'Importa un JSON exportado por MoldLab. Los duplicados se detectan y no se vuelven a guardar.', 'Archivo de informe JSON', 'Importar informe', 'Filtrar historial', 'Todos', 'Perfil de impresión', 'Calibración', 'Limpiar filtros', 'Comparar dos informes', 'Primer informe', 'Segundo informe', 'Selecciona un informe', 'Comparar informes', 'Comparación descriptiva', 'Dato', 'Comparación descriptiva de datos registrados. Las diferencias no demuestran causalidad, resistencia ni vida útil.', 'Comparación descriptiva generada.', 'Mismo contexto de impresión y calibración.', 'Los contextos de impresión o calibración son distintos; compara con cautela.', 'Hay datos de contexto sin registrar; la comparación no puede considerarse equivalente.', 'No se han seleccionado dos informes diferentes.', 'Holgura diametral de calibración (mm)', 'Selecciona un archivo JSON de informe mecánico.', 'El archivo supera el tamaño máximo permitido de 2 MB.', 'El informe JSON no es compatible o está incompleto.', 'Este informe ya está guardado. No se ha creado un duplicado.', 'Informe mecánico importado en SQLite.', 'No se ha podido importar el informe mecánico.', 'No hay informes que coincidan con los filtros.', 'No registrado', 'Diferente', 'Igual', 'No se ha podido comparar los informes.', 'Registro importado', 'Contexto de fabricación', 'Observaciones registradas',
  'Importar conjunto JSON', 'Exportar conjunto JSON', 'Seleccionar uno o varios informes JSON de MoldLab.', 'Importa informes individuales o un conjunto exportado por MoldLab. Se omiten duplicados y se informa de los archivos no válidos.', 'No hay informes mecánicos para exportar.', 'Conjunto de informes exportado.', 'No se ha podido exportar el conjunto de informes.', 'Selecciona al menos un archivo JSON.', 'Límite de 50 archivos por importación.', 'El conjunto supera el tamaño máximo permitido de 20 MB.', 'Importación finalizada: {imported} importados, {duplicates} duplicados, {failed} archivos con errores.', 'Resumen por configuración de impresión', 'Matriz de protocolos registrados', 'Resumen descriptivo; los valores agregados no certifican resistencia ni vida útil.', 'Configuración', 'Informes', 'Calibraciones', 'Ciclos min. / máx.', 'Holgura medida min. / media / máx. (mm)', 'Valoraciones', 'Protocolos distintos', 'Montaje', 'Soporte', 'Carga', 'Método', 'Ensayos', 'Rango de ciclos', 'Primera prueba', 'Última prueba', 'No hay informes para resumir.', 'No hay protocolos registrados para construir la matriz.', 'No se han medido holguras radiales.', 'La matriz refleja únicamente protocolos realmente registrados; no propone cargas ni declara resultados aptos.', 'Informe por lotes', 'Archivo de conjunto JSON', 'Exportar todos los informes guardados', 'No se pudo leer uno de los archivos.', 'Informe de conjunto importado en SQLite.', 'No se pudo importar el conjunto de informes.',
  'Selección de informes', 'Seleccionar para exportar', 'Seleccionar informes visibles', 'Limpiar selección', 'Exportar selección JSON', 'Generar informe HTML', 'Informes seleccionados: {count}', 'No hay informes seleccionados para exportar.', 'No hay informes que mostrar en el informe.', 'Informe mecánico de MoldLab', 'Generado el', 'Resumen de fabricación', 'Matriz de protocolos', 'Detalle de informes', 'Nombre del informe', 'Fecha de prueba', 'Impresora', 'Material', 'Perfil', 'Ciclos', 'Holgura radial medida', 'Movimiento', 'Retención del pasador', 'Desgaste', 'Valoración', 'Protocolo', 'El informe HTML se ha generado. Ábrelo en el navegador y usa Imprimir para guardarlo como PDF.', 'No se ha podido generar el informe HTML.', 'Exportación de selección completada.', 'No se ha podido exportar la selección.', 'Este documento es descriptivo y reproduce únicamente datos registrados; no certifica resistencia, carga máxima ni vida útil.', 'El conjunto seleccionado supera el tamaño máximo permitido de 20 MB.', 'Selecciona los registros del historial que quieres incluir. El informe HTML se puede imprimir o guardar como PDF desde el navegador.',
  'Antena', 'PARÁMETROS DE ANTENA', 'Diámetro exterior del tubo interior más estrecho', 'Altura del tubo fijo exterior', 'Altura del cabezal hexagonal superior', 'Grosor de la placa de base',
  'Antena utiliza un tubo fijo exterior y tubos interiores telescópicos; cada piso se aloja dentro del anterior y se bloquea con pasadores y ranuras en L.',
  'Antena: Abrir eleva primero el tubo interior más estrecho y continúa hacia los tubos exteriores.',
  'Antena: Trabar girando solo se permite al completar la elevación; los pasadores recorren las ranuras exteriores en L y bajan a su asiento.',
  'Antena: Destrabar levanta cada pasador de su asiento y gira los tubos en sentido contrario.',
  'Antena: Cerrar recoge primero los tubos interiores dentro de los exteriores.',
  'La torre Antena se está elevando por etapas desde el tubo interior más estrecho.',
  'La torre Antena se está recogiendo en orden inverso, desde el tubo interior.',
  'Extensión del mástil Antena', 'Antena no utiliza la probeta de bisagras de Apilado.',
  'Antena no se exportará a 3MF sin perfiles completos de máquina, proceso y filamento.',
  'El tubo fijo de Antena no deja margen suficiente dentro de la base.',
  'El tubo telescópico Antena {index} queda demasiado estrecho para un vástago resistente.',
  'Acordeón lateral', 'Acordeón lateral modular PRO', 'Organizador modular Acordeón', 'PARÁMETROS DEL ACORDEÓN MODULAR', 'Acordeón lateral no utiliza la probeta de bisagras de Apilado.', 'La probeta de bayoneta no se aplica al Acordeón lateral; sus bandejas utilizan bisagras verticales.', 'Diámetro de seguidores dobles', 'Grosor del brazo reforzado', 'Pistas concéntricas', 'Seguidores cautivos', 'Separadores extraíbles',
  'Tapas individuales', 'Tapa articulada con pasador y cierre frontal', 'Sin tapas', 'Grosor de tapa', 'Diámetro del pasador de tapa', 'Holgura radial de bisagra de tapa', 'Grosor del cierre flexible de tapa', 'Estabilidad al desplegar', 'Cuatro brazos laterales desmontables', 'Base compacta sin estabilizadores', 'Alcance de los brazos estabilizadores (mínimo automático)',
  'Instalar y bloquear los cuatro brazos estabilizadores', 'Comprobar la estabilidad antes de desplegar', 'Montar la tapa articulada {floor}', 'Pasadores de tapa', 'Retenes de tapa', 'Cierres frontales', 'Brazos estabilizadores', 'Alcance de apoyo', 'Ancho de bastidor',
  'Número de bandejas', 'Ancho de bandeja', 'Fondo de bandeja', 'Altura de bandeja',
  'Separación vertical de niveles', 'Ángulo de apertura lateral', 'Divisiones por bandeja',
  'Grosor de pared', 'Grosor del fondo', 'Diámetro del pasador', 'Holgura de bisagras', 'Grosor de la base',
  'El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables. Cada brazo se fija con un hombro inferior y un collar partido de bloqueo, y termina en una pata TPU. Las bandejas redondeadas o trapezoidales tienen paredes a altura completa y tapas articuladas con pasador pasante y cierre frontal. Cada bandeja usa dos seguidores cautivos en pistas concéntricas. El alcance de los apoyos se calcula según el tamaño y el ángulo máximo de apertura. No levantes el conjunto por el asa con bandejas abiertas o cargadas.',
  'Desplegar bandejas', 'Plegar asa', 'Levantar asa', 'Plegar bandejas',
  'Levanta el asa antes de desplegar o plegar las bandejas.',
  'Las bandejas se están desplegando en cascada desde el nivel inferior.',
  'El asa abatible se está plegando para transporte.',
  'El asa de transporte vuelve a su posición levantada.',
  'Las bandejas se están plegando en orden inverso.',
  'Bandejas', 'Compartimentos', 'Bastidor y base', 'Pasadores de bisagra', 'Brazos estabilizadores', 'Pasadores de tapa', 'Retenes de tapa', 'Cierres frontales', 'Alcance de apoyo', 'Ancho de bastidor', 'Asa abatible', 'Pistas de tope', 'Anclajes de base', 'Radio de esquina',
  'Acordeón: coloca el bastidor y la base ampliada sobre una superficie plana. Instala y bloquea los cuatro brazos estabilizadores antes de cargar o desplegar las bandejas.',
  'Acordeón: presenta cada bandeja en el nivel indicado; alterna las bisagras izquierda y derecha, coloca su pasador y engancha el seguidor inferior en la pista.',
  'Acordeón: comprueba que el seguidor recorre el canal sin atascarse y llega a los topes de apertura y cierre. Verifica que las bandejas no chocan entre sí.',
  'Acordeón: instala los dos soportes, pasa el eje transversal y monta el asa abatible. Comprueba su recorrido de 90 grados.',
  'Bisagras laterales', 'Ancho de espina', 'Ángulo de apertura',
  'Preparar la espina y la base',
  'Apoya la espina trasera con la base anticaída integrada. Comprueba los cuatro taladros de fijación y las pistas de giro antes de montar las bandejas.',
  'Montar la bandeja articulada {floor}',
  'Presenta la bandeja en el nivel indicado. Alinea el barril de bisagra, introduce el pasador y comprueba que el seguidor inferior queda dentro de la pista con holgura uniforme.',
  'Montar el asa abatible y el eje',
  'Fija los dos soportes en la parte superior de la espina, pasa el eje transversal y monta el asa. Verifica que sube y se pliega 90 grados sin rozar.',
  'Levanta el asa de transporte antes de mover las bandejas.',
  'El modelo ha cambiado. Genera la geometría para actualizar la vista y las exportaciones.',
  'Bisagras laterales', 'Ancho de espina', 'Ángulo de apertura', 'Preparar la espina y la base',
  'Apoya la espina trasera con la base anticaída integrada. Comprueba los cuatro taladros de fijación y las pistas de giro antes de montar las bandejas.',
  'Montar la bandeja articulada {floor}',
  'Presenta la bandeja en el nivel indicado. Alinea el barril de bisagra, introduce el pasador y comprueba que el seguidor inferior queda dentro de la pista con holgura uniforme.',
  'Montar el asa abatible y el eje',
  'Fija los dos soportes en la parte superior de la espina, pasa el eje transversal y monta el asa. Verifica que sube y se pliega 90 grados sin rozar.',
  'Levanta el asa de transporte antes de mover las bandejas.',
  'Levanta el asa de transporte antes de desplegar o cerrar las bandejas.',
  'Forma de las bandejas', 'Redondeada', 'Trapezoidal', 'Patrón de apertura lateral', 'Alternada izquierda/derecha',
  'Todas a la izquierda', 'Todas a la derecha', 'Por parejas', 'Placas de identificación', 'Patas antideslizantes',
  'Travesaños del bastidor', 'Holgura vertical', 'Bastidor abierto tipo escalera', 'Placa frontal extraíble',
  'Pata antideslizante TPU', 'Montar el bastidor abierto y la base estabilizadora',
  'Apoya los dos montantes verticales sobre la base y comprueba que los travesaños quedan unidos. El bastidor es abierto: no debe llevar una placa trasera maciza. Verifica los cuatro anclajes y los soportes de las pistas.',
  'Colocar las cuatro patas antideslizantes', 'Inserta las patas TPU desde la cara inferior de la base. El vástago debe entrar en cada anclaje y el disco debe quedar plano; no fuerces un encaje que cierre el agujero.',
  'Montar la bandeja articulada {floor}',
  'Presenta la bandeja al nivel indicado. Alinea el barril con el montante del lado asignado, introduce el pasador y comprueba los dos seguidores cautivos en sus pistas concéntricas. La forma puede ser redondeada o trapezoidal.',
  'Encajar la placa frontal extraíble {floor}', 'Alinea los dos tetones de la placa con los alojamientos del frente y presiónala hasta que asiente. La placa se puede retirar para identificar o cambiar la bandeja.',
  'El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables. Cada brazo se fija con un hombro inferior y un collar partido de bloqueo, y termina en una pata TPU. Las bandejas redondeadas o trapezoidales tienen paredes a altura completa y tapas articuladas con pasador pasante y cierre frontal. Cada bandeja usa dos seguidores cautivos en pistas concéntricas. El alcance de los apoyos se calcula según el tamaño y el ángulo máximo de apertura. No levantes el conjunto por el asa con bandejas abiertas o cargadas.',
  'Acordeón: monta el bastidor abierto y coloca los cuatro brazos estabilizadores en diagonal bajo la base; bloquea cada brazo con su collar superior e instala las patas TPU.',
  'Acordeón: encaja la placa de identificación en los dos alojamientos del frente de cada bandeja.',
  'Acordeón: selecciona el perfil de bandeja y el patrón de apertura antes de generar la geometría.'
]);

const $ = (id) => document.getElementById(id);
const BASIC_GROUP = 'basic';

function safeFilename(value) {
  return String(value || 'diseno-plegable').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'diseno-plegable';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1800);
}

export function createFoldableWorkspace({ translate = (value) => value, showView = () => {}, onBack = () => {} } = {}) {
  const initialModel = $('foldable-model')?.value || FOLDABLE_DEFAULTS.model;
  let options = { ...FOLDABLE_DEFAULTS, model: initialModel, ...(initialModel === 'acordeon' ? { name: 'Organizador modular Acordeón', includeLid: false } : {}) };
  let mechanismState = { s: 0, G: 0, asentado: false, liberarAsiento: 100, cierre: 0 };
  let mechanismAnimationFrame = null;
  let assembly = null;
  let assemblyGuide = null;
  let assemblyStepIndex = 0;
  let assemblyGuideTimer = null;
  let layout = null;
  let viewer = null;
  let foldableManifoldRuntime = null;
  let foldableManifoldRuntimePromise = null;
  let viewerError = null;
  let dirty = true;
  let displayMode = 'assembly';
  let selectedPrintPlate = 0;
  let activeExportProfile = null;
  let lastCalibrationKit = null;
  let profileRequestSequence = 0;
  let currentWorkId = null;
  let explicitProjectPose = null;
  let closureMotion = null;
  let seatMotion = null;
  let savedMechanicalTestEntries = [];
  const selectedMechanicalReportIds = new Set();
  let dbRequestSequence = 0;
  const pendingDb = new Map();

  const status = (message, kind = 'info') => {
    const node = $('foldable-status');
    if (!node) return;
    node.textContent = translate(message);
    node.dataset.kind = kind;
  };

  function requestDb(action, payload = {}) {
    if (!window.parent || window.parent === window) return Promise.reject(new Error(translate('El puente SQLite de MoldLab no está disponible.')));
    const requestId = `moldlab-foldable-${Date.now().toString(36)}-${++dbRequestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingDb.delete(requestId);
        reject(new Error(translate('La solicitud al almacén SQLite ha agotado el tiempo de espera.')));
      }, 15000);
      pendingDb.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'pcp-moldlab-db-request', requestId, action, payload }, '*');
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.type !== 'pcp-moldlab-db-response') return;
    const entry = pendingDb.get(event.data.requestId);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingDb.delete(event.data.requestId);
    if (event.data.ok) entry.resolve(event.data.result);
    else entry.reject(new Error(event.data.error || translate('El almacén SQLite ha rechazado la operación.')));
  });

  function invalidateCalibrationKit() {
    lastCalibrationKit = null;
    const saveButton = $('foldable-save-calibration');
    const sampleSelect = $('foldable-calibration-sample');
    if (saveButton) saveButton.disabled = true;
    if (sampleSelect) {
      sampleSelect.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = translate('Genera primero la probeta de calibración');
      sampleSelect.append(placeholder);
      sampleSelect.disabled = true;
    }
  }

  function totalMechanismTravel() {
    if (options.model === 'acordeon') return 0;
    if (['compacto', 'antena'].includes(options.model)) {
      const fromAssembly = assembly?.model === options.model ? Number(assembly?.dimensions?.totalAvailableTravelMm) : NaN;
      return Number.isFinite(fromAssembly) && fromAssembly > 0
        ? fromAssembly
        : Math.max(1, Number(options.floors) || 1) * Math.max(0, Number(options.tubeTravelMm) || 0);
    }
    return Math.max(0, Number(options.firstFloorTravelMm) || 0)
      + Math.max(0, Number(options.floors) - 1) * Math.max(0, Number(options.tubeTravelMm) || 0);
  }

  function totalMechanismLockRotation() {
    if (options.model === 'acordeon') return 90;
    const perStage = Number(options.tubeLockRotationDeg);
    return Math.max(0, Number(options.floors) || 1) * Math.max(0, Number(perStage) || 0);
  }

  function syncMechanismStateFromOptions() {
    const pct = Math.max(0, Math.min(100, Number(options.telescopicProgress) || 0));
    closureMotion = null;
    mechanismState = {
      s: totalMechanismTravel() * pct / 100,
      G: totalMechanismLockRotation() * Math.max(0, Math.min(100, Number(options.model === 'acordeon' ? options.accordionHandleProgress : options.tubeLockProgress) || 0)) / 100,
      asentado: options.tubeSeatEngaged === true,
      liberarAsiento: options.tubeSeatEngaged === true
        ? Math.max(0, Math.min(100, Number(options.tubeSeatReleaseProgress ?? 0))) : 100,
      cierre: ['compacto', 'antena', 'acordeon'].includes(options.model) ? 0 : (pct > 0 ? 100 : 0),
    };
  }

  function captureProjectPose(source = options) {
    return {
      openingProgress: Math.max(0, Math.min(100, Number(source.openingProgress) || 0)),
      telescopicProgress: Math.max(0, Math.min(100, Number(source.telescopicProgress) || 0)),
      handleProgress: Math.max(0, Math.min(100, Number(source.handleProgress) || 0)),
      tubeLockProgress: Math.max(0, Math.min(100, Number(source.tubeLockProgress) || 0)),
      accordionHandleProgress: Math.max(0, Math.min(100, Number(source.accordionHandleProgress ?? source.accordionLockProgress) || 0)),
      accordionLockProgress: Math.max(0, Math.min(100, Number(source.accordionHandleProgress ?? source.accordionLockProgress) || 0)),
      tubeSeatEngaged: source.tubeSeatEngaged === true,
      tubeSeatReleaseProgress: source.tubeSeatEngaged === true
        ? Math.max(0, Math.min(100, Number(source.tubeSeatReleaseProgress ?? 0))) : 100,
    };
  }

  function applyMechanismPose() {
    if (!assembly || displayMode !== 'assembly' || !viewer) return;
    const pose = createFoldableKinematicPose(
      assembly, options.openingProgress, options.telescopicProgress, options.handleProgress, mechanismState,
    );
    viewer.setPartTransforms(pose.transforms);
    const output = $('foldable-motion-state');
    if (output) {
      const releaseProgress = mechanismState.asentado ? mechanismState.liberarAsiento : 100;
      const seated = mechanismState.asentado
        ? releaseProgress >= 100 - 1e-6
          ? ` · ${translate('Asiento liberado')}`
          : ` · ${translate(seatMotion === 'releasing' ? 'Liberando el asiento de los pasadores' : seatMotion === 'seating' ? 'Asentando los pasadores' : 'Asiento parcialmente liberado')}: ${Math.round(releaseProgress)} %`
        : '';
      const stateLabel = options.model === 'acordeon'
        ? `${translate('Bandejas')}: ${Math.round(options.openingProgress)} % · ${translate('Asa abatible')}: ${Math.round(mechanismState.G)}°`
        : ['compacto', 'antena'].includes(options.model)
          ? `${translate(options.model === 'antena' ? 'Extensión del mástil Antena' : 'Extensión telescópica de la torre')}: ${Math.round(options.telescopicProgress)} % · ${Math.round(mechanismState.s)} mm · ${translate('Giro de bloqueo de los tubos')}: ${Math.round(mechanismState.G)}°${seated}`
          : `${Math.round(options.openingProgress)} % · ${Math.round(mechanismState.s)} mm${mechanismState.G > 0 ? ` · ${Math.round(mechanismState.G)}°` : ''}${seated}`;
      const closureLabel = options.model === 'apilado' && mechanismState.cierre > 1e-6
        ? ` · ${translate(mechanismState.cierre >= 100 - 1e-6
          ? 'Tapa retirada'
          : closureMotion === 'installing'
            ? 'Colocando tapa'
            : closureMotion === 'removing'
              ? 'Retirando tapa'
              : 'Tapa parcialmente retirada')}`
        : '';
      output.textContent = `${stateLabel}${closureLabel}`;
      output.setAttribute('aria-label', `${stateLabel}${closureLabel}`);
    }
  }

  function setMechanismState(next = {}) {
    const totalTravel = totalMechanismTravel();
    const totalLock = totalMechanismLockRotation();
    const s = Number(next.s ?? mechanismState.s);
    const G = Number(next.G ?? mechanismState.G);
    mechanismState = {
      s: Math.max(0, Math.min(totalTravel, Number.isFinite(s) ? s : 0)),
      G: Math.max(0, Math.min(totalLock, Number.isFinite(G) ? G : 0)),
      asentado: next.asentado === undefined ? mechanismState.asentado : next.asentado === true,
      liberarAsiento: Math.max(0, Math.min(100, Number.isFinite(Number(next.liberarAsiento ?? mechanismState.liberarAsiento))
        ? Number(next.liberarAsiento ?? mechanismState.liberarAsiento) : (next.asentado === true ? 0 : 100))),
      cierre: Math.max(0, Math.min(100, Number.isFinite(Number(next.cierre ?? mechanismState.cierre)) ? Number(next.cierre ?? mechanismState.cierre) : 0)),
    };
    options.telescopicProgress = totalTravel > 0 ? mechanismState.s / totalTravel * 100 : 0;
    options.tubeLockProgress = totalLock > 0 && options.model !== 'acordeon' ? mechanismState.G / totalLock * 100 : options.tubeLockProgress;
    if (options.model === 'acordeon') {
      options.accordionHandleProgress = totalLock > 0 ? mechanismState.G / totalLock * 100 : 0;
      options.accordionLockProgress = options.accordionHandleProgress;
    }
    options.tubeSeatEngaged = mechanismState.asentado;
    options.tubeSeatReleaseProgress = mechanismState.asentado ? mechanismState.liberarAsiento : 100;
    applyMechanismPose();
  }

  function stopMechanismAnimation() {
    if (mechanismAnimationFrame !== null) cancelAnimationFrame(mechanismAnimationFrame);
    mechanismAnimationFrame = null;
    seatMotion = null;
  }

  function animateMechanismSteps(steps) {
    stopMechanismAnimation();
    if (!ensureGenerated()) return;
    if (displayMode !== 'assembly') setDisplayMode('assembly');
    const queue = steps.filter(Boolean).map((step) => ({ ...step }));
    const runNext = () => {
      const step = queue.shift();
      if (!step) { mechanismAnimationFrame = null; seatMotion = null; applyMechanismPose(); return; }
      const start = { ...mechanismState };
      const targetS = Math.max(0, Math.min(totalMechanismTravel(), Number(step.s ?? start.s)));
      const targetG = Math.max(0, Math.min(totalMechanismLockRotation(), Number(step.G ?? start.G)));
      const targetRelease = Math.max(0, Math.min(100, Number(step.liberarAsiento ?? start.liberarAsiento)));
      const targetCierre = Math.max(0, Math.min(100, Number(step.cierre ?? start.cierre)));
      if (targetRelease > start.liberarAsiento + 1e-6) seatMotion = 'releasing';
      else if (targetRelease < start.liberarAsiento - 1e-6) seatMotion = 'seating';
      if (targetCierre > start.cierre + 1e-6) closureMotion = 'removing';
      else if (targetCierre < start.cierre - 1e-6) closureMotion = 'installing';
      if (step.asentado !== undefined) setMechanismState({ asentado: step.asentado, liberarAsiento: step.liberarAsiento ?? start.liberarAsiento });
      const seatedForStep = mechanismState.asentado;
      const duration = Math.max(1, Number(step.dur) || 400);
      let startTime = 0;
      const animate = (timestamp) => {
        if (mechanismAnimationFrame === null) return;
        if (!startTime) startTime = timestamp;
        const t = Math.max(0, Math.min(1, (timestamp - startTime) / duration));
        const eased = t * t * (3 - 2 * t);
        setMechanismState({
          s: start.s + (targetS - start.s) * eased,
          G: start.G + (targetG - start.G) * eased,
          asentado: seatedForStep,
          liberarAsiento: start.liberarAsiento + (targetRelease - start.liberarAsiento) * eased,
          cierre: start.cierre + (targetCierre - start.cierre) * eased,
        });
        if (t < 1) mechanismAnimationFrame = requestAnimationFrame(animate);
        else runNext();
      };
      mechanismAnimationFrame = requestAnimationFrame(animate);
    };
    runNext();
  }

  function animateAccordionPose(targetOpening, targetHandle = 0) {
    stopMechanismAnimation();
    if (!ensureGenerated()) return;
    if (displayMode !== 'assembly') setDisplayMode('assembly');
    const startOpening = Math.max(0, Math.min(100, Number(options.openingProgress) || 0));
    const startLever = Math.max(0, Math.min(90, Number(options.accordionHandleProgress ?? options.accordionLockProgress) * 0.9 || 0));
    const endOpening = Math.max(0, Math.min(100, Number(targetOpening) || 0));
    const endLever = Math.max(0, Math.min(90, Number(targetHandle) || 0));
    const duration = Math.max(260, Math.min(1500, 380 + Math.abs(endOpening - startOpening) * 7));
    let startedAt = 0;
    const animate = (timestamp) => {
      if (mechanismAnimationFrame === null) return;
      if (!startedAt) startedAt = timestamp;
      const t = Math.max(0, Math.min(1, (timestamp - startedAt) / duration));
      const eased = t * t * (3 - 2 * t);
      options.openingProgress = startOpening + (endOpening - startOpening) * eased;
      options.accordionHandleProgress = (startLever + (endLever - startLever) * eased) / 90 * 100;
      options.accordionLockProgress = options.accordionHandleProgress;
      mechanismState.G = startLever + (endLever - startLever) * eased;
      applyMechanismPose();
      if (t < 1) mechanismAnimationFrame = requestAnimationFrame(animate);
      else {
        mechanismAnimationFrame = null;
        options.openingProgress = endOpening;
        options.accordionHandleProgress = endLever / 90 * 100;
        options.accordionLockProgress = options.accordionHandleProgress;
        mechanismState.G = endLever;
        applyMechanismPose();
      }
    };
    mechanismAnimationFrame = requestAnimationFrame(animate);
  }

  function openTelescope() {
    if (options.model === 'acordeon') {
      if (Number(options.accordionHandleProgress ?? options.accordionLockProgress) > 0.1) { status('Levanta el asa antes de desplegar o plegar las bandejas.', 'warning'); return; }
      animateAccordionPose(100, 0);
      status('Las bandejas se están desplegando en cascada desde el nivel inferior.', 'success');
      return;
    }
    const target = totalMechanismTravel();
    const steps = [];
    if (!['compacto', 'antena'].includes(options.model) && mechanismState.cierre < 100) steps.push({ cierre: 100, dur: 350 });
    if (mechanismState.s < target - 1e-6) steps.push({ s: target, dur: 300 + 25 * Math.max(0, target - mechanismState.s) });
    animateMechanismSteps(steps);
    status(options.model === 'antena'
      ? 'La torre Antena se está elevando por etapas desde el tubo interior más estrecho.'
      : options.model === 'compacto'
        ? 'La torre Compacto se está elevando por etapas desde el tubo superior.'
        : 'Se retira primero la tapa desmontable con pestillo lateral y después se elevan los pisos telescópicos. El giro de bloqueo sigue pendiente.', 'success');
  }

  function lockTelescope() {
    if (options.model === 'acordeon') {
      if (options.openingProgress > 0.1) { status('Pliega todas las bandejas antes de bajar el asa para transporte.', 'warning'); return; }
      animateAccordionPose(options.openingProgress, 90);
      status('El asa abatible se está plegando para transporte.', 'success');
      return;
    }
    const targetTravel = totalMechanismTravel();
    if (mechanismState.s < targetTravel - 1e-4) {
      status('La torre debe estar completamente levantada antes de trabarla. Pulsa Abrir y espera a que termine la elevación.', 'warning');
      return;
    }
    const targetLock = totalMechanismLockRotation();
    const steps = [];
    if (mechanismState.G < targetLock - 1e-6) steps.push({ G: targetLock, dur: 300 + 8 * (targetLock - mechanismState.G) });
    if (!mechanismState.asentado) steps.push({ asentado: true, liberarAsiento: 100, dur: 1 });
    if (mechanismState.liberarAsiento > 1e-6) steps.push({ liberarAsiento: 0, dur: 280 });
    animateMechanismSteps(steps);
    status('Los pasadores están girando para bloquear las uniones y asentarlas.', 'success');
  }

  function unlockTelescope() {
    if (options.model === 'acordeon') {
      animateAccordionPose(options.openingProgress, 0);
      status('El asa de transporte vuelve a su posición levantada.', 'success');
      return;
    }
    const steps = [];
    if (mechanismState.asentado && mechanismState.liberarAsiento < 100 - 1e-6) {
      steps.push({ liberarAsiento: 100, dur: 280 });
    }
    if (mechanismState.asentado) steps.push({ asentado: false, liberarAsiento: 100, dur: 1 });
    if (mechanismState.G > 1e-6) steps.push({ G: 0, dur: 300 + 8 * mechanismState.G });
    animateMechanismSteps(steps);
    status('Las uniones telescópicas se están destrabando.', 'success');
  }

  function closeTelescope() {
    if (options.model === 'acordeon') {
      if (Number(options.accordionHandleProgress ?? options.accordionLockProgress) > 0.1) { status('Levanta el asa de transporte antes de plegar las bandejas.', 'warning'); return; }
      animateAccordionPose(0, 0);
      status('Las bandejas se están plegando en orden inverso.', 'success');
      return;
    }
    const steps = [];
    if (mechanismState.asentado && mechanismState.liberarAsiento < 100 - 1e-6) {
      steps.push({ liberarAsiento: 100, dur: 280 });
    }
    if (mechanismState.asentado) steps.push({ asentado: false, liberarAsiento: 100, dur: 1 });
    if (mechanismState.G > 1e-6) steps.push({ G: 0, dur: 300 + 8 * mechanismState.G });
    if (mechanismState.s > 1e-6) steps.push({ s: 0, dur: 300 + 25 * mechanismState.s });
    if (!['compacto', 'antena'].includes(options.model) && mechanismState.cierre > 1e-6) steps.push({ cierre: 0, dur: 350 });
    animateMechanismSteps(steps);
    status(options.model === 'antena'
      ? 'La torre Antena se está recogiendo en orden inverso, desde el tubo interior.'
      : options.model === 'compacto'
        ? 'La torre Compacto se está recogiendo en orden inverso.'
        : 'La torre telescópica se está cerrando después de liberar los cierres.', 'success');
  }

  function setMotionProgress(progress) {
    if (['compacto', 'antena', 'acordeon'].includes(options.model)) return;
    const numeric = Number(progress);
    if (!Number.isFinite(numeric)) return;
    options.openingProgress = Math.max(0, Math.min(100, numeric));
    applyMechanismPose();
    if (assembly) {
      const liveDimensions = resolveFoldableDimensions({ ...assembly.options, openingProgress: options.openingProgress });
      const diameterValue = $('foldable-summary')?.querySelector('[data-foldable-summary-diameter]');
      if (diameterValue) diameterValue.textContent = `${liveDimensions.estimatedOuterDiameterMm.toFixed(1)} mm`;
    }
    const state = $('foldable-motion-state');
    if (state) state.setAttribute('aria-label', `${translate(options.openingProgress <= 0 ? 'Vista plegada' : options.openingProgress >= 100 ? 'Vista desplegada' : 'Movimiento mecánico de vista previa')}: ${Math.round(options.openingProgress)} % · ${translate('Apertura del asa')}: ${Math.round(options.handleProgress)} % · ${translate('Extensión telescópica de la torre')}: ${Math.round(options.telescopicProgress)} %`);
  }

  function setHandleProgress(progress) {
    if (['compacto', 'antena', 'acordeon'].includes(options.model)) return;
    const numeric = Number(progress);
    if (!Number.isFinite(numeric)) return;
    options.handleProgress = Math.max(0, Math.min(100, numeric));
    applyMechanismPose();
    const state = $('foldable-motion-state');
    if (state) state.setAttribute('aria-label',
      `${translate('Apertura del asa')}: ${Math.round(options.handleProgress)} % · `
      + `${translate('Apertura de los cajones')}: ${Math.round(options.openingProgress)} % · `
      + `${translate('Extensión telescópica de la torre')}: ${Math.round(options.telescopicProgress)} %`);
  }

  function buildField(field) {
    const label = document.createElement('label');
    label.className = 'foldable-field';
    label.htmlFor = `foldable-field-${field.key}`;
    const title = document.createElement('span');
    title.textContent = field.label;
    const input = document.createElement(field.type === 'select' ? 'select' : 'input');
    input.id = `foldable-field-${field.key}`;
    input.dataset.foldableKey = field.key;
    if (field.type === 'select') {
      for (const choice of field.choices || []) {
        const option = document.createElement('option');
        option.value = choice.value; option.textContent = choice.label;
        input.append(option);
      }
    } else {
      input.type = 'number';
      input.min = String(field.min); input.max = String(field.max); input.step = String(field.step);
      if (field.integer) input.step = '1';
    }
    input.value = String(options[field.key]);
    const suffix = document.createElement('small');
    suffix.className = 'foldable-field-unit';
    suffix.textContent = field.unit || (field.integer ? ' ' : '');
    const onFieldChange = () => {
      invalidateCalibrationKit();
      if (field.key === 'tubeInnerDiameterMm' || field.key === 'tubeWallMm') options.autoTubeSizing = false;
      if (field.key === 'targetSlicer') {
        activeExportProfile = null;
        const profileStatus = $('foldable-profile-status');
        if (profileStatus) profileStatus.textContent = '';
      }
      dirty = true;
      $('foldable-regenerate').disabled = false;
      status('El proyecto está modificado. Regenera la geometría antes de exportar.', 'warning');
    };
    input.addEventListener(field.type === 'select' ? 'change' : 'input', onFieldChange);
    const row = document.createElement('div');
    row.className = 'foldable-field-control';
    row.append(input, suffix);
    label.append(title, row);
    return label;
  }

  function populateFields() {
    const basic = $('foldable-basic-fields');
    const advanced = $('foldable-advanced-fields');
    basic.replaceChildren(); advanced.replaceChildren();
    for (const field of activeFieldDefinitions(options.model)) {
      (field.group === BASIC_GROUP ? basic : advanced).append(buildField(field));
    }
  }

  function activeFieldDefinitions(model = $('foldable-model')?.value || options.model) {
    return model === 'acordeon' ? ACCORDION_FIELDS : model === 'antena' ? ANTENNA_TOWER_FIELDS : model === 'compacto' ? COMPACT_TOWER_FIELDS : FOLDABLE_FIELDS;
  }

  function updateModelUi() {
    const compact = options.model === 'compacto';
    const antenna = options.model === 'antena';
    const accordion = options.model === 'acordeon';
    const towerCore = compact || antenna || accordion;
    const architectureEyebrow = $('foldable-architecture-eyebrow');
    if (architectureEyebrow) architectureEyebrow.textContent = translate(accordion ? 'PARÁMETROS DEL ACORDEÓN MODULAR' : compact ? 'PARÁMETROS DEL NÚCLEO' : antenna ? 'PARÁMETROS DE ANTENA' : 'PARÁMETROS DEL DISEÑO');
    const openButton = $('foldable-mechanism-open');
    const lockButton = $('foldable-mechanism-lock');
    const unlockButton = $('foldable-mechanism-unlock');
    const closeButton = $('foldable-mechanism-close');
    if (openButton) openButton.textContent = translate(accordion ? 'Desplegar bandejas' : 'Abrir');
    if (lockButton) lockButton.textContent = translate(accordion ? 'Plegar asa' : 'Trabar girando');
    if (unlockButton) unlockButton.textContent = translate(accordion ? 'Levantar asa' : 'Destrabar');
    if (closeButton) closeButton.textContent = translate(accordion ? 'Plegar bandejas' : 'Cerrar');
    const hideLabel = (id, hidden) => {
      const node = $(id);
      if (node?.closest('label')) node.closest('label').hidden = hidden;
    };
    hideLabel('foldable-size', towerCore);
    hideLabel('foldable-preset', towerCore);
    const lidRow = $('foldable-include-lid')?.closest('.foldable-toggle-row');
    if (lidRow) lidRow.hidden = towerCore;
    const handle = $('foldable-handle-toggle');
    if (handle) handle.hidden = towerCore;
    const calibrationButton = $('foldable-export-calibration');
    if (calibrationButton) { calibrationButton.hidden = towerCore; calibrationButton.disabled = towerCore || !assembly; }
    const bayonetCalibrationButton = $('foldable-export-bayonet-calibration');
    if (bayonetCalibrationButton) { bayonetCalibrationButton.hidden = towerCore; bayonetCalibrationButton.disabled = towerCore || !assembly; }
    const baseCalibrationButton = $('foldable-export-apilado-base-calibration');
    if (baseCalibrationButton) { baseCalibrationButton.hidden = towerCore; baseCalibrationButton.disabled = towerCore || options.model !== 'apilado' || !assembly; }
    const bayonetWearTestButton = $('foldable-export-bayonet-wear-test');
    if (bayonetWearTestButton) { bayonetWearTestButton.hidden = towerCore || options.model !== 'apilado'; bayonetWearTestButton.disabled = towerCore || options.model !== 'apilado' || !assembly; }
    const calibrationLibrary = document.querySelector('.foldable-calibration-library');
    if (calibrationLibrary) calibrationLibrary.hidden = towerCore;
    const calibrationTests = document.querySelector('.foldable-mechanical-tests');
    if (calibrationTests) calibrationTests.hidden = towerCore;
    const calibrationNote = document.querySelector('.foldable-calibration-note');
    if (calibrationNote) calibrationNote.hidden = towerCore;
    const bayonetCalibrationNote = document.querySelector('.foldable-bayonet-calibration-note');
    if (bayonetCalibrationNote) bayonetCalibrationNote.hidden = towerCore;
    const baseCalibrationNote = document.querySelector('.foldable-apilado-base-calibration-note');
    if (baseCalibrationNote) baseCalibrationNote.hidden = towerCore;
    const bayonetWearTestNote = document.querySelector('.foldable-bayonet-wear-test-note');
    if (bayonetWearTestNote) bayonetWearTestNote.hidden = towerCore || options.model !== 'apilado';
    const apiladoNote = document.querySelector('.foldable-note');
    if (apiladoNote) apiladoNote.hidden = towerCore;
    const migrationNote = $('foldable-migration-note');
    if (migrationNote) migrationNote.textContent = translate(accordion
      ? 'El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables. Cada brazo se fija con un hombro inferior y un collar partido de bloqueo, y termina en una pata TPU. Las bandejas redondeadas o trapezoidales tienen paredes a altura completa y tapas articuladas con pasador pasante y cierre frontal. Cada bandeja usa dos seguidores cautivos en pistas concéntricas. El alcance de los apoyos se calcula según el tamaño y el ángulo máximo de apertura. No levantes el conjunto por el asa con bandejas abiertas o cargadas.'
      : compact
        ? 'Compacto utiliza únicamente un núcleo telescópico: no incluye cajones, pétalos, coronas, tapa ni asa.'
        : antenna
          ? 'Antena utiliza un tubo fijo exterior y tubos interiores telescópicos; cada piso se aloja dentro del anterior y se bloquea con pasadores y ranuras en L.'
          : 'El organizador se muestra inicialmente montado y cerrado. Usa Abrir para elevar los pisos, Trabar girando para girar los pasadores y asentar los cierres, Destrabar para liberar las uniones y Cerrar para recoger la torre. Tiene 18 cajones articulados en tres pisos y seis cajones fijos en la base.');
    const guide = $('foldable-mechanism-guide');
    if (guide) {
      const items = guide.querySelectorAll('li');
      const compactSteps = [
        'Compacto: Abrir eleva los tubos telescópicos por etapas, empezando por el tubo superior.',
        'Compacto: Trabar girando solo se permite cuando todos los tubos han completado su recorrido; los pasadores giran y descienden hasta sus asientos.',
        'Compacto: Destrabar libera primero los asientos y devuelve los pasadores a la entrada de las ranuras.',
        'Compacto: Cerrar recoge los tubos en orden inverso hasta la posición inicial.',
      ];
      const antennaSteps = [
        'Antena: Abrir eleva primero el tubo interior más estrecho y continúa hacia los tubos exteriores.',
        'Antena: Trabar girando solo se permite al completar la elevación; los pasadores recorren las ranuras exteriores en L y bajan a su asiento.',
        'Antena: Destrabar levanta cada pasador de su asiento y gira los tubos en sentido contrario.',
        'Antena: Cerrar recoge primero los tubos interiores dentro de los exteriores.',
      ];
      const accordionSteps = [
        'Acordeón: monta el bastidor abierto y coloca los cuatro brazos estabilizadores en diagonal bajo la base; bloquea cada brazo con su collar superior e instala las patas TPU.',
        'Acordeón: presenta cada bandeja en su nivel, respeta el patrón de bisagras seleccionado e introduce el pasador vertical.',
        'Acordeón: comprueba que los dos seguidores de cada bandeja recorren las pistas concéntricas sin atascarse y alcanzan sus topes mecánicos.',
        'Acordeón: encaja los separadores extraíbles en las ranuras del fondo. Para la cuadrícula, une primero las medias ranuras superiores e inferiores.',
        'Acordeón: alinea los nudillos de la bisagra de tapa, introduce el pasador horizontal con su retén y comprueba que el cierre frontal encaja. La tapa permanece unida a la bandeja al abrir.',
        'Acordeón: alinea los dos nudillos fijos del cajón con el nudillo central de la tapa, introduce el pasador horizontal y coloca su anillo de retención. Cierra la tapa y comprueba que el cierre frontal queda dentro de su alojamiento; libera la pestaña para abrir sin separar la tapa de la bandeja.',
        'Acordeón: monta los soportes, introduce el eje transversal y coloca el asa abatible. Verifica el recorrido de 90 grados.',
      ];
      const stackedSteps = [
        '1. Abrir: se retira la tapa desmontable con pestillo lateral y se elevan los pisos telescópicos. Los cajones permanecen cerrados.',
        '2. Trabar girando: cuando la torre llegue arriba, pulsa este botón. Los pasadores recorren las ranuras en L, giran 90° y bajan 2,4 mm hasta su asiento.',
        '3. Destrabar: primero se libera el asiento y los pasadores giran en sentido contrario.',
        '4. Cerrar: los pisos bajan en orden inverso y la tapa con pestillo lateral vuelve a su posición.',
      ];
      items.forEach((item, index) => {
        const source = accordion ? accordionSteps[index] : compact ? compactSteps[index] : antenna ? antennaSteps[index] : stackedSteps[index];
        if (source) item.textContent = translate(source);
      });
    }
  }

  function readOptions() {
    const next = { ...options };
    next.name = $('foldable-name').value;
    next.model = $('foldable-model').value;
    next.size = $('foldable-size').value;
    next.preset = $('foldable-preset').value;
    next.includeLid = $('foldable-include-lid').checked;
    for (const field of activeFieldDefinitions(next.model)) {
      const input = $(`foldable-field-${field.key}`);
      if (field.type === 'select') { next[field.key] = String(input?.value ?? options[field.key]); continue; }
      const value = Number(String(input?.value ?? '').replace(',', '.'));
      if (Number.isFinite(value)) next[field.key] = value;
    }
    return next;
  }

  function setOptions(next) {
    invalidateCalibrationKit();
    options = normaliseFoldableOptions(next);
    syncMechanismStateFromOptions();
    $('foldable-name').value = options.name;
    $('foldable-model').value = options.model;
    $('foldable-size').value = options.size;
    $('foldable-preset').value = options.preset;
    $('foldable-include-lid').checked = options.includeLid;
    populateFields();
    updateModelUi();
    dirty = true;
    $('foldable-regenerate').disabled = false;
  }

  function ensureViewer() {
    if (viewer || viewerError) return viewer;
    try {
      viewer = new ThermoformWebGLViewer($('foldable-viewer'), $('foldable-viewer-caption'), translate);
    } catch (error) {
      viewerError = error;
      $('foldable-viewer-fallback').hidden = false;
      $('foldable-viewer-fallback').textContent = translate('WebGL2 no está disponible en este equipo. Puedes generar y exportar el proyecto, pero no ver la vista 3D.');
      status('WebGL2 no está disponible en este equipo. Puedes generar y exportar el proyecto, pero no ver la vista 3D.', 'warning');
    }
    return viewer;
  }

  function renderWarnings(messages = []) {
    const list = $('foldable-warnings');
    list.replaceChildren();
    if (!messages.length) {
      const item = document.createElement('li');
      item.textContent = translate('No hay avisos de fabricación.');
      list.append(item);
      return;
    }
    for (const message of messages) {
      const item = document.createElement('li');
      const separator = String(message).indexOf(': ');
      // Core warnings may prefix the dynamic part name. Translate the stable
      // warning text after the prefix so every part remains identifiable.
      item.textContent = separator > 0
        ? `${String(message).slice(0, separator)}: ${translate(String(message).slice(separator + 2))}`
        : translate(message);
      list.append(item);
    }
  }

  function renderSummary() {
    const metrics = assembly.model === 'acordeon' ? [
      ['Piezas', assembly.summary.partCount],
      ['Bandejas', assembly.summary.trayCount],
      ['Compartimentos', assembly.summary.compartmentCount],
      ['Tapas protectoras', assembly.summary.lidCount],
      ['Pasadores de tapa', assembly.summary.lidHingePinCount],
      ['Retenes de tapa', assembly.summary.lidHingeRetainerCount],
      ['Cierres frontales', assembly.summary.lidFrontLatchCount],
      ['Brazos estabilizadores', assembly.summary.stabilizerCount],
      ['Alcance de apoyo', `${assembly.summary.stabilizerReachMm.toFixed(1)} mm`],
      ['Bisagras laterales', assembly.summary.hingeCount],
      ['Pasadores de bisagra', assembly.summary.hingePinCount],
      ['Pistas concéntricas', assembly.summary.stopTrackCount],
      ['Seguidores cautivos', assembly.summary.followerCount],
      ['Separadores extraíbles', assembly.summary.removableDividerCount],
      ['Placas de identificación', assembly.summary.labelPlateCount],
      ['Patas antideslizantes', assembly.summary.antiSlipFootCount],
      ['Travesaños del bastidor', assembly.summary.frameCrossbarCount],
      ['Holgura vertical', `${assembly.summary.verticalClearanceMm.toFixed(1)} mm`],
      ['Anclajes de base', assembly.summary.mountingHoleCount],
      ['Asa abatible', assembly.summary.handleCount],
      ['Altura total', `${assembly.dimensions.totalHeightMm.toFixed(1)} mm`],
      ['Ancho de bastidor', `${assembly.dimensions.spineWidthMm.toFixed(1)} mm`],
      ['Ángulo de apertura', `${assembly.dimensions.openingAngleDeg.toFixed(1)}°`],
      ['Triángulos', assembly.summary.triangleCount.toLocaleString('es-ES')],
    ] : ['compacto', 'antena'].includes(assembly.model) ? [
      ['Piezas', assembly.summary.partCount],
      ['Pisos', assembly.summary.floorCount],
      ['Tubos telescópicos', assembly.summary.telescopicTubeCount],
      ['Pasadores de bloqueo', assembly.summary.opposedLockPinCount],
      ['Altura recogida', `${assembly.dimensions.totalClosedHeightMm.toFixed(1)} mm`],
      ['Altura extendida', `${(assembly.dimensions.totalClosedHeightMm + assembly.dimensions.totalAvailableTravelMm).toFixed(1)} mm`],
      ['Carrera total', `${assembly.dimensions.totalAvailableTravelMm.toFixed(1)} mm`],
      [assembly.model === 'antena' ? 'Diámetro exterior del tubo fijo' : 'Diámetro exterior del tubo fijo', `${assembly.dimensions.options.tubeOuterDiameterMm.toFixed(1)} mm`],
      ...(assembly.model === 'antena' ? [['Diámetro exterior del tubo interior más estrecho', `${assembly.dimensions.options.smallestTubeOuterDiameterMm.toFixed(1)} mm`]] : []),
      ['Triángulos', assembly.parts.reduce((sum, part) => sum + part.mesh.tri.length / 3, 0).toLocaleString('es-ES')],
    ] : [
      ['Piezas', assembly.summary.partCount],
      ['Cajones', assembly.summary.compartmentCount],
      ['Cajones plegables', assembly.summary.movingCompartmentCount],
      ['Cajones fijos de base', assembly.summary.baseCompartmentCount],
      ['Pisos', assembly.summary.floorCount],
      ['Bisagras', assembly.summary.hingeCount],
      ['Pasadores', assembly.summary.hingePinCount],
      ['Guías telescópicas', assembly.summary.telescopicGuideCount],
      ['Pasadores de bloqueo telescópico', assembly.summary.telescopicLockPinCount],
      ['Varilla central', assembly.summary.centralRodCount],
      ['Tapa integral', assembly.summary.lidCount],
      ['Altura total', `${assembly.summary.totalHeightMm.toFixed(1)} mm`],
      ['Altura con torre extendida', `${assembly.summary.maxDeployedHeightMm.toFixed(1)} mm`],
      ['Diámetro exterior estimado', `${assembly.summary.maxOuterDiameterMm.toFixed(1)} mm`],
      ['Triángulos', assembly.summary.triangleCount.toLocaleString('es-ES')],
    ];
    const root = $('foldable-summary');
    root.replaceChildren();
    for (const [label, value] of metrics) {
      const card = document.createElement('div'); card.className = 'foldable-metric';
      const small = document.createElement('small'); small.textContent = label;
      const strong = document.createElement('strong'); strong.textContent = String(value);
      if (label === 'Diámetro exterior estimado') strong.dataset.foldableSummaryDiameter = 'true';
      card.append(small, strong); root.append(card);
    }
  }

  function updatePrintPlateSelector() {
    const field = $('foldable-print-plate-field');
    const select = $('foldable-print-plate');
    if (!field || !select) return;
    const plates = layout?.plates || [];
    selectedPrintPlate = Math.max(0, Math.min(selectedPrintPlate, Math.max(0, plates.length - 1)));
    select.replaceChildren();
    for (const plate of plates) {
      const option = document.createElement('option');
      option.value = String(plate.index);
      option.textContent = translate('Placa {index} · {count} piezas')
        .replace('{index}', String(plate.index + 1))
        .replace('{count}', String(plate.placements.length));
      select.append(option);
    }
    select.value = String(selectedPrintPlate);
    field.hidden = displayMode !== 'print' || plates.length < 2;
  }

  function stopAssemblyGuideAnimation() {
    if (assemblyGuideTimer !== null) window.clearTimeout(assemblyGuideTimer);
    assemblyGuideTimer = null;
    const play = $('foldable-assembly-play');
    if (play) {
      play.textContent = translate('Animar montaje');
      play.setAttribute('aria-pressed', 'false');
    }
  }

  function renderAssemblyGuide() {
    const panel = $('foldable-assembly-guide-panel');
    const title = $('foldable-assembly-step-title');
    const description = $('foldable-assembly-step-description');
    const progress = $('foldable-assembly-step-progress');
    const list = $('foldable-assembly-step-parts');
    const previous = $('foldable-assembly-previous');
    const next = $('foldable-assembly-next');
    if (!panel) return;
    panel.hidden = !assembly || !assemblyGuide?.steps?.length;
    if (panel.hidden) return;
    assemblyStepIndex = Math.max(0, Math.min(assemblyGuide.steps.length - 1, assemblyStepIndex));
    const step = assemblyGuide.steps[assemblyStepIndex];
    const floorReplace = (value) => translate(value).replaceAll('{floor}', String(step.floor || ''));
    title.textContent = floorReplace(step.title);
    description.textContent = floorReplace(step.description);
    progress.textContent = translate('Paso {current} de {total}')
      .replace('{current}', String(assemblyStepIndex + 1)).replace('{total}', String(assemblyGuide.steps.length));
    list.replaceChildren();
    for (const part of step.parts) {
      const item = document.createElement('li');
      item.dataset.partId = part.id;
      item.textContent = part.name;
      list.append(item);
    }
    if (!step.parts.length) {
      const item = document.createElement('li');
      item.textContent = translate('Este paso no contiene componentes fabricables.');
      list.append(item);
    }
    if (previous) previous.disabled = assemblyStepIndex <= 0 || assemblyGuideTimer !== null;
    if (next) next.disabled = assemblyStepIndex >= assemblyGuide.steps.length - 1 || assemblyGuideTimer !== null;
    const play = $('foldable-assembly-play');
    if (play && assemblyGuideTimer === null) play.disabled = assemblyGuide.steps.length < 2;
  }

  function goToAssemblyStep(index) {
    if (!ensureGenerated()) return;
    stopAssemblyGuideAnimation();
    if (!assemblyGuide) assemblyGuide = buildFoldableAssemblyGuide(assembly);
    assemblyStepIndex = Math.max(0, Math.min(assemblyGuide.steps.length - 1, Number(index) || 0));
    if (displayMode !== 'exploded') setDisplayMode('exploded');
    renderAssemblyGuide();
    updateViewer();
  }

  function toggleAssemblyGuideAnimation() {
    if (assemblyGuideTimer !== null) {
      stopAssemblyGuideAnimation();
      renderAssemblyGuide();
      return;
    }
    if (!ensureGenerated()) return;
    if (!assemblyGuide) assemblyGuide = buildFoldableAssemblyGuide(assembly);
    if (assemblyGuide.steps.length < 2) return;
    setDisplayMode('exploded');
    let nextIndex = 0;
    const play = $('foldable-assembly-play');
    if (play) {
      play.textContent = translate('Pausar montaje');
      play.setAttribute('aria-pressed', 'true');
    }
    const advance = () => {
      if (nextIndex >= assemblyGuide.steps.length) {
        stopAssemblyGuideAnimation();
        renderAssemblyGuide();
        return;
      }
      assemblyStepIndex = nextIndex;
      renderAssemblyGuide();
      updateViewer();
      nextIndex += 1;
      assemblyGuideTimer = window.setTimeout(advance, 1450);
    };
    advance();
  }

  function showMountedAssembly() {
    stopAssemblyGuideAnimation();
    if (assemblyGuide?.steps?.length) assemblyStepIndex = assemblyGuide.steps.length - 1;
    options = normaliseFoldableOptions({ ...options, openingProgress: 0, telescopicProgress: 0, handleProgress: 0, tubeLockProgress: 0, accordionHandleProgress: 0, accordionLockProgress: 0, tubeSeatEngaged: false, tubeSeatReleaseProgress: 100 });
    mechanismState = { s: 0, G: 0, asentado: false, liberarAsiento: 100, cierre: 0 };
    syncMechanismStateFromOptions();
    setDisplayMode('assembly');
    applyMechanismPose();
    renderAssemblyGuide();
  }

  function updateViewer() {
    const instance = ensureViewer();
    if (!instance || !assembly) return;
    updatePrintPlateSelector();
    const visiblePlacements = displayMode === 'print'
      ? (layout?.plates?.[selectedPrintPlate]?.placements || [])
      : [];
    const completedPartIds = new Set(assemblyGuide?.steps?.slice(0, assemblyStepIndex + 1).flatMap((step) => step.partIds) || []);
    const objects = displayMode === 'print'
      ? visiblePlacements.map((item) => ({ mesh: item.mesh, color: item.part.color, partId: item.part.id }))
      : assembly.parts.map((part) => ({
        mesh: part.mesh,
        color: displayMode === 'exploded' && !completedPartIds.has(part.id) ? '#AAB5C0' : part.color,
        partId: part.id,
      }));
    const caption = displayMode === 'print'
      ? translate('Distribución orientativa: revisa las piezas marcadas y el laminado antes de imprimir.')
      : displayMode === 'exploded'
        ? translate('Vista explosionada: los desplazamientos son solo de visualización; no cambian la posición de fabricación.')
        : translate('Arrastra para girar · rueda para acercar · botón derecho para desplazar.');
    requestAnimationFrame(() => {
      instance.resize(); instance.setObjects(objects, caption);
      if (displayMode === 'assembly') instance.setPartTransforms(
        createFoldableKinematicPose(assembly, options.openingProgress, options.telescopicProgress, options.handleProgress, mechanismState).transforms,
        { fitCamera: true },
      );
      else if (displayMode === 'exploded') instance.setPartTransforms(
        createFoldableAssemblyStepTransforms(assembly, assemblyGuide, assemblyStepIndex), { fitCamera: true },
      );
    });
  }

  function generate() {
    status('Generando geometría plegable…', 'loading');
    $('workspace-foldable').setAttribute('aria-busy', 'true');
    try {
      const validation = validateFoldableOptions(readOptions());
      if (!validation.valid) {
        renderWarnings(validation.errors.map((error) => error.message));
        const firstError = validation.errors[0];
        const fieldDefinition = activeFieldDefinitions(validation.options.model).find((field) => field.key === firstError?.field);
        const formattedError = fieldDefinition && Number.isFinite(firstError?.min) && Number.isFinite(firstError?.max)
          ? `El campo ${translate(fieldDefinition.label)} debe estar entre ${firstError.min} y ${firstError.max}${fieldDefinition.unit ? ` ${fieldDefinition.unit}` : ''}.`
          : (firstError?.message || 'No se pudo generar la geometría plegable.');
        status(formattedError, 'error');
        return false;
      }
      options = validation.options;
      if (options.model === 'acordeon') { options.openingProgress = 0; options.accordionHandleProgress = 0; options.accordionLockProgress = 0; }
      if (!foldableManifoldRuntime) throw new Error(translate('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.'));
      syncMechanismStateFromOptions();
      if (options.model === 'compacto') {
        const tower = buildFoldableCompactAssembly(options, { manifoldRuntime: foldableManifoldRuntime });
        assembly = Object.freeze({ ...tower, options: Object.freeze({ ...options, model: 'compacto' }) });
      } else if (options.model === 'antena') {
        const tower = buildFoldableAntennaAssembly(options, { manifoldRuntime: foldableManifoldRuntime });
        assembly = Object.freeze({ ...tower, options: Object.freeze({ ...options, model: 'antena' }) });
      } else if (options.model === 'acordeon') {
        const accordion = buildFoldableAccordionAssembly(options, { manifoldRuntime: foldableManifoldRuntime });
        assembly = Object.freeze({ ...accordion, options: Object.freeze({ ...options, model: 'acordeon' }) });
      } else {
        assembly = buildFoldableAssembly(options, { manifoldRuntime: foldableManifoldRuntime });
      }
      assemblyGuide = buildFoldableAssemblyGuide(assembly);
      assemblyStepIndex = 0;
      stopAssemblyGuideAnimation();
      layout = createFoldablePrintLayout(assembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options.targetSlicer });
      selectedPrintPlate = 0;
      renderSummary();
      renderAssemblyGuide();
      renderWarnings([...assembly.warnings, ...layout.warnings]);
      updateViewer();
      dirty = false;
      $('foldable-regenerate').disabled = true;
      $('foldable-export-stl').disabled = false;
      $('foldable-export-calibration').disabled = ['compacto', 'antena', 'acordeon'].includes(options.model);
      $('foldable-export-bayonet-calibration').disabled = ['compacto', 'antena', 'acordeon'].includes(options.model);
      if ($('foldable-export-apilado-base-calibration')) $('foldable-export-apilado-base-calibration').disabled = options.model !== 'apilado';
      if ($('foldable-export-bayonet-wear-test')) $('foldable-export-bayonet-wear-test').disabled = options.model !== 'apilado';
      $('foldable-export-3mf').disabled = false;
      $('foldable-save-json').disabled = false;
      $('foldable-save-work').disabled = false;
      status('Geometría generada correctamente.', 'success');
      return true;
    } catch (error) {
      assembly = null; assemblyGuide = null; layout = null;
      stopAssemblyGuideAnimation();
      renderAssemblyGuide();
      $('foldable-export-stl').disabled = true;
      $('foldable-export-calibration').disabled = true;
      $('foldable-export-bayonet-calibration').disabled = true;
      if ($('foldable-export-apilado-base-calibration')) $('foldable-export-apilado-base-calibration').disabled = true;
      if ($('foldable-export-bayonet-wear-test')) $('foldable-export-bayonet-wear-test').disabled = true;
      $('foldable-export-3mf').disabled = true;
      $('foldable-save-json').disabled = true;
      $('foldable-save-work').disabled = true;
      status(error?.message || 'No se pudo generar la geometría plegable.', 'error');
      return false;
    } finally {
      $('workspace-foldable').setAttribute('aria-busy', 'false');
    }
  }

  function ensureGenerated() {
    if (dirty || !assembly) return generate();
    return true;
  }

  function exportStl() {
    if (!ensureGenerated()) { status('No hay un diseño generado para exportar.', 'error'); return; }
    try {
      const exportAssembly = { ...assembly, options: { ...assembly.options, openingProgress: options.openingProgress, telescopicProgress: options.telescopicProgress, handleProgress: options.handleProgress, tubeLockProgress: options.tubeLockProgress, accordionHandleProgress: options.accordionHandleProgress, accordionLockProgress: options.accordionLockProgress, tubeSeatEngaged: options.tubeSeatEngaged, tubeSeatReleaseProgress: options.tubeSeatReleaseProgress } };
      const kit = assembly.model === 'antena'
        ? createFoldableAntennaTowerStlKit(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options.targetSlicer })
        : assembly.model === 'compacto'
          ? createFoldableCompactTowerStlKit(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options.targetSlicer })
          : createFoldableStlKit(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options.targetSlicer });
      downloadBlob(new Blob([kit.data], { type: 'application/zip' }), `${safeFilename(options.name)}-kit-stl.zip`);
      status('Kit STL generado correctamente.', 'success');
      renderWarnings([...assembly.warnings, ...kit.warnings]);
    } catch (error) { status(error?.message || 'No se pudo generar la geometría plegable.', 'error'); }
  }

  function exportCalibration() {
    if (['compacto', 'antena'].includes(options.model)) { status(translate(options.model === 'antena' ? 'Antena no utiliza la probeta de bisagras de Apilado.' : 'Compacto no utiliza la probeta de bisagras de Apilado.'), 'warning'); return; }
    try {
      const validation = validateFoldableOptions(readOptions());
      if (!validation.valid) {
        status(validation.errors[0]?.message || 'No se pudo generar la probeta de calibración.', 'error');
        return;
      }
      if (!foldableManifoldRuntime) throw new Error(translate('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.'));
      const kit = createFoldableHingeCalibrationKit(validation.options, { manifoldRuntime: foldableManifoldRuntime });
      lastCalibrationKit = kit;
      const sampleSelect = $('foldable-calibration-sample');
      if (sampleSelect) {
        sampleSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = translate('Genera primero la probeta de calibración');
        sampleSelect.append(placeholder);
        for (const sample of kit.samples) {
          const option = document.createElement('option');
          option.value = String(sample.index);
          option.textContent = translate('Muestra {index} · {clearance} mm radial · agujero {bore} mm')
            .replace('{index}', String(sample.index))
            .replace('{clearance}', sample.radialClearanceMm.toFixed(2))
            .replace('{bore}', sample.boreDiameterMm.toFixed(2));
          sampleSelect.append(option);
        }
        sampleSelect.disabled = false;
      }
      $('foldable-save-calibration').disabled = false;
      const printer = $('foldable-calibration-printer');
      if (printer && !printer.value && activeExportProfile?.activeProfiles?.machine?.name) printer.value = activeExportProfile.activeProfiles.machine.name;
      const material = $('foldable-calibration-material');
      if (material && !material.value && activeExportProfile?.activeProfiles?.filaments?.length) material.value = activeExportProfile.activeProfiles.filaments.map((item) => item.name).join(' + ');
      downloadBlob(new Blob([kit.data], { type: 'application/zip' }), `${safeFilename(options.name)}-calibracion-bisagras.zip`);
      status('Probeta de calibración generada correctamente.', 'success');
      renderWarnings(assembly ? assembly.warnings : []);
    } catch (error) {
      status(error?.message || 'No se pudo generar la probeta de calibración.', 'error');
    }
  }

  function exportBayonetCalibration() {
    if (['compacto', 'antena', 'acordeon'].includes(options.model)) {
      status(translate(options.model === 'acordeon' ? 'La probeta de bayoneta no se aplica al Acordeón lateral; sus bandejas utilizan bisagras verticales.' : 'La probeta de bayoneta solo está disponible para el modelo Apilado.'), 'warning');
      return;
    }
    try {
      const validation = validateFoldableOptions(readOptions());
      if (!validation.valid) {
        status(validation.errors[0]?.message || 'No se pudieron generar las probetas de ajuste telescópico.', 'error');
        return;
      }
      if (!foldableManifoldRuntime) throw new Error(translate('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.'));
      const kit = createFoldableBayonetCalibrationKit(validation.options, { manifoldRuntime: foldableManifoldRuntime });
      downloadBlob(new Blob([kit.data], { type: 'application/zip' }), `${safeFilename(options.name)}-calibracion-bayoneta.zip`);
      status('Probetas de ajuste telescópico generadas correctamente.', 'success');
      renderWarnings(assembly ? assembly.warnings : []);
    } catch (error) {
      status(error?.message || 'No se pudieron generar las probetas de ajuste telescópico.', 'error');
    }
  }

  function exportApiladoBaseCalibration() {
    if (options.model !== 'apilado') {
      status(translate('Las probetas de la base solo están disponibles para el modelo Apilado.'), 'warning');
      return;
    }
    try {
      const validation = validateFoldableOptions(readOptions());
      if (!validation.valid) {
        status(validation.errors[0]?.message || 'No se pudieron generar las probetas de unión de base y pie.', 'error');
        return;
      }
      if (!foldableManifoldRuntime) throw new Error(translate('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.'));
      const kit = createFoldableApiladoBaseCalibrationKit(validation.options, { manifoldRuntime: foldableManifoldRuntime });
      downloadBlob(new Blob([kit.data], { type: 'application/zip' }), `${safeFilename(options.name)}-calibracion-base-pie.zip`);
      status('Probetas de unión de base y pie generadas correctamente.', 'success');
      renderWarnings(assembly ? assembly.warnings : []);
    } catch (error) {
      status(error?.message || 'No se pudieron generar las probetas de unión de base y pie.', 'error');
    }
  }


  function exportBayonetWearTestKit() {
    if (options.model !== 'apilado') {
      status(translate('El kit de ensayo cíclico solo está disponible para el modelo Apilado.'), 'warning');
      return;
    }
    try {
      const validation = validateFoldableOptions(readOptions());
      if (!validation.valid) {
        status(validation.errors[0]?.message || 'No se pudo generar el kit de ensayo cíclico.', 'error');
        return;
      }
      if (!foldableManifoldRuntime) throw new Error(translate('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.'));
      const kit = createFoldableBayonetWearTestKit(validation.options, { manifoldRuntime: foldableManifoldRuntime });
      downloadBlob(new Blob([kit.data], { type: 'application/zip' }), `${safeFilename(options.name)}-ensayo-ciclico-bayoneta.zip`);
      status('Kit de ensayo cíclico generado correctamente.', 'success');
      renderWarnings(assembly ? assembly.warnings : []);
    } catch (error) {
      status(error?.message || 'No se pudo generar el kit de ensayo cíclico.', 'error');
    }
  }

  function savedProfileSelections(targetSlicer) {
    try {
      const all = JSON.parse(window.localStorage?.getItem('pcp.moldlab.exportProfileSelections.v2') || '{}');
      return all?.[targetSlicer] && typeof all[targetSlicer] === 'object' ? all[targetSlicer] : null;
    } catch (_) { return null; }
  }

  function requestActiveBedProfile(targetSlicer) {
    if (!window.parent || window.parent === window) return Promise.resolve({ profile: null, desktopBridgeAvailable: false });
    const requestId = `moldlab-foldable-profile-${Date.now().toString(36)}-${++profileRequestSequence}`;
    return new Promise((resolve, reject) => {
      const cleanup = () => { window.removeEventListener('message', onMessage); window.clearTimeout(timer); };
      const timer = window.setTimeout(() => { cleanup(); reject(new Error('No se recibió el perfil de cama de PCP.')); }, 60000);
      const onMessage = (event) => {
        if (event.source !== window.parent || event.data?.type !== 'pcp-thermoform-bed-profile' || event.data?.requestId !== requestId) return;
        cleanup();
        resolve({ profile: event.data.profile ?? null, desktopBridgeAvailable: event.data.desktopBridgeAvailable === true });
      };
      window.addEventListener('message', onMessage);
      window.parent.postMessage({ type: 'pcp-thermoform-request-bed-profile', requestId, targetSlicer, selectionOverrides: savedProfileSelections(targetSlicer) }, '*');
    });
  }

  function numberProfileValue(settings, key) {
    const raw = settings?.[key];
    const value = Number(Array.isArray(raw) ? raw[0] : raw);
    return Number.isFinite(value) && value > 0;
  }

  function numericProfileSetting(settings, keys) {
    for (const key of keys) {
      const raw = settings?.[key];
      const value = Number(Array.isArray(raw) ? raw[0] : raw);
      if (Number.isFinite(value) && value > 0) return value;
    }
    return null;
  }

  function activeFoldablePrintConditions() {
    const active = activeExportProfile?.activeProfiles;
    if (!active) return {};
    const filaments = (Array.isArray(active.filaments) ? active.filaments : []).map((record) => {
      const settings = record?.settings || {};
      const filamentType = settings.filament_type;
      return {
        profileName: record?.name || '',
        type: Array.isArray(filamentType) ? filamentType[0] : filamentType || '',
        nozzleTemperatureC: numericProfileSetting(settings, ['nozzle_temperature', 'nozzle_temperature_initial_layer']),
        bedTemperatureC: numericProfileSetting(settings, ['bed_temperature', 'bed_temperature_initial_layer', 'textured_plate_temp']),
      };
    });
    return {
      slicer: activeExportProfile.targetSlicer || options.targetSlicer || 'auto',
      printerProfileName: active.machine?.name || '',
      processProfileName: active.process?.name || '',
      nozzleDiameterMm: numericProfileSetting(active.machine?.settings, ['nozzle_diameter']),
      layerHeightMm: numericProfileSetting(active.process?.settings, ['layer_height']),
      filaments,
    };
  }

  function hasCompleteFoldableProfiles(profile) {
    const active = profile?.activeProfiles;
    const machine = active?.machine?.settings;
    const process = active?.process?.settings;
    const filaments = Array.isArray(active?.filaments) ? active.filaments : [];
    const hasFilament = (record) => {
      const settings = record?.settings || {};
      const type = Array.isArray(settings.filament_type) ? settings.filament_type[0] : settings.filament_type;
      return Boolean(String(type || '').trim())
        && (numberProfileValue(settings, 'nozzle_temperature') || numberProfileValue(settings, 'nozzle_temperature_initial_layer'))
        && (numberProfileValue(settings, 'bed_temperature') || numberProfileValue(settings, 'bed_temperature_initial_layer') || numberProfileValue(settings, 'textured_plate_temp'));
    };
    const selected = active?.selected || {};
    return profile?.ok === true && profile?.profileSettingsComplete === true && active?.complete === true
      && Boolean(active?.machine?.name && machine && Object.keys(machine).length)
      && numberProfileValue(machine, 'nozzle_diameter') && numberProfileValue(machine, 'printable_height')
      && Boolean(machine.printer_model || active.machine.name)
      && Boolean(active?.process?.name && process && Object.keys(process).length)
      && numberProfileValue(process, 'layer_height')
      && (process.wall_loops !== undefined && Number.isFinite(Number(process.wall_loops)))
      && String(selected.machine || '').trim() === String(active.machine.name || '').trim()
      && String(selected.process || '').trim() === String(active.process.name || '').trim()
      && filaments.length > 0 && filaments.every(hasFilament);
  }

  async function loadActiveFoldableProfiles({ silent = false } = {}) {
    const target = String(options.targetSlicer || 'snapmaker');
    if (!silent) {
      const profileStatus = $('foldable-profile-status');
      if (profileStatus) { profileStatus.textContent = translate('Leyendo los perfiles del laminador seleccionado…'); profileStatus.dataset.kind = 'loading'; }
    }
    const response = await requestActiveBedProfile(target);
    if (response.desktopBridgeAvailable !== true) {
      activeExportProfile = null;
      const message = 'El puente de escritorio del laminador no está disponible. Se podrá exportar el 3MF sin perfiles reales.';
      const profileStatus = $('foldable-profile-status');
      if (profileStatus) { profileStatus.textContent = translate(message); profileStatus.dataset.kind = 'warning'; }
      if (!silent) status(message, 'warning');
      return null;
    }
    if (!hasCompleteFoldableProfiles(response.profile)) {
      activeExportProfile = null;
      const message = response.profile?.error || 'No se exportará un 3MF genérico sin parámetros de impresión. Comprueba que la máquina, el proceso y los filamentos están guardados en el laminador.';
      const profileStatus = $('foldable-profile-status');
      if (profileStatus) { profileStatus.textContent = translate(message); profileStatus.dataset.kind = 'error'; }
      throw new Error(message);
    }
    activeExportProfile = { ...response.profile, targetSlicer: target };
    if (assembly) {
      assemblyGuide = buildFoldableAssemblyGuide(assembly);
      assemblyStepIndex = 0;
      stopAssemblyGuideAnimation();
      layout = createFoldablePrintLayout(assembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options.targetSlicer });
      selectedPrintPlate = 0;
      renderWarnings([...assembly.warnings, ...layout.warnings]);
      updateViewer();
    }
    const active = activeExportProfile.activeProfiles;
    const message = `Perfiles completos listos · Máquina: ${active.machine.name} · Proceso: ${active.process.name} · Filamentos: ${active.filaments.map((item) => item.name).join(', ')}`;
    const profileStatus = $('foldable-profile-status');
    if (profileStatus) { profileStatus.textContent = translate('Perfiles completos listos · Máquina: {machine} · Proceso: {process} · Filamentos: {filaments}').replace('{machine}', active.machine.name).replace('{process}', active.process.name).replace('{filaments}', active.filaments.map((item) => item.name).join(', ')); profileStatus.dataset.kind = 'success'; }
    if (!silent) status(message, 'success');
    return activeExportProfile;
  }

  async function export3mf() {
    if (!ensureGenerated()) { status('No hay un diseño generado para exportar.', 'error'); return; }
    try {
      let profile = activeExportProfile?.targetSlicer === options.targetSlicer ? activeExportProfile : null;
      if (!profile) profile = await loadActiveFoldableProfiles({ silent: true });
      const activeProfiles = profile?.activeProfiles ?? null;
      const bedProfile = profile ? { ...profile, activeProfiles } : null;
      const exportAssembly = { ...assembly, options: { ...assembly.options, openingProgress: options.openingProgress, telescopicProgress: options.telescopicProgress, handleProgress: options.handleProgress, tubeLockProgress: options.tubeLockProgress, accordionHandleProgress: options.accordionHandleProgress, accordionLockProgress: options.accordionLockProgress, tubeSeatEngaged: options.tubeSeatEngaged, tubeSeatReleaseProgress: options.tubeSeatReleaseProgress, targetSlicer: options.targetSlicer, bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm } };
      const project = assembly.model === 'antena'
        ? createFoldableAntennaTower3MF(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, targetSlicer: options.targetSlicer, bedProfile, activeProfiles })
        : assembly.model === 'compacto'
          ? createFoldableCompactTower3MF(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, targetSlicer: options.targetSlicer, bedProfile, activeProfiles })
          : createFoldable3MF(exportAssembly, { bedWidthMm: options.bedWidthMm, bedDepthMm: options.bedDepthMm, targetSlicer: options.targetSlicer, bedProfile, activeProfiles, requireCompleteProfiles: Boolean(profile) });
      layout = project.layout; selectedPrintPlate = 0; updateViewer();
      downloadBlob(new Blob([project.data], { type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml' }), `${safeFilename(options.name)}-${safeFilename(options.targetSlicer)}.3mf`);
      if (project.profilesIncluded) status('Proyecto 3MF generado correctamente.', 'success');
      else status('Proyecto 3MF generado correctamente. No se pudieron leer perfiles reales del laminador.', 'warning');
      renderWarnings(assembly.warnings);
    } catch (error) {
      status(error?.message || 'No se pudo generar el proyecto 3MF.', 'error');
    }
  }

  function saveJson() {
    if (!ensureGenerated()) return;
    const savedOptions = { ...assembly.options, openingProgress: options.openingProgress, telescopicProgress: options.telescopicProgress, handleProgress: options.handleProgress, tubeLockProgress: options.tubeLockProgress, accordionHandleProgress: options.accordionHandleProgress, accordionLockProgress: options.accordionLockProgress, tubeSeatEngaged: options.tubeSeatEngaged, tubeSeatReleaseProgress: options.tubeSeatReleaseProgress };
    const payload = createFoldableProjectJson({ ...assembly, options: savedOptions });
    downloadBlob(new Blob([payload], { type: 'application/json;charset=utf-8' }), `${safeFilename(options.name)}.moldlab-foldable.json`);
    explicitProjectPose = captureProjectPose(savedOptions);
    status('Proyecto JSON guardado.', 'success');
  }

  async function refreshSavedWorks() {
    const list = $('foldable-saved-list');
    if (!list) return;
    try {
      status('Cargando diseños guardados…', 'loading');
      const rows = await requestDb('all', { store: 'lista' });
      const works = (Array.isArray(rows) ? rows : []).map((value) => {
        try { return JSON.parse(value); } catch { return null; }
      }).filter((item) => item?.tool === 'disenos-plegables' && typeof item.id === 'string');
      list.replaceChildren();
      if (!works.length) {
        const empty = document.createElement('p');
        empty.textContent = translate('Todavía no hay diseños plegables guardados. Guarda un proyecto para que aparezca aquí.');
        list.append(empty);
      }
      for (const work of works) {
        const row = document.createElement('div'); row.className = 'foldable-saved-row';
        const info = document.createElement('div');
        const name = document.createElement('strong'); name.textContent = work.name || translate('Diseños plegables');
        const meta = document.createElement('small');
        const stamp = work.updatedAt ? new Date(work.updatedAt) : null;
        meta.textContent = stamp && Number.isFinite(stamp.getTime()) ? `${translate('Última modificación')}: ${stamp.toLocaleString()}` : translate('Guardado en SQLite');
        info.append(name, meta);
        const open = document.createElement('button'); open.type = 'button'; open.className = 'button button-quiet';
        open.textContent = translate('Cargar diseño');
        open.addEventListener('click', () => { void loadSavedWork(work.id); });
        row.append(info, open); list.append(row);
      }
      status('', 'info');
    } catch (error) {
      list.textContent = translate('No se han podido consultar los diseños guardados.');
      status(`${translate('No se han podido consultar los diseños guardados.')}: ${error.message}`, 'error');
    }
  }

  async function refreshSavedCalibrations() {
    const list = $('foldable-calibration-saved-list');
    if (!list) return;
    try {
      const rows = await requestDb('all', { store: 'lista' });
      const profiles = (Array.isArray(rows) ? rows : []).map((value) => {
        try { return JSON.parse(value); } catch { return null; }
      }).filter((item) => item?.tool === 'disenos-plegables-calibration' && typeof item.id === 'string');
      const testCalibration = $('foldable-test-calibration');
      if (testCalibration) {
        const selected = testCalibration.value;
        testCalibration.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = translate('Selecciona una calibración guardada');
        testCalibration.append(placeholder);
        for (const profile of profiles) {
          const option = document.createElement('option');
          option.value = profile.id;
          option.textContent = `${profile.printerName || translate('Impresora sin especificar')} · ${profile.materialName || translate('Material sin especificar')} · ${Number(profile.radialClearanceMm).toFixed(2)} mm`;
          testCalibration.append(option);
        }
        if (profiles.some((profile) => profile.id === selected)) testCalibration.value = selected;
      }
      list.replaceChildren();
      if (!profiles.length) {
        const empty = document.createElement('p');
        empty.textContent = translate('No hay calibraciones guardadas. Imprime una probeta y registra el resultado.');
        list.append(empty);
        return;
      }
      for (const item of profiles.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))) ) {
        const row = document.createElement('div'); row.className = 'foldable-saved-row';
        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = `${item.printerName || translate('Impresora sin especificar')} · ${item.materialName || translate('Material sin especificar')}`;
        const meta = document.createElement('small');
        const conditions = item.printConditions || {};
        const conditionSummary = [];
        if (conditions.printerProfileName) conditionSummary.push(`${translate('Perfil de máquina')}: ${conditions.printerProfileName}`);
        if (conditions.processProfileName) conditionSummary.push(`${translate('Perfil de proceso')}: ${conditions.processProfileName}`);
        if (Number.isFinite(Number(conditions.nozzleDiameterMm)) && Number(conditions.nozzleDiameterMm) > 0) conditionSummary.push(`${translate('Boquilla')}: ${Number(conditions.nozzleDiameterMm).toFixed(2)} mm`);
        if (Number.isFinite(Number(conditions.layerHeightMm)) && Number(conditions.layerHeightMm) > 0) conditionSummary.push(`${translate('Altura de capa')}: ${Number(conditions.layerHeightMm).toFixed(2)} mm`);
        const firstFilament = conditions.filaments?.[0];
        if (firstFilament?.nozzleTemperatureC != null && Number.isFinite(Number(firstFilament.nozzleTemperatureC))) conditionSummary.push(`${translate('Temperatura de boquilla')}: ${Number(firstFilament.nozzleTemperatureC).toFixed(0)} °C`);
        if (firstFilament?.bedTemperatureC != null && Number.isFinite(Number(firstFilament.bedTemperatureC))) conditionSummary.push(`${translate('Temperatura de cama')}: ${Number(firstFilament.bedTemperatureC).toFixed(0)} °C`);
        meta.textContent = [`${Number(item.radialClearanceMm).toFixed(2)} mm ${translate('Holgura radial')}`, ...conditionSummary, item.updatedAt ? new Date(item.updatedAt).toLocaleString() : translate('Guardado en SQLite')].join(' · ');
        info.append(title, meta);
        const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'button button-quiet';
        apply.textContent = translate('Aplicar al diseño');
        apply.addEventListener('click', () => { void applySavedCalibration(item.id); });
        row.append(info, apply); list.append(row);
      }
    } catch (error) {
      list.textContent = translate('No se han podido consultar los diseños guardados.');
      status(`${translate('No se han podido consultar los diseños guardados.')}: ${error.message}`, 'error');
    }
  }

  async function saveCalibrationProfile() {
    const sampleIndex = Number($('foldable-calibration-sample')?.value);
    const sample = lastCalibrationKit?.samples?.find((item) => item.index === sampleIndex);
    if (!sample) { status('Selecciona la muestra que ha funcionado mejor.', 'warning'); return; }
    try {
      const profile = createFoldableCalibrationProfile({
        sampleIndex: sample.index,
        radialClearanceMm: sample.radialClearanceMm,
        pinDiameterMm: sample.pinDiameterMm,
        printerName: $('foldable-calibration-printer')?.value,
        materialName: $('foldable-calibration-material')?.value,
        slicer: options.targetSlicer,
        projectName: options.name,
        printConditions: activeFoldablePrintConditions(),
      });
      const id = `foldable-calibration-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const metadata = {
        id, name: `${profile.context.printerName} · ${profile.context.materialName}`,
        tool: 'disenos-plegables-calibration', updatedAt: profile.createdAt,
        printerName: profile.context.printerName, materialName: profile.context.materialName,
        radialClearanceMm: profile.calibration.radialClearanceMm,
        sampleIndex: profile.calibration.sampleIndex,
        printConditions: profile.context.printConditions,
        schema: profile.schema, schemaVersion: profile.schemaVersion,
      };
      const data = { schema: 'moldlab-foldable-calibration-record-1.0', metadata, profile };
      await requestDb('write', { ops: [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ] });
      status('Calibración guardada en SQLite.', 'success');
      await refreshSavedCalibrations();
    } catch (error) {
      status(`${translate('No se ha podido guardar la calibración.')}: ${error.message}`, 'error');
    }
  }

  async function applySavedCalibration(id) {
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('El perfil de calibración guardado no es válido.'));
      const data = JSON.parse(raw);
      if (data?.schema !== 'moldlab-foldable-calibration-record-1.0') throw new Error(translate('El perfil de calibración guardado no es válido.'));
      const parsed = parseFoldableCalibrationProfile(data.profile);
      if (!parsed.valid) throw new Error(parsed.errors.map((item) => item.message).join(' '));
      const compatibility = compareFoldableCalibrationContext(parsed.profile, activeFoldablePrintConditions());
      if (compatibility.status === 'different') {
        const details = compatibility.differences.join(', ');
        const prompt = translate('La calibración guardada se obtuvo con condiciones de impresión diferentes ({details}). ¿Quieres aplicarla de todos modos?').replace('{details}', details);
        if (!window.confirm(prompt)) { status(translate('Calibración no aplicada porque se canceló la confirmación.'), 'warning'); return; }
      } else if (compatibility.status === 'unverified') {
        if (!window.confirm(translate('No se puede comprobar que la calibración guardada corresponda al perfil activo. ¿Quieres aplicarla igualmente?'))) {
          status(translate('Calibración no aplicada porque se canceló la confirmación.'), 'warning');
          return;
        }
      }
      const next = applyFoldableCalibrationProfile(parsed.profile, readOptions());
      setOptions(next);
      if (!generate()) throw new Error(translate('No se ha podido aplicar la calibración.'));
      status(translate('Calibración aplicada. Regenera la geometría y guarda el proyecto para conservar el ajuste.'), 'success');
    } catch (error) {
      status(`${translate('No se ha podido aplicar la calibración.')}: ${error.message}`, 'error');
    }
  }

  function localDateValue() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  async function saveMechanicalTestReport() {
    const calibrationId = $('foldable-test-calibration')?.value || '';
    if (!$('foldable-test-date')?.value) { status(translate('Introduzca una fecha de prueba válida.'), 'warning'); return; }
    if (!calibrationId) { status(translate('No se ha seleccionado una calibración válida para esta prueba.'), 'warning'); return; }
    try {
      const raw = await requestDb('read', { store: 'datos', id: calibrationId });
      if (!raw) throw new Error(translate('No se ha seleccionado una calibración válida para esta prueba.'));
      const calibrationData = JSON.parse(raw);
      if (calibrationData?.schema !== 'moldlab-foldable-calibration-record-1.0') throw new Error(translate('No se ha seleccionado una calibración válida para esta prueba.'));
      const parsedCalibration = parseFoldableCalibrationProfile(calibrationData.profile);
      if (!parsedCalibration.valid) throw new Error(parsedCalibration.errors.map((item) => item.message).join(' '));
      const report = createFoldableMechanicalTestReport({
        calibrationId,
        calibrationProfile: parsedCalibration.profile,
        testDate: $('foldable-test-date')?.value,
        articulationMovement: $('foldable-test-movement')?.value,
        pinRetention: $('foldable-test-retention')?.value,
        measuredRadialClearanceMm: $('foldable-test-clearance')?.value,
        cyclesTested: $('foldable-test-cycles')?.value ?? 0,
        wearLevel: $('foldable-test-wear')?.value,
        manualAssessment: $('foldable-test-assessment')?.value,
        notes: $('foldable-test-notes')?.value,
        testProtocol: {
          mountingCondition: $('foldable-test-mounting')?.value,
          fixtureDescription: $('foldable-test-fixture')?.value,
          loadAppliedN: $('foldable-test-load')?.value,
          loadDirection: $('foldable-test-load-direction')?.value,
          cycleMethod: $('foldable-test-cycle-method')?.value,
        },
      });
      const id = `foldable-mechanical-test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const fingerprint = fingerprintFoldableMechanicalTestReport(report);
      const metadata = buildMechanicalTestMetadata(report, id, { fingerprint });
      const data = { schema: 'moldlab-foldable-mechanical-test-record-1.0', metadata, report };
      await requestDb('write', { ops: [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ] });
      status(translate('El informe se ha guardado en SQLite.'), 'success');
      await refreshSavedMechanicalTests();
    } catch (error) {
      status(`${translate('No se ha podido guardar el informe mecánico.')}: ${error.message}`, 'error');
    }
  }

  async function toggleMechanicalTestDetails(id, detailsNode, button) {
    if (!detailsNode || !button) return;
    if (!detailsNode.hidden) {
      detailsNode.hidden = true;
      button.textContent = translate('Ver informe');
      return;
    }
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('No se ha podido cargar el informe.'));
      const data = JSON.parse(raw);
      if (data?.schema !== 'moldlab-foldable-mechanical-test-record-1.0') throw new Error(translate('No se ha podido cargar el informe.'));
      const parsed = parseFoldableMechanicalTestReport(data.report);
      if (!parsed.valid) throw new Error(parsed.errors.map((item) => item.message).join(' '));
      const report = parsed.report;
      const observations = report.observations;
      const labels = [
        `${translate('Calibración de origen')}: ${report.calibration.id}`,
        `${translate('Muestra utilizada')}: ${report.calibration.snapshot.calibration.sampleIndex}`,
        `${translate('Resultado del giro')}: ${translate(observations.articulationMovement === 'free' ? 'Giro libre' : observations.articulationMovement === 'resistance' ? 'Giro con resistencia' : 'Bloqueado')}`,
        `${translate('Retención')}: ${translate(observations.pinRetention === 'secure' ? 'Firme' : observations.pinRetention === 'loose' ? 'Floja' : 'No retiene')}`,
        `${translate('Holgura radial medida')}: ${observations.measuredRadialClearanceMm === null ? '—' : `${observations.measuredRadialClearanceMm.toFixed(3)} mm`}`,
        `${translate('Ciclos registrados')}: ${observations.cyclesTested}`,
        `${translate('Condición de montaje')}: ${translate(({ assembled: 'Montaje final', fixture: 'Fijado en soporte de ensayo', handheld: 'Sujeto manualmente', other: 'Otro montaje', not_recorded: 'No registrado' })[report.testProtocol.mountingCondition])}`, 
        `${translate('Soporte de ensayo')}: ${report.testProtocol.fixtureDescription || '—'}`,
        `${translate('Carga aplicada')}: ${report.testProtocol.loadAppliedN === null ? translate(report.testProtocol.loadDirection === 'not_recorded' ? 'No registrado' : 'Sin carga aplicada') : `${report.testProtocol.loadAppliedN.toFixed(2)} N · ${translate(({ axial: 'Axial', radial: 'Radial', tangential: 'Tangencial' })[report.testProtocol.loadDirection])}`}`, 
        `${translate('Método de ciclos')}: ${translate(({ manual: 'Manual', slow: 'Lento y controlado', continuous: 'Continuo', not_tested: 'No se han probado ciclos', not_recorded: 'No registrado' })[report.testProtocol.cycleMethod])}`, 
        `${translate('Desgaste')}: ${translate(({ none: 'Sin desgaste visible', light: 'Leve', moderate: 'Moderado', severe: 'Severo' })[observations.wearLevel])}`,
        `${translate('Valoración manual')}: ${translate(({ accepted: 'Apto según comprobación manual', adjustment: 'Requiere ajuste', rejected: 'No apto' })[observations.manualAssessment])}`,
        observations.notes,
        translate('Este registro conserva observaciones introducidas por el usuario. No certifica resistencia, carga máxima ni vida útil.'),
      ].filter(Boolean);
      detailsNode.replaceChildren();
      for (const line of labels) {
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        detailsNode.append(paragraph);
      }
      detailsNode.hidden = false;
      button.textContent = translate('Ocultar informe');
    } catch (error) {
      status(`${translate('No se ha podido cargar el informe.')}: ${error.message}`, 'error');
    }
  }

  function setMechanicalToolsStatus(message, kind = 'info') {
    const node = $('foldable-report-tools-status');
    if (!node) return;
    node.textContent = translate(message);
    node.dataset.kind = kind;
  }

  function buildMechanicalTestMetadata(report, id, { imported = false, sourceRecordId = '', fingerprint = '' } = {}) {
    const context = getFoldableMechanicalTestContext(report);
    const snapshot = report.calibration.snapshot;
    return {
      id,
      name: `${context.printerName || translate('Impresora sin especificar')} · ${context.materialName || translate('Material sin especificar')}`,
      tool: 'disenos-plegables-mechanical-test',
      updatedAt: report.createdAt,
      testDate: report.testDate,
      calibrationId: report.calibration.id,
      sampleIndex: context.sampleIndex,
      radialClearanceMm: context.radialClearanceMm,
      printerName: context.printerName,
      materialName: context.materialName,
      slicer: context.slicer,
      printerProfileName: context.printerProfileName,
      processProfileName: context.processProfileName,
      nozzleDiameterMm: context.nozzleDiameterMm,
      layerHeightMm: context.layerHeightMm,
      profileFilterKey: context.profileFilterKey,
      profileLabel: context.profileLabel,
      calibrationFilterKey: context.calibrationFilterKey,
      calibrationLabel: context.calibrationLabel,
      filamentProfiles: context.filaments.map((item) => item.profileName || item.type).filter(Boolean),
      articulationMovement: report.observations.articulationMovement,
      pinRetention: report.observations.pinRetention,
      cyclesTested: report.observations.cyclesTested,
      wearLevel: report.observations.wearLevel,
      manualAssessment: report.observations.manualAssessment,
      imported,
      sourceRecordId: cleanReportText(sourceRecordId, 160),
      fingerprint,
      calibrationSnapshotSchema: snapshot.schema,
    };
  }

  function cleanReportText(value, maxLength = 160) {
    return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, maxLength);
  }

  function setReportSelectOptions(select, values, firstLabel = 'Todos') {
    if (!select) return;
    const previous = select.value;
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = '';
    first.textContent = translate(firstLabel);
    select.append(first);
    for (const item of values) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      select.append(option);
    }
    if (values.some((item) => item.value === previous)) select.value = previous;
  }

  function updateMechanicalReportFilterOptions() {
    const unique = (key, labelKey = key) => {
      const map = new Map();
      for (const entry of savedMechanicalTestEntries) {
        const context = entry.context;
        const value = context[key];
        if (value) map.set(value, context[labelKey] || value);
      }
      return [...map.entries()].map(([value, label]) => ({ value, label: String(label) })).sort((a, b) => a.label.localeCompare(b.label));
    };
    setReportSelectOptions($('foldable-report-filter-printer'), unique('printerName'));
    setReportSelectOptions($('foldable-report-filter-material'), unique('materialName'));
    setReportSelectOptions($('foldable-report-filter-profile'), unique('profileFilterKey', 'profileLabel'));
    setReportSelectOptions($('foldable-report-filter-calibration'), unique('calibrationFilterKey', 'calibrationLabel'));
  }

  function updateMechanicalReportCompareOptions() {
    const options = savedMechanicalTestEntries.map((entry) => {
      const stamp = new Date(entry.report.testDate);
      const date = Number.isFinite(stamp.getTime()) ? stamp.toLocaleDateString() : '';
      return { value: entry.id, label: `${entry.metadata.name || translate('Informe mecánico')} · ${date} · ${Number(entry.report.observations.cyclesTested) || 0} ${translate('Ciclos registrados')}` };
    });
    setReportSelectOptions($('foldable-report-compare-left'), options, 'Selecciona un informe');
    setReportSelectOptions($('foldable-report-compare-right'), options, 'Selecciona un informe');
    const left = $('foldable-report-compare-left')?.value || '';
    const right = $('foldable-report-compare-right')?.value || '';
    const compareButton = $('foldable-report-compare');
    if (compareButton) compareButton.disabled = savedMechanicalTestEntries.length < 2 || !left || !right || left === right;
    const comparisonOutput = $('foldable-report-comparison-result');
    if (comparisonOutput) { comparisonOutput.hidden = true; comparisonOutput.replaceChildren(); }
  }

  function currentMechanicalReportFilters() {
    return {
      printer: $('foldable-report-filter-printer')?.value || '',
      material: $('foldable-report-filter-material')?.value || '',
      profile: $('foldable-report-filter-profile')?.value || '',
      calibration: $('foldable-report-filter-calibration')?.value || '',
    };
  }

  function getVisibleMechanicalReportEntries() {
    return filterFoldableMechanicalTestEntries(savedMechanicalTestEntries, currentMechanicalReportFilters());
  }

  function getSelectedMechanicalReportEntries() {
    return savedMechanicalTestEntries.filter((entry) => selectedMechanicalReportIds.has(entry.id));
  }

  function updateMechanicalSelectionControls() {
    const selected = getSelectedMechanicalReportEntries();
    const count = $('foldable-report-selection-count');
    if (count) count.textContent = translate('Informes seleccionados: {count}').replace('{count}', String(selected.length));
    const disabled = selected.length === 0;
    for (const id of ['foldable-export-selected-mechanical-reports', 'foldable-export-mechanical-report-html']) {
      const button = $(id);
      if (button) button.disabled = disabled;
    }
    const selectVisible = $('foldable-select-visible-mechanical-reports');
    if (selectVisible) selectVisible.disabled = getVisibleMechanicalReportEntries().length === 0;
    const clearSelection = $('foldable-clear-mechanical-report-selection');
    if (clearSelection) clearSelection.disabled = disabled;
  }

  function selectVisibleMechanicalReports() {
    for (const entry of getVisibleMechanicalReportEntries()) selectedMechanicalReportIds.add(entry.id);
    renderSavedMechanicalReportList();
    updateMechanicalSelectionControls();
  }

  function clearMechanicalReportSelection() {
    selectedMechanicalReportIds.clear();
    renderSavedMechanicalReportList();
    updateMechanicalSelectionControls();
  }

  function escapeMechanicalReportHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function renderSavedMechanicalReportList() {
    const list = $('foldable-mechanical-test-list');
    if (!list) return;
    list.replaceChildren();
    if (!savedMechanicalTestEntries.length) {
      const empty = document.createElement('p');
      empty.textContent = translate('Todavía no hay pruebas mecánicas registradas.');
      list.append(empty);
      updateMechanicalSelectionControls();
      return;
    }
    const filtered = getVisibleMechanicalReportEntries();
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.textContent = translate('No hay informes que coincidan con los filtros.');
      list.append(empty);
      updateMechanicalSelectionControls();
      return;
    }
    for (const entry of filtered.sort((a, b) => String(b.report.testDate || b.report.createdAt || '').localeCompare(String(a.report.testDate || a.report.createdAt || '')))) {
      const item = entry.metadata;
      const report = entry.report;
      const context = entry.context;
      const row = document.createElement('div'); row.className = 'foldable-saved-row foldable-mechanical-test-row';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${item.name || translate('Informe mecánico')}${item.imported ? ` · ${translate('Registro importado')}` : ''}`;
      const meta = document.createElement('small');
      const stamp = report.testDate ? new Date(report.testDate) : null;
      const dateLabel = stamp && Number.isFinite(stamp.getTime()) ? stamp.toLocaleDateString() : '';
      const clearance = Number.isFinite(context.radialClearanceMm) ? `${context.radialClearanceMm.toFixed(2)} mm ${translate('Holgura radial')}` : '';
      meta.textContent = [dateLabel, context.printerName, context.materialName, clearance, `${Number(report.observations.cyclesTested) || 0} ${translate('Ciclos registrados')}`, translate(({ accepted: 'Apto según comprobación manual', adjustment: 'Requiere ajuste', rejected: 'No apto' })[report.observations.manualAssessment] || 'Informe mecánico')].filter(Boolean).join(' · ');
      info.append(title, meta);
      const actions = document.createElement('div'); actions.className = 'foldable-saved-actions';
      const selectLabel = document.createElement('label'); selectLabel.className = 'foldable-report-select-label';
      const selectCheckbox = document.createElement('input'); selectCheckbox.type = 'checkbox'; selectCheckbox.checked = selectedMechanicalReportIds.has(entry.id);
      selectCheckbox.setAttribute('aria-label', `${translate('Seleccionar para exportar')}: ${item.name || translate('Informe mecánico')}`);
      selectCheckbox.addEventListener('change', () => {
        if (selectCheckbox.checked) selectedMechanicalReportIds.add(entry.id);
        else selectedMechanicalReportIds.delete(entry.id);
        updateMechanicalSelectionControls();
      });
      const selectText = document.createElement('span'); selectText.textContent = translate('Seleccionar para exportar');
      selectLabel.append(selectCheckbox, selectText);
      const view = document.createElement('button'); view.type = 'button'; view.className = 'button button-quiet'; view.textContent = translate('Ver informe');
      const details = document.createElement('div'); details.className = 'foldable-mechanical-test-details'; details.hidden = true;
      view.addEventListener('click', () => { void toggleMechanicalTestDetails(entry.id, details, view); });
      const exportButton = document.createElement('button'); exportButton.type = 'button'; exportButton.className = 'button button-quiet'; exportButton.textContent = translate('Exportar informe JSON');
      exportButton.addEventListener('click', () => { void exportMechanicalTestReport(entry.id, item.name || 'prueba-mecanica'); });
      actions.append(selectLabel, view, exportButton);
      row.append(info, actions);
      list.append(row, details);
    }
    updateMechanicalSelectionControls();
  }

  function formatMechanicalComparisonValue(field, value) {
    if (value === null || value === undefined || value === '') return translate('No registrado');
    const labels = {
      articulationMovement: { free: 'Giro libre', resistance: 'Giro con resistencia', blocked: 'Bloqueado' },
      pinRetention: { secure: 'Firme', loose: 'Floja', missing: 'No retiene' },
      wearLevel: { none: 'Sin desgaste visible', light: 'Leve', moderate: 'Moderado', severe: 'Severo' },
      loadAppliedN: { none: 'Sin carga aplicada', not_recorded: 'No registrado' },
      manualAssessment: { accepted: 'Apto según comprobación manual', adjustment: 'Requiere ajuste', rejected: 'No apto' },
      loadDirection: { none: 'Sin carga aplicada', not_recorded: 'No registrado', axial: 'Axial', radial: 'Radial', tangential: 'Tangencial' },
      cycleMethod: { manual: 'Manual', slow: 'Lento y controlado', continuous: 'Continuo', not_tested: 'No se han probado ciclos', not_recorded: 'No registrado' },
    };
    if (labels[field]?.[value]) return translate(labels[field][value]);
    if (typeof value === 'number') {
      const unit = field === 'cyclesTested' || field === 'sampleIndex' ? '' : field === 'loadAppliedN' ? ' N' : ' mm';
      return `${value}${unit}`;
    }
    if (field === 'filaments') {
      try {
        const values = JSON.parse(value);
        return Array.isArray(values) ? values.map((item) => `${item.profileName || item.type || translate('Filamento')} (${item.nozzleTemperatureC ?? '—'} / ${item.bedTemperatureC ?? '—'} °C)`).join(', ') || translate('No registrado') : String(value);
      } catch { return String(value); }
    }
    return String(value);
  }

  function renderMechanicalComparison() {
    const output = $('foldable-report-comparison-result');
    const leftId = $('foldable-report-compare-left')?.value || '';
    const rightId = $('foldable-report-compare-right')?.value || '';
    const compareButton = $('foldable-report-compare');
    if (compareButton) compareButton.disabled = savedMechanicalTestEntries.length < 2 || !leftId || !rightId || leftId === rightId;
    if (!output) return;
    if (!leftId || !rightId || leftId === rightId) {
      output.hidden = true;
      output.replaceChildren();
      if (leftId && rightId && leftId === rightId) setMechanicalToolsStatus('No se han seleccionado dos informes diferentes.', 'warning');
      return;
    }
    const left = savedMechanicalTestEntries.find((entry) => entry.id === leftId);
    const right = savedMechanicalTestEntries.find((entry) => entry.id === rightId);
    if (!left || !right) return;
    try {
      const result = compareFoldableMechanicalTestReports(left.report, right.report);
      output.replaceChildren();
      const title = document.createElement('h5'); title.textContent = translate('Comparación descriptiva'); output.append(title);
      const contextMessage = result.contextStatus === 'same' ? 'Mismo contexto de impresión y calibración.'
        : result.contextStatus === 'different' ? 'Los contextos de impresión o calibración son distintos; compara con cautela.'
          : 'Hay datos de contexto sin registrar; la comparación no puede considerarse equivalente.';
      const note = document.createElement('p'); note.textContent = translate(contextMessage); output.append(note);
      const renderGroup = (heading, values) => {
        const groupTitle = document.createElement('h5'); groupTitle.textContent = translate(heading); output.append(groupTitle);
        const grid = document.createElement('div'); grid.className = 'foldable-report-comparison-grid';
        for (const header of ['Dato', left.metadata.name || translate('Primer informe'), right.metadata.name || translate('Segundo informe')]) {
          const node = document.createElement('strong'); node.textContent = header === 'Dato' ? translate(header) : header; grid.append(node);
        }
        for (const item of values) {
          const label = document.createElement('span');
          const stateLabel = item.status === 'different' ? 'Diferente' : item.status === 'same' ? 'Igual' : 'No registrado';
          label.textContent = `${translate(item.label)} · ${translate(stateLabel)}`;
          label.title = translate(stateLabel);
          grid.append(label);
          const leftNode = document.createElement('span'); leftNode.textContent = formatMechanicalComparisonValue(item.field, item.left); leftNode.className = item.status === 'different' ? 'is-different' : item.status === 'unverified' ? 'is-unverified' : ''; grid.append(leftNode);
          const rightNode = document.createElement('span'); rightNode.textContent = formatMechanicalComparisonValue(item.field, item.right); rightNode.className = item.status === 'different' ? 'is-different' : item.status === 'unverified' ? 'is-unverified' : ''; grid.append(rightNode);
        }
        output.append(grid);
      };
      renderGroup('Contexto de fabricación', result.context);
      renderGroup('Protocolo de ensayo', result.protocol);
      renderGroup('Observaciones registradas', result.observations);
      const disclaimer = document.createElement('p'); disclaimer.textContent = translate('Comparación descriptiva de datos registrados. Las diferencias no demuestran causalidad, resistencia ni vida útil.'); output.append(disclaimer);
      output.hidden = false;
      setMechanicalToolsStatus('Comparación descriptiva generada.', 'success');
    } catch (error) {
      setMechanicalToolsStatus(`${translate('No se ha podido comparar los informes.')}: ${error.message}`, 'error');
    }
  }

  function formatMechanicalReportDate(value) {
    if (!value) return translate('No registrado');
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString() : translate('No registrado');
  }

  function renderMechanicalProfileSummary() {
    const container = $('foldable-report-profile-summary');
    if (!container) return;
    container.replaceChildren();
    const summaries = summarizeFoldableMechanicalTestsByProfile(savedMechanicalTestEntries);
    if (!summaries.length) {
      const empty = document.createElement('p');
      empty.textContent = translate('No hay informes para resumir.');
      container.append(empty);
      return;
    }
    for (const summary of summaries) {
      const card = document.createElement('article');
      card.className = 'foldable-report-summary-row';
      const title = document.createElement('strong');
      title.textContent = [summary.printerName || translate('Impresora sin especificar'), summary.materialName || translate('Material sin especificar')].join(' · ');
      const profile = document.createElement('small');
      profile.textContent = summary.profileLabel;
      const metrics = document.createElement('p');
      const cycleRange = summary.cycles.count ? `${summary.cycles.min} / ${summary.cycles.max}` : '—';
      const clearance = summary.measuredRadialClearanceMm.count
        ? `${summary.measuredRadialClearanceMm.min.toFixed(3)} / ${summary.measuredRadialClearanceMm.mean.toFixed(3)} / ${summary.measuredRadialClearanceMm.max.toFixed(3)}`
        : translate('No se han medido holguras radiales.');
      metrics.textContent = [
        `${translate('Informes')}: ${summary.reportCount}`,
        `${translate('Calibraciones')}: ${summary.calibrationCount}`,
        `${translate('Ciclos min. / máx.')}: ${cycleRange}`,
        `${translate('Holgura medida min. / media / máx. (mm)')}: ${clearance}`,
        `${translate('Protocolos distintos')}: ${summary.protocolVariantCount}`,
        `${translate('Valoraciones')}: ${Object.entries(summary.manualAssessments).map(([key, count]) => `${translate(({ accepted: 'Apto según comprobación manual', adjustment: 'Requiere ajuste', rejected: 'No apto' })[key] || 'No registrado')} ${count}`).join(' · ') || '—'}`,
      ].join(' · ');
      const dates = document.createElement('small');
      dates.textContent = `${translate('Primera prueba')}: ${formatMechanicalReportDate(summary.firstTestDate)} · ${translate('Última prueba')}: ${formatMechanicalReportDate(summary.lastTestDate)}`;
      card.append(title, profile, metrics, dates);
      container.append(card);
    }
  }

  function renderMechanicalProtocolMatrix() {
    const container = $('foldable-report-test-matrix');
    if (!container) return;
    container.replaceChildren();
    const rows = buildFoldableMechanicalTestMatrix(savedMechanicalTestEntries);
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.textContent = translate('No hay protocolos registrados para construir la matriz.');
      container.append(empty);
      return;
    }
    for (const item of rows) {
      const card = document.createElement('article');
      card.className = 'foldable-report-matrix-row';
      const heading = document.createElement('strong');
      heading.textContent = [item.printerName || translate('Impresora sin especificar'), item.materialName || translate('Material sin especificar')].join(' · ');
      const profile = document.createElement('small');
      profile.textContent = item.profileLabel;
      const mounting = ({ assembled: 'Montaje final', fixture: 'Fijado en soporte de ensayo', handheld: 'Sujeto manualmente', other: 'Otro montaje', not_recorded: 'No registrado' })[item.mountingCondition] || 'No registrado';
      const direction = ({ none: 'Sin carga aplicada', not_recorded: 'No registrado', axial: 'Axial', radial: 'Radial', tangential: 'Tangencial' })[item.loadDirection] || 'No registrado';
      const load = item.loadAppliedN === null ? translate(direction) : `${Number(item.loadAppliedN).toFixed(2)} N · ${translate(direction)}`;
      const method = ({ manual: 'Manual', slow: 'Lento y controlado', continuous: 'Continuo', not_tested: 'No se han probado ciclos', not_recorded: 'No registrado' })[item.cycleMethod] || 'No registrado';
      const protocol = document.createElement('p');
      protocol.textContent = [
        `${translate('Montaje')}: ${translate(mounting)}`,
        `${translate('Soporte')}: ${item.fixtureDescription || '—'}`,
        `${translate('Carga')}: ${load}`,
        `${translate('Método')}: ${translate(method)}`,
      ].join(' · ');
      const metrics = document.createElement('small');
      const cycleRange = item.minCycles === null ? '—' : `${item.minCycles}–${item.maxCycles}`;
      metrics.textContent = `${translate('Ensayos')}: ${item.reportCount} · ${translate('Rango de ciclos')}: ${cycleRange} · ${translate('Primera prueba')}: ${formatMechanicalReportDate(item.firstTestDate)} · ${translate('Última prueba')}: ${formatMechanicalReportDate(item.lastTestDate)}`;
      if (item.unverifiedFields.length) {
        const warning = document.createElement('small');
        warning.className = 'foldable-report-unverified';
        warning.textContent = `${translate('No registrado')}: ${item.unverifiedFields.map((field) => translate(({ mountingCondition: 'Condición de montaje', loadDirection: 'Dirección de carga', cycleMethod: 'Método de ciclos' })[field])).join(', ')}`;
        card.append(heading, profile, protocol, metrics, warning);
      } else card.append(heading, profile, protocol, metrics);
      container.append(card);
    }
  }

  function renderMechanicalReportAnalytics() {
    renderMechanicalProfileSummary();
    renderMechanicalProtocolMatrix();
  }

  async function exportMechanicalTestBatch() {
    if (!savedMechanicalTestEntries.length) {
      setMechanicalToolsStatus('No hay informes mecánicos para exportar.', 'warning');
      return;
    }
    try {
      const payload = createFoldableMechanicalTestBatchExport(savedMechanicalTestEntries, new Date());
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      if (blob.size > 20 * 1024 * 1024) throw new Error(translate('El conjunto supera el tamaño máximo permitido de 20 MB.'));
      const date = new Date().toISOString().slice(0, 10);
      const filename = `informes-mecanicos-moldlab-${date}.moldlab-mechanical-test-batch.json`;
      downloadBlob(blob, filename);
      setMechanicalToolsStatus('Conjunto de informes exportado.', 'success');
    } catch (error) {
      setMechanicalToolsStatus(`${translate('No se ha podido exportar el conjunto de informes.')}: ${error.message}`, 'error');
    }
  }

  async function exportSelectedMechanicalTestBatch() {
    const selected = getSelectedMechanicalReportEntries();
    if (!selected.length) {
      setMechanicalToolsStatus('No hay informes seleccionados para exportar.', 'warning');
      return;
    }
    try {
      const payload = createFoldableMechanicalTestBatchExport(selected, new Date());
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      if (blob.size > 20 * 1024 * 1024) throw new Error(translate('El conjunto seleccionado supera el tamaño máximo permitido de 20 MB.'));
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `informes-mecanicos-seleccion-${selected.length}-${date}.moldlab-mechanical-test-batch.json`);
      setMechanicalToolsStatus('Exportación de selección completada.', 'success');
    } catch (error) {
      setMechanicalToolsStatus(`${translate('No se ha podido exportar la selección.')}: ${error.message}`, 'error');
    }
  }

  async function exportSelectedMechanicalTestHtmlReport() {
    const selected = getSelectedMechanicalReportEntries().sort((a, b) => String(a.report.testDate || '').localeCompare(String(b.report.testDate || '')));
    if (!selected.length) {
      setMechanicalToolsStatus('No hay informes seleccionados para exportar.', 'warning');
      return;
    }
    try {
      const summaries = summarizeFoldableMechanicalTestsByProfile(selected);
      const matrix = buildFoldableMechanicalTestMatrix(selected);
      const cell = (value) => `<td>${escapeMechanicalReportHtml(value === null || value === undefined || value === '' ? translate('No registrado') : value)}</td>`;
      const summaryRows = summaries.map((item) => `<tr>${cell(item.printerName || translate('Impresora sin especificar'))}${cell(item.materialName || translate('Material sin especificar'))}${cell(item.profileLabel)}${cell(item.reportCount)}${cell(item.cycles.count ? `${item.cycles.min} / ${item.cycles.max}` : '—')}${cell(item.measuredRadialClearanceMm.count ? `${item.measuredRadialClearanceMm.min.toFixed(3)} / ${item.measuredRadialClearanceMm.mean.toFixed(3)} / ${item.measuredRadialClearanceMm.max.toFixed(3)} mm` : translate('No se han medido holguras radiales.'))}</tr>`).join('');
      const matrixRows = matrix.map((item) => {
        const mounting = ({ assembled: 'Montaje final', fixture: 'Fijado en soporte de ensayo', handheld: 'Sujeto manualmente', other: 'Otro montaje', not_recorded: 'No registrado' })[item.mountingCondition] || 'No registrado';
        const direction = ({ none: 'Sin carga aplicada', not_recorded: 'No registrado', axial: 'Axial', radial: 'Radial', tangential: 'Tangencial' })[item.loadDirection] || 'No registrado';
        const method = ({ manual: 'Manual', slow: 'Lento y controlado', continuous: 'Continuo', not_tested: 'No se han probado ciclos', not_recorded: 'No registrado' })[item.cycleMethod] || 'No registrado';
        const load = item.loadAppliedN === null ? translate(direction) : `${item.loadAppliedN} N · ${translate(direction)}`;
        return `<tr>${cell(item.printerName || translate('Impresora sin especificar'))}${cell(item.materialName || translate('Material sin especificar'))}${cell(item.profileLabel)}${cell(translate(mounting))}${cell(item.fixtureDescription)}${cell(load)}${cell(translate(method))}${cell(item.reportCount)}</tr>`;
      }).join('');
      const reportRows = selected.map((entry) => {
        const report = entry.report;
        const context = entry.context;
        const protocol = report.testProtocol;
        const observations = report.observations;
        const date = formatMechanicalReportDate(report.testDate);
        const movement = ({ free: 'Giro libre', resistance: 'Giro con resistencia', blocked: 'Bloqueado' })[observations.articulationMovement] || translate('No registrado');
        const retention = ({ secure: 'Firme', loose: 'Floja', missing: 'No retiene' })[observations.pinRetention] || translate('No registrado');
        const wear = ({ none: 'Sin desgaste visible', light: 'Leve', moderate: 'Moderado', severe: 'Severo' })[observations.wearLevel] || translate('No registrado');
        const assessment = ({ accepted: 'Apto según comprobación manual', adjustment: 'Requiere ajuste', rejected: 'No apto' })[observations.manualAssessment] || translate('No registrado');
        const mountingLabel = ({ assembled: 'Montaje final', fixture: 'Fijado en soporte de ensayo', handheld: 'Sujeto manualmente', other: 'Otro montaje', not_recorded: 'No registrado' })[protocol.mountingCondition] || 'No registrado';
        const directionLabel = ({ none: 'Sin carga aplicada', not_recorded: 'No registrado', axial: 'Axial', radial: 'Radial', tangential: 'Tangencial' })[protocol.loadDirection] || 'No registrado';
        const cycleLabel = ({ manual: 'Manual', slow: 'Lento y controlado', continuous: 'Continuo', not_tested: 'No se han probado ciclos', not_recorded: 'No registrado' })[protocol.cycleMethod] || 'No registrado';
        const protocolLabel = [translate(mountingLabel), protocol.fixtureDescription, protocol.loadAppliedN === null ? translate(directionLabel) : `${protocol.loadAppliedN} N · ${translate(directionLabel)}`, translate(cycleLabel)].filter(Boolean).join(' · ');
        return `<tr>${cell(entry.metadata.name || translate('Informe mecánico'))}${cell(date)}${cell(context.printerName)}${cell(context.materialName)}${cell(context.profileLabel)}${cell(observations.cyclesTested)}${cell(observations.measuredRadialClearanceMm === null ? null : `${observations.measuredRadialClearanceMm} mm`)}${cell(movement)}${cell(retention)}${cell(wear)}${cell(assessment)}${cell(protocolLabel)}<td>${escapeMechanicalReportHtml(observations.notes || '')}</td></tr>`;
      }).join('');
      const now = new Date().toLocaleString();
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeMechanicalReportHtml(translate('Informe mecánico de MoldLab'))}</title><style>
        :root{color-scheme:light}body{font:14px/1.5 Arial,sans-serif;color:#1c2430;margin:28px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:24px 0 8px}p,small{color:#4b5563}.meta{margin:0 0 22px}table{width:100%;border-collapse:collapse;font-size:11px;margin:8px 0 16px}th,td{border:1px solid #d5dbe3;padding:6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eef2f6} .disclaimer{border-top:1px solid #cbd5e1;padding-top:12px;margin-top:24px;font-size:12px}@media print{body{margin:12mm}h2{break-after:avoid}tr{break-inside:avoid}table{break-inside:auto}thead{display:table-header-group}}
        </style></head><body><h1>${escapeMechanicalReportHtml(translate('Informe mecánico de MoldLab'))}</h1><p class="meta">${escapeMechanicalReportHtml(translate('Generado el'))}: ${escapeMechanicalReportHtml(now)} · ${selected.length} ${escapeMechanicalReportHtml(translate('Informes'))}</p>
        <h2>${escapeMechanicalReportHtml(translate('Resumen de fabricación'))}</h2><table><thead><tr><th>${escapeMechanicalReportHtml(translate('Impresora'))}</th><th>${escapeMechanicalReportHtml(translate('Material'))}</th><th>${escapeMechanicalReportHtml(translate('Perfil'))}</th><th>${escapeMechanicalReportHtml(translate('Informes'))}</th><th>${escapeMechanicalReportHtml(translate('Ciclos min. / máx.'))}</th><th>${escapeMechanicalReportHtml(translate('Holgura medida min. / media / máx. (mm)'))}</th></tr></thead><tbody>${summaryRows}</tbody></table>
        <h2>${escapeMechanicalReportHtml(translate('Matriz de protocolos'))}</h2><table><thead><tr><th>${escapeMechanicalReportHtml(translate('Impresora'))}</th><th>${escapeMechanicalReportHtml(translate('Material'))}</th><th>${escapeMechanicalReportHtml(translate('Perfil'))}</th><th>${escapeMechanicalReportHtml(translate('Montaje'))}</th><th>${escapeMechanicalReportHtml(translate('Soporte'))}</th><th>${escapeMechanicalReportHtml(translate('Carga'))}</th><th>${escapeMechanicalReportHtml(translate('Método'))}</th><th>${escapeMechanicalReportHtml(translate('Ensayos'))}</th></tr></thead><tbody>${matrixRows}</tbody></table>
        <h2>${escapeMechanicalReportHtml(translate('Detalle de informes'))}</h2><table><thead><tr><th>${escapeMechanicalReportHtml(translate('Nombre del informe'))}</th><th>${escapeMechanicalReportHtml(translate('Fecha de prueba'))}</th><th>${escapeMechanicalReportHtml(translate('Impresora'))}</th><th>${escapeMechanicalReportHtml(translate('Material'))}</th><th>${escapeMechanicalReportHtml(translate('Perfil'))}</th><th>${escapeMechanicalReportHtml(translate('Ciclos'))}</th><th>${escapeMechanicalReportHtml(translate('Holgura radial medida'))}</th><th>${escapeMechanicalReportHtml(translate('Movimiento'))}</th><th>${escapeMechanicalReportHtml(translate('Retención del pasador'))}</th><th>${escapeMechanicalReportHtml(translate('Desgaste'))}</th><th>${escapeMechanicalReportHtml(translate('Valoración'))}</th><th>${escapeMechanicalReportHtml(translate('Protocolo'))}</th><th>${escapeMechanicalReportHtml(translate('Observaciones'))}</th></tr></thead><tbody>${reportRows}</tbody></table>
        <p class="disclaimer">${escapeMechanicalReportHtml(translate('Este documento es descriptivo y reproduce únicamente datos registrados; no certifica resistencia, carga máxima ni vida útil.'))}</p></body></html>`;
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      if (blob.size > 20 * 1024 * 1024) throw new Error(translate('El conjunto seleccionado supera el tamaño máximo permitido de 20 MB.'));
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `informe-mecanico-moldlab-${selected.length}-${date}.html`);
      setMechanicalToolsStatus('El informe HTML se ha generado. Ábrelo en el navegador y usa Imprimir para guardarlo como PDF.', 'success');
    } catch (error) {
      setMechanicalToolsStatus(`${translate('No se ha podido generar el informe HTML.')}: ${error.message}`, 'error');
    }
  }

  async function exportMechanicalTestReport(id, filenameHint = '') {
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('No se ha podido cargar el informe.'));
      const data = JSON.parse(raw);
      if (data?.schema !== 'moldlab-foldable-mechanical-test-record-1.0') throw new Error(translate('No se ha podido cargar el informe.'));
      const parsed = parseFoldableMechanicalTestReport(data.report);
      if (!parsed.valid) throw new Error(parsed.errors.map((item) => item.message).join(' '));
      const payload = {
        schema: 'moldlab.foldable-mechanical-test-export',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        sourceRecordId: data.importInfo?.sourceRecordId || id,
        exportedFromRecordId: id,
        report: parsed.report,
      };
      const filename = `${safeFilename(filenameHint || data.metadata?.name || 'prueba-mecanica')}-${String(data.metadata?.testDate || parsed.report.testDate).slice(0, 10)}.moldlab-mechanical-test.json`;
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
      status(translate('Informe mecánico exportado.'), 'success');
    } catch (error) {
      status(`${translate('No se ha podido exportar el informe mecánico.')}: ${error.message}`, 'error');
    }
  }

  async function importMechanicalTestReports(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) { setMechanicalToolsStatus('Selecciona al menos un archivo JSON.', 'warning'); return; }
    if (files.length > 50) { setMechanicalToolsStatus('Límite de 50 archivos por importación.', 'warning'); return; }
    const totalBytes = files.reduce((sum, file) => sum + Number(file.size || 0), 0);
    if (totalBytes > 20 * 1024 * 1024) { setMechanicalToolsStatus('El conjunto supera el tamaño máximo permitido de 20 MB.', 'warning'); return; }
    const importedAt = new Date().toISOString();
    const batchImportId = `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const seen = new Set(savedMechanicalTestEntries.map((entry) => entry.fingerprint));
    const prepared = [];
    const failures = [];
    let duplicates = 0;
    let parsedCount = 0;

    for (const file of files) {
      try {
        const isLargeBatch = Number(file.size) > 2 * 1024 * 1024;
        if (isLargeBatch && Number(file.size) > 20 * 1024 * 1024) throw new Error(translate('El conjunto supera el tamaño máximo permitido de 20 MB.'));
        const rawText = await file.text();
        let source;
        try { source = JSON.parse(rawText); } catch { throw new Error(translate('No se pudo leer uno de los archivos.')); }
        let reports;
        if (source?.schema === 'moldlab.foldable-mechanical-test-batch-export') {
          const parsedBatch = parseFoldableMechanicalTestBatchExport(source);
          if (!parsedBatch.valid) throw new Error(parsedBatch.errors.map((item) => item.message).join(' '));
          reports = parsedBatch.reports;
        } else {
          if (Number(file.size) > 2 * 1024 * 1024) throw new Error(translate('El archivo supera el tamaño máximo permitido de 2 MB.'));
          const parsedSingle = parseFoldableMechanicalTestExport(source);
          if (!parsedSingle.valid) throw new Error(parsedSingle.errors.map((item) => item.message).join(' '));
          reports = [parsedSingle];
        }
        parsedCount += reports.length;
        if (parsedCount > 500) throw new Error(translate('El conjunto supera el límite de 500 informes.'));
        for (const imported of reports) {
          const report = imported.report;
          const fingerprint = fingerprintFoldableMechanicalTestReport(report);
          if (seen.has(fingerprint)) { duplicates += 1; continue; }
          seen.add(fingerprint);
          const id = `foldable-mechanical-test-import-${fingerprint}`;
          const metadata = buildMechanicalTestMetadata(report, id, { imported: true, sourceRecordId: imported.sourceRecordId, fingerprint });
          const data = {
            schema: 'moldlab-foldable-mechanical-test-record-1.0',
            metadata,
            report,
            importInfo: {
              sourceRecordId: imported.sourceRecordId,
              exportedFromRecordId: imported.exportedFromRecordId,
              exportedAt: imported.exportedAt,
              importedAt,
              fingerprint,
              batchImportId,
              batchFileName: cleanReportText(file.name, 180),
            },
          };
          prepared.push({ id, metadata, data });
        }
      } catch (error) {
        failures.push({ file: file.name || 'JSON', message: error.message });
      }
    }

    if (!prepared.length) {
      const message = `Importación finalizada: 0 importados, ${duplicates} duplicados, ${failures.length} archivos con errores.`;
      setMechanicalToolsStatus(failures[0]?.message ? `${message} ${failures[0].file}: ${failures[0].message}` : message, failures.length ? 'warning' : 'info');
      const input = $('foldable-mechanical-report-file');
      if (input) input.value = '';
      return;
    }

    try {
      const ops = prepared.flatMap(({ id, metadata, data }) => [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ]);
      await requestDb('write', { ops });
      const message = translate('Importación finalizada: {imported} importados, {duplicates} duplicados, {failed} archivos con errores.')
        .replace('{imported}', String(prepared.length))
        .replace('{duplicates}', String(duplicates))
        .replace('{failed}', String(failures.length));
      const detail = failures.length ? ` ${failures.slice(0, 3).map((item) => `${item.file}: ${item.message}`).join(' · ')}` : '';
      setMechanicalToolsStatus(`${message}${detail}`, failures.length ? 'warning' : 'success');
      await refreshSavedMechanicalTests();
    } catch (error) {
      setMechanicalToolsStatus(`${translate('No se pudo importar el conjunto de informes.')}: ${error.message}`, 'error');
    } finally {
      const input = $('foldable-mechanical-report-file');
      if (input) input.value = '';
    }
  }

  async function refreshSavedMechanicalTests() {
    const list = $('foldable-mechanical-test-list');
    if (!list) return;
    try {
      const rows = await requestDb('all', { store: 'lista' });
      const metadataRows = (Array.isArray(rows) ? rows : []).map((value) => {
        try { return JSON.parse(value); } catch { return null; }
      }).filter((item) => item?.tool === 'disenos-plegables-mechanical-test' && typeof item.id === 'string');
      const loaded = await Promise.all(metadataRows.map(async (metadata) => {
        try {
          const raw = await requestDb('read', { store: 'datos', id: metadata.id });
          if (!raw) return null;
          const data = JSON.parse(raw);
          if (data?.schema !== 'moldlab-foldable-mechanical-test-record-1.0') return null;
          const parsed = parseFoldableMechanicalTestReport(data.report);
          if (!parsed.valid) return null;
          const report = parsed.report;
          const fingerprint = metadata.fingerprint || fingerprintFoldableMechanicalTestReport(report);
          return { id: metadata.id, metadata: { ...metadata, fingerprint }, report, fingerprint, context: getFoldableMechanicalTestContext(report) };
        } catch { return null; }
      }));
      savedMechanicalTestEntries = loaded.filter(Boolean);
      const currentIds = new Set(savedMechanicalTestEntries.map((entry) => entry.id));
      for (const selectedId of selectedMechanicalReportIds) if (!currentIds.has(selectedId)) selectedMechanicalReportIds.delete(selectedId);
      updateMechanicalReportFilterOptions();
      updateMechanicalReportCompareOptions();
      renderSavedMechanicalReportList();
      renderMechanicalReportAnalytics();
    } catch (error) {
      savedMechanicalTestEntries = [];
      list.textContent = translate('No se han podido consultar los diseños guardados.');
      setMechanicalToolsStatus(`${translate('No se han podido consultar los diseños guardados.')}: ${error.message}`, 'error');
    }
  }

  async function saveWork() {
    if (!ensureGenerated()) return;
    const savedOptions = { ...readOptions(), openingProgress: options.openingProgress, telescopicProgress: options.telescopicProgress, handleProgress: options.handleProgress, tubeLockProgress: options.tubeLockProgress, accordionHandleProgress: options.accordionHandleProgress, accordionLockProgress: options.accordionLockProgress, tubeSeatEngaged: options.tubeSeatEngaged, tubeSeatReleaseProgress: options.tubeSeatReleaseProgress };
    const projectText = createFoldableProjectJson({ ...assembly, options: savedOptions });
    const project = JSON.parse(projectText);
    const id = currentWorkId || `foldable-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    const metadata = {
      id, name: String(savedOptions.name || translate('Diseños plegables')).slice(0, 80),
      tool: 'disenos-plegables', updatedAt: new Date().toISOString(),
      floorCount: savedOptions.model === 'acordeon' ? savedOptions.accordionTrayCount : savedOptions.floors,
      petalCount: ['compacto', 'antena', 'acordeon'].includes(savedOptions.model) ? 0 : savedOptions.floors * savedOptions.petalCount,
      compartmentCount: savedOptions.model === 'acordeon' ? assembly.summary.compartmentCount : ['compacto', 'antena'].includes(savedOptions.model) ? 0 : savedOptions.floors * savedOptions.petalCount,
      architecture: savedOptions.model,
      schema: 'moldlab.foldable-project', schemaVersion: 1,
    };
    const data = { schema: 'moldlab-foldable-workspace-1.0', metadata, project };
    try {
      await requestDb('write', { ops: [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ] });
      currentWorkId = id;
      explicitProjectPose = captureProjectPose(savedOptions);
      status('Diseño guardado en SQLite.', 'success');
      await refreshSavedWorks();
      status('Diseño guardado en SQLite.', 'success');
    } catch (error) {
      status(`${translate('No se ha podido guardar el diseño.')}: ${error.message}`, 'error');
    }
  }

  async function loadSavedWork(id) {
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('El diseño guardado no es compatible o está incompleto.'));
      const data = JSON.parse(raw);
      if (data?.schema !== 'moldlab-foldable-workspace-1.0' || !data.project) {
        throw new Error(translate('El diseño guardado no es compatible o está incompleto.'));
      }
      const parsed = parseFoldableProject(data.project);
      if (!parsed.valid) throw new Error(parsed.errors.map((item) => item.message).join(' '));
      currentWorkId = id;
      setOptions(parsed.options);
      explicitProjectPose = captureProjectPose(parsed.options);
      showView('foldable');
      if (!generate()) throw new Error(translate('No se ha podido cargar el diseño.'));
      status('Proyecto JSON cargado.', 'success');
    } catch (error) {
      status(`${translate('No se ha podido cargar el diseño.')}: ${error.message}`, 'error');
    }
  }

  async function loadJson(file) {
    if (!file) return;
    try {
      const parsed = parseFoldableProject(await file.text());
      if (!parsed.valid) throw new Error(parsed.errors.map((item) => item.message).join(' '));
      currentWorkId = null;
      setOptions(parsed.options);
      explicitProjectPose = captureProjectPose(parsed.options);
      if (generate()) status('Proyecto JSON cargado.', 'success');
    } catch (error) { status(error?.message || 'El archivo no es un proyecto plegable compatible de MoldLab.', 'error'); }
  }

  function setDisplayMode(value) {
    const nextMode = value === 'print' || value === 'exploded' ? value : 'assembly';
    stopAssemblyGuideAnimation();
    displayMode = nextMode;
    if (displayMode !== 'assembly') stopMechanismAnimation();
    const mechanismsEnabled = displayMode === 'assembly';
    for (const id of ['foldable-mechanism-open', 'foldable-mechanism-lock', 'foldable-mechanism-unlock', 'foldable-mechanism-close', 'foldable-handle-toggle']) {
      const button = $(id); if (button) button.disabled = !mechanismsEnabled;
    }
    $('foldable-view-mode').value = displayMode;
    selectedPrintPlate = 0;
    updatePrintPlateSelector();
    if (ensureGenerated()) updateViewer();
    renderAssemblyGuide();
  }

  function applySizeOrPreset() {
    invalidateCalibrationKit();
    const current = readOptions();
    const next = applyFoldablePreset(current, { size: $('foldable-size').value, preset: $('foldable-preset').value });
    setOptions(next);
    status('El proyecto está modificado. Regenera la geometría antes de exportar.', 'warning');
  }

  populateFields();

  $('foldable-back').addEventListener('click', onBack);
  $('foldable-regenerate').addEventListener('click', generate);
  $('foldable-export-stl').addEventListener('click', exportStl);
  $('foldable-export-calibration').addEventListener('click', exportCalibration);
  $('foldable-export-bayonet-calibration')?.addEventListener('click', exportBayonetCalibration);
  $('foldable-export-apilado-base-calibration')?.addEventListener('click', exportApiladoBaseCalibration);
  $('foldable-export-bayonet-wear-test')?.addEventListener('click', exportBayonetWearTestKit);
  $('foldable-save-calibration').addEventListener('click', () => { void saveCalibrationProfile(); });
  $('foldable-save-mechanical-test')?.addEventListener('click', () => { void saveMechanicalTestReport(); });
  $('foldable-import-mechanical-report')?.addEventListener('click', () => { void importMechanicalTestReports($('foldable-mechanical-report-file')?.files); });
  $('foldable-export-mechanical-reports')?.addEventListener('click', () => { void exportMechanicalTestBatch(); });
  $('foldable-select-visible-mechanical-reports')?.addEventListener('click', selectVisibleMechanicalReports);
  $('foldable-clear-mechanical-report-selection')?.addEventListener('click', clearMechanicalReportSelection);
  $('foldable-export-selected-mechanical-reports')?.addEventListener('click', () => { void exportSelectedMechanicalTestBatch(); });
  $('foldable-export-mechanical-report-html')?.addEventListener('click', () => { void exportSelectedMechanicalTestHtmlReport(); });
  for (const id of ['foldable-report-filter-printer', 'foldable-report-filter-material', 'foldable-report-filter-profile', 'foldable-report-filter-calibration']) {
    $(id)?.addEventListener('change', renderSavedMechanicalReportList);
  }
  $('foldable-report-filter-clear')?.addEventListener('click', () => {
    for (const id of ['foldable-report-filter-printer', 'foldable-report-filter-material', 'foldable-report-filter-profile', 'foldable-report-filter-calibration']) if ($(id)) $(id).value = '';
    renderSavedMechanicalReportList();
  });
  $('foldable-report-compare-left')?.addEventListener('change', updateMechanicalReportCompareOptions);
  $('foldable-report-compare-right')?.addEventListener('change', updateMechanicalReportCompareOptions);
  $('foldable-report-compare')?.addEventListener('click', renderMechanicalComparison);
  $('foldable-load-profiles')?.addEventListener('click', async () => { try { await loadActiveFoldableProfiles(); } catch (error) { status(error?.message || 'No se encontraron perfiles completos. Faltan ajustes de máquina, proceso o filamentos.', 'error'); } });
  $('foldable-export-3mf').addEventListener('click', export3mf);
  $('foldable-save-json').addEventListener('click', saveJson);
  $('foldable-save-work').addEventListener('click', () => { void saveWork(); });
  $('foldable-refresh-saved').addEventListener('click', () => { void refreshSavedWorks(); });
  $('foldable-load-json').addEventListener('change', (event) => loadJson(event.target.files?.[0]));
  $('foldable-view-mode').addEventListener('change', (event) => setDisplayMode(event.target.value));
  $('foldable-assembly-previous')?.addEventListener('click', () => goToAssemblyStep(assemblyStepIndex - 1));
  $('foldable-assembly-next')?.addEventListener('click', () => goToAssemblyStep(assemblyStepIndex + 1));
  $('foldable-assembly-play')?.addEventListener('click', toggleAssemblyGuideAnimation);
  $('foldable-assembly-explode')?.addEventListener('click', () => setDisplayMode('exploded'));
  $('foldable-assembly-home')?.addEventListener('click', showMountedAssembly);
  $('foldable-print-plate')?.addEventListener('change', (event) => { selectedPrintPlate = Math.max(0, Number(event.target.value) || 0); updateViewer(); });
  $('foldable-mechanism-open')?.addEventListener('click', openTelescope);
  $('foldable-mechanism-lock')?.addEventListener('click', lockTelescope);
  $('foldable-mechanism-unlock')?.addEventListener('click', unlockTelescope);
  $('foldable-mechanism-close')?.addEventListener('click', closeTelescope);
  $('foldable-handle-toggle')?.addEventListener('click', () => {
    setHandleProgress(options.handleProgress >= 50 ? 0 : 100);
    $('foldable-handle-toggle')?.setAttribute('aria-pressed', options.handleProgress >= 50 ? 'true' : 'false');
  });
  $('foldable-size').addEventListener('change', applySizeOrPreset);
  $('foldable-preset').addEventListener('change', applySizeOrPreset);
  $('foldable-model').addEventListener('change', () => {
    const selectedModel = $('foldable-model').value;
    const model = ['compacto', 'antena', 'acordeon'].includes(selectedModel) ? selectedModel : 'apilado';
    stopMechanismAnimation();
    displayMode = 'assembly';
    $('foldable-view-mode').value = 'assembly';
    explicitProjectPose = null;
    setOptions({
      ...options,
      model,
      name: model === 'acordeon' && (!options.name || options.name === FOLDABLE_DEFAULTS.name) ? 'Organizador modular Acordeón' : options.name,
      includeLid: model === 'apilado',
      autoTubeSizing: model === 'apilado' ? options.autoTubeSizing : false,
      upperTubeRiseMm: ['compacto', 'antena'].includes(model) && !['compacto', 'antena'].includes(options.model) ? 8 : options.upperTubeRiseMm,
      openingProgress: 0,
      telescopicProgress: 0,
      handleProgress: 0,
      tubeLockProgress: 0,
      tubeSeatEngaged: false,
      tubeSeatReleaseProgress: 100,
      accordionHandleProgress: 0, accordionLockProgress: 0,
    });
    status('El modelo ha cambiado. Genera la geometría para actualizar la vista y las exportaciones.', 'warning');
  });
  $('foldable-include-lid').addEventListener('change', () => { invalidateCalibrationKit(); dirty = true; $('foldable-regenerate').disabled = false; });
  $('foldable-name').addEventListener('input', () => { invalidateCalibrationKit(); dirty = true; $('foldable-regenerate').disabled = false; });
  $('foldable-edit-mode').addEventListener('change', (event) => {
    $('foldable-advanced-block').hidden = event.target.value !== 'advanced';
  });

  return {
    async open() {
      showView('foldable');
      // An unsaved interactive pose is only a preview. Re-entering the module
      // always starts from the fully assembled and closed position; a project
      // explicitly saved, imported or loaded keeps its recorded pose.
      stopMechanismAnimation();
      const entryPose = explicitProjectPose || {
        openingProgress: 0,
        telescopicProgress: 0,
        handleProgress: 0,
        tubeLockProgress: 0,
        tubeSeatEngaged: false,
        tubeSeatReleaseProgress: 100,
        accordionHandleProgress: 0, accordionLockProgress: 0,
      };
      options = normaliseFoldableOptions({ ...options, ...entryPose });
      syncMechanismStateFromOptions();
      // The print-bed distribution remains an explicit alternative view.
      displayMode = 'assembly';
      $('foldable-view-mode').value = 'assembly';
      $('foldable-handle-toggle')?.setAttribute('aria-pressed', options.handleProgress >= 50 ? 'true' : 'false');
      updateModelUi();
      $('foldable-regenerate').disabled = true;
      for (const id of ['foldable-mechanism-open', 'foldable-mechanism-lock', 'foldable-mechanism-unlock', 'foldable-mechanism-close']) {
        const button = $(id); if (button) button.disabled = true;
      }
      ensureViewer();
      try {
        foldableManifoldRuntimePromise ||= loadManifoldRuntime();
        foldableManifoldRuntime = await foldableManifoldRuntimePromise;
      } catch (error) {
        foldableManifoldRuntimePromise = null;
        status(error?.message || 'No se pudo iniciar el motor geométrico Manifold.', 'error');
        $('foldable-regenerate').disabled = false;
        return;
      }
      $('foldable-regenerate').disabled = false;
      for (const id of ['foldable-mechanism-open', 'foldable-mechanism-lock', 'foldable-mechanism-unlock', 'foldable-mechanism-close']) {
        const button = $(id); if (button) button.disabled = false;
      }
      if (!assembly || dirty) generate();
      else { renderAssemblyGuide(); updateViewer(); }
      applyMechanismPose();
      void refreshSavedWorks();
      if (!['compacto', 'antena', 'acordeon'].includes(options.model)) {
        void refreshSavedCalibrations();
        void refreshSavedMechanicalTests();
      }
      if ($('foldable-test-date') && !$('foldable-test-date').value) $('foldable-test-date').value = localDateValue();
      requestAnimationFrame(() => viewer?.resize());
    },
    dispose() { stopMechanismAnimation(); stopAssemblyGuideAnimation(); viewer?.dispose?.(); viewer = null; },
  };
}
