; PCP NSIS custom install hook.
; All Electron extraResources are installed under $INSTDIR\resources\pcp-app.
; Show the Orca post-install setup guide after files are copied, and wait until
; the user closes it so it cannot disappear behind the installer finish page.
!macro customInstall
  IfSilent pcp_orca_setup_done
  IfFileExists "$INSTDIR\resources\pcp-app\INSTALADOR_ORCA_AYUDA.hta" 0 pcp_orca_setup_done
  IfFileExists "$SYSDIR\mshta.exe" 0 pcp_orca_setup_done
  DetailPrint "Abriendo la guía para configurar Snapmaker Orca..."
  ExecWait '"$SYSDIR\mshta.exe" "$INSTDIR\resources\pcp-app\INSTALADOR_ORCA_AYUDA.hta"'
pcp_orca_setup_done:
!macroend
