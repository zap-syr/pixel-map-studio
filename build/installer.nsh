; electron-builder keeps a copy of the setup (about 100 MB) for its auto updater, which this app does not have,
; and the uninstaller would leave it behind. Remove this file when auto update is added.
!macro customInstall
  RMDir /r "$LOCALAPPDATA\pixelmap-studio-updater"
!macroend
