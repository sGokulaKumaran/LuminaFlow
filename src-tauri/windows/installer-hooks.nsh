!macro NSIS_HOOK_PREINSTALL
  DetailPrint "Stopping any running llama-server process before install..."
  nsExec::ExecToLog 'taskkill /F /IM "llama-server.exe" /T'
  Pop $0
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Stopping any running llama-server process before uninstall..."
  nsExec::ExecToLog 'taskkill /F /IM "llama-server.exe" /T'
  Pop $0
!macroend
