param([Parameter(Mandatory)][string]$Archive, [string]$CertificateThumbprint)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$archivePath=(Resolve-Path -LiteralPath $Archive).Path
$iscc="$root\dist\tools\Tools.InnoSetup.6.7.3\tools\ISCC.exe"
if(!(Test-Path $iscc)){
  & "$root\dist\tools\nuget.exe" install Tools.InnoSetup -Version 6.7.3 -OutputDirectory "$root\dist\tools" -Source https://api.nuget.org/v3/index.json -NonInteractive
  if($LASTEXITCODE){throw 'Inno Setup download failed'}
}
if((Get-AuthenticodeSignature $iscc).Status -ne 'Valid'){throw 'Invalid compiler signature'}
$out=New-Item -ItemType Directory -Path "$root\dist\setup-$([guid]::NewGuid().ToString('N'))"
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($archivePath,$out.FullName)
$src="$out\Yunjian-Lite"
$version=(Get-Content "$src\ui\version.txt" -Raw).Trim()
if($version -notmatch '^\d+\.\d+\.\d+$' -or !(Test-Path "$src\YunjianLite.exe")){throw 'Invalid application archive'}
$files=Get-ChildItem $src -Recurse -Force -File
if(($files|Measure-Object Length -Sum).Sum -ge 50000000 -or $files.FullName -match 'YunjianMail[\\/]|\.dat$|\.db|\.key$|\.mail$|\.eml$|\.log$|\.env$'){throw 'Check archive for user data'}
# Wrap the existing 64px PNG in a Windows icon directory.
$png=[IO.File]::ReadAllBytes("$src\ui\yunjian.png")
$ico=[byte[]](0,0,1,0,1,0,64,64,0,0,1,0,32,0)+[BitConverter]::GetBytes([int]$png.Length)+[BitConverter]::GetBytes(22)+$png
[IO.File]::WriteAllBytes("$out\yunjian.ico",$ico)
if($CertificateThumbprint){
  $cert=Get-Item "Cert:\CurrentUser\My\$CertificateThumbprint"
  $signature=Get-AuthenticodeSignature "$src\YunjianLite.exe"
  if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $cert.Thumbprint){throw 'Sign the portable app with the chosen certificate before packaging'}
}
& $iscc /Qp "/DVersion=$version" "/DPayload=$src" "/DOutput=$out" "$PSScriptRoot\setup.iss"
if($LASTEXITCODE){throw 'Installer build failed'}
$setup="$out\Yunjian-Lite-$version-Windows-x64-Setup.exe"
if($CertificateThumbprint){
  $signature=Set-AuthenticodeSignature -FilePath $setup -Certificate $cert -HashAlgorithm SHA256 -TimestampServer http://timestamp.digicert.com
  if($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate){throw 'Setup signing failed'}
}
Write-Output $setup
