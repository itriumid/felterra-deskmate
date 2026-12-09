; Hooks into the .exe installer Tauri makes, for the "start with your computer" entry the app may
; have made (src-tauri/src/startup.rs): a value named Felterra Deskmate under the user's Run key.

; Uninstalling takes the entry away, so nothing is left trying to start an app that's gone: but only
; an entry for this copy, not one for another install of it that stays, and not when the
; uninstaller runs as part of an update, which keeps it.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    Push $R0
    ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Felterra Deskmate"
    ${If} $R0 == '"$INSTDIR\${MAINBINARYNAME}.exe"'
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Felterra Deskmate"
    ${EndIf}
    Pop $R0
  ${EndIf}
!macroend

; An upgrade that uninstalls the old version first runs its uninstaller as an ordinary one, which
; takes the entry away. So once installed, if there's no entry and the settings say to start with
; the computer, it's put back, for this copy, whether or not the app is opened now. An entry that's
; there is left be, even for another copy: it follows the copy last started, not last installed.
; The line is the one serde_json writes; settings.rs has a test that it still does.
!macro NSIS_HOOK_POSTINSTALL
  Push $R0
  Push $R1
  Push $R2
  ClearErrors
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Felterra Deskmate"
  ${If} ${Errors}
    ReadEnvStr $R0 APPDATA
    ClearErrors
    FileOpen $R1 "$R0\id.itrium.deskmate\settings.json" r
    ${IfNot} ${Errors}
      ${Do}
        ClearErrors
        FileRead $R1 $R2
        ${If} ${Errors}
          ${Break}
        ${EndIf}
        StrCpy $R2 $R2 27
        ${If} $R2 == '  "startWithComputer": true'
          WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Felterra Deskmate" '"$INSTDIR\${MAINBINARYNAME}.exe"'
          ${Break}
        ${EndIf}
      ${Loop}
      FileClose $R1
    ${EndIf}
  ${EndIf}
  Pop $R2
  Pop $R1
  Pop $R0
!macroend
