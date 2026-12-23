Unicode true
!include "MUI2.nsh"
!ifndef HARBOR_VERSION
  !error "Define HARBOR_VERSION using the Harbor project version"
!endif
!ifndef HARBOR_SOURCE
  !error "Define HARBOR_SOURCE as the absolute path of the self-contained Harbor.exe"
!endif
!ifndef HARBOR_OUTPUT
  !error "Define HARBOR_OUTPUT as the absolute installer output path"
!endif

Name "Harbor ${HARBOR_VERSION}"
OutFile "${HARBOR_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Harbor"
InstallDirRegKey HKCU "Software\Harbor" "InstallDir"
RequestExecutionLevel user
SetCompressor zlib
BrandingText "Harbor · 文件传输"
VIProductVersion "${HARBOR_VERSION}.0"
VIAddVersionKey "ProductName" "Harbor"
VIAddVersionKey "FileDescription" "Harbor Windows 安装程序"
VIAddVersionKey "FileVersion" "${HARBOR_VERSION}"
VIAddVersionKey "ProductVersion" "${HARBOR_VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright 2026 Harbor. MIT License."

!define MUI_ABORTWARNING
!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Harbor.exe"
!define MUI_FINISHPAGE_RUN_TEXT "运行 Harbor"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "Harbor"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /oname=Harbor.exe "${HARBOR_SOURCE}"
  File "..\LICENSE"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Harbor"
  CreateShortcut "$SMPROGRAMS\Harbor\Harbor.lnk" "$INSTDIR\Harbor.exe"
  CreateShortcut "$SMPROGRAMS\Harbor\卸载 Harbor.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Harbor" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "DisplayName" "Harbor ${HARBOR_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "DisplayVersion" "${HARBOR_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "Publisher" "Harbor"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "DisplayIcon" "$INSTDIR\Harbor.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "QuietUninstallString" '$\"$INSTDIR\Uninstall.exe$\" /S'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "URLInfoAbout" "https://github.com/RacingK93/harbor-transfer"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$INSTDIR\Harbor.exe"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Harbor\Harbor.lnk"
  Delete "$SMPROGRAMS\Harbor\卸载 Harbor.lnk"
  RMDir "$SMPROGRAMS\Harbor"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Harbor"
  DeleteRegKey HKCU "Software\Harbor"
  ; Deliberately preserve %APPDATA%\harbor-transfer user configuration.
SectionEnd
