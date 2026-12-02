; A successful NSIS installation gets its own ID, including same-version reinstalls.
!macro customInstall
  Push $0
  Push $1
  System::Call 'ole32::CoCreateGuid(g .s)'
  Pop $0
  FileOpen $1 "$INSTDIR\resources\install-id" w
  FileWrite $1 "$0"
  FileClose $1
  Pop $1
  Pop $0
!macroend
