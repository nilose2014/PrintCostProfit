# Windows installer output — PCP 2.1.0

Electron Builder is configured in `package.json` with:

`PrintCostProfit-Setup-v${version}.${ext}`

For version 2.1.0, the actual generated file is:

`dist\PrintCostProfit-Setup-v2.1.0.exe`

The quick-build script now derives the expected output name from `package.json` instead of looking for the obsolete unversioned `PrintCostProfit-Setup.exe`. The post-build licence check runs only after this exact file is found.

The original installation chapters remain in `README.md`, `README_ES.md`, and the desktop README files. All release download links point to the GitHub Releases list so the user can choose the currently uploaded asset.

## Finish validation without rebuilding

If `electron-builder` already produced `dist\PrintCostProfit-Setup-v2.1.0.exe` but the old build script stopped while looking for an unversioned `PrintCostProfit-Setup.exe`, run `FINALIZAR_VALIDACION_WINDOWS_2.1.0.bat` from the project root. It checks the versioned EXE and runs the installed third-party-license/resource validation against the existing `dist\win-unpacked` tree. It does not rebuild the installer.
