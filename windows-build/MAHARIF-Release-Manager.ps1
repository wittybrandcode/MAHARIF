#Requires -Version 5.1
<#
  MAHARIF Windows Build & Release Manager (Native WinForms Desktop Tool)
  Zero external dependencies - runs on built-in Windows PowerShell 5.1+ / 7+
#>

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir '..')).Path
$ReleaseOutDir = Join-Path $RepoRoot 'release-output'
$TauriConfPath = Join-Path $RepoRoot 'src-tauri\tauri.conf.json'
$PackageJsonPath = Join-Path $RepoRoot 'package.json'
$KeyDir = Join-Path $env:USERPROFILE '.tauri'
$KeyPath = Join-Path $KeyDir 'maharif.key'
$PubPath = Join-Path $KeyDir 'maharif.key.pub'
$GithubRepoUrl = 'https://github.com/wittybrandcode/MAHARIF'

# Ensure Cargo is in PATH if installed in default location
$CargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if ((Test-Path (Join-Path $CargoBin 'cargo.exe')) -and ($env:PATH -notlike "*$CargoBin*")) {
    $env:PATH = "$CargoBin;$env:PATH"
}

# Theme Colors (MAHARIF Studio Dark Obsidian + Lime Accent)
$ColBg        = [System.Drawing.Color]::FromArgb(17, 18, 20)     # #111214
$ColPanel     = [System.Drawing.Color]::FromArgb(24, 26, 30)     # #181A1E
$ColRaised    = [System.Drawing.Color]::FromArgb(32, 35, 41)     # #202329
$ColBorder    = [System.Drawing.Color]::FromArgb(48, 52, 60)     # #30343C
$ColAccent    = [System.Drawing.Color]::FromArgb(132, 204, 22)   # #84CC16
$ColAccentTxt = [System.Drawing.Color]::FromArgb(15, 18, 12)
$ColText      = [System.Drawing.Color]::FromArgb(236, 240, 245)
$ColMuted     = [System.Drawing.Color]::FromArgb(148, 156, 170)
$ColOk        = [System.Drawing.Color]::FromArgb(132, 204, 22)
$ColWarn      = [System.Drawing.Color]::FromArgb(245, 158, 11)
$ColErr       = [System.Drawing.Color]::FromArgb(239, 68, 68)

$FontTitle  = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
$FontSub    = New-Object System.Drawing.Font('Segoe UI', 9.5)
$FontBtnBig = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$FontBtn    = New-Object System.Drawing.Font('Segoe UI', 9.5, [System.Drawing.FontStyle]::Bold)
$FontMono   = New-Object System.Drawing.Font('Consolas', 9.5)
$FontBadge  = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)

# Global running process state
$script:CurrentProc = $null
$script:IsBusy = $false
$script:StepQueue = New-Object System.Collections.Generic.Queue[hashtable]
$script:OnQueueComplete = $null

function Get-AppVersion {
    try {
        if (Test-Path $PackageJsonPath) {
            $pkg = Get-Content -Path $PackageJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($pkg.version) { return [string]$pkg.version }
        }
    } catch {}
    return '1.0.0'
}

function Test-CommandExists([string]$Name) {
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    return ($null -ne $cmd)
}

function Test-MsvcInstalled {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Test-Path $vswhere)) { return $false }
    try {
        $found = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
        return (-not [string]::IsNullOrWhiteSpace(($found | Out-String)))
    } catch {
        return $false
    }
}

function Test-SigningConfigured {
    try {
        if (Test-Path $TauriConfPath) {
            $raw = Get-Content -Path $TauriConfPath -Raw -Encoding UTF8
            return ($raw -notlike '*REPLACE_WITH_TAURI_SIGNER_PUBKEY*')
        }
    } catch {}
    return $false
}

# Build Main Window
$Form = New-Object System.Windows.Forms.Form
$Form.Text = 'محارف | MAHARIF — مدير البناء والإصدار لويندوز'
$Form.Size = New-Object System.Drawing.Size(860, 680)
$Form.MinimumSize = New-Object System.Drawing.Size(780, 620)
$Form.StartPosition = 'CenterScreen'
$Form.BackColor = $ColBg
$Form.ForeColor = $ColText
$Form.RightToLeft = [System.Windows.Forms.RightToLeft]::Yes
$Form.RightToLeftLayout = $false

