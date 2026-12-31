; The installer gives .bardi files the app's icon. Give them their own, and tell Windows, which otherwise keeps showing the old one.
; "Bardi mirage" is the name in fileAssociations (tauri.conf.json). The check in .github/workflows/app.yml fails when they differ.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi mirage\DefaultIcon" "" "$INSTDIR\deck.ico"
  ; Bardi is a choice under "Open with" for PowerPoint files. It does not become the app that opens them.
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint" "" "PowerPoint presentation"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHELL_CONTEXT "Software\Classes\.pptx\OpenWithProgids" "Bardi.PowerPoint" ""
  !insertmacro UPDATEFILEASSOC
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.pptx\OpenWithProgids" "Bardi.PowerPoint"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Bardi.PowerPoint"
!macroend
