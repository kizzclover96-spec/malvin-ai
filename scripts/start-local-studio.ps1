# Run from a PowerShell terminal. Reuse only the validated local containers.
param([switch]$BackendOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if ($env:DOCKER_HOST -or (docker context show) -ne 'desktop-linux' -or
    (docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') -notlike 'npipe:*') {
    throw 'Select the local Docker Desktop Linux context first.'
}
docker info --format '{{.ServerVersion}}' 2>$null
if ($LASTEXITCODE) {
    docker desktop start --timeout 100
    if ($LASTEXITCODE) { throw 'Start Docker Desktop and retry.' }
}
$db='malvin-db-final'
$api='malvin-postgrest-test'
function Read-LocalContainer($name) {
    $metadata=docker inspect --format '{{.Config.Image}}|{{.HostConfig.NetworkMode}}|{{json .HostConfig.PortBindings}}' $name
    if ($LASTEXITCODE) { throw "Required container missing: $name. No replacement created." }
    return $metadata
}
# A database created with --network none retains that original HostConfig
# after docker network connect. Verify actual network membership separately.
if ((Read-LocalContainer $db) -notmatch '^public\.ecr\.aws/supabase/postgres:17\.6\.1\.155\|(none|malvin-integration)\|\{\}$' -or
    (Read-LocalContainer $api) -notmatch '^public\.ecr\.aws/supabase/postgrest:v14\.5\|malvin-(integration|api-access)\|\{"3000/tcp":\[\{"HostIp":"127\.0\.0\.1","HostPort":"3100"\}\]\}$') {
    throw 'Unexpected container image, network or port mapping. Review before starting.'
}
foreach ($container in $db,$api) {
    $networks = docker inspect --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' $container
    if ('malvin-integration' -notin ($networks -split ' ')) { throw "Missing private network for $container." }
}
function Start-ExistingContainer($name) {
    if ((docker inspect -f '{{.State.Running}}' $name) -ne 'true') {
        docker start $name
        if ($LASTEXITCODE) { throw "Could not start $name." }
    }
}
Start-ExistingContainer $db
for ($i=0; $i -lt 40; $i++) {
    docker exec $db pg_isready -q -U postgres -d postgres
    if (!$LASTEXITCODE) { break }
    Start-Sleep 1
}
$ready=docker exec $db psql -X -U postgres -d postgres -Atc "select not pg_is_in_recovery() and count(*)=32 and bool_and(relrowsecurity) and to_regclass('public.malvin_accounts') is not null from pg_class where relnamespace='public'::regnamespace and relkind='r'"
if ($LASTEXITCODE -or $ready -ne 't') { throw 'Expected the validated 32-table local database. No migrations attempted.' }
Start-ExistingContainer $api
function Wait-LocalEndpoint($uri,$method) {
    for ($i=0; $i -lt 20; $i++) {
        try {
            $r=Invoke-WebRequest -UseBasicParsing -Uri $uri -Method $method -TimeoutSec 2 -MaximumRedirection 0 -Headers @{Origin='http://localhost:5173';'Access-Control-Request-Method'='POST';'Access-Control-Request-Headers'='apikey,authorization,content-type'}
            if ($r.StatusCode -eq 200 -and ($method -eq 'GET' -or $r.Headers['Access-Control-Allow-Origin'] -eq 'http://localhost:5173')) { return }
        } catch { }
        Start-Sleep 1
    }
    throw "Loopback health check failed for $uri. Do not start a hosted fallback."
}
Wait-LocalEndpoint 'http://127.0.0.1:3100/' GET
$entry=Join-Path $PSScriptRoot 'local-account-edge.ts'
function Test-LocalEdge {
    $ports=@(Get-NetTCPConnection -State Listen -LocalPort 3101 -ErrorAction SilentlyContinue)
    if (!$ports.Count) {return $false}
    $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($ports[0].OwningProcess)"
    if ($ports.Count -ne 1 -or $ports[0].LocalAddress -ne '127.0.0.1' -or $p.Name -ne 'deno.exe' -or
        !$p.CommandLine.Contains($entry) -or $p.CommandLine -notmatch ' serve$') { throw 'Unexpected listener on 3101.' }
    return $true
}
if (!(Test-LocalEdge)) {
    & "$PSScriptRoot\local-account-edge.ps1" -Mode Check
    if ($LASTEXITCODE) { throw 'Local Edge validation failed.' }
    $shell=(Get-Process -Id $PID).Path
    $server=Start-Process -WindowStyle Hidden -PassThru -FilePath $shell -ArgumentList "-NoProfile -File ""$PSScriptRoot\local-account-edge.ps1"" -Mode Serve"
    Write-Host "Local Edge launcher PID $($server.Id)"
}
Wait-LocalEndpoint 'http://127.0.0.1:3101/functions/v1/alex-account-status' OPTIONS
if (!(Test-LocalEdge)) { throw 'Local Edge unavailable.' }
Write-Host 'Local PostgreSQL, PostgREST and Studio Edge are ready.'
if ($BackendOnly) { return }
if (Get-NetTCPConnection -State Listen -LocalPort 5173 -ErrorAction SilentlyContinue) {
    $module=Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173/src/studio/supabase.ts' -TimeoutSec 6 -MaximumRedirection 0
    if ($module.Content -notmatch '"VITE_SUPABASE_URL"\s*:\s*"http://127.0.0.1:3101"') { throw 'Stop the previous Vite server and rerun dev:local.' }
    Write-Host 'Existing local Studio is running at http://localhost:5173/assistant/studio'
} else {
    npm.cmd run dev -- --host localhost --port 5173 --strictPort
    if ($LASTEXITCODE) { throw 'Studio startup failed.' }
}
