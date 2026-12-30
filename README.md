# 便签 Notepaper

简洁顺手的跨平台桌面便签应用：Electron + Vue 3 + TypeScript + Tailwind CSS。

![Notepaper 界面预览](docs/preview.png)

## 功能

- 两栏布局：左侧便签列表，右侧编辑区；窗口尺寸与位置自动记忆
- 新建、编辑、删除便签（删除后 6 秒内可撤销）
- 自动保存：输入即同步到主进程，主进程防抖原子写入磁盘，退出前强制落盘
- 实时搜索标题与正文
- 置顶（置顶优先排序）、6 种便签颜色
- 悬浮置顶便签：点击编辑区顶部「悬浮」可将便签弹出为无边框、圆角、默认置顶的小窗
  - 小窗可直接编辑标题与正文，与主窗口实时双向同步
  - 小窗可拖动，拖动右下角可调整大小并记住尺寸；标题栏图钉按钮可切换是否置顶；提供改色、回到主窗口、关闭按钮
  - 自动记住悬浮中的便签、位置与置顶状态，重启后恢复；删除便签时自动关闭对应小窗
  - 主题、字体预设、自定义字体与字号在主窗与小窗间实时同步
- 深色模式：跟随系统 / 浅色 / 深色
- Jira 集成（可选）：
  - 在设置中配置 Atlassian Jira 站点地址、邮箱和 API Token 后，左侧列表顶部会出现「Jira 未完成」特殊便签（不可编辑、不可删除，不写入 `notes.json`）
  - 默认列出分配给我且未完成的 ticket（`assignee = currentUser() AND statusCategory != Done`），支持自定义 JQL
  - 展示 key、标题、状态、类型、优先级与截止日期，点击在系统浏览器中打开 Jira 链接
  - 选中特殊便签后可在编辑区点击「悬浮」弹出 Jira 置顶小窗；小窗可拖动、拖动右下角调整大小并记住尺寸，标题栏图钉按钮可切换是否置顶，支持刷新、打开主窗口或关闭，关闭小窗后特殊便签仍保留
  - 首次连接测试成功会自动弹出小窗；关闭后不再强行弹出；重启恢复上次开关状态、位置与置顶状态；主题、字体与字号同步
  - 每 5 分钟自动刷新，支持手动刷新；清除 Jira 配置时自动关闭小窗并移除特殊便签
- 系统托盘：应用只在托盘显示，主窗口和悬浮小窗都不在任务栏出现（macOS 不显示 Dock 图标）；点击主窗口关闭按钮时隐藏到托盘继续运行，点击托盘图标或菜单「显示主窗口」恢复；托盘菜单「退出 Notepaper」真正退出（同时关闭悬浮小窗并保存数据）
  - 最小化按钮仍正常最小化，可通过托盘图标恢复；托盘不可用时会自动回退为在任务栏显示主窗口，避免窗口失联
- 开机自动启动：在设置中开启后，登录系统时自动启动应用并恢复上次的悬浮便签与 Jira 小窗（仅打包后的应用支持）
- 快捷键：`Ctrl/Cmd+N` 新建便签，`Ctrl/Cmd+F` 聚焦搜索，`Esc` 关闭设置 / 清空搜索
- 中英文混排字体：
  - 内置「系统默认 / 现代黑体 / 书卷宋体 / 柔和圆体 / 等宽字体」5 种预设，英文字体优先、中文自动回退
  - 支持导入自定义字体文件（`.ttf` / `.otf` / `.woff` / `.woff2`），保存在本机并可随时删除
  - 字号 12–28 px 可调
- 便签数据仅保存在本机；Jira 集成仅在配置后访问你填写的 Jira 站点

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面壳 | Electron（`electron-vite` 构建，主进程 / preload / 渲染进程分离） |
| 界面 | Vue 3（组合式 API）+ TypeScript + Vite + Tailwind CSS v4 |
| 本地存储 | 主进程写 `userData` 下的 JSON 文件（原子写入 + 防抖） |
| 自定义字体 | 导入文件复制到 `userData/fonts`，通过 `notepaper-font://` 自定义协议加载为 `@font-face` |
| 打包 | `electron-builder`（Linux AppImage/deb、Windows NSIS、macOS dmg） |

## 开发

要求 Node.js 20+（开发环境使用 Node 24）。

```bash
npm install
# 若 Electron 二进制下载失败，可使用镜像：
# ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js

npm run dev        # 启动开发模式（HMR）
npm run typecheck  # 类型检查
npm run build      # 类型检查 + 生产构建
npm run dist       # 构建并打包当前平台安装包（输出到 release/）
```

> 说明：npm 11 默认会拦截安装脚本，若 `electron` 二进制未自动下载，执行上面带镜像的命令即可。