$IconPath = Join-Path $RepoRoot 'src-tauri\icons\icon.ico'
if (Test-Path $IconPath) {
    try { $Form.Icon = New-Object System.Drawing.Icon($IconPath) } catch {}
}

# --- Header Panel ---
$HeaderPanel = New-Object System.Windows.Forms.Panel
$HeaderPanel.Location = New-Object System.Drawing.Point(16, 14)
$HeaderPanel.Size = New-Object System.Drawing.Size(810, 66)
$HeaderPanel.BackColor = $ColPanel
$HeaderPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($HeaderPanel)

$LblTitle = New-Object System.Windows.Forms.Label
$LblTitle.Text = 'محارف  |  مدير البناء وإصدارات ويندوز (Tauri v2)'
$LblTitle.Font = $FontTitle
$LblTitle.ForeColor = $ColText
$LblTitle.AutoSize = $true
$LblTitle.Location = New-Object System.Drawing.Point(16, 10)
$HeaderPanel.Controls.Add($LblTitle)

$LblSub = New-Object System.Windows.Forms.Label
$LblSub.Text = "المسار: $RepoRoot"
$LblSub.Font = $FontSub
$LblSub.ForeColor = $ColMuted
$LblSub.AutoSize = $true
$LblSub.Location = New-Object System.Drawing.Point(16, 39)
$HeaderPanel.Controls.Add($LblSub)

$LblVerBadge = New-Object System.Windows.Forms.Label
$LblVerBadge.Text = "v$(Get-AppVersion)"
$LblVerBadge.Font = $FontBtnBig
$LblVerBadge.ForeColor = $ColAccent
$LblVerBadge.AutoSize = $true
$LblVerBadge.Anchor = 'Top, Right'
$LblVerBadge.Location = New-Object System.Drawing.Point(710, 20)
$HeaderPanel.Controls.Add($LblVerBadge)

# --- Status Row (5 Live Checks) ---
$StatusPanel = New-Object System.Windows.Forms.Panel
$StatusPanel.Location = New-Object System.Drawing.Point(16, 90)
$StatusPanel.Size = New-Object System.Drawing.Size(810, 52)
$StatusPanel.BackColor = $ColPanel
$StatusPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($StatusPanel)

function New-StatusLabel([int]$X, [string]$Text) {
    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Location = New-Object System.Drawing.Point($X, 15)
    $lbl.Size = New-Object System.Drawing.Size(152, 24)
    $lbl.Font = $FontBadge
    $lbl.ForeColor = $ColMuted
    $lbl.Text = $Text
    $lbl.TextAlign = 'MiddleCenter'
    $StatusPanel.Controls.Add($lbl)
    return $lbl
}

$StNode  = New-StatusLabel 12  'Node.js: ...'
$StRust  = New-StatusLabel 170 'Rust: ...'
$StMsvc  = New-StatusLabel 328 'C++ Tools: ...'
$StDeps  = New-StatusLabel 486 'Packages: ...'
$StKey   = New-StatusLabel 644 'Update Key: ...'

function Refresh-EnvironmentStatus {
    $hasNode = Test-CommandExists 'node'
    $hasRust = Test-CommandExists 'cargo'
    $hasMsvc = Test-MsvcInstalled
    $hasDeps = Test-Path (Join-Path $RepoRoot 'node_modules')
    $hasKey  = Test-SigningConfigured

    if ($hasNode) {
        $nv = (& node -v 2>$null | Out-String).Trim()
        $StNode.Text = "[OK] Node $nv"
        $StNode.ForeColor = $ColOk
    } else {
        $StNode.Text = '[X] Node.js'
        $StNode.ForeColor = $ColErr
    }

    if ($hasRust) {
        $StRust.Text = '[OK] Rust Cargo'
        $StRust.ForeColor = $ColOk
    } else {
        $StRust.Text = '[X] Rust'
        $StRust.ForeColor = $ColErr
    }

    if ($hasMsvc) {
        $StMsvc.Text = '[OK] C++ Tools'
        $StMsvc.ForeColor = $ColOk
    } else {
        $StMsvc.Text = '[X] C++ Tools'
        $StMsvc.ForeColor = $ColErr
    }

    if ($hasDeps) {
        $StDeps.Text = '[OK] Packages'
        $StDeps.ForeColor = $ColOk
    } else {
        $StDeps.Text = '[!] Not Installed'
        $StDeps.ForeColor = $ColWarn
    }

    if ($hasKey) {
        $StKey.Text = '[OK] Key Ready'
        $StKey.ForeColor = $ColOk
    } else {
        $StKey.Text = '[!] Key Optional'
        $StKey.ForeColor = $ColWarn
    }

    $LblVerBadge.Text = "v$(Get-AppVersion)"
}

