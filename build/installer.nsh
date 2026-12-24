; electron-builder keeps a copy of the setup (about 100 MB) for its auto updater, which this app does not have,
; and the uninstaller would leave it behind. Remove this file when auto update is added.
!macro customInstall
  ; The copy is in the user's folder, while an installation for all users points $LOCALAPPDATA at ProgramData
  SetShellVarContext current
  RMDir /r "$LOCALAPPDATA\pixelmap-studio-updater"
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endif}
!macroend

; A silent run shows no pages, so nothing would ask for administrator rights: without them a first
; installation goes to the current user instead of failing in Program Files
!macro customInit
  ${if} ${Silent}
  ${andIf} $installMode == "all"
  ${andIf} $hasPerMachineInstallation == "0"
    ${ifNot} ${UAC_IsAdmin}
      !insertmacro setInstallModePerUser
    ${endif}
  ${endif}
!macroend
