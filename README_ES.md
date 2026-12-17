# Print Cost & Profit
## Calculadora de costes de impresión 3D, inventario y gestión de impresoras

**Windows de escritorio: 2.1.0 | Linux: 2.1.0**  
Desarrolladora: Beatriz Toro Martin

Repositorio oficial: https://github.com/nilose2014/PrintCostProfit  
Todas las publicaciones: https://github.com/nilose2014/PrintCostProfit/releases

## 1. Descargas

Descarga siempre desde las publicaciones oficiales de GitHub.

### Windows 10 / 11 — Versión 2.1.0

**Instalador de Windows:** `PrintCostProfit-Setup-v2.1.0.exe`  
[Publicación Windows 2.1.0](https://github.com/nilose2014/PrintCostProfit/releases)

1. Descarga `PrintCostProfit-Setup-v2.1.0.exe` desde GitHub Releases.
2. Haz doble clic en el instalador.
3. Acepta el aviso de permisos de Windows si aparece.
4. Elige la carpeta de instalación si quieres cambiar la predeterminada.
5. Sigue el asistente hasta terminar y abre PCP desde Inicio o el acceso directo.

**ZIP portable:** `PrintCostProfit-Portable-v2.1.0.zip`  
[Publicación Windows 2.1.0](https://github.com/nilose2014/PrintCostProfit/releases)

1. Descarga y extrae el ZIP en una carpeta permanente.
2. Ejecuta `PrintCostProfit-Portable.exe` desde la carpeta extraída.

No ejecutes archivos desde dentro del ZIP. Mantén juntos todos los archivos extraídos.

### Linux — Versión 2.1.0

[Publicación Linux 2.1.0](https://github.com/nilose2014/PrintCostProfit/releases)

**Debian / Ubuntu:** `PrintCostProfit-2.1.0-amd64.deb`  
[Descargar .deb](https://github.com/nilose2014/PrintCostProfit/releases)

```bash
sudo apt install ./PrintCostProfit-2.1.0-amd64.deb
```

También puedes hacer doble clic en el `.deb` y utilizar el instalador de paquetes del sistema.

**AppImage:** `PrintCostProfit-2.1.0-amd64.AppImage`  
[Descargar AppImage](https://github.com/nilose2014/PrintCostProfit/releases)

```bash
chmod +x PrintCostProfit-2.1.0-amd64.AppImage
./PrintCostProfit-2.1.0-amd64.AppImage
```

Windows y Linux comparten la versión 2.1.0. Los paquetes Linux están destinados a sistemas AMD64 (x86_64) de 64 bits.

## 2. Aviso de seguridad de Windows

Los ejecutables de Windows se distribuyen actualmente sin certificado comercial de firma de código. SmartScreen u otro software de seguridad puede mostrar una advertencia. Verifica que la descarga procede del repositorio oficial. No ignores detecciones reales del antivirus ni eludas advertencias si no puedes verificar el origen.

## 3. Características principales

- **Calculadora de costes 3D:** estima costes con consumo de filamento, precio del material, tiempo de impresión, funcionamiento de la máquina, amortización, mantenimiento y otros gastos configurados.
- **Precio y rentabilidad:** permite revisar coste estimado, precio de venta, beneficio, margen y precio recomendado. Los resultados dependen de los valores introducidos.

![Calculadora de costes](docs/screenshots/pcp-01-calculadora-datos.png)
![Resultados de la calculadora](docs/screenshots/pcp-02-calculadora-resultados.png)
- **Inventario de filamentos:** gestiona marcas, materiales, colores, cantidades de bobinas y precios.
- **Perfiles de impresora:** guarda parámetros de los equipos utilizados en los cálculos.
- **Monitor de impresoras:** integración de Snapmaker U1 y Bambu Lab A1, además de impresoras compatibles con Moonraker, Fluidd o Mainsail. La información disponible depende de cada modelo y firmware.

![Monitor de impresoras](docs/screenshots/pcp-20-monitor-impresoras.png)
![Cámaras de impresoras](docs/screenshots/pcp-26-camaras.png)
![Centro de notificaciones](docs/screenshots/pcp-17-centro-notificaciones.png)
- **Integración con laminadores:** diseñada para Snapmaker Orca, OrcaSlicer y Creality Print. La compatibilidad es aproximadamente del 90 % y varía según versión y configuración; no se garantiza el 100 %.
- **Procesamiento G-code:** lee información disponible del archivo, tiempo estimado, consumo estimado y metadatos de filamentos. Las estimaciones del laminador no equivalen necesariamente al consumo real.
- **Presupuestos, facturas y contabilidad:** herramientas para organizar documentos comerciales y actividad financiera.
- **Cámaras:** integraciones para Bambu Lab A1, Snapmaker U1 y rutas de cámara Creality, además de cámaras Moonraker y URLs configurables donde sean compatibles.
- **Centro de avisos:** avisos de impresora, filamento, mantenimiento, copias, contabilidad y actualizaciones; las categorías disponibles dependen de la configuración.
- **MoldLab:** editor 2D, modelado 3D, Mold Studio para cajas, bandejas, moldes y cierres, y herramientas de termoformado. Diseños plegables permanece en construcción.

![Editor 2D de MoldLab](docs/screenshots/moldlab-01-editor-2d.png)
![Modelado 3D de MoldLab](docs/screenshots/moldlab-04-modelado-3d.png)
![Herramientas de termoformado](docs/screenshots/moldlab-03-termoformado.png)
- **SQLite local:** Windows y Linux 2.1.0 guardan los datos localmente mediante SQLite y Electron IPC.

## 4. Arquitectura Windows — Versión 2.1.0

Windows 2.1.0 carga la interfaz desde archivos locales de Electron y ya no utiliza el antiguo puente HTTP de PowerShell. La interfaz se comunica con SQLite mediante IPC. Las impresoras compatibles se consultan por red mediante Moonraker. La recepción de G-code de Orca utiliza vigilancia local de archivos gestionada por Electron. Las instrucciones antiguas sobre el servidor HTTP o el puente PowerShell no describen Windows 2.1.0.

## 5. Integración con laminadores

La integración está pensada para aplicaciones basadas en OrcaSlicer, especialmente Snapmaker Orca, OrcaSlicer y Creality Print. Los menús pueden variar según la aplicación y versión.

1. Abre el laminador y selecciona el perfil de impresora.
2. Abre los ajustes de impresión y activa el modo avanzado si es necesario.
3. Busca **Otros** y la configuración de scripts de posprocesamiento.
4. Sigue las instrucciones incluidas con el paquete correspondiente.
5. Guarda el perfil, genera un G-code de prueba y comprueba que Print Cost & Profit recibe la información disponible.

Windows 2.1.0 utiliza vigilancia local de archivos gestionada por Electron. No sigas las instrucciones antiguas que requieren el puente HTTP de PowerShell.

## 6. Red de la impresora

En impresoras Moonraker compatibles, asegúrate de que ordenador e impresora se comunican por red, localiza la IP, verifica el acceso a Moonraker y configura la conexión en la aplicación. Las funciones dependen de la impresora, firmware y red. Snapmaker U1 es el modelo con compatibilidad completa confirmada.

## 7. Datos y copias de seguridad

Windows utiliza una base de datos SQLite local. Haz copias de seguridad periódicas, especialmente antes de actualizar. No elimines ni muevas la base de datos mientras la aplicación esté funcionando. Si falla la inicialización, conserva la base e investiga el error antes de introducir datos importantes.

## 8. Requisitos del sistema

- **Windows:** Windows 10 u 11, 64 bits y espacio suficiente. Se necesita red para monitorizar impresoras. Los paquetes de usuario no requieren instalar Node.js ni Python manualmente.
- **Linux:** AMD64 de 64 bits. Usa el paquete Debian en sistemas Debian/Ubuntu compatibles o el AppImage.
- Integraciones opcionales: Snapmaker Orca, OrcaSlicer, Creality Print e impresoras compatibles conectadas a la red.

## 9. Actualización

1. Abre las publicaciones oficiales.
2. Lee las notas y confirma sistema y versión.
3. Descarga el paquete adecuado.
4. Haz una copia de seguridad.
5. Instala o extrae el paquete nuevo según las instrucciones.

No elimines los datos existentes al actualizar. Windows y Linux comparten la versión 2.1.0; descarga el paquete que corresponda a tu sistema.

## 10. Solución de problemas

- **Windows no inicia:** comprueba que el ZIP está totalmente extraído y que los archivos permanecen juntos. Guarda el error.
- **Advertencia de seguridad:** verifica el origen y las detecciones del antivirus. La compilación Windows no está firmada con certificado comercial.
- **Falla el monitor:** comprueba alimentación, red, IP, acceso a Moonraker y ajustes.
- **Falla la integración:** revisa versión del laminador, posprocesamiento, G-code y recepción local.
- **No se guardan datos:** conserva la base, revisa la inicialización SQLite y registra el error. No borres datos como solución improvisada.
- **AppImage no inicia:** ejecuta `chmod +x`, lánzalo desde un terminal y revisa errores. Para `.deb`, comprueba instalación y dependencias.



## Novedades de la versión 2.1.0

- Se añaden integraciones de cámaras para impresoras compatibles, incluidas Bambu Lab A1, Snapmaker U1 y rutas de cámara Creality.
- Se amplía el centro de avisos y las alertas de impresora y del taller.
- Se incluye MoldLab con editor 2D, modelado 3D, Mold Studio para cajas/bandejas y herramientas de termoformado.
- Se corrigen errores menores y varias traducciones de la interfaz.
- Windows, Linux y MoldLab Core comparten la versión 2.1.0.

## Capturas del programa


![Datos de la calculadora](docs/screenshots/pcp-01-calculadora-datos.png)

![Monitor de impresoras](docs/screenshots/pcp-20-monitor-impresoras.png)

![Cámaras de impresoras](docs/screenshots/pcp-26-camaras.png)

![Centro de avisos](docs/screenshots/pcp-17-centro-notificaciones.png)

![Editor 2D de MoldLab](docs/screenshots/moldlab-01-editor-2d.png)

![Modelado 3D](docs/screenshots/moldlab-04-modelado-3d.png)

![Termoformado](docs/screenshots/moldlab-03-termoformado.png)


## 11. Código fuente y desarrollo

Código fuente: https://github.com/nilose2014/PrintCostProfit

```bash
npm install
npm start
```

Para generar Windows:

```bash
npm run dist:win
```

Estos comandos son para desarrolladores. Los usuarios deben descargar los paquetes listos desde GitHub Releases.

## 12. Licencia, derechos de autor y soporte

Print Cost & Profit se distribuye según las condiciones de `LICENSE` del repositorio. Lee la licencia antes de redistribuir o modificar el software.

Al informar de un problema, incluye versión, sistema operativo, modelos/versiones de impresora y laminador si procede, descripción, error completo y pasos para reproducirlo. No incluyas contraseñas, claves privadas ni datos personales innecesarios.

**Print Cost & Profit — Windows 2.1.0 / Linux 2.1.0**  
Desarrollado por Beatriz Toro Martin.
