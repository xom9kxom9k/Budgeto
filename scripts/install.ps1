$ErrorActionPreference = "Stop"

$repository = "xom9kxom9k/Budgeto"
$installDir = if ($env:BUDGETO_INSTALL_DIR) {
    $env:BUDGETO_INSTALL_DIR
} else {
    Join-Path $env:LOCALAPPDATA "Budgeto"
}
$archiveUrl = "https://github.com/$repository/releases/latest/download/budgeto-windows-x64.zip"
$temporaryDir = Join-Path ([System.IO.Path]::GetTempPath()) ("budgeto-" + [guid]::NewGuid())
$archivePath = Join-Path $temporaryDir "budgeto.zip"

New-Item -ItemType Directory -Force -Path $temporaryDir | Out-Null
try {
    Write-Host "Downloading Budgeto for Windows..."
    Invoke-WebRequest -Uri $archiveUrl -OutFile $archivePath
    Expand-Archive -Path $archivePath -DestinationPath $temporaryDir -Force
    New-Item -ItemType Directory -Force -Path $installDir | Out-Null
    Copy-Item -Path (Join-Path $temporaryDir "budgeto.exe") -Destination (Join-Path $installDir "budgeto.exe") -Force
} finally {
    Remove-Item -Path $temporaryDir -Recurse -Force -ErrorAction SilentlyContinue
}

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (($userPath -split ";") -notcontains $installDir) {
    [Environment]::SetEnvironmentVariable("Path", "$userPath;$installDir", "User")
    Write-Host "Budgeto installed. Open a new PowerShell window, then run: budgeto"
} else {
    Write-Host "Budgeto installed. Run: budgeto"
}
