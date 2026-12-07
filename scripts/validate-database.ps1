param([switch]$Resume)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backup = Join-Path $HOME 'Malvin-Backups\20261204-185452'
$target = 'malvin-db-final'
$reference = 'malvin-db-replay'
$image = 'public.ecr.aws/supabase/postgres:17.6.1.155'
$created = $false

function Invoke-Docker([string[]]$Arguments, [string]$InputText, [switch]$Probe, [int]$TimeoutSeconds = 600) {
    # Read the native pipes directly. Windows PowerShell 5.1 can turn redirected
    # stderr into a terminating NativeCommandError before testing LASTEXITCODE.
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $dockerPath
    # All CLI arguments here are script-controlled. SQL text is sent over stdin.
    # Use Windows argv quoting, including quotes and trailing backslashes (.NET Framework).
    $start.Arguments = ($Arguments | ForEach-Object {
        '"' + (($_ -replace '(\\*)"','$1$1\"') -replace '(\\+)$','$1$1') + '"'
    }) -join ' '
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $start.StandardOutputEncoding = $utf8
    $start.StandardErrorEncoding = $utf8
    $process = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $pipe = $process.StandardInput.BaseStream
        $writeError = $null
        if ($PSBoundParameters.ContainsKey('InputText')) {
            $bytes = $utf8.GetBytes($InputText)
            try {
                if (-not $pipe.WriteAsync($bytes,0,$bytes.Length).Wait($TimeoutSeconds * 1000)) {
                    throw 'Timed out sending SQL to Docker.'
                }
            } catch { $writeError = $_ }
        }
        $pipe.Close()
        $timedOut = -not $process.WaitForExit($TimeoutSeconds * 1000)
        if ($timedOut) { $process.Kill(); $process.WaitForExit() }
        $result = [pscustomobject]@{
            ExitCode = $process.ExitCode
            StdOut = $stdout.GetAwaiter().GetResult().Replace("`r`n","`n").TrimEnd([char[]]"`r`n")
            StdErr = $stderr.GetAwaiter().GetResult().TrimEnd()
            TimedOut = $timedOut
        }
        if ($Probe) { return $result }
        if ($timedOut -or $result.ExitCode -ne 0 -or $writeError) {
            throw "Docker $($Arguments[0]) failed (exit $($result.ExitCode), timed out: $timedOut). $writeError`n$($result.StdErr)`n$($result.StdOut)"
        }
        if ($result.StdErr) { Write-Verbose $result.StdErr }
        return $result.StdOut
    } finally { $process.Dispose() }
}
function Invoke-Sql([string]$Container, [string]$Sql) {
    Invoke-Docker @('exec','-i',$Container,'psql','-X','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At') -InputText $Sql
}
function Invoke-SqlFile([string]$Path, [bool]$TestSuite = $false, [bool]$Atomic = $false, [string]$BeforeSql = '') {
    $sql = Get-Content -Raw -Encoding UTF8 -LiteralPath $Path
    if ($BeforeSql) { $sql = $BeforeSql + "`n" + $sql }
    if ($TestSuite) { $sql = "set search_path = public, extensions;`n" + $sql }
    $psqlArgs = @('exec','-i',$target,'psql','-X','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1')
    if ($Atomic) { $psqlArgs += @('--single-transaction','-f','-') }
    try { Invoke-Docker $psqlArgs -InputText $sql }
    catch { throw "SQL failed in ${Path}: $($_.Exception.Message)" }
}

