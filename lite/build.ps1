$ErrorActionPreference="Stop"
Set-Location "$PSScriptRoot/.."
$root="dist/Yunjian-Lite"
if(Test-Path "$root/YunjianMail"){throw "构建目录含本机邮件库，已停止打包。请使用干净的构建目录。"}
$web="$root/ui"
$nuget="dist/tools/nuget.exe"
New-Item -ItemType Directory -Force $web,"dist/tools","$root/licenses"|Out-Null
if(!(Test-Path $nuget)){
 Invoke-WebRequest https://dist.nuget.org/win-x86-commandline/latest/nuget.exe -OutFile $nuget
 if((Get-AuthenticodeSignature $nuget).Status -ne 'Valid'){throw "Invalid NuGet signature"}
}
function Get-Package($name,$version,$out='dist/lib'){
 if(!(Test-Path "$out/$name.$version")){
 & $nuget install $name -Version $version -OutputDirectory $out -Framework net48 -Source https://api.nuget.org/v3/index.json -NonInteractive -Verbosity quiet
 if($LASTEXITCODE){throw $name}
 }
}
Get-Package Microsoft.Net.Compilers.Toolset 4.8.0 dist/tools
Get-Package MailKit 5.1.0
Get-Package Microsoft.Web.WebView2 1.0.4370.26
Get-Package Newtonsoft.Json 13.0.4
foreach($dep in Get-ChildItem dist/lib -Directory){
 foreach($f in 'net48','net47','net462','net461','net45'){
 $d=Join-Path $dep.FullName "lib/$f"
 if(Test-Path $d){Get-ChildItem $d -Filter *.dll|Where-Object Name -NotMatch 'Wpf|ValueTuple'|Copy-Item -Destination $root;break}
 }
 Get-ChildItem $dep.FullName -File|Where-Object Name -Match 'license|notice'|ForEach-Object {Copy-Item $_.FullName "$root/licenses/$($dep.Name)-$($_.Name)"}
}
Copy-Item dist/lib/Microsoft.Web.WebView2.*/runtimes/win-x64/native/WebView2Loader.dll $root
Get-Package SQLitePCLRaw.lib.e_sqlcipher 2.1.11 dist/crypto
Copy-Item dist/crypto/SQLitePCLRaw.lib.e_sqlcipher.2.1.11/runtimes/win-x64/native/e_sqlcipher.dll $root
$refs=Get-ChildItem $root/*.dll|Where-Object Name -notin 'WebView2Loader.dll','e_sqlcipher.dll'|ForEach-Object {"/r:$($_.FullName)"}
$runtime=Get-Item "$env:windir/Microsoft.NET/assembly/GAC_MSIL/System.Runtime/*/System.Runtime.dll" |Select-Object -First 1
$winrt=Get-Item "$env:windir/Microsoft.NET/assembly/GAC_MSIL/System.Runtime.WindowsRuntime/*/System.Runtime.WindowsRuntime.dll" |Select-Object -First 1
$sdk=Get-ChildItem "${env:ProgramFiles(x86)}/Windows Kits/10/UnionMetadata/10.*/Windows.winmd" | Sort-Object FullName -Descending|Select-Object -First 1
if(!$sdk){throw "Install Windows 10/11 SDK for Windows Hello support"}
$refs+=@("/r:$($runtime.FullName)","/r:$($winrt.FullName)","/r:$($sdk.FullName)")
$csc="dist/tools/Microsoft.Net.Compilers.Toolset.4.8.0/tasks/net472/csc.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$root/YunjianUpdate.exe" /r:System.Windows.Forms.dll /r:System.IO.Compression.dll lite/updater/Updater.cs
if($LASTEXITCODE){throw "Updater compile failed"}
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$root/YunjianLite.exe" /r:System.Net.Http.dll /r:System.Security.dll /r:System.Web.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Xml.Linq.dll $refs lite/*.cs
if($LASTEXITCODE){throw 'Compile failed'}
Copy-Item lite/*.LICENSE "$root/licenses"
Copy-Item LICENSE,lite/README.md $root
Copy-Item index.html,deals.js,today.js,safety.js,actions.js,dialogs.js,separate.html,separate.js,ui.js,body.js,tree-menu.js,workspace.js,profile.js,planner.js,main-menu.js,inbox-alerts.js,attachments.js,theme.css,style.css,classic.css,service-*.svg,yunjian.png,lite/bridge.js,features.js,features.css $web
$env:LITE_ROOT=$web
node lite/assets.cjs
if($LASTEXITCODE){throw 'Asset build failed'}
$basePath=(Resolve-Path $root).Path
Set-Content "$root/program-files.txt" "program-files.txt" -Encoding UTF8
Get-ChildItem $root -Recurse -File | ForEach-Object { $_.FullName.Substring($basePath.Length+1) } | Sort-Object | Set-Content "$root/program-files.txt" -Encoding UTF8
$size=(Get-ChildItem $root -Recurse -File|Measure-Object Length -Sum).Sum
if($size -ge 50000000){throw "Too large ($size bytes)"}
Write-Output "$size bytes"

