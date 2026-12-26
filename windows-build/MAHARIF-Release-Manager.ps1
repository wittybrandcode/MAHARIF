#Requires -Version 5.1
<#
  MAHARIF Windows Build, Diagnostics & Self-Healing Studio
  Zero external dependencies - runs on built-in Windows PowerShell 5.1+ / 7+
  Visual identity harmonized with MAHARIF Welcome Studio (#090B0E Obsidian + #8CC63F Brand Lime)
#>

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$ScriptDir       = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot        = (Resolve-Path (Join-Path $ScriptDir '..')).Path
$ReleaseOutDir   = Join-Path $RepoRoot 'release-output'
$LogsDir         = Join-Path $ScriptDir 'logs'
$TauriConfPath   = Join-Path $RepoRoot 'src-tauri\tauri.conf.json'
$PackageJsonPath = Join-Path $RepoRoot 'package.json'
$HeroBannerPath  = Join-Path $ScriptDir 'maharif-builder-hero.png'
$KeyDir          = Join-Path $env:USERPROFILE '.tauri'
$KeyPath         = Join-Path $KeyDir 'maharif.key'
$PubPath         = Join-Path $KeyDir 'maharif.key.pub'
$GithubRepoUrl   = 'https://github.com/wittybrandcode/MAHARIF'

if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }

# Ensure Cargo & Rustup are in PATH if installed in default user profile
$CargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if ((Test-Path (Join-Path $CargoBin 'cargo.exe')) -and ($env:PATH -notlike "*$CargoBin*")) {
    $env:PATH = "$CargoBin;$env:PATH"
}

# MAHARIF Welcome Studio Palette (#090B0E Obsidian + #8CC63F Signature Green)
$ColBg          = [System.Drawing.Color]::FromArgb(9, 11, 14)       # #090B0E
$ColSurface     = [System.Drawing.Color]::FromArgb(16, 20, 26)      # #10141A
$ColRaised      = [System.Drawing.Color]::FromArgb(23, 28, 36)      # #171C24
$ColConsoleBg   = [System.Drawing.Color]::FromArgb(7, 9, 12)        # #07090C
$ColBorder      = [System.Drawing.Color]::FromArgb(38, 46, 58)      # #262E3A
$ColAccent      = [System.Drawing.Color]::FromArgb(140, 198, 63)    # #8CC63F
$ColAccentSoft  = [System.Drawing.Color]::FromArgb(200, 240, 141)   # #C8F08D
$ColAccentDark  = [System.Drawing.Color]::FromArgb(24, 42, 18)      # #182A12
$ColAccentTxt   = [System.Drawing.Color]::FromArgb(10, 14, 9)
$ColText        = [System.Drawing.Color]::FromArgb(240, 244, 248)
$ColMuted       = [System.Drawing.Color]::FromArgb(148, 160, 176)
$ColOk          = [System.Drawing.Color]::FromArgb(140, 198, 63)
$ColWarn        = [System.Drawing.Color]::FromArgb(245, 158, 11)
$ColWarnBg      = [System.Drawing.Color]::FromArgb(44, 33, 12)
$ColErr         = [System.Drawing.Color]::FromArgb(239, 68, 68)
$ColErrBg       = [System.Drawing.Color]::FromArgb(45, 17, 20)

$FontTitle      = New-Object System.Drawing.Font('Segoe UI', 13, [System.Drawing.FontStyle]::Bold)
$FontSub        = New-Object System.Drawing.Font('Segoe UI', 9.5)
$FontStageTitle = New-Object System.Drawing.Font('Segoe UI', 9.5, [System.Drawing.FontStyle]::Bold)
$FontStageState = New-Object System.Drawing.Font('Segoe UI', 8.5)
$FontBtnBig     = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$FontBtn        = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
$FontMono       = New-Object System.Drawing.Font('Consolas', 9.25)
$FontBadge      = New-Object System.Drawing.Font('Segoe UI', 8.5, [System.Drawing.FontStyle]::Bold)

# Pipeline & Diagnostics State
$script:CurrentProc        = $null
$script:IsBusy             = $false
$script:StepQueue          = New-Object System.Collections.Generic.Queue[hashtable]
$script:OnQueueComplete    = $null
$script:StepLogFile        = Join-Path $ScriptDir 'last-build.log'
$script:LastReportFile     = ''
$script:LogReadPos         = [long]0
$script:CurrentStep        = $null
$script:CurrentStepStart   = Get-Date
$script:SessionStart       = Get-Date
$script:SessionHistory     = New-Object System.Collections.ArrayList
$script:AutoFixesApplied   = New-Object System.Collections.ArrayList
$script:AutoHealAttempts   = 0
$script:MaxAutoHealRetries = 2
$script:LastPipelineMode   = ''
$script:LastBuildSigned    = $false
$script:LastBuildKeyPw     = ''

# ============================================================================
# Environment & Health Probes
# ============================================================================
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

function Get-WebView2Version {
    $paths = @(
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    )
    foreach ($p in $paths) {
        try {
            if (Test-Path $p) {
                $pv = (Get-ItemProperty -Path $p -Name 'pv' -ErrorAction SilentlyContinue).pv
                if (-not [string]::IsNullOrWhiteSpace($pv)) { return [string]$pv }
            }
        } catch {}
    }
    return ''
}

