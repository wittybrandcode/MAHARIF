; ============================================================================
; MAHARIF Windows NSIS Installer Smart Diagnostics & Self-Healing Hooks
; Log output: %LOCALAPPDATA%\MAHARIF\logs\install-log.txt
; On error:   %USERPROFILE%\Desktop\MAHARIF-Install-Report.txt
; ============================================================================

!macro NSIS_HOOK_PREINSTALL
  DetailPrint "MAHARIF Setup: Initializing diagnostics & pre-install checks..."

  ; Ensure diagnostics log directory exists
  CreateDirectory "$LOCALAPPDATA\MAHARIF"
  CreateDirectory "$LOCALAPPDATA\MAHARIF\logs"
  StrCpy $R9 "$LOCALAPPDATA\MAHARIF\logs\install-log.txt"

  ; Capture current timestamp
  nsExec::ExecToStack 'cmd.exe /d /c "echo %DATE% %TIME%"'
  Pop $R0
  Pop $R1

  ; Append session header to install-log.txt
  ClearErrors
  FileOpen $R8 "$R9" a
  IfErrors maharif_pre_skip_log_open
    FileSeek $R8 0 END
    FileWrite $R8 "========================================================================$\r$\n"
    FileWrite $R8 "MAHARIF Windows Installer Diagnostic Session$\r$\n"
    FileWrite $R8 "Timestamp   : $R1$\r$\n"
    FileWrite $R8 "Target Dir  : $INSTDIR$\r$\n"
    FileWrite $R8 "Main Binary : ${MAINBINARYNAME}.exe$\r$\n"
    FileWrite $R8 "========================================================================$\r$\n"
    FileClose $R8
  maharif_pre_skip_log_open:

  ; --------------------------------------------------------------------------
  ; [Check 1] Detect & cleanly close any running MAHARIF instance (file lock fix)
  ; --------------------------------------------------------------------------
  DetailPrint "MAHARIF Setup: Checking for running MAHARIF instances..."
  nsExec::ExecToStack 'cmd.exe /d /c tasklist /FI "IMAGENAME eq ${MAINBINARYNAME}.exe" 2>nul | find /I "${MAINBINARYNAME}.exe" >nul'
  Pop $R0
  Pop $R1
  StrCmp $R0 "0" maharif_pre_kill_running maharif_pre_not_running

  maharif_pre_kill_running:
    DetailPrint "MAHARIF Setup: Closing running instance to prevent locked files..."
    nsExec::ExecToStack 'taskkill /F /T /IM "${MAINBINARYNAME}.exe"'
    Pop $R2
    Pop $R3
    Sleep 1200
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[AUTO-FIX] Running MAHARIF process detected and closed cleanly (code=$R2).$\r$\n"
      FileClose $R8
    Goto maharif_pre_after_running

  maharif_pre_not_running:
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[OK] No locked MAHARIF process running.$\r$\n"
      FileClose $R8

  maharif_pre_after_running:

  ; --------------------------------------------------------------------------
  ; [Check 2] Detect upgrade vs clean install
  ; --------------------------------------------------------------------------
  IfFileExists "$INSTDIR\${MAINBINARYNAME}.exe" maharif_pre_upgrade maharif_pre_fresh
  maharif_pre_upgrade:
    DetailPrint "MAHARIF Setup: Upgrading existing installation (user projects preserved)..."
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[INFO] Existing installation detected at $INSTDIR (upgrade mode).$\r$\n"
      FileClose $R8
    Goto maharif_pre_after_mode

  maharif_pre_fresh:
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[INFO] Clean installation into $INSTDIR.$\r$\n"
      FileClose $R8

  maharif_pre_after_mode:

  ; --------------------------------------------------------------------------
  ; [Check 3] Verify Microsoft Edge WebView2 Runtime availability
  ; --------------------------------------------------------------------------
  DetailPrint "MAHARIF Setup: Verifying Microsoft Edge WebView2 Runtime..."
  StrCpy $R4 ""
  ReadRegStr $R4 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $R4 "" 0 maharif_pre_wv2_ok
  ReadRegStr $R4 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $R4 "" maharif_pre_wv2_missing maharif_pre_wv2_ok

  maharif_pre_wv2_ok:
    DetailPrint "MAHARIF Setup: WebView2 Runtime detected ($R4)."
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[OK] Microsoft Edge WebView2 Runtime version: $R4$\r$\n"
      FileClose $R8
    Goto maharif_pre_after_wv2

  maharif_pre_wv2_missing:
    DetailPrint "MAHARIF Setup: WebView2 Runtime not found — bootstrapper will install it."
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[AUTO-FIX] WebView2 Runtime missing; Tauri bootstrapper will install it automatically.$\r$\n"
      FileClose $R8

  maharif_pre_after_wv2:

  ; --------------------------------------------------------------------------
  ; [Check 4] Verify write permission on target directory
  ; --------------------------------------------------------------------------
  DetailPrint "MAHARIF Setup: Checking target directory write permissions..."
  CreateDirectory "$INSTDIR"
  ClearErrors
  FileOpen $R7 "$INSTDIR\.maharif-write-check" w
  IfErrors maharif_pre_write_fail maharif_pre_write_ok

  maharif_pre_write_ok:
    FileWrite $R7 "ok"
    FileClose $R7
    Delete "$INSTDIR\.maharif-write-check"
    FileOpen $R8 "$R9" a
    IfErrors +4
      FileSeek $R8 0 END
      FileWrite $R8 "[OK] Write permissions verified for $INSTDIR.$\r$\n"
      FileClose $R8
    Goto maharif_pre_after_write

  maharif_pre_write_fail:
    DetailPrint "MAHARIF Setup [ERROR]: Cannot write to $INSTDIR!"
    FileOpen $R8 "$R9" a
    IfErrors +5
      FileSeek $R8 0 END
      FileWrite $R8 "[ERROR] Write permission denied on $INSTDIR.$\r$\n"
      FileWrite $R8 "[REMEDIATION] Choose a user-writable folder (e.g. %LOCALAPPDATA%\MAHARIF) or check antivirus Controlled Folder Access.$\r$\n"
      FileClose $R8
    CopyFiles /SILENT "$R9" "$DESKTOP\MAHARIF-Install-Report.txt"
    MessageBox MB_ICONEXCLAMATION|MB_OK "MAHARIF Setup detected a permission error writing to:$\r$\n$INSTDIR$\r$\n$\r$\nA diagnostic report was saved to your Desktop:$\r$\nMAHARIF-Install-Report.txt" /SD IDOK

  maharif_pre_after_write:

  ; --------------------------------------------------------------------------
  ; [Check 5] Log free disk space on installation drive
  ; --------------------------------------------------------------------------
  nsExec::ExecToStack `powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [math]::Floor((Get-PSDrive -Name (Split-Path -Qualifier '$INSTDIR').TrimEnd(':')).Free / 1MB) } catch { -1 }"`
  Pop $R0
  Pop $R5
  FileOpen $R8 "$R9" a
  IfErrors +4
    FileSeek $R8 0 END
    FileWrite $R8 "[INFO] Target drive free space (MB): $R5$\r$\n"
    FileClose $R8
