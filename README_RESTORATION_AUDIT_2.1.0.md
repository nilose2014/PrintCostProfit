# README restoration and installer artifact audit — 2.1.0

The primary README is restored from the complete original 649-line guide. Installation, portable mode, Linux packages, architecture, Orca setup, networking, data/backup, requirements, update, troubleshooting, development, licensing and support chapters are retained. The change adds screenshots and 2.1.0 release notes; it does not replace the guide with a short summary.

## Files checked
- `README.md`: 766 lines
- `README_ES.md`: 171 lines
- `README_EN.md`: 171 lines
- `README_DE.md`: 171 lines
- `README_FR.md`: 171 lines
- `README_IT.md`: 171 lines
- `README_PL.md`: 171 lines
- `README_AR.md`: 171 lines
- `README_ZH.md`: 441 lines
- `README_ZH_CN.md`: 171 lines
- `README_ESCRITORIO.md`: 106 lines
- `README_DESKTOP_EN.md`: 58 lines

## Installer output contract
- `package.json` sets `build.win.artifactName` to `PrintCostProfit-Setup-v${version}.${ext}`.
- PCP 2.1.0 therefore generates `dist\PrintCostProfit-Setup-v2.1.0.exe`.
- `COMPILAR_RAPIDO_WINDOWS.ps1` derives the expected file name from the package manifest.
- The new regression test covers the exact filename that Electron Builder reported.

## Notes
- Windows and Linux current release labels are 2.1.0.
- All release downloads point to the general Releases page.
- The main README retains the full original installation procedures and includes the corresponding application screenshots.
- Historical changelog entries in the desktop READMEs remain historical and are not rewritten.
