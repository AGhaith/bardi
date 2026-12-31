; The installer gives .bardi files the app's icon. Give them their own, and tell Windows, which otherwise keeps showing the old one.
; "Bardi mirage" is the name in fileAssociations (tauri.conf.json). app/tests/icon.ps1 fails when they differ.
; icon.dll (shell/) draws that icon in the colours of the mirage, wherever Windows shows pictures of files. The number is its ID in shell/src/explorer.rs.
!define BARDI_ICON "{5B0C6A7E-3C1D-4F0E-9A52-7D1F0E8C4B21}"
!define BARDI_PICTURES "Software\Classes\.bardi\ShellEx\{E357FCCD-A995-4576-B01F-234630154E96}"

; Windows may be using the library during an update. A file in use cannot be replaced, but it can be renamed.
!macro NSIS_HOOK_PREINSTALL
  Delete "$INSTDIR\icon.old"
  Rename "$INSTDIR\icon.dll" "$INSTDIR\icon.old"
  ClearErrors
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\icon.old"
  WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${BARDI_ICON}" "" "Bardi mirage icon"
  WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${BARDI_ICON}\InprocServer32" "" "$INSTDIR\icon.dll"
  WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${BARDI_ICON}\InprocServer32" "ThreadingModel" "Apartment"
  WriteRegStr SHELL_CONTEXT "${BARDI_PICTURES}" "" "${BARDI_ICON}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi mirage\DefaultIcon" "" "$INSTDIR\deck.ico"
  ; Bardi is a choice under "Open with" for PowerPoint files. It does not become the app that opens them.
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint" "" "PowerPoint presentation"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHELL_CONTEXT "Software\Classes\.pptx\OpenWithProgids" "Bardi.PowerPoint" ""
  ; no frame around the picture, and no small app icon in its corner
  WriteRegDWORD SHELL_CONTEXT "Software\Classes\Bardi mirage" "Treatment" 0
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi mirage" "TypeOverlay" ""
  ClearErrors
  !insertmacro UPDATEFILEASSOC
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey SHELL_CONTEXT "${BARDI_PICTURES}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\CLSID\${BARDI_ICON}"
  Delete "$INSTDIR\icon.old"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.pptx\OpenWithProgids" "Bardi.PowerPoint"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint"
  !insertmacro UPDATEFILEASSOC
!macroend
