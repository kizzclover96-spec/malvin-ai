# Extract only a verified official archive, or verify every existing runtime file
# byte-for-byte against it. Never overwrite an existing runtime directory.
$ErrorActionPreference = 'Stop'
function Get-LocalSha256([string] $FilePath) {
    $stream = [IO.File]::OpenRead($FilePath)
    $digest = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($digest.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $digest.Dispose() }
}
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$specification = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'local-inference-runtime.json') -Raw | ConvertFrom-Json
$evaluationRoot = [IO.Path]::GetFullPath((Join-Path $repositoryRoot '.local/intelligence-eval'))
$archivePath = Join-Path $evaluationRoot $specification.archive
$destination = [IO.Path]::GetFullPath((Join-Path $evaluationRoot $specification.tag))
if (-not $destination.StartsWith($evaluationRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid runtime path' }
if ((Get-Item -LiteralPath $archivePath).Length -ne $specification.sizeBytes -or (Get-LocalSha256 $archivePath) -ne $specification.sha256) { throw 'Pinned runtime archive verification failed' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($archivePath)
$expected = @{}
try {
    foreach ($entry in $archive.Entries) {
        $target = [IO.Path]::GetFullPath((Join-Path $destination $entry.FullName))
        if (-not $target.StartsWith($destination + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Archive entry escapes runtime directory' }
        if ($entry.Name) {
            if ($expected.ContainsKey($target)) { throw 'Duplicate archive entry' }
            $expected[$target] = $entry
        }
    }
    if (-not (Test-Path -LiteralPath $destination)) { [IO.Compression.ZipFile]::ExtractToDirectory($archivePath, $destination) }
    $files = @(Get-ChildItem -LiteralPath $destination -Recurse -File)
    if ($files.Count -ne $expected.Count) { throw 'Unexpected or missing runtime files; nothing was overwritten' }
    foreach ($file in $files) {
        if (-not $expected.ContainsKey($file.FullName)) { throw 'Unexpected runtime file' }
        if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Runtime reparse points are not supported' }
        $entry = $expected[$file.FullName]
        if ($file.Length -ne $entry.Length) { throw 'Runtime file length mismatch' }
        $stream = $entry.Open()
        $digest = [Security.Cryptography.SHA256]::Create()
        try { $expectedHash = [BitConverter]::ToString($digest.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
        finally { $stream.Dispose(); $digest.Dispose() }
        if ((Get-LocalSha256 $file.FullName) -ne $expectedHash) { throw 'Runtime file checksum mismatch' }
    }
    Write-Output "Verified pinned runtime archive and all $($files.Count) extracted files."
} finally { $archive.Dispose() }
