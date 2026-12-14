# 云笺邮箱 · 本地开发版 1.4.0

### 桌面主题与易用性

设置中可切换深色、浅色、跟随系统与三种列表密度。支持 Ctrl+Alt+M 唤出、Ctrl+R 回复、Ctrl+Shift+F 转发、验证码复制和未读角标。默认不联网检查更新，可手动检查 GitHub Release；经用户操作后下载并校验 SHA-256，保留旧版本。

### 邮件管理、附件中心和收信规则

点击「管理」使用快速筛选、重要联系人、账号偏好、附件中心、收信规则和提醒。按 Ctrl 或 Shift 多选，支持拖到同账号文件夹。规则默认关闭，开启后只对完成首次同步后到达的新信执行。

### 富文本写信与本地发件箱

编辑后 0.9 秒自动保存草稿。发件箱支持继续编辑、定时发送和提交前撤销。默认延迟 10 秒，签名及延迟可从发件箱设置。发送结果不确定或错过定时均不会自动重试。

### 加密邮件库与全局搜索

打开「同步中心」查看进度、暂停、继续或迁移邮件库，点击「筛选」跨文件夹查找历史邮件。默认使用 E:\YunjianMail，无 E 盘时保存在本地用户目录。全量正文同步与附件缓存分开，关通知仍可收取。IMAP 对账 UID 与标志，只取新正文。Outlook 使用增量链接。

**在一个 Windows 窗口里收取、阅读和回复多个邮箱的邮件。** 云笺提供中文三栏界面，支持 Outlook 个人账户、Microsoft 365、QQ 邮箱、网易 163、企微邮箱、Gmail 和自定义 IMAP/SMTP 邮箱。

