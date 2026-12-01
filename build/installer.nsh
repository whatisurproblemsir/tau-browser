; Registers Tau as a browser for the current user so it can be chosen in
; Windows Settings > Default apps. Removed again on uninstall.
!macro customHeader
  Caption "Tau ${TAU_DISPLAY_VERSION}"
  BrandingText "Tau ${TAU_DISPLAY_VERSION}"
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${TAU_DISPLAY_VERSION}"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau" "" "Tau"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\DefaultIcon" "" "$INSTDIR\Tau.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\shell\open\command" "" '"$INSTDIR\Tau.exe"'
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities" "ApplicationName" "Tau"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities" "ApplicationDescription" "A New Advanced Browser"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities" "ApplicationIcon" "$INSTDIR\Tau.exe,0"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities\URLAssociations" "http" "TauURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities\URLAssociations" "https" "TauURL"
  WriteRegStr HKCU "Software\Clients\StartMenuInternet\Tau\Capabilities\StartMenu" "StartMenuInternet" "Tau"
  WriteRegStr HKCU "Software\RegisteredApplications" "Tau" "Software\Clients\StartMenuInternet\Tau\Capabilities"
  WriteRegStr HKCU "Software\Classes\TauURL" "" "Tau URL"
  WriteRegStr HKCU "Software\Classes\TauURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\TauURL\DefaultIcon" "" "$INSTDIR\Tau.exe,0"
  WriteRegStr HKCU "Software\Classes\TauURL\shell\open\command" "" '"$INSTDIR\Tau.exe" "%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Tau"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Tau"
  DeleteRegKey HKCU "Software\Classes\TauURL"
!macroend
