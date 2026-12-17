# Preparación de GitHub — Print Cost & Profit 2.1.0

## Versiones de esta publicación

- Print Cost & Profit: **2.1.0**
- MoldLab Core: **2.1.0**
- Windows y Linux comparten el mismo número público de versión.
- Licencia del proyecto: **GPL-3.0-only**.

## Contenido del repositorio

Sube el contenido de esta carpeta a la rama de publicación del repositorio `nilose2014/PrintCostProfit`. Incluye los manifiestos (`package.json` y `package-lock.json`), el código de PCP, `moldlab-core`, `moldlab-workspace`, scripts de compilación, pruebas activas, traducciones, manuales, README, capturas, `LICENSE` y `THIRD_PARTY_NOTICES.md`.

No subas `node_modules`, `dist`, instaladores locales, bases de datos, copias de seguridad, archivos `.env` ni credenciales. El archivo `.gitignore` incluido excluye esos datos generados/locales.

## Publicación de binarios

Los instaladores y paquetes portables no son el código fuente del repositorio. Deben adjuntarse como assets a la publicación GitHub **v2.1.0** desde la página oficial:

https://github.com/nilose2014/PrintCostProfit/releases

Comprueba que los nombres de los assets indiquen 2.1.0 y que Windows y Linux correspondan al mismo código de esta publicación. No enlaces descargas directas a assets hasta que estén subidos.

## Compilación

- Windows: `COMPILAR_RAPIDO_WINDOWS.bat` y, para validación completa, `VALIDAR_VERSION_COMPLETA_WINDOWS.bat`.
- Linux: ejecuta `npm run dist:linux` desde un entorno Linux AMD64 con las dependencias instaladas. Genera AppImage, DEB y TAR.GZ con versión 2.1.0.

Antes de publicar, ejecuta `npm ci`, `npm run test:github-release-audit`, las validaciones de Windows y las pruebas funcionales pertinentes. Comprueba `VERSION`, `BUILD_ID`, los dos manifiestos y `package-lock.json`. Genera y prueba los instaladores en sus sistemas operativos correspondientes.

## Etiqueta de GitHub

La publicación debe utilizar la etiqueta `v2.1.0`. Después de revisar y confirmar los binarios, crea la release en GitHub y adjunta los assets Windows (instalador y portable) y Linux (AppImage, DEB y TAR.GZ). Este paquete contiene el código fuente; no incluye EXE o binarios Linux ya compilados.
