param(
    [string]$CloudUrl = ""
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$AssetsDir = Join-Path $ProjectRoot "assets"
$PublicDir = Join-Path $ProjectRoot "public"

if (-not (Test-Path $AssetsDir)) { New-Item -ItemType Directory -Path $AssetsDir -Force | Out-Null }
if (-not (Test-Path $PublicDir)) { New-Item -ItemType Directory -Path $PublicDir -Force | Out-Null }

$IconPath = Join-Path $AssetsDir "comic-vault.ico"
$FaviconPath = Join-Path $PublicDir "favicon.ico"

# Prefer the branded CAP app icon generated from assets/CAP_dark_icon.png
$GeneratorScript = Join-Path $ProjectRoot "scripts\generate-app-icons.mjs"
$SourceBrandIcon = Join-Path $AssetsDir "CAP_dark_icon.png"
if ((Test-Path $SourceBrandIcon) -and (Test-Path $GeneratorScript)) {
    & node $GeneratorScript
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to generate app icons via scripts/generate-app-icons.mjs"
    }
} else {
    throw "Missing assets/CAP_dark_icon.png or scripts/generate-app-icons.mjs"
}

# Create Windows Desktop Shortcut & Start Menu Shortcut
$WshShell = New-Object -ComObject WScript.Shell
$VbsLauncher = Join-Path $ProjectRoot "Launch Comic Vault.vbs"

$BrowserCandidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$BrowserExe = $BrowserCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

$ShortcutLocations = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) "Comic Archive Pro.lnk"),
    (Join-Path ([Environment]::GetFolderPath('Programs')) "Comic Archive Pro.lnk")
)

foreach ($ShortcutPath in $ShortcutLocations) {
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    if ($CloudUrl -and $BrowserExe) {
        # Direct Chrome/Edge standalone PWA launch (< 0.5s, zero local server)
        $Shortcut.TargetPath = $BrowserExe
        $Shortcut.Arguments = "--app=`"$CloudUrl`" --window-size=1440,920"
        $Shortcut.Description = "Launch Comic Archive Pro (Cloud)"
    } else {
        $Shortcut.TargetPath = "$env:SystemRoot\System32\wscript.exe"
        $Shortcut.Arguments = "`"$VbsLauncher`""
        $Shortcut.Description = "Launch Comic Archive Pro"
    }
    $Shortcut.WorkingDirectory = $ProjectRoot
    $Shortcut.IconLocation = "$IconPath,0"
    $Shortcut.WindowStyle = 1
    $Shortcut.Save()
    Write-Output "Created shortcut: $ShortcutPath"
}