function Get-FreeDiskGB {
    try {
        $drive = (Split-Path -Qualifier $RepoRoot).TrimEnd(':')
        $psDrive = Get-PSDrive -Name $drive -ErrorAction SilentlyContinue
        if ($psDrive -and $null -ne $psDrive.Free) {
            return [math]::Round(($psDrive.Free / 1GB), 1)
        }
    } catch {}
    return -1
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

function Get-EnvironmentSnapshotText {
    $os = [System.Environment]::OSVersion.VersionString
    $nodeVer = if (Test-CommandExists 'node') { (& node -v 2>$null | Out-String).Trim() } else { 'NOT INSTALLED' }
    $rustVer = if (Test-CommandExists 'rustc') { (& rustc --version 2>$null | Out-String).Trim() } else { 'NOT INSTALLED' }
    $msvcStr = if (Test-MsvcInstalled) { 'Installed' } else { 'NOT FOUND' }
    $wv2     = Get-WebView2Version
    if ([string]::IsNullOrWhiteSpace($wv2)) { $wv2 = 'Not Detected (Bootstrapper will install)' }
    $freeGb  = Get-FreeDiskGB
    $keyStr  = if (Test-SigningConfigured) { 'Configured' } else { 'Unsigned Local Mode' }

    $lines = @(
        "App Version    : v$(Get-AppVersion)",
        "Repo Path      : $RepoRoot (length=$($RepoRoot.Length))",
        "OS             : $os",
        "Node.js        : $nodeVer",
        "Rust Compiler  : $rustVer",
        "VS C++ Tools   : $msvcStr",
        "WebView2       : $wv2",
        "Free Disk      : $freeGb GB",
        "Updater Key    : $keyStr"
    )
    return ($lines -join "`r`n")
}

# ============================================================================
# Custom Dark MAHARIF Studio Dialog (Replaces plain white Windows MessageBox)
# ============================================================================
function Show-StudioDialog {
    param(
        [string]$Title,
        [string]$Headline,
        [string]$Body,
        [string]$Tone = 'info',       # 'success' | 'warn' | 'error' | 'info'
        [string]$DetailBoxText = '',
        [array]$Buttons = @(
            @{ Label = 'موافق'; Value = 'ok'; Primary = $true }
        )
    )

    $accent = $ColAccent
    if ($Tone -eq 'warn') { $accent = $ColWarn }
    elseif ($Tone -eq 'error') { $accent = $ColErr }

    $hasDetail = (-not [string]::IsNullOrWhiteSpace($DetailBoxText))
    $dlgH = if ($hasDetail) { 365 } else { 235 }

    $dlg = New-Object System.Windows.Forms.Form
    $dlg.Text = $Title
    $dlg.Size = New-Object System.Drawing.Size(560, $dlgH)
    $dlg.StartPosition = 'CenterParent'
    $dlg.FormBorderStyle = 'FixedDialog'
    $dlg.MaximizeBox = $false
    $dlg.MinimizeBox = $false
    $dlg.BackColor = $ColSurface
    $dlg.ForeColor = $ColText
    $dlg.RightToLeft = [System.Windows.Forms.RightToLeft]::Yes
    $dlg.RightToLeftLayout = $false

    $IconPath = Join-Path $RepoRoot 'src-tauri\icons\icon.ico'
    if (Test-Path $IconPath) {
        try { $dlg.Icon = New-Object System.Drawing.Icon($IconPath) } catch {}
    }

    # Top accent bar
    $topBar = New-Object System.Windows.Forms.Panel
    $topBar.Location = New-Object System.Drawing.Point(0, 0)
    $topBar.Size = New-Object System.Drawing.Size(560, 4)
    $topBar.BackColor = $accent
    $dlg.Controls.Add($topBar)

    # Headline
    $lblHead = New-Object System.Windows.Forms.Label
    $lblHead.Text = $Headline
    $lblHead.Font = $FontTitle
    $lblHead.ForeColor = $accent
    $lblHead.Location = New-Object System.Drawing.Point(20, 18)
    $lblHead.Size = New-Object System.Drawing.Size(506, 28)
    $lblHead.TextAlign = 'MiddleRight'
    $dlg.Controls.Add($lblHead)

    # Body
    $lblBody = New-Object System.Windows.Forms.Label
    $lblBody.Text = $Body
    $lblBody.Font = $FontSub
    $lblBody.ForeColor = $ColText
    $lblBody.Location = New-Object System.Drawing.Point(20, 52)
    $lblBody.Size = New-Object System.Drawing.Size(506, 82)
    $lblBody.TextAlign = 'TopRight'
    $dlg.Controls.Add($lblBody)

    if ($hasDetail) {
        $det = New-Object System.Windows.Forms.TextBox
        $det.Multiline = $true
        $det.ReadOnly = $true
        $det.ScrollBars = 'Vertical'
        $det.Font = $FontMono
        $det.BackColor = $ColConsoleBg
        $det.ForeColor = $ColAccentSoft
        $det.BorderStyle = 'FixedSingle'
        $det.RightToLeft = [System.Windows.Forms.RightToLeft]::No
        $det.Location = New-Object System.Drawing.Point(20, 140)
        $det.Size = New-Object System.Drawing.Size(506, 128)
        $det.Text = $DetailBoxText
        $dlg.Controls.Add($det)
    }

    # Bottom action bar
    $btnY = $dlgH - 82
    $selectedResult = @{ Value = 'cancel' }
    $rightX = 526
    foreach ($bDef in $Buttons) {
        $bw = if ($bDef.Width) { [int]$bDef.Width } else { 154 }
        $rightX -= $bw
        $btn = New-Object System.Windows.Forms.Button
        $btn.Text = [string]$bDef.Label
        $btn.Location = New-Object System.Drawing.Point($rightX, $btnY)
        $btn.Size = New-Object System.Drawing.Size($bw, 34)
        $btn.FlatStyle = 'Flat'
        $btn.Cursor = [System.Windows.Forms.Cursors]::Hand
        $btn.Font = $FontBtn
        if ($bDef.Primary) {
            $btn.BackColor = $accent
            $btn.ForeColor = $ColAccentTxt
            $btn.FlatAppearance.BorderSize = 0
        } else {
            $btn.BackColor = $ColRaised
            $btn.ForeColor = $ColText
            $btn.FlatAppearance.BorderColor = $ColBorder
            $btn.FlatAppearance.BorderSize = 1
        }
        $btn.Tag = [string]$bDef.Value
        $btn.Add_Click({
            param($s, $e)
            $selectedResult.Value = [string]$s.Tag
            $dlg.Close()
        })
        $dlg.Controls.Add($btn)
        $rightX -= 10
    }

    [void]$dlg.ShowDialog($Form)
    $dlg.Dispose()
    return $selectedResult.Value
}

function Show-InputDialog([string]$Title, [string]$Prompt, [string]$DefaultValue, [bool]$IsPassword) {
    $dlg = New-Object System.Windows.Forms.Form
    $dlg.Text = $Title
    $dlg.Size = New-Object System.Drawing.Size(460, 185)
    $dlg.StartPosition = 'CenterParent'
    $dlg.FormBorderStyle = 'FixedDialog'
    $dlg.MaximizeBox = $false
    $dlg.MinimizeBox = $false
    $dlg.BackColor = $ColSurface
    $dlg.ForeColor = $ColText
    $dlg.RightToLeft = [System.Windows.Forms.RightToLeft]::Yes
    $dlg.RightToLeftLayout = $false

    $topBar = New-Object System.Windows.Forms.Panel
    $topBar.Location = New-Object System.Drawing.Point(0, 0)
    $topBar.Size = New-Object System.Drawing.Size(460, 3)
    $topBar.BackColor = $ColAccent
    $dlg.Controls.Add($topBar)

    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = $Prompt
    $lbl.Location = New-Object System.Drawing.Point(18, 18)
    $lbl.Size = New-Object System.Drawing.Size(410, 36)
    $lbl.Font = $FontSub
    $lbl.TextAlign = 'TopRight'
    $dlg.Controls.Add($lbl)

    $tb = New-Object System.Windows.Forms.TextBox
    $tb.Location = New-Object System.Drawing.Point(18, 60)
    $tb.Size = New-Object System.Drawing.Size(410, 26)
    $tb.Text = $DefaultValue
    $tb.Font = $FontMono
    $tb.BackColor = $ColConsoleBg
    $tb.ForeColor = $ColText
    $tb.BorderStyle = 'FixedSingle'
    $tb.RightToLeft = [System.Windows.Forms.RightToLeft]::No
    if ($IsPassword) { $tb.UseSystemPasswordChar = $true }
    $dlg.Controls.Add($tb)

    $ok = New-Object System.Windows.Forms.Button
    $ok.Text = 'موافق'
    $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
    $ok.Location = New-Object System.Drawing.Point(314, 104)
    $ok.Size = New-Object System.Drawing.Size(114, 32)
    $ok.FlatStyle = 'Flat'
    $ok.BackColor = $ColAccent
    $ok.ForeColor = $ColAccentTxt
    $ok.Font = $FontBtn
    $ok.FlatAppearance.BorderSize = 0
    $dlg.Controls.Add($ok)
    $dlg.AcceptButton = $ok

    $cancel = New-Object System.Windows.Forms.Button
    $cancel.Text = 'إلغاء'
    $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
    $cancel.Location = New-Object System.Drawing.Point(208, 104)
    $cancel.Size = New-Object System.Drawing.Size(96, 32)
    $cancel.FlatStyle = 'Flat'
    $cancel.BackColor = $ColRaised
    $cancel.ForeColor = $ColText
    $cancel.Font = $FontBtn
    $cancel.FlatAppearance.BorderColor = $ColBorder
    $cancel.FlatAppearance.BorderSize = 1
    $dlg.Controls.Add($cancel)
    $dlg.CancelButton = $cancel

    if ($dlg.ShowDialog($Form) -eq [System.Windows.Forms.DialogResult]::OK) {
        return $tb.Text
    }
    return $null
}

# ============================================================================
# Build Main Window (MAHARIF Welcome Studio Aesthetic)
# ============================================================================
$Form = New-Object System.Windows.Forms.Form
$Form.Text = 'محارف | MAHARIF — استوديو البناء والتنصيب الذكي لويندوز'
$Form.Size = New-Object System.Drawing.Size(900, 748)
$Form.MinimumSize = New-Object System.Drawing.Size(860, 680)
$Form.StartPosition = 'CenterScreen'
$Form.BackColor = $ColBg
$Form.ForeColor = $ColText
$Form.RightToLeft = [System.Windows.Forms.RightToLeft]::Yes
$Form.RightToLeftLayout = $false

$IconPath = Join-Path $RepoRoot 'src-tauri\icons\icon.ico'
if (Test-Path $IconPath) {
    try { $Form.Icon = New-Object System.Drawing.Icon($IconPath) } catch {}
}

# --- 1. Welcome-Grade Brand Hero Banner ---
$HeroPanel = New-Object System.Windows.Forms.Panel
$HeroPanel.Location = New-Object System.Drawing.Point(12, 10)
$HeroPanel.Size = New-Object System.Drawing.Size(860, 116)
$HeroPanel.BackColor = $ColSurface
$HeroPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($HeroPanel)

if (Test-Path $HeroBannerPath) {
    try {
        $HeroPic = New-Object System.Windows.Forms.PictureBox
        $HeroPic.Dock = 'Fill'
        $HeroPic.SizeMode = 'StretchImage'
        $HeroPic.Image = [System.Drawing.Image]::FromFile($HeroBannerPath)
        $HeroPanel.Controls.Add($HeroPic)
    } catch {}
} else {
    $FallbackTitle = New-Object System.Windows.Forms.Label
    $FallbackTitle.Text = "محارف | استوديو البناء والتنصيب الذكي (v$(Get-AppVersion))"
    $FallbackTitle.Font = $FontTitle
    $FallbackTitle.ForeColor = $ColAccent
    $FallbackTitle.Location = New-Object System.Drawing.Point(16, 42)
    $FallbackTitle.AutoSize = $true
    $HeroPanel.Controls.Add($FallbackTitle)
}

# --- 2. Live 6-Sensor Environment Diagnostic Bar ---
$StatusPanel = New-Object System.Windows.Forms.Panel
$StatusPanel.Location = New-Object System.Drawing.Point(12, 134)
$StatusPanel.Size = New-Object System.Drawing.Size(860, 42)
$StatusPanel.BackColor = $ColSurface
$StatusPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($StatusPanel)

function New-SensorLabel([int]$X, [int]$W, [string]$Text) {
    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Location = New-Object System.Drawing.Point($X, 9)
    $lbl.Size = New-Object System.Drawing.Size($W, 24)
    $lbl.Font = $FontBadge
    $lbl.ForeColor = $ColMuted
    $lbl.Text = $Text
    $lbl.TextAlign = 'MiddleCenter'
    $StatusPanel.Controls.Add($lbl)
    return $lbl
}

$StNode  = New-SensorLabel 8   138 'Node: ...'
$StRust  = New-SensorLabel 150 138 'Rust: ...'
$StMsvc  = New-SensorLabel 292 132 'C++: ...'
$StWv2   = New-SensorLabel 428 144 'WebView2: ...'
$StDisk  = New-SensorLabel 576 136 'Disk: ...'
$StKey   = New-SensorLabel 716 136 'Key: ...'

function Refresh-EnvironmentStatus {
    $hasNode = Test-CommandExists 'node'
    $hasRust = Test-CommandExists 'cargo'
    $hasMsvc = Test-MsvcInstalled
    $wv2Ver  = Get-WebView2Version
    $freeGb  = Get-FreeDiskGB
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
        $rv = (& rustc --version 2>$null | Out-String).Trim()
        if ($rv -match 'rustc\s+([0-9]+\.[0-9]+\.[0-9]+)') {
            $StRust.Text = "[OK] Rust $($Matches[1])"
        } else {
            $StRust.Text = '[OK] Rust Cargo'
        }
        $StRust.ForeColor = $ColOk
    } else {
        $StRust.Text = '[X] Rust'
        $StRust.ForeColor = $ColErr
    }

    if ($hasMsvc) {
        $StMsvc.Text = '[OK] C++ MSVC'
        $StMsvc.ForeColor = $ColOk
    } else {
        $StMsvc.Text = '[X] C++ MSVC'
        $StMsvc.ForeColor = $ColErr
    }

    if (-not [string]::IsNullOrWhiteSpace($wv2Ver)) {
        $StWv2.Text = '[OK] WebView2'
        $StWv2.ForeColor = $ColOk
    } else {
        $StWv2.Text = '[!] WebView2 Auto'
        $StWv2.ForeColor = $ColWarn
    }

    if ($freeGb -lt 0) {
        $StDisk.Text = 'Disk: N/A'
        $StDisk.ForeColor = $ColMuted
    } elseif ($freeGb -lt 1.5) {
        $StDisk.Text = "[X] Free ${freeGb}GB"
        $StDisk.ForeColor = $ColErr
    } elseif ($freeGb -lt 3.0) {
        $StDisk.Text = "[!] Free ${freeGb}GB"
        $StDisk.ForeColor = $ColWarn
    } else {
        $StDisk.Text = "[OK] Free ${freeGb}GB"
        $StDisk.ForeColor = $ColOk
    }

    if ($hasKey) {
        $StKey.Text = '[OK] Key Signed'
        $StKey.ForeColor = $ColOk
    } else {
        $StKey.Text = '[!] Local Mode'
        $StKey.ForeColor = $ColWarn
    }
}

