[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath($OutputDirectory)
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')).TrimEnd('\')
if ($target.StartsWith($repository + '\', [StringComparison]::OrdinalIgnoreCase) -or $target -eq $repository) { throw 'Development private keys must remain outside source.' }
if (Test-Path -LiteralPath $target) { throw 'Refusing existing output directory.' }
New-Item -ItemType Directory -Path $target | Out-Null
# Set the ACL before creating any secret, including on Windows PowerShell 5.1.
$acl = New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl.SetOwner($identity)
foreach ($sid in @($identity, (New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))) {
  $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  $acl.AddAccessRule($rule)
}
if ($PSVersionTable.PSVersion.Major -le 5) {
  [IO.Directory]::SetAccessControl($target, $acl)
} else {
  [IO.FileSystemAclExtensions]::SetAccessControl((New-Object IO.DirectoryInfo($target)), $acl)
}
& node (Join-Path $PSScriptRoot 'prepare-dev-authority.mjs') $target
if ($LASTEXITCODE -ne 0) { throw 'Development authority preparation failed. Preserve the directory for inspection.' }
Write-Output 'Prepared development-only authority material with restricted ACLs. No keys printed or device provisioned.'