# --- Action Buttons Grid ---
$ActionsPanel = New-Object System.Windows.Forms.Panel
$ActionsPanel.Location = New-Object System.Drawing.Point(16, 152)
$ActionsPanel.Size = New-Object System.Drawing.Size(810, 154)
$ActionsPanel.BackColor = $ColPanel
$ActionsPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($ActionsPanel)

function New-StudioButton([int]$X, [int]$Y, [int]$W, [int]$H, [string]$Text, [bool]$Primary) {
    $btn = New-Object System.Windows.Forms.Button
    $btn.Location = New-Object System.Drawing.Point($X, $Y)
    $btn.Size = New-Object System.Drawing.Size($W, $H)
    $btn.Text = $Text
    $btn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btn.Cursor = [System.Windows.Forms.Cursors]::Hand
    if ($Primary) {
        $btn.BackColor = $ColAccent
        $btn.ForeColor = $ColAccentTxt
        $btn.Font = $FontBtnBig
        $btn.FlatAppearance.BorderSize = 0
    } else {
        $btn.BackColor = $ColRaised
        $btn.ForeColor = $ColText
        $btn.Font = $FontBtn
        $btn.FlatAppearance.BorderColor = $ColBorder
        $btn.FlatAppearance.BorderSize = 1
    }
    $ActionsPanel.Controls.Add($btn)
    return $btn
}

# Primary 1-click Build EXE Button
$BtnBuildExe = New-StudioButton 14 14 782 48 'بناء ملف التنصيب MAHARIF.exe تلقائياً (الكل بضغطة واحدة)' $true
$BtnBuildExe.Anchor = 'Top, Left, Right'

# Row 2: Setup, Dev, Key, Publish
$BtnSetup    = New-StudioButton 14  74 188 34 '1. تجهيز البيئة والحزم' $false
$BtnDev      = New-StudioButton 212 74 188 34 'معاينة نافذة ويندوز' $false
$BtnGenKey   = New-StudioButton 410 74 188 34 '2. مفتاح التحديثات' $false
$BtnPublish  = New-StudioButton 608 74 188 34 '3. نشر إصدار GitHub' $false

# Row 3: Open Output, Refresh Status, Stop
$BtnOpenOut  = New-StudioButton 14  114 252 28 'فتح مجلد ملف EXE (release-output)' $false
$BtnRefresh  = New-StudioButton 276 114 252 28 'تحديث حالة البيئة' $false
$BtnStop     = New-StudioButton 538 114 258 28 'إيقاف العملية الجارية' $false
$BtnStop.ForeColor = $ColErr
$BtnStop.Enabled = $false

$ActionButtons = @($BtnBuildExe, $BtnSetup, $BtnDev, $BtnGenKey, $BtnPublish)

# --- Progress & Status Line ---
$LblProgress = New-Object System.Windows.Forms.Label
$LblProgress.Location = New-Object System.Drawing.Point(16, 314)
$LblProgress.Size = New-Object System.Drawing.Size(810, 22)
$LblProgress.Font = $FontSub
$LblProgress.ForeColor = $ColAccent
$LblProgress.Text = 'جاهز. اضغط على الزر الأخضر لبناء ملف .exe بالكامل تلقائياً.'
$LblProgress.Anchor = 'Top, Left, Right'
$Form.Controls.Add($LblProgress)

