[Setup]
AppId=YunjianLite
AppName=云笺邮箱
AppVersion={#Version}
AppPublisher=Yunjian Mail contributors
AppPublisherURL=https://github.com/RickChenDev/yunjian-mail
AppSupportURL=https://github.com/RickChenDev/yunjian-mail/issues
DefaultDirName={localappdata}\Programs\YunjianLite
DisableDirPage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=Yunjian-Lite-{#Version}-Windows-x64-Setup
OutputDir={#Output}
SetupIconFile={#Output}\yunjian.ico
UninstallDisplayIcon={app}\yunjian.ico
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no
RestartApplications=no
MinVersion=10.0

[Tasks]
Name: desktopicon; Description: "创建桌面快捷方式"; Flags: unchecked

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
Source: "{#Output}\yunjian.ico"; DestDir: "{app}"; Flags: ignoreversion

[INI]
Filename: "{app}\installed.flag"; Section: "Setup"; Key: "Name"; String: "YunjianLite"; Flags: uninsdeleteentry uninsdeletesectionifempty

[UninstallDelete]
Type: files; Name: "{app}\installed.flag"

[Icons]
Name: "{userprograms}\云笺邮箱"; Filename: "{app}\YunjianLite.exe"; IconFilename: "{app}\yunjian.ico"
Name: "{userdesktop}\云笺邮箱"; Filename: "{app}\YunjianLite.exe"; IconFilename: "{app}\yunjian.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\YunjianLite.exe"; Description: "启动云笺邮箱"; Flags: nowait postinstall skipifsilent

[Messages]
SetupAppTitle=安装
SetupWindowTitle=安装 %1
UninstallAppTitle=卸载
UninstallAppFullTitle=卸载 %1
ConfirmTitle=确认
ButtonBack=上一步(&B)
ButtonNext=下一步(&N)
ButtonInstall=安装(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonNo=否(&N)
ButtonFinish=完成
ButtonBrowse=浏览…
ButtonWizardBrowse=浏览…
ButtonNewFolder=新建文件夹
BrowseDialogTitle=选择文件夹
BrowseDialogLabel=选择安装位置，然后点击「确定」。
WizardSelectDir=选择安装位置
SelectDirDesc=将 [name] 安装到哪个文件夹？
SelectDirLabel3=安装程序将把 [name] 安装到以下文件夹。
SelectDirBrowseLabel=请选择当前用户可写的目录。若已在使用免安装版，请从托盘退出旧程序，并保留原有邮件库。
DiskSpaceMBLabel=安装需要至少 [mb] MB 可用空间，邮件数据另计。
DirExistsTitle=文件夹已存在
DirExists=文件夹 %1 已存在。是否继续安装到此目录？
WizardSelectTasks=快捷方式
SelectTasksDesc=选择快捷方式
SelectTasksLabel2=安装后可从开始菜单打开 [name]。
WizardReady=准备安装
ReadyLabel1=即将为当前用户安装 [name]。
ReadyLabel2a=点击「安装」继续，或返回检查设置。
ReadyLabel2b=点击「安装」继续。
ReadyMemoDir=安装目录
ReadyMemoTasks=附加任务
WizardPreparing=正在准备安装
PreparingDesc=正在准备安装 [name]。
WizardInstalling=正在安装
InstallingLabel=正在安装 [name]，请稍候。
StatusCreateDirs=正在创建目录…
StatusExtractFiles=正在解压程序文件…
StatusCreateIcons=正在创建快捷方式…
StatusCreateRegistryEntries=正在登记应用…
StatusSavingUninstall=正在保存卸载信息…
StatusRunProgram=正在完成安装…
FinishedHeadingLabel=[name] 安装完成
FinishedLabel=已安装 [name]，可从开始菜单启动。
ClickFinish=点击「完成」退出安装程序。
ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成。确定退出吗？
ConfirmUninstall=确定卸载 %1 吗？本地邮件库和账号配置将保留。
UninstallStatusLabel=正在卸载 %1，请稍候。
UninstalledAll=已卸载 %1。邮件库和账号配置已保留。
UninstalledMost=已卸载 %1。部分文件仍保留在原目录。

[Code]
procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Command: String;
  RunKey: String;
begin
  RunKey := 'Software\Microsoft\Windows\CurrentVersion\Run';
  if (Step = usPostUninstall) and RegQueryStringValue(HKCU, RunKey, 'YunjianLite', Command) then
    if CompareText(Command, '"' + ExpandConstant('{app}\YunjianLite.exe') + '" --tray') = 0 then
      RegDeleteValue(HKCU, RunKey, 'YunjianLite');
end;
