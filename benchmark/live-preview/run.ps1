$ErrorActionPreference = 'Stop'
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))
try {
    node --experimental-transform-types benchmark/live-preview/verify.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Fixture verification failed' }
    python benchmark/live-preview/tokens.py
    if ($LASTEXITCODE -ne 0) { throw 'Token counting failed' }
} finally {
    Pop-Location
}