# --- 3. Live 4-Stage Visual Pipeline Tracker (RTL Order: Right -> Left) ---
$TrackerPanel = New-Object System.Windows.Forms.Panel
$TrackerPanel.Location = New-Object System.Drawing.Point(12, 184)
$TrackerPanel.Size = New-Object System.Drawing.Size(860, 62)
$TrackerPanel.BackColor = $ColBg
$TrackerPanel.Anchor = 'Top, Left, Right'
$Form.Controls.Add($TrackerPanel)

$script:StageCards = @{}
function New-StageCard([string]$Id, [int]$X, [string]$TitleAr) {
    $card = New-Object System.Windows.Forms.Panel
    $card.Location = New-Object System.Drawing.Point($X, 0)
    $card.Size = New-Object System.Drawing.Size(207, 60)
    $card.BackColor = $ColSurface

    $bar = New-Object System.Windows.Forms.Panel
    $bar.Location = New-Object System.Drawing.Point(0, 0)
    $bar.Size = New-Object System.Drawing.Size(207, 3)
    $bar.BackColor = $ColBorder
    $card.Controls.Add($bar)

    $tLbl = New-Object System.Windows.Forms.Label
    $tLbl.Text = $TitleAr
    $tLbl.Font = $FontStageTitle
    $tLbl.ForeColor = $ColText
    $tLbl.Location = New-Object System.Drawing.Point(8, 10)
    $tLbl.Size = New-Object System.Drawing.Size(191, 22)
    $tLbl.TextAlign = 'MiddleRight'
    $card.Controls.Add($tLbl)

    $sLbl = New-Object System.Windows.Forms.Label
    $sLbl.Text = 'بانتظار البدء'
    $sLbl.Font = $FontStageState
    $sLbl.ForeColor = $ColMuted
    $sLbl.Location = New-Object System.Drawing.Point(8, 34)
    $sLbl.Size = New-Object System.Drawing.Size(191, 18)
    $sLbl.TextAlign = 'MiddleRight'
    $card.Controls.Add($sLbl)

    $TrackerPanel.Controls.Add($card)
    $script:StageCards[$Id] = @{ Panel = $card; Bar = $bar; Title = $tLbl; State = $sLbl }
}

# RTL visual order: Stage 1 on the far right -> Stage 4 on the far left
New-StageCard 'env'   653 '1. فحص البيئة والمساحة'
New-StageCard 'deps'  436 '2. الحزم ومترجم Rust'
New-StageCard 'lint'  219 '3. التحقق من الكود'
New-StageCard 'build' 2   '4. بناء وتغليف .EXE'

function Set-StageCardState([string]$Id, [string]$State, [string]$SubText = '') {
    if (-not $script:StageCards.ContainsKey($Id)) { return }
    $c = $script:StageCards[$Id]
    switch ($State) {
        'idle' {
            $c.Panel.BackColor = $ColSurface
            $c.Bar.BackColor   = $ColBorder
            $c.State.ForeColor = $ColMuted
            $c.State.Text      = if ($SubText) { $SubText } else { 'بانتظار البدء' }
        }
        'running' {
            $c.Panel.BackColor = $ColAccentDark
            $c.Bar.BackColor   = $ColAccent
            $c.State.ForeColor = $ColAccentSoft
            $c.State.Text      = if ($SubText) { $SubText } else { 'جارٍ التنفيذ...' }
        }
        'autofixed' {
            $c.Panel.BackColor = $ColWarnBg
            $c.Bar.BackColor   = $ColWarn
            $c.State.ForeColor = $ColWarn
            $c.State.Text      = if ($SubText) { $SubText } else { 'تم الإصلاح تلقائياً ✓' }
        }
        'done' {
            $c.Panel.BackColor = $ColAccentDark
            $c.Bar.BackColor   = $ColAccent
            $c.State.ForeColor = $ColOk
            $c.State.Text      = if ($SubText) { $SubText } else { 'مكتمل بنجاح ✓' }
        }
        'error' {
            $c.Panel.BackColor = $ColErrBg
            $c.Bar.BackColor   = $ColErr
            $c.State.ForeColor = $ColErr
            $c.State.Text      = if ($SubText) { $SubText } else { 'تم رصد خطأ ✕' }
        }
    }
}

function Reset-AllStageCards {
    foreach ($k in @('env', 'deps', 'lint', 'build')) { Set-StageCardState $k 'idle' }
}

# --- 4. Action Control Grid ---
$ActionsPanel = New-Object System.Windows.Forms.Panel
$ActionsPanel.Location = New-Object System.Drawing.Point(12, 254)
$ActionsPanel.Size = New-Object System.Drawing.Size(860, 146)
$ActionsPanel.BackColor = $ColSurface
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

# Primary 1-Click Build Button
$BtnBuildExe = New-StudioButton 14 12 832 46 'بناء مثبّت محارف الذكي MAHARIF.exe (مع كشف وإصلاح الأخطاء تلقائياً)' $true
$BtnBuildExe.Anchor = 'Top, Left, Right'

# Row 2: Setup, Doctor, Preview, Key, Publish
$BtnSetup    = New-StudioButton 684 68 162 32 '1. تجهيز البيئة' $false
$BtnDoctor   = New-StudioButton 516 68 162 32 'فحص وإصلاح ذكي' $false
$BtnDev      = New-StudioButton 348 68 162 32 'معاينة نافذة ويندوز' $false
$BtnGenKey   = New-StudioButton 180 68 162 32 '2. مفتاح التحديثات' $false
$BtnPublish  = New-StudioButton 14  68 160 32 '3. نشر GitHub' $false

# Row 3: Output, Reports, Copy Log, Refresh, Stop
$BtnOpenOut  = New-StudioButton 684 108 162 28 'فتح مجلد EXE' $false
$BtnOpenLogs = New-StudioButton 516 108 162 28 'فتح تقارير التشخيص' $false
$BtnCopyLog  = New-StudioButton 348 108 162 28 'نسخ سجل البناء' $false
$BtnRefresh  = New-StudioButton 180 108 162 28 'تحديث الحالة' $false
$BtnStop     = New-StudioButton 14  108 160 28 'إيقاف العملية' $false
$BtnStop.ForeColor = $ColErr
$BtnStop.Enabled = $false

$ActionButtons = @($BtnBuildExe, $BtnSetup, $BtnDoctor, $BtnDev, $BtnGenKey, $BtnPublish)

# --- 5. Progress Banner & Live Console ---
$LblProgress = New-Object System.Windows.Forms.Label
$LblProgress.Location = New-Object System.Drawing.Point(12, 408)
$LblProgress.Size = New-Object System.Drawing.Size(860, 22)
$LblProgress.Font = $FontSub
$LblProgress.ForeColor = $ColAccentSoft
$LblProgress.TextAlign = 'MiddleRight'
$LblProgress.Text = 'جاهز. اضغط على الزر الأخضر لبناء مثبّت محارف تلقائياً مع التتبع الذكي وتوليد التقرير النصي.'
$LblProgress.Anchor = 'Top, Left, Right'
$Form.Controls.Add($LblProgress)

$ProgressBar = New-Object System.Windows.Forms.ProgressBar
$ProgressBar.Location = New-Object System.Drawing.Point(12, 434)
$ProgressBar.Size = New-Object System.Drawing.Size(860, 8)
$ProgressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Continuous
$ProgressBar.Anchor = 'Top, Left, Right'
$Form.Controls.Add($ProgressBar)

$LogBox = New-Object System.Windows.Forms.TextBox
$LogBox.Location = New-Object System.Drawing.Point(12, 448)
$LogBox.Size = New-Object System.Drawing.Size(860, 250)
$LogBox.Multiline = $true
$LogBox.ReadOnly = $true
$LogBox.ScrollBars = 'Vertical'
$LogBox.BackColor = $ColConsoleBg
$LogBox.ForeColor = [System.Drawing.Color]::FromArgb(212, 222, 234)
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
        $ProgressBar.MarqueeAnimationSpeed = 26
    } else {
        $ProgressBar.Style = [System.Windows.Forms.ProgressBarStyle]::Continuous
        $ProgressBar.Value = 0
    }
}

