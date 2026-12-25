<div align="center">

# Antigravity 2.0 智能编程中文语言包 & 运行时汉化引擎

**零依赖纯 Node.js 原生注入 · 客户端设置内 0 秒三语热切换 · 内置零依赖在线自更新 · 一键安装与无损还原**

[![Version](https://img.shields.io/badge/Antigravity-v2.43.0%2B-blue?style=flat-square)](https://antigravity.google/download)
[![Status](https://img.shields.io/badge/Status-Archived-lightgrey?style=flat-square)](#)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#-快速开始)
[![Tests](https://github.com/qqxpee/antigravity2-cn/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/qqxpee/antigravity2-cn/actions/workflows/tests.yml)
[![Stars](https://img.shields.io/github/stars/qqxpee/antigravity2-cn?style=flat-square&color=yellow)](https://github.com/qqxpee/antigravity2-cn/stargazers)
[![License](https://img.shields.io/github/license/qqxpee/antigravity2-cn?style=flat-square&color=green)](LICENSE)

👉 **[繁體中文版說明文件 (Traditional Chinese README)](README_TW.md)**

[📸 效果预览](#-效果预览) · [✨ 核心特性](#-核心特性) · [🚀 快速开始](#-快速开始) · [❓ 常见问题](#-常见问题) · [🔌 进阶功能](#-进阶功能) · [🛠️ 原理与开发](#️-原理与开发)

</div>

> [!IMPORTANT]
> **🎉 本项目已圆满完成使命并归档停更（Archived）**
>
> Antigravity 官方客户端现已正式内置多语言支持（含 **简体中文 `zh-CN`** 与 **繁體中文 `zh-TW`**），首次启动会根据系统语言自动启用，也可在客户端 **「设置 → 外观（Appearance）→ 语言（Language）」** 中随时切换。因此本第三方汉化仓库已停止日常更新，并以只读形式归档保留，感谢所有用户的陪伴与贡献！
>
> **已安装过本汉化包的用户如何切回纯净官方版？**
> - **方法 1（推荐）**：运行对应系统的 `install_*` 脚本选择 **`[3]` 卸载汉化，还原官方原版**（或在终端执行 `node localization_engine.js --huifu`）。
> - **方法 2**：直接重新安装最新版官方 Antigravity 客户端，或将客户端 `resources/` 目录下的 `app.asar.bak` 还原为 `app.asar`。
>
> *Notice (EN): Antigravity now natively supports Built-in Localization (`zh-CN`, `zh-TW`, etc.) under **Settings → Appearance → Language**. This repository is now archived as read-only. To restore the unmodified official client, run `node localization_engine.js --huifu` or reinstall Antigravity.*

> [!NOTE]
> **📌 寻找旧版（多脚本静态汉化模式）？**
> 本项目自 **v2.38.0** 起已全面升级为 **「设置内三语实时热切换 + 内置零依赖在线自更新 + 三端统一安装入口」** 新架构，并作为主分支 (`main`) 长期维护。
> 如果您偏好早期「独立简繁/卸载多个 `.bat` / `.command` 脚本 + 单语言静态注入」的使用方式，请前往历史备份分支 👉 **[`legacy-classic`](https://github.com/qqxpee/antigravity2-cn/tree/legacy-classic)**（该分支仅作历史归档备份，**不再更新维护**）。

---

## 📸 效果预览

安装完成后，打开客户端 **「设置 → 通用常规」**，即可直接看到原生融合的 **「汉化与语言 (Antigravity CN)」** 控制面板：

![设置 -> 通用常规 -> 汉化与语言控制面板](./showimg/menu.png)

- **界面语言 0 秒热切换**：一键在 `简体中文` / `繁體中文` / `English (Original)` 间无缝切换，无需重启，同步联动主界面、Sidecar 伴生面板、顶部菜单与托盘。
- **汉化包更新策略与在线自更新**：默认 **仅手动检查（零后台静默联网）**，也可按需一键检查更新或设为随客户端自动联动更新；自动复用代理通道并保护本地配置。

---

## ✨ 核心特性

- **设置内 0 秒三语实时热切换**：单次安装同时内置简体中文、台湾标准繁体中文与原版英文，后续随时在客户端 **「设置 → 通用常规」** 中免重启瞬时切换，无需反复重跑安装脚本。
- **三端极简统一入口**：Windows (`install_win.bat`)、macOS (`install_mac.command`)、Linux (`install_linux.sh`) 各仅保留 1 份统一入口脚本，交互选择初始语言（简 / 繁）或一键卸载还原原版。
- **内置零依赖在线自更新 & 原子回滚**：纯 Node.js 原生传输层，自动支持 `proxy_config` / 环境变量 / Windows 与 macOS 系统代理的 SOCKS5（强制远程 DNS 防泄漏）、HTTP CONNECT、直连及可选镜像级联；更新前强制 SHA-256 校验与语法预检，保留 `.backup_prev/` 支持一键回滚，严格跳过 `proxy_config/` 与个人偏好文件。
- **全量深度汉化 + 严格内容隔离**：覆盖主界面、悬浮提示 (Tooltip)、Sidecar 伴生面板（含 Swarm 与 `plugin://` 子框架）、顶部菜单、托盘与原生右键菜单、主进程原生弹窗（退出确认、WSL/SSH 提示、设备与 Passkey 选择等）、更新弹窗及加载页；通过 `WeakMap` / `WeakSet` 与 Shadow DOM 穿透严格隔离代码编辑器、终端与正文，绝不误伤代码。
- **安全可逆 + 启动白屏熔断保护**：首次运行自动备份原始 `app.asar.bak`，候选包逐文件校验通过后才原子替换；内置启动健康探测与白屏熔断器（连续异常自动退回原版安全模式，不影响启动且绝不破坏备份），随时支持一键无损还原官方英文。

---

## 🚀 快速开始

### 第 1 步：获取汉化包（二选一）

- **方法 A：直接下载 ZIP 压缩包（推荐新手 📦）**
  1. 前往本仓库右上角绿色 **`Code`** 按钮选择 **`Download ZIP`**（或前往 [Releases](https://github.com/qqxpee/antigravity2-cn/releases) 下载最新发行版压缩包）。
  2. 将压缩包**解压到本地固定目录**（建议避开系统临时目录，便于后续客户端内一键在线自更新）。

- **方法 B：通过 Git 克隆（方便开发者同步源码 💻）**
  ```bash
  # 使用官方地址（需本地代理）：
  git clone https://github.com/qqxpee/antigravity2-cn.git
  ```

### 第 2 步：运行统一入口脚本

1. **完全退出** Antigravity 软件（确保托盘与后台进程已关闭）。
2. 进入 `antigravity2-cn` 目录，按系统运行对应脚本：

| 系统平台 | 一键安装 / 选择初始语言 / 卸载还原（三端统一入口） |
| :--- | :--- |
| **Windows** | 双击 **`install_win.bat`** |
| **macOS** | 双击 **`install_mac.command`** |
| **Linux** | 终端运行 **`./install_linux.sh`** |

> [!TIP]
> Linux 若目标安装目录（如 `/opt/antigravity`）需要管理员权限，脚本会自动通过 `sudo` 提权并正确清理当前用户的 Electron 缓存。

3. 按交互提示选择操作与初始语言：
   - `[1]` 安装简体中文（推荐） / `[2]` 安裝繁體中文 / `[3]` 卸载汉化，还原官方原版英文。
4. 完成后重新启动 Antigravity 即可生效；**以后切语言、检查汉化包更新，全部直接在客户端「设置 → 通用常规」里操作即可！**

> [!TIP]
> **Windows 防官方自动更新覆盖小技巧**：安装汉化时已自动在 `updater.js` 注入轻量更新自愈钩子，官方自动更新后会自动重注汉化；如需手动作为自检启动命令，也可运行 `node scripts/ensure_localized.js --fix --launch`。

<details>
<summary><b>⚙️ 命令行非交互参数参考（自动化脚本 / 高级用户）</b></summary>

```bash
# 安装简体中文（默认）
node localization_engine.js --sc

# 安装繁体中文
node localization_engine.js --tw

# 一键卸载汉化，无损还原官方原版英文
node localization_engine.js --huifu
```

</details>

---

## ❓ 常见问题

<details>
<summary><b>1. 提示“解包失败”或缺少 Node.js 环境怎么办？</b></summary>

- **原因**：汉化引擎依赖 Node.js 进行原生 ASAR 解析与重包（无需 Python 或 `npm install`）。
- **解决**：请前往 [Node.js 官网](https://nodejs.org/) 安装 LTS 版本后重新运行对应系统的 `install_*` 脚本。

</details>

<details>
<summary><b>2. Windows 提示“权限不足”，或 macOS 提示“无法打开” / <code>EPERM</code> 怎么办？</b></summary>

- **Windows**：右键点击 `install_win.bat`，选择 **“以管理员身份运行”**。
- **macOS 提示无权限 / 已损坏**：
  - 终端执行 `chmod +x install_mac.command` 授予执行权限；若被系统拦截，请在 **“系统设置 -> 隐私与安全性”** 中点击 **“仍要打开”**。
  - 引擎已内置自动 Ad-hoc 重签名机制，正常完成注入后不会提示应用损坏。
- **macOS 输入密码后仍提示“目标目录不可写”或 `EPERM`**：
  - 从 macOS 13 (Ventura) 起，修改 `/Applications` 中的应用受系统“App 管理”（TCC）拦截，仅靠 `sudo` 无法绕过。
  - 请前往 **“系统设置 -> 隐私与安全性 -> App 管理”**，为您执行脚本的终端应用（如“终端 / Terminal”、iTerm2、Warp、VS Code 内置终端等，列表没有可点 `+` 手动添加）开启权限；若仍失败，再为同一终端开启 **“完全磁盘访问权限”**。
  - 授权后按 `Cmd+Q` **完全退出该终端**并重新打开，再执行脚本。

</details>

<details>
<summary><b>3. 为什么 Windows 官方更新后变回英文？macOS 如何升级新版？</b></summary>

- **平台机制差异**：
  - **Windows**：Antigravity 内置 `electron-updater`（NSIS），执行官方更新时会覆盖 `resources/app.asar`。
  - **macOS**：汉化后应用包采用本地 Ad-hoc 重签名（`codesign --sign -`），内置 `Squirrel.framework` 在校验阶段会拦截覆盖，因此不会自动变成英文，而是停留在旧版。
- **Windows 自动恢复与兜底方式**：
  - **更新后自动无感恢复（已内置）**：在客户端点击 **“重启以更新”** 时，内置钩子按需拉起一次性后台自愈任务（`scripts/ensure_localized.js --after-update`），等待 NSIS 安装完成后自动沿用上次的语言 / 品牌偏好重新注入汉化并拉起新版客户端。**平时 0 常驻进程、0 开机自启项**；日志位于 `%APPDATA%\Antigravity\after-update.log`。
  - **手动覆盖安装包后**：若您手动下载官方 `.exe` 覆盖安装，完全退出软件后重新双击 **`install_win.bat`** 即可。
- **macOS 升级方式**：前往 [antigravity.google/download](https://antigravity.google/download) 下载最新版 DMG 覆盖安装 `Antigravity.app`，再重新双击 **`install_mac.command`** 即可。

</details>

<details>
<summary><b>4. 如何切换简体 / 繁体 / 英文，或彻底卸载还原官方原版？</b></summary>

- **日常切换语言（免重启）**：直接打开客户端 **「设置 → 通用常规」** 中的 **「汉化与语言 (Antigravity CN)」** 卡片，一键 0 秒切换 `简体中文` / `繁體中文` / `English (Original)`。
- **彻底卸载还原官方原版**：再次运行对应平台的统一脚本（`install_win.bat` / `install_mac.command` / `./install_linux.sh`），选择 **`[3] 卸载汉化，还原官方原版英文`**（或直接运行 `node localization_engine.js --huifu`）。

</details>

<details>
<summary><b>5. 客户端内点击「检查更新 / 下载并更新」提示受保护或连接失败怎么办？</b></summary>

- **Git 工作区保护**：如果您是通过 `git clone` 获取源码且本地存在未提交修改，自更新器会自动拒绝覆写以防止破坏您的开发改动；请直接使用 `git pull` 同步。
- **网络代理优先级**：内置传输层按 `proxy_config/config.json` → `客户端目录/config.json` → 环境变量（`HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`）→ 操作系统系统代理（Windows 注册表 / macOS `scutil`）→ 直连 → 可选镜像的顺序自动探测，可在卡片底部「更新通道」行直接查看当前生效通道。
- **macOS / 只读目录**：若当前汉化包或客户端目录不可写，卡片会给出可直接复制执行的终端命令提示。

</details>

---

## 🔌 进阶功能

### 1. 客户端内在线自更新与白屏熔断机制

- **默认零后台联网**：更新策略默认设为 **`仅手动检查（推荐·稳健）`**，不会在后台静默发起网络请求；您可随时点击 **「检查更新」**，或在下拉框中主动开启 **「随客户端启动/更新自动检查」**。
- **原子替换与 N-1 回滚**：下载的更新包经 SHA-256 哈希核验与全量 JS 语法预检后才应用，自动保留 `.backup_prev/` 上一版本快照，并严格白名单跳过 `proxy_config/`、`scratch/` 与个人偏好文件。
- **启动白屏熔断保护**：若某次官方客户端大改版导致汉化层连续 2 次启动健康探测超时，熔断器会自动进入 **安全模式（原版英文渲染，不破坏 `app.asar.bak` 备份）**，保障您的工作流永不中断；待汉化包更新后即可在菜单或设置卡片中退出安全模式。

---

### 2. 网络透明代理自动注入（Windows 免 TUN 方案，v2.39.0+ 已非必需）

> [!NOTE]
> **从 Antigravity v2.39.0 开始，绝大多数用户已不再需要 `proxy_config` 注入：**
> - 官方 v2.39.0 已修复 Windows / macOS 下忽略操作系统系统代理的问题，只要您的代理工具开启了**系统代理**，Antigravity 登录与请求即可直接跟随系统代理运行；
> - 本汉化包的内置在线自更新同样已支持自动读取 Windows / macOS 系统代理（`system_proxy`）。
> - 仅当您**不开启系统代理**（仅本地端口监听）或需要针对 Antigravity 单独强制代理分流时，才仍需按下方方式配置 `proxy_config/`；已有旧版注入文件的用户可按需清理 `proxy_config/` 与安装目录下的代理 `.dll` / `config.json`。

如果您处于网络受限环境（如连通 Google AI / Gemini 接口受阻），且不希望开启系统代理或全局虚拟网卡 / TUN 模式，本项目仍保留安装汉化时**自动联动注入 Windows 免 TUN 强制代理工具**的能力（基于开源项目 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)**）：

1. 前往 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)** 获取最新编译好的代理文件（如 `.dll` 劫持模块及 `config.json`）。
2. 在当前 `antigravity2-cn` 根目录新建 `proxy_config` 文件夹（已加入 `.gitignore`，不会被 Git 提交，且**内置自更新会自动跳过保留**）。
3. 将代理 `.dll` 与配置好本地代理端口（如 `socks5://127.0.0.1:18080` 或 `http://127.0.0.1:7890`）的 `config.json` 放入 `proxy_config/` 目录。
   > [!WARNING]
   > 引擎会将 `proxy_config/` 下的**所有文件**同步复制到软件安装目录，请勿在此文件夹中放置无关文件或压缩包。
4. 正常双击运行 **`install_win.bat`**：引擎会自动检测 `proxy_config/`，一步完成“汉化 + 代理注入/覆盖更新”，同时客户端内的在线自更新也会自动复用该代理配置。
5. **零侵入设计**：未创建 `proxy_config/` 时保持 100% 纯净汉化；卸载还原官方英文时会保留已注入的代理文件。

---

### 3. 自定义与补充翻译

发现漏译或想微调某个词条时，既可以直接让 Antigravity 里的 AI 帮你改，也可以手动编辑 JSON 词典：

#### 方式 A：让 AI 助手自动补充/修改（推荐 🤖）

> [!IMPORTANT]
> **如何让 AI 定位您的词库目录？**
> 1. **最省心**：在 Antigravity 中点击 **“打开文件夹 (Open Folder)”** 直接打开本 `antigravity2-cn` 目录，在此工作区中直接发图或提要求，AI 会自动定位并修改词典。
> 2. **免开项目**：若正在别的项目工作区中对话，请在提示词中写出汉化包实际路径，例如：
>    `“我的汉化包目录在 C:\Users\您的用户名\Downloads\antigravity2-cn，请帮我把截图里漏译的内容补全到词典。”`

- **截图补全**：直接粘贴未汉化界面的截图并发送：
  > **“帮我把这张截图里所有未汉化的英文选项和面板内容补全到中文词典中。”**
- **精确修改**：直接发送文字描述：
  > **“帮我把漏译的英文 'Allow agent to view and edit files outside of the current workspace automatically' 汉化为 '允许智能体自动查看并编辑当前工作区之外的文件'。”**

#### 方式 B：手动编辑词典 JSON（极客向 📝）

直接编辑 `dicts/`（简体）或 `dicts_tw/`（繁体）下的 6 个分模块 JSON 文件（注意末尾英文逗号）：
- **`common.json`**：公共基础词汇、侧边栏概览、登录页、常用按钮等
- **`menu_nav.json`**：系统及菜单栏翻译
- **`page_main.json`**：主对话区、编辑器、工作区及核心交互文案
- **`page_agents.json`**：智能体 / 子代理 / Swarm 协作相关文案
- **`page_settings.json`**：详细设置面板与权限二级菜单对照
- **`page_mcp_knowledge.json`**：官方与合作伙伴插件 / MCP 市场及知识库说明翻译

```json
"Original English Text": "您的中文翻译"
```

> 修改完成后，**完全退出 Antigravity** 并重新运行 **`install_win.bat` / `install_mac.command`**（或 `./install_linux.sh`）即可生效。

---

## 🛠️ 原理与开发

### 1. 汉化原理与项目结构

本引擎采用 **零依赖原生 ASAR 校验重包 + 运行时双态热切换架构**，专为 **Antigravity 2.0+** 的 Electron 架构设计：

<details>
<summary><b>🔍 点击展开注入原理与源码目录详情</b></summary>

#### 注入与安全机制
1. **自动释放锁与多级缓存清理**：运行前自动探测并安全关闭 Antigravity 进程；注入完成后递归清理 `Antigravity` / `Antigravity IDE` 顶层及 `Partitions/hub-browser-*` 等分区下的 `Cache`、`Code Cache`、`GPUCache` 字节码缓存。
2. **安全备份与事务保护**：首次运行创建原始 `app.asar.bak` 备份；构建候选包并逐文件通过 `node --check` 与完整性校验后才原子替换，支持随时无损还原。
3. **精准注入点**：
   - `preload.js`：采用 `WeakMap` / `WeakSet` 精准节点追踪与 Shadow DOM 穿透，内置 `SC + TW Diff` 紧凑词典与 O(1) 语言切换引擎，在严格隔离代码编辑器、终端与消息正文的前提下动态汉化 UI，并将「汉化与语言」控制卡片原生融入「设置 → 通用常规」；IPC 仅驻留 Preload 私有闭包，不向页面 `window` 暴露特权接口。
   - `utils.js`：在主窗口加载并校验目标来源后，向 Sidecar 伴生面板子框架（`http(s)://` 与 `plugin://`）注入动态汉化运行时并广播语言切换事件。
   - `main.js` / `menu.js` / `tray.js` / `updater.js` / `loadingOverlay.js`：内置主进程状态中心（`__agCnMain`）、白名单受控 IPC 桥接、启动健康探测与白屏熔断器、系统级标题栏菜单/托盘热刷新、启动加载页及 Windows 更新自愈钩子。
   - 主进程原生弹窗与内置页（`ipcHandlers.js`、`remoteManager.js`、`sshPrompts.js`、`deviceChooser.js`、`webauthn.js`、`webviewPopupSecurity.js`、`provisionSplash.js`）：全面覆盖退出确认框、macOS Dock 菜单、WSL/SSH 提示、设备/Passkey 选择与弹窗连接安全信息，均支持按当前语言实时取值。

#### 项目文件结构
- **`install_win.bat` / `install_mac.command` / `install_linux.sh`**：Windows / macOS / Linux 三端各保留一份统一入口脚本，交互选择初始语言（简体 / 繁体）或卸载还原原版。
- **`localization_engine.js`**：核心调度引擎（环境探测、进程释放、简繁差分词典编译、缓存清理、macOS `Info.plist` 校验与重签名）。
- **`src/`**：模块化核心源码
  - `preload_runtime.js`：前端 DOM 隔离、三语 0 秒热切换引擎与「设置 → 通用常规」控制卡片。
  - `main_patches.js`：主进程状态中心、受控 IPC 桥接、白屏熔断器与原生菜单/托盘/弹窗热刷新补丁集。
  - `net_transport.js`：零依赖跨平台网络传输层（支持 SOCKS5 远程 DNS / HTTP CONNECT / 直连 / 可选镜像级联）。
  - `asar_patcher.js`：零依赖纯 Node.js 二进制 ASAR 读取、补丁写入与完整性校验器。
- **`dicts/` / `dicts_tw/`**：简繁双语对照词典（各 6 个 JSON 模块）。
- **`scripts/`**：工程工具集（`self_update.js` 原子自更新与回滚、`build_release_bundle.js` CI 发布包构建、`compare_dicts.js` 简繁对齐与禁词校验、`dev_tool.js` 版本升级文案/MCP 扫描、`ensure_localized.js` 更新自愈与自检启动）。
- **`.github/workflows/`**：`tests.yml`（双平台回归测试）与 `release.yml`（打 Tag 自动构建并发布 `manifest.json` + `runtime-bundle.json.gz` + ZIP）。
- **`tests/`**：基于 Node 原生 test runner 与 `jsdom` 的全量回归测试套件。

</details>

### 2. 版本升级差异扫描与插件/MCP 市场自动对齐（欢迎社区共建）

Antigravity 2.x 的前端 SPA 由客户端内置 `language_server` 提供，官方与合作伙伴插件/MCP 市场目录会同步缓存在本地 `~/.gemini/antigravity/cache/marketplaces/`。版本升级时无需逐页截图，可使用内置 [`scripts/dev_tool.js`](scripts/dev_tool.js) 自动提取差异：

1. 启动最新版 Antigravity 客户端（确保后台 `language_server` 进程正在运行）。
2. 在项目根目录扫描差异并更新翻译：
   ```bash
   # 1. 扫描全量界面、悬浮提示与模板字面量差异 -> scratch/untranslated_ui_diff.json
   node scripts/dev_tool.js scan-ui

   # 2. 扫描本地官方/合作伙伴插件与 MCP 市场变更 -> scratch/marketplace_catalog_diff.json
   node scripts/dev_tool.js scan-marketplace
   ```
3. 将 `scratch/` 增量文件交由 AI 助手或手动补充至 `dicts/` 与 `dicts_tw/`（必要时更新 `src/preload_runtime.js` 动态规则）。
4. 运行校验并更新基准，清理 `scratch/` 后即可测试并提交 PR：
   ```bash
   node scripts/compare_dicts.js
   node scripts/dev_tool.js scan-ui --update-baseline
   node scripts/dev_tool.js scan-marketplace --update-baseline
   ```

> [!TIP]
> 更多诊断命令（如 `port`、`search`、`slice`）可直接查看 [`scripts/dev_tool.js`](scripts/dev_tool.js) 顶部注释。

### 3. 回归测试

测试依赖固定为 jsdom `30.1.3`，需 Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`（建议使用 Node.js 24.15.0+）。在项目根目录运行：

```sh
npm ci
npm test
node --check localization_engine.js
node --check src/preload_runtime.js
node --check src/main_patches.js
node --check src/asar_patcher.js
node --check src/net_transport.js
node --check scripts/ensure_localized.js
node --check scripts/self_update.js
node --check scripts/build_release_bundle.js
node --check scripts/compare_dicts.js
node --check scripts/dev_tool.js
node scripts/compare_dicts.js
```

测试从当前源码生成翻译脚本，在 `jsdom` 与临时目录中验证三语实时热切换、网络传输代理/回退、原子自更新与回滚、主进程熔断与 IPC 白名单、内容隔离、Shadow DOM、Swarm/Sidecar 网关、多级缓存清理及模板动态规则，不启动或修改本机 Antigravity；GitHub Actions 会在 Windows 和 Linux 上自动执行上述检查。

---

## 📈 Star 增长趋势

[![Star History Chart](https://api.star-history.com/svg?repos=qqxpee/antigravity2-cn&type=Date)](https://star-history.com/#qqxpee/antigravity2-cn&Date)

---

## 🤝 致谢

- 感谢所有参与测试与反馈的贡献者！
- 特别鸣谢 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)** 提供优秀的 Windows 免 TUN 强制代理注入方案。
- 特别鸣谢 **[yiheng8023/antigravity-chinese](https://github.com/yiheng8023/antigravity-chinese)** 开放的词典成果（MIT 协议），为本项目 v2.26.0+ 新增特性词条整合提供了重要基础。

---

## 📄 开源协议

本项目采用 [MIT License](LICENSE) 开源协议。