$ProgressBar = New-Object System.Windows.Forms.ProgressBar
$ProgressBar.Location = New-Object System.Drawing.Point(16, 340)
$ProgressBar.Size = New-Object System.Drawing.Size(810, 10)
$ProgressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Continuous
$ProgressBar.Anchor = 'Top, Left, Right'
$Form.Controls.Add($ProgressBar)

# --- Live Console Output Box ---
$LogBox = New-Object System.Windows.Forms.TextBox
$LogBox.Location = New-Object System.Drawing.Point(16, 358)
$LogBox.Size = New-Object System.Drawing.Size(810, 268)
$LogBox.Multiline = $true
$LogBox.ReadOnly = $true
$LogBox.ScrollBars = 'Vertical'
$LogBox.BackColor = [System.Drawing.Color]::FromArgb(12, 13, 15)
$LogBox.ForeColor = [System.Drawing.Color]::FromArgb(212, 220, 232)
$LogBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
$LogBox.Font = $FontMono
$LogBox.RightToLeft = [System.Windows.Forms.RightToLeft]::No
$LogBox.Anchor = 'Top, Bottom, Left, Right'
$Form.Controls.Add($LogBox)

function Append-Log([string]$Line) {
    if ($Form.IsDisposed) { return }
    if ($Form.InvokeRequired) {
        $null = $Form.BeginInvoke([Action[string]]{ param($s) Append-Log $s }, $Line)
        return
    }
    $LogBox.AppendText("$Line`r`n")
    $LogBox.SelectionStart = $LogBox.TextLength
    $LogBox.ScrollToCaret()
}

function Set-BusyState([bool]$Busy, [string]$Message) {
    $script:IsBusy = $Busy
    foreach ($b in $ActionButtons) { $b.Enabled = (-not $Busy) }
    $BtnRefresh.Enabled = (-not $Busy)
    $BtnStop.Enabled = $Busy
    if ($Message) { $LblProgress.Text = $Message }
    if ($Busy) {
        $ProgressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
        $ProgressBar.MarqueeAnimationSpeed = 28
    } else {
        $ProgressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Continuous
        $ProgressBar.Value = 0
    }
}

# Polling timer for async process output (100% reliable in PowerShell 5.1 WinForms)
$script:LogBuffer = New-Object System.Collections.Concurrent.ConcurrentQueue[string]
$PollTimer = New-Object System.Windows.Forms.Timer
$PollTimer.Interval = 120
$PollTimer.Add_Tick({
    $msg = $null
    $count = 0
    while ($count -lt 40 -and $script:LogBuffer.TryDequeue([ref]$msg)) {
        Append-Log $msg
        $count++
    }

    if ($null -ne $script:CurrentProc -and $script:CurrentProc.HasExited) {
        $exitCode = $script:CurrentProc.ExitCode
        $script:CurrentProc.Dispose()
        $script:CurrentProc = $null

        while ($script:LogBuffer.TryDequeue([ref]$msg)) {
            Append-Log $msg
        }

        if ($exitCode -ne 0) {
            $script:StepQueue.Clear()
            $script:OnQueueComplete = $null
            $PollTimer.Stop()
            Append-Log "------------------------------------------------------------"
            Append-Log "[FAILED] Step exited with code $exitCode."
            Set-BusyState $false "توقفت العملية بسبب خطأ (كود $exitCode). راجع السجل أدناه."
            $LblProgress.ForeColor = $ColErr
            Refresh-EnvironmentStatus
            return
        }

        if ($script:StepQueue.Count -gt 0) {
            Start-NextQueuedStep
        } else {
            $PollTimer.Stop()
            $cb = $script:OnQueueComplete
            $script:OnQueueComplete = $null
            Set-BusyState $false 'اكتملت العملية بنجاح!'
            $LblProgress.ForeColor = $ColOk
            Refresh-EnvironmentStatus
            if ($null -ne $cb) { & $cb }
        }
    }
})

