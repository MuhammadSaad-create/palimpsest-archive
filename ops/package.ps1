param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z0-9_-]+$')][string]$Roll)
$ErrorActionPreference="Stop"
$dest=Join-Path (Split-Path -Parent $PWD.Path) "$Roll.zip"
if(Test-Path $dest){throw "Archive already exists. Preserve or rename it first."}
$files=@(Get-Content MANIFEST.txt)+@(Get-ChildItem evidence -File | ForEach-Object { "evidence/"+$_.Name })
$files=$files | Sort-Object -Unique
$files | Set-Content -Encoding ascii MANIFEST.txt
tar.exe -a -cf $dest -T MANIFEST.txt
if ($LASTEXITCODE) { throw "Packaging failed" }
Write-Host $dest
