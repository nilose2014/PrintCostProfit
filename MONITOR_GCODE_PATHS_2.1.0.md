# Monitor — resolución de rutas G-code — PCP 2.1.0

## Moonraker / Klipper / Snapmaker U1

- Prioriza `virtual_sdcard.file_path`, con fallback a `print_stats.filename`.
- Normaliza rutas absolutas y rutas con prefijo `gcodes/`.
- Ante un 404 puede consultar el índice recursivo `server.files.list?root=gcodes`.
- Si hay varias coincidencias con el mismo nombre, no selecciona un archivo arbitrario.

## Bambu Lab A1

- Resuelve el proyecto asociado a la tarea MQTT mediante FTPS.
- Consulta primero `/cache` y la raíz; solo amplía la búsqueda a subcarpetas cuando no encuentra una coincidencia.
- Aplica límites de profundidad/directorios y rechaza asociaciones ambiguas.
- Extrae la placa activa del contenedor 3MF y valida la identidad de la tarea durante la descarga.
- No calcula gramos a partir de RFID, longitud o porcentaje de impresión.

## Contabilidad manual

El registro de gasto personal o venta no queda bloqueado por la lectura automática pendiente. No se descuenta inventario hasta que exista consumo G-code validado.
