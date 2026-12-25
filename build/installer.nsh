; The ProgID of project files, `fileAssociations.name` in electron-builder.config.mjs
!define PROGID "ScreenMapStudio.Project.1"

; electron-builder keeps a copy of the setup (about 100 MB) for its auto updater, which this app does not have,
; and the uninstaller would leave it behind. Remove the lines for it when auto update is added.
!macro customInstall
  ; The copy is in the user's folder, while an installation for all users points $LOCALAPPDATA at ProgramData
  SetShellVarContext current
  RMDir /r "$LOCALAPPDATA\screenmap-studio-updater"
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endif}
  ; electron-builder writes the open command with an unquoted exe path, and the default folder has spaces.
  ; The uninstaller removes the whole key of the file type
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}\shell\open\command" "" '"$appExe" "%1"'
  ; The app sets this id for its process: without it here the jump list of the taskbar stays empty
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PROGID}" "AppUserModelID" "${APP_ID}"
  ; Explorer shows the icon of project files at once
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend

; electron-builder removes the file type on uninstall but leaves .smstudio pointing at it
!macro customUnInstall
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\.smstudio" ""
  ${if} $R0 == "${PROGID}"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.smstudio" ""
  ${endif}
  ; .smstudio and its OpenWithProgids stay, also when empty: other programs write there, and before NSIS 3.06
  ; (electron-builder has 3.04) DeleteRegKey /ifempty deletes a key that holds values only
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