# ============================================================================
# Structured Diagnostic Text Report Generator
# ============================================================================
function Save-DiagnosticReport {
    param(
        [string]$Outcome,
        [string]$DiagnosisCode = 'NONE',
        [string]$DiagnosisSummary = '',
        [string]$RecommendedAction = ''
    )

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $reportPath = Join-Path $LogsDir "maharif-report-$stamp.txt"
    $rawLog = ''
    if (Test-Path $script:StepLogFile) {
        try { $rawLog = Get-Content -Path $script:StepLogFile -Raw -Encoding UTF8 } catch {}
    }

    $sb = New-Object System.Text.StringBuilder
    [void]$sb.AppendLine('============================================================================')
    [void]$sb.AppendLine('  MAHARIF WINDOWS BUILD & INSTALL DIAGNOSTIC REPORT')
    [void]$sb.AppendLine('============================================================================')
    [void]$sb.AppendLine("Generated At   : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    [void]$sb.AppendLine("Outcome        : $Outcome")
    [void]$sb.AppendLine("Diagnosis Code : $DiagnosisCode")
    if ($DiagnosisSummary)  { [void]$sb.AppendLine("Summary        : $DiagnosisSummary") }
    if ($RecommendedAction) { [void]$sb.AppendLine("Recommended    : $RecommendedAction") }
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('--- ENVIRONMENT SNAPSHOT ---')
    [void]$sb.AppendLine((Get-EnvironmentSnapshotText))
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('--- AUTO-FIXES APPLIED DURING SESSION ---')
    if ($script:AutoFixesApplied.Count -eq 0) {
        [void]$sb.AppendLine('  (None needed)')
    } else {
        foreach ($af in $script:AutoFixesApplied) { [void]$sb.AppendLine("  - $af") }
    }
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('--- PIPELINE STEPS EXECUTED ---')
    foreach ($h in $script:SessionHistory) {
        [void]$sb.AppendLine("  [$($h.Status)] $($h.Title) (exit=$($h.ExitCode), duration=$($h.DurationSec)s)")
    }
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('--- FULL BUILD OUTPUT LOG ---')
    [void]$sb.AppendLine($rawLog)

    try {
        $utf8Bom = New-Object System.Text.UTF8Encoding($true)
        [System.IO.File]::WriteAllText($reportPath, $sb.ToString(), $utf8Bom)
        $script:LastReportFile = $reportPath
        Append-Log "[REPORT] Saved full diagnostic report: $reportPath"
    } catch {
        Append-Log "[WARN] Could not save report file: $($_.Exception.Message)"
    }
    return $reportPath
}

# ============================================================================
# Intelligent Error Diagnosis & Self-Healing Classification Engine
# ============================================================================
function Analyze-BuildFailure([string]$LogText, [string]$StepTitle) {
    if ($LogText -match 'is not supported by the following package|requires rustc\s+[0-9]+\.[0-9]+') {
        return @{
            Code       = 'RUST_MSRV'
            AutoFix    = $true
            Headline   = 'إصدار مترجم Rust أقدم من إحدى المكتبات الحديثة'
            Summary    = 'أحد مكونات Tauri/Cargo يطلب إصدار rustc أحدث من المثبت حالياً.'
            FixLabel   = 'تحديث Rust تلقائياً ومسح Cargo.lock ثم إعادة البناء'
            FixSteps   = @(
                @{ Stage = 'deps'; Title = '[إصلاح تلقائي] تحديث Rust (rustup update stable)...'; Cmd = 'where rustup >nul 2>&1 && rustup update stable || ver >nul' },
                @{ Stage = 'deps'; Title = '[إصلاح تلقائي] تنظيف src-tauri\Cargo.lock القديم...'; Cmd = 'if exist "src-tauri\Cargo.lock" del /f /q "src-tauri\Cargo.lock"' }
            )
        }
    }

    if ($LogText -match 'ERESOLVE could not resolve|Conflicting peer dependency') {
        return @{
            Code       = 'NPM_ERESOLVE'
            AutoFix    = $true
            Headline   = 'تعارض في تبعيات الحزم (npm ERESOLVE)'
            Summary    = 'تم اكتشاف تعارض في إصدارات peer dependencies أثناء npm install.'
            FixLabel   = 'تثبيت الحزم بوضع --legacy-peer-deps وإعادة المحاولة'
            FixSteps   = @(
                @{ Stage = 'deps'; Title = '[إصلاح تلقائي] إعادة تثبيت الحزم بوضع التوافق (npm install --legacy-peer-deps)...'; Cmd = 'npm install --legacy-peer-deps' }
            )
        }
    }

    if ($LogText -match 'Access is denied|os error 5|os error 32|LNK1104|being used by another process') {
        return @{
            Code       = 'FILE_LOCK'
            AutoFix    = $true
            Headline   = 'ملف قيد الاستخدام أو مقفول من نظام التشغيل'
            Summary    = 'تطبيق محارف أو عملية سابقة ما زالت تعمل وتمنع الكتابة على ملف .exe.'
            FixLabel   = 'إغلاق أي نسخة مفتوحة من محارف وإعادة البناء تلقائياً'
            FixSteps   = @(
                @{ Stage = 'env'; Title = '[إصلاح تلقائي] إغلاق أي نسخة مفتوحة من محارف وتحرير الملفات...'; Cmd = 'taskkill /F /T /IM maharif-studio.exe >nul 2>&1 & taskkill /F /T /IM makensis.exe >nul 2>&1 & ping -n 3 127.0.0.1 >nul' }
            )
        }
    }

    if ($LogText -match 'failed to parse lock file|checksum for .* changed|failed to select a version for') {
        return @{
            Code       = 'CARGO_LOCK_CORRUPT'
            AutoFix    = $true
            Headline   = 'ملف Cargo.lock غير متوافق أو تالف'
            Summary    = 'فشل Cargo في قراءة ملف قفل التبعيات القديم.'
            FixLabel   = 'إزالة Cargo.lock وإعادة حل التبعيات تلقائياً'
            FixSteps   = @(
                @{ Stage = 'deps'; Title = '[إصلاح تلقائي] حذف Cargo.lock وإعادة حل تبعيات Rust...'; Cmd = 'if exist "src-tauri\Cargo.lock" del /f /q "src-tauri\Cargo.lock"' }
            )
        }
    }

    if ($LogText -match 'failed to download|timed out|ECONNRESET|connection reset|error sending request for url') {
        return @{
            Code       = 'NETWORK_DOWNLOAD'
            AutoFix    = $true
            Headline   = 'انقطاع مؤقت في الاتصال أثناء تحميل أدوات البناء'
            Summary    = 'فشل تحميل إحدى حزم crates.io أو أدوات NSIS من الإنترنت.'
            FixLabel   = 'تنظيف ملفات التحميل الناقصة وإعادة المحاولة تلقائياً'
            FixSteps   = @(
                @{ Stage = 'deps'; Title = '[إصلاح تلقائي] تنظيف كاش أدوات التغليف الناقصة...'; Cmd = 'if exist "%LOCALAPPDATA%\tauri\NSIS" rmdir /s /q "%LOCALAPPDATA%\tauri\NSIS" & ver >nul' }
            )
        }
    }

    if ($LogText -match 'linker `link\.exe` not found|VCTools|cl\.exe|msvc') {
        return @{
            Code       = 'MSVC_MISSING'
            AutoFix    = $false
            Headline   = 'أدوات Visual Studio C++ Build Tools ناقصة'
            Summary    = 'يحتاج Rust على ويندوز إلى الرابط البرمجي link.exe من أدوات C++ لبناء التطبيق.'
            ChoiceAction = 'install_msvc'
            ChoiceLabel  = 'تثبيت C++ Build Tools تلقائياً'
        }
    }

    if ($LogText -match 'TAURI_SIGNING_PRIVATE_KEY|failed to decrypt|minisign|invalid signature|pubkey') {
        return @{
            Code       = 'SIGNING_KEY_ERROR'
            AutoFix    = $false
            Headline   = 'خطأ في مفتاح توقيع التحديثات أو كلمة السر'
            Summary    = 'تعذر التوقيع الرقمي بالمفتاح السري الحالي أو كلمة السر غير مطابقة.'
            ChoiceAction = 'build_unsigned'
            ChoiceLabel  = 'بناء محلي بدون توقيع الآن'
        }
    }

    if ($LogText -match 'No space left|os error 112|not enough space|There is not enough space') {
        return @{
            Code       = 'DISK_FULL'
            AutoFix    = $false
            Headline   = 'المساحة الحرة على القرص غير كافية'
            Summary    = 'امتلاء القرص أثناء تجميع ملفات Rust. يمكن تنظيف مجلد target لتحرير عدة جيجابايت.'
            ChoiceAction = 'cargo_clean_retry'
            ChoiceLabel  = 'تنظيف كاش Cargo وإعادة البناء'
        }
    }

    if ($LogText -match 'error TS[0-9]+:') {
        return @{
            Code       = 'TYPESCRIPT_LINT'
            AutoFix    = $false
            Headline   = 'تم رصد خطأ TypeScript أثناء فحص الكود'
            Summary    = 'أوقف الفحص عملية البناء لحماية جودة النسخة. افتح التقرير النصي لمعرفة رقم السطر بدقة.'
            ChoiceAction = 'open_report'
            ChoiceLabel  = 'فتح التقرير النصي'
        }
    }

    if ($LogText -match 'makensis|Error in script|NSIS') {
        return @{
            Code       = 'NSIS_MAKENSIS'
            AutoFix    = $false
            Headline   = 'خطأ أثناء تغليف مثبّت ويندوز NSIS'
            Summary    = 'فشل مُجمّع NSIS في بناء ملف التنصيب. يمكنك تنظيف كاش NSIS وإعادة المحاولة.'
            ChoiceAction = 'clean_nsis_retry'
            ChoiceLabel  = 'تنظيف كاش NSIS وإعادة المحاولة'
        }
    }

    return @{
        Code       = 'UNKNOWN'
        AutoFix    = $false
        Headline   = 'توقفت عملية البناء بسبب خطأ غير متوقع'
        Summary    = "فشلت الخطوة: $StepTitle. تم حفظ التقرير الكامل لتشخيص السبب بدقة."
        ChoiceAction = 'open_report'
        ChoiceLabel  = 'فتح التقرير النصي'
    }
}

# ============================================================================
# Crash-Proof UI-Thread Log File Tailer & Step Queue Runner
# ============================================================================
function Read-PendingStepLog {
    if (-not (Test-Path $script:StepLogFile)) { return }
    $fs = $null
    try {
        $fs = New-Object System.IO.FileStream(
            $script:StepLogFile,
            [System.IO.FileMode]::Open,
            [System.IO.FileAccess]::Read,
            [System.IO.FileShare]::ReadWrite
        )
        if ($fs.Length -le $script:LogReadPos) { return }
        $null = $fs.Seek($script:LogReadPos, [System.IO.SeekOrigin]::Begin)
        $toRead = [int]([Math]::Min(65536, ($fs.Length - $script:LogReadPos)))
        $buf = New-Object byte[] $toRead
        $read = $fs.Read($buf, 0, $toRead)
        if ($read -gt 0) {
            $script:LogReadPos += $read
            $chunk = [System.Text.Encoding]::UTF8.GetString($buf, 0, $read)
            $chunk = [regex]::Replace($chunk, '\x1B\[[0-9;?]*[A-Za-z]', '')
            $chunk = $chunk.Replace("`r`n", "`n").Replace("`r", "`n").Replace("`n", "`r`n")
            if (-not $Form.IsDisposed) {
                $LogBox.AppendText($chunk)
                $LogBox.SelectionStart = $LogBox.TextLength
                $LogBox.ScrollToCaret()
            }
        }
    } catch {
    } finally {
        if ($null -ne $fs) { $fs.Dispose() }
    }
}

$PollTimer = New-Object System.Windows.Forms.Timer
$PollTimer.Interval = 200
$PollTimer.Add_Tick({
    Read-PendingStepLog

    if ($null -ne $script:CurrentProc -and $script:CurrentProc.HasExited) {
        $exitCode = $script:CurrentProc.ExitCode
        $script:CurrentProc.Dispose()
        $script:CurrentProc = $null

        for ($i = 0; $i -lt 8; $i++) { Read-PendingStepLog }

        $dur = [math]::Round(((Get-Date) - $script:CurrentStepStart).TotalSeconds, 1)
        $stTitle = if ($script:CurrentStep) { [string]$script:CurrentStep.Title } else { 'Step' }
        $stStage = if ($script:CurrentStep -and $script:CurrentStep.Stage) { [string]$script:CurrentStep.Stage } else { '' }

        if ($exitCode -ne 0) {
            [void]$script:SessionHistory.Add(@{ Title = $stTitle; Status = 'FAILED'; ExitCode = $exitCode; DurationSec = $dur })
            if ($stStage) { Set-StageCardState $stStage 'error' "فشل (كود $exitCode)" }

            $PollTimer.Stop()
            $rawLog = ''
            if (Test-Path $script:StepLogFile) {
                try { $rawLog = Get-Content -Path $script:StepLogFile -Raw -Encoding UTF8 } catch {}
            }

            $diag = Analyze-BuildFailure $rawLog $stTitle
            Append-Log "------------------------------------------------------------"
            Append-Log "[DIAGNOSIS] Code=$($diag.Code) | $($diag.Headline)"

            # AUTOMATIC SELF-HEALING LOOP (Up to MaxAutoHealRetries)
            if ($diag.AutoFix -and ($script:AutoHealAttempts -lt $script:MaxAutoHealRetries) -and ($script:LastPipelineMode -eq 'build_exe')) {
                $script:AutoHealAttempts++
                $fixDesc = "Attempt $($script:AutoHealAttempts): [$($diag.Code)] $($diag.FixLabel)"
                [void]$script:AutoFixesApplied.Add($fixDesc)
                Append-Log "[AUTO-HEAL] $($diag.FixLabel) (محاولة #$($script:AutoHealAttempts))..."
                if ($stStage) { Set-StageCardState $stStage 'autofixed' 'جارٍ الإصلاح التلقائي...' }

                $savedOnComplete = $script:OnQueueComplete
                $remainingSteps = @()
                # Re-run the failed step plus everything remaining in queue
                $remainingSteps += $script:CurrentStep
                while ($script:StepQueue.Count -gt 0) {
                    $remainingSteps += $script:StepQueue.Dequeue()
                }
                $script:StepQueue.Clear()
                foreach ($fx in $diag.FixSteps) { $script:StepQueue.Enqueue($fx) }
                foreach ($rem in $remainingSteps) { $script:StepQueue.Enqueue($rem) }
                $script:OnQueueComplete = $savedOnComplete
                $LblProgress.ForeColor = $ColWarn
                $LblProgress.Text = "تم اكتشاف المشكلة ($($diag.Code)) — جارٍ الإصلاح التلقائي وإعادة المحاولة..."
                Start-NextQueuedStep
                return
            }

            # Otherwise save full diagnostic report & present Smart Choice Studio Dialog!
            $script:StepQueue.Clear()
            $script:OnQueueComplete = $null
            $reportFile = Save-DiagnosticReport -Outcome "FAILED (exit code $exitCode)" -DiagnosisCode $diag.Code -DiagnosisSummary $diag.Summary -RecommendedAction $diag.ChoiceLabel
            Set-BusyState $false "توقفت العملية: $($diag.Headline)"
            $LblProgress.ForeColor = $ColErr
            Refresh-EnvironmentStatus

            $tailLines = ($rawLog -split "`r?`n" | Select-Object -Last 14) -join "`r`n"
            $dialogButtons = @()
            if ($diag.ChoiceAction -and $diag.ChoiceAction -ne 'open_report') {
                $dialogButtons += @{ Label = $diag.ChoiceLabel; Value = $diag.ChoiceAction; Primary = $true; Width = 195 }
            }
            $dialogButtons += @{ Label = 'فتح التقرير النصي'; Value = 'open_report'; Primary = ($dialogButtons.Count -eq 0); Width = 150 }
            $dialogButtons += @{ Label = 'إغلاق'; Value = 'close'; Primary = $false; Width = 96 }

            $choice = Show-StudioDialog `
                -Title 'تشخيص ذكي — محارف' `
                -Headline $diag.Headline `
                -Body "$($diag.Summary)`n`nتم حفظ التقرير التشخيصي الكامل تلقائياً في:`n$reportFile" `
                -Tone 'error' `
                -DetailBoxText $tailLines `
                -Buttons $dialogButtons

            switch ($choice) {
                'open_report' {
                    if (Test-Path $reportFile) { Start-Process 'notepad.exe' $reportFile }
                }
                'install_msvc' {
                    Run-StepPipeline -Mode 'setup' -Steps @(
                        @{ Stage = 'env'; Title = 'تثبيت Visual Studio 2022 C++ Build Tools عبر winget...'; Cmd = 'winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" --accept-package-agreements --accept-source-agreements' }
                    ) -OnComplete {
                        Show-StudioDialog -Title 'اكتمل التثبيت' -Headline 'تم تثبيت أدوات C++ بنجاح' -Body 'أغلق أداة البناء ثم أعد فتح MAHARIF-Builder.bat واضغط الزر الأخضر لإكمال البناء.' -Tone 'success' | Out-Null
                    }
                }
                'build_unsigned' {
                    Start-BuildExeFlow -ForceUnsigned $true
                }
                'cargo_clean_retry' {
                    Run-StepPipeline -Mode 'clean_retry' -Steps @(
                        @{ Stage = 'env'; Title = 'تنظيف كاش Cargo لتحرير المساحة...'; Cmd = 'cargo clean --manifest-path src-tauri\Cargo.toml' }
                    ) -OnComplete {
                        Start-BuildExeFlow -ForceUnsigned (-not $script:LastBuildSigned)
                    }
                }
                'clean_nsis_retry' {
                    Run-StepPipeline -Mode 'clean_nsis' -Steps @(
                        @{ Stage = 'env'; Title = 'تنظيف كاش NSIS المحلي...'; Cmd = 'if exist "%LOCALAPPDATA%\tauri\NSIS" rmdir /s /q "%LOCALAPPDATA%\tauri\NSIS" & ver >nul' }
                    ) -OnComplete {
                        Start-BuildExeFlow -ForceUnsigned (-not $script:LastBuildSigned)
                    }
                }
            }
            return
        }

        # Step succeeded
        [void]$script:SessionHistory.Add(@{ Title = $stTitle; Status = 'OK'; ExitCode = 0; DurationSec = $dur })
        if ($stStage) {
            # Mark stage done if no more queued steps share this same stage
            $moreSameStage = $false
            foreach ($q in $script:StepQueue) {
                if ($q.Stage -eq $stStage) { $moreSameStage = $true; break }
            }
            if (-not $moreSameStage) {
                $doneTag = if ($script:AutoFixesApplied.Count -gt 0 -and $stStage -eq 'deps') { "مكتمل (مع إصلاح تلقائي) ✓" } else { "مكتمل (${dur}ث) ✓" }
                Set-StageCardState $stStage 'done' $doneTag
            }
        }

        if ($script:StepQueue.Count -gt 0) {
            Start-NextQueuedStep
        } else {
            $PollTimer.Stop()
            $cb = $script:OnQueueComplete
            $script:OnQueueComplete = $null
            Set-BusyState $false 'اكتملت جميع المراحل بنجاح!'
            $LblProgress.ForeColor = $ColOk
            Refresh-EnvironmentStatus
            if ($null -ne $cb) { & $cb }
        }
    }
})

function Start-NextQueuedStep {
    if ($script:StepQueue.Count -eq 0) { return }
    $step = $script:StepQueue.Dequeue()
    $script:CurrentStep = $step
    $script:CurrentStepStart = Get-Date

    if ($step.Stage) { Set-StageCardState $step.Stage 'running' 'جارٍ التنفيذ...' }
    $LblProgress.ForeColor = $ColAccentSoft
    $LblProgress.Text = $step.Title
    Append-Log ""
    Append-Log "=== $($step.Title) ==="

    $rawCmd = [string]$step.Cmd
    Append-Log "> $rawCmd"

    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = 'cmd.exe'
        $psi.Arguments = "/d /s /c `"chcp 65001 >nul && ($rawCmd) >> `"$($script:StepLogFile)`" 2>&1`""
        $psi.WorkingDirectory = $RepoRoot
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true

        if ($step.Env) {
            foreach ($k in $step.Env.Keys) {
                $psi.EnvironmentVariables[$k] = [string]$step.Env[$k]
            }
        }

        $proc = New-Object System.Diagnostics.Process
        $proc.StartInfo = $psi
        $null = $proc.Start()
        $script:CurrentProc = $proc
        $PollTimer.Start()
    } catch {
        $script:StepQueue.Clear()
        $script:OnQueueComplete = $null
        $PollTimer.Stop()
        if ($step.Stage) { Set-StageCardState $step.Stage 'error' 'تعذر التشغيل' }
        Append-Log "[ERROR] Failed to start command: $($_.Exception.Message)"
        Set-BusyState $false 'تعذر بدء الأمر. راجع السجل أدناه.'
        $LblProgress.ForeColor = $ColErr
    }
}

