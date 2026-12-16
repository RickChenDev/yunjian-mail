# Runs in a new sandbox with a disposable stand-in app. No mailbox, shortcuts or uninstall registration.
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$csc="$root/dist/tools/Microsoft.Net.Compilers.Toolset.4.8.0/tasks/net472/csc.exe"
$iscc="$root/dist/tools/Tools.InnoSetup.6.7.3/tools/ISCC.exe"
$test=New-Item -ItemType Directory "$root/dist/test-update-$([guid]::NewGuid().ToString('N'))"
$src=New-Item -ItemType Directory "$test/payload/Yunjian-Lite/ui"
$payload=$src.Parent.FullName
@'
using System;
using System.Threading;
using System.IO;
class Demo {
    static void Main(string[] args) {
        if(args.Length==0 || File.Exists("fail-launch"))return;
        EventWaitHandle.OpenExisting(@"Local\YunjianReady"+args[1]).Set();
    }
}
'@ | Set-Content "$test/Demo.cs" -Encoding UTF8
& $csc /nologo /target:winexe "/out:$payload/YunjianLite.exe" "$test/Demo.cs"
if($LASTEXITCODE){throw "fixture"}
& $csc /nologo /target:winexe /define:TEST_UPDATE /r:System.Windows.Forms.dll /r:System.IO.Compression.dll "/out:$payload/YunjianUpdate.exe" "$PSScriptRoot/Updater.cs"
if($LASTEXITCODE){throw "updater"}
Set-Content "$src/version.txt" '2.0.0' -Encoding ascii
Set-Content "$src/index.html" 'new'
Set-Content "$payload/program-files.txt" @('program-files.txt','ui\version.txt','ui\index.html','YunjianLite.exe','YunjianUpdate.exe') -Encoding ascii
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($payload,"$test/package.zip",[IO.Compression.CompressionLevel]::Optimal,$true)
@'
[Setup]
AppName=Yunjian Test
AppVersion=2.0.0
DefaultDirName={localappdata}\UnusedTestPath
PrivilegesRequired=lowest
Uninstallable=no
UsePreviousAppDir=no
CloseApplications=no
OutputDir=.
OutputBaseFilename=setup
[Files]
Source: "payload\Yunjian-Lite\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
'@ | Set-Content "$test/test.iss" -Encoding ascii
& $iscc /Q "$test/test.iss"
if($LASTEXITCODE){throw 'setup fixture'}
foreach($mode in 'zip','setup'){
    foreach($scenario in 'success','badHash','rollback'){
        $dir=New-Item -ItemType Directory "$test/$mode $scenario 云笺"
        $work=New-Item -ItemType Directory "$test/$([guid]::NewGuid().ToString('N'))"
        Copy-Item "$payload/*" $dir -Recurse
        Set-Content "$dir/ui/version.txt" '1.0.0' -Encoding ascii
        Set-Content "$dir/ui/index.html" 'old'
        New-Item -ItemType Directory "$dir/YunjianMail" |Out-Null
        Set-Content "$dir/YunjianMail/keep.txt" 'keep'
        if($scenario -eq 'rollback'){Set-Content "$dir/fail-launch" '1'}
        $pkg=if($mode -eq 'zip'){'package.zip'}else{'setup.exe'}
        Copy-Item "$test/$pkg","$dir/YunjianUpdate.exe" $work
        $hash=if($scenario -eq 'badHash'){'0'*64}else{(Get-FileHash "$work/$pkg").Hash}
        $p=Start-Process "$work/YunjianUpdate.exe" -ArgumentList "2147483646 ""$dir"" 2.0.0 $hash $mode" -PassThru -WindowStyle Hidden
        if(!$p.WaitForExit(45000)){throw 'timeout'}
        $expected=if($scenario -eq 'success'){'new'}else{'old'}
        if(($p.ExitCode -eq 0) -ne ($scenario -eq 'success') -or (Get-Content "$dir/ui/index.html") -ne $expected -or (Get-Content "$dir/YunjianMail/keep.txt") -ne 'keep'){
            Get-Content "$work/result.txt" -ErrorAction SilentlyContinue
            throw "$mode $scenario failed $($p.ExitCode)"
        }
        if($scenario -eq 'rollback' -and !(Select-String -Quiet -LiteralPath "$work/result.txt" -Pattern '新版启动失败')){throw 'rollback not exercised'}
        Write-Output "$mode $scenario PASS"
    }
}
