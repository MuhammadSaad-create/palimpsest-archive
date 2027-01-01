$ErrorActionPreference="Stop"
$env:COLLECTION="ash"
$env:DB_FILE="ash-demo.sqlite"
$env:PORT="3002"
$env:BASE_URL="http://127.0.0.1:3002"
npm.cmd run build
if ($LASTEXITCODE) { throw "Build failed" }
$process = Start-Process node -ArgumentList "--env-file=.env","dist/main.js" -PassThru -NoNewWindow
try {
 Start-Sleep -Seconds 5
 $id="ash-"+[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
 node --env-file=.env scripts/field.cjs data/appeal.json $id
 if ($LASTEXITCODE) { throw "Hearing failed" }
 Copy-Item "exports/$id.json" evidence/ash-journal.json
 node scripts/replay.cjs "exports/$id.json" 7 | Set-Content -Encoding utf8 evidence/before.json
 node scripts/replay.cjs "exports/$id.json" 8 | Set-Content -Encoding utf8 evidence/after.json
 Write-Host "Ash journal at http://127.0.0.1:3002/?folio=$id#/ledger"
 Read-Host "Press Enter to close Ash"
} finally {if (!$process.HasExited) {Stop-Process -Id $process.Id}}
