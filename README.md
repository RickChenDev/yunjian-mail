# 云笺邮箱 · Yunjian Mail

**在一个 Windows 窗口里收取、阅读和回复多个邮箱的邮件。** 云笺提供中文三栏界面，支持 Outlook 个人账户、Microsoft 365、QQ 邮箱、网易 163、企微邮箱、Gmail 和自定义 IMAP/SMTP 邮箱。

[下载 Windows x64 免安装版](https://github.com/cyd142526/yunjian-mail/releases/latest/download/Yunjian-Mail-1.0.0-Windows-x64.zip) · [版本与校验文件](https://github.com/cyd142526/yunjian-mail/releases) · [完整使用手册](docs/guide.md) · [反馈问题](https://github.com/cyd142526/yunjian-mail/issues)

![云笺多账号收件箱与往来邮件边栏，使用示例账号](docs/inbox.png)

## 第一次使用

1. 下载发布页 **Assets** 中的 `Yunjian-Mail-1.0.0-Windows-x64.zip`，将整个压缩包解压到有写入权限的固定目录。GitHub 自动生成的 Source code 供开发使用。
2. 打开 `Yunjian\Yunjian.exe`。请保留同目录中的文件。本版尚未签名，建议先核对发布页的 SHA-256。
3. 点击「先用示例邮件体验」可以先试用界面。示例邮箱不会发送邮件。
4. 点击「添加邮箱」，按下表选择服务。登录成功后，在左侧选择「全部收件箱」，或展开单个账号的文件夹。
5. 按 `Alt + M` 打开主菜单，进入「设置」调整通知、启动方式、阅读位置和字号。点击窗口的 × 会收起到托盘，完全退出请用主菜单或托盘菜单。

在下载目录打开 PowerShell，计算压缩包的摘要并与同一版本的 `SHA256SUMS.txt` 核对。

```powershell
Get-FileHash .\Yunjian-Mail-1.0.0-Windows-x64.zip -Algorithm SHA256
```

## 邮箱接入

| 服务 | 登录方式 | 收信方式 |
| --- | --- | --- |
| Outlook.com、Hotmail、Microsoft 365 | 选择「使用 Microsoft 账号登录」，在系统浏览器授权，完成后回到云笺 | Microsoft Graph 定时检查 |
| QQ 邮箱 | 开启 IMAP/SMTP 并生成授权码 | IMAP IDLE 或定时检查 |
| 企微邮箱 | 输入完整邮箱地址和客户端专用密码，企业需允许第三方客户端 | IMAP IDLE 或定时检查 |
| 网易 163 | 开启客户端协议并使用授权码 | IMAP IDLE 或定时检查 |
| Gmail | 可使用符合账号策略的应用密码，Gmail API 另需配置 Google OAuth | IMAP IDLE 或 API 定时检查 |
| 其他邮箱 | 填写收发服务器、端口和服务商要求的凭据 | 取决于服务器能力 |

添加窗口提供获取授权码的快捷入口。使用 QQ 地址注册的微软账号与同地址的 QQ 邮箱可以同时存在。若要读取 Outlook 邮件，请选择 Outlook。组织账号可能需要管理员批准。

## 日常工作流

| 任务 | 操作与效果 |
| --- | --- |
| 多账号整理 | 拖动左侧账号调整顺序，重启保留。服务图标区分同名账号。右键可以收取、改显示名称、查看统计和管理文件夹。 |
| 快速找信 | 聚合每个账号收件箱最近 50 封，按日期分组。可筛选未读、置顶和标签，搜索当前页的主题或发件人。进入单独文件夹可翻页。 |
| 阅读与回复 | 支持右侧阅读、下方阅读、仅列表和独立窗口。拖动分隔线调整大小，双击恢复。可查看近期往来、回复全部、转发或作为附件转发。 |
| 正文与翻译 | 保留常见 HTML 样式、表格和内嵌图片。支持链接识别、打印预览和本地英译中，可选中文本翻译。免安装版内含模型。 |
| 分类与迁移 | 可移动邮件、添加本地标签和记事、导入或导出 EML；删除、移动及已读状态等操作可能同步到服务器。 |
| 后台收信 | 托盘运行、可选开机启动、来信合并提醒，默认隐藏发件人和主题。可调整定时检查间隔并测试通知。 |

### 附件预览

点击附件名即可预览或另存为。PDF 可缩放和翻页，图片可缩放。DOCX、PPTX 提取文字，XLSX 预览工作表数据，TXT、CSV 和 Markdown 按文本显示。复杂排版请使用原应用查看。预览单个附件上限为 32 MB。

![示例 PDF 附件预览](docs/preview.png)

### 桌面提醒

首次成功同步用于建立基准。后续收到新未读邮件时，云笺会在桌面右下角显示提醒。支持 IDLE 的邮箱会在服务器发来事件后刷新。其他邮箱按设置的间隔检查。关闭桌面通知也会停止后台定时检查和实时监听。

![通知和启动设置](docs/settings.png)

## 数据与使用边界

- 登录令牌、客户端专用密码和持久化的邮件列表缓存使用 Electron safeStorage 加密。界面偏好和账号顺序保存在当前 Windows 用户的本地配置中。免安装版仍会在本机保存用户数据。
- 移除账号会清除对应的本机登录信息。要撤销服务端授权，请在邮箱服务商的账号设置中操作。默认阻止远程图片和脚本。打开外部链接前请核对实际地址。
- 列表缓存用于加快切换，正文按需下载。尚无完整离线归档、全量历史搜索或草稿自动保存。重要邮件请另行备份。
- Outlook 发送附件总量上限为 2.5 MB，其他方式为 20 MB，服务商可能另有约束。正文转发不自动带上原附件。
- 如需升级，先完全退出云笺，再解压新版到新目录。移动程序后请重新设置开机启动。更多说明见[使用手册](docs/guide.md)。

## 从源码运行

建议使用 Windows x64、Node.js 22.22 或兼容版本及 npm。首次安装需要联网下载 Electron 和本地翻译模型。

```powershell
git clone https://github.com/cyd142526/yunjian-mail.git
cd yunjian-mail
npm ci
npm run models
npm start
```

如已下载免安装版，可将其中的 `resources/app/models/Xenova` 复制到源码目录的 `models/Xenova`，跳过模型下载。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 邮件处理、模拟 API、通知与实时监听测试 |
| `npm run test:order` | 在独立测试配置中模拟拖动并重启验证排序 |
| `npm run build` | 将 Electron、运行依赖、模型和应用文件复制到 `dist/Yunjian`，请使用空的输出目录 |

### 接入配置

发行版包含 Outlook 桌面应用的公开客户端 ID。自行发行衍生版本时，请注册自己的客户端并替换 `package.json` 的 `outlookClientId`，开发时可用 `YUNJIAN_CLIENT_ID` 覆盖。微软授权使用本机回调。Gmail API 开发可在启动前设置 `YUNJIAN_GOOGLE_ID` 和 `YUNJIAN_GOOGLE_SECRET`。请勿把密钥、授权码或令牌提交到仓库。

### 代码导览

| 模块 | 职责 |
| --- | --- |
| `index.js`、`preload.js` | Electron 窗口、托盘、进程通信及本地存储 |
| `mail.js`、`device.js`、`gmail.js` | 邮件协议、微软授权、Graph 和 Gmail API |
| `ui.js`、`tree-menu.js`、`main-menu.js` | 收件箱、账号树、写信与菜单 |
| `body.js`、`reading.js`、`attachments.js` | 正文处理、阅读与附件预览 |
| `live-inbox.js`、`inbox-alerts.js`、`notification.js` | 实时连接、提醒判断和通知窗口 |
| `translate.js`、`models.cjs` | 本地推理和模型下载 |

## 参与贡献

欢迎提交 Issue 或 Pull Request。请说明 Windows 版本、邮箱类型、复现步骤和预期结果。截图请遮盖邮箱地址、主题和正文，避免上传真实邮件、用户配置目录、授权回调地址或任何凭据。修改后请运行相关测试。

## 许可与致谢

云笺自身代码采用 [ISC 许可证](LICENSE)。第三方组件及品牌标识归各自权利人所有。项目使用 Electron、Lucide、ImapFlow、Nodemailer、PDF.js 和 Transformers.js 等组件。英译中模型来自 [Helsinki-NLP](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) 和 [Xenova](https://huggingface.co/Xenova/opus-mt-en-zh)，详见[模型说明](models/NOTICE.txt)和[模型许可证](models/LICENSE)。发行包保留第三方许可文件。