## 打包与分发

打包使用 `electron-builder`（配置见 `electron-builder.yml`），产物输出到 `release/`：

```bash
npm run dist:linux  # Linux：AppImage 与 deb
npm run dist:win    # Windows：NSIS 安装包（.exe）
npm run dist:mac    # macOS：dmg
npm run dist        # 当前平台
npm run dist:mac -- --universal  # macOS：同时兼容 Apple Silicon 与 Intel
```

- 仅本地验证时可使用 `npx electron-builder --linux --dir`，生成 `release/linux-unpacked/` 目录版；正式分发请使用 `npm run dist:*` 生成安装包。
- 平台限制：`electron-builder` 不支持在 Linux / Windows 上生成 macOS 包，`npm run dist:mac` 必须在 macOS 上执行（或使用 GitHub Actions 的 `macos-latest` runner）；Windows 安装包建议在 Windows 上构建（在 Linux 上交叉构建通常需要 Wine）；Linux 的 AppImage / deb 可在 Linux 上直接构建。
- macOS 未配置 Apple 代码签名与 notarization 时，其他 Mac 首次打开会提示「无法验证开发者」：可右键点击应用选择「打开」，或执行 `xattr -dr com.apple.quarantine /Applications/Notepaper.app`；正式对外分发建议配置 Developer ID 签名与公证。Windows 未签名时 SmartScreen 会提示未知发布者，需点击「更多信息 → 仍要运行」。
- 分发方式：将对应平台的安装包放到共享盘、内网下载页或 GitHub Releases（例如推送 `v*` tag 后创建 Release，上传 `release/` 下的安装包）。目前未接入应用内自动更新，用户需手动下载新版本。
- 安装包不包含本地便签数据与 Jira 配置；`integrations.json` 中的 API Token 仅保存在用户本机，每个用户首次使用需自行配置 Jira。
- 后续可添加 GitHub Actions 工作流，在 `ubuntu-latest`、`windows-latest`、`macos-latest` 上分别构建三平台安装包并上传 Release。

## 字体说明

- 字体设置位于右上角「设置」→「便签字体」。
- 内置预设均为完整的回退字体栈：拉丁字符优先使用预设英文字体，中文字符回退到系统可用的中文字体（PingFang SC、微软雅黑、Noto Sans CJK 等）。
- 导入自定义字体后会立即应用到便签内容，并出现在「我的字体」列表中；列表同时展示该字体的中英文预览。
- 自定义字体文件复制到 `userData/fonts/`，元数据记录在 `userData/fonts.json`。删除字体时同步删除文件；若正在使用该字体会自动恢复为「系统默认」。
- 字体缺少中文字形时会自动回退到系统字体，不会出现方框乱码。
- 字体只作用于便签内容区域（列表预览、标题、正文），界面控件保持系统字体。

## Jira 集成说明

- 入口：右上角「设置」→「集成」→「Atlassian Jira」。
- 需要填写：
  - **站点地址**：例如 `https://your-site.atlassian.net`
  - **邮箱**：Atlassian 账号邮箱
  - **API Token**：在 Atlassian 账号安全设置中创建的 API Token（Basic Auth 方式）
  - **JQL 筛选条件**（可选）：留空时使用默认 `assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC`，可改为任意 Jira JQL
- 点击「保存并测试」会先保存配置，再调用 `/rest/api/3/myself` 验证凭据；成功后侧栏出现特殊便签并拉取未完成 ticket，首次连接成功会自动弹出 Jira 悬浮小窗。拉取使用 `/rest/api/3/search/jql`（Jira 已移除旧 `/rest/api/3/search` 接口）。
- 特殊便签位于侧栏列表顶部，显示未完成数量；搜索便签时隐藏。选中后编辑区展示 ticket 列表，支持刷新与每 5 分钟自动刷新；点击条目在系统浏览器中打开 `{站点地址}/browse/{key}`。
- 特殊便签不可编辑、不可删除，也不会写入 `notes.json`。编辑区工具栏可开关 Jira 悬浮小窗；小窗无删除按钮，关闭后特殊便签仍保留。
- 小窗开关状态、位置与尺寸记录在 `userData/special-windows.json`，重启后恢复；关闭小窗后不会因后续修改配置而强行弹出，清除配置后重新连接视为首次连接。
- 凭据只保存在本机 `userData/integrations.json`（文件权限为 `600`，Windows 下由系统用户目录权限保护），不会写入代码仓库，也不会回传给渲染层或写入日志；API Token 以明文保存在该文件中，建议使用专用 token，可随时在设置中「清除配置」。
- 设置中「清除配置」会删除本机保存的 Jira 配置与 token，自动关闭 Jira 悬浮小窗并移除特殊便签。

