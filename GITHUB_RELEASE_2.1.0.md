# Print Cost & Profit 2.1.0 — Windows & Linux

**Print Cost & Profit:** 2.1.0  
**MoldLab Core:** 2.1.0  
**License:** GPL-3.0-only

## Highlights

- Unified PCP and MoldLab Core version numbers at 2.1.0 across manifests, Electron metadata, UI labels, exports and runtime cache keys.
- Improved printer monitoring and G-code path recovery for Moonraker/Klipper and Bambu Lab A1.
- Bambu A1 manual personal-expense and sales registration remains available while automatic G-code reading is pending; inventory is not deducted until consumption is validated.
- Includes printer camera integrations, monitor alerts, translations and minor fixes from the 2.0.x development line.
- Includes MoldLab 2D design, 3D modelling, Mold Studio, parametric profiles, closure mechanisms, thermoforming tools and STL/3MF exports.
- Includes eight localized offline Help pages and the Orca post-install setup guide.
- Adds `CHANGELOG.md` to the installed application resources so the in-app change log can load.

## Downloads

Download the Windows installer/portable package and Linux AppImage/DEB/TAR.GZ from the assets attached to this release:  
https://github.com/nilose2014/PrintCostProfit/releases

The repository source code is separate from the prebuilt installers.

## Ajustes de validación de publicación

- Corregidos contratos de caché del Monitor y de cámara Bambu: la clave de recursos utiliza la versión compacta (`2.1.0` → `210`) y no solo el último segmento.
- Actualizadas comprobaciones heredadas de `BUILD_ID` y `package.json` para aceptar versionado semántico PCP/MoldLab 2.1.0.
- Alineada la prueba de dependencias del instalador con el staging actual de Three.js (`build/three-runtime/three`).
- Los informes históricos retirados durante la limpieza ya no se exigen como archivos activos; la auditoría vigente `RELEASE_AUDIT_2.1.0.md` permanece incluida.
