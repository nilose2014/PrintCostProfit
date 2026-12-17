@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0FINALIZAR_VALIDACION_WINDOWS_2.1.0.ps1"
if errorlevel 1 (
  echo.
  echo La validacion final no se ha completado. Revisa el error anterior.
) else (
  echo.
  echo El instalador PCP 2.1.0 ha superado la validacion final.
)
echo.
pause
endlocal