function Start-NextQueuedStep {
    if ($script:StepQueue.Count -eq 0) { return }
    $step = $script:StepQueue.Dequeue()
    $LblProgress.ForeColor = $ColAccent
    $LblProgress.Text = $step.Title
    Append-Log ""
    Append-Log "=== $($step.Title) ==="
    Append-Log "> $($step.File) $($step.Args)"

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $step.File
    $psi.Arguments = $step.Args
    $psi.WorkingDirectory = $RepoRoot
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

    if ($step.Env) {
        foreach ($k in $step.Env.Keys) {
            $psi.EnvironmentVariables[$k] = [string]$step.Env[$k]
        }
    }

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi

    $outHandler = [System.Diagnostics.DataReceivedEventHandler]{
        param($sender, $e)
        if ($null -ne $e.Data) { $script:LogBuffer.Enqueue($e.Data) }
    }
    $proc.add_OutputDataReceived($outHandler)
    $proc.add_ErrorDataReceived($outHandler)

    $null = $proc.Start()
    $proc.BeginOutputReadLine()
    $proc.BeginErrorReadLine()
    $script:CurrentProc = $proc
    $PollTimer.Start()
}

function Run-StepPipeline([array]$Steps, [scriptblock]$OnComplete) {
    if ($script:IsBusy) { return }
    $LogBox.Clear()
    $script:StepQueue.Clear()
    foreach ($s in $Steps) { $script:StepQueue.Enqueue($s) }
    $script:OnQueueComplete = $OnComplete
    Set-BusyState $true 'جارٍ تنفيذ الخطوات...'
    Start-NextQueuedStep
}

function Show-InputDialog([string]$Title, [string]$Prompt, [string]$DefaultValue, [bool]$IsPassword) {
    $dlg = New-Object System.Windows.Forms.Form
    $dlg.Text = $Title
    $dlg.Size = New-Object System.Drawing.Size(440, 175)
    $dlg.StartPosition = 'CenterParent'
    $dlg.FormBorderStyle = 'FixedDialog'
    $dlg.MaximizeBox = $false
    $dlg.MinimizeBox = $false
    $dlg.BackColor = $ColPanel
    $dlg.ForeColor = $ColText
    $dlg.RightToLeft = [System.Windows.Forms.RightToLeft]::Yes

    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = $Prompt
    $lbl.Location = New-Object System.Drawing.Point(16, 16)
    $lbl.Size = New-Object System.Drawing.Size(392, 34)
    $lbl.Font = $FontSub
    $dlg.Controls.Add($lbl)

    $tb = New-Object System.Windows.Forms.TextBox
    $tb.Location = New-Object System.Drawing.Point(16, 56)
    $tb.Size = New-Object System.Drawing.Size(392, 26)
    $tb.Text = $DefaultValue
    $tb.Font = $FontMono
    $tb.BackColor = $ColBg
    $tb.ForeColor = $ColText
    $tb.RightToLeft = [System.Windows.Forms.RightToLeft]::No
    if ($IsPassword) { $tb.UseSystemPasswordChar = $true }
    $dlg.Controls.Add($tb)

    $ok = New-Object System.Windows.Forms.Button
    $ok.Text = 'موافق'
    $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $ok.Location = New-Object System.Drawing.Point(16, 98)
    $ok.Size = New-Object System.Drawing.Size(110, 30)
    $ok.FlatStyle = 'Flat'
    $ok.BackColor = $ColAccent
    $ok.ForeColor = $ColAccentTxt
    $ok.Font = $FontBtn
    $dlg.Controls.Add($ok)
    $dlg.AcceptButton = $ok

    $cancel = New-Object System.Windows.Forms.Button
    $cancel.Text = 'إلغاء'
    $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
    $cancel.Location = New-Object System.Drawing.Point(136, 98)
    $cancel.Size = New-Object System.Drawing.Size(96, 30)
    $cancel.FlatStyle = 'Flat'
    $cancel.BackColor = $ColRaised
    $cancel.ForeColor = $ColText
    $cancel.Font = $FontBtn
    $dlg.Controls.Add($cancel)
    $dlg.CancelButton = $cancel

    if ($dlg.ShowDialog($Form) -eq [System.Windows.Forms.DialogResult]::OK) {
        return $tb.Text
    }
    return $null
}

# ============================================================================
# Button Handlers
# ============================================================================

