; Installer-Hooks für CodyPets (Tauri-NSIS): trägt den Installationsordner in den Benutzer-PATH ein,
; damit Claude Code das Hook-Programm "codypets-hook" ohne festen Pfad finden kann.
; Der PATH wird direkt in der Registry bearbeitet (Typ REG_EXPAND_SZ bleibt erhalten, andere Einträge bleiben unberührt).

; Sucht $1 (Nadel) in $0 (Heuhaufen, ohne Beachtung der Groß-/Kleinschreibung). Ergebnis in $2: Position oder -1.
!macro CodyFind un
  Function ${un}CodyFind
    Push $3
    Push $4
    Push $5
    StrLen $3 $1
    StrLen $4 $0
    StrCpy $2 0
    ${un}CodyFindLoop:
      IntOp $5 $2 + $3
      IntCmp $5 $4 0 0 ${un}CodyFindNone
      StrCpy $5 $0 $3 $2
      StrCmp $5 $1 ${un}CodyFindDone
      IntOp $2 $2 + 1
      Goto ${un}CodyFindLoop
    ${un}CodyFindNone:
      StrCpy $2 -1
    ${un}CodyFindDone:
    Pop $5
    Pop $4
    Pop $3
  FunctionEnd
!macroend
!insertmacro CodyFind ""
!insertmacro CodyFind "un."

!macro NSIS_HOOK_POSTINSTALL
  Push $0
  Push $1
  Push $2
  ReadRegStr $0 HKCU "Environment" "Path"
  StrCpy $0 ";$0;"
  StrCpy $1 ";$INSTDIR;"
  Call CodyFind
  ${If} $2 == -1
    ReadRegStr $0 HKCU "Environment" "Path"
    ${If} $0 == ""
      StrCpy $0 "$INSTDIR"
    ${Else}
      StrCpy $0 "$0;$INSTDIR"
    ${EndIf}
    WriteRegExpandStr HKCU "Environment" "Path" "$0"
    SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Push $0
  Push $1
  Push $2
  Push $3
  ReadRegStr $0 HKCU "Environment" "Path"
  StrCpy $0 ";$0;"
  StrCpy $1 ";$INSTDIR;"
  Call un.CodyFind
  ${If} $2 != -1
    ; Eintrag samt einem Semikolon herausschneiden: links vom Treffer + rechts vom Treffer.
    StrCpy $3 $0 $2
    StrLen $1 ";$INSTDIR"
    IntOp $1 $2 + $1
    StrCpy $0 $0 "" $1
    StrCpy $0 "$3$0"
    ; Umschließende Semikolons wieder entfernen.
    StrCpy $1 $0 1
    ${If} $1 == ";"
      StrCpy $0 $0 "" 1
    ${EndIf}
    StrCpy $1 $0 1 -1
    ${If} $1 == ";"
      StrCpy $0 $0 -1
    ${EndIf}
    WriteRegExpandStr HKCU "Environment" "Path" "$0"
    SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000
  ${EndIf}
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend
