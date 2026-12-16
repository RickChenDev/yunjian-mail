# 开发与贡献

## 从源码构建

在 Windows x64 上准备 Node.js 22、npm、.NET Framework 4.8 和 WebView2 Runtime。在项目根目录执行下列命令。Node.js 只用于收集前端资源，用户运行客户端无需安装 Node.js。

```powershell
git clone https://github.com/RickChenDev/yunjian-mail.git
cd yunjian-mail
npm ci --ignore-scripts
npm run build
npm test
npm start
```

首次构建会从 NuGet 下载编译器和依赖。输出位于 `dist/Yunjian-Lite`，请完整保留该目录。打包前请使用干净的构建目录。测试使用临时配置和本机模拟 IMAP、SMTP 服务器，不登录真实邮箱，也不发送邮件。结果写入 `dist/lite-test.log`。

微软授权使用本机回调和 PKCE。项目包含公开的桌面客户端 ID。独立发行衍生版本请替换 `package.json` 中的 `outlookClientId`，请勿提交密码、令牌或密钥。

### 代码导览

| 模块 | 职责 |
| --- | --- |
| [Window.cs](../lite/Window.cs) | 原生窗口、托盘、WebView2 和本地数据 |
| [Commands.cs](../lite/Commands.cs) 与 [bridge.js](../lite/bridge.js) | 界面与桌面程序通信、账号管理、通知和系统操作 |
| [Mail.cs](../lite/Mail.cs) | IMAP、SMTP、实时监听、邮件解析与 EML 导入 |
| [Outlook.cs](../lite/Outlook.cs) | Microsoft 登录与 Graph 邮件操作 |
| [ui.js](../ui.js)、[tree-menu.js](../tree-menu.js)、[main-menu.js](../main-menu.js) | 收件箱、写信、排序和菜单 |
| [body.js](../body.js)、[attachments.js](../attachments.js) | 正文显示和附件预览 |
| [build.ps1](../lite/build.ps1) | 打包、第三方许可和体积检查 |

## 轻量版数据和验证

本机使用 SQLCipher 加密 SQLite 数据和 FTS5 索引，密钥通过 Windows DPAPI 保存在用户配置中。请勿手动删除配置目录或将密钥提交到仓库。迁移同步目录后原文件保留为备份。账号移除会取消待发任务并清理该账号的缓存、草稿和授权配置。完整使用手册见 [使用手册](guide.md)。

- 数据库与同步实现位于 `lite/Database.cs`、`lite/Sync.cs` 与 `lite/Cache.cs`。
- 发件队列、桌面交互和 AI 分别由 Outbox、Desktop 和 Assistant 处理。工具界面位于 features.js。
- 构建引入 SQLitePCLRaw.lib.e_sqlcipher 2.1.11 的 Windows x64 库。无需另行安装数据库服务。
- 启动参数 `--bench` 使用独立配置生成 10 万条模拟记录。参数 `--read-check` 会使用本机真实账号，只应由账号所有人主动运行，每账号最多两封，仅在隔离库验证读取。常规测试不会运行此项。

## 参与贡献

欢迎提交 Issue 或 Pull Request。请说明 Windows 版本、邮箱类型、复现步骤和预期结果。截图请遮盖邮箱地址、主题和正文，避免上传真实邮件、用户配置目录、授权回调地址或任何凭据。修改后请运行相关测试。

## 许可与致谢

云笺自身代码采用 [ISC 许可证](../LICENSE)。第三方组件及品牌标识归各自权利人所有。项目使用 Microsoft WebView2、MailKit、MimeKit、Newtonsoft.Json、Lucide、PDF.js 和 fflate。第三方许可随发行版提供。

## 构建 Windows 安装包

准备好仅含程序文件的免安装 ZIP，顶层目录为 Yunjian-Lite。先运行 npm run build 准备 NuGet，再从项目根目录执行下列命令。

```powershell
./lite/setup.ps1 -Archive ./release/portable.zip
```

脚本使用 Inno Setup 编译当前用户安装包。首次运行会下载编译器并检查数字签名。若使用代码签名，请先用可信证书签署主程序再生成 ZIP，然后给脚本传入 `-CertificateThumbprint` 指定当前用户证书库中同一张证书。脚本会核对主程序签名，为安装程序签名并检查时间戳。私钥不得提交到仓库。

## 发布一键更新

保持 package.json 版本与正式标签 vX.Y.Z 一致。使用干净构建目录，ZIP 内保留顶层 Yunjian-Lite 文件夹及 program-files.txt 清单。由同一份 ZIP 构建安装版。在 GitHub Release 草稿先上传 Yunjian-Lite-X.Y.Z-Windows-x64.zip 和 Yunjian-Lite-X.Y.Z-Windows-x64-Setup.exe，确认两个资产都有 SHA-256 digest 后再标为最新正式版。为兼容旧版，继续提供 SHA256SUMS.txt。客户端只读取固定仓库最新正式版，点击更新时再核对版本及校验值。校验值与包来自同一发布渠道，不能代替独立代码签名。

在构建主程序和安装包后，运行 ./lite/updater/test.ps1。测试在 dist 独立目录内使用模拟主程序及无注册表写入的测试安装程序，验证正常升级、损坏包拒绝与启动失败回滚。已发布的旧客户端需先手动升级一次才能使用新入口。

构建应用锁还需要安装 Windows 10 或 11 SDK（Windows.winmd）和 .NET Framework 4.8，终端用户无需安装 SDK。
