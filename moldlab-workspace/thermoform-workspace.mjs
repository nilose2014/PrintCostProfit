import { workflowContainsConfiguredHardware } from './hardware-workflow-contract.mjs?build=2.1.0';
import { mergeHardwarePreviewPatch as mergeHardwarePreviewPatchIntoWorkflow } from './hardware-preview-patch.mjs?build=2.1.0';
import { AccessoryPanelController } from '../moldlab-core/src/hardware/accessory-panel-controller.mjs?build=2.1.0';
import { compactThermoformPreviewObjects, createInteractiveTwoSidedThermoformPreviewObjects, createMirroredThermoformPreviewPieces, createTwoSidedThermoformPreviewObjects, getTwoSidedThermoformPreviewOffsets, previewTriangleStep } from './thermoform-preview.mjs?build=2.1.0';
import { inferMachineModeFromPalette } from './machine-mode-defaults.mjs?build=2.1.0';
import { addThermoformAccessory, removeThermoformAccessory, updateThermoformConnectorClosure } from '../moldlab-core/src/hardware/accessory-config.mjs?build=2.1.0';
import { createFullThermoformProjectPreviewObjects } from './full-project-preview.mjs?build=2.1.0';
import { projectThermoformPointerToBoundary } from '../moldlab-core/src/hardware/thermoform-accessory-placement.mjs?build=2.1.0';
import { ThermoformWebGLViewer } from './thermoform-webgl-viewer.mjs?build=2.1.0';
import { applyHardwareAnchorGrabOffset, getHardwareAnchorGrabOffset, pullAxisPreviewPlaneNormal, rotateSourcePointForPullAxis, transformHardwarePreviewMeshData, transformPreviewPointToSource, transformSourcePointToHardwarePreview } from './hardware-anchor-preview.mjs?build=2.1.0';
import { findHardwareAnchorHit, getHardwareGizmoScreenPosition } from './hardware-anchor-interaction.mjs?build=2.1.0';
import { defaultClassicRegionHeight } from './region-height-defaults.mjs?build=2.1.0';
import { resolveThermoformViewerMode } from './viewer-mode-policy.mjs?build=2.1.0';

const ACCESSORY_LABELS = Object.freeze({
  'tf.e.quitar':'Quitar', 'tf.e.posicion':'Posición', 'tf.e.lugar-ayuda':'Elige la posición del herraje sobre el borde.',
  'tf.e.lugar.libre':'Libre', 'tf.e.lugar.arriba':'Arriba', 'tf.e.lugar.arriba-der':'Arriba derecha',
  'tf.e.lugar.derecha':'Derecha', 'tf.e.lugar.abajo-der':'Abajo derecha', 'tf.e.lugar.abajo':'Abajo',
  'tf.e.lugar.abajo-izq':'Abajo izquierda', 'tf.e.lugar.izquierda':'Izquierda', 'tf.e.lugar.arriba-izq':'Arriba izquierda',
  'tf.e.acc.argolla':'Argolla', 'tf.e.acc.arito':'Arito', 'tf.e.acc.rosca':'Torre roscada M3', 'tf.e.acc.gancho':'Gancho',
  'tf.e.acc.cuello':'Conector roscado', 'tf.e.acc.bisagra':'Bisagra', 'tf.e.acc.grapa':'Grapa', 'tf.e.acc.saliente':'Saliente',
  'tf.e.tamano':'Tamaño', 'tf.e.tamano-ayuda':'Selecciona el tamaño del herraje.',
  'tf.e.tamano-chico':'Pequeño', 'tf.e.tamano-mediano':'Mediano', 'tf.e.tamano-grande':'Grande', 'tf.e.tamano-mano':'Personalizado',
  'tf.e.diametro':'Diámetro', 'tf.e.diametro-ayuda':'Diámetro exterior del herraje.',
  'tf.e.diametro-gancho-ayuda':'Diámetro interior del gancho.', 'tf.e.grosor-acc':'Grosor', 'tf.e.grosor-acc-ayuda':'Grosor de la argolla.',
  'tf.e.al-reves':'Invertir gancho', 'tf.e.al-reves-ayuda':'Invierte la orientación del gancho.',
  'tf.e.cuerpo':'Cuerpo', 'tf.e.cuerpo-ayuda':'Anchura del cuerpo del gancho.',
  'tf.e.agujero':'Agujero', 'tf.e.agujero-ayuda':'Diámetro del agujero interior.',
  'tf.e.plana-antes':'Argolla plana', 'tf.e.plana-antes-ayuda':'Usa una argolla plana con el grosor de la lámina.',
  'tf.p.mas-opciones':'Más opciones', 'tf.p.medida':'Medida',
  'tf.e.bisagra-medida':'Diámetro del pasador', 'tf.e.bisagra-medida-ayuda':'Diámetro del pasador de la bisagra. Un pasador más grueso necesita un barril y una zona de apoyo mayores.', 'tf.e.asa':'Asa', 'tf.e.asa-ayuda':'Tipo de asa del cuello.',
  'tf.e.asa-reforzado':'Reforzada', 'tf.e.asa-aro':'Aro', 'tf.e.asa-oreja':'Oreja', 'tf.e.asa-cabeza':'Cabeza', 'tf.e.asa-no':'Sin asa',
  'tf.e.entre':'Separación entre piezas', 'tf.e.entre-ayuda':'Distancia entre los nudillos de la bisagra.',
  'tf.e.separacion':'Separación', 'tf.e.separacion-ayuda':'Separación de la bisagra.',
  'tf.e.nudillo':'Longitud del nudillo', 'tf.e.nudillo-ayuda':'Longitud de cada nudillo.',
  'tf.e.giro':'Giro', 'tf.e.giro-ayuda':'Gira el herraje respecto al borde.',
  'tf.e.altura-accesorio':'Altura', 'tf.e.altura-accesorio-ayuda':'Sube o baja el herraje.',
  'tf.e.mas-afuera':'Más hacia fuera', 'tf.e.mas-afuera-ayuda':'Desplaza el herraje hacia fuera del borde.',
  'tf.e.cuanto-sale':'Cuánto sobresale', 'tf.e.cuanto-sale-ayuda':'Ajusta cuánto sobresale la pestaña.',
  'tf.e.lugar.libre':'Libre',
  'tf.e.lugar.arriba':'Arriba',
  'tf.e.lugar.arriba-der':'Arriba derecha',
  'tf.e.lugar.derecha':'Derecha',
  'tf.e.lugar.abajo-der':'Abajo derecha',
  'tf.e.lugar.abajo':'Abajo',
  'tf.e.lugar.abajo-izq':'Abajo izquierda',
  'tf.e.lugar.izquierda':'Izquierda',
  'tf.e.lugar.arriba-izq':'Arriba izquierda',
  'tf.e.mas-afuera':'Más hacia fuera',
  'tf.e.separacion':'Separación',
  'tf.e.cuanto-sale':'Cuánto sobresale',
  'tf.e.entre':'Separación entre piezas',
  'tf.e.nudillo':'Longitud del nudillo',
  'tf.e.giro':'Giro',
  'tf.e.altura-accesorio':'Altura',
  'tf.e.asa':'Asa',
  'tf.e.bisagra-medida':'Diámetro del pasador',
  'tf.e.asa-reforzado':'Reforzada',
  'tf.e.asa-aro':'Aro',
  'tf.e.asa-oreja':'Oreja',
  'tf.e.asa-cabeza':'Cabeza',
  'tf.e.asa-no':'Sin asa',
});
export const THERMOFORM_WORKSPACE_PHRASES = [
  // PCP 2.0.473 — ayuda contextual de los parámetros de fabricación.
  "Ayuda de los campos",
  "Guía rápida de fabricación",
  "Consulta qué controla cada ajuste antes de generar el molde.",
  "Nombre visible que identifica el trabajo guardado y sus archivos exportados.",
  "Define el tamaño máximo del diseño en su lado mayor. La otra dimensión mantiene la proporción de la imagen.",
  "Espesor de la lámina plástica que se va a termoformar. Se usa al calcular el espacio y la geometría de conformado.",
  "Elige la dirección de inclinación de las paredes: sin inclinación, hacia dentro o hacia fuera. La inclinación ayuda a liberar la pieza.",
  "Cuanto mayor sea el valor, más marcada será la inclinación. Solo actúa si eliges una dirección distinta de «Sin ángulo».",
  "Margen alrededor de la malla (mm)",
  "Anchura de la franja entre el contorno de la malla y la pared exterior. Aumentarla separa más la figura del borde sin cambiar el tamaño ni la altura de la malla.",
  "Anchura de la pared exterior del molde, situada después del margen de la malla. Aumentarla refuerza el contorno exterior.",
  "Grosor macizo de la parte inferior. Más espesor aporta rigidez y consume más material y tiempo de impresión.",
  "Tolerancia de ajuste entre las piezas y alojamientos que encajan. Un valor bajo puede apretar; uno alto puede dejar demasiado juego.",
  "Anchura útil de la cama de la impresora. En PCP de escritorio se obtiene del perfil activo de Orca.",
  "Profundidad útil de la cama de la impresora. En PCP de escritorio se obtiene del perfil activo de Orca.",
  "Activa esta opción solo si necesitas pasadores desmontables para alinear las dos mitades; en montaje manual puedes dejarla desactivada.",
  "Añade puntos de fijación con tornillos. Déjalo desactivado si no necesitas atornillar las mitades.",
  "Perfora pequeños orificios para que el aire pueda llegar desde la cavidad al sistema de vacío.",
  "Añade canales de distribución y una toma para repartir la succión por debajo del molde. Para que funcionen, activa también «Ventilación».",
  "¿Dónde se ajusta la profundidad del relieve?",
  "La altura del relieve se controla en el siguiente paso, «Máquina y forma», con «Altura de la pieza (mm)». En modo «Clásico», también puedes fijar la altura mínima y máxima para crear escalones por color.",
  "En PCP de escritorio, la cama se toma del perfil activo de Orca; estos campos manuales solo se utilizan fuera de la aplicación de escritorio.",
  'Preparando proyecto 3MF multicolor y cuatro placas…', 'Guardando archivo de fabricación…', 'Solo lámina 3MF (1 placa)',
  'Ya existe un conector roscado en esta pieza.', 'El conector ya está configurado; regenerando la pieza.', 'Conector roscado y bisagra añadidos.', 'Herraje añadido.',
  'Laminador de destino', 'Snapmaker Orca', 'Bambu Studio', 'OrcaSlicer', 'Creality Print', 'Comprobar perfiles de impresión', 'Selecciona el laminador y comprueba sus perfiles antes de exportar.', 'El 3MF incluirá los ajustes reales de máquina, proceso y filamentos del laminador seleccionado. No se crearán perfiles ficticios.', 'Leyendo los perfiles del laminador seleccionado…', 'Perfiles listos · Máquina: {machine} · Proceso: {process} · Filamentos: {filaments}', 'No se encontraron perfiles completos para {slicer}. Comprueba que la máquina, el proceso y todos los filamentos están guardados en ese laminador.', 'No se ha podido leer el perfil de {slicer}. Abre ese laminador, selecciona máquina, proceso y filamentos, guarda los perfiles y vuelve a comprobar.', 'No se exportará un 3MF genérico sin parámetros de impresión.', 'El perfil detectado no coincide con el laminador seleccionado.', 'No se pudo calcular el plano de arrastre. Gira ligeramente la vista y vuelve a intentarlo.' ,
  "Rosca", "Tornillo M3", "Añade el conector roscado de dos mitades con su tapa. Puedes elegir grapa o bisagra como complemento.", "Añade una torre con rosca hembra M3 para fijar la pieza con un tornillo independiente.", "Coloca la rosca en la punta. Puedes dejar el conector independiente o combinarlo con una grapa o una bisagra; la vista final y las descargas estarán en el paso siguiente.",
  'Hay cambios pendientes. Pulsa Siguiente para actualizar el diseño.', 'Actualizando solo los herrajes; se conserva la geometría de la pieza…', 'Vista previa de herrajes actualizada.', 'Herrajes actualizados. La geometría de la pieza se ha reutilizado.', 'No se han podido actualizar los herrajes.', 'Preparando pieza y herrajes…', 'Preparando la pieza y los herrajes…', 'Actualizando la pieza y los herrajes…', 'La vista previa está lista. Puedes continuar o seguir ajustando los herrajes.', 'Preparando el diseño final…', 'Finalizando matrices y validación…', 'Preparando el diseño y sus regiones…', 'Construyendo la pieza y sus superficies…', 'Fabricando los moldes siguiendo el contorno…', 'Colocando y verificando los herrajes…', 'Preparando la cara posterior…', 'Validando la geometría de fabricación…', 'Actualizando solo los herrajes…', 'Actualizando la pieza y sus regiones…', 'Fabricando matrices y cara posterior…', 'El diseño final no está terminado; no se puede abrir el último paso.',
  'Siguiente: Máquina y forma', 'Siguiente: Herrajes', 'Siguiente: Diseños y descargas', 'Anterior: Diseño', 'Anterior: Máquina y forma', 'Anterior: Herrajes',
  'Paso 2 · Máquina y color', 'Paso 3 · Herrajes', 'Paso 4 · Diseños y descargas', 'Vista previa de la pieza y los herrajes', 'Arrastra los puntos directamente sobre la malla de la pieza para colocar cada herraje; arrástralos hacia fuera para separarlos del borde. Arrastra fuera de los puntos para girar la vista.', 'Arrastra para recolocar el herraje sobre la malla 3D.', 'Arrastra para recolocar', 'Herrajes arrastrables sobre la pieza', 'Puedes imprimir con un solo color y crear alturas por color, o usar varios canales de filamento.', 'Elige cómo vas a imprimir la pieza y cómo quieres construir sus alturas.', '¿Qué tipo de máquina vas a utilizar?', 'Puedes imprimir con un solo color y crear alturas por color, o usar varios canales de filamento.', 'Un solo filamento. Los colores del diseño pueden convertirse en alturas diferentes.', 'Varios filamentos o canales; cada región conserva su asignación de color.', 'Canales de color de la máquina', 'El diseño se adaptará a los canales disponibles, agrupando solo los colores que excedan ese límite.', 'FORMA DE LA PIEZA', 'Elige la forma', 'Clásico', 'Cada color a su altura: el más grande abajo y los demás un poco más arriba.', 'Plano', 'Todos los colores a la misma altura y el contorno un poco más abajo.', 'Parejo', 'Todo a la misma altura, contorno incluido, con las orillas bien redondas.', 'Predeterminado', 'Altura de la pieza (mm)', 'Volver a diseños', 'Volver a máquina y forma', 'Desplazamiento de cama', 'Kit ZIP guardado en Descargas y se ha abierto su ubicación.', 'El perfil activo no contiene los ajustes completos de máquina, proceso y filamentos. No se exportará un 3MF vacío de parámetros.', 'La vista previa anterior se mantiene mientras se actualizan los herrajes.', 'La configuración ha cambiado. La vista anterior se mantiene mientras se actualiza la geometría.', 'Kit ZIP preparado. La colocación 3MF usa una cama genérica; revisa la distribución en tu laminador.', 'Volver a diseños', 'Volver a herrajes', 'Configura los herrajes antes de revisar los diseños', 'Coloca el conector roscado en la punta y configura la bisagra y sus piezas de unión. La vista final y las descargas estarán en el paso siguiente.', 'Ver diseños y descargas', 'Revisa las dos caras, las matrices y los archivos de fabricación.',
  'Herrajes de la pieza', 'Añadir herraje', 'No hay herrajes añadidos.', 'Los herrajes se guardan con el proyecto.', 'Regenerar pieza con herrajes', 'Herrajes configurados: {count}',
  'Ver detalles de fabricación', 'Avisos de fabricación: pulsa para ver las explicaciones.', 'Veces detectado',
  'Hay más tipos de avisos; consulta el laminador para ver el informe completo.',
  'Se ha detectado una condición de fabricación que requiere revisión. Abre los detalles para consultar las piezas afectadas.',
  'Algunos detalles de la imagen son más pequeños que el ancho de línea recomendado por la boquilla. Pueden perder definición o desaparecer al imprimir; aumenta esas zonas o revísalas en el laminador.',
  'Hay trazos demasiado estrechos para la boquilla configurada. Pueden quedar débiles o no imprimirse; aumenta su grosor.',
  'Se han detectado huecos interiores que se solapan. MoldLab los ha unido durante la reparación automática; revisa el resultado en el laminador.',
  'Hay huecos interiores o contornos que se cruzan. Revisa el contorno de origen porque puede crear cavidades incorrectas.',
  'Una región contiene detalles más pequeños que el grosor mínimo recomendado. Esas zonas pueden quedar frágiles o desaparecer al imprimir.',
  'El relieve de una o más regiones es demasiado bajo para la boquilla configurada. Aumenta la altura del relieve.',
  'Comprobación realizada con el perfil de impresora',
  'Ver detalles de fabricación', 'Avisos de fabricación: pulsa para ver las explicaciones.', 'Veces detectado',
  'Hay más tipos de avisos; consulta el laminador para ver el informe completo.',
  'Se ha detectado una condición de fabricación que requiere revisión. Abre los detalles para consultar las piezas afectadas.',
  'Algunos detalles de la imagen son más pequeños que el ancho de línea recomendado por la boquilla. Pueden perder definición o desaparecer al imprimir; aumenta esas zonas o revísalas en el laminador.',
  'Hay trazos demasiado estrechos para la boquilla configurada. Pueden quedar débiles o no imprimirse; aumenta su grosor.',
  'Se han detectado huecos interiores que se solapan. MoldLab los ha unido durante la reparación automática; revisa el resultado en el laminador.',
  'Hay huecos interiores o contornos que se cruzan. Revisa el contorno de origen porque puede crear cavidades incorrectas.',
  'Una región contiene detalles más pequeños que el grosor mínimo recomendado. Esas zonas pueden quedar frágiles o desaparecer al imprimir.',
  'El relieve de una o más regiones es demasiado bajo para la boquilla configurada. Aumenta la altura del relieve.',
  'Comprobación realizada con el perfil de impresora',
  'La configuración de herrajes ha cambiado. Genera de nuevo para actualizar la geometría.',
  'La aceleración 3D no está disponible; se utiliza la vista compatible.', 'La aceleración 3D se ha interrumpido; vuelve a abrir el visor.',
  'Herraje añadido. Genera de nuevo para aplicar los cambios.', 'No se pudo añadir ese herraje.', 'El conector roscado requiere las piezas delantera y posterior, pero MoldLab Core no ha generado ambas.',
  'Argolla', 'Arito', 'Torre roscada M3', 'Gancho', 'Conector roscado', 'Bisagra', 'Grapa', 'Saliente',

  'Termoformado desde imagen o diseño', 'Subir imagen', 'Admite PNG, JPG y WebP. Máximo un millón de píxeles para el análisis.',
  'Analizar imagen', 'Configuración de fabricación', 'Ancho máximo (mm)', 'Altura uniforme (mm)', 'Grosor de lámina (mm)',
  'Modo de altura', 'Uniforme', 'Escalones por color', 'Altura mínima (mm)', 'Altura máxima (mm)', 'Modo de impresora',
  'Automático', 'Monocolor', 'Multicolor', 'Canales de color', 'Ángulo de salida (°)', 'Sin ángulo', 'Salida hacia dentro',
  'Salida hacia fuera', 'Pared del molde (mm)', 'Base del molde (mm)', 'Holgura (mm)', 'Pasadores de alineación',
  'Tornillería', 'Ventilación', 'Canales de vacío', 'Generar pieza y matrices', 'Selecciona una imagen para empezar.',
  'Analiza una imagen primero.', 'Analizando imagen con MoldLab Core…', 'Análisis completado', 'Regiones detectadas',
  'Colores detectados', 'No se han detectado regiones imprimibles en esta imagen.', 'Generando geometría con MoldLab Core…',
  'Geometría generada. Revisa los avisos antes de exportar.', 'No se ha podido generar la geometría.', 'Pieza final',
  'Matriz macho', 'Matriz hembra', 'Conjunto completo: dos caras y herrajes', 'Vista conjunta de las dos matrices con pasadores y alojamientos de tornillería configurados.', 'Proyecto completo 3MF (4 placas)', 'Exportar pieza 3MF', 'Exportar matrices 3MF', 'Kit de fabricación ZIP', 'Archivo guardado correctamente.', 'Guardado cancelado.', 'No se recibió respuesta del diálogo de guardado de Windows.',
  'Macho STL', 'Hembra STL', 'Guardar proyecto', 'Mis trabajos', 'Todavía no hay trabajos de termoformado guardados.',
  'Proyecto guardado en este equipo.', 'No se ha podido guardar el proyecto.', 'Cargar trabajo', 'Preparación para exportar',
  'Revisar fabricación', 'La profundidad no se deduce de la imagen: configura las alturas físicas antes de fabricar.',
  'MoldLab ha encontrado avisos que debes revisar antes de exportar.', 'La geometría no ha superado la validación de fabricación.',
  'Volver a configuración', 'Volver al espacio', 'Usar este diseño en Termoformado', 'Preparando diseño vectorial…',
  'Imagen preparada desde el diseño 2D.', 'Selecciona primero una imagen válida.', 'La imagen supera el límite de un millón de píxeles.',
  'Preparando pieza y matrices…', 'Preparando el diseño y sus regiones…', 'Construyendo la pieza y sus superficies…', 'Fabricando los moldes siguiendo el contorno…', 'Colocando y verificando los herrajes…', 'Preparando la cara posterior…', 'Validando la geometría de fabricación…',
  'El herraje se ha movido en la vista previa. Pulsa Regenerar cuando termines de colocar los herrajes para actualizar los moldes y las exportaciones.',
  'Preparando pieza y matrices…', 'Preparando el diseño y sus regiones…', 'Construyendo la pieza y sus superficies…', 'Fabricando los moldes siguiendo el contorno…', 'Colocando y verificando los herrajes…', 'Preparando la cara posterior…', 'Validando la geometría de fabricación…',
  'Arrastra con el botón izquierdo para girar; mantén pulsado el botón derecho y arrastra para desplazar la vista hacia delante o atrás. Usa la rueda para acercar.', 'La vista previa se ha simplificado para mantener la respuesta; la geometría de fabricación no se modifica.',
  'Diseño', 'Análisis', 'Fabricación', 'Paso 2 · Herrajes y dos caras', 'Exportación', 'EXPORTACIÓN', 'DISEÑO', 'ANÁLISIS', 'FABRICACIÓN', 'BIBLIOTECA', 'VISTA 3D', 'Visor de fabricación', 'Actualizar lista', 'Grados de salida', 'Empezar otro diseño', 'Abrir Termoformado',
  'Crea una pieza desde una imagen, configura alturas físicas y genera las matrices con MoldLab Core.', 'Geometría, análisis y fabricación ejecutados por MoldLab Core', 'Seleccionar imagen', 'Admite PNG, JPG, WebP y BMP. Máximo un millón de píxeles para el análisis.',
  'Los parámetros han cambiado. Genera de nuevo para actualizar la geometría.', 'Hay errores que bloquean la fabricación.', 'Hay avisos de fabricación que debes revisar.',
  'Generando pieza y matrices…', 'Regenerando pieza con herrajes y dos caras…', 'Validando la geometría y las matrices…', 'Preparando matrices para exportar…', 'Preparando el archivo para exportar…', 'Preparando la vista de matrices…',
  'Ancho de cama de impresión (mm)', 'Profundidad de cama de impresión (mm)', 'Las medidas manuales solo se utilizan fuera de la aplicación de escritorio; en PCP se utiliza el perfil activo de Orca.', 'Auto',
  'No se pudo detectar una zona imprimible segura en el perfil activo de Orca. Abre Orca, selecciona tu impresora y vuelve a exportar.',
  'Indica el ancho y la profundidad de la cama (50–2000 mm) para exportar fuera del entorno de escritorio.', 'Cuerpos', 'Masa estimada', 'Colores', 'Avisos', 'Sin avisos de fabricación.',
  'Exportando archivo…', 'Archivo preparado.', 'No se ha podido exportar el archivo.', 'El puente SQLite de MoldLab no está disponible.',
  'No se han podido cargar los trabajos guardados.', 'Trabajo de termoformado', 'Nombre del proyecto', 'Guardar como',
  'Biblioteca de modelos', 'Vista previa del modelo guardado', 'Actualizado', 'Regiones', 'Colores', 'Abrir modelo',
  'Genera la pieza para ver la geometría 3D.', 'Analiza la imagen para detectar regiones y colores.', 'No se ha podido abrir la imagen.',
  'No se ha podido preparar el diseño SVG.', 'Generando geometría de vista…', 'No se ha podido cargar la vista del molde.',
  'La solicitud al almacén local ha agotado el tiempo de espera.', 'Los datos del trabajo guardado no existen.', 'El trabajo guardado no es compatible o está incompleto.',
  'Analiza la imagen para detectar regiones y colores.', 'Analiza una imagen primero.', 'Archivo preparado.', 'Colores', 'Cuerpos', 'El puente SQLite de MoldLab no está disponible.',
  'Los parámetros han cambiado. Genera de nuevo para actualizar la geometría.', 'Masa estimada', 'No se ha podido cargar los trabajos guardados.',
  'No se ha podido exportar el archivo.', 'Sin avisos de fabricación.',
  'El análisis guardado no es válido o está incompleto.', 'El análisis guardado contiene regiones no válidas.',
  'No hay un análisis raster válido para generar las matrices.', 'Primero genera las matrices a partir de una imagen.',
  'Selecciona una matriz válida para la vista 3D.', 'No hay un proyecto MoldLab generado para exportar.',
  'Alturas individuales por región', 'Edición avanzada', 'Edición manual de regiones',
  'Ajusta cada región antes de fabricar: incluye o excluye, cambia nombre, color y altura física.',
  'Restablecer regiones', 'Región', 'Incluir región', 'Nombre de región', 'Color de impresión', 'Altura (mm)', 'Superficie',
  'Regiones activas', 'Regiones excluidas', 'Debe quedar al menos una región activa.',
  'El nombre de región no puede superar 80 caracteres.', 'La altura debe estar entre 0,4 y 60 mm.',
  'Cambios de región guardados en el proyecto.', 'Todas las regiones están excluidas.',
  'REVISIÓN DE DESMOLDEO', 'Dirección de extracción',
  'Compara las seis direcciones y aplica físicamente la orientación elegida a la pieza y a las dos matrices.',
  'Eje que quieres evaluar', 'Automático recomendado', 'Aplicar dirección y regenerar', 'Regenerando geometría con la dirección de extracción seleccionada…',
  'Orientación física aplicada: el eje seleccionado se ha alineado con +Z y la geometría se ha apoyado en la cama.', 'No se pudo aplicar la orientación física de desmoldeo.',
  'La orientación se aplica a la pieza, la matriz macho y la matriz hembra, y se conserva en las exportaciones 3MF y el kit.',
  'La comparación de desmoldeo aún no se ha calculado.', 'Analizando las seis direcciones de extracción…',
  'Comparación de desmoldeo completada.', 'No se pudo completar la comparación de desmoldeo.',
  'Eje recomendado', 'Eje evaluado', 'Confianza', 'Riesgo', 'Socavado', 'Salida insuficiente',
  'Bajo', 'Moderado', 'Alto', 'Alta', 'Media', 'Ambigua', 'No disponible',
  'La selección solo cambia el análisis de desmoldeo; para cambiar la orientación física debes regenerar el molde con esa dirección.',
  'VALIDACIÓN GEOMÉTRICA DE FABRICACIÓN', 'La validación de fabricación aún no se ha ejecutado.',
  'Comprobación de las mallas, las superficies de apoyo, los solapamientos y los límites reales de la impresora.',
  'Validación bloqueada: hay errores geométricos o límites de máquina excedidos.',
  'Revisión necesaria: hay advertencias de impresión que debes revisar.', 'Listo para revisar en el laminador.',
  'Piezas inspeccionadas', 'Colisiones volumétricas', 'Errores', 'Avisos', 'Contacto con la cama',
  'Comprobación de cama pendiente hasta detectar el perfil activo de la impresora.',
  'Altura máxima no disponible en el perfil; no se ha supuesto ningún valor.', 'Altura máxima imprimible', 'Voladizos',
  'Malla Manifold no válida', 'El sólido excede el ancho o el fondo imprimible de la máquina.',
  'El sólido supera la altura máxima imprimible.', 'El conjunto de piezas de una bandeja excede el área imprimible segura de la máquina.', 'El conjunto de piezas de una bandeja supera la altura máxima imprimible.', 'Se ha detectado una intersección volumétrica entre piezas.',
  'Una pieza no descansa sobre el plano de impresión.', 'Se ha detectado una pieza por debajo del plano de impresión.',
  'Voladizos que pueden necesitar soportes', 'Contacto con la cama insuficiente',
  'El análisis de colisiones ha alcanzado su límite de comprobaciones; revisa las piezas en el laminador.',
  'No se ha podido validar la geometría de fabricación.',
  'Aplica una dirección de desmoldeo y regenera la geometría antes de validar la fabricación.',
  'No se pudo completar la comprobación de colisiones entre componentes.',
  'El perfil activo de la impresora no contiene dimensiones de cama válidas.',
  'El perfil activo no contiene una zona imprimible segura suficiente.', 'Falta la geometría de una pieza.',
  'La malla pierde triángulos al convertirla a precisión 3MF.', 'Área imprimible segura', 'Impresora activa',
  'Divide regiones, fusiona selecciones contiguas, pinta con colores propios y ajusta cada altura. Para recortar, divide y excluye la parte que no necesitas.',
  'Dividir verticalmente', 'Dividir horizontalmente', 'Fusionar seleccionadas', 'Seleccionar para fusionar', 'Pintar región', 'Posición del corte',
  'Selecciona exactamente una región para dividir.', 'Selecciona dos o más regiones contiguas para fusionar.',
  'La división ha creado nuevas regiones geométricas.', 'Las regiones seleccionadas se han fusionado.',
  'Se han restaurado las regiones del análisis original.', 'No se pudo completar la edición topológica.',
  'No existe la región seleccionada.', 'La región no tiene una superficie geométrica válida.',
  'El corte no divide la región en dos superficies imprimibles.', 'Selecciona al menos dos regiones para fusionar.',
  'No se puede seleccionar dos veces la misma región.', 'Una de las regiones seleccionadas ya no existe.',
  'Solo se pueden fusionar regiones que estén en contacto y formen una única superficie conectada.',
  'El color de la región debe usar un código hexadecimal de seis dígitos.', 'Analiza la imagen antes de editar sus regiones.',
  'El corte debe ser vertical u horizontal.', 'La posición del corte debe estar entre 0,1 y 0,9.',
  // PCP 2.0.473 — ayuda visible de los pasos 1–4 y controles dinámicos.
  "Carga una imagen limpia y bien iluminada. Los contornos definidos producen moldes más fieles.",
  "Detecta colores, contornos y regiones imprimibles. Revisa las regiones detectadas antes de continuar.",
  "Mueve el control para decidir por dónde pasará la línea que divide la región seleccionada.",
  "Usa Dividir verticalmente u horizontalmente para separar una región; selecciona varias regiones y pulsa Fusionar seleccionadas para unirlas.",
  "Vuelve a construir la pieza con la posición y las medidas actuales de los herrajes.",
  "Centra de nuevo la pieza completa dentro del visor 3D.",
  "Abre la revisión de las dos caras, las matrices y las opciones de exportación.",
  "Selecciona el perfil exacto de la impresora. Debe estar guardado en el laminador.",
  "Consulta los perfiles que tiene guardados el laminador seleccionado.",
  "Aplica el eje elegido y vuelve a orientar la pieza y las dos matrices.",
  "Indica cuántos filamentos o canales físicos puede utilizar la impresora; el diseño agrupa los colores que superen ese número.",
  "Define la altura total del relieve desde la base hasta la parte superior de la malla. Auméntala para un molde más profundo.",
  "En modo Clásico, establece la altura de las regiones más bajas del diseño.",
  "En modo Clásico, establece la altura límite de las regiones más elevadas del diseño.",
  "Añade una anilla cerrada para colgar o unir la pieza.",
  "Añade un aro pequeño para pasar un cordón o una cadena.",
  "Añade una torre roscada hembra M3 para fijación con tornillo. Para un cierre de dos caras, utiliza Conector roscado.",
  "Mantén pulsado el botón derecho y arrastra para desplazar la vista hacia delante o atrás sobre la cama.",
  "Añade un gancho abierto para sujetar o colgar la pieza.",
  "Añade el cierre roscado; se coloca en la punta y requiere su pareja posterior.",
  "Une las dos caras del molde y permite abrirlas y cerrarlas.",
  "Añade una presilla para sujetar o retener otra pieza.",
  "Añade una pestaña o apoyo que sobresale del contorno.",
  "Guarda la imagen, las alturas, los herrajes y las opciones de fabricación para poder continuar más tarde.",
  "Cambia el modelo que se muestra en el visor; no modifica la geometría ni los archivos exportados.",
  "Selecciona el laminador en el que se abrirá el proyecto. El 3MF usará sus perfiles reales de máquina, proceso y filamentos.",
  "Lee los perfiles guardados en el laminador para verificar que el 3MF se construirá con parámetros reales.",
  "Elige un perfil de proceso guardado en el laminador; define capas, paredes, relleno y otros parámetros de impresión.",
  "Confirma los perfiles seleccionados para utilizarlos en la siguiente exportación.",
  "Exporta el proyecto completo con las cuatro placas, piezas, matrices, herrajes y perfiles reales del laminador.",
  "Exporta únicamente la lámina o pieza formada, en una placa.",
  "Exporta las matrices macho y hembra para imprimirlas por separado.",
  "Incluye los archivos y documentos auxiliares del proyecto en un paquete ZIP.",
  "Exporta solo la matriz macho como archivo STL, sin perfiles de laminador.",
  "Exporta solo la matriz hembra como archivo STL, sin perfiles de laminador.",
  "Selecciona la dirección en la que se separará el molde de la pieza. Automático compara los seis sentidos y recomienda uno.",
  "Anchura de la franja entre el contorno de la malla y la pared exterior. Aumentarla separa más la figura del borde sin cambiar el tamaño ni la altura de la malla.",
  "Anchura de la pared exterior del molde, situada después del margen de la malla. Aumentarla refuerza el contorno exterior.",
  "Nombre visible que identifica el trabajo guardado y sus archivos exportados.",
  "Elige la posición del herraje sobre el borde.",
  "Diámetro exterior del herraje.",
  "Diámetro interior del gancho.",
  "Grosor de la argolla.",
  "Invierte la orientación del gancho.",
  "Anchura del cuerpo del gancho.",
  "Diámetro del agujero interior.",
  "Usa una argolla plana con el grosor de la lámina.",
  "Selecciona el tamaño del herraje.",
  "Tipo de asa del cuello.",
  "Diámetro del pasador de la bisagra. Un pasador más grueso necesita un barril y una zona de apoyo mayores.",
  "Distancia entre los nudillos de la bisagra.",
  "Separación de la bisagra.",
  "Longitud de cada nudillo.",
  "Gira el herraje respecto al borde.",
  "Sube o baja el herraje.",
  "Desplaza el herraje hacia fuera del borde.",
  "Ajusta cuánto sobresale la pestaña.",
  "Selecciona el perfil de material real asignado a este canal en el laminador.",
  "Vista que se muestra",
  "Lee qué controla cada campo directamente junto al ajuste, sin abrir una guía aparte.",
  "Incluir región", "Fusionar", "Complemento del conector roscado", "Solo conector roscado", "Conector roscado + grapa", "Conector roscado + bisagra",
  "El conector roscado puede quedar independiente o combinarse con una grapa o una bisagra. No se añade una bisagra automáticamente.",
  "Elige si el conector roscado queda independiente o se combina con otro cierre.",
  "Conector roscado añadido.", "Conector roscado con bisagra añadido.", "Conector roscado con grapa añadido.",
  "No se pudo actualizar el complemento del conector.", "Complemento del conector actualizado. Regenerando la pieza…",
  "Vista completa: láminas, matrices y herrajes", "Láminas (dos caras)", "Lámina posterior", "Matrices macho y hembra",
  "La vista completa separa las dos láminas y las dos matrices para que puedas revisar también los herrajes. No modifica la geometría ni los archivos exportados.",
  "Coloca el conector roscado en la punta. Puedes dejarlo independiente o combinarlo con una grapa o una bisagra; la vista final y las descargas estarán en el paso siguiente.",

  // PCP 2.0.473 — explicaciones de los botones de avance y edición.
  "Descarta los cambios manuales de regiones y recupera la segmentación detectada en el análisis.",
  "Inicia la detección de colores, contornos y regiones que se convertirán en geometría.",
  "Continúa para elegir el tipo de impresora, los colores y la forma del relieve.",
  "Genera la pieza con el modo de color y las alturas que has elegido y abre la configuración de herrajes.",
  "Vuelve a consultar los proyectos guardados en este equipo.",

  // PCP 2.0.689 — versión y recursos sincronizados.
  "Imagen y análisis", "Carga, revisa y analiza la imagen", "Edición manual de regiones", "Ajusta, divide y fusiona regiones detectadas", "Dimensiones y materiales", "Tamaño de la pieza y material de conformado", "Desmoldeo y estructura", "Inclinación, paredes, base y tolerancias", "Cama de impresión", "Ajustes de cama y límites de impresión", "Opciones de fabricación", "Activa solo los elementos que necesites",

  'Aquí aparecerá la vista previa del diseño.',
];