!macroend

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "MAHARIF Setup: Running post-install integrity & shell verification..."

  StrCpy $R9 "$LOCALAPPDATA\MAHARIF\logs\install-log.txt"

  ; --------------------------------------------------------------------------
  ; [Check 6] Verify main executable exists (detects AV / Defender quarantine)
  ; --------------------------------------------------------------------------
  IfFileExists "$INSTDIR\${MAINBINARYNAME}.exe" maharif_post_exe_ok maharif_post_exe_missing

  maharif_post_exe_ok:
    DetailPrint "MAHARIF Setup: Main executable verified cleanly."
    WriteRegStr HKCU "Software\MAHARIF" "InstallDir" "$INSTDIR"
    WriteRegStr HKCU "Software\MAHARIF" "InstallLog" "$R9"

    ; Refresh Windows Explorer shell icons so .mft project associations show immediately
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'

    FileOpen $R8 "$R9" a
    IfErrors +6
      FileSeek $R8 0 END
      FileWrite $R8 "[OK] Verified executable: $INSTDIR\${MAINBINARYNAME}.exe$\r$\n"
      FileWrite $R8 "[OK] Refreshed Windows Shell icon cache for .mft project files.$\r$\n"
      FileWrite $R8 "[SUCCESS] MAHARIF installation completed cleanly!$\r$\n$\r$\n"
      FileClose $R8
    DetailPrint "MAHARIF Setup: Diagnostic log saved to $R9"
    Goto maharif_post_done

  maharif_post_exe_missing:
    DetailPrint "MAHARIF Setup [ERROR]: Executable missing after install (antivirus quarantine?)."
    FileOpen $R8 "$R9" a
    IfErrors +6
      FileSeek $R8 0 END
      FileWrite $R8 "[ERROR] Expected executable not found after copy: $INSTDIR\${MAINBINARYNAME}.exe$\r$\n"
      FileWrite $R8 "[REMEDIATION] Windows Defender or Antivirus may have quarantined the unsigned binary. Add an exclusion for $INSTDIR and re-run setup.$\r$\n$\r$\n"
      FileClose $R8
    CopyFiles /SILENT "$R9" "$DESKTOP\MAHARIF-Install-Report.txt"
    MessageBox MB_ICONSTOP|MB_OK "MAHARIF executable was not found after installation!$\r$\nWindows Defender or Antivirus may have blocked it.$\r$\n$\r$\nA diagnostic log has been saved to your Desktop:$\r$\nMAHARIF-Install-Report.txt" /SD IDOK

  maharif_post_done:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "MAHARIF Uninstall: Closing any running MAHARIF instances..."
  nsExec::ExecToStack 'taskkill /F /T /IM "${MAINBINARYNAME}.exe"'
  Pop $R0
  Pop $R1
  Sleep 800
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  CreateDirectory "$LOCALAPPDATA\MAHARIF\logs"
  FileOpen $R8 "$LOCALAPPDATA\MAHARIF\logs\install-log.txt" a
  IfErrors +4
    FileSeek $R8 0 END
    FileWrite $R8 "[INFO] MAHARIF uninstalled cleanly (user font projects remain preserved).$\r$\n$\r$\n"
    FileClose $R8
!macroend
