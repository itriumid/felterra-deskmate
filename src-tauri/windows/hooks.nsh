; Hooks into the .exe installer Tauri makes.

; Uninstalling takes away the "start with your computer" entry the app may have made
; (src-tauri/src/startup.rs), so nothing is left trying to start an app that's gone. Not when the
; uninstaller runs as part of an update: the new version is about to need that entry, and keeps
; it pointing at itself on its first launch.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Felterra Deskmate"
  ${EndIf}
!macroend
