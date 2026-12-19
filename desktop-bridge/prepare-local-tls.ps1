param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$destination=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $destination){throw 'Use a new private development directory; existing keys are never overwritten.'}
New-Item -ItemType Directory -Path $destination | Out-Null
$identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $destination /inheritance:r /grant:r "${identity}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Private development directory ACL could not be established.'}
$rsa=[Security.Cryptography.RSA]::Create(2048)
try {
 $request=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Malvin Phase 8 Loopback Development',$rsa,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
 $san=[Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new();$san.AddDnsName('localhost');$san.AddIpAddress([Net.IPAddress]::Loopback);$request.CertificateExtensions.Add($san.Build())
 $certificate=$request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-5),[DateTimeOffset]::UtcNow.AddDays(1))
 [IO.File]::WriteAllText((Join-Path $destination 'certificate.pem'),$certificate.ExportCertificatePem())
 [IO.File]::WriteAllText((Join-Path $destination 'private-key.pem'),$rsa.ExportPkcs8PrivateKeyPem())
 Write-Output 'Created short-lived loopback development TLS material; no existing signing keys changed and no secret values printed.'
} finally {$rsa.Dispose()}
