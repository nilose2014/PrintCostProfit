# Bambu Lab A1 — PCP 2.1.0

La publicación 2.1.0 conserva la integración MQTT/FTPS de la A1 y las correcciones de la serie 2.0.

- El trabajo activo se asocia mediante la identidad MQTT y el archivo de proyecto recuperado por FTPS.
- La búsqueda consulta primero las ubicaciones habituales y solo amplía a subcarpetas cuando hace falta, con límites para evitar búsquedas sin fin.
- La placa activa se identifica a partir del proyecto 3MF.
- El registro manual de gasto personal y venta puede abrirse mientras la lectura del G-code está pendiente.
- El inventario no descuenta gramos hasta validar el consumo real del archivo; RFID y porcentajes no se convierten en gramos.

PCP y MoldLab Core se publican en la versión común **2.1.0**.
