param([ValidateSet('Check', 'Serve', 'Routes')][string]$Mode = 'Check')
$ErrorActionPreference = 'Stop'
$keyDir = Join-Path $env:LOCALAPPDATA 'Malvin\IntegrationTest'
$entry = Join-Path $PSScriptRoot 'local-account-edge.ts'
if ($Mode -ne 'Routes') {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 3100 -ErrorAction Stop)
    if (!$listeners.Count -or @($listeners | Where-Object { -not [Net.IPAddress]::IsLoopback([Net.IPAddress]::Parse($_.LocalAddress)) }).Count) {
        throw 'PostgREST must already be published on loopback only at port 3100.'
    }
}
$runtime = Get-Command deno -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$deno = if ($runtime) { $runtime.Source } else {
    Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe\deno.exe'
}
$envNames = 'LOCALAPPDATA,MALVIN_ALLOWED_ORIGINS,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,SUPABASE_SECRET_KEY,MALVIN_SUPABASE_JWT_PRIVATE_JWK,MSS_TOTP_ENCRYPTION_KEY,MSS_RECOVERY_HASH_SECRET,MSS_CAPTCHA_HASH_SECRET,MSS_IP_HASH_SECRET,GEMINI_MODEL,GEMINI_API_KEY'
$network = switch ($Mode) {
    'Routes' { '127.0.0.1:3111' }
    'Check' { '127.0.0.1:3100,127.0.0.1:3111,www.googleapis.com:443' }
    'Serve' { '127.0.0.1:3100,127.0.0.1:3101,www.googleapis.com:443' }
}
$oldBypass = $env:NO_PROXY
try {
    $env:NO_PROXY = '127.0.0.1,localhost'
    & $deno run --check --cached-only --no-lock --node-modules-dir=none --no-prompt `
        "--allow-read=$keyDir\test-private.jwk.json,$keyDir\test-public.jwks.json,$keyDir\mss-local-secrets.json" `
        "--allow-env=$envNames" "--allow-net=$network" `
        $entry $Mode.ToLowerInvariant()
    $status = $LASTEXITCODE
} finally { $env:NO_PROXY = $oldBypass }
exit $status