# 1. ONE-CLICK FULL BUILD TO .EXE
$BtnBuildExe.Add_Click({
    if (-not (Test-CommandExists 'node') -or -not (Test-CommandExists 'cargo')) {
        [System.Windows.Forms.MessageBox]::Show(
            'يرجى تشغيل "1. تجهيز البيئة والحزم" أولاً لتثبيت Node.js وRust.',
            'أدوات ناقصة',
            'OK',
            'Warning'
        ) | Out-Null
        return
    }

    $steps = @()
    if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
        $steps += @{ Title = '[1/3] تثبيت حزم المشروع (npm install)...'; File = 'cmd.exe'; Args = '/c npm install' }
    }
    $steps += @{ Title = '[2/3] فحص الكود (npm run lint)...'; File = 'cmd.exe'; Args = '/c npm run lint' }

    $tauriArgs = '/c npx --yes @tauri-apps/cli@2 build --bundles nsis --config windows-build/tauri.local-unsigned.json'
    $envMap = $null

    if ((Test-SigningConfigured) -and (Test-Path $KeyPath)) {
        $ask = [System.Windows.Forms.MessageBox]::Show(
            'تم العثور على مفتاح التحديثات. هل تريد توقيع حزمة التحديث أثناء هذا البناء المحلي؟ (اختر No لبناء EXE سريع بدون كلمة سر)',
            'توقيع البناء المحلي',
            'YesNo',
            'Question'
        )
        if ($ask -eq 'Yes') {
            $pw = Show-InputDialog 'كلمة سر المفتاح' 'أدخل كلمة سر مفتاح التوقيع (اتركها فارغة إذا لم تضع كلمة سر):' '' $true
            if ($null -eq $pw) { return }
            $tauriArgs = '/c npx --yes @tauri-apps/cli@2 build --bundles nsis'
            $envMap = @{
                'TAURI_SIGNING_PRIVATE_KEY_PATH' = $KeyPath
                'TAURI_SIGNING_PRIVATE_KEY_PASSWORD' = $pw
            }
        }
    }

    $steps += @{
        Title = '[3/3] بناء محارف وتوليد مثبّت ويندوز (.exe) — قد يستغرق البناء الأول 5-10 دقائق...'
        File  = 'cmd.exe'
        Args  = $tauriArgs
        Env   = $envMap
    }

    Run-StepPipeline $steps {
        $nsisDir = Join-Path $RepoRoot 'src-tauri\target\release\bundle\nsis'
        if (-not (Test-Path $ReleaseOutDir)) { New-Item -ItemType Directory -Path $ReleaseOutDir | Out-Null }
        $exes = Get-ChildItem -Path $nsisDir -Filter '*.exe' -ErrorAction SilentlyContinue
        if ($exes) {
            foreach ($f in $exes) {
                Copy-Item -Path $f.FullName -Destination $ReleaseOutDir -Force
                Append-Log "[OK] تم نسخ المثبّت بنجاح إلى: $(Join-Path $ReleaseOutDir $f.Name)"
            }
            Get-ChildItem -Path $nsisDir -Filter '*.sig' -ErrorAction SilentlyContinue | ForEach-Object {
                Copy-Item -Path $_.FullName -Destination $ReleaseOutDir -Force
            }
            Start-Process 'explorer.exe' $ReleaseOutDir
            [System.Windows.Forms.MessageBox]::Show(
                "تم بناء تطبيق محارف بنجاح!`nتم فتح مجلد الإخراج: release-output",
                'نجح البناء',
                'OK',
                'Information'
            ) | Out-Null
        } else {
            Append-Log "[WARN] انتهى البناء لكن لم يُعثر على ملف .exe في $nsisDir"
        }
    }
})

