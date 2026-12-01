; Installer-Hooks für CodyPets (Tauri-NSIS): trägt den Installationsordner in den Benutzer-PATH ein,
; damit Claude Code das Hook-Programm "codypets-hook" ohne festen Pfad finden kann.
;
; Der PATH wird bewusst NICHT mit NSIS-Bordmitteln bearbeitet: ReadRegStr schneidet Werte bei NSIS_MAX_STRLEN ab,
; und das gekürzte Ergebnis zurückzuschreiben würde PATH-Einträge vernichten. Stattdessen erledigt ein kleines
; PowerShell-Skript die Änderung ohne Längenlimit. Es liest den Rohwert (Variablen wie %USERPROFILE% bleiben
; unaufgelöst), erhält den Typ REG_EXPAND_SZ und schreibt nur, wenn sich wirklich etwas ändert.
; Schlägt irgendetwas fehl, bleibt der PATH unverändert (Fehler werden still ignoriert, der Installer läuft weiter).

!macro CodyWritePathScript
  FileOpen $9 "$TEMP\codypets-path.ps1" w
  FileWrite $9 'param([string]$$Action, [string]$$Dir)$\r$\n'
  FileWrite $9 '$$ErrorActionPreference = "Stop"$\r$\n'
  FileWrite $9 '$$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("Environment", $$true)$\r$\n'
  FileWrite $9 '$$kind = [Microsoft.Win32.RegistryValueKind]::ExpandString$\r$\n'
  FileWrite $9 '$$cur = ""$\r$\n'
  FileWrite $9 'if ($$key.GetValueNames() -contains "Path") {$\r$\n'
  FileWrite $9 '  $$cur = [string]$$key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)$\r$\n'
  FileWrite $9 '}$\r$\n'
  FileWrite $9 '$$parts = @($$cur -split ";" | Where-Object { $$_ -ne "" })$\r$\n'
  FileWrite $9 '$$dir = $$Dir.TrimEnd("\")$\r$\n'
  FileWrite $9 '$$found = @($$parts | Where-Object { $$_.TrimEnd("\") -ieq $$dir }).Count -gt 0$\r$\n'
  FileWrite $9 'if ($$Action -eq "add") {$\r$\n'
  FileWrite $9 '  if ($$found) { exit 0 }$\r$\n'
  FileWrite $9 '  $$parts = $$parts + $$dir$\r$\n'
  FileWrite $9 '} else {$\r$\n'
  FileWrite $9 '  if (-not $$found) { exit 0 }$\r$\n'
  FileWrite $9 '  $$parts = @($$parts | Where-Object { $$_.TrimEnd("\") -ine $$dir })$\r$\n'
  FileWrite $9 '}$\r$\n'
  FileWrite $9 '$$key.SetValue("Path", ($$parts -join ";"), $$kind)$\r$\n'
  FileWrite $9 '$$key.Close()$\r$\n'
  FileClose $9
!macroend

!macro CodyUpdatePath action
  Push $0
  Push $1
  Push $9
  !insertmacro CodyWritePathScript
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$TEMP\codypets-path.ps1" ${action} "$INSTDIR"'
  Pop $0
  Pop $1
  Delete "$TEMP\codypets-path.ps1"
  ${If} $0 == 0
    SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
  ${EndIf}
  Pop $9
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro CodyUpdatePath "add"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro CodyUpdatePath "remove"
!macroend