function Run-StepPipeline {
    param(
        [string]$Mode,
        [array]$Steps,
        [scriptblock]$OnComplete
    )
    if ($script:IsBusy) { return }
    $script:LastPipelineMode = $Mode
    $script:SessionStart = Get-Date
    $script:SessionHistory.Clear()
    $script:AutoFixesApplied.Clear()
    $script:AutoHealAttempts = 0
    $LogBox.Clear()
    $script:LogReadPos = [long]0
    try {
        [System.IO.File]::WriteAllText($script:StepLogFile, '', (New-Object System.Text.UTF8Encoding($false)))
    } catch {}
    $script:StepQueue.Clear()
    foreach ($s in $Steps) { $script:StepQueue.Enqueue($s) }
    $script:OnQueueComplete = $OnComplete
    Set-BusyState $true 'جارٍ تنفيذ خطوات البناء...'
    Start-NextQueuedStep
}

# ============================================================================
# Core 1-Click Build Flow (With Proactive Pre-Flight Guard & Verification)
# ============================================================================
function Start-BuildExeFlow([bool]$ForceUnsigned = $false) {
    if (-not (Test-CommandExists 'node') -or -not (Test-CommandExists 'cargo')) {
        $ans = Show-StudioDialog `
            -Title 'أدوات ناقصة' `
            -Headline 'يجب تجهيز بيئة التطوير أولاً' `
            -Body 'لم يتم العثور على Node.js أو Rust Cargo على جهازك. هل تريد تشغيل "تجهيز البيئة" تلقائياً الآن؟' `
            -Tone 'warn' `
            -Buttons @(
                @{ Label = 'تثبيت الأدوات تلقائياً'; Value = 'setup'; Primary = $true; Width = 175 },
                @{ Label = 'إلغاء'; Value = 'cancel'; Primary = $false; Width = 96 }
            )
        if ($ans -eq 'setup') { $BtnSetup.PerformClick() }
        return
    }

    Reset-AllStageCards

    # Proactive Pre-Flight Check 1: Disk Space Guard
    $freeGb = Get-FreeDiskGB
    if ($freeGb -ge 0 -and $freeGb -lt 2.5) {
        $diskChoice = Show-StudioDialog `
            -Title 'تنبيه مساحة القرص' `
            -Headline "المساحة الحرة منخفضة (${freeGb} GB فقط)" `
            -Body 'بناء تطبيقات Rust/Tauri يحتاج عادةً 2.5 GB على الأقل. يمكنك تنظيف ملفات البناء القديمة (cargo clean) أو المتابعة مباشرة.' `
            -Tone 'warn' `
            -Buttons @(
                @{ Label = 'تنظيف الكاش والمتابعة'; Value = 'clean'; Primary = $true; Width = 175 },
                @{ Label = 'متابعة رغم ذلك'; Value = 'continue'; Primary = $false; Width = 136 },
                @{ Label = 'إلغاء'; Value = 'cancel'; Primary = $false; Width = 86 }
            )
        if ($diskChoice -eq 'cancel') { return }
        if ($diskChoice -eq 'clean') {
            Run-StepPipeline -Mode 'clean_then_build' -Steps @(
                @{ Stage = 'env'; Title = 'تنظيف كاش Cargo لتحرير مساحة القرص...'; Cmd = 'cargo clean --manifest-path src-tauri\Cargo.toml' }
            ) -OnComplete {
                Start-BuildExeFlow -ForceUnsigned $ForceUnsigned
            }
            return
        }
    }

    # Proactive Pre-Flight Check 2: Close running MAHARIF instance if open
    $running = Get-Process -Name 'maharif-studio' -ErrorAction SilentlyContinue
    if ($running) {
        try {
            $running | Stop-Process -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 700
            [void]$script:AutoFixesApplied.Add('Proactive: Closed running maharif-studio.exe to avoid linker file lock')
        } catch {}
    }

    # Signing mode choice
    $tauriCmd = 'npx --yes @tauri-apps/cli@2 build --bundles nsis --config windows-build/tauri.local-unsigned.json'
    $envMap = $null
    $script:LastBuildSigned = $false

    if ((-not $ForceUnsigned) -and (Test-SigningConfigured) -and (Test-Path $KeyPath)) {
        $signChoice = Show-StudioDialog `
            -Title 'توقيع التحديثات الرقمي' `
            -Headline 'تم العثور على مفتاح التحديثات السري' `
            -Body 'هل تريد توقيع هذا البناء المحلي بمفتاح التحديثات (يتطلب كلمة السر)، أم بناء مثبّت محلي سريع بدون توقيع؟' `
            -Tone 'info' `
            -Buttons @(
                @{ Label = 'بناء سريع بدون توقيع'; Value = 'unsigned'; Primary = $true; Width = 172 },
                @{ Label = 'توقيع بالمفتاح السري'; Value = 'signed'; Primary = $false; Width = 166 },
                @{ Label = 'إلغاء'; Value = 'cancel'; Primary = $false; Width = 86 }
            )
        if ($signChoice -eq 'cancel') { return }
        if ($signChoice -eq 'signed') {
            $pw = Show-InputDialog 'كلمة سر المفتاح' 'أدخل كلمة سر مفتاح التوقيع (اتركها فارغة إذا لم تضع كلمة سر):' '' $true
            if ($null -eq $pw) { return }
            $tauriCmd = 'npx --yes @tauri-apps/cli@2 build --bundles nsis'
            $script:LastBuildSigned = $true
            $script:LastBuildKeyPw = $pw
            $envMap = @{
                'TAURI_SIGNING_PRIVATE_KEY_PATH'     = $KeyPath
                'TAURI_SIGNING_PRIVATE_KEY_PASSWORD' = $pw
            }
        }
    }

    $steps = @()
    $steps += @{ Stage = 'env';  Title = '[1/4] فحص بيئة البناء وتحرير أي عمليات عالقة...'; Cmd = 'node -v && rustc --version && cargo --version' }
    if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
        $steps += @{ Stage = 'deps'; Title = '[2/4] تثبيت حزم المشروع (npm install)...'; Cmd = 'npm install' }
    }
    $steps += @{ Stage = 'deps'; Title = '[2/4] التأكد من حداثة مترجم Rust (rustup update stable)...'; Cmd = 'where rustup >nul 2>&1 && rustup update stable || ver >nul' }
    $steps += @{ Stage = 'lint'; Title = '[3/4] فحص سلامة كود TypeScript (npm run lint)...'; Cmd = 'npm run lint' }
    $steps += @{
        Stage = 'build'
        Title = '[4/4] بناء واجهة محارف وتغليف مثبّت ويندوز (.exe) — البناء الأول يستغرق 5-10 دقائق...'
        Cmd   = $tauriCmd
        Env   = $envMap
    }

    Run-StepPipeline -Mode 'build_exe' -Steps $steps -OnComplete {
        $nsisDir = Join-Path $RepoRoot 'src-tauri\target\release\bundle\nsis'
        if (-not (Test-Path $ReleaseOutDir)) { New-Item -ItemType Directory -Path $ReleaseOutDir -Force | Out-Null }
        $exes = Get-ChildItem -Path $nsisDir -Filter '*.exe' -ErrorAction SilentlyContinue

        if ($exes) {
            $primaryExe = ''
            $copiedNames = @()
            foreach ($f in $exes) {
                $dest = Join-Path $ReleaseOutDir $f.Name
                Copy-Item -Path $f.FullName -Destination $dest -Force
                $sizeMb = [math]::Round(($f.Length / 1MB), 2)
                Append-Log "[OK] Installer ready: $dest ($sizeMb MB)"
                $copiedNames += "$($f.Name)  ($sizeMb MB)"
                if (-not $primaryExe) { $primaryExe = $dest }
            }
            Get-ChildItem -Path $nsisDir -Filter '*.sig' -ErrorAction SilentlyContinue | ForEach-Object {
                Copy-Item -Path $_.FullName -Destination $ReleaseOutDir -Force
            }

            $totalSec = [math]::Round(((Get-Date) - $script:SessionStart).TotalSeconds, 0)
            $reportPath = Save-DiagnosticReport -Outcome "SUCCESS (${totalSec}s)" -DiagnosisCode 'OK' -DiagnosisSummary ("Built: " + ($copiedNames -join ', '))

            $detailSummary = "الملفات الجاهزة في release-output:`r`n" + ($copiedNames -join "`r`n") + "`r`n`r`nالمدة الإجمالية: ${totalSec} ثانية`r`nملف التقرير: $reportPath"
            $doneChoice = Show-StudioDialog `
                -Title 'نجح بناء محارف' `
                -Headline 'تم بناء مثبّت محارف لويندوز بنجاح!' `
                -Body 'المثبّت جاهز الآن بهوية محارف المخصصة، وبسجل تشخيصي تلقائي أثناء التنصيب (%LOCALAPPDATA%\MAHARIF\logs\install-log.txt). ماذا تريد أن تفعل الآن؟' `
                -Tone 'success' `
                -DetailBoxText $detailSummary `
                -Buttons @(
                    @{ Label = 'تشغيل المثبّت (.exe) الآن'; Value = 'run_exe'; Primary = $true; Width = 185 },
                    @{ Label = 'فتح مجلد الإخراج'; Value = 'open_dir'; Primary = $false; Width = 136 },
                    @{ Label = 'فتح التقرير'; Value = 'open_report'; Primary = $false; Width = 110 },
                    @{ Label = 'إغلاق'; Value = 'close'; Primary = $false; Width = 76 }
                )

            switch ($doneChoice) {
                'run_exe'     { if ($primaryExe -and (Test-Path $primaryExe)) { Start-Process $primaryExe } }
                'open_dir'    { Start-Process 'explorer.exe' $ReleaseOutDir }
                'open_report' { if (Test-Path $reportPath) { Start-Process 'notepad.exe' $reportPath } }
            }
        } else {
            # Scenario 11: Build returned 0 but .exe is missing (likely Antivirus/Defender quarantine)
            Set-StageCardState 'build' 'error' 'ملف .exe مفقود (حجر أمني؟)'
            $reportPath = Save-DiagnosticReport -Outcome 'WARN_MISSING_EXE' -DiagnosisCode 'AV_QUARANTINE' -DiagnosisSummary 'Tauri exited 0 but no .exe found in bundle\nsis.' -RecommendedAction 'Check Windows Defender Protection History and add exclusion for repo folder.'
            $avChoice = Show-StudioDialog `
                -Title 'تحذير فحص الإخراج' `
                -Headline 'انتهى البناء لكن لم يُعثر على ملف .exe!' `
                -Body "قد يكون Windows Defender أو برنامج الحماية قام بحجر الملف غير الموقّع تلقائياً.`nافحص Windows Security -> Protection History، أو أضف استثناء لمجلد المشروع ثم أعد البناء." `
                -Tone 'warn' `
                -DetailBoxText "المسار المتوقع:`r`n$nsisDir`r`n`r`nالتقرير التشخيصي:`r`n$reportPath" `
                -Buttons @(
                    @{ Label = 'فتح التقرير النصي'; Value = 'open_report'; Primary = $true; Width = 160 },
                    @{ Label = 'فتح مجلد bundle'; Value = 'open_bundle'; Primary = $false; Width = 140 },
                    @{ Label = 'إغلاق'; Value = 'close'; Primary = $false; Width = 90 }
                )
            if ($avChoice -eq 'open_report' -and (Test-Path $reportPath)) { Start-Process 'notepad.exe' $reportPath }
            if ($avChoice -eq 'open_bundle') {
                $bDir = Join-Path $RepoRoot 'src-tauri\target\release\bundle'
                if (Test-Path $bDir) { Start-Process 'explorer.exe' $bDir }
            }
        }
    }
}

# ============================================================================
# Button Handlers
# ============================================================================
$BtnBuildExe.Add_Click({
    Start-BuildExeFlow -ForceUnsigned $false
})

$BtnSetup.Add_Click({
    Reset-AllStageCards
    $steps = @()
    if (-not (Test-CommandExists 'node')) {
        $steps += @{ Stage = 'env'; Title = 'تثبيت Node.js LTS عبر winget...'; Cmd = 'winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements' }
    }
    if (-not (Test-CommandExists 'cargo')) {
        $steps += @{ Stage = 'env'; Title = 'تثبيت Rust (rustup) عبر winget...'; Cmd = 'winget install -e --id Rustlang.Rustup --accept-package-agreements --accept-source-agreements' }
    }
    if (-not (Test-MsvcInstalled)) {
        $steps += @{ Stage = 'env'; Title = 'تثبيت Visual Studio 2022 C++ Build Tools...'; Cmd = 'winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" --accept-package-agreements --accept-source-agreements' }
    }

    if ($steps.Count -eq 0) {
        $steps += @{ Stage = 'deps'; Title = 'تحديث مترجم Rust (rustup update stable)...'; Cmd = 'where rustup >nul 2>&1 && rustup update stable || ver >nul' }
        $steps += @{ Stage = 'deps'; Title = 'تثبيت حزم المشروع (npm install)...'; Cmd = 'npm install' }
        Run-StepPipeline -Mode 'setup' -Steps $steps -OnComplete {
            Set-StageCardState 'env' 'done' 'الأدوات متوفرة ✓'
            Show-StudioDialog -Title 'البيئة جاهزة' -Headline 'البيئة جاهزة تماماً للبناء!' -Body 'جميع الأدوات (Node.js، Rust، C++ MSVC، وحزم npm) محدثة ومثبتة. اضغط الآن على الزر الأخضر لبناء ملف MAHARIF.exe.' -Tone 'success' | Out-Null
        }
    } else {
        Run-StepPipeline -Mode 'setup_tools' -Steps $steps -OnComplete {
            Show-StudioDialog -Title 'اكتمل تثبيت الأدوات' -Headline 'تم تثبيت الأدوات الناقصة بنجاح' -Body 'أغلق هذه النافذة ثم أعد فتح MAHARIF-Builder.bat لكي يقرأ ويندوز مسارات PATH الجديدة، ثم اضغط "1. تجهيز البيئة".' -Tone 'success' | Out-Null
        }
    }
})

# Smart Environment Doctor & Auto-Repair Button
$BtnDoctor.Add_Click({
    Refresh-EnvironmentStatus
    $issues = @()
    $snap = Get-EnvironmentSnapshotText

    if (-not (Test-CommandExists 'node')) { $issues += '[X] Node.js غير مثبّت' }
    if (-not (Test-CommandExists 'cargo')) { $issues += '[X] Rust Cargo غير مثبّت' }
    if (-not (Test-MsvcInstalled)) { $issues += '[X] Visual Studio C++ Build Tools غير مثبّت' }
    if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) { $issues += '[!] مجلد node_modules غير مثبّت بعد' }
    $fgb = Get-FreeDiskGB
    if ($fgb -ge 0 -and $fgb -lt 2.5) { $issues += "[!] المساحة الحرة منخفضة (${fgb} GB)" }
    if ($RepoRoot.Length -gt 130) { $issues += "[!] مسار المجلد طويل جداً ($($RepoRoot.Length) حرف) — يُفضّل مسار أقصر مثل C:\MAHARIF" }
    $running = Get-Process -Name 'maharif-studio' -ErrorAction SilentlyContinue
    if ($running) { $issues += '[!] توجد نسخة مفتوحة حالياً من maharif-studio.exe' }

    $installLog = Join-Path $env:LOCALAPPDATA 'MAHARIF\logs\install-log.txt'
    $hasInstallLog = Test-Path $installLog

    $report = $snap + "`r`n`r`n--- نتائج الفحص الذكي ---`r`n"
    if ($issues.Count -eq 0) {
        $report += "[OK] لم يتم اكتشاف أي مشاكل! البيئة مثالية لبناء وتنصيب محارف."
    } else {
        $report += ($issues -join "`r`n")
    }
    if ($hasInstallLog) {
        $report += "`r`n`r`n[INFO] تم العثور على سجل التنصيب الفعلي في:`r`n$installLog"
    }

    $btns = @()
    if ($issues.Count -gt 0) {
        $btns += @{ Label = 'إصلاح تلقائي الآن'; Value = 'autofix'; Primary = $true; Width = 155 }
    }
    if ($hasInstallLog) {
        $btns += @{ Label = 'فتح سجل التنصيب'; Value = 'open_instlog'; Primary = ($btns.Count -eq 0); Width = 150 }
    }
    $btns += @{ Label = 'حفظ التقرير'; Value = 'save_doc'; Primary = $false; Width = 115 }
    $btns += @{ Label = 'إغلاق'; Value = 'close'; Primary = ($btns.Count -eq 0); Width = 86 }

    $docRes = Show-StudioDialog `
        -Title 'الفحص والإصلاح الذكي — محارف' `
        -Headline $(if ($issues.Count -eq 0) { 'بيئة ويندوز سليمة وجاهزة 100%' } else { "تم اكتشاف $($issues.Count) ملاحظة تحتاج معالجة" }) `
        -Body 'يفحص النظام أدوات البناء، مساحة القرص، طول المسار، العمليات المقفولة، وحالة WebView2 مع إمكانية الإصلاح التلقائي.' `
        -Tone $(if ($issues.Count -eq 0) { 'success' } else { 'warn' }) `
        -DetailBoxText $report `
        -Buttons $btns

    switch ($docRes) {
        'autofix' {
            if ($running) { $running | Stop-Process -Force -ErrorAction SilentlyContinue }
            $BtnSetup.PerformClick()
        }
        'open_instlog' {
            if ($hasInstallLog) { Start-Process 'notepad.exe' $installLog }
        }
        'save_doc' {
            $p = Save-DiagnosticReport -Outcome 'DOCTOR_CHECK' -DiagnosisCode 'DOCTOR' -DiagnosisSummary ($issues -join ' | ')
            if (Test-Path $p) { Start-Process 'notepad.exe' $p }
        }
    }
})

$BtnDev.Add_Click({
    Reset-AllStageCards
    $steps = @()
    if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
        $steps += @{ Stage = 'deps'; Title = 'تثبيت حزم المشروع...'; Cmd = 'npm install' }
    }
    $steps += @{ Stage = 'build'; Title = 'تشغيل محارف داخل نافذة ويندوز (وضع التطوير)...'; Cmd = 'npm run tauri:dev' }
    Run-StepPipeline -Mode 'dev' -Steps $steps -OnComplete {}
})

$BtnGenKey.Add_Click({
    if (-not (Test-Path $KeyDir)) { New-Item -ItemType Directory -Path $KeyDir -Force | Out-Null }

    $useExisting = $false
    if (Test-Path $KeyPath) {
        $ans = Show-StudioDialog `
            -Title 'مفتاح التوقيع موجود' `
            -Headline 'تم العثور على مفتاح توقيع محفوظ مسبقاً' `
            -Body "المسار: $KeyPath`n`nهل تريد استخدام المفتاح الموجود وزرع المفتاح العام في المشروع فقط، أم توليد مفتاح جديد؟" `
            -Tone 'info' `
            -Buttons @(
                @{ Label = 'استخدام المفتاح الموجود'; Value = 'use'; Primary = $true; Width = 175 },
                @{ Label = 'توليد مفتاح جديد'; Value = 'new'; Primary = $false; Width = 140 },
                @{ Label = 'إلغاء'; Value = 'cancel'; Primary = $false; Width = 86 }
            )
        if ($ans -eq 'cancel') { return }
        if ($ans -eq 'use') { $useExisting = $true }
    }

    $syncPubAction = {
        if (-not (Test-Path $PubPath)) {
            Append-Log "[ERROR] لم يتم العثور على $PubPath"
            return
        }
        $pubKey = (Get-Content -Path $PubPath -Raw -Encoding UTF8).Trim()
        $cfg = Get-Content -Path $TauriConfPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $cfg.bundle.createUpdaterArtifacts = $true
        $cfg.plugins.updater.pubkey = $pubKey
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($TauriConfPath, ($cfg | ConvertTo-Json -Depth 12) + "`n", $utf8NoBom)
        Append-Log '[OK] تم زرع المفتاح العام وتفعيل التحديثات في src-tauri\tauri.conf.json'
        Refresh-EnvironmentStatus

        $privKey = (Get-Content -Path $KeyPath -Raw -Encoding UTF8).Trim()
        [System.Windows.Forms.Clipboard]::SetText($privKey)
        Append-Log '[OK] تم نسخ المفتاح السري إلى الحافظة (Clipboard) للصقه في GitHub Secrets.'

        $ghChoice = Show-StudioDialog `
            -Title 'تم إعداد مفتاح التحديثات' `
            -Headline 'المفتاح العام مفعّل والمفتاح السري منسوخ في الحافظة!' `
            -Body "الصق المفتاح السري في GitHub Secrets باسم:`n1) TAURI_SIGNING_PRIVATE_KEY`n2) TAURI_SIGNING_PRIVATE_KEY_PASSWORD" `
            -Tone 'success' `
            -Buttons @(
                @{ Label = 'فتح صفحة GitHub Secrets'; Value = 'open'; Primary = $true; Width = 185 },
                @{ Label = 'إغلاق'; Value = 'close'; Primary = $false; Width = 96 }
            )
        if ($ghChoice -eq 'open') {
            Start-Process "$GithubRepoUrl/settings/secrets/actions"
        }
    }

    if ($useExisting) {
        & $syncPubAction
        return
    }

    $pw = Show-InputDialog 'إنشاء مفتاح التحديثات' 'أدخل كلمة سر قوية لمفتاح التوقيع (احفظها لإضافتها في GitHub Secrets):' '' $true
    if ($null -eq $pw) { return }

    $cmdLine = "npx --yes @tauri-apps/cli@2 signer generate --force -w `"$KeyPath`" -p `"$pw`""
    if ([string]::IsNullOrEmpty($pw)) {
        $cmdLine = "npx --yes @tauri-apps/cli@2 signer generate --force -w `"$KeyPath`" --ci"
    }

    Run-StepPipeline -Mode 'gen_key' -Steps @(
        @{ Stage = 'env'; Title = 'توليد مفتاح التوقيع Ed25519...'; Cmd = $cmdLine }
    ) -OnComplete $syncPubAction
})

$BtnPublish.Add_Click({
    if (-not (Test-CommandExists 'git')) {
        Show-StudioDialog -Title 'Git غير مثبّت' -Headline 'أداة Git غير متوفرة' -Body 'ثبّت Git لويندوز أولاً لنشر الإصدارات مباشرة إلى GitHub.' -Tone 'error' | Out-Null
        return
    }
    $curVer = Get-AppVersion
    $nextVer = Show-InputDialog 'إطلاق إصدار جديد على GitHub' "الإصدار الحالي هو v$curVer. أدخل رقم الإصدار الجديد (مثال: 1.0.1):" $curVer $false
    if ([string]::IsNullOrWhiteSpace($nextVer)) { return }
    $nextVer = $nextVer.Trim().TrimStart('v', 'V')

    if ($nextVer -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {
        Show-StudioDialog -Title 'صيغة خاطئة' -Headline 'صيغة رقم الإصدار غير صحيحة' -Body 'استخدم صيغة رقمية قياسية مثل 1.0.1 أو 1.1.0-beta.1' -Tone 'warn' | Out-Null
        return
    }

    Reset-AllStageCards
    $steps = @(
        @{ Stage = 'env';   Title = "[1/5] توحيد رقم الإصدار إلى v$nextVer..."; Cmd = "npm run version:sync -- $nextVer" },
        @{ Stage = 'lint';  Title = '[2/5] فحص TypeScript...'; Cmd = 'npm run lint' },
        @{ Stage = 'lint';  Title = '[3/5] تشغيل اختبارات الوحدة...'; Cmd = 'npm run test:unit' },
        @{ Stage = 'build'; Title = "[4/5] حفظ التعديل وإنشاء الوسم v$nextVer..."; Cmd = "git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src/domain/welcomeScreenModel.ts && (git diff --cached --quiet || git commit -m `"release: v$nextVer`") && git tag v$nextVer" },
        @{ Stage = 'build'; Title = "[5/5] دفع الكود والوسم v$nextVer إلى GitHub..."; Cmd = "git push origin main && git push origin v$nextVer" }
    )

    Run-StepPipeline -Mode 'publish' -Steps $steps -OnComplete {
        Save-DiagnosticReport -Outcome "PUBLISHED v$nextVer" -DiagnosisCode 'OK' | Out-Null
        $pubChoice = Show-StudioDialog `
            -Title 'تم إطلاق الإصدار' `
            -Headline "تم دفع الإصدار v$nextVer إلى GitHub بنجاح!" `
            -Body 'ستقوم GitHub Actions الآن ببناء النسخة الموقّعة وتوليد latest.json تلقائياً لتصل لكل مستخدمي محارف.' `
            -Tone 'success' `
            -Buttons @(
                @{ Label = 'متابعة البناء على GitHub'; Value = 'open'; Primary = $true; Width = 185 },
                @{ Label = 'إغلاق'; Value = 'close'; Primary = $false; Width = 96 }
            )
        if ($pubChoice -eq 'open') { Start-Process "$GithubRepoUrl/actions" }
    }
})

$BtnOpenOut.Add_Click({
    if (-not (Test-Path $ReleaseOutDir)) { New-Item -ItemType Directory -Path $ReleaseOutDir -Force | Out-Null }
    Start-Process 'explorer.exe' $ReleaseOutDir
})

$BtnOpenLogs.Add_Click({
    if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }
    $latest = Get-ChildItem -Path $LogsDir -Filter '*.txt' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latest) {
        Start-Process 'notepad.exe' $latest.FullName
    } else {
        Start-Process 'explorer.exe' $LogsDir
    }
})

$BtnCopyLog.Add_Click({
    $text = $LogBox.Text
    if ([string]::IsNullOrWhiteSpace($text) -and (Test-Path $script:StepLogFile)) {
        $text = Get-Content -Path $script:StepLogFile -Raw -Encoding UTF8
    }
    if (-not [string]::IsNullOrWhiteSpace($text)) {
        [System.Windows.Forms.Clipboard]::SetText($text)
        $LblProgress.ForeColor = $ColOk
        $LblProgress.Text = 'تم نسخ سجل البناء بالكامل إلى الحافظة (Clipboard).'
    }
})

$BtnRefresh.Add_Click({
    Refresh-EnvironmentStatus
    Append-Log '[INFO] تم تحديث حالة جميع الحساسات والبيئة.'
})

$BtnStop.Add_Click({
    if ($null -ne $script:CurrentProc -and (-not $script:CurrentProc.HasExited)) {
        try { & taskkill /PID $script:CurrentProc.Id /T /F 2>$null | Out-Null } catch {}
    }
    $script:StepQueue.Clear()
    $script:OnQueueComplete = $null
    $PollTimer.Stop()
    Set-BusyState $false 'تم إيقاف العملية بواسطة المستخدم.'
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