# 2. SETUP ENVIRONMENT & NPM INSTALL
$BtnSetup.Add_Click({
    $steps = @()
    if (-not (Test-CommandExists 'node')) {
        $steps += @{ Title = 'تثبيت Node.js LTS عبر winget...'; File = 'winget'; Args = 'install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements' }
    }
    if (-not (Test-CommandExists 'cargo')) {
        $steps += @{ Title = 'تثبيت Rust (rustup) عبر winget...'; File = 'winget'; Args = 'install -e --id Rustlang.Rustup --accept-package-agreements --accept-source-agreements' }
    }
    if (-not (Test-MsvcInstalled)) {
        $steps += @{ Title = 'تثبيت Visual Studio 2022 C++ Build Tools...'; File = 'winget'; Args = 'install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" --accept-package-agreements --accept-source-agreements' }
    }

    if ($steps.Count -eq 0) {
        $steps += @{ Title = 'تثبيت حزم المشروع (npm install)...'; File = 'cmd.exe'; Args = '/c npm install' }
        Run-StepPipeline $steps {
            Append-Log '[OK] البيئة جاهزة تماماً للبناء!'
        }
    } else {
        Run-StepPipeline $steps {
            [System.Windows.Forms.MessageBox]::Show(
                'تم تثبيت الأدوات الناقصة. أعد فتح التطبيق الآن واضغط "تجهيز البيئة" مجدداً لتثبيت حزم npm.',
                'اكتمل التثبيت',
                'OK',
                'Information'
            ) | Out-Null
        }
    }
})

# 3. RUN DESKTOP DEV
$BtnDev.Add_Click({
    $steps = @()
    if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
        $steps += @{ Title = 'تثبيت حزم المشروع...'; File = 'cmd.exe'; Args = '/c npm install' }
    }
    $steps += @{ Title = 'تشغيل محارف داخل نافذة ويندوز (وضع التطوير)...'; File = 'cmd.exe'; Args = '/c npm run tauri:dev' }
    Run-StepPipeline $steps {}
})