try {
    $dockerCommand = Get-Command docker -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $dockerCommand) { throw 'Docker CLI is unavailable.' }
    $dockerPath = $dockerCommand.Source
    foreach ($file in @('schema.sql','data.sql')) { if (-not (Test-Path -LiteralPath (Join-Path $backup $file))) { throw "Missing backup file: $file" } }
    $existing = Invoke-Docker @('ps','-a','--format','{{.Names}}')
    $targetExists = ($existing -split "`n") -contains $target
    if ($targetExists -and -not $Resume) { throw "Container $target already exists. Use -Resume to validate its eligibility for reuse." }
    if ($Resume -and -not $targetExists) { throw "Cannot resume: container $target does not exist." }
    if (($existing -split "`n") -notcontains $reference) { throw "Reference container $reference is unavailable." }
    $imageId = Invoke-Docker @('image','inspect','--format','{{.Id}}',$image)
    $migrations = @(Get-ChildItem (Join-Path $root 'supabase\migrations') -Filter '*.sql' | Sort-Object Name)
    if ($migrations.Count -ne 5) { throw "Expected exactly five migrations; found $($migrations.Count)." }
    if ($Resume) {
        $identity = Invoke-Docker @('inspect','--type','container','--format','{{.Image}} {{.HostConfig.NetworkMode}}',$target)
        if ($identity -cne "$imageId none") { throw "Resume requires the cached validation image and the isolated network configuration." }
    } else {
        [void](Invoke-Docker @('run','-d','--pull','never','--name',$target,'--network','none','-e','POSTGRES_PASSWORD=local-validation-only',$image))
        $created = $true
    }
    Write-Host 'STAGE: waiting for image initialization and permanent PostgreSQL server'
    $ready = $false
    $markerSeen = $false
    $previousStart = $null
    $serverSql = 'select extract(epoch from pg_postmaster_start_time())::text where not pg_is_in_recovery()'
    $startup = [Diagnostics.Stopwatch]::StartNew()
    $lastProbe = 'waiting for initialization marker'
    while ($startup.Elapsed.TotalSeconds -lt 180) {
        $state = Invoke-Docker @('inspect','--format','{{.State.Running}}',$target) -Probe -TimeoutSeconds 3
        if ($state.ExitCode -eq 0 -and $state.StdOut -eq 'false') { $lastProbe = 'container stopped'; break }
        if (-not $markerSeen) {
            $logs = Invoke-Docker @('logs',$target) -Probe -TimeoutSeconds 3
            $markerSeen = $logs.ExitCode -eq 0 -and
                ($logs.StdOut + "`n" + $logs.StdErr) -match 'PostgreSQL init process complete; ready for start up'
            if ($logs.ExitCode -ne 0) { $lastProbe = "docker logs exit $($logs.ExitCode): $($logs.StdErr)" }
        }
        if ($markerSeen) {
            $currentStart = $null
            $probe = Invoke-Docker @('exec',$target,'pg_isready','-U','postgres','-d','postgres') -Probe -TimeoutSeconds 4
            $lastProbe = "pg_isready exit $($probe.ExitCode): $($probe.StdOut) $($probe.StdErr)"
            if (-not $probe.TimedOut -and $probe.ExitCode -eq 0) {
                $probe = Invoke-Docker @('exec',$target,'psql','-X','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At','-c',$serverSql) -Probe -TimeoutSeconds 3
                $lastProbe = "SQL probe exit $($probe.ExitCode): $($probe.StdErr)"
                if (-not $probe.TimedOut -and $probe.ExitCode -eq 0) {
                    if ($probe.StdOut -match '^\d+(\.\d+)?$') {
                        $currentStart = $probe.StdOut
                        $lastProbe = "waiting for a second sample of postmaster start time $currentStart"
                        if ($currentStart -ceq $previousStart) { $ready = $true; break }
                    } else { $lastProbe = 'SQL connected but returned no primary server start time' }
                }
            }
            $previousStart = $currentStart
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        $diagnostics = Invoke-Docker @('logs','--tail','60',$target) -Probe -TimeoutSeconds 3
        throw "PostgreSQL startup failed (init marker seen: $markerSeen; $lastProbe). Recent container logs:`n$($diagnostics.StdOut)`n$($diagnostics.StdErr)"
    }
    Write-Host 'PASS: initialization complete; permanent PostgreSQL server accepts SQL'
    # Serialize schema restores by this validator. On resume, inspect the catalogs
    # under that lock in the same transaction, before the backup executes any DDL.
    $restoreGuard = "select pg_catalog.pg_advisory_xact_lock(174517, 1);"
    if ($Resume) {
        Write-Host 'STAGE: checking public objects and Malvin migration history before resume'
        $versions = foreach ($migration in $migrations) {
            if ($migration.Name -notmatch '^(\d{14})_') { throw "Invalid migration filename: $($migration.Name)" }
            "'$($Matches[1])'"
        }
        $restoreGuard += @'

do $resume$
declare
    first_object text;
    applied text;
begin
    -- Includes relations, functions, types, extensions and other schema objects.
    -- Schema default privilege entries can exist on a freshly initialized image.
    select pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid)
      into first_object
      from pg_catalog.pg_depend d
     where d.refclassid = 'pg_catalog.pg_namespace'::regclass
       and d.refobjid = 'public'::regnamespace
       and d.classid <> 'pg_catalog.pg_default_acl'::regclass
     limit 1;
    if found then
        raise exception 'Resume refused: public already contains %', first_object;
    end if;
    if pg_catalog.to_regclass('supabase_migrations.schema_migrations') is not null then
        select version::text into applied from supabase_migrations.schema_migrations
         where version::text in (MALVIN_VERSIONS) limit 1;
        if found then
            raise exception 'Resume refused: Malvin migration % is recorded', applied;
        end if;
    end if;
end
$resume$;
'@
        $restoreGuard = $restoreGuard.Replace('MALVIN_VERSIONS', ($versions -join ','))
    }
    Write-Host 'STAGE: restoring schema.sql atomically'
    [void](Invoke-SqlFile (Join-Path $backup 'schema.sql') $false $true $restoreGuard)
    Write-Host 'PASS: schema restore committed'
    Write-Host 'STAGE: restoring data.sql atomically'
    [void](Invoke-SqlFile (Join-Path $backup 'data.sql') $false $true)
    Write-Host 'PASS: data restore committed'
    Write-Host 'STAGE: checking original device tables'
    $tables = Invoke-Sql $target "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and c.relname in ('devices','device_events','device_sessions','device_pairing_tokens');"
    if ($tables -ne '4') { throw "Backup restoration incomplete: expected four device tables; found $tables." }
    Write-Host 'PASS: all four original device tables exist'

    # The replay database is the local source of the previously verified hosted
    # definitions. Fail if any of the three expected functions is absent.
    $helperSql = "select pg_get_functiondef(p.oid) || ';' from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='auth' and p.proname in ('jwt','uid','role') and p.pronargs=0 order by p.proname;"
    $helperCount = Invoke-Sql $reference "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='auth' and p.proname in ('jwt','uid','role') and p.pronargs=0;"
    if ($helperCount -ne '3') { throw 'Reference does not contain exactly three auth helpers.' }
    $helpers = Invoke-Sql $reference $helperSql
    [void](Invoke-Sql $target $helpers)
    if ((Invoke-Sql $target $helperSql) -cne $helpers) { throw 'Auth helper definitions differ from the local reference.' }
    [void](Invoke-Sql $target 'create schema if not exists extensions; create extension if not exists pgtap with schema extensions;')
    Write-Host 'STAGE: applying Malvin migrations'
    foreach ($migration in $migrations) { Write-Host "Applying $($migration.Name)"; [void](Invoke-SqlFile $migration.FullName); Write-Host "PASS: $($migration.Name)" }

    foreach ($suite in @(@('admin_step_up.sql',18),@('mss_hardening.sql',83),@('account_isolation.sql',64))) {
        $output = Invoke-SqlFile (Join-Path $root "supabase\tests\$($suite[0])") $true
        $lines = @($output -split "`r?`n" | ForEach-Object { $_.Trim() })
        $oks = @($lines | Where-Object { $_ -match '^ok\s+\d+\b' })
        $plans = @($lines | Where-Object { $_ -match '^1\.\.\d+$' })
        $numbers = @($oks | ForEach-Object { [int]([regex]::Match($_,'^ok\s+(\d+)').Groups[1].Value) })
        if (@($lines | Where-Object { $_ -match '^(not ok|Bail out!)' -or $_ -match '^ok\s+\d+.*#\s*(SKIP|TODO)\b' }).Count -or $oks.Count -ne $suite[1] -or $plans.Count -ne 1 -or $plans[0] -ne "1..$($suite[1])" -or ($numbers -join ',') -ne ((1..$suite[1]) -join ',') -or $lines[-1] -ne 'ROLLBACK') { throw "TAP or rollback failure in $($suite[0]):`n$output" }
        Write-Host "PASS: $($suite[0]) $($suite[1])/$($suite[1]) and rollback"
    }
    $checks = Invoke-Sql $target "select count(*)||':'||count(*) filter (where c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p'); select count(*) from public.malvin_accounts where firebase_uid like '%fixture%' or firebase_uid like 'firebase:%'; select count(*) from public.mav_verification_methods where approved or availability_status='available';"
    if ($checks -ne "32:32`n0`n0") { throw "Inventory or cleanup check failed: $checks" }
    Write-Host 'PASS: 32 tables have RLS; fixture accounts absent; MAV methods unavailable'

    # pg_dump includes public functions, grants, policies, constraints, indexes,
    # triggers and their definitions. Ignore generated dump restriction tokens.
    $dumps = @{}
    foreach ($container in @($reference,$target)) {
        $dump = Invoke-Docker @('exec',$container,'pg_dump','-U','postgres','-d','postgres','--schema-only','--schema=public','--no-owner')
        $dumps[$container] = @($dump -split "`n" | Where-Object { $_ -notmatch '^\\(un)?restrict\b' -and $_ -notmatch '^-- (Dumped|Started|Completed)' })
    }
    $diff = @(Compare-Object $dumps[$reference] $dumps[$target] -SyncWindow 0)
    if ($diff.Count) { $diff | Format-Table -AutoSize | Out-String | Write-Host; throw "Public schema differs from $reference ($($diff.Count) lines)." }
    Write-Host 'PASS: public schema matches replay'

    # Two independent psql connections: the first holds the active-account row
    # lock after authorization; the second must wait until the first commits.
    $uid = 'final-concurrency-fixture'
    $session = '90000000-0000-4000-8000-000000000001'
    $claims = '{"sub":"final-concurrency-fixture","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000999,"email_verified":true,"firebase":{"sign_in_provider":"password"}}'
    $job = $null
    try {
        [void](Invoke-Sql $target "insert into public.malvin_accounts(firebase_uid,account_status) values('$uid','active'); insert into public.mss_user_security(user_id,eligibility_status,risk_status) values('$uid','eligible','clear'); insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at,captcha_verified_until) values('$session','$uid',1700000999,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour',now()+interval '15 minutes');")
        $holderSql = "begin; select set_config('request.jwt.claim.role','authenticated',true); select set_config('request.jwt.claims', '$claims',true); set local role authenticated; select public.mss_authorize_mode('basic','$session','select'); select pg_sleep(8); commit;"
        $job = Start-Job -ArgumentList $target,$holderSql,$dockerPath,${function:Invoke-Docker}.ToString() -ScriptBlock {
            param($container,$sql,$dockerPath,$runner)
            $ErrorActionPreference = 'Stop'
            Set-Item Function:Invoke-Docker ([scriptblock]::Create($runner))
            Invoke-Docker @('exec','-i',$container,'psql','-X','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At') -InputText $sql -TimeoutSeconds 30
        }
        $holding = $false
        for ($i=0; $i -lt 40; $i++) {
            if ((Invoke-Sql $target "select count(*) from pg_stat_activity where query like '%select pg_sleep(8)%' and wait_event='PgSleep';") -eq '1') { $holding=$true; break }
            Start-Sleep -Milliseconds 100
        }
        if (-not $holding) { throw 'Authorization connection did not reach its lock-holding stage.' }
        $timer = [Diagnostics.Stopwatch]::StartNew()
        [void](Invoke-Sql $target "set statement_timeout='15s'; update public.malvin_accounts set account_status='restricted' where firebase_uid='$uid';")
        $timer.Stop()
        if ($timer.Elapsed.TotalSeconds -lt 2) { throw 'Account restriction did not wait for the authorization transaction.' }
        if (-not (Wait-Job $job -Timeout 15)) { throw 'Authorization connection timed out.' }
        $jobOutput = Receive-Job $job -ErrorAction Stop
        if ($job.State -ne 'Completed' -or ($jobOutput -join "`n") -notmatch '"authorized"\s*:\s*true') { throw 'Initial authorization failed.' }
        $denied = Invoke-Sql $target "select set_config('request.jwt.claim.role','authenticated',false); select set_config('request.jwt.claims', '$claims',false); set role authenticated; do `$`$ begin perform public.mss_authorize_mode('basic','$session','select'); raise exception 'unexpected_authorization'; exception when insufficient_privilege then if sqlerrm <> 'malvin_account_not_active' then raise; end if; end `$`$;"
        Write-Host 'PASS: concurrent restriction waited; later authorization denied'
    } finally {
        if ($job) { Stop-Job $job -ErrorAction SilentlyContinue; Remove-Job $job -Force -ErrorAction SilentlyContinue }
        # Audit records are append-only; delete the synthetic account and its
        # dependent rows by rolling back a temporary trigger change locally.
        [void](Invoke-Sql $target "begin; alter table public.mss_security_audit disable trigger mss_security_audit_no_mutation; delete from public.mss_security_audit where actor_user_id='$uid' or subject_user_id='$uid'; alter table public.mss_security_audit enable trigger mss_security_audit_no_mutation; delete from public.mss_security_sessions where user_id='$uid'; delete from public.mss_user_security where user_id='$uid'; delete from public.malvin_accounts where firebase_uid='$uid'; commit;")
    }
    Write-Host 'PASS: database validation completed'
} catch {
    Write-Error "FAIL: $($_.Exception.Message)" -ErrorAction Continue
    if ($created) { Write-Host "Inspect the local container: $target" }
    exit 1
}
