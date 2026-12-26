; The installer gives .bardi files the app's icon. Give them their own. "Bardi deck" is the name in fileAssociations.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHELL_CONTEXT "Software\Classes\Bardi deck\DefaultIcon" "" "$INSTDIR\deck.ico"
!macroend