# 4. GENERATE SIGNING KEY & AUTO-SYNC PUBKEY
$BtnGenKey.Add_Click({
    if (-not (Test-Path $KeyDir)) { New-Item -ItemType Directory -Path $KeyDir | Out-Null }

    $useExisting = $false
    if (Test-Path $KeyPath) {
        $ans = [System.Windows.Forms.MessageBox]::Show(
            "يوجد مفتاح توقيع محفوظ مسبقاً في:`n$KeyPath`n`nهل تريد استخدام المفتاح الموجود ونسخ المفتاح العام فقط؟",
            'مفتاح موجود مسبقاً',
            'YesNoCancel',
            'Question'
        )
        if ($ans -eq 'Cancel') { return }
        if ($ans -eq 'Yes') { $useExisting = $true }
    }

    $syncPubAction = {
        if (-not (Test-Path $PubPath)) {
            Append-Log "[ERROR] لم يتم العثور على $PubPath"
            return
        }
        $pubKey = (Get-Content -Path $PubPath -Raw -Encoding UTF8).Trim()
        $cfg = Get-Content -Path $TauriConfPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $cfg.plugins.updater.pubkey = $pubKey
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($TauriConfPath, ($cfg | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
        Append-Log '[OK] تم زرع المفتاح العام تلقائياً في src-tauri\tauri.conf.json'
        Refresh-EnvironmentStatus

        $privKey = (Get-Content -Path $KeyPath -Raw -Encoding UTF8).Trim()
        [System.Windows.Forms.Clipboard]::SetText($privKey)
        Append-Log '[OK] تم نسخ المفتاح السري إلى الحافظة (Clipboard) للصقه في GitHub Secrets.'

        $openGh = [System.Windows.Forms.MessageBox]::Show(
            "تم إعداد المفتاح بنجاح وزرع المفتاح العام في المشروع!`n`nتم نسخ المفتاح السري إلى الحافظة تلقائياً.`nهل تريد فتح صفحة GitHub Secrets الآن للصق:`n1) TAURI_SIGNING_PRIVATE_KEY`n2) TAURI_SIGNING_PRIVATE_KEY_PASSWORD",
            'تم إعداد مفتاح التحديثات',
            'YesNo',
            'Information'
        )
        if ($openGh -eq 'Yes') {
            Start-Process "$GithubRepoUrl/settings/secrets/actions"
        }
    }

    if ($useExisting) {
        & $syncPubAction
        return
    }

    $pw = Show-InputDialog 'إنشاء مفتاح التحديثات' 'أدخل كلمة سر قوية لمفتاح التوقيع (احفظها لإضافتها في GitHub Secrets):' '' $true
    if ($null -eq $pw) { return }

    $cmdArgs = "/c npx --yes @tauri-apps/cli@2 signer generate --force -w `"$KeyPath`" -p `"$pw`""
    if ([string]::IsNullOrEmpty($pw)) {
        $cmdArgs = "/c npx --yes @tauri-apps/cli@2 signer generate --force -w `"$KeyPath`" --ci"
    }

    Run-StepPipeline @(
        @{ Title = 'توليد مفتاح التوقيع Ed25519...'; File = 'cmd.exe'; Args = $cmdArgs }
    ) $syncPubAction
})

# 5. PUBLISH GITHUB RELEASE (TRIGGERS AUTO-UPDATE FOR ALL USERS)
$BtnPublish.Add_Click({
    if (-not (Test-CommandExists 'git')) {
        [System.Windows.Forms.MessageBox]::Show('Git غير مثبّت على الجهاز.', 'خطأ', 'OK', 'Error') | Out-Null
        return
    }
    $curVer = Get-AppVersion
    $nextVer = Show-InputDialog 'إطلاق إصدار جديد على GitHub' "الإصدار الحالي هو v$curVer. أدخل رقم الإصدار الجديد (مثال: 1.0.0 أو 1.0.1):" $curVer $false
    if ([string]::IsNullOrWhiteSpace($nextVer)) { return }
    $nextVer = $nextVer.Trim().TrimStart('v', 'V')

    if ($nextVer -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {
        [System.Windows.Forms.MessageBox]::Show('صيغة رقم الإصدار غير صحيحة. استخدم صيغة مثل 1.0.1', 'صيغة خاطئة', 'OK', 'Warning') | Out-Null
        return
    }

    $steps = @(
        @{ Title = "[1/5] توحيد رقم الإصدار إلى v$nextVer..."; File = 'cmd.exe'; Args = "/c npm run version:sync -- $nextVer" },
        @{ Title = '[2/5] فحص TypeScript...'; File = 'cmd.exe'; Args = '/c npm run lint' },
        @{ Title = '[3/5] تشغيل اختبارات الوحدة...'; File = 'cmd.exe'; Args = '/c npm run test:unit' },
        @{ Title = "[4/5] حفظ التعديل وإنشاء الوسم v$nextVer..."; File = 'cmd.exe'; Args = "/c git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src/domain/welcomeScreenModel.ts && (git diff --cached --quiet || git commit -m `"release: v$nextVer`") && git tag v$nextVer" },
        @{ Title = "[5/5] دفع الكود والوسم v$nextVer إلى GitHub..."; File = 'cmd.exe'; Args = "/c git push origin main && git push origin v$nextVer" }
    )

    Run-StepPipeline $steps {
        Start-Process "$GithubRepoUrl/actions"
        [System.Windows.Forms.MessageBox]::Show(
            "تم دفع الإصدار v$nextVer إلى GitHub بنجاح!`nتم فتح صفحة GitHub Actions لمتابعة بناء النسخة الموقّعة تلقائياً.",
            'تم إطلاق الإصدار',
            'OK',
            'Information'
        ) | Out-Null
    }
})

$BtnOpenOut.Add_Click({
    if (-not (Test-Path $ReleaseOutDir)) { New-Item -ItemType Directory -Path $ReleaseOutDir | Out-Null }
    Start-Process 'explorer.exe' $ReleaseOutDir
})

$BtnRefresh.Add_Click({
    Refresh-EnvironmentStatus
    Append-Log '[INFO] تم تحديث حالة البيئة.'
})

$BtnStop.Add_Click({
    if ($null -ne $script:CurrentProc -and (-not $script:CurrentProc.HasExited)) {
        try {
            & taskkill /PID $script:CurrentProc.Id /T /F 2>$null | Out-Null
        } catch {}
    }
    $script:StepQueue.Clear()
    $script:OnQueueComplete = $null
    $PollTimer.Stop()
    Set-BusyState $false 'تم إيقاف العملية.'
    $LblProgress.ForeColor = $ColWarn
    Append-Log '[STOPPED] Process terminated by user.'
})

$Form.Add_FormClosing({
    if ($null -ne $script:CurrentProc -and (-not $script:CurrentProc.HasExited)) {
        try { & taskkill /PID $script:CurrentProc.Id /T /F 2>$null | Out-Null } catch {}
    }
})

Refresh-EnvironmentStatus
[void]$Form.ShowDialog()