const $ = (id, root = document) => root.querySelector(`#${id}`);
const MAX_PIXELS = 1_000_000;
const MAX_IMAGE_SIDE = 900;

function finiteInput(root, id, fallback) {
  const value = Number($(id, root)?.value);
  return Number.isFinite(value) ? value : fallback;
}
function booleanInput(root, id, fallback = false) {
  const input = $(id, root);
  return input ? input.checked : fallback;
}
function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `moldlab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function safeName(value) {
  return String(value || 'moldlab-termoformado').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, '-').slice(0, 100) || 'moldlab-termoformado';
}

function offsetPreviewMesh(mesh, offsetX) {
  const vert = mesh.vert.slice();
  for (let i = 0; i < vert.length; i += 3) vert[i] += offsetX;
  return { ...mesh, vert };
}
function meshWidth(mesh) {
  const v = mesh?.vert;
  if (!v?.length) return 1;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < v.length; i += 3) { min = Math.min(min, v[i]); max = Math.max(max, v[i]); }
  return Math.max(1, max - min);
}

class TriangleCanvasViewer {
  constructor(canvas, caption, translate) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.caption = caption;
    this.translate = translate;
    this.objects = [];
    this.yaw = -0.62;
    this.pitch = 0.72;
    this.zoom = 1;
    this.drag = null;
    this.drawPending = false;
    this.frameStamp = 0;
    this.centre = [0, 0, 0];
    this.viewCentre = null;
    this.homeZoom = 1;
    this.worldMin = [0, 0, 0];
    this.worldMax = [0, 0, 0];
    this.totalPreviewTriangles = 0;
    this.projector = null;
    this.frameListeners = new Set();
    this.resizeObserver = new ResizeObserver(() => this.requestDraw());
    this.resizeObserver.observe(canvas);
    canvas.addEventListener('pointerdown', (event) => {
      this.drag = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture?.(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag) return;
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      this.drag = { x: event.clientX, y: event.clientY };
      this.yaw += dx * 0.009;
      this.pitch = Math.max(0.18, Math.min(1.42, this.pitch + dy * 0.008));
      this.requestDraw();
    });
    const stop = () => { if (this.drag) { this.drag = null; this.requestDraw(); } };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom = Math.max(0.45, Math.min(3.2, this.zoom * (event.deltaY < 0 ? 1.1 : 0.91)));
      this.requestDraw();
    }, { passive: false });
  }
  addFrameListener(callback) {
    if (typeof callback !== 'function') return () => {};
    this.frameListeners.add(callback);
    callback();
    return () => this.frameListeners.delete(callback);
  }
  projectPoint(point) {
    const camera = this.projector;
    if (!camera || !Array.isArray(point) || point.length < 3) return null;
    const dx = Number(point[0]) - camera.centre[0], dy = Number(point[1]) - camera.centre[1], dz = Number(point[2]) - camera.centre[2];
    const rx = dx * camera.cy - dy * camera.sy;
    const ry = dx * camera.sy + dy * camera.cy;
    const py = ry * camera.sp - dz * camera.cp;
    return { x: (camera.ox + rx * camera.scale) / camera.pixelRatio, y: (camera.oy - py * camera.scale) / camera.pixelRatio, visible: true, depth: ry * camera.cp + dz * camera.sp };
  }
  focusPoint(point, zoomFactor = 2.15) {
    if (!Array.isArray(point) || point.length < 3 || !point.slice(0, 3).every((value) => Number.isFinite(Number(value)))) return false;
    this.viewCentre = point.slice(0, 3).map(Number);
    this.zoom = Math.max(1.25, Math.min(3.2, Number(zoomFactor) || 2.15));
    this.requestDraw();
    return true;
  }
  resetFocus() {
    this.viewCentre = null;
    this.zoom = this.homeZoom;
    this.requestDraw();
  }
  unprojectToPlane(clientX, clientY, plane) {
    const camera = this.projector;
    if (!camera || !plane?.origin || !plane?.normal) return null;
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * camera.pixelRatio;
    const sy = (clientY - rect.top) * camera.pixelRatio;
    const rx = (sx - camera.ox) / camera.scale;
    const py = (camera.oy - sy) / camera.scale;
    const ex = [camera.cy, -camera.sy, 0];
    const ey = [camera.sy * camera.sp, camera.cy * camera.sp, -camera.cp];
    const direction = [camera.sy * camera.cp, camera.cy * camera.cp, camera.sp];
    const base = camera.centre.map((value, index) => value + ex[index] * rx + ey[index] * py);
    const denominator = direction[0] * plane.normal[0] + direction[1] * plane.normal[1] + direction[2] * plane.normal[2];
    if (Math.abs(denominator) < 1e-9) return null;
    const distance = plane.origin.reduce((total, value, index) => total + (value - base[index]) * plane.normal[index], 0) / denominator;
    if (!Number.isFinite(distance)) return null;
    return base.map((value, index) => value + direction[index] * distance);
  }
  notifyFrame() {
    for (const listener of this.frameListeners) { try { listener(); } catch { /* Overlay drawing must not break preview rendering. */ } }
  }
  requestDraw() {
    if (this.drawPending) return;
    this.drawPending = true;
    requestAnimationFrame(() => { this.drawPending = false; this.draw(); });
  }
  setObjects(objects, caption = '') {
    const source = (objects || []).filter((item) => item?.mesh?.vert?.length && item?.mesh?.tri?.length);
    this.caption.textContent = this.canvas.dataset.webglFallback === 'true'
      ? `${caption} · ${this.translate('La aceleración 3D no está disponible; se utiliza la vista compatible.')}`
      : caption;
    this.centre = [0, 0, 0];
    this.worldMin = [Infinity, Infinity, Infinity];
    this.worldMax = [-Infinity, -Infinity, -Infinity];
    this.totalPreviewTriangles = 0;
    let vertexCount = 0;
    this.objects = source.map((item) => {
      const vertices = item.mesh.vert;
      const count = vertices.length / 3;
      const rgb = /^#[0-9a-f]{6}$/i.test(item.color || '')
        ? [parseInt(item.color.slice(1, 3), 16), parseInt(item.color.slice(3, 5), 16), parseInt(item.color.slice(5, 7), 16)]
        : [137, 151, 168];
      for (let index = 0; index < vertices.length; index += 3) {
        const x = vertices[index], y = vertices[index + 1], z = vertices[index + 2];
        this.centre[0] += x; this.centre[1] += y; this.centre[2] += z;
        this.worldMin[0] = Math.min(this.worldMin[0], x); this.worldMax[0] = Math.max(this.worldMax[0], x);
        this.worldMin[1] = Math.min(this.worldMin[1], y); this.worldMax[1] = Math.max(this.worldMax[1], y);
        this.worldMin[2] = Math.min(this.worldMin[2], z); this.worldMax[2] = Math.max(this.worldMax[2], z);
      }
      vertexCount += count;
      this.totalPreviewTriangles += Math.floor(item.mesh.tri.length / 3);
      const accessoryIndex = item.accessoryIndex === undefined || item.accessoryIndex === null || item.accessoryIndex === '' ? NaN : Number(item.accessoryIndex);
      return {
        ...item,
        _accessoryBaseVertices: Number.isInteger(accessoryIndex) ? vertices.slice() : null,
        _accessoryBaseNormals: Number.isInteger(accessoryIndex) && item.mesh.norm instanceof Float32Array ? item.mesh.norm.slice() : null,
        _preview: {
          rotated: new Float32Array(vertices.length),
          rotatedNormals: new Float32Array(vertices.length),
          stamps: new Uint32Array(count),
          rgb,
        },
      };
    });
    if (vertexCount) {
      this.centre[0] /= vertexCount; this.centre[1] /= vertexCount; this.centre[2] /= vertexCount;
    } else {
      this.worldMin = [0, 0, 0]; this.worldMax = [0, 0, 0];
    }
    this.viewCentre = null; this.zoom = this.homeZoom;
    this.frameStamp = 0;
    this.draw();
  }
  setAccessoryPreviewTransform(accessoryIndex, transform = {}) {
    const index = Number(accessoryIndex);
    if (!Number.isInteger(index)) return false;
    let changed = false;
    for (const item of this.objects) {
      if (Number(item.accessoryIndex) !== index || !item._accessoryBaseVertices) continue;
      const pivot = Array.isArray(transform.pivot) ? transform.pivot.slice(0, 3) : [0, 0, 0];
      if (item.accessorySide === 'rear') pivot[0] += Number(transform.rearOffsetDelta) || 0;
      const result = transformHardwarePreviewMeshData(item._accessoryBaseVertices, item._accessoryBaseNormals, {
        pivot, translation: transform.translation || [0, 0, 0],
        axis: transform.axis || [0, 0, 1], angle: Number(transform.angle) || 0,
      });
      item.mesh.vert = result.vertices;
      item._accessoryPreviewVertices = result.vertices;
      if (result.normals) { item.mesh.norm = result.normals; item._accessoryPreviewNormals = result.normals; }
      changed = true;
    }
    if (changed) this.requestDraw();
    return changed;
  }
  commitAccessoryPreviewTransform(accessoryIndex) {
    const index = Number(accessoryIndex);
    if (!Number.isInteger(index)) return false;
    let committed = false;
    for (const item of this.objects) {
      if (Number(item.accessoryIndex) !== index || !item._accessoryPreviewVertices) continue;
      item._accessoryBaseVertices = item._accessoryPreviewVertices.slice();
      if (item._accessoryPreviewNormals) item._accessoryBaseNormals = item._accessoryPreviewNormals.slice();
      item._accessoryPreviewVertices = null;
      item._accessoryPreviewNormals = null;
      committed = true;
    }
    return committed;
  }
  draw() {
    const canvas = this.canvas;
    const deviceRatio = Math.max(0.75, Number(devicePixelRatio) || 1);
    const pixelRatio = Math.min(this.drag ? 0.85 : 1.5, deviceRatio);
    const width = Math.max(1, Math.floor(canvas.clientWidth * pixelRatio));
    const height = Math.max(1, Math.floor(canvas.clientHeight * pixelRatio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = this.ctx;
    const theme = document.documentElement.dataset.theme;
    ctx.fillStyle = theme === 'light' ? '#f3f6fa' : '#111a25';
    ctx.fillRect(0, 0, width, height);
    if (!this.objects.length || !this.totalPreviewTriangles) {
      ctx.fillStyle = theme === 'light' ? '#60748b' : '#9baabd';
      ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(this.translate('Genera la pieza para ver la geometría 3D.'), width / 2, height / 2);
      this.projector = null;
      this.notifyFrame();
      return;
    }

    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const centre = this.viewCentre || this.centre, worldMin = this.worldMin, worldMax = this.worldMax;
    // Project the eight cached AABB corners to fit the camera without walking every vertex.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      const x = (mask & 1 ? worldMax[0] : worldMin[0]) - centre[0];
      const y = (mask & 2 ? worldMax[1] : worldMin[1]) - centre[1];
      const z = (mask & 4 ? worldMax[2] : worldMin[2]) - centre[2];
      const rx = x * cy - y * sy;
      const ry = x * sy + y * cy;
      const py = ry * sp - z * cp;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
    const rangeX = Math.max(1e-6, maxX - minX), rangeY = Math.max(1e-6, maxY - minY);
    const scale = Math.min((width - 72) / rangeX, (height - 72) / rangeY) * this.zoom;
    const ox = width / 2 - ((minX + maxX) / 2) * scale;
    const oy = height / 2 + ((minY + maxY) / 2) * scale;
    this.projector = { centre: [...centre], cy, sy, cp, sp, scale, ox, oy, pixelRatio };

    // Real 3D work-bed plane: the grid is projected with the same yaw/pitch as the mesh.
    const spanX = Math.max(10, worldMax[0] - worldMin[0]);
    const spanY = Math.max(10, worldMax[1] - worldMin[1]);
    const floorZ = worldMin[2] - Math.max(0.5, (worldMax[2] - worldMin[2]) * 0.025);
    const x0 = worldMin[0] - spanX * 0.28, x1 = worldMax[0] + spanX * 0.28;
    const y0 = worldMin[1] - spanY * 0.28, y1 = worldMax[1] + spanY * 0.28;
    const projectBed = (x, y) => {
      const dx = x - centre[0], dy = y - centre[1], dz = floorZ - centre[2];
      const rx = dx * cy - dy * sy;
      const ry = dx * sy + dy * cy;
      const py = ry * sp - dz * cp;
      return [ox + rx * scale, oy - py * scale];
    };
    const bedCorners = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y]) => projectBed(x,y));
    ctx.beginPath(); ctx.moveTo(...bedCorners[0]); for (let i = 1; i < bedCorners.length; i++) ctx.lineTo(...bedCorners[i]); ctx.closePath();
    ctx.fillStyle = theme === 'light' ? '#e5eaf0' : '#1b2938'; ctx.fill();
    ctx.strokeStyle = theme === 'light' ? 'rgba(95,115,138,.42)' : 'rgba(151,174,199,.34)';
    ctx.lineWidth = Math.max(1, width / 1100); ctx.stroke();
    const gridCount = 14;
    ctx.strokeStyle = theme === 'light' ? 'rgba(106,128,151,.28)' : 'rgba(151,174,199,.2)';
    ctx.lineWidth = Math.max(0.7, width / 1500);
    for (let i = 0; i <= gridCount; i++) {
      const tx = i / gridCount, ty = i / gridCount;
      const xa = x0 + (x1 - x0) * tx, ya = y0 + (y1 - y0) * ty;
      const a = projectBed(xa, y0), b = projectBed(xa, y1);
      const c = projectBed(x0, ya), d = projectBed(x1, ya);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.moveTo(...c); ctx.lineTo(...d); ctx.stroke();
    }

    this.frameStamp = (this.frameStamp + 1) >>> 0;
    if (!this.frameStamp) {
      for (const object of this.objects) object._preview.stamps.fill(0);
      this.frameStamp = 1;
    }
    const stamp = this.frameStamp;
    // Full topology is essential at rest: taking every Nth triangle leaves
    // disconnected fragments that look like spikes instead of a solid part.
    // During active rotation only, lower the global sample budget to preserve
    // interaction speed; pointer-up immediately redraws the complete surface.
    const step = previewTriangleStep(this.totalPreviewTriangles, 3_500, !!this.drag);
    const triangles = [];
    let globalTriangleIndex = 0;
    for (const object of this.objects) {
      const tri = object.mesh.tri;
      const rotated = object._preview.rotated;
      const stamps = object._preview.stamps;
      const rgb = object._preview.rgb;
      const sourceVertices = object.mesh.vert;
      const sourceNormals = object.mesh.norm;
      const rotatedNormals = object._preview.rotatedNormals;
      const count = tri.length / 3;
      const ensureRotated = (vertexIndex) => {
        if (stamps[vertexIndex] === stamp) return;
        const offset = vertexIndex * 3;
        const x = sourceVertices[offset] - centre[0];
        const y = sourceVertices[offset + 1] - centre[1];
        const z = sourceVertices[offset + 2] - centre[2];
        const rx = x * cy - y * sy;
        const ry = x * sy + y * cy;
        rotated[offset] = rx;
        rotated[offset + 1] = ry * sp - z * cp;
        rotated[offset + 2] = ry * cp + z * sp;
        if (sourceNormals?.length === sourceVertices.length) {
          const nx = sourceNormals[offset], ny = sourceNormals[offset + 1], nz = sourceNormals[offset + 2];
          const nrx = nx * cy - ny * sy;
          const nry = nx * sy + ny * cy;
          rotatedNormals[offset] = nrx;
          rotatedNormals[offset + 1] = nry * sp - nz * cp;
          rotatedNormals[offset + 2] = nry * cp + nz * sp;
        }
        stamps[vertexIndex] = stamp;
      };
      for (let t = 0; t < count; t += 1) {
        if (globalTriangleIndex++ % step !== 0) continue;
        const ia = tri[t * 3], ib = tri[t * 3 + 1], ic = tri[t * 3 + 2];
        ensureRotated(ia); ensureRotated(ib); ensureRotated(ic);
        const ai = ia * 3, bi = ib * 3, ci = ic * 3;
        const ax = rotated[ai], ay = rotated[ai + 1], az = rotated[ai + 2];
        const bx = rotated[bi], by = rotated[bi + 1], bz = rotated[bi + 2];
        const cx = rotated[ci], cyv = rotated[ci + 1], cz = rotated[ci + 2];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cyv - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (sourceNormals?.length === sourceVertices.length) {
          nx = rotatedNormals[ai] + rotatedNormals[bi] + rotatedNormals[ci];
          ny = rotatedNormals[ai + 1] + rotatedNormals[bi + 1] + rotatedNormals[ci + 1];
          nz = rotatedNormals[ai + 2] + rotatedNormals[bi + 2] + rotatedNormals[ci + 2];
        }
        const normalLength = Math.hypot(nx, ny, nz) || 1;
        const light = Math.max(0, (nx * 0.35 + ny * -0.42 + nz * 0.84) / normalLength);
        const shade = Math.max(0.42, Math.min(1.18, 0.58 + light * 0.56));
        triangles.push({
          depth: (rotated[ai + 2] + rotated[bi + 2] + rotated[ci + 2]) / 3,
          points: [[ox + ax * scale, oy - ay * scale], [ox + bx * scale, oy - by * scale], [ox + cx * scale, oy - cyv * scale]],
          fill: `rgb(${Math.round(rgb[0] * shade)},${Math.round(rgb[1] * shade)},${Math.round(rgb[2] * shade)})`,
        });
      }
    }
    triangles.sort((a, b) => a.depth - b.depth);
    ctx.lineJoin = 'round';
    for (const item of triangles) {
      ctx.beginPath(); ctx.moveTo(...item.points[0]); ctx.lineTo(...item.points[1]); ctx.lineTo(...item.points[2]); ctx.closePath();
      ctx.fillStyle = item.fill; ctx.fill();
    }
    if (this.drag && this.totalPreviewTriangles > triangles.length) {
      ctx.fillStyle = theme === 'light' ? '#60748b' : '#9baabd'; ctx.font = '11px Segoe UI, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(this.translate('La vista previa se ha simplificado para mantener la respuesta; la geometría de fabricación no se modifica.'), width - 14, height - 14);
    }
    this.notifyFrame();
  }
}

export function createThermoformWorkspace({ translate = (value) => value, showView = () => {}, onBack = () => {} } = {}) {
  const root = document;
  const canvas = $('thermoform-viewer', root);
  const caption = $('thermoform-viewer-caption', root);
  const hardwareCanvas = $('thermoform-hardware-viewer', root);
  const hardwareCaption = $('thermoform-hardware-viewer-caption', root);
  const hardwareAnchorLayer = $('thermoform-hardware-anchor-layer', root);
  const hardwareStage = hardwareAnchorLayer?.parentElement || null;
  let viewer;
  let hardwareViewer;
  try {
    viewer = new ThermoformWebGLViewer(canvas, caption, translate);
  } catch (error) {
    // Si WebGL2 está desactivado o el controlador no puede inicializarlo, se
    // reemplaza el canvas (un canvas con contexto WebGL no admite contexto 2D).
    const fallbackCanvas = canvas.cloneNode(false);
    fallbackCanvas.dataset.webglFallback = 'true';
    canvas.replaceWith(fallbackCanvas);
    viewer = new TriangleCanvasViewer(fallbackCanvas, caption, translate);
    if (caption) caption.textContent = translate('La aceleración 3D no está disponible; se utiliza la vista compatible.');
  }
  try {
    hardwareViewer = new ThermoformWebGLViewer(hardwareCanvas, hardwareCaption, translate);
  } catch (error) {
    // Keep a separate compatible canvas for Step 2 if the device cannot create
    // another WebGL2 context; the final Step 3 viewer remains independent.
    const fallbackCanvas = hardwareCanvas.cloneNode(false);
    fallbackCanvas.dataset.webglFallback = 'true';
    hardwareCanvas.replaceWith(fallbackCanvas);
    hardwareViewer = new TriangleCanvasViewer(fallbackCanvas, hardwareCaption, translate);
    if (hardwareCaption) hardwareCaption.textContent = translate('La aceleración 3D no está disponible; se utiliza la vista compatible.');
  }
  let worker = null;
  let requestSequence = 0;
  let pending = new Map();
  let source = null;
  let sourceName = '';
  let analysis = null;
  let originalAnalysis = null;
  let regionEdits = {};
  let accessories = [];
  let accessoryPanel = null;
  let selectedRegionIds = new Set();
  let workflow = null;
  let preferredViewerMode = null;
  let machineModeTouched = false;
  const syntheticRearPreviewCache = new WeakMap();
  let workflowStale = false;
  let workflowStaleKind = null;
  let continuePromise = null;
  let hardwareRefreshTimer = null;
  let hardwareRefreshQueued = false;
  let currentWorkId = null;
  let selectedPullAxis = 'auto';
  let designOffsetMm = { x: 0, y: 0 };
  let placementDrag = null;
  let hardwareFocusedAnchor = null;
  let removeHardwareFrameListener = null;
  let axisReviewBusy = false;
  let generationBusy = false;
  let exportBusy = false;
  let previewBusy = false;
  let viewerModeRefreshQueued = false;
  let sourceUrl = null;
  const dbPending = new Map();
  const bedProfilePending = new Map();
  const exportSavePending = new Map();

  function flushQueuedViewerMode() {
    if (!viewerModeRefreshQueued || generationBusy || exportBusy || previewBusy) return false;
    viewerModeRefreshQueued = false;
    const modeControl = $('thermoform-viewer-mode', root);
    if (!modeControl || modeControl.value === 'formed') return false;
    void modeControl.onchange?.();
    return true;
  }

  const accessoryRoot = $('thermoform-accessory-list', root);
  const accessoryNote = $('thermoform-accessory-note', root);
  const accessoryTypes = ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente'];
  // The visible “Rosca” control creates the original two-sided threaded neck.
  // The separate “Tornillo M3” control preserves the female M3 screw tower.
  const accessoryButtonTypes = Object.freeze({ argolla: 'argolla', arito: 'arito', rosca: 'cuello', gancho: 'gancho', cuello: 'rosca', bisagra: 'bisagra', grapa: 'grapa', saliente: 'saliente' });
  const accessoryTranslate = (key, params) => translate(ACCESSORY_LABELS[key] || key, params);
  if (accessoryRoot) {
    accessoryPanel = new AccessoryPanelController({
      root: accessoryRoot, note: accessoryNote, getItems: () => accessories,
      translate: accessoryTranslate,
      onSave: () => {},
      onSchedule: () => queueHardwareRegeneration(),
      onRemove: (index) => {
        const removed = accessories[index];
        const result = removeThermoformAccessory(accessories, index);
        if (result.ok) {
          accessories = result.items;
          const neck = accessories.find((item) => item?.tipo === 'cuello');
          if (!neck && $('thermoform-neck-closure', root)) $('thermoform-neck-closure', root).value = 'none';
          accessoryPanel.render();
          queueHardwareRegeneration({ forceFull: ['cuello', 'bisagra', 'grapa'].includes(removed?.tipo) });
        }
      },
    });
    accessoryPanel.render();
  }

  function addAccessoryFromButton(type) {
    if (!accessoryTypes.includes(type)) return;
    if (!analysis?.regions?.length) {
      setStatus('Analiza la imagen primero.', 'warning');
      return;
    }
    const result = addThermoformAccessory(accessories, type, type === 'cuello' ? { connectorClosure: $('thermoform-neck-closure', root)?.value || 'none' } : undefined);
    if (!result.ok) {
      if (result.reason === 'neck-already-exists' && !workflowContainsConfiguredHardware(workflow, accessories)) {
        // A connector can remain selected after a failed or incomplete build.
        // Retry the complete paired geometry instead of treating it as a valid
        // duplicate and leaving the wizard on a preview without the connector.
        setStatus('El conector ya está configurado; regenerando la pieza.', 'info');
        queueHardwareRegeneration({ autoOnFirstPlacement: true, forceFull: true });
        return;
      }
      setStatus(result.reason === 'neck-already-exists'
        ? 'Ya existe un conector roscado en esta pieza.'
        : 'No se pudo añadir ese herraje.', 'warning');
      return;
    }
    accessories = result.items;
    accessoryPanel?.render();
    if (type === 'cuello') {
      const closure = result.items.find((item) => item?.tipo === 'cuello')?.connectorComplemento || 'none';
      if (connectorClosureControl) connectorClosureControl.value = closure;
      lastConnectorClosureRequest = closure;
      setStatus(closure === 'bisagra' ? 'Conector roscado con bisagra añadido.'
        : closure === 'grapa' ? 'Conector roscado con grapa añadido.' : 'Conector roscado añadido.', 'success');
    } else setStatus('Herraje añadido.', 'success');
    // The threaded connector and hinge are a two-face mechanical closure.
    // Rebuild their complete geometry; never send this pair through the cheap
    // accessory-only patch path.
    queueHardwareRegeneration({ autoOnFirstPlacement: true, forceFull: ['cuello', 'bisagra'].includes(type) });
  }
  // Bind the static controls directly. Orca/Electron can stop propagation on
  // document-level delegated clicks while switching wizard panels; direct
  // listeners keep the actual connector button actionable in that host.
  Object.entries(accessoryButtonTypes).forEach(([buttonId, type]) => {
    const button = $('thermoform-add-' + buttonId, root);
    button?.addEventListener('click', (event) => {
      event.preventDefault();
      addAccessoryFromButton(type);
    });
  });
  const connectorClosureControl = $('thermoform-neck-closure', root);
  let lastConnectorClosureRequest = connectorClosureControl?.value || '';
  const handleConnectorClosureChange = () => {
    if (!connectorClosureControl) return;
    const selectedClosure = ['none', 'grapa', 'bisagra'].includes(connectorClosureControl.value)
      ? connectorClosureControl.value : null;
    if (selectedClosure == null) return;

    // The selector is the complete action: choosing an option creates the
    // threaded connector when it does not exist yet, and creates its selected
    // companion in the same operation. The user must not click the Rosca tile
    // first.
    let result;
    const neck = accessories.find((item) => item?.tipo === 'cuello');
    if (!neck) {
      result = addThermoformAccessory(accessories, 'cuello', { connectorClosure: selectedClosure });
    } else {
      if (selectedClosure === lastConnectorClosureRequest
        && neck.connectorComplemento === selectedClosure) return;
      result = updateThermoformConnectorClosure(accessories, selectedClosure);
    }
    if (!result?.ok) {
      setStatus('No se pudo actualizar el complemento del conector.', 'warning');
      connectorClosureControl.value = neck?.connectorComplemento || '';
      return;
    }
    accessories = result.items;
    lastConnectorClosureRequest = selectedClosure;
    accessoryPanel?.render();
    setStatus('Complemento del conector actualizado. Regenerando la pieza…', 'info');

    // Rebuild the actual model immediately from the newly selected option.
    // Do not route this geometry-changing selector through the incremental
    // accessory-only patch path.
    if (hardwareRefreshTimer) clearTimeout(hardwareRefreshTimer);
    hardwareRefreshTimer = null;
    hardwareRefreshQueued = false;
    if (generationBusy || exportBusy || previewBusy) {
      workflowStale = true;
      workflowStaleKind = 'geometry';
      hardwareRefreshQueued = true;
      updateButtons();
      return;
    }
    void generate(workflow ? 'hardware' : 'initial');
  };
  connectorClosureControl?.addEventListener('input', handleConnectorClosureChange);
  connectorClosureControl?.addEventListener('change', handleConnectorClosureChange);

  function getPlacementData() {
    return workflow?.automaticWorkflow?.hardware?.placement || null;
  }
  function rearPreviewPiecesFor(result = workflow) {
    const actualRear = result?.preview?.posterior?.piezas;
    if (Array.isArray(actualRear) && actualRear.length) return actualRear;
    const rearFace = result?.automaticWorkflow?.rearFace;
    if (rearFace?.enabled !== true || !Array.isArray(rearFace.axis?.p) || !Array.isArray(rearFace.axis?.t)) return [];
    if (syntheticRearPreviewCache.has(result)) return syntheticRearPreviewCache.get(result);
    const reflected = createMirroredThermoformPreviewPieces(result?.preview?.forma?.piezas || [], rearFace.axis);
    syntheticRearPreviewCache.set(result, reflected);
    return reflected;
  }
  function currentPullAxis() {
    return String(workflow?.pullAxisOrientation?.sourceAxis || selectedPullAxis || 'z+').toLowerCase();
  }
  function hardwarePreviewTransform() {
    const front = [
      ...(workflow?.preview?.forma?.piezas || []),
      ...(workflow?.preview?.hardwareAccessories?.front || []),
    ];
    const rear = [
      ...rearPreviewPiecesFor(workflow),
      ...(workflow?.preview?.hardwareAccessories?.rear || []),
    ];
    const offsets = getTwoSidedThermoformPreviewOffsets(front, rear);
    const orientation = workflow?.pullAxisOrientation || {};
    const axis = currentPullAxis();
    const zOffset = Number(orientation.formedGroupZOffsetMm) || 0;
    const thickness = Number(workflow?.project?.plate?.thickness) || finiteInput(root, 'thermoform-sheet', 1.6);
    const wallHeight = Number(workflow?.project?.metadata?.nativeThermoformProduction?.wallHeightMm) || 3;
    const z = Math.max(thickness, wallHeight) + 0.08;
    const frontOffset = rear.length ? Number(offsets.frontOffset) || 0 : 0;
    const rearOffset = rear.length ? Number(offsets.rearOffset) || 0 : frontOffset;
    const normal = pullAxisPreviewPlaneNormal(axis);
    return { axis, frontOffset, rearOffset, zOffset, z, normal };
  }
  function anchorSourcePoint(anchor, mapped = null) {
    const placement = mapped || anchor;
    if (mapped?.point && mapped?.normal) {
      const offset = Number(mapped.offsetOutMm) || 0;
      return [
        Number(mapped.point[0]) + Number(mapped.normal[0]) * offset,
        Number(mapped.point[1]) + Number(mapped.normal[1]) * offset,
      ];
    }
    if (Array.isArray(anchor?.p) && anchor.p.length >= 2) return [Number(anchor.p[0]), Number(anchor.p[1])];
    return [0, 0];
  }
  function anchorWorldPoint(anchor, mapped = null, transform = hardwarePreviewTransform()) {
    const [x, y] = anchorSourcePoint(anchor, mapped);
    return transformSourcePointToHardwarePreview([x, y, transform.z], transform);
  }
  function hardwareContourCentre(contour) {
    if (!Array.isArray(contour) || !contour.length) return [0, 0];
    let x = 0, y = 0, count = 0;
    for (const point of contour) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const px = Number(point[0]), py = Number(point[1]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      x += px; y += py; count += 1;
    }
    return count ? [x / count, y / count] : [0, 0];
  }
  function hardwareAnchorOutwardDirection(anchor, mapped, contourCentre) {
    const supplied = mapped?.normal || anchor?.normal;
    if (Array.isArray(supplied) && supplied.length >= 2) {
      const nx = Number(supplied[0]), ny = Number(supplied[1]), length = Math.hypot(nx, ny);
      if (Number.isFinite(length) && length > 1e-5) return [nx / length, ny / length];
    }
    const [x, y] = anchorSourcePoint(anchor, mapped);
    let dx = x - contourCentre[0], dy = y - contourCentre[1];
    let length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length < 1e-5) { dx = 0; dy = -1; length = 1; }
    return [dx / length, dy / length];
  }
  const HARDWARE_GIZMO_SVG = `<svg class="thermoform-hardware-gizmo-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="mlHardwareGizmoGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe5a0"/><stop offset=".42" stop-color="#f2a83c"/><stop offset="1" stop-color="#a95d19"/></linearGradient>
      <linearGradient id="mlHardwareGizmoDark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#536273"/><stop offset="1" stop-color="#182432"/></linearGradient>
      <filter id="mlHardwareGizmoShadow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2"/></filter>
    </defs>
    <g class="thermoform-hardware-gizmo-art">
      <path class="thermoform-gizmo-leader-shadow" d="M10 48 H42"/>
      <path class="thermoform-gizmo-leader" d="M10 48 H42"/>
      <path class="thermoform-gizmo-axis-shadow" d="M53 48 H83"/>
      <path class="thermoform-gizmo-axis" d="M53 48 H83"/>
      <path class="thermoform-gizmo-arrow" d="M76 40 L86 48 L76 56"/>
      <path class="thermoform-gizmo-rotation" d="M34 22 A29 29 0 0 1 77 30"/>
      <path class="thermoform-gizmo-rotation-arrow" d="M70 21 L79 29 L68 32"/>
      <rect class="thermoform-gizmo-anchor-base" x="3" y="40" width="18" height="16" rx="4"/>
      <path class="thermoform-gizmo-anchor-groove" d="M7 43 V53 M12 42 V54 M17 43 V53"/>
      <circle class="thermoform-gizmo-anchor-pin" cx="12" cy="48" r="5.4"/>
      <circle class="thermoform-gizmo-handle-shadow" cx="48" cy="50" r="13"/>
      <circle class="thermoform-gizmo-handle" cx="48" cy="48" r="10.2"/>
      <ellipse class="thermoform-gizmo-handle-highlight" cx="44.5" cy="44.2" rx="3.4" ry="2.1"/>
    </g>
  </svg>`;
  function syncHardwareAnchorOverlay() {
    if (!hardwareAnchorLayer) return;
    const placement = getPlacementData();
    const anchors = Array.isArray(placement?.anchors) ? placement.anchors : [];
    if (!workflow || !anchors.length || !hardwareViewer?.projectPoint) {
      hardwareAnchorLayer.replaceChildren();
      return;
    }
    const transform = hardwarePreviewTransform();
    const contourCentre = hardwareContourCentre(placement.contour);
    const wanted = new Set();
    anchors.forEach((anchor, index) => {
      const key = String(index);
      wanted.add(key);
      let button = hardwareAnchorLayer.querySelector(`[data-accessory-index="${index}"]`);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'thermoform-hardware-anchor-handle';
        button.dataset.accessoryIndex = key;
        button.innerHTML = HARDWARE_GIZMO_SVG
          .replaceAll('mlHardwareGizmoGold', `mlHardwareGizmoGold-${index}`)
          .replaceAll('mlHardwareGizmoDark', `mlHardwareGizmoDark-${index}`)
          .replaceAll('mlHardwareGizmoShadow', `mlHardwareGizmoShadow-${index}`);
        hardwareAnchorLayer.append(button);
      }
      const mapped = placementDrag?.index === index ? placementDrag.previewPlacement : null;
      const world = anchorWorldPoint(anchor, mapped, transform);
      const projected = hardwareViewer.projectPoint(world);
      button.hidden = !projected?.visible;
      if (projected?.visible) {
        const source = anchorSourcePoint(anchor, mapped);
        const outward = hardwareAnchorOutwardDirection(anchor, mapped, contourCentre);
        const outerWorld = transformSourcePointToHardwarePreview([
          source[0] + outward[0] * 12,
          source[1] + outward[1] * 12,
          transform.z,
        ], transform);
        const outerProjected = hardwareViewer.projectPoint(outerWorld) || { x: projected.x, y: projected.y - 1 };
        const gizmo = getHardwareGizmoScreenPosition(projected, outerProjected, 36);
        button.style.left = `${gizmo.x}px`;
        button.style.top = `${gizmo.y}px`;
        const svg = button.querySelector('svg');
        if (svg) svg.style.transform = `rotate(${gizmo.angle}deg)`;
      }
      const kind = String(anchor.tipo || '');
      button.dataset.kind = kind;
      button.setAttribute('aria-label', `${translate(kind || 'Herraje')}: ${translate('Haz clic en el control para acercar la zona del herraje; arrástralo para moverlo.')}`);
      button.title = `${translate(kind || 'Herraje')} · ${translate('Arrastra para recolocar')}`;
      button.classList.toggle('is-dragging', placementDrag?.index === index);
      button.classList.toggle('is-focused', hardwareFocusedAnchor === index);
    });
    for (const button of hardwareAnchorLayer.querySelectorAll('[data-accessory-index]')) {
      if (!wanted.has(button.dataset.accessoryIndex)) button.remove();
    }
  }
  function finishHardwareAnchorDrag(commit) {
    if (!placementDrag) return;
    const finished = placementDrag;
    placementDrag = null;
    if (!commit) hardwareViewer?.setAccessoryPreviewTransform?.(finished.index, {
      pivot: finished.startWorld, translation: [0, 0, 0], axis: finished.transform.normal, angle: 0,
      rearOffsetDelta: finished.transform.rearOffset - finished.transform.frontOffset,
    });
    hardwareAnchorLayer?.classList.remove('is-anchor-dragging');
    hardwareStage?.classList.remove('is-anchor-dragging');
    if (commit && finished.previewPlacement && accessories[finished.index]) {
      const mapped = finished.previewPlacement;
      const next = {
        ...accessories[finished.index],
        pos: Number(mapped.pos.toFixed(6)),
        offsetOutMm: Number(mapped.offsetOutMm.toFixed(2)),
        manualPlacement: true,
      };
      delete next.dir;
      accessories = accessories.map((item, index) => index === finished.index ? next : item);
      hardwareViewer?.commitAccessoryPreviewTransform?.(finished.index);
      const anchors = getPlacementData()?.anchors;
      if (Array.isArray(anchors) && anchors[finished.index]) {
        const sourcePoint = mapped.point || anchors[finished.index].p;
        const normal = mapped.normal || anchors[finished.index].normal;
        const offset = Number(mapped.offsetOutMm) || 0;
        const updatedAnchor = {
          ...anchors[finished.index], pos: next.pos, offsetOutMm: next.offsetOutMm, manualPlacement: true,
          p: [Number(sourcePoint?.[0]) + Number(normal?.[0] || 0) * offset, Number(sourcePoint?.[1]) + Number(normal?.[1] || 0) * offset],
          normal: [Number(normal?.[0]) || 0, Number(normal?.[1]) || 1],
        };
        workflow.automaticWorkflow.hardware.placement.anchors = anchors.map((anchor, index) => index === finished.index ? updatedAnchor : anchor);
      }
      accessoryPanel?.render();
      queueHardwareRegeneration();
    }
    syncHardwareAnchorOverlay();
  }
  // Capture anchor drags at the whole 3D stage, before the canvas receives the
  // pointer. Some Electron/Chromium builds do not reliably retarget pointer events
  // to auto-pointer-events children inside a pointer-events:none overlay. Hit-test
  // the visible handles as well as their buttons so the user can grab the marker
  // or its immediate edge and never accidentally orbit the camera.
  function hardwareAnchorButtonAtPointer(event) {
    const direct = event.target?.closest?.('[data-accessory-index]');
    if (direct && hardwareAnchorLayer?.contains(direct)) return direct;
    if (!hardwareAnchorLayer) return null;
    const candidates = Array.from(hardwareAnchorLayer.querySelectorAll('[data-accessory-index]')).map((button) => ({
      index: Number(button.dataset.accessoryIndex),
      rect: button.getBoundingClientRect(),
    }));
    const hit = findHardwareAnchorHit(event.clientX, event.clientY, candidates, 9);
    return hit == null ? null : hardwareAnchorLayer.querySelector(`[data-accessory-index="${hit}"]`);
  }
  if (hardwareStage) {
    hardwareStage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || placementDrag) return;
      const button = hardwareAnchorButtonAtPointer(event);
      if (!button) return;
      const index = Number(button.dataset.accessoryIndex);
      const placement = getPlacementData();
      const anchor = placement?.anchors?.[index];
      const ring = placement?.contour;
      if (!anchor || !Array.isArray(ring) || ring.length < 3 || !hardwareViewer?.unprojectToPlane) return;
      const transform = hardwarePreviewTransform();
      const origin = anchorWorldPoint(anchor, null, transform);
      const plane = { origin, normal: transform.normal };
      const pointerWorld = hardwareViewer.unprojectToPlane(event.clientX, event.clientY, plane);
      if (!pointerWorld) {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
        setStatus('No se pudo calcular el plano de arrastre. Gira ligeramente la vista y vuelve a intentarlo.', 'warning');
        return;
      }
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      placementDrag = {
        index, pointerId: event.pointerId, transform, moved: false, startClientX: event.clientX, startClientY: event.clientY,
        startWorld: [...origin], startNormal: Array.isArray(anchor.normal) ? anchor.normal.slice(0, 2) : [0, 1],
        grabOffset: getHardwareAnchorGrabOffset(origin, pointerWorld),
        plane,
        previewPlacement: {
          point: [...anchor.p], normal: [0, 0], pos: Number(anchor.pos) || 0,
          offsetOutMm: Number(anchor.offsetOutMm) || 0,
        },
      };
      hardwareStage.classList.add('is-anchor-dragging');
      hardwareAnchorLayer.classList.add('is-anchor-dragging');
      button.classList.add('is-dragging');
      hardwareStage.setPointerCapture?.(event.pointerId);
    }, true);
    hardwareStage.addEventListener('pointermove', (event) => {
      if (!placementDrag || placementDrag.pointerId !== event.pointerId) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      if (Math.hypot(event.clientX - placementDrag.startClientX, event.clientY - placementDrag.startClientY) >= 3) placementDrag.moved = true;
      const placement = getPlacementData();
      if (!Array.isArray(placement?.contour) || placement.contour.length < 3) return;
      const pointerWorld = hardwareViewer.unprojectToPlane(event.clientX, event.clientY, placementDrag.plane);
      if (!pointerWorld) return;
      const world = applyHardwareAnchorGrabOffset(pointerWorld, placementDrag.grabOffset);
      const local = transformPreviewPointToSource(world, placementDrag.transform);
      const mapped = projectThermoformPointerToBoundary(placement.contour, [local[0], local[1]]);
      const anchor = placement.anchors?.[placementDrag.index];
      if (anchor && mapped && hardwareViewer?.setAccessoryPreviewTransform) {
        const endWorld = anchorWorldPoint(anchor, mapped, placementDrag.transform);
        const translation = endWorld.map((value, axis) => value - placementDrag.startWorld[axis]);
        const fromNormal = rotateSourcePointForPullAxis([
          Number(placementDrag.startNormal[0]) || 0,
          Number(placementDrag.startNormal[1]) || 0,
          0,
        ], placementDrag.transform.axis);
        const toNormal = rotateSourcePointForPullAxis([
          Number(mapped.normal?.[0]) || 0,
          Number(mapped.normal?.[1]) || 0,
          0,
        ], placementDrag.transform.axis);
        const cross = [
          fromNormal[1] * toNormal[2] - fromNormal[2] * toNormal[1],
          fromNormal[2] * toNormal[0] - fromNormal[0] * toNormal[2],
          fromNormal[0] * toNormal[1] - fromNormal[1] * toNormal[0],
        ];
        const axisNormal = placementDrag.transform.normal;
        const sin = cross[0] * axisNormal[0] + cross[1] * axisNormal[1] + cross[2] * axisNormal[2];
        const cos = Math.max(-1, Math.min(1, fromNormal.reduce((sum, value, i) => sum + value * toNormal[i], 0)));
        const angle = Math.atan2(sin, cos);
        hardwareViewer.setAccessoryPreviewTransform(placementDrag.index, {
          pivot: placementDrag.startWorld, translation, axis: axisNormal, angle,
          rearOffsetDelta: placementDrag.transform.rearOffset - placementDrag.transform.frontOffset,
        });
      }
      placementDrag.previewPlacement = mapped;
      syncHardwareAnchorOverlay();
    }, true);
    hardwareStage.addEventListener('pointerup', (event) => {
      if (placementDrag?.pointerId !== event.pointerId) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      const finished = placementDrag;
      const selectedAnchor = getPlacementData()?.anchors?.[finished.index];
      const focusPoint = selectedAnchor ? anchorWorldPoint(selectedAnchor, null, finished.transform) : null;
      const didMove = finished.moved === true;
      hardwareFocusedAnchor = finished.index;
      finishHardwareAnchorDrag(didMove);
      if (!didMove && focusPoint) hardwareViewer?.focusPoint?.(focusPoint, 2.35);
      syncHardwareAnchorOverlay();
    }, true);
    hardwareStage.addEventListener('pointercancel', (event) => {
      if (placementDrag?.pointerId !== event.pointerId) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      finishHardwareAnchorDrag(false);
    }, true);
    hardwareStage.addEventListener('lostpointercapture', (event) => {
      if (placementDrag?.pointerId === event.pointerId) finishHardwareAnchorDrag(false);
    });
  }
  if (hardwareViewer?.addFrameListener) removeHardwareFrameListener = hardwareViewer.addFrameListener(syncHardwareAnchorOverlay);
  const hardwareViewReset = $('thermoform-hardware-view-reset', root);
  if (hardwareViewReset) {
    hardwareViewReset.title = translate('Restablecer la vista completa de la pieza.');
    hardwareViewReset.setAttribute('aria-label', translate('Restablecer la vista completa de la pieza.'));
  }
  hardwareViewReset?.addEventListener('click', () => {
    hardwareFocusedAnchor = null;
    hardwareViewer?.resetFocus?.();
    syncHardwareAnchorOverlay();
  });
  window.addEventListener('resize', syncHardwareAnchorOverlay);

  function setStatus(message, kind = 'info') {
    const output = $('thermoform-status', root);
    if (output) { output.textContent = translate(message); output.dataset.kind = kind; }
  }
  function setWorkflowStatus(message, kind = 'info') {
    const output = $('thermoform-workflow-status', root);
    if (!output) return;
    output.textContent = translate(message);
    output.dataset.kind = kind;
    output.setAttribute('aria-live', 'polite');
  }
  function setGenerationIndicator(active, message = '', kind = 'generation', targetSelector = '') {
    const ids = ['thermoform-generation-indicator', 'thermoform-result-generation-indicator'];
    for (const id of ids) {
      const indicator = $(id, root);
      if (!indicator) continue;
      indicator.hidden = !active;
      indicator.dataset.kind = kind;
      indicator.setAttribute('aria-busy', active ? 'true' : 'false');
      const label = indicator.querySelector('[data-thermoform-operation-message]');
      if (label && message) label.textContent = translate(message);
    }
    root.querySelectorAll('.thermoform-operation-button.is-operation-loading').forEach((button) => {
      button.classList.remove('is-operation-loading');
      button.removeAttribute('aria-busy');
    });
    if (active && targetSelector) {
      const button = root.querySelector(targetSelector);
      if (button) { button.classList.add('is-operation-loading'); button.setAttribute('aria-busy', 'true'); }
    }
  }
  const yieldToPaint = () => new Promise((resolve) => setTimeout(resolve, 0));
  function updateButtons() {
    $('thermoform-analyse', root).disabled = !source || generationBusy || exportBusy || previewBusy;
    const operationBusy = generationBusy || exportBusy || previewBusy;
    const exportTarget = $('thermoform-export-slicer', root);
    const checkExportProfile = $('thermoform-check-export-profile', root);
    if (exportTarget) exportTarget.disabled = operationBusy;
    if (checkExportProfile) checkExportProfile.disabled = operationBusy;
    const activeRegions = analysis?.regions?.filter((region) => regionEdits[String(region.id)]?.enabled !== false).length ?? 0;
    $('thermoform-generate', root).disabled = !activeRegions || !!workflow || operationBusy;
    const machineGenerate = $('thermoform-machine-generate', root);
    if (machineGenerate) machineGenerate.disabled = !activeRegions || (!!workflow && !workflowStale) || operationBusy;
    const regenerate = $('thermoform-regenerate', root);
    if (regenerate) regenerate.disabled = !activeRegions || !workflow || !workflowStale || operationBusy;
    $('thermoform-save', root).disabled = !workflow || workflowStale || operationBusy;
    const viewerMode = $('thermoform-viewer-mode', root);
    if (viewerMode) viewerMode.disabled = operationBusy;
    $('thermoform-export-actions', root).querySelectorAll('button[data-export]').forEach((button) => {
      // A completed set of matrices must remain actionable even when the
      // advisory/readiness summary has not yet been refreshed. The click path
      // always runs a fresh physical preflight and refuses unsafe exports.
      // This avoids leaving every export permanently grey with no explanation.
      button.disabled = workflow?.automaticWorkflow?.toolingReady !== true || workflowStale || operationBusy;
      button.setAttribute('aria-disabled', button.disabled ? 'true' : 'false');
    });
    const hardwarePanel = $('thermoform-accessory-panel', root);
    const continueResult = $('thermoform-continue-result', root);
    const canContinue = activeRegions > 0 && (!workflow || workflow?.automaticWorkflow?.previewReady === true || workflow?.automaticWorkflow?.readyForExport === true);
    if (continueResult) continueResult.disabled = !canContinue || operationBusy;
    if (hardwarePanel) hardwarePanel.classList.toggle('is-operation-busy', operationBusy);
    const axisSelect = $('thermoform-pull-axis', root);
    const axisButton = $('thermoform-review-axis', root);
    const toolingReady = workflow?.automaticWorkflow?.toolingReady === true;
    if (axisSelect) axisSelect.disabled = !toolingReady || workflowStale || axisReviewBusy || operationBusy;
    if (axisButton) axisButton.disabled = !toolingReady || workflowStale || axisReviewBusy || operationBusy;
    if (viewerMode) {
      for (const option of viewerMode.options) {
        if (['male', 'female', 'pair'].includes(option.value)) option.disabled = !toolingReady;
      }
    }
    const reset = $('thermoform-regions-reset', root);
    if (reset) reset.disabled = !analysis?.regions?.length;
    const splitVertical = $('thermoform-regions-split-vertical', root);
    const splitHorizontal = $('thermoform-regions-split-horizontal', root);
    const merge = $('thermoform-regions-merge', root);
    if (splitVertical) splitVertical.disabled = selectedRegionIds.size !== 1;
    if (splitHorizontal) splitHorizontal.disabled = selectedRegionIds.size !== 1;
    if (merge) merge.disabled = selectedRegionIds.size < 2;
  }
  function defaultRegionHeight(region) {
    const settings = currentSettings();
    if (settings.heightMode === 'color-steps') {
      return defaultClassicRegionHeight(region, {
        regions: analysis?.regions ?? [],
        palette: analysis?.palette ?? [],
        edits: regionEdits,
        reliefMinHeightMm: settings.reliefMinHeightMm,
        reliefMaxHeightMm: settings.reliefMaxHeightMm,
        fallbackHeightMm: settings.reliefHeightMm,
      });
    }
    return settings.reliefHeightMm;
  }

  function resetRegionEdits() {
    if (!analysis?.regions?.length) { regionEdits = {}; return; }
    regionEdits = Object.fromEntries(analysis.regions.map((region, index) => [String(region.id), {
      enabled: true,
      name: `${translate('Región')} ${index + 1}`,
      paletteIndex: Number(region.paletteIndex) || 0,
      heightMm: defaultRegionHeight(region),
      heightManuallySet: false,
    }]));
  }
  function activeRegionCount() {
    return analysis?.regions?.filter((region) => regionEdits[String(region.id)]?.enabled !== false).length ?? 0;
  }
  function updateRegionEdit(regionId, key, value) {
    const current = regionEdits[regionId] ?? { enabled: true, paletteIndex: 0, heightMm: 2.4, heightManuallySet: false };
    if (key === 'name' && String(value).length > 80) {
      setStatus('El nombre de región no puede superar 80 caracteres.', 'error');
      return;
    }
    if (key === 'heightMm') {
      const height = Number(value);
      if (!Number.isFinite(height) || height < 0.4 || height > 60) {
        setStatus('La altura debe estar entre 0,4 y 60 mm.', 'error');
        renderRegionEditor();
        return;
      }
      $('thermoform-height-mode', root).value = 'individual';
      current.heightManuallySet = true;
      current.heightMm = height;
      syncHeightMode();
    } else if (key === 'paletteIndex') { current.paletteIndex = Number(value); delete current.customColor; }
    else if (key === 'enabled') { current.enabled = value === true; if (!current.enabled) selectedRegionIds.delete(regionId); }
    else if (key === 'name') current.name = String(value).trim();
    else if (key === 'customColor') current.customColor = String(value).toUpperCase();
    regionEdits = { ...regionEdits, [regionId]: current };
    if (key === 'paletteIndex') refreshUntouchedRegionHeights();
    else renderRegionEditor();
    invalidateWorkflow();
    updateButtons();
    if (!activeRegionCount()) setStatus('Debe quedar al menos una región activa.', 'error');
    else setStatus('Cambios de región guardados en el proyecto.', 'success');
  }
  function renderRegionEditor() {
    const panel = $('thermoform-region-editor', root);
    const list = $('thermoform-region-list', root);
    const summary = $('thermoform-region-summary', root);
    if (!panel || !analysis?.regions?.length) { if (panel) panel.hidden = true; return; }
    panel.hidden = false;
    list.replaceChildren(); summary.replaceChildren();
    const active = activeRegionCount();
    const excluded = analysis.regions.length - active;
    for (const [label, value] of [[translate('Regiones activas'), active], [translate('Regiones excluidas'), excluded]]) {
      const chip = document.createElement('span'); chip.className = 'thermoform-stat'; chip.textContent = `${label}: ${value}`; summary.append(chip);
    }
    analysis.regions.forEach((region, index) => {
      const id = String(region.id);
      const edit = regionEdits[id] ?? { enabled: true, name: `${translate('Región')} ${index + 1}`, paletteIndex: Number(region.paletteIndex) || 0, heightMm: defaultRegionHeight(region), heightManuallySet: false };
      regionEdits[id] = edit;
      const row = document.createElement('div'); row.className = 'thermoform-region-row';
      if (edit.enabled === false) row.classList.add('is-excluded');
      const actionsWrap = document.createElement('div'); actionsWrap.className = 'thermoform-region-actions';
      const includeWrap = document.createElement('label'); includeWrap.className = 'thermoform-region-include'; includeWrap.title = translate('Activa para incluir esta región en la pieza; desactiva para excluirla del molde y de la impresión.');
      const include = document.createElement('input'); include.type = 'checkbox'; include.checked = edit.enabled !== false; include.setAttribute('aria-label', `${translate('Incluir región')} ${index + 1}`);
      include.addEventListener('change', () => updateRegionEdit(id, 'enabled', include.checked));
      const includeCaption = document.createElement('span'); includeCaption.textContent = translate('Incluir región'); includeWrap.append(include, includeCaption);
      const mergeSelectWrap = document.createElement('label'); mergeSelectWrap.className = 'thermoform-region-merge-select'; mergeSelectWrap.title = translate('Marca varias regiones y pulsa Fusionar seleccionadas para tratarlas como una sola.');
      const mergeSelect = document.createElement('input'); mergeSelect.type = 'checkbox'; mergeSelect.checked = selectedRegionIds.has(id); mergeSelect.disabled = edit.enabled === false; mergeSelect.setAttribute('aria-label', `${translate('Seleccionar para fusionar')} ${index + 1}`);
      mergeSelect.addEventListener('change', () => { if (mergeSelect.checked) selectedRegionIds.add(id); else selectedRegionIds.delete(id); updateButtons(); });
      const mergeCaption = document.createElement('span'); mergeCaption.textContent = translate('Fusionar'); mergeSelectWrap.append(mergeSelect, mergeCaption);
      actionsWrap.append(includeWrap, mergeSelectWrap);
      const main = document.createElement('label'); main.className = 'thermoform-region-main';
      const nameCaption = document.createElement('small'); nameCaption.textContent = `${translate('Nombre de región')} · ${index + 1}`;
      const name = document.createElement('input'); name.type = 'text'; name.maxLength = 80; name.value = edit.name ?? `${translate('Región')} ${index + 1}`; name.disabled = edit.enabled === false;
      name.setAttribute('aria-label', nameCaption.textContent); name.addEventListener('change', () => updateRegionEdit(id, 'name', name.value)); main.append(nameCaption, name);
      const nameHelp = document.createElement('small'); nameHelp.className = 'thermoform-region-help'; nameHelp.textContent = translate('Cambia el nombre usado para identificar esta zona en el proyecto.'); main.append(nameHelp);
      const colourWrap = document.createElement('label'); colourWrap.className = 'thermoform-region-control';
      const colourCaption = document.createElement('small'); colourCaption.textContent = translate('Color de impresión');
      const colourLine = document.createElement('span'); colourLine.className = 'thermoform-region-colour';
      const swatch = document.createElement('i');
      const colour = document.createElement('select'); colour.setAttribute('aria-label', colourCaption.textContent); colour.disabled = edit.enabled === false;
      (analysis.palette ?? []).forEach((paletteItem, paletteIndex) => {
        const option = document.createElement('option'); option.value = String(paletteIndex); option.textContent = `${paletteIndex + 1} · ${paletteItem.color}`; option.selected = paletteIndex === Number(edit.paletteIndex); colour.append(option);
      });
      swatch.style.backgroundColor = edit.customColor ?? analysis.palette?.[Number(edit.paletteIndex)]?.color ?? region.color ?? '#808080';
      colour.addEventListener('change', () => updateRegionEdit(id, 'paletteIndex', colour.value));
      const customColour = document.createElement('input'); customColour.type = 'color'; customColour.value = /^#[0-9A-Fa-f]{6}$/.test(edit.customColor ?? '') ? edit.customColor : (analysis.palette?.[Number(edit.paletteIndex)]?.color ?? region.color ?? '#808080'); customColour.title = translate('Pintar región'); customColour.setAttribute('aria-label', `${translate('Pintar región')} ${index + 1}`); customColour.disabled = edit.enabled === false;
      customColour.addEventListener('change', () => updateRegionEdit(id, 'customColor', customColour.value));
      colourLine.append(swatch, colour, customColour); colourWrap.append(colourCaption, colourLine);
      const colourHelp = document.createElement('small'); colourHelp.className = 'thermoform-region-help'; colourHelp.textContent = translate('Selecciona el canal o color que se utilizará para imprimir esta región.'); colourWrap.append(colourHelp);
      const heightWrap = document.createElement('label'); heightWrap.className = 'thermoform-region-control thermoform-region-height';
      const heightCaption = document.createElement('small'); heightCaption.textContent = translate('Altura (mm)');
      const height = document.createElement('input'); height.type = 'number'; height.min = '0.4'; height.max = '60'; height.step = '0.1'; height.value = Number(edit.heightMm ?? defaultRegionHeight(region)).toFixed(1); height.disabled = edit.enabled === false; height.setAttribute('aria-label', `${translate('Altura (mm)')} ${index + 1}`);
      height.addEventListener('change', () => updateRegionEdit(id, 'heightMm', height.value)); heightWrap.append(heightCaption, height);
      const heightHelp = document.createElement('small'); heightHelp.className = 'thermoform-region-help'; heightHelp.textContent = translate('Define la altura física de esta región. Si la cambias manualmente, deja de seguir el valor automático.'); heightWrap.append(heightHelp);
      row.append(actionsWrap, main, colourWrap, heightWrap);
      const area = document.createElement('small'); area.className = 'thermoform-region-area'; area.textContent = `${translate('Superficie')}: ${Number(region.areaPercent ?? 0).toFixed(1)}%`;
      row.append(area); list.append(row);
    });
    updateButtons();
  }
  function refreshUntouchedRegionHeights() {
    if (!analysis?.regions?.length) return;
    for (const region of analysis.regions) {
      const edit = regionEdits[String(region.id)];
      if (edit && !edit.heightManuallySet) edit.heightMm = defaultRegionHeight(region);
    }
    renderRegionEditor();
  }
  function invalidateWorkflow(kind = 'geometry') {
    if (!workflow) return;
    workflowStale = true;
    // Geometry edits supersede accessory-only edits. Hardware edits never
    // downgrade a pending full rebuild into a cheaper fitting refresh.
    if (kind === 'geometry' || !workflowStaleKind) workflowStaleKind = kind;
    setWorkflowStatus('Hay cambios pendientes. Pulsa Siguiente para actualizar el diseño.', 'warning');
    if (hardwareCaption) hardwareCaption.textContent = translate('La vista previa anterior se mantiene mientras se actualizan los herrajes.');
    $('thermoform-export-actions', root).querySelectorAll('button[data-export]').forEach((button) => { button.disabled = true; });
    updateButtons();
  }
  function mergeHardwarePreviewPatch(patch) {
    return mergeHardwarePreviewPatchIntoWorkflow(workflow, patch);
  }
  function scheduleQueuedHardwareRefresh(delay = 120) {
    if (!hardwareRefreshQueued || !workflow) return;
    // Restart the debounce window on every accessory edit so typing/dragging
    // several controls produces one worker update after the user pauses.
    if (hardwareRefreshTimer) clearTimeout(hardwareRefreshTimer);
    hardwareRefreshTimer = setTimeout(() => {
      hardwareRefreshTimer = null;
      if (!hardwareRefreshQueued) return;
      if (generationBusy || exportBusy || previewBusy) return;
      if (workflowStaleKind === 'geometry') {
        // A pending geometry edit invalidates the incremental base mesh. Rebuild
        // the complete preview with the current accessory collection instead of
        // dropping the user's connector/hinge change and leaving the old model.
        hardwareRefreshQueued = false;
        void generate('hardware');
        return;
      }
      if (workflow.automaticWorkflow?.toolingReady === true) {
        hardwareRefreshQueued = false;
        void generate('hardware');
        return;
      }
      hardwareRefreshQueued = false;
      void refreshHardwarePreview();
    }, Math.max(0, delay));
  }
  async function refreshHardwarePreview({ showStatus = true } = {}) {
    if (!workflow || !analysis?.regions?.length || generationBusy || exportBusy || previewBusy) return false;
    generationBusy = true;
    const message = 'Actualizando solo los herrajes; se conserva la geometría de la pieza…';
    setGenerationIndicator(true, message, 'generation', '#thermoform-regenerate');
    setWorkflowStatus(message, 'info');
    setStatus(message, 'info');
    updateButtons();
    try {
      await yieldToPaint();
      const updated = await workerRequest('update-hardware-preview', { accessories: structuredClone(accessories) }, [], (stage) => {
        const progressMessage = stage === 'preview-ready' ? 'Vista previa de herrajes actualizada.' : message;
        setGenerationIndicator(true, progressMessage, 'generation', '#thermoform-regenerate');
        setStatus(progressMessage, 'info');
      });
      const merged = mergeHardwarePreviewPatch(updated);
      if (merged?.automaticWorkflow?.previewReady !== true) throw new Error('MoldLab Core no ha confirmado la vista previa de los herrajes.');
      displayWorkflow(merged);
      if (showStatus) {
        const done = 'Herrajes actualizados. La geometría de la pieza se ha reutilizado.';
        setWorkflowStatus(done, 'success');
        setStatus(done, 'success');
      }
      requestAnimationFrame(() => { hardwareViewer?.resize?.(); syncHardwareAnchorOverlay(); });
      return true;
    } catch (error) {
      workflowStale = true;
      workflowStaleKind = 'hardware';
      const detail = `${translate('No se han podido actualizar los herrajes.')}: ${error?.message || String(error)}`;
      setWorkflowStatus(detail, 'error');
      setStatus(detail, 'error');
      return false;
    } finally {
      generationBusy = false;
      setGenerationIndicator(false);
      flushQueuedViewerMode();
      updateButtons();
      scheduleQueuedHardwareRefresh(120);
    }
  }
  function queueHardwareRegeneration({ autoOnFirstPlacement = false, forceFull = false } = {}) {
    if (!analysis?.regions?.length) {
      setStatus('Analiza la imagen primero.', 'warning');
      return;
    }
    const pairedClosure = forceFull || accessories.some((item) => ['cuello', 'bisagra'].includes(item?.tipo));
    if (!workflow) {
      // If the connector is selected while the first preview is already being
      // generated, that request may have captured the previous accessory list.
      // Preserve a full-geometry invalidation and queue a second build; never
      // downgrade this paired closure to an accessory-only patch.
      if (autoOnFirstPlacement && accessories.length && !generationBusy && !exportBusy && !previewBusy) {
        void generate('initial');
      } else if (generationBusy || exportBusy || previewBusy) {
        if (pairedClosure) {
          workflowStale = true;
          workflowStaleKind = 'geometry';
        } else if (!workflowStaleKind) {
          workflowStaleKind = 'hardware';
        }
        hardwareRefreshQueued = true;
      }
      updateButtons();
      return;
    }
    invalidateWorkflow(pairedClosure ? 'geometry' : 'hardware');
    if (workflowStaleKind === 'geometry') {
      // Do not start a build from inside the accessory event handler. Queue the
      // work and let the shared debounced scheduler decide whether the base
      // geometry needs a full rebuild or an accessory-only worker patch. This
      // prevents overlapping generation when the user adds/edits a connector
      // while a geometry update is still settling.
      hardwareRefreshQueued = true;
      updateButtons();
      scheduleQueuedHardwareRefresh(160);
      return;
    }
    hardwareRefreshQueued = true;
    const message = 'Actualizando solo los herrajes; se conserva la geometría de la pieza…';
    setWorkflowStatus(message, 'info');
    setStatus(message, 'info');
    updateButtons();
    scheduleQueuedHardwareRefresh(160);
  }
  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('../moldlab-core/src/automatic/automatic-thermoform.worker.mjs?build=2.1.0', import.meta.url), { type: 'module', name: 'MoldLab-Thermoform' });
    worker.onmessage = (event) => {
      const data = event.data || {}, request = pending.get(data.id);
      if (!request) return;
      if (data.progress) { request.onProgress?.(data.progress.stage); return; }
      pending.delete(data.id);
      if (data.error) { const error = new Error(data.error); error.code = data.code ?? null; error.details = data.details ?? null; request.reject(error); }
      else request.resolve(data.result);
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'MoldLab worker failed.');
      for (const request of pending.values()) request.reject(error);
      pending.clear(); worker?.terminate(); worker = null;
      setStatus('No se ha podido generar la geometría.', 'error');
    };
    return worker;
  }
  function workerRequest(action, payload = {}, transfer = [], onProgress = null) {
    const current = ensureWorker(), id = ++requestSequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, onProgress });
      try { current.postMessage({ id, action, payload }, transfer); }
      catch (error) { pending.delete(id); reject(error); }
    });
  }
  function requestDb(action, payload = {}) {
    if (!window.parent || window.parent === window) return Promise.reject(new Error(translate('El puente SQLite de MoldLab no está disponible.')));
    const requestId = `moldlab-${Date.now().toString(36)}-${++requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { dbPending.delete(requestId); reject(new Error(translate('La solicitud al almacén local ha agotado el tiempo de espera.'))); }, 15000);
      dbPending.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'pcp-moldlab-db-request', requestId, action, payload }, '*');
    });
  }
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    if (event.data?.type === 'pcp-moldlab-db-response') {
      const entry = dbPending.get(event.data.requestId);
      if (!entry) return;
      clearTimeout(entry.timer); dbPending.delete(event.data.requestId);
      if (event.data.ok) entry.resolve(event.data.result);
      else entry.reject(new Error(event.data.error || 'SQLite request failed.'));
      return;
    }
    if (event.data?.type === 'pcp-thermoform-save-file-response') {
      const entry = exportSavePending.get(event.data.requestId);
      if (!entry) return;
      clearTimeout(entry.timer); exportSavePending.delete(event.data.requestId);
      if (event.data.error) entry.reject(new Error(event.data.error));
      else entry.resolve({ available: event.data.available === true, result: event.data.result ?? null });
      return;
    }
    if (event.data?.type === 'pcp-thermoform-bed-profile') {
      const entry = bedProfilePending.get(event.data.requestId);
      if (!entry) return;
      clearTimeout(entry.timer); bedProfilePending.delete(event.data.requestId);
      entry.resolve({ profile: event.data.profile ?? null, desktopBridgeAvailable: event.data.desktopBridgeAvailable === true });
    }
  });
  function requestBedProfile(targetSlicer = 'auto', selectionOverrides = null) {
    if (!window.parent || window.parent === window) return Promise.resolve({ profile: null, desktopBridgeAvailable: false });
    const requestId = `moldlab-bed-${Date.now().toString(36)}-${++requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { bedProfilePending.delete(requestId); reject(new Error(translate('No se recibió el perfil de cama de PCP.'))); }, 60000);
      bedProfilePending.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'pcp-thermoform-request-bed-profile', requestId, targetSlicer, selectionOverrides }, '*');
    });
  }
  const exportSlicerStorageKey = 'pcp.moldlab.exportSlicer';
  const exportProfileSelectionsStorageKey = 'pcp.moldlab.exportProfileSelections.v2';
  const exportSlicerSelect = $('thermoform-export-slicer', root);
  const exportProfileStatus = $('thermoform-export-profile-status', root);
  const exportProfilePicker = $('thermoform-export-profile-picker', root);
  const exportMachineProfileField = $('thermoform-export-machine-field', root);
  const exportMachineProfileSelect = $('thermoform-export-machine-profile', root);
  const exportProcessProfileSelect = $('thermoform-export-process-profile', root);
  const exportFilamentProfileList = $('thermoform-export-filament-profiles', root);
  const exportApplyProfilesButton = $('thermoform-apply-export-profiles', root);
  let pendingExportProfile = null;
  function readSavedExportProfileSelections(target = getExportTargetSlicer()) {
    try {
      const all = JSON.parse(window.localStorage?.getItem(exportProfileSelectionsStorageKey) || '{}');
      const value = all?.[target];
      if (!value || typeof value !== 'object') return null;
      return { machine: String(value.machine || ''), process: String(value.process || ''), filaments: Array.isArray(value.filaments) ? value.filaments.map((item) => String(item || '')) : [] };
    } catch (_) { return null; }
  }
  function saveExportProfileSelections(target, selections) {
    try {
      const all = JSON.parse(window.localStorage?.getItem(exportProfileSelectionsStorageKey) || '{}');
      all[target] = selections;
      window.localStorage?.setItem(exportProfileSelectionsStorageKey, JSON.stringify(all));
    } catch (_) { /* optional preference; export still uses the current selection */ }
  }
  const supportedExportSlicers = new Set(['snapmaker', 'bambu', 'orca', 'creality']);
  function getExportTargetSlicer() {
    const value = String(exportSlicerSelect?.value || 'snapmaker').trim().toLowerCase();
    return supportedExportSlicers.has(value) ? value : 'snapmaker';
  }
  function setExportProfileStatus(message, kind = 'idle') {
    if (!exportProfileStatus) return;
    exportProfileStatus.textContent = translate(message);
    exportProfileStatus.dataset.kind = kind;
  }
  try {
    const savedTarget = window.localStorage?.getItem(exportSlicerStorageKey);
    if (exportSlicerSelect && supportedExportSlicers.has(savedTarget)) exportSlicerSelect.value = savedTarget;
  } catch (_) { /* storage may be disabled in an embedded webview */ }
  async function resolveCompleteExportProfile(targetSlicer = getExportTargetSlicer(), selectionOverrides = readSavedExportProfileSelections(targetSlicer)) {
    setExportProfileStatus('Leyendo los perfiles del laminador seleccionado…', 'loading');
    try {
      const detected = await requestBedProfile(targetSlicer, selectionOverrides);
      const profile = detected?.profile;
      if (detected?.desktopBridgeAvailable !== true) {
        throw new Error(translate('No se ha podido leer el perfil de {slicer}. Abre ese laminador, selecciona máquina, proceso y filamentos, guarda los perfiles y vuelve a comprobar.')
          .replace('{slicer}', targetSlicer));
      }
      if (profile?.ok !== true) {
        const error = new Error(profile?.error ? translate(profile.error) : translate('No se ha podido leer el perfil de {slicer}. Abre ese laminador, selecciona máquina, proceso y filamentos, guarda los perfiles y vuelve a comprobar.').replace('{slicer}', targetSlicer));
        if (profile?.availablePresets) error.profile = profile;
        throw error;
      }
      if (String(profile.slicer || '').toLowerCase() !== targetSlicer) {
        throw new Error(translate('El perfil detectado no coincide con el laminador seleccionado.'));
      }
      const active = profile.activeProfiles;
      const complete = profile.profileSettingsComplete === true
        && active?.complete === true
        && !!active?.machine?.settings && Object.keys(active.machine.settings).length > 0
        && !!active?.process?.settings && Object.keys(active.process.settings).length > 0
        && Array.isArray(active.filaments) && active.filaments.length > 0
        && active.filaments.every((item) => item?.settings && Object.keys(item.settings).length > 0);
      if (!complete) {
        const detail = translate('No se encontraron perfiles completos para {slicer}. Comprueba que la máquina, el proceso y todos los filamentos están guardados en ese laminador.').replace('{slicer}', targetSlicer);
        const selected = active?.selected || {};
        const foundFilaments = Array.isArray(active?.filaments) ? active.filaments.map((item) => item?.name || 'sin nombre') : [];
        const missing = Array.isArray(active?.missingRequiredSettings) ? active.missingRequiredSettings : [];
        const selectedFilaments = Array.isArray(selected.filaments) ? selected.filaments : [];
        const compatible = profile.availablePresets || {};
        const diagnostic = [
          `máquina=${selected.machine || 'sin selección'}${active?.machine ? ' (encontrada)' : ' (no encontrada)'}`,
          `proceso=${selected.process || 'sin selección'}${active?.process ? ' (encontrado)' : ' (no encontrado)'}`,
          `filamentos declarados=${selectedFilaments.length}${selectedFilaments.length ? ` (${selectedFilaments.slice(0, 5).join(', ')}${selectedFilaments.length > 5 ? ', …' : ''})` : ''}`,
          `perfiles compatibles disponibles=${Array.isArray(compatible.filaments) ? compatible.filaments.length : 0}`,
          `procesos compatibles disponibles=${Array.isArray(compatible.processes) ? compatible.processes.length : 0}`,
          `filamentos encontrados=${foundFilaments.slice(0, 8).join(', ') || 'ninguno'}`,
          `ajustes ausentes=${missing.join(', ') || 'no especificados'}`,
        ].join(' · ');
        const error = new Error(`${translate('No se exportará un 3MF genérico sin parámetros de impresión.')} ${detail} ${diagnostic}`);
        error.profile = profile;
        throw error;
      }
      const requiredChannels = Math.max(1, Number(workflow?.project?.channelCount ?? 1));
      if (active.filaments.length < requiredChannels) {
        const error = new Error(translate('El proyecto requiere {required} canales de filamento, pero {slicer} solo tiene {available} perfiles seleccionados.')
          .replace('{required}', String(requiredChannels))
          .replace('{slicer}', targetSlicer)
          .replace('{available}', String(active.filaments.length)));
        // A profile may be individually valid but still have too few filament
        // slots for a multicolour project. Preserve the candidate list so the
        // same picker can complete the remaining channels instead of dead-ending.
        error.profile = profile;
        throw error;
      }
      return profile;
    } catch (error) {
      setExportProfileStatus(String(error?.message || error), 'error');
      throw error;
    }
  }
  function exportProfileSummary(profile) {
    const active = profile.activeProfiles;
    const names = active.filaments.map((item) => item.name).join(', ');
    return translate('Perfiles listos · Máquina: {machine} · Proceso: {process} · Filamentos: {filaments}')
      .replace('{machine}', active.machine.name)
      .replace('{process}', active.process.name)
      .replace('{filaments}', names);
  }
  function fillProfileSelect(select, options, placeholder, selectedValue = '') {
    if (!select) return;
    select.replaceChildren();
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = translate(placeholder);
    select.append(empty);
    for (const item of Array.isArray(options) ? options : []) {
      if (!item?.name) continue;
      const option = document.createElement('option');
      option.value = item.name;
      option.textContent = item.filamentType ? `${item.name} · ${item.filamentType}`
        : Number.isFinite(Number(item.layerHeight)) ? `${item.name} · ${Number(item.layerHeight).toLocaleString()} mm`
        : String(item.label || item.name);
      select.append(option);
    }
    if (selectedValue && [...select.options].some((option) => option.value === selectedValue)) select.value = selectedValue;
  }
  function renderExportProfilePicker(profile, target = getExportTargetSlicer()) {
    if (!exportProfilePicker || !profile?.availablePresets) return;
    pendingExportProfile = { profile, target };
    const saved = readSavedExportProfileSelections(target) || {};
    const selected = profile.activeProfiles?.selected || {};
    const available = profile.availablePresets;
    const machineNames = Array.isArray(available.machines) ? available.machines : [];
    const needsMachineSelection = profile.machineSelectionRequired === true;
    if (exportMachineProfileField && exportMachineProfileSelect) {
      exportMachineProfileField.hidden = !needsMachineSelection;
      if (needsMachineSelection) fillProfileSelect(exportMachineProfileSelect, machineNames, 'Selecciona una máquina', saved.machine || selected.machine || '');
      else exportMachineProfileSelect.value = saved.machine || selected.machine || '';
    }
    const processNames = Array.isArray(available.processes) ? available.processes : [];
    const exactStandard = processNames.filter((item) =>
      /(?:^|\b)0[.,]20\s+standard\b/i.test(String(item?.name || ''))
      && (!available.machine || String(item.name).toLowerCase().includes(String(available.machine).toLowerCase())));
    // When the slicer has no active process saved, suggest its real factory
    // 0.20 Standard preset for this exact machine. It is still an explicit
    // choice: the user must press Apply before it is used for an export.
    const suggestedProcess = exactStandard.length === 1 ? exactStandard[0].name
      : processNames.length === 1 ? processNames[0].name : '';
    fillProfileSelect(exportProcessProfileSelect, processNames, 'Selecciona un proceso', saved.process || selected.process || suggestedProcess);
    if (exportFilamentProfileList) {
      exportFilamentProfileList.replaceChildren();
      const channelCount = Math.max(1, Math.min(16, Number(workflow?.project?.channelCount ?? 1)));
      const selectedFilaments = Array.isArray(selected.filaments) && selected.filaments.length === channelCount ? selected.filaments : [];
      for (let index = 0; index < channelCount; index += 1) {
        const label = document.createElement('label');
        label.className = 'thermoform-field';
        const caption = document.createElement('span');
        caption.textContent = translate('Filamento del canal {channel}').replace('{channel}', String(index + 1));
        const select = document.createElement('select');
        select.dataset.filamentChannel = String(index);
        select.setAttribute('aria-label', caption.textContent);
        fillProfileSelect(select, available.filaments, 'Selecciona un filamento', saved.filaments?.[index] || selectedFilaments[index] || '');
        label.append(caption, select);
        const help = document.createElement('small'); help.className = 'thermoform-field-help-inline'; help.textContent = translate('Selecciona el perfil de material real asignado a este canal en el laminador.'); label.append(help);
        exportFilamentProfileList.append(label);
      }
    }
    exportProfilePicker.hidden = false;
    exportProfilePicker.dataset.target = target;
  }
  function hideExportProfilePicker() {
    if (exportProfilePicker) exportProfilePicker.hidden = true;
    pendingExportProfile = null;
  }
  async function applyExportProfileSelections() {
    if (!pendingExportProfile || exportApplyProfilesButton?.disabled) return;
    const target = pendingExportProfile.target;
    const machineRequired = exportMachineProfileField && !exportMachineProfileField.hidden;
    // When the machine picker is visible, require a choice made in that
    // picker. Do not silently reuse a stale localStorage value that may itself
    // be the .3mf project title written by Bambu Studio.
    const machine = String(machineRequired
      ? (exportMachineProfileSelect?.value || '')
      : (pendingExportProfile.profile?.activeProfiles?.selected?.machine
        || readSavedExportProfileSelections(target)?.machine || '')).trim();
    const process = String(exportProcessProfileSelect?.value || '').trim();
    const filaments = [...(exportFilamentProfileList?.querySelectorAll('select[data-filament-channel]') || [])]
      .sort((a, b) => Number(a.dataset.filamentChannel) - Number(b.dataset.filamentChannel))
      .map((select) => String(select.value || '').trim());
    // Bambu may need a two-stage selection: first the real installed machine,
    // then its compatible process and filament profiles. Detect that first
    // stage BEFORE requiring process/filament values, otherwise the UI can
    // never submit the machine choice and remains stuck on this step.
    const machineOnlyPass = Boolean(machineRequired && machine
      && (!process || !filaments.length || filaments.some((name) => !name)));
    if (machineRequired && !machine) {
      const message = translate('Selecciona una máquina');
      setExportProfileStatus(message, 'error');
      setStatus(message, 'error');
      return;
    }
    if (!machineOnlyPass && (!process || !filaments.length || filaments.some((name) => !name))) {
      const message = translate('Selecciona un proceso y un perfil de filamento para cada canal.');
      setExportProfileStatus(message, 'error');
      setStatus(message, 'error');
      return;
    }
    const selections = machineOnlyPass
      ? { machine }
      : { ...(machine ? { machine } : {}), process, filaments };
    if (exportApplyProfilesButton) exportApplyProfilesButton.disabled = true;
    setExportProfileStatus('Leyendo los perfiles del laminador seleccionado…', 'loading');
    try {
      const profile = await resolveCompleteExportProfile(target, selections);
      const resolvedSelections = {
        machine: profile.activeProfiles?.selected?.machine || machine,
        process: profile.activeProfiles?.selected?.process || process,
        filaments: profile.activeProfiles?.selected?.filaments || filaments,
      };
      saveExportProfileSelections(target, resolvedSelections);
      hideExportProfilePicker();
      setExportProfileStatus(exportProfileSummary(profile), 'success');
      setStatus('Perfiles de impresión guardados para las exportaciones de MoldLab.', 'success');
    } catch (error) {
      if (error?.profile?.availablePresets) renderExportProfilePicker(error.profile, target);
      const message = String(error?.message || error);
      setExportProfileStatus(message, 'error');
      setStatus(message, 'error');
    } finally { if (exportApplyProfilesButton) exportApplyProfilesButton.disabled = false; }
  }
  function requestNativeSaveFile(fileName, bytes) {
    if (!window.parent || window.parent === window) return Promise.resolve({ available: false });
    const requestId = `moldlab-save-${Date.now().toString(36)}-${++requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        exportSavePending.delete(requestId);
        reject(new Error(translate('No se recibió respuesta del diálogo de guardado de Windows.')));
      }, 180000);
      exportSavePending.set(requestId, { resolve, reject, timer });
      const transferBytes = bytes instanceof Uint8Array
        ? bytes.slice()
        : bytes instanceof ArrayBuffer
          ? bytes.slice(0)
          : ArrayBuffer.isView(bytes)
            ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice()
            : bytes;
      const payload = { type: 'pcp-thermoform-save-file', requestId, fileName, bytes: transferBytes };
      try {
        if (transferBytes instanceof Uint8Array && transferBytes.buffer instanceof ArrayBuffer) {
          window.parent.postMessage(payload, '*', [transferBytes.buffer]);
        } else if (transferBytes instanceof ArrayBuffer) {
          window.parent.postMessage(payload, '*', [transferBytes]);
        } else {
          window.parent.postMessage(payload, '*');
        }
      } catch (error) {
        clearTimeout(timer); exportSavePending.delete(requestId); reject(error);
      }
    });
  }
  function currentSettings() {
    return {
      designName: $('thermoform-name', root).value.trim() || sourceName || 'MoldLab · Termoformado',
      pullDirection: selectedPullAxis,
      maxDimensionMm: finiteInput(root, 'thermoform-width', 120),
      reliefHeightMm: finiteInput(root, 'thermoform-height', 2.4),
      sheetThicknessMm: finiteInput(root, 'thermoform-sheet', 1.6),
      heightMode: $('thermoform-height-mode', root).value,
      formMode: ['classic', 'plane', 'even'].includes($('thermoform-form-mode', root)?.value) ? $('thermoform-form-mode', root).value : 'plane',
      reliefMinHeightMm: finiteInput(root, 'thermoform-height-min', 1.2),
      reliefMaxHeightMm: finiteInput(root, 'thermoform-height-max', 3.2),
      machineMode: $('thermoform-machine-mode', root).value,
      machineModeExplicit: machineModeTouched,
      maxColorChannels: finiteInput(root, 'thermoform-channels', 4),
      draftMode: $('thermoform-draft', root).value,
      draftAngleDegrees: finiteInput(root, 'thermoform-draft-angle', 5),
      frameWidthMm: finiteInput(root, 'thermoform-mesh-margin', 4),
      wallMm: finiteInput(root, 'thermoform-wall', 8),
      baseMm: finiteInput(root, 'thermoform-base', 3),
      clearanceMm: finiteInput(root, 'thermoform-clearance', 0.25),
      alignmentPins: booleanInput(root, 'thermoform-pins', false),
      fastenersEnabled: booleanInput(root, 'thermoform-fasteners', false),
      ventilationEnabled: booleanInput(root, 'thermoform-vents', false),
      vacuumChannelsEnabled: booleanInput(root, 'thermoform-vacuum', true),
      manualBedWidthMm: $('thermoform-bed-width', root).value.trim() ? finiteInput(root, 'thermoform-bed-width', null) : null,
      manualBedDepthMm: $('thermoform-bed-depth', root).value.trim() ? finiteInput(root, 'thermoform-bed-depth', null) : null,
    };
  }
  function setMachineModeUi(modeValue) {
    const mode = modeValue === 'multicolor' ? 'multicolor' : 'monocolor';
    const input = $('thermoform-machine-mode', root);
    if (input) input.value = mode;
    root.querySelectorAll('[data-machine-mode-choice]').forEach((button) => {
      const selected = button.dataset.machineModeChoice === mode;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    const options = $('thermoform-machine-multicolor-options', root);
    if (options) options.hidden = mode !== 'multicolor';
    return mode;
  }
  function inferMachineModeForCurrentAnalysis() {
    if (machineModeTouched || !analysis) return $('thermoform-machine-mode', root)?.value || 'monocolor';
    return setMachineModeUi(inferMachineModeFromPalette(analysis.palette));
  }
  function applySettings(settings = {}) {
    const map = {
      'thermoform-name': 'designName', 'thermoform-width': 'maxDimensionMm', 'thermoform-height': 'reliefHeightMm', 'thermoform-sheet': 'sheetThicknessMm',
      'thermoform-height-mode': 'heightMode', 'thermoform-height-min': 'reliefMinHeightMm', 'thermoform-height-max': 'reliefMaxHeightMm',
      'thermoform-machine-mode': 'machineMode', 'thermoform-channels': 'maxColorChannels', 'thermoform-draft': 'draftMode',
      'thermoform-draft-angle': 'draftAngleDegrees', 'thermoform-mesh-margin': 'frameWidthMm', 'thermoform-wall': 'wallMm', 'thermoform-base': 'baseMm', 'thermoform-clearance': 'clearanceMm',
      'thermoform-pins': 'alignmentPins', 'thermoform-fasteners': 'fastenersEnabled', 'thermoform-vents': 'ventilationEnabled', 'thermoform-vacuum': 'vacuumChannelsEnabled',
      'thermoform-bed-width': 'manualBedWidthMm', 'thermoform-bed-depth': 'manualBedDepthMm',
    };
    for (const [id, key] of Object.entries(map)) {
      const input = $(id, root); if (!(key in settings)) continue;
      if (input.type === 'checkbox') input.checked = !!settings[key]; else input.value = settings[key] == null ? '' : String(settings[key]);
    }
    selectedPullAxis = ['auto', 'x+', 'x-', 'y+', 'y-', 'z+', 'z-'].includes(String(settings.pullDirection ?? 'auto')) ? String(settings.pullDirection ?? 'auto') : 'auto';
    const axisInput = $('thermoform-pull-axis', root);
    if (axisInput) axisInput.value = selectedPullAxis;
    const formModeInput = $('thermoform-form-mode', root);
    const formMode = ['classic', 'plane', 'even'].includes(settings.formMode) ? settings.formMode : 'plane';
    if (formModeInput) formModeInput.value = formMode;
    if (formMode === 'classic') $('thermoform-height-mode', root).value = 'color-steps';
    else if (!['individual'].includes($('thermoform-height-mode', root).value)) $('thermoform-height-mode', root).value = 'uniform';
    const heightRange = $('thermoform-height-range', root);
    if (heightRange) heightRange.hidden = formMode !== 'classic';
    // Older saved projects wrote the default monocolor value even when the
    // user never chose it. Only preserve a mode when it was explicitly picked.
    machineModeTouched = settings.machineModeExplicit === true
      && ['multicolor', 'monocolor'].includes(settings.machineMode);
    const mode = setMachineModeUi(machineModeTouched ? settings.machineMode : 'monocolor');
    root.querySelectorAll('[data-form-mode-choice]').forEach((button) => {
      const selected = button.dataset.formModeChoice === formMode;
      button.classList.toggle('is-selected', selected); button.setAttribute('aria-pressed', String(selected));
    });
  }
  function setSource(data, width, height, name, url = null, analysisFactor = 1) {
    if (width * height > MAX_PIXELS) throw new RangeError(translate('La imagen supera el límite de un millón de píxeles.'));
    source = { data: new Uint8ClampedArray(data), width, height, analysisFactor: Math.max(1, Number(analysisFactor) || 1) };
    machineModeTouched = false;
    setMachineModeUi('monocolor');
    sourceName = name || 'imagen'; analysis = null; originalAnalysis = null; regionEdits = {}; designOffsetMm = { x: 0, y: 0 }; selectedRegionIds.clear(); workflow = null; currentWorkId = null; selectedPullAxis = 'auto';
    $('thermoform-region-editor', root).hidden = true; $('thermoform-region-list', root).replaceChildren();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = url;
    const preview = $('thermoform-source-preview', root);
    preview.replaceChildren();
    if (url) {
      const image = new Image(); image.alt = sourceName; image.src = url; preview.append(image);
    }
    $('thermoform-source-meta', root).textContent = `${sourceName} · ${width} × ${height} px`;
    $('thermoform-analysis-summary', root).replaceChildren();
    $('thermoform-colour-list', root).replaceChildren();
    updateButtons();
    setStatus('Analiza la imagen para detectar regiones y colores.');
  }
  async function loadFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|bmp)$/i.test(file.type)) { setStatus('Selecciona primero una imagen válida.', 'error'); return; }
    try {
      const bitmap = await createImageBitmap(file);
      // Match the former working pipeline's 900 px working image. The original
      // upload is still preserved for reopening; only the analysis copy is bounded.
      const scale = Math.min(6, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)), MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(8, Math.round(bitmap.width * scale)), height = Math.max(8, Math.round(bitmap.height * scale));
      const imageCanvas = document.createElement('canvas'); imageCanvas.width = width; imageCanvas.height = height;
      const context = imageCanvas.getContext('2d', { willReadFrequently: true });
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
      context.clearRect(0, 0, width, height); context.drawImage(bitmap, 0, 0, width, height); bitmap.close?.();
      const pixels = context.getImageData(0, 0, width, height).data;
      setSource(pixels, width, height, file.name, URL.createObjectURL(file), scale);
      $('thermoform-name', root).value = file.name.replace(/\.[^.]+$/, '');
      return true;
    } catch (error) { setStatus(error.message || 'No se ha podido abrir la imagen.', 'error'); return false; }
  }
  async function openFromImageFile(file) {
    if (!file) return false;
    showView('thermoform');
    const loaded = await loadFile(file);
    if (!loaded || !source) return false;
    return await analyse();
  }
  async function loadSvg(svg, dimensions = {}) {
    setStatus('Preparando diseño vectorial…'); showView('thermoform');
    const blob = new Blob([svg.texto], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const widthMm = Number(dimensions.width ?? svg.ancho) || 100;
      const heightMm = Number(dimensions.height ?? svg.alto) || 100;
      const scale = Math.min(4, 1400 / Math.max(widthMm, heightMm));
      const width = Math.max(1, Math.min(1400, Math.round(widthMm * scale)));
      const height = Math.max(1, Math.min(1400, Math.round(heightMm * scale)));
      if (width * height > MAX_PIXELS) throw new RangeError(translate('La imagen supera el límite de un millón de píxeles.'));
      const imageCanvas = document.createElement('canvas'); imageCanvas.width = width; imageCanvas.height = height;
      const context = imageCanvas.getContext('2d', { willReadFrequently: true });
      context.clearRect(0, 0, width, height); context.drawImage(image, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      setSource(pixels, width, height, 'Diseño 2D MoldLab', URL.createObjectURL(new Blob([svg.texto], { type: 'image/svg+xml;charset=utf-8' })));
      $('thermoform-name', root).value = 'Diseño 2D MoldLab';
      const thicknessMm = Number(dimensions.thicknessMm);
      if (Number.isFinite(thicknessMm) && thicknessMm >= 0.4 && thicknessMm <= 60) {
        const heightInput = $('thermoform-height', root);
        heightInput.value = String(Math.round(thicknessMm * 10) / 10);
        heightInput.dispatchEvent(new Event('input', { bubbles: true }));
        heightInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      $('thermoform-status', root).textContent = translate('Imagen preparada desde el diseño 2D.');
      await analyse();
    } catch (error) { setStatus(error.message || 'No se ha podido preparar el diseño SVG.', 'error'); }
    finally { URL.revokeObjectURL(url); }
  }
  async function analyse() {
    if (!source) { setStatus('Selecciona una imagen para empezar.', 'warning'); return false; }
    $('thermoform-analyse', root).disabled = true;
    setStatus('Analizando imagen con MoldLab Core…');
    try {
      const pixels = new Uint8ClampedArray(source.data);
      const maxDimensionMm = Math.max(1, finiteInput(root, 'thermoform-width', 120));
      const mmPerPixel = maxDimensionMm / Math.max(source.width, source.height);
      // Same default raster cleanup as the reference motor: 1 mm² speck threshold and 0.8 source-pixel thin-strip width.
      const minRegionPixels = Math.max(1, Math.round(4 / (mmPerPixel * mmPerPixel))); // strong preset: discard raster specks below 4 mm²
      const minStripWidthPixels = 1.3 * Math.max(1, source.analysisFactor || 1); // remove thin raster artefacts below 1.3 source pixels
      analysis = await workerRequest('analyse', { data: pixels.buffer, width: source.width, height: source.height, maxColors: 8, minRegionPixels, minStripWidthPixels }, [pixels.buffer]);
      if (!analysis?.regions?.length) throw new Error(translate('No se han detectado regiones imprimibles en esta imagen.'));
      originalAnalysis = structuredClone(analysis);
      inferMachineModeForCurrentAnalysis();
      selectedRegionIds.clear();
      resetRegionEdits();
      const summary = $('thermoform-analysis-summary', root); summary.replaceChildren();
      for (const [label, value] of [[translate('Regiones detectadas'), analysis.summary?.regionCount ?? analysis.regions.length], [translate('Colores detectados'), analysis.summary?.colorCount ?? analysis.palette.length]]) {
        const item = document.createElement('span'); item.className = 'thermoform-stat'; item.textContent = `${label}: ${value}`; summary.append(item);
      }
      const list = $('thermoform-colour-list', root); list.replaceChildren();
      for (const item of analysis.palette) {
        const swatch = document.createElement('span'); swatch.className = 'thermoform-swatch'; swatch.title = `${item.color} · ${item.percent}%`; swatch.style.backgroundColor = item.color; list.append(swatch);
      }
      $('thermoform-analysis-card', root).hidden = false;
      renderRegionEditor();
      setStatus('Análisis completado', 'success');
      updateButtons();
      return true;
    } catch (error) { analysis = null; originalAnalysis = null; regionEdits = {}; selectedRegionIds.clear(); $('thermoform-region-editor', root).hidden = true; $('thermoform-region-list', root).replaceChildren(); setStatus(error.message || 'No se ha podido analizar la imagen.', 'error'); updateButtons(); return false; }
    finally { $('thermoform-analyse', root).disabled = !source; }
  }
  function renderAxisReview(plan = workflow?.smartToolingPlan) {
    const select = $('thermoform-pull-axis', root);
    const status = $('thermoform-axis-status', root);
    const summary = $('thermoform-axis-summary', root);
    const candidates = $('thermoform-axis-candidates', root);
    if (!select || !status || !summary || !candidates) return;
    select.value = selectedPullAxis || 'auto';
    summary.replaceChildren(); candidates.replaceChildren();
    if (!plan?.available) {
      status.textContent = translate(plan?.note ? 'No disponible' : 'La comparación de desmoldeo aún no se ha calculado.');
      status.dataset.kind = 'warning';
      return;
    }
    status.textContent = translate('Comparación de desmoldeo completada.');
    status.dataset.kind = 'success';
    const recommended = plan.candidates?.find((item) => item.id === plan.recommendedAxis);
    const selected = plan.candidates?.find((item) => item.id === plan.selectedAxis);
    const confidenceLabel = ({ high: 'Alta', medium: 'Media', ambiguous: 'Ambigua' })[plan.confidence] || 'No disponible';
    const summaryText = `${translate('Eje recomendado')}: ${plan.recommendedLabel || recommended?.label || plan.recommendedAxis || '—'} · ${translate('Eje evaluado')}: ${plan.selectedLabel || selected?.label || plan.selectedAxis || '—'} · ${translate('Confianza')}: ${translate(confidenceLabel)}`;
    const headline = document.createElement('strong'); headline.textContent = summaryText; summary.append(headline);
    for (const candidate of plan.candidates ?? []) {
      const card = document.createElement('div');
      card.className = 'thermoform-axis-candidate';
      if (candidate.id === plan.recommendedAxis) card.classList.add('is-recommended');
      if (candidate.id === plan.selectedAxis) card.classList.add('is-selected');
      const head = document.createElement('div'); head.className = 'thermoform-axis-candidate-head';
      const label = document.createElement('strong'); label.textContent = candidate.label || candidate.id;
      const risk = document.createElement('span'); risk.className = `thermoform-axis-risk risk-${candidate.risk?.level || 'unknown'}`;
      risk.textContent = translate(candidate.risk?.level === 'low' ? 'Bajo' : candidate.risk?.level === 'moderate' ? 'Moderado' : candidate.risk?.level === 'high' ? 'Alto' : 'No disponible');
      head.append(label, risk); card.append(head);
      const detail = document.createElement('small');
      detail.textContent = `${translate('Socavado')}: ${Number(candidate.undercutAreaPercent ?? 0).toFixed(2)}% · ${translate('Salida insuficiente')}: ${Number(candidate.lowDraftAreaPercent ?? 0).toFixed(2)}%`;
      card.append(detail);
      const flags = document.createElement('small');
      flags.textContent = [candidate.id === plan.recommendedAxis ? translate('Eje recomendado') : '', candidate.id === plan.selectedAxis ? translate('Eje evaluado') : ''].filter(Boolean).join(' · ');
      if (flags.textContent) card.append(flags);
      candidates.append(card);
    }
    const note = document.createElement('p'); note.className = 'thermoform-axis-note';
    note.textContent = workflow?.pullAxisOrientation?.applied
      ? `${translate('Orientación física aplicada: el eje seleccionado se ha alineado con +Z y la geometría se ha apoyado en la cama.')} ${translate('La orientación se aplica a la pieza, la matriz macho y la matriz hembra, y se conserva en las exportaciones 3MF y el kit.')}`
      : translate('Compara las seis direcciones y aplica físicamente la orientación elegida a la pieza y a las dos matrices.');
    candidates.append(note);
  }

  function preflightIssueText(issue) {
    const code = typeof issue === 'string' ? issue : String(issue?.code || issue?.type || issue?.kind || '');
    const repairedOverlap = code === 'HOLES_OVERLAP' && issue?.repair === 'manifold-hole-union';
    const messages = {
      PULL_AXIS_NOT_PHYSICALLY_APPLIED: 'Aplica una dirección de desmoldeo y regenera la geometría antes de validar la fabricación.',
      PRINT_PART_MANIFOLD_INVALID: 'Una de las piezas no forma un sólido cerrado válido. Revisa esa pieza antes de exportar.',
      PRINT_PART_MESH_INVALID: 'La malla de una pieza contiene problemas geométricos. Revisa la pieza indicada.',
      PRINT_PART_EXCEEDS_BED_XY: 'Una pieza es más ancha o profunda que el área imprimible segura de la impresora.',
      PRINT_PART_EXCEEDS_BED_HEIGHT: 'Una pieza supera la altura máxima disponible en la impresora.',
      PRINT_PLATE_EXCEEDS_BED_XY: 'El conjunto de piezas de una bandeja no cabe en el área imprimible segura.',
      PRINT_PLATE_EXCEEDS_BED_HEIGHT: 'El conjunto de piezas supera la altura máxima de impresión.',
      PRINT_PARTS_VOLUME_INTERSECTION: 'Dos piezas ocupan el mismo espacio y podrían imprimirse una dentro de otra. Separa o corrige esas piezas.',
      PRINT_PART_NOT_RESTING_ON_BUILD_PLATE: 'Una pieza no está apoyada sobre la base de impresión. Revisa su orientación.',
      PRINT_PART_BELOW_BUILD_PLATE: 'Una parte de la pieza queda por debajo de la base de impresión.',
      PRINT_PART_SUPPORT_REVIEW: 'Esta pieza tiene voladizos que podrían necesitar soportes.',
      PRINT_PART_BED_CONTACT_REVIEW: 'La superficie de apoyo de esta pieza es reducida; puede despegarse durante la impresión.',
      PRINT_COLLISION_CHECK_FAILED: 'No se pudo completar la comprobación de separación entre dos piezas.',
      ACTIVE_BED_PROFILE_INVALID: 'El perfil de la impresora no contiene unas dimensiones de cama válidas.',
      ACTIVE_BED_PROFILE_NO_SAFE_AREA: 'El perfil de la impresora no permite calcular una zona de impresión segura.',
      PRINT_PART_SOLID_MISSING: 'Falta la geometría de una pieza necesaria para fabricar.',
      PRINT_PART_INSPECTION_FAILED: 'No se pudo inspeccionar una pieza. Revisa su geometría.',
      PRINT_PART_3MF_PRECISION_DEGENERATES: 'Al convertir esta pieza a 3MF se pierden algunos triángulos pequeños. Comprueba el archivo en el laminador.',
      BED_PRINTABLE_HEIGHT_UNKNOWN: 'El perfil de impresora no indica su altura máxima; ese límite no se ha podido comprobar.',
      ACTIVE_BED_PROFILE_NOT_CHECKED: 'Todavía no se ha comprobado la cama porque falta detectar el perfil activo de la impresora.',
      PRINT_COLLISION_ANALYSIS_LIMIT_REACHED: 'Hay demasiadas piezas para completar todas las comprobaciones de separación. Revisa el conjunto en el laminador.',
      RASTER_DETAILS_BELOW_NOZZLE: 'Algunos detalles de la imagen son más pequeños que el ancho de línea recomendado por la boquilla. Pueden perder definición o desaparecer al imprimir; aumenta esas zonas o revísalas en el laminador.',
      DETAILS_BELOW_NOZZLE_TARGET: 'Algunos detalles son más pequeños que el ancho de línea recomendado por la boquilla. Pueden perder definición o desaparecer al imprimir.',
      RASTER_NARROW_FEATURES: 'Hay trazos demasiado estrechos para la boquilla configurada. Pueden quedar débiles o no imprimirse; aumenta su grosor.',
      HOLES_OVERLAP: repairedOverlap
        ? 'Se han detectado huecos interiores que se solapan. MoldLab los ha unido durante la reparación automática; revisa el resultado en el laminador.'
        : 'Hay huecos interiores o contornos que se cruzan. Revisa el contorno de origen porque puede crear cavidades incorrectas.',
      REGION_FEATURE_BELOW_MINIMUM: 'Una región contiene detalles más pequeños que el grosor mínimo recomendado. Esas zonas pueden quedar frágiles o desaparecer al imprimir.',
      RELIEF_BELOW_MINIMUM: 'El relieve de una o más regiones es demasiado bajo para la boquilla configurada. Aumenta la altura del relieve.',
      RASTER_COVERAGE_BELOW_50: 'La imagen tiene grandes zonas transparentes o vacías. Comprueba que el contorno exterior detectado sea el que necesitas.',
      RASTER_COMPONENTS_DISCARDED: 'El análisis ha descartado pequeñas zonas aisladas de la imagen. Revisa si falta algún detalle importante.',
      SMALL_COMPONENTS_DISCARDED: 'Se han descartado pequeños componentes aislados porque no alcanzan el tamaño mínimo de análisis.',
      RASTER_NO_PRINTABLE_REGIONS: 'No se han encontrado zonas que puedan convertirse en piezas imprimibles.',
      RASTER_CHANNEL_LIMIT_EXCEEDED: 'La imagen contiene más colores que canales disponibles en la impresora.',
      RASTER_PALETTE_MERGED_TO_CHANNELS: 'Se han agrupado colores similares para ajustarlos al número de canales de la impresora.',
      LOW_AREA_PALETTE_COLOURS: 'Hay colores que ocupan una zona muy pequeña y podrían ser difíciles de imprimir con fiabilidad.',
      LOW_IMAGE_COVERAGE: 'La imagen contiene grandes zonas transparentes o excluidas. Revisa el contorno exterior.',
      PALETTE_WILL_BE_REDUCED_TO_CHANNELS: 'La paleta se reducirá al número de canales de la impresora. Comprueba los colores resultantes.',
      RING_SELF_INTERSECTION: 'El contorno de una región se cruza consigo mismo. Corrige el trazado de esa zona.',
      HOLE_OUTSIDE_OUTER_CONTOUR: 'Un hueco de la imagen queda fuera del contorno exterior.',
      HOLE_AREA_NOT_INSIDE_OUTER_BOUNDS: 'Un hueco no queda completamente dentro del contorno exterior.',
      REGION_OUTSIDE_PLATE: 'Una región queda fuera de la placa de fabricación.',
      REGION_HEIGHT_INVALID: 'Una región tiene una altura física no válida.',
      REGIONS_OVERLAP: 'Dos regiones de color se solapan. Revisa los límites entre colores.',
      RING_INVALID_COORDINATE: 'Un contorno contiene coordenadas no válidas.',
      RING_TOO_FEW_POINTS: 'Un contorno no tiene suficientes puntos para formar una superficie.',
      RING_ZERO_AREA: 'Un contorno no encierra una superficie.',
      RING_ZERO_LENGTH_EDGE: 'Un contorno contiene un segmento de longitud cero.',
      RING_EDGE_BELOW_RESOLUTION: 'Un contorno contiene detalles por debajo de la resolución de impresión.',
      TOOL_RELEASE_ANALYSIS_FAILED: 'No se pudo completar el análisis de desmoldeo. Comprueba la geometría de las matrices.',
      SOFT_CROWN_APPROXIMATION: 'La superficie redondeada se ha aproximado para la fabricación. Revisa el resultado en el laminador.',
      CONTOUR_NORMALISATION: 'Se han normalizado algunos contornos para eliminar trazados duplicados o incompatibles.',
    };
    const known = messages[code];
    const raw = typeof issue === 'string' ? null : (issue?.message || issue?.detail || issue?.description || issue?.reason);
    const safeRaw = typeof raw === 'string' && raw.trim() && !/^[A-Z0-9_]+$/.test(raw.trim()) ? raw.trim() : null;
    // Never hide an unrecognised validator code behind the generic message.
    // The code and the geometric object identifiers are what make the next
    // diagnosis actionable when a new validator is introduced.
    const base = known
      ? translate(known)
      : safeRaw
        ? translate(safeRaw)
        : code
          ? `${translate('Incidencia de fabricación no clasificada')}: ${code}`
          : translate('Se ha detectado una condición de fabricación que requiere revisión. Abre los detalles para consultar las piezas afectadas.');
    const context = [];
    if (issue && typeof issue === 'object') {
      if (issue.partName) context.push(String(issue.partName));
      else if (issue.partId) context.push(`pieza ${issue.partId}`);
      if (issue.partA || issue.partB) context.push([issue.partA, issue.partB].filter(Boolean).join(' ↔ '));
      if (issue.regionId) context.push(`región ${issue.regionId}`);
      if (issue.ring) context.push(`contorno ${issue.ring}`);
      if (issue.group) context.push(`grupo ${issue.group}`);
      if (Number.isInteger(issue.index)) context.push(`índice ${issue.index}`);
      const measurements = [
        ['altura', issue.heightMm], ['ancho', issue.partWidthMm], ['profundidad', issue.partDepthMm],
        ['altura de pieza', issue.partHeightMm], ['recomendado', issue.recommendedMm],
        ['real', issue.actualMm], ['esperado', issue.expectedMm], ['solapamiento', issue.overlapVolumeMm3],
      ].filter(([, value]) => Number.isFinite(Number(value)) && value !== null)
        .map(([label, value]) => `${label}: ${Number(value).toFixed(3)} mm`);
      context.push(...measurements);
    }
    return context.length ? `${base} · ${context.join(' · ')}` : base;
  }

  function groupManufacturingIssues(items = []) {
    const groups = new Map();
    for (const issue of items) {
      const code = typeof issue === 'string' ? issue : String(issue?.code || issue?.type || issue?.kind || issue?.message || 'GENERAL');
      const repair = issue?.repair || '';
      const key = `${code}|${repair}`;
      if (!groups.has(key)) groups.set(key, { issue, count: 0 });
      groups.get(key).count += 1;
    }
    return [...groups.values()];
  }

  function renderManufacturingPreflight(report = workflow?.physicalManufacturingPreflight, blockingIssues = []) {
    const panel = $('thermoform-fabrication-preflight', root);
    const status = $('thermoform-preflight-status', root);
    const note = $('thermoform-preflight-note', root);
    const summary = $('thermoform-preflight-summary', root);
    const details = $('thermoform-preflight-details', root);
    const detailCount = $('thermoform-preflight-count', root);
    const parts = $('thermoform-preflight-parts', root);
    if (!panel || !status || !note || !summary || !details || !detailCount || !parts) return;
    summary.replaceChildren(); parts.replaceChildren();
    const issues = Array.isArray(blockingIssues) ? blockingIssues : [];
    if (!report) {
      status.textContent = translate(issues.length
        ? 'Validación bloqueada: hay errores geométricos o límites de máquina excedidos.'
        : 'La validación de fabricación aún no se ha ejecutado.');
      status.dataset.kind = issues.length ? 'error' : 'info';
      note.textContent = translate('Comprobación de las mallas, las superficies de apoyo, los solapamientos y los límites reales de la impresora.');
      for (const issue of issues.slice(0, 20)) {
        const item = document.createElement('li');
        item.dataset.level = 'error';
        item.textContent = preflightIssueText(issue);
        parts.append(item);
      }
      details.hidden = issues.length === 0;
      details.open = issues.length > 0;
      detailCount.textContent = String(issues.length);
      return;
    }
    status.textContent = translate(report.status === 'blocked' || issues.length
      ? 'Validación bloqueada: hay errores geométricos o límites de máquina excedidos.'
      : report.status === 'review'
        ? 'Revisión necesaria: hay advertencias de impresión que debes revisar.'
        : 'Listo para revisar en el laminador.');
    status.dataset.kind = report.status === 'blocked' || issues.length ? 'error' : report.status === 'review' ? 'warning' : 'success';
    const metrics = [
      [translate('Piezas inspeccionadas'), report.summary?.partsChecked ?? report.parts?.length ?? 0],
      [translate('Colisiones volumétricas'), report.summary?.collisionCount ?? 0],
      [translate('Errores'), Math.max(report.summary?.blockingErrors ?? 0, report.errors?.length ?? 0, issues.length)],
      [translate('Avisos'), report.summary?.warnings ?? report.warnings?.length ?? 0],
    ];
    for (const [label, value] of metrics) {
      const item = document.createElement('div'); item.className = 'thermoform-preflight-metric';
      const caption = document.createElement('small'); caption.textContent = label;
      const content = document.createElement('strong'); content.textContent = String(value);
      item.append(caption, content); summary.append(item);
    }
    const bed = report.bed;
    note.textContent = bed?.checked
      ? `${translate('Comprobación realizada con el perfil de impresora')}: ${bed.printer || translate('Impresora activa')} · ${Number(bed.widthMm).toFixed(1)} × ${Number(bed.depthMm).toFixed(1)} mm.`
      : translate('Comprobación de cama pendiente hasta detectar el perfil activo de la impresora.');
    const inspectedParts = report.parts ?? [];
    for (const issue of issues.slice(0, 20)) {
      const item = document.createElement('li');
      item.dataset.level = 'error';
      item.textContent = preflightIssueText(issue);
      parts.append(item);
    }
    for (const part of inspectedParts) {
      const item = document.createElement('li');
      const size = part.dimensionsMm?.map((value) => Number(value).toFixed(1)).join(' × ') || '—';
      const contact = Number(part.printability?.contactAreaMm2 ?? 0).toFixed(1);
      const overhang = Number(part.printability?.overhangRiskPercent ?? 0).toFixed(1);
      item.textContent = `${part.name}: ${size} mm · ${translate('Contacto con la cama')}: ${contact} mm² · ${translate('Voladizos')}: ${overhang}%`;
      parts.append(item);
    }
    const detailTotal = issues.length + inspectedParts.length;
    detailCount.textContent = String(detailTotal);
    details.hidden = detailTotal === 0;
    details.open = issues.length > 0;
  }

  async function reviewPullAxis() {
    if (!workflow || axisReviewBusy) return;
    const axis = $('thermoform-pull-axis', root).value;
    selectedPullAxis = ['auto', 'x+', 'x-', 'y+', 'y-', 'z+', 'z-'].includes(axis) ? axis : 'auto';
    axisReviewBusy = true;
    $('thermoform-axis-status', root).textContent = translate('Regenerando geometría con la dirección de extracción seleccionada…');
    $('thermoform-axis-status', root).dataset.kind = 'info';
    updateButtons();
    try {
      const updated = await workerRequest('select-axis', { axis: selectedPullAxis }, [], (stage) => {
        if (stage === 'rebuilding-pull-axis' || stage === 'building') $('thermoform-axis-status', root).textContent = translate('Regenerando geometría con la dirección de extracción seleccionada…');
      });
      workflow = updated;
      displayWorkflow(updated);
      if (updated.pullAxisOrientation?.applied) {
        $('thermoform-axis-status', root).textContent = translate('Orientación física aplicada: el eje seleccionado se ha alineado con +Z y la geometría se ha apoyado en la cama.');
        $('thermoform-axis-status', root).dataset.kind = 'success';
        setStatus('Orientación física aplicada: el eje seleccionado se ha alineado con +Z y la geometría se ha apoyado en la cama.', 'success');
      } else {
        $('thermoform-axis-status', root).textContent = translate('No se pudo aplicar la orientación física de desmoldeo.');
        $('thermoform-axis-status', root).dataset.kind = 'warning';
        setStatus('No se pudo aplicar la orientación física de desmoldeo.', 'warning');
      }
    } catch (error) {
      $('thermoform-axis-status', root).textContent = `${translate('No se pudo aplicar la orientación física de desmoldeo.')}: ${error.message}`;
      $('thermoform-axis-status', root).dataset.kind = 'error';
      setStatus('No se pudo aplicar la orientación física de desmoldeo.', 'error');
    } finally {
      axisReviewBusy = false;
      updateButtons();
    }
  }


  const compactViewerObjects = compactThermoformPreviewObjects;

  function displayWorkflow(result) {
    workflow = result;
    workflowStale = false;
    workflowStaleKind = null;
    const stats = $('thermoform-result-stats', root); stats.replaceChildren();
    const items = [
      [translate('Regiones detectadas'), result.automaticWorkflow?.regionCount ?? result.project?.regions?.length ?? 0],
      [translate('Cuerpos'), result.automaticWorkflow?.bodyCount ?? result.preview?.forma?.piezas?.length ?? 0],
      [translate('Masa estimada'), `${Number(result.materialEstimate?.totalGrams ?? 0).toFixed(1)} g`],
      [translate('Colores'), result.source?.effectiveColorCount ?? result.source?.colors ?? 0],
    ];
    for (const [label, value] of items) {
      const item = document.createElement('div'); item.className = 'thermoform-result-stat';
      const caption = document.createElement('small'); caption.textContent = label;
      const content = document.createElement('strong'); content.textContent = String(value);
      item.append(caption, content); stats.append(item);
    }
    const warningBox = $('thermoform-warnings', root); warningBox.replaceChildren();
    const errors = [
      ...(result.readiness?.errors || []),
      ...(result.qualityReport?.errors || []),
      ...(result.manufacturingIntegrity?.errors || []),
      ...(result.physicalManufacturingPreflight?.errors || []),
      ...(result.previewParity?.errors || []),
    ];
    const warnings = [
      ...(result.readiness?.warnings || []),
      ...(result.qualityReport?.warnings || []),
      ...(result.manufacturingIntegrity?.warnings || []),
      ...(result.physicalManufacturingPreflight?.warnings || []),
      ...(result.previewParity?.warnings || []),
      ...(result.releaseAnalysis?.warnings || []),
    ];
    if (errors.length || warnings.length) {
      const appendIssueGroup = (items, titleText, level, collapsible = false) => {
        if (!items.length) return;
        const grouped = groupManufacturingIssues(items);
        const list = document.createElement('ul');
        for (const groupInfo of grouped.slice(0, 14)) {
          const li = document.createElement('li');
          li.dataset.level = level;
          const text = preflightIssueText(groupInfo.issue);
          li.textContent = groupInfo.count > 1 ? `${text} (${translate('Veces detectado')}: ${groupInfo.count})` : text;
          list.append(li);
        }
        if (grouped.length > 14) {
          const li = document.createElement('li');
          li.textContent = `${translate('Hay más tipos de avisos; consulta el laminador para ver el informe completo.')} (${grouped.length - 14})`;
          list.append(li);
        }
        if (collapsible) {
          const details = document.createElement('details');
          details.className = `thermoform-warning-group is-${level} is-collapsible`;
          const summary = document.createElement('summary');
          summary.innerHTML = '';
          const title = document.createElement('strong'); title.textContent = translate(titleText);
          const count = document.createElement('span'); count.className = 'thermoform-warning-count'; count.textContent = String(items.length);
          summary.append(title, count);
          details.append(summary, list);
          warningBox.append(details);
        } else {
          const group = document.createElement('section');
          group.className = `thermoform-warning-group is-${level}`;
          const title = document.createElement('strong'); title.textContent = translate(titleText);
          group.append(title, list);
          warningBox.append(group);
        }
      };
      appendIssueGroup(errors, 'Hay errores que bloquean la fabricación.', 'blocking', false);
      appendIssueGroup(warnings, 'Avisos de fabricación: pulsa para ver las explicaciones.', 'review', true);
    } else {
      const text = document.createElement('span'); text.textContent = translate('Sin avisos de fabricación.'); warningBox.append(text);
    }
    renderAxisReview(result.smartToolingPlan);
    renderManufacturingPreflight(result.physicalManufacturingPreflight, errors);
    const ready = result.automaticWorkflow?.readyForExport === true;
    const previewOnly = result.automaticWorkflow?.previewReady === true && result.automaticWorkflow?.toolingReady !== true;
    $('thermoform-export-actions', root).querySelectorAll('button[data-export]').forEach((button) => { button.disabled = !ready; });
    setWorkflowStatus(ready ? 'Preparación para exportar' : previewOnly ? 'Vista previa lista. Las matrices se fabricarán al continuar al resultado.' : 'La geometría no ha superado la validación de fabricación.', ready ? 'success' : previewOnly ? 'info' : 'error');
    const viewerMode = $('thermoform-viewer-mode', root);
    const hasRearFace = Boolean(rearPreviewPiecesFor(result).length || result.preview?.hardwareAccessories?.rear?.length);
    const rearOption = viewerMode.querySelector('option[value="rear"]');
    if (rearOption) rearOption.disabled = !hasRearFace;
    const renderFormedFaces = () => {
      const formedFrontPieces = workflow?.preview?.forma?.piezas || [];
      const formedRearPieces = rearPreviewPiecesFor(workflow);
      const looseFrontPieces = workflow?.preview?.hardwareAccessories?.front || [];
      const looseRearPieces = workflow?.preview?.hardwareAccessories?.rear || [];
      const frontPieces = [...formedFrontPieces, ...looseFrontPieces];
      const rearPieces = [...formedRearPieces, ...looseRearPieces];
      const colours = workflow?.preview?.colores || [];
      const combined = rearPieces.length
        ? createTwoSidedThermoformPreviewObjects(frontPieces, rearPieces, colours)
        : compactViewerObjects(frontPieces, colours);
      const interactiveHardwareObjects = createInteractiveTwoSidedThermoformPreviewObjects(frontPieces, rearPieces, colours);
      if (hardwareViewer) {
        hardwareViewer.setObjects(interactiveHardwareObjects, translate('Vista previa de la pieza y los herrajes'));
        hardwareViewer.resize?.();
        const focusedAnchor = Number.isInteger(hardwareFocusedAnchor) ? getPlacementData()?.anchors?.[hardwareFocusedAnchor] : null;
        if (focusedAnchor) hardwareViewer.focusPoint?.(anchorWorldPoint(focusedAnchor), 2.35);
      }
      if (rearPieces.length) {
        viewer.setObjects(combined, translate('Láminas (dos caras)'));
      } else {
        viewer.setObjects(compactViewerObjects(frontPieces, colours), translate('Láminas (dos caras)'));
      }
    };
    renderFormedFaces();
    syncHardwareAnchorOverlay();
    viewerMode.onchange = async () => {
      const mode = viewerMode.value;
      preferredViewerMode = mode;
      if (mode === 'formed') { renderFormedFaces(); return; }
      if (workflow?.automaticWorkflow?.toolingReady !== true) { viewerMode.value = 'formed'; return; }
      if (mode === 'rear') {
        viewer.setObjects(compactViewerObjects(workflow?.preview?.posterior?.piezas || [], workflow?.preview?.colores || []), translate('Pieza posterior'));
        return;
      }
      if (generationBusy || exportBusy || previewBusy) return;
      previewBusy = true;
      setGenerationIndicator(true, 'Preparando la vista de matrices…', 'preview');
      updateButtons();
      await yieldToPaint();
      setStatus('Generando geometría de vista…');
      try {
        if (mode === 'pair' || mode === 'full') {
          const pair = await workerRequest('tooling-preview-pair', {});
          const spacing = Math.max(meshWidth(pair.male), meshWidth(pair.female)) * 0.62;
          const male = offsetPreviewMesh(pair.male, -spacing);
          const female = offsetPreviewMesh(pair.female, spacing);
          if (mode === 'full') {
            const formedFront = workflow?.preview?.forma?.piezas || [];
            const formedRear = rearPreviewPiecesFor(workflow);
            const frontHardware = workflow?.preview?.hardwareAccessories?.front || [];
            const rearHardware = workflow?.preview?.hardwareAccessories?.rear || [];
            const colours = workflow?.preview?.colores || [];
            const sheets = formedRear.length
              ? createTwoSidedThermoformPreviewObjects([...formedFront, ...frontHardware], [...formedRear, ...rearHardware], colours)
              : compactViewerObjects([...formedFront, ...frontHardware], colours);
            const fullObjects = createFullThermoformProjectPreviewObjects({ sheets, male, female });
            viewer.setObjects(fullObjects, translate('Vista completa: láminas, matrices y herrajes'));
          } else {
            viewer.setObjects([
              { mesh: male, color: '#8798AA' },
              { mesh: female, color: '#A65F59' },
            ], translate('Matrices macho y hembra'));
          }
        } else {
          const part = mode === 'female' ? 'female' : 'male';
          const mesh = await workerRequest('tooling-preview', { part });
          viewer.setObjects([{ mesh, color: mode === 'female' ? '#A65F59' : '#8798AA' }], translate(mode === 'female' ? 'Matriz hembra' : 'Matriz macho'));
        }
        setStatus('');
      } catch (error) { setStatus(error.message || 'No se ha podido cargar la vista del molde.', 'error'); }
      finally {
        previewBusy = false;
        setGenerationIndicator(false);
        flushQueuedViewerMode();
        updateButtons();
      }
    };
    const selectedMode = resolveThermoformViewerMode({
      toolingReady: workflow?.automaticWorkflow?.toolingReady === true,
      preferredMode: preferredViewerMode,
      hasRearFace,
    });
    viewerMode.value = selectedMode;
    if (selectedMode !== 'formed') {
      if (generationBusy || exportBusy || previewBusy) viewerModeRefreshQueued = true;
      else void viewerMode.onchange?.();
    }
    // Rendering a refreshed workflow must not change the active wizard stage.
    // In particular, rechecking the pull axis from Step 3 must keep the user
    // in the final designs/downloads view.
    updateButtons();
  }
  const generationDialog = $('thermoform-generation-dialog', root);
  const generationDialogStage = $('thermoform-generation-stage', root);
  const generationDialogTitle = $('thermoform-generation-title', root);
  const generationDialogPhases = generationDialog?.querySelectorAll('[data-generation-stage]') || [];
  const GENERATION_DIALOG_STAGES = Object.freeze({
    building: 'Preparando el diseño y sus regiones…',
    'building-sheet': 'Construyendo la pieza y sus superficies…',
    'building-moulds': 'Fabricando los moldes siguiendo el contorno…',
    'building-hardware': 'Colocando y verificando los herrajes…',
    'building-rear': 'Preparando la cara posterior…',
    'preview-ready': 'La vista previa está lista. Puedes continuar o seguir ajustando los herrajes.',
    validating: 'Validando la geometría de fabricación…',
    ready: 'Validando la geometría de fabricación…',
    'export-preparing': 'Preparando proyecto 3MF multicolor y cuatro placas…',
    'export-saving': 'Guardando archivo de fabricación…',
  });
  function setGenerationDialogTitle(message) {
    if (generationDialogTitle && message) generationDialogTitle.textContent = translate(message);
  }
  function updateGenerationDialog(stage = 'building') {
    if (!generationDialog) return;
    const key = Object.hasOwn(GENERATION_DIALOG_STAGES, stage) ? stage : 'building';
    generationDialog.hidden = false;
    generationDialog.setAttribute('aria-busy', 'true');
    if (generationDialogStage) generationDialogStage.textContent = translate(GENERATION_DIALOG_STAGES[key]);
    const currentIndex = [...generationDialogPhases].findIndex((phase) => phase.dataset.generationStage === key);
    generationDialogPhases.forEach((phase, index) => {
      phase.dataset.state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'pending';
    });
  }
  function hideGenerationDialog() {
    if (!generationDialog) return;
    generationDialog.hidden = true;
    generationDialog.setAttribute('aria-busy', 'false');
    generationDialogPhases.forEach((phase) => { delete phase.dataset.state; });
  }

  async function generate(operation = 'initial') {
    if (generationBusy || exportBusy || previewBusy) return;
    if (!analysis?.regions?.length) {
      setWorkflowStatus('Analiza una imagen primero.', 'warning');
      setStatus('Analiza una imagen primero.', 'warning');
      return;
    }
    const isHardwareRegeneration = operation === 'hardware';
    const operationMessage = isHardwareRegeneration
      ? 'Actualizando la pieza y los herrajes…'
      : 'Preparando la pieza y los herrajes…';
    const targetButton = operation === 'hardware' ? '#thermoform-regenerate' : operation === 'initial' ? '#thermoform-machine-generate' : '';
    generationBusy = true;
    $('thermoform-save', root).disabled = true;
    setGenerationIndicator(true, operationMessage, 'generation', targetButton);
    setGenerationDialogTitle('Preparando pieza y herrajes…');
    updateGenerationDialog('building');
    setWorkflowStatus(operationMessage, 'info');
    setStatus(operationMessage);
    updateButtons();
    try {
      await yieldToPaint();
      if (!activeRegionCount()) throw new Error(translate('Debe quedar al menos una región activa.'));
      const configuredAccessories = structuredClone(accessories);
      workflow = await workerRequest('generate-preview', {
        settings: { ...currentSettings(), accessories: configuredAccessories },
        regionEdits,
      }, [], (stage) => {
        let message = operationMessage;
        updateGenerationDialog(stage);
        if (stage === 'preview-ready') message = 'La vista previa está lista. Puedes continuar o seguir ajustando los herrajes.';
        setGenerationIndicator(true, message, 'generation', targetButton);
        setStatus(message);
        setWorkflowStatus(message, 'info');
      });
      const generatedHardware = workflow?.automaticWorkflow?.hardware;
      const configuredTypes = [...new Set(configuredAccessories.map((item) => String(item.tipo)))];
      const generatedTypes = new Set(generatedHardware?.types || []);
      const missingHardwareTypes = configuredTypes.filter((type) => !generatedTypes.has(type));
      if (configuredAccessories.length && (!generatedHardware || generatedHardware.count < 1 || missingHardwareTypes.length)) {
        throw new Error(translate('No se ha podido generar la geometría.'));
      }
      if (configuredTypes.includes('cuello') && !workflowContainsConfiguredHardware(workflow, configuredAccessories)) {
        throw new Error(translate('El conector roscado requiere las piezas delantera y posterior, pero MoldLab Core no ha generado ambas.'));
      }
      const queuedHardwareKind = hardwareRefreshQueued ? (workflowStaleKind || 'geometry') : null;
      displayWorkflow(workflow);
      if (hardwareRefreshQueued) {
        // displayWorkflow normally clears the stale flag for a finished build.
        // Keep the newer connector edit pending when this worker result was
        // started before that edit; its full rebuild is flushed in finally.
        workflowStale = true;
        workflowStaleKind = queuedHardwareKind;
        updateButtons();
      }
      // Initial preview begins on entry to Step 3. Regeneration remains in Step 3;
      // only the explicit Continue action enters final mould tooling and Step 4.
      showView('thermoform-hardware');
      requestAnimationFrame(() => { hardwareViewer?.resize?.(); syncHardwareAnchorOverlay(); });
      const doneMessage = 'Vista previa lista. Ajusta los herrajes y continúa cuando quieras fabricar las matrices.';
      setWorkflowStatus(doneMessage, 'success');
      setStatus(doneMessage, 'success');
    } catch (error) {
      workflow = null;
      workflowStale = false;
      workflowStaleKind = null;
      // If the user changed the connector while this worker request was running,
      // keep that newer request alive. The finally block starts a fresh initial
      // build with the latest accessory collection.
      if (!hardwareRefreshQueued) workflowStaleKind = null;
      viewer.setObjects([], translate('Genera la pieza para ver la geometría 3D.'));
      hardwareViewer?.setObjects([], translate('Genera la pieza para ver la geometría 3D.'));
      const message = `${translate('No se ha podido generar la geometría.')}: ${error?.message || String(error)}`;
      setWorkflowStatus(message, 'error');
      setStatus(message, 'error');
      viewer.setObjects([], message);
    } finally {
      generationBusy = false;
      hideGenerationDialog();
      setGenerationIndicator(false);
      flushQueuedViewerMode();
      updateButtons();
      if (hardwareRefreshQueued && !workflow && analysis?.regions?.length && !exportBusy && !previewBusy) {
        hardwareRefreshQueued = false;
        workflowStale = false;
        workflowStaleKind = null;
        setTimeout(() => { if (!generationBusy && !workflow) void generate('initial'); }, 0);
      } else {
        scheduleQueuedHardwareRefresh(120);
      }
    }
  }
  async function completeAndContinueOnce() {
    if (generationBusy || exportBusy || previewBusy || !analysis?.regions?.length) return false;
    if (hardwareRefreshTimer) clearTimeout(hardwareRefreshTimer);
    hardwareRefreshTimer = null;
    hardwareRefreshQueued = false;
    generationBusy = true;
    const target = '#thermoform-continue-result';
    const transitionMessage = 'Preparando el diseño final…';
    setGenerationDialogTitle(transitionMessage);
    setGenerationIndicator(true, transitionMessage, 'generation', target);
    updateGenerationDialog('building');
    setWorkflowStatus(transitionMessage, 'info');
    setStatus(transitionMessage, 'info');
    updateButtons();
    try {
      await yieldToPaint();
      if (workflow && !workflowContainsConfiguredHardware(workflow, accessories)) {
        // Never allow Step 4 to use a preview that is missing any configured
        // accessory half. Mark it as geometry-stale so the next branch performs
        // one complete generation with the current connector and hinge settings.
        workflowStale = true;
        workflowStaleKind = 'geometry';
      }
      if (!workflow) {
        // If the user skips adding hardware, create the initial formed preview
        // now, once, and proceed to final tooling without returning to Step 3.
        updateGenerationDialog('building');
        const initialPreview = await workerRequest('generate-preview', {
          settings: { ...currentSettings(), accessories: structuredClone(accessories) },
          regionEdits,
        }, [], (stage) => {
          updateGenerationDialog(stage);
          setGenerationIndicator(true, 'Preparando pieza y herrajes…', 'generation', target);
        });
        if (initialPreview?.automaticWorkflow?.previewReady !== true) {
          throw new Error('MoldLab Core no ha terminado la vista previa inicial.');
        }
        workflow = initialPreview;
        workflowStale = false;
        workflowStaleKind = null;
        displayWorkflow(workflow);
      }
      if (workflowStale) {
        if (workflowStaleKind === 'hardware' && workflow?.automaticWorkflow?.toolingReady !== true) {
          const refreshed = await workerRequest('update-hardware-preview', { accessories: structuredClone(accessories) }, [], (stage) => {
            updateGenerationDialog(stage === 'preview-ready' ? 'preview-ready' : 'building-hardware');
            setGenerationIndicator(true, 'Actualizando solo los herrajes…', 'generation', target);
          });
          const merged = mergeHardwarePreviewPatch(refreshed);
          if (merged?.automaticWorkflow?.previewReady !== true) throw new Error('MoldLab Core no ha confirmado la vista previa de los herrajes.');
          displayWorkflow(merged);
        } else {
          const regenerated = await workerRequest('generate-preview', {
            settings: { ...currentSettings(), accessories: structuredClone(accessories) },
            regionEdits,
          }, [], (stage) => {
            updateGenerationDialog(stage);
            setGenerationIndicator(true, 'Actualizando la pieza y sus regiones…', 'generation', target);
          });
          if (regenerated?.automaticWorkflow?.previewReady !== true) throw new Error('MoldLab Core no ha terminado la vista previa de la pieza.');
          displayWorkflow(regenerated);
        }
      }

      if (!workflowContainsConfiguredHardware(workflow, accessories)) {
        throw new Error(translate('El conector roscado requiere las piezas delantera y posterior, pero MoldLab Core no ha generado ambas.'));
      }

      if (workflow?.automaticWorkflow?.toolingReady !== true) {
        updateGenerationDialog('building-moulds');
        setGenerationDialogTitle('Fabricando matrices y cara posterior…');
        setGenerationIndicator(true, 'Fabricando matrices y cara posterior…', 'generation', target);
        const completed = await workerRequest('complete-tooling', {}, [], (stage) => {
          const text = stage === 'building-moulds' ? 'Fabricando los moldes siguiendo el contorno…'
            : stage === 'building-rear' ? 'Preparando la cara posterior…'
              : 'Validando la geometría de fabricación…';
          updateGenerationDialog(stage === 'ready' ? 'validating' : stage);
          setGenerationIndicator(true, text, 'generation', target);
          setStatus(text, 'info');
        });
        if (completed?.automaticWorkflow?.toolingReady !== true) throw new Error('MoldLab Core no ha confirmado la finalización de las matrices.');
        displayWorkflow(completed);
      }

      if (workflow?.automaticWorkflow?.toolingReady !== true) throw new Error(translate('El diseño final no está terminado; no se puede abrir el último paso.'));
      if (!workflowContainsConfiguredHardware(workflow, accessories)) {
        throw new Error(translate('El conector roscado requiere las piezas delantera y posterior, pero MoldLab Core no ha generado ambas.'));
      }
      // Terminal transition: never re-enter generate() or return to Step 3.
      showView('thermoform-result');
      requestAnimationFrame(() => viewer?.resize?.());
      const finishedMessage = workflow.automaticWorkflow?.readyForExport
        ? 'Matrices preparadas. La geometría está lista para exportar.'
        : 'Matrices generadas. Revisa los avisos de fabricación antes de exportar.';
      setWorkflowStatus(finishedMessage, workflow.automaticWorkflow?.readyForExport ? 'success' : 'warning');
      setStatus(finishedMessage, workflow.automaticWorkflow?.readyForExport ? 'success' : 'warning');
      return true;
    } catch (error) {
      const message = `${translate('No se han podido terminar las matrices.')}: ${error?.message || String(error)}`;
      setWorkflowStatus(message, 'error');
      setStatus(message, 'error');
      return false;
    } finally {
      generationBusy = false;
      hideGenerationDialog();
      setGenerationIndicator(false);
      flushQueuedViewerMode();
      updateButtons();
      scheduleQueuedHardwareRefresh(120);
    }
  }
  function completeAndContinue() {
    if (continuePromise) return continuePromise;
    const task = completeAndContinueOnce();
    const guarded = task.finally(() => { if (continuePromise === guarded) continuePromise = null; });
    continuePromise = guarded;
    return guarded;
  }
  async function exportFile(kind) {
    if (generationBusy || exportBusy || previewBusy) return;
    if (workflow?.automaticWorkflow?.toolingReady !== true || workflowStale) {
      setStatus('Las matrices todavía no están terminadas. Actualiza el diseño antes de exportar.', 'warning');
      return;
    }
    exportBusy = true;
    const targetSelector = `[data-export="${kind}"]`;
    const initialMessage = kind === 'project-3mf' || kind === 'matrices-3mf' || kind === 'kit'
      ? 'Preparando matrices para exportar…'
      : 'Preparando el archivo para exportar…';
    setGenerationIndicator(true, initialMessage, 'export', targetSelector);
    setGenerationDialogTitle('Preparando la descarga…');
    updateGenerationDialog('export-preparing');
    updateButtons();
    setStatus(initialMessage);
    try {
      await yieldToPaint();
      let bedProfile = null;
      let targetSlicer = 'auto';
      if (kind === '3mf' || kind === 'project-3mf' || kind === 'matrices-3mf' || kind === 'kit') {
        targetSlicer = getExportTargetSlicer();
        bedProfile = await resolveCompleteExportProfile(targetSlicer);
        setExportProfileStatus(exportProfileSummary(bedProfile), 'success');
      }
      if (bedProfile) bedProfile = { ...bedProfile, printOffsetMm: { ...designOffsetMm } };
      updateGenerationDialog('validating');
      setGenerationIndicator(true, 'Validando la geometría y las matrices…', 'export', targetSelector);
      setStatus('Validando la geometría y las matrices…');
      const validated = await workerRequest('manufacturing-preflight', { bedProfile, exportKind: kind });
      workflow = validated;
      displayWorkflow(validated);
      const blockingErrors = [
        ...(validated.readiness?.errors ?? []),
        ...(validated.qualityReport?.errors ?? []),
        ...(validated.manufacturingIntegrity?.errors ?? []),
        ...(validated.previewParity?.errors ?? []),
        ...(validated.physicalManufacturingPreflight?.errors ?? []),
      ];
      if (validated.physicalManufacturingPreflight?.ok !== true || validated.automaticWorkflow?.readyForExport !== true || blockingErrors.length) {
        const details = blockingErrors.slice(0, 8).map(preflightIssueText);
        const fallbackIssue = validated.physicalManufacturingPreflight?.errors?.[0];
        if (!details.length && fallbackIssue) details.push(preflightIssueText(fallbackIssue));
        console.error('[MoldLab] Export blocked by manufacturing validation:', {
          workflowReady: validated.automaticWorkflow?.readyForExport === true,
          physicalPreflightStatus: validated.physicalManufacturingPreflight?.status ?? 'missing',
          physicalPreflightSummary: validated.physicalManufacturingPreflight?.summary ?? null,
          blockingErrors,
        });
        const detail = details.length
          ? details.join(' | ')
          : `${translate('Validación bloqueada: hay errores geométricos o límites de máquina excedidos.')} · ${translate('No se recibió el detalle del validador; consulta la consola de diagnóstico.')}`;
        throw new Error(`${translate('Validación bloqueada: hay errores geométricos o límites de máquina excedidos.')} ${detail}`);
      }
      const exportMessage = kind === 'project-3mf' || kind === 'matrices-3mf' || kind === 'kit'
        ? 'Preparando matrices para exportar…'
        : 'Preparando el archivo para exportar…';
      updateGenerationDialog('export-preparing');
      setGenerationDialogTitle('Preparando la descarga…');
      setGenerationIndicator(true, exportMessage, 'export', targetSelector);
      setStatus(exportMessage);
      let bytes;
      bytes = await workerRequest('export', { kind, title: currentSettings().designName, bedProfile, targetSlicer }, [], (stage) => {
        updateGenerationDialog(stage === 'export-saving' ? 'export-saving' : 'export-preparing');
        setStatus(stage === 'export-saving' ? 'Guardando archivo de fabricación…' : exportMessage, 'info');
      });
      updateGenerationDialog('export-saving');
      setGenerationDialogTitle('Guardando archivo de fabricación…');
      const zipped = kind === 'kit';
      const stl = kind === 'macho' || kind === 'hembra';
      const mime = zipped ? 'application/zip' : stl ? 'model/stl' : 'model/3mf';
      const extension = zipped ? 'zip' : stl ? 'stl' : '3mf';
      const exportSuffix = kind === 'project-3mf' ? 'proyecto-multiplaca-4-placas' : kind;
      const fileName = `${safeName(currentSettings().designName)}-${exportSuffix}.${extension}`;
      let nativeSave = { available: false };
      try {
        nativeSave = await requestNativeSaveFile(fileName, bytes);
      } catch (nativeSaveError) {
        // A Windows dialog/IPC failure must not block the normal browser
        // download. requestNativeSaveFile sends a copy, so `bytes` remains
        // attached and can safely be used by this fallback.
        console.warn('[MoldLab] Native save failed; falling back to browser download:', nativeSaveError);
      }
      if (nativeSave.available && nativeSave.result?.canceled) {
        setStatus('Guardado cancelado.', 'warning');
        return;
      }
      if (nativeSave.available && nativeSave.result?.ok === true) {
        setStatus(zipped && nativeSave.result?.method === 'downloads-folder' ? 'Kit ZIP guardado en Descargas y se ha abierto su ubicación.' : (nativeSave.result?.method === 'browser-download' ? 'Archivo preparado.' : 'Archivo guardado correctamente.'), 'success');
      } else {
        const blob = new Blob([bytes], { type: mime });
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = fileName;
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
        setStatus('Archivo preparado.', 'success');
      }
    } catch (error) { if (error?.profile?.availablePresets) renderExportProfilePicker(error.profile, getExportTargetSlicer()); console.error('[MoldLab] Export failed:', error); setStatus(`${translate('No se ha podido exportar el archivo.')}: ${error?.message || String(error)}`, 'error'); }
    finally {
      exportBusy = false;
      hideGenerationDialog();
      setGenerationIndicator(false);
      updateButtons();
    }
  }
  function makeSavedWorkThumbnail(savedAnalysis = analysis, sourceImage = source) {
    const width = 480, height = 320;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.fillStyle = '#f2f6fa'; context.fillRect(0, 0, width, height);
    const pad = 22;
    if (sourceImage?.data && sourceImage.width > 0 && sourceImage.height > 0) {
      const imageCanvas = document.createElement('canvas');
      imageCanvas.width = sourceImage.width; imageCanvas.height = sourceImage.height;
      const imageContext = imageCanvas.getContext('2d');
      if (imageContext) {
        const imageData = imageContext.createImageData(sourceImage.width, sourceImage.height);
        imageData.data.set(sourceImage.data); imageContext.putImageData(imageData, 0, 0);
        const scale = Math.min((width - pad * 2) / sourceImage.width, (height - pad * 2) / sourceImage.height);
        const drawWidth = sourceImage.width * scale, drawHeight = sourceImage.height * scale;
        context.drawImage(imageCanvas, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
      }
    } else if (Array.isArray(savedAnalysis?.regions) && savedAnalysis.regions.length) {
      const rings = savedAnalysis.regions.flatMap((region) => (region.contoursPixel || []).slice(0, 1).map((ring) => ({ ring, color: region.color || savedAnalysis.palette?.[region.paletteIndex]?.color || '#6f9b89' }))).filter((item) => item.ring?.length >= 3);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, pointCount = 0;
      for (const { ring } of rings) for (const point of ring) {
        if (!Array.isArray(point) || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1]))) continue;
        minX = Math.min(minX, Number(point[0])); maxX = Math.max(maxX, Number(point[0]));
        minY = Math.min(minY, Number(point[1])); maxY = Math.max(maxY, Number(point[1])); pointCount++;
      }
      if (pointCount) {
        const sourceWidth = Math.max(1, maxX - minX), sourceHeight = Math.max(1, maxY - minY);
        const scale = Math.min((width - pad * 2) / sourceWidth, (height - pad * 2) / sourceHeight);
        const offsetX = (width - sourceWidth * scale) / 2, offsetY = (height - sourceHeight * scale) / 2;
        context.save(); context.translate(offsetX, offsetY); context.scale(scale, scale); context.translate(-minX, -minY);
        for (const { ring, color } of rings) {
          context.beginPath(); ring.forEach((point, index) => index ? context.lineTo(Number(point[0]), Number(point[1])) : context.moveTo(Number(point[0]), Number(point[1])));
          context.closePath(); context.fillStyle = color; context.fill();
        }
        context.restore();
      }
    }
    try { return canvas.toDataURL('image/webp', 0.78); } catch { return canvas.toDataURL('image/jpeg', 0.78); }
  }
  function renderSavedWorkCard(work) {
    const card = document.createElement('article'); card.className = 'thermoform-library-card';
    const image = document.createElement('img'); image.className = 'thermoform-library-thumb';
    image.alt = `${work.name || translate('Trabajo de termoformado')} · ${translate('Vista previa del modelo guardado')}`;
    image.loading = 'lazy'; image.src = work.thumbnailDataUrl || makeSavedWorkThumbnail(work.analysis, null);
    const body = document.createElement('div'); body.className = 'thermoform-library-body';
    const title = document.createElement('strong'); title.className = 'thermoform-library-title'; title.textContent = work.name || translate('Trabajo de termoformado');
    const meta = document.createElement('p'); meta.className = 'thermoform-library-meta';
    const details = [work.widthMm && work.depthMm ? `${Number(work.widthMm).toLocaleString()} × ${Number(work.depthMm).toLocaleString()} mm` : '', `${Number(work.regions || 0)} ${translate('Regiones')}`, `${Number(work.colors || 0)} ${translate('Colores')}`].filter(Boolean);
    meta.textContent = details.join(' · ');
    const updated = document.createElement('small'); updated.className = 'thermoform-library-date';
    const date = work.updatedAt ? new Date(work.updatedAt) : null;
    updated.textContent = date && Number.isFinite(date.getTime()) ? `${translate('Actualizado')}: ${date.toLocaleDateString()}` : '';
    const open = document.createElement('button'); open.type = 'button'; open.className = 'button button-primary'; open.textContent = translate('Abrir modelo');
    open.addEventListener('click', () => loadSavedWork(work.id));
    body.append(title, meta, updated, open); card.append(image, body); return card;
  }
  async function refreshSavedWorks(targetListId = 'thermoform-saved-list') {
    try {
      const rows = await requestDb('all', { store: 'lista' });
      const works = (Array.isArray(rows) ? rows : []).map((value) => { try { return JSON.parse(value); } catch { return null; } }).filter((item) => item?.tool === 'termoformado');
      const list = $(targetListId, root); if (!list) return; list.replaceChildren();
      if (!works.length) { const empty = document.createElement('p'); empty.textContent = translate('Todavía no hay trabajos de termoformado guardados.'); list.append(empty); return; }
      for (const work of works) {
        let saved = null;
        try { const raw = await requestDb('read', { store: 'datos', id: work.id }); saved = raw ? JSON.parse(raw) : null; } catch (_) {}
        const thumbnailDataUrl = work.thumbnailDataUrl || saved?.thumbnailDataUrl || makeSavedWorkThumbnail(saved?.analysis, null);
        const cardData = { ...work, thumbnailDataUrl, analysis: saved?.analysis };
        if (!work.thumbnailDataUrl && thumbnailDataUrl) {
          const upgraded = { ...work, thumbnailDataUrl };
          const upgradedProject = saved ? { ...saved, thumbnailDataUrl, metadata: { ...(saved.metadata || {}), thumbnailDataUrl } } : null;
          const ops = [{ store: 'lista', id: work.id, value: JSON.stringify(upgraded) }];
          if (upgradedProject) ops.push({ store: 'datos', id: work.id, value: JSON.stringify(upgradedProject) });
          try { await requestDb('write', { ops }); } catch (_) {}
        }
        list.append(renderSavedWorkCard(cardData));
      }
    } catch (error) {
      const list = $(targetListId, root); if (list) list.textContent = translate('No se han podido cargar los trabajos guardados.');
    }
  }
  async function saveWork() {
    if (!workflow || !analysis) return;
    const name = currentSettings().designName || sourceName;
    const id = currentWorkId || makeId();
    const thumbnailDataUrl = makeSavedWorkThumbnail(analysis, source);
    const metadata = { id, name, tool: 'termoformado', updatedAt: new Date().toISOString(), sourceName, regions: analysis.summary?.regionCount ?? analysis.regions.length, colors: analysis.summary?.colorCount ?? analysis.palette?.length ?? 0, widthMm: workflow.project?.plate?.width, depthMm: workflow.project?.plate?.depth, thumbnailDataUrl };
    const data = { schema: 'moldlab-workspace-thermoform-1.0', metadata, thumbnailDataUrl, analysis, originalAnalysis: originalAnalysis ?? analysis, regionEdits, accessories, designOffsetMm: { ...designOffsetMm }, settings: currentSettings() };
    try {
      await requestDb('write', { ops: [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ] });
      currentWorkId = id; setStatus('Proyecto guardado en este equipo.', 'success'); await refreshSavedWorks();
    } catch (error) { setStatus(`${translate('No se ha podido guardar el proyecto.')}: ${error.message}`, 'error'); }
  }
  async function loadSavedWork(id) {
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('Los datos del trabajo guardado no existen.'));
      const saved = JSON.parse(raw);
      if (saved.schema !== 'moldlab-workspace-thermoform-1.0' || !saved.analysis?.regions?.length) throw new Error(translate('El trabajo guardado no es compatible o está incompleto.'));
      await workerRequest('restore-analysis', { analysis: saved.analysis, originalAnalysis: saved.originalAnalysis ?? saved.analysis });
      analysis = saved.analysis; originalAnalysis = saved.originalAnalysis ?? saved.analysis; designOffsetMm = { x: Number(saved.designOffsetMm?.x) || 0, y: Number(saved.designOffsetMm?.y) || 0 }; accessories = Array.isArray(saved.accessories) ? saved.accessories : [];
      if (connectorClosureControl) {
        const savedNeck = accessories.find((item) => item?.tipo === 'cuello');
        const legacyClosure = savedNeck ? (savedNeck.connectorComplemento || (accessories.some((item) => item?.tipo === 'bisagra') ? 'bisagra' : 'none')) : '';
        connectorClosureControl.value = ['none', 'grapa', 'bisagra'].includes(legacyClosure) ? legacyClosure : '';
        lastConnectorClosureRequest = connectorClosureControl.value;
      }
      accessoryPanel?.render(); selectedRegionIds.clear(); regionEdits = saved.regionEdits && typeof saved.regionEdits === 'object' ? saved.regionEdits : {}; sourceName = saved.metadata?.sourceName || saved.metadata?.name || 'MoldLab'; currentWorkId = id; workflow = null;
      if (sourceUrl) { URL.revokeObjectURL(sourceUrl); sourceUrl = null; }
      source = null;
      $('thermoform-source-preview', root).replaceChildren();
      applySettings(saved.settings || {});
      inferMachineModeForCurrentAnalysis();
      $('thermoform-source-meta', root).textContent = `${sourceName} · ${analysis.width} × ${analysis.height} px · ${translate('Trabajo guardado')}`;
      const summary = $('thermoform-analysis-summary', root); summary.replaceChildren();
      for (const [label, value] of [[translate('Regiones detectadas'), analysis.summary?.regionCount ?? analysis.regions.length], [translate('Colores detectados'), analysis.summary?.colorCount ?? analysis.palette.length]]) { const item = document.createElement('span'); item.className = 'thermoform-stat'; item.textContent = `${label}: ${value}`; summary.append(item); }
      const list = $('thermoform-colour-list', root); list.replaceChildren();
      for (const item of analysis.palette) { const swatch = document.createElement('span'); swatch.className = 'thermoform-swatch'; swatch.style.backgroundColor = item.color; swatch.title = item.color; list.append(swatch); }
      $('thermoform-analysis-card', root).hidden = false;
      if (!Object.keys(regionEdits).length) resetRegionEdits();
      renderRegionEditor(); updateButtons(); showView('thermoform'); await generate('restore');
    } catch (error) { setStatus(`${translate('No se ha podido cargar los trabajos guardados.')}: ${error.message}`, 'error'); }
  }

  $('thermoform-back', root).addEventListener('click', onBack);
  $('thermoform-back-settings', root).addEventListener('click', () => showView('thermoform-machine'));
  $('thermoform-back-machine', root).addEventListener('click', () => showView('thermoform'));
  $('thermoform-back-hardware', root).addEventListener('click', () => { showView('thermoform-hardware'); requestAnimationFrame(() => hardwareViewer?.resize?.()); });
  $('thermoform-continue-result', root).addEventListener('click', () => { void completeAndContinue(); });
  $('thermoform-file', root).addEventListener('change', (event) => loadFile(event.target.files?.[0]));
  $('thermoform-analyse', root).addEventListener('click', analyse);
  $('thermoform-generate', root).addEventListener('click', () => { if (!activeRegionCount() || workflow) return; showView('thermoform-machine'); });
  $('thermoform-machine-generate', root).addEventListener('click', () => {
    // Build the formed part once as the user enters Step 3. Step 2 only stores
    // machine/shape choices; Step 3 must never open with an empty canvas.
    showView('thermoform-hardware');
    void generate('initial');
  });
  $('thermoform-regenerate', root)?.addEventListener('click', () => { if (workflowStaleKind === 'hardware') void refreshHardwarePreview(); else void generate('hardware'); });
  $('thermoform-save', root).addEventListener('click', saveWork);
  $('thermoform-review-axis', root).addEventListener('click', reviewPullAxis);
  $('thermoform-pull-axis', root).addEventListener('change', () => { selectedPullAxis = $('thermoform-pull-axis', root).value; });
  $('thermoform-refresh-saved', root).addEventListener('click', refreshSavedWorks);
  exportSlicerSelect?.addEventListener('change', () => {
    try { window.localStorage?.setItem(exportSlicerStorageKey, getExportTargetSlicer()); } catch (_) {}
    hideExportProfilePicker();
    setExportProfileStatus('Selecciona el laminador y comprueba sus perfiles antes de exportar.', 'idle');
  });
  $('thermoform-check-export-profile', root)?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    try {
      const target = getExportTargetSlicer();
      const profile = await resolveCompleteExportProfile(target);
      hideExportProfilePicker();
      setExportProfileStatus(exportProfileSummary(profile), 'success');
    } catch (error) {
      if (error?.profile?.availablePresets) renderExportProfilePicker(error.profile, getExportTargetSlicer());
      const message = String(error?.message || error);
      setExportProfileStatus(message, 'error');
      setStatus(message, 'error');
    } finally { button.disabled = false; }
  });
  exportApplyProfilesButton?.addEventListener('click', applyExportProfileSelections);
  $('thermoform-export-actions', root).querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', () => exportFile(button.dataset.export)));
  root.querySelectorAll('[data-machine-mode-choice]').forEach((button) => button.addEventListener('click', () => {
    const mode = button.dataset.machineModeChoice === 'multicolor' ? 'multicolor' : 'monocolor';
    machineModeTouched = true;
    setMachineModeUi(mode);
    invalidateWorkflow(); updateButtons();
  }));
  root.querySelectorAll('[data-form-mode-choice]').forEach((button) => button.addEventListener('click', () => {
    const mode = ['classic', 'plane', 'even'].includes(button.dataset.formModeChoice) ? button.dataset.formModeChoice : 'plane';
    $('thermoform-form-mode', root).value = mode;
    $('thermoform-height-mode', root).value = mode === 'classic' ? 'color-steps' : 'uniform';
    root.querySelectorAll('[data-form-mode-choice]').forEach((item) => {
      const active = item === button; item.classList.toggle('is-selected', active); item.setAttribute('aria-pressed', String(active));
    });
    $('thermoform-height-range', root).hidden = mode !== 'classic';
    refreshUntouchedRegionHeights(); invalidateWorkflow(); updateButtons();
  }));
  $('thermoform-start-over', root).addEventListener('click', async () => {
    try { await workerRequest('reset'); } catch { /* worker may not have been created */ }
    if (hardwareRefreshTimer) clearTimeout(hardwareRefreshTimer);
    hardwareRefreshTimer = null; hardwareRefreshQueued = false;
    source = null; analysis = null; originalAnalysis = null; regionEdits = {}; designOffsetMm = { x: 0, y: 0 }; accessories = []; if (connectorClosureControl) { connectorClosureControl.value = ''; lastConnectorClosureRequest = ''; } accessoryPanel?.render(); selectedRegionIds.clear(); workflow = null; workflowStale = false; workflowStaleKind = null; continuePromise = null; currentWorkId = null; selectedPullAxis = 'auto';
    viewer.setObjects([], translate('Genera la pieza para ver la geometría 3D.')); hardwareViewer?.setObjects([], translate('Genera la pieza para ver la geometría 3D.'));
    $('thermoform-region-editor', root).hidden = true; $('thermoform-region-list', root).replaceChildren(); $('thermoform-region-summary', root).replaceChildren();
    if (sourceUrl) { URL.revokeObjectURL(sourceUrl); sourceUrl = null; }
    $('thermoform-file', root).value = ''; $('thermoform-source-preview', root).replaceChildren(); $('thermoform-source-meta', root).textContent = '';
    $('thermoform-analysis-summary', root).replaceChildren(); $('thermoform-colour-list', root).replaceChildren();
    $('thermoform-analysis-card', root).hidden = true; updateButtons(); showView('thermoform'); setStatus('Selecciona una imagen para empezar.');
  });
  const syncHeightMode = () => {
    const mode = $('thermoform-height-mode', root).value;
    $('thermoform-height-range', root).hidden = mode !== 'color-steps';
    refreshUntouchedRegionHeights();
  };
  $('thermoform-height-mode', root).addEventListener('change', () => { syncHeightMode(); invalidateWorkflow(); });
  $('thermoform-regions-reset', root).addEventListener('click', async () => {
    if (!originalAnalysis?.regions?.length) return;
    try {
      const restored = await workerRequest('reset-topology');
      analysis = restored.analysis;
      selectedRegionIds.clear();
      resetRegionEdits(); renderRegionEditor(); invalidateWorkflow();
      setStatus('Se han restaurado las regiones del análisis original.', 'success');
    } catch (error) { setStatus(`${translate('No se pudo completar la edición topológica.')}: ${error.message}`, 'error'); }
  });

  async function applyTopologyEdit(operation) {
    if (!analysis?.regions?.length) return;
    try {
      const result = await workerRequest('topology-edit', { operation });
      analysis = result.analysis;
      regionEdits = Object.fromEntries(analysis.regions.map((region, index) => {
        const sourceId = result.sourceMap?.[String(region.id)] ?? String(region.id);
        const inherited = regionEdits[sourceId] ?? { enabled: true, heightMm: defaultRegionHeight(region), heightManuallySet: false };
        return [String(region.id), { ...inherited, name: region.name ?? inherited.name, paletteIndex: Number(region.paletteIndex) || 0 }];
      }));
      selectedRegionIds.clear();
      renderRegionEditor(); invalidateWorkflow(); updateButtons();
      setStatus(operation.type === 'split' ? 'La división ha creado nuevas regiones geométricas.' : 'Las regiones seleccionadas se han fusionado.', 'success');
    } catch (error) { setStatus(`${translate('No se pudo completar la edición topológica.')}: ${error.message}`, 'error'); }
  }
  $('thermoform-regions-split-vertical', root)?.addEventListener('click', () => {
    if (selectedRegionIds.size !== 1) { setStatus('Selecciona exactamente una región para dividir.', 'warning'); return; }
    applyTopologyEdit({ type: 'split', regionId: [...selectedRegionIds][0], axis: 'vertical', ratio: finiteInput(root, 'thermoform-split-position', 50) / 100 });
  });
  $('thermoform-regions-split-horizontal', root)?.addEventListener('click', () => {
    if (selectedRegionIds.size !== 1) { setStatus('Selecciona exactamente una región para dividir.', 'warning'); return; }
    applyTopologyEdit({ type: 'split', regionId: [...selectedRegionIds][0], axis: 'horizontal', ratio: finiteInput(root, 'thermoform-split-position', 50) / 100 });
  });
  $('thermoform-regions-merge', root)?.addEventListener('click', () => {
    if (selectedRegionIds.size < 2) { setStatus('Selecciona dos o más regiones contiguas para fusionar.', 'warning'); return; }
    applyTopologyEdit({ type: 'merge', regionIds: [...selectedRegionIds] });
  });
  const geometrySettingIds = ['thermoform-width', 'thermoform-mesh-margin', 'thermoform-sheet', 'thermoform-height-mode', 'thermoform-height', 'thermoform-height-min', 'thermoform-height-max', 'thermoform-machine-mode', 'thermoform-channels', 'thermoform-form-mode', 'thermoform-draft', 'thermoform-draft-angle', 'thermoform-wall', 'thermoform-base', 'thermoform-clearance', 'thermoform-pins', 'thermoform-fasteners', 'thermoform-vents', 'thermoform-vacuum'];
  for (const id of geometrySettingIds) {
    const input = $(id, root);
    input.addEventListener(input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (['thermoform-height', 'thermoform-height-min', 'thermoform-height-max'].includes(id)) refreshUntouchedRegionHeights();
      invalidateWorkflow();
      updateButtons();
    });
  }
  updateButtons(); refreshSavedWorks();

  return Object.freeze({
    open() { showView('thermoform'); setStatus(analysis ? 'Análisis completado' : source ? 'Analiza la imagen para detectar regiones y colores.' : 'Selecciona una imagen para empezar.'); },
    openFromSvg(svg, dimensions) { return loadSvg(svg, dimensions); },
    openFromImageFile(file) { return openFromImageFile(file); },
    refreshSavedWorks,
    openSavedWork(id) { return loadSavedWork(id); },
    dispose() {
      if (hardwareRefreshTimer) clearTimeout(hardwareRefreshTimer);
      hardwareRefreshTimer = null;
      hardwareRefreshQueued = false;
      worker?.terminate(); worker = null;
      for (const entry of pending.values()) entry.reject(new Error('Workspace closed.'));
      pending.clear();
      for (const entry of dbPending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Workspace closed.')); }
      dbPending.clear();
      for (const entry of bedProfilePending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Workspace closed.')); }
      bedProfilePending.clear();
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      viewer.dispose?.();
      hardwareViewer?.dispose?.();
      removeHardwareFrameListener?.();
      viewer.resizeObserver?.disconnect();
    },
  });
}