[下载 Windows x64 免安装版](https://github.com/cyd142526/yunjian-mail/releases/download/v1.0.1/Yunjian-Lite-1.0.1-Windows-x64.zip) · [版本与校验文件](https://github.com/cyd142526/yunjian-mail/releases) · [完整使用手册](docs/guide.md) · [反馈问题](https://github.com/cyd142526/yunjian-mail/issues)

**程序解压后约 10.4 MB**，采用 C#、WinForms 和系统 WebView2。首次运行不会下载 Electron 或模型。运行环境为 Windows x64、.NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。系统共享组件、用户数据和邮箱缓存单独计量。

![云笺轻量版的示例收件箱](docs/reader-lite.png)

> 从 [v1.0.0 完整版](https://github.com/cyd142526/yunjian-mail/releases/tag/v1.0.0) 升级时，请重新添加账号。轻量版使用单独的数据目录。旧版的本地标签、记事和配置不会自动迁移。需要离线英译中、手机扫码或 Gmail API 时可继续使用旧版。

## 第一次使用

1. 下载发布页 **Assets** 中的 `Yunjian-Lite-1.0.1-Windows-x64.zip`，将整个压缩包解压到有写入权限的固定目录。GitHub 自动生成的 Source code 供开发使用。
2. 打开 `Yunjian-Lite\YunjianLite.exe`。请保留同目录中的文件。本版尚未签名，建议先核对发布页的 SHA-256。
3. 点击「先用示例邮件体验」可以先试用界面。示例邮箱不会发送邮件。
4. 点击「添加邮箱」，按下表选择服务。登录成功后，在左侧选择「全部收件箱」，或展开单个账号的文件夹。
5. 按 `Alt + M` 打开主菜单，进入「设置」调整通知、启动方式、阅读位置和字号。点击窗口的 × 会收起到托盘，完全退出请用主菜单或托盘菜单。

在下载目录打开 PowerShell，计算压缩包的摘要并与同一版本的 `SHA256SUMS.txt` 核对。

```powershell
Get-FileHash .\Yunjian-Lite-1.0.1-Windows-x64.zip -Algorithm SHA256
```

## 邮箱接入

| 服务 | 登录方式 | 收信方式 |
| --- | --- | --- |
| Outlook.com、Hotmail、Microsoft 365 | 选择「使用 Microsoft 账号登录」，在系统浏览器授权，完成后回到云笺 | Microsoft Graph 定时检查 |
| QQ 邮箱 | 开启 IMAP/SMTP 并生成授权码 | IMAP IDLE 或定时检查 |
| 企微邮箱 | 输入完整邮箱地址和客户端专用密码，企业需允许第三方客户端 | IMAP IDLE 或定时检查 |
| 网易 163 | 开启客户端协议并使用授权码 | IMAP IDLE 或定时检查 |
| Gmail | 使用 Google 应用密码，需要账号允许 | IMAP IDLE 或定时检查 |
| 其他邮箱 | 填写收发服务器、端口和服务商要求的凭据 | 取决于服务器能力 |

添加窗口提供获取授权码的快捷入口。使用 QQ 地址注册的微软账号与同地址的 QQ 邮箱可以同时存在。若要读取 Outlook 邮件，请选择 Outlook。组织账号可能需要管理员批准。

## 日常工作流

| 任务 | 操作与效果 |
| --- | --- |
| 多账号整理 | 拖动左侧账号调整顺序，重启保留。服务图标区分同名账号。右键可以收取、改显示名称、查看统计和管理文件夹。 |
| 快速找信 | 聚合每个账号收件箱最近 50 封，按日期分组。可筛选未读、置顶和标签，搜索当前页的主题或发件人。进入单独文件夹可翻页。 |
| 阅读与回复 | 支持右侧阅读、下方阅读、仅列表和独立窗口。拖动分隔线调整大小，双击恢复。可查看近期往来、回复全部、转发或作为附件转发。 |
| 正文与链接 | 保留常见 HTML 样式、表格和内嵌图片。支持链接识别和打印预览，外部链接打开前要求确认。 |
| 分类与迁移 | 可移动邮件、添加本地标签和记事、导入或导出 EML；删除、移动及已读状态等操作可能同步到服务器。 |
| 后台收信 | 托盘运行、可选开机启动、Windows 托盘通知，默认隐藏发件人和主题。可调整定时检查间隔并测试通知。 |

### 附件预览

点击附件名即可预览或另存为。PDF 可缩放和翻页，图片可缩放。DOCX、PPTX 提取文字，XLSX 预览工作表数据，TXT、CSV 和 Markdown 按文本显示。复杂排版请使用原应用查看。预览单个附件上限为 32 MB。


### 桌面提醒

首次成功同步用于建立基准。后续收到新未读邮件时，云笺会在桌面右下角显示提醒。支持 IDLE 的邮箱会在服务器发来事件后刷新。其他邮箱按设置的间隔检查。关闭桌面通知也会停止后台定时检查和实时监听。


## 数据与使用边界

- 登录令牌、客户端专用密码和持久化的邮件列表缓存使用 Windows DPAPI 按当前用户加密。界面偏好和账号顺序保存在当前 Windows 用户的本地配置中。免安装版仍会在本机保存用户数据。
- 移除账号会清除对应的本机登录信息。要撤销服务端授权，请在邮箱服务商的账号设置中操作。默认阻止远程图片和脚本。打开外部链接前请核对实际地址。
- 列表缓存用于加快切换，正文按需下载。尚无完整离线归档、全量历史搜索或草稿自动保存。重要邮件请另行备份。
- Outlook 发送附件总量上限为 2.5 MB，其他方式为 20 MB，服务商可能另有约束。正文转发不自动带上原附件。
- 如需升级，先完全退出云笺，再解压新版到新目录。移动程序后请重新设置开机启动。更多说明见[使用手册](docs/guide.md)。

## 体积变化

| 文件类别 | v1.0.0 解压后的大小 |
| --- | ---: |
| Electron 主执行文件与附属运行库 | 357.63 MiB |
| 离线翻译模型、推理和相关图像库 | 302.80 MiB |
| PDF.js 与原生画布组件 | 72.94 MiB |
| 邮件和其他依赖 | 23.32 MiB |
| 云笺应用代码与资源 | 0.22 MiB |

v1.0.1 改用系统 WebView2 渲染本地界面，使用 MailKit、MimeKit 和 Microsoft Graph 处理邮件。附件预览只保留使用的 PDF.js 和 fflate 文件。未包含离线翻译。程序文件合计约 9.9 MiB，构建脚本要求输出小于 50,000,000 字节。

## 从源码构建

在 Windows x64 上准备 Node.js 22、npm、.NET Framework 4.8 和 WebView2 Runtime。在项目根目录执行下列命令。Node.js 只用于收集前端资源，用户运行客户端无需安装 Node.js。

```powershell
git clone https://github.com/cyd142526/yunjian-mail.git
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
| [Window.cs](lite/Window.cs) | 原生窗口、托盘、WebView2 和本地数据 |
| [Commands.cs](lite/Commands.cs) 与 [bridge.js](lite/bridge.js) | 界面与桌面程序通信、账号管理、通知和系统操作 |
| [Mail.cs](lite/Mail.cs) | IMAP、SMTP、实时监听、邮件解析与 EML 导入 |
| [Outlook.cs](lite/Outlook.cs) | Microsoft 登录与 Graph 邮件操作 |
| [ui.js](ui.js)、[tree-menu.js](tree-menu.js)、[main-menu.js](main-menu.js) | 收件箱、写信、排序和菜单 |
| [body.js](body.js)、[attachments.js](attachments.js) | 正文显示和附件预览 |
| [build.ps1](lite/build.ps1) | 打包、第三方许可和体积检查 |

## 参与贡献

欢迎提交 Issue 或 Pull Request。请说明 Windows 版本、邮箱类型、复现步骤和预期结果。截图请遮盖邮箱地址、主题和正文，避免上传真实邮件、用户配置目录、授权回调地址或任何凭据。修改后请运行相关测试。

## 许可与致谢

云笺自身代码采用 [ISC 许可证](LICENSE)。第三方组件及品牌标识归各自权利人所有。项目使用 Microsoft WebView2、MailKit、MimeKit、Newtonsoft.Json、Lucide、PDF.js 和 fflate。第三方许可随发行版提供。
