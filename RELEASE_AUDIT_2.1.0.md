# Auditoría de publicación — PCP 2.1.0 / MoldLab Core 2.1.0

## Versiones sincronizadas

- `package.json`, `package-lock.json`, `VERSION` y `BUILD_ID`: `2.1.0`.
- `moldlab-core/package.json` y `package-lock.json` (`packages.moldlab-core`): `2.1.0`.
- Puente PCP/Core y exportador 3MF: `2.1.0`.
- Electron `PUBLIC_VERSION`, cabecera PCP, versión instalada, pie de página y pie de MoldLab Workspace: `2.1.0`.
- Importaciones activas de MoldLab Core/Workspace: claves de caché `?build=2.1.0`.
- Los números internos de Electron, Three.js y bibliotecas de terceros conservan sus propias versiones.

## Contenido GitHub

- 12 README localizados con enlaces a la página oficial de Releases.
- 32 capturas de la aplicación en `docs/screenshots/`.
- Manuales locales de Ayuda en ocho idiomas y `CHANGELOG.md`.
- `LICENSE` y `THIRD_PARTY_NOTICES.md` incluidos.
- `.gitignore` y `.gitattributes` incluidos.
- Los binarios no forman parte del ZIP de código fuente; se adjuntarán como assets de la release `v2.1.0` después de generarlos y probarlos.

## Pruebas ejecutadas correctamente en este entorno

- `npm run test:github-release-audit`.
- `npm run test:release-package-audit`.
- `npm run test:monitor-refresh-progress`: stylesheet activo, animaciones, accesibilidad y traducciones; la clave de caché deriva de la versión completa (`2.1.0` → `210`).
- `npm run test:bambu-camera`: transporte TLS/JPEG y contrato de integración; el validador comparte la clave compacta de build.
- `npm run test:thermoform-moldlab-release`: versión PCP/Core, licencia GPL, geometría de grapas y publicación; deja de exigir dos documentos de auditoría histórica retirados en la limpieza.
- `tests/electron-main-local-dependencies-v2.0.258.cjs`: 10 dependencias locales verificadas y admitida la versión semántica actual en `BUILD_ID`.
- `tests/installer-dependencies-v2.0.276.cjs`: sincronización de manifiestos, Three.js y ubicación de staging `build/three-runtime/three` comprobadas.
- `tests/moldlab-independent-production-v2.0.346.cjs` y `tests/thermoform-moldlab-manufacturing-v2.0.166.cjs`: admiten PCP 2.1.0 y mantienen sus contratos funcionales.
- `tests/windows-build-pipeline-v2.0.664.cjs` y `tests/packaged-third-party-licenses-v2.0.664.cjs`.
- `tests/windows-build-version-sync-v2.0.692.cjs`.
- Suite de contrato del editor 2D y patrones: 46/46 pruebas (`node --test` del editor, carga de fuentes, geometría, gestos y motor de patrones).
- Contratos activos de versión PCP/Core: pruebas de mejoras y migración del editor, interfaz heredada, editor de productos, layout compacto, suite de formas, algoritmos independientes, zonas de impresión, paletas, SQLite y Diseños plegables; todas exigen PCP/Core `2.1.0`.
- Barrido estático del grafo de compilación rápida Windows: 139 archivos de prueba alcanzables desde 31 scripts npm, sin expectativas activas de PCP `2.0.x` ni MoldLab `2.172.x` en los puntos de entrada del build.
- `tests/windows-build-pipeline-v2.0.664.cjs` (contrato/validación estática del pipeline, no generación de EXE).
- `tests/installer-nsis-resource-v2.0.692.cjs`.
- Pruebas de Ayuda y asistente post-instalación Orca: 7/7.
- Registro manual Bambu A1 y resolución de rutas: 13/13.
- Lectores FTPS Bambu y G-code Moonraker/Creality: 34/34.
- `tests/packaged-third-party-licenses-v2.0.664.cjs`.
- Catálogo i18n MoldLab y módulos clean-room: 11/11.
- Plan de desmoldeo de seis ejes: 5/5.
- Worker de termoformado, contornos EvenOdd y ventilación segura: 24/24.

## Comprobaciones pendientes antes de publicar binarios

Este entorno no tiene instaladas las dependencias de Electron/Three.js y no se ha ejecutado `npm ci`. Por ese motivo:

- No se ha generado ni probado un instalador Windows EXE/portable real.
- No se han generado los paquetes Linux AppImage, DEB y TAR.GZ.
- La prueba de puente visual PCP/Core se omite automáticamente cuando Three.js no está instalado.
- La batería completa de integración de termoformado no terminó dentro del límite de ejecución de esta sesión; sus pruebas unitarias dirigidas sí se ejecutaron.
- `npm run test:moldlab-foldable` se ejecutó parcialmente; el proceso superó el límite de tiempo de esta sesión después de producir al menos 133 subpruebas sin fallo reportado en la salida visible. Debe completarse en el equipo de compilación.
- No se ha podido probar físicamente la Bambu A1 ni la Snapmaker U1 desde este entorno.

Antes de etiquetar la release como definitiva, instala las dependencias con `npm ci`, ejecuta `npm run test:github-release-audit`, `npm run test:release-package-audit`, `VALIDAR_VERSION_COMPLETA_WINDOWS.bat`, compila y prueba el instalador Windows en Windows, y ejecuta `npm run dist:linux` en Linux AMD64. Adjunta únicamente los binarios que hayan superado sus pruebas reales.


## README integrity and installation instructions

- The complete original `README.md` guide has been restored as the base document; its numbered download, Windows installation, portable installation, Linux DEB/AppImage/TAR.GZ installation, security, architecture, Orca integration, network, backup, requirements, update, troubleshooting, development, licence and support sections remain present.
- The original translated README variants were retained as their respective bases; version labels and release links were updated without replacing them with a short generic summary.
- All 32 supplied program screenshots are referenced in the matching sections of the master README; screenshots also appear in the translated overviews.
- All release links point to `https://github.com/nilose2014/PrintCostProfit/releases`.
- The Windows installer filename is derived from `package.json` (`PrintCostProfit-Setup-v${version}.${ext}`); for 2.1.0 the expected output is `dist\PrintCostProfit-Setup-v2.1.0.exe`. The quick build no longer looks for the obsolete unversioned `PrintCostProfit-Setup.exe`.
- `tests/windows-build-installer-artifact-name-v2.1.0.cjs` covers this exact output contract.