## 启动与托盘

- 「设置 → 启动 → 关闭主窗口时最小化到托盘」默认开启：点击主窗口关闭按钮后隐藏到系统托盘，应用与悬浮便签、Jira 小窗继续在后台运行；关闭该开关后，点击关闭按钮将直接退出应用。
- 任务栏 / Dock：托盘可用时，主窗口与悬浮小窗均不显示任务栏条目，只保留托盘图标；Windows 使用 `skipTaskbar`，Linux X11 通过 EWMH `_NET_WM_STATE_SKIP_TASKBAR` 请求窗口管理器隐藏（窗口显示后自动重试），macOS 同时隐藏 Dock 图标。最小化按钮仍会最小化窗口，可从托盘恢复。托盘不可用时主窗口会自动保留任务栏图标。
- Linux Wayland：原生 Wayland 下没有通用的「跳过任务栏」协议，是否显示任务栏条目由桌面环境（compositor）决定；XWayland 窗口仍会尝试通过 X11 EWMH 隐藏。
- 托盘交互：点击托盘图标显示并聚焦主窗口；右键菜单提供「显示主窗口」与「退出 Notepaper」。主窗口隐藏或最小化后，悬浮小窗的「回到主窗口」按钮也能重新显示主窗口。
- 开机自动启动入口：右上角「设置」→「启动」→「开机自动启动」开关，状态以操作系统实际配置为准。
- 开机自启在 Linux：在 `~/.config/autostart/notepaper.desktop` 写入或删除 XDG autostart 配置；AppImage 运行时使用 `.AppImage` 文件本身路径作为 `Exec`。
- 开机自启在 Windows / macOS：通过系统登录项（`app.setLoginItemSettings` / `app.getLoginItemSettings`）配置，可分别用任务管理器「启动应用」或系统设置「登录项与扩展」查看。
- 开机自启仅打包后的应用可启用；`npm run dev` 开发模式下选项会禁用并提示。
- Linux 托盘依赖桌面环境的系统托盘（AppIndicator / StatusNotifier）支持，部分桌面环境（如原生 GNOME）可能需要安装托盘扩展；若托盘创建失败，应用会自动降级为在任务栏显示主窗口，且点击关闭按钮即退出，避免窗口隐藏后无法恢复。

## 数据存储位置

所有数据保存在 Electron 的 `userData` 目录（Linux 为 `~/.config/notepaper/`，Windows 为 `%APPDATA%/notepaper/`，macOS 为 `~/Library/Application Support/notepaper/`）：

- `notes.json` — 便签数据
- `settings.json` — 主题、字体预设、字号、关闭主窗口时是否最小化到托盘
- `fonts.json` 与 `fonts/` — 导入的字体元数据与字体文件
- `window-state.json` — 窗口尺寸与位置
- `floating-windows.json` — 当前悬浮便签及其小窗位置、尺寸与置顶状态
- `special-windows.json` — Jira 悬浮小窗的开关状态、位置、尺寸与置顶状态
- `integrations.json` — 集成配置（Jira 站点地址、邮箱、API Token、JQL）

## 项目结构

```
src/
├─ main/          主进程：窗口、菜单、IPC、JSON 存储、字体导入、悬浮小窗与广播
│  ├─ autostart.ts   开机自动启动配置（系统登录项 / XDG autostart）
│  ├─ tray.ts        系统托盘图标与菜单
│  ├─ taskbar.ts     Linux X11 下通过 EWMH 隐藏任务栏条目
│  ├─ integrations/  集成配置存储（store.ts）、Jira API 封装（jira.ts）与 IPC 注册（index.ts）
│  └─ jira-window.ts  Jira 特殊便签悬浮小窗管理（状态、位置与恢复）
├─ preload/       contextBridge 暴露 window.api（notes / settings / fonts / floating / integrations / jiraWindow / app / shell / events）
├─ shared/        主进程与渲染进程共享的类型和 IPC 常量
└─ renderer/      Vue 3 界面
   └─ src/
      ├─ components/  Sidebar、NoteCard、NoteEditor、SettingsDialog、JiraNoteView、JiraIssueList、JiraSettings、BaseIcon
      ├─ composables/ useNotes（状态、排序、搜索、删除与恢复）、useAppearance（主题与字体）、useIntegrations（Jira 状态）
      ├─ lib/         字体栈、时间格式化、错误信息处理
      ├─ App.vue      主窗口界面
      ├─ FloatingApp.vue 普通便签悬浮小窗界面
      ├─ JiraWindowApp.vue Jira 悬浮小窗界面
      └─ styles/      主题变量与 Tailwind 样式
```
