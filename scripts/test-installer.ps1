# Installs, updates and uninstalls the app, and checks that the data of portable mode survives. For GitHub's Windows runner.
$ErrorActionPreference = "Stop"
$setup = (Get-Item dist/*-setup.exe).FullName
$folder = Join-Path $env:RUNNER_TEMP "José's apps\Questglot"
$data = Join-Path $folder "Questglot data"
function Install { Start-Process $setup -ArgumentList "/S /D=$folder" -Wait }
function Check([bool]$ok, [string]$what) { if (-not $ok) { throw "Failed: $what" }; Write-Output "ok: $what" }

Install
Check (Test-Path "$folder\Questglot.exe") "installed"
New-Item -ItemType Directory "$data\profiles\p1" | Out-Null
Set-Content "$data\profiles\p1\profile.json" "kept"
Set-Content "$folder\old-file.txt" "left by the old version"

Install
Check (Test-Path "$folder\Questglot.exe") "updated"
Check (-not (Test-Path "$folder\old-file.txt")) "the old version was removed"
Check ((Get-Content "$data\profiles\p1\profile.json") -eq "kept") "the update kept the data"

Start-Process "$folder\Uninstall Questglot.exe" -ArgumentList "/S" -Wait
for ($i = 0; $i -lt 60 -and (Test-Path "$folder\Questglot.exe"); $i++) { Start-Sleep -Milliseconds 500 }
Check (-not (Test-Path "$folder\Questglot.exe")) "uninstalled"
Check ((Get-Content "$data\profiles\p1\profile.json") -eq "kept") "uninstalling kept the data"
