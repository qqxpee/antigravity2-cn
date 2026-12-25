<div align="center">

# Antigravity 2.0 智慧編程中文語言套件 & 執行期在地化引擎

**零依賴純 Node.js 原生注入 · 用戶端設定內即時三語熱切換 · 內建零依賴線上自更新 · 獨立維護台灣標準術語**

[![Version](https://img.shields.io/badge/Antigravity-v2.43.0%2B-blue?style=flat-square)](https://antigravity.google/download)
[![Status](https://img.shields.io/badge/Status-Archived-lightgrey?style=flat-square)](#)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#-快速開始)
[![Tests](https://github.com/qqxpee/antigravity2-cn/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/qqxpee/antigravity2-cn/actions/workflows/tests.yml)
[![Stars](https://img.shields.io/github/stars/qqxpee/antigravity2-cn?style=flat-square&color=yellow)](https://github.com/qqxpee/antigravity2-cn/stargazers)
[![License](https://img.shields.io/github/license/qqxpee/antigravity2-cn?style=flat-square&color=green)](LICENSE)

👉 **[簡體中文版說明文件 (Simplified Chinese README)](README.md)**

[📸 效果預覽](#-效果預覽) · [✨ 核心特色](#-核心特色) · [🚀 快速開始](#-快速開始) · [❓ 常見問題](#-常見問題) · [🔌 進階功能](#-進階功能) · [🛠️ 原理與開發](#️-原理與開發)

</div>

> [!IMPORTANT]
> **🎉 本專案已圓滿完成使命並封存停更（Archived）**
>
> Antigravity 官方用戶端現已正式內建多語言支援（含 **簡體中文 `zh-CN`** 與 **繁體中文 `zh-TW`**），首次啟動會依系統語言自動啟用，亦可於用戶端 **「設定 → 外觀（Appearance）→ 語言（Language）」** 中隨時切換。因此本第三方在地化存放庫已停止日常更新，並以唯讀形式封存保留，感謝所有使用者的陪伴與貢獻！
>
> **已安裝過本語言套件的使用者如何切回純淨官方版？**
> - **方法 1（推薦）**：執行對應系統的 `install_*` 指令碼並選擇 **`[3]` 解除安裝中文化，還原官方原版**（或於終端機執行 `node localization_engine.js --huifu`）。
> - **方法 2**：直接重新安裝最新版官方 Antigravity 用戶端，或將用戶端 `resources/` 資料夾下的 `app.asar.bak` 還原為 `app.asar`。
>
> *Notice (EN): Antigravity now natively supports Built-in Localization (`zh-CN`, `zh-TW`, etc.) under **Settings → Appearance → Language**. This repository is now archived as read-only. To restore the unmodified official client, run `node localization_engine.js --huifu` or reinstall Antigravity.*

> [!NOTE]
> **📌 尋找舊版（多指令碼靜態在地化模式）？**
> 本專案自 **v2.38.0** 起已全面升級為 **「設定內三語即時熱切換 + 內建零依賴線上自更新 + 三端統一安裝入口」** 新架構，並作為主分支 (`main`) 長期維護。
> 如果您偏好早期「獨立簡繁/解除安裝多個 `.bat` / `.command` 指令碼 + 單語言靜態注入」的使用方式，請前往歷史備份分支 👉 **[`legacy-classic`](https://github.com/qqxpee/antigravity2-cn/tree/legacy-classic)**（該分支僅作歷史封存備份，**不再更新維護**）。

---

## 📸 效果預覽

安裝完成後，開啟用戶端 **「設定 → 一般」**，即可直接看到原生融合的 **「漢化與語言 (Antigravity CN)」** 控制面板：

![設定 -> 一般 -> 漢化與語言控制面板](./showimg/menu_tw.png)

- **介面語言即時熱切換**：一鍵於 `簡體中文` / `繁體中文` / `English (Original)` 間無縫切換，無需重新啟動，同步聯動主介面、Sidecar 伴生面板、頂部選單與系統匣。
- **語言套件更新原則與線上自更新**：預設 **僅手動檢查（零背景靜默連線）**，亦可依需求一鍵檢查更新或設為隨用戶端自動聯動更新；自動複用代理通道並保護本機設定。

---

## ✨ 核心特色

- **設定內即時三語熱切換**：單次安裝同時內建台灣標準繁體中文、簡體中文與原版英文，後續隨時在用戶端 **「設定 → 一般」** 中免重啟即時切換，無需重複執行安裝指令碼。
- **三端極簡統一入口**：Windows (`install_win.bat`)、macOS (`install_mac.command`)、Linux (`install_linux.sh`) 各僅保留 1 份統一入口指令碼，互動選擇初始語言（簡 / 繁）或一鍵解除安裝還原原版。
- **獨立維護台灣 `zh-TW` 標準術語**：非簡體字元直轉，依台灣開發者習慣與 VS Code / Google 台灣產品規範逐條審校（如「代理 / 設定 / 檔案 / 權杖 / 檢視」），並設自動化門禁嚴防非台灣用語迴流。
- **內建零依賴線上自更新 & 原子復原**：純 Node.js 原生傳輸層，自動支援 `proxy_config` / 環境變數 / Windows 與 macOS 系統代理的 SOCKS5（強制遠端 DNS 防洩漏）、HTTP CONNECT、直連及選用鏡像級聯；更新前強制 SHA-256 校驗與語法預檢，保留 `.backup_prev/` 支援一鍵復原，嚴格跳過 `proxy_config/` 與個人偏好設定。
- **全量深度在地化 + 嚴格內容隔離 + 白屏熔斷保護**：涵蓋主介面、懸浮提示 (Tooltip)、Sidecar / Swarm / `plugin://` 子框架、選單、系統匣、主處理程序原生彈出視窗與載入頁；透過 `WeakMap` / `WeakSet` 與 Shadow DOM 穿透隔離程式碼編輯器、終端機與訊息正文；內建啟動健康偵測與白屏熔斷器，首次執行自動備份 `app.asar.bak`，隨時支援一鍵無損還原官方英文。

---

## 🚀 快速開始

### 第 1 步：取得中文化套件（二選一）

- **方法 A：直接下載 ZIP 壓縮檔（推薦新手 📦）**
  1. 點選本頁右上角綠色的 **`Code`** 按鈕選擇 **`Download ZIP`**（或前往 [Releases](https://github.com/qqxpee/antigravity2-cn/releases) 下載最新發行版壓縮檔）。
  2. 將壓縮檔**解壓縮至本機固定目錄**（建議避開系統暫存目錄，方便後續於用戶端內一鍵線上自更新）。

- **方法 B：透過 Git 複製（方便開發者同步原始碼 💻）**
  ```bash
  # 使用官方位址（需本機代理）：
  git clone https://github.com/qqxpee/antigravity2-cn.git
  ```

### 第 2 步：執行統一入口指令碼

1. **完全結束** Antigravity 軟體（確保系統匣與背景行程已關閉）。
2. 進入 `antigravity2-cn` 資料夾，依系統執行對應指令碼：

| 系統平台 | 一鍵安裝 / 選擇初始語言 / 解除安裝還原（三端統一入口） |
| :--- | :--- |
| **Windows** | 按兩下 **`install_win.bat`** |
| **macOS** | 按兩下 **`install_mac.command`** |
| **Linux** | 終端機執行 **`./install_linux.sh`** |

> [!TIP]
> Linux 若目標安裝目錄（如 `/opt/antigravity`）需要管理員權限，指令碼會自動透過 `sudo` 提權並正確清除目前使用者的 Electron 快取。

3. 依互動提示選擇操作與初始語言：
   - `[1]` 安裝簡體中文 / **`[2]` 安裝繁體中文** / `[3]` 解除安裝中文化，還原官方原版英文。
4. 完成後重新啟動 Antigravity 即可生效；**日後切換語言、檢查套件更新，全部直接在用戶端「設定 → 一般」中操作即可！**

> [!TIP]
> **Windows 防官方自動更新覆寫小技巧**：安裝中文化時已自動於 `updater.js` 注入輕量更新自癒掛鉤，官方自動更新後會自動重新注入中文化；如需手動作為自檢啟動指令，也可執行 `node scripts/ensure_localized.js --fix --launch --tw`。

<details>
<summary><b>⚙️ 命令列非互動參數參考（自動化指令碼 / 進階使用者）</b></summary>

```bash
# 安裝繁體中文
node localization_engine.js --tw

# 安裝簡體中文
node localization_engine.js --sc

# 一鍵解除安裝中文化，無損還原官方原版英文
node localization_engine.js --huifu
```

</details>

---

## ❓ 常見問題

<details>
<summary><b>1. 提示「解包失敗」或缺少 Node.js 環境怎麼辦？</b></summary>

- **原因**：中文化引擎依賴 Node.js 進行原生 ASAR 解析與重新封裝（無需 Python 或 `npm install`）。
- **解決**：請前往 [Node.js 官網](https://nodejs.org/) 安裝 LTS 版本後重新執行對應系統的 `install_*` 指令碼。

</details>

<details>
<summary><b>2. Windows 提示「權限不足」，或 macOS 提示「無法開啟」 / <code>EPERM</code> 怎麼辦？</b></summary>

- **Windows**：對 `install_win.bat` 按右鍵，選擇 **「以系統管理員身分執行」**。
- **macOS 提示無權限 / 已損壞**：
  - 於終端機執行 `chmod +x install_mac.command` 授予執行權限；若被系統安全攔截，請在 **「系統設定 -> 隱私權與安全性」** 中按一下 **「仍要開啟」**。
  - 引擎已內建自動 Ad-hoc 重新簽名機制，正常完成注入後不會提示應用程式損壞。
- **macOS 輸入密碼後仍提示「目標目錄不可寫入」或 `EPERM`**：
  - 從 macOS 13 (Ventura) 起，修改 `/Applications` 中的應用程式會受系統「App 管理」（TCC）攔截，僅靠 `sudo` 無法繞過。
  - 請前往 **「系統設定 -> 隱私權與安全性 -> App 管理」**，為您執行指令碼的終端機應用程式（如「終端機 / Terminal」、iTerm2、Warp、VS Code 內建終端機等，清單若無可按 `+` 手動新增）開啟權限；若仍失敗，再為同一終端機開啟 **「完全磁碟存取權限」**。
  - 授權後請按 `Cmd+Q` **完全結束該終端機**並重新開啟，再執行指令碼。

</details>

<details>
<summary><b>3. 為什麼 Windows 官方更新後變回英文？macOS 如何升級新版？</b></summary>

- **平台機制差異**：
  - **Windows**：Antigravity 內建 `electron-updater`（NSIS），執行官方更新時會覆寫 `resources/app.asar`。
  - **macOS**：中文化後應用程式套件採用本機 Ad-hoc 重新簽名（`codesign --sign -`），內建 `Squirrel.framework` 在驗證階段會攔截覆寫，因此不會自動變回英文，而是停留在舊版。
- **Windows 自動恢復與備援方式**：
  - **更新後自動無感恢復（已內建）**：在用戶端按一下 **「重新啟動以更新」** 時，內建掛鉤會按需啟動一次性背景自癒工作（`scripts/ensure_localized.js --after-update`），待 NSIS 安裝完成後自動沿用上次的語言 / 品牌偏好重新注入中文化並拉起新版用戶端。**平時 0 常駐行程、0 開機自啟項目**；記錄檔位於 `%APPDATA%\Antigravity\after-update.log`。
  - **手動覆寫安裝程式後**：若您手動下載官方 `.exe` 覆寫安裝，完全結束軟體後重新按兩下 **`install_win.bat`** 即可。
- **macOS 升級方式**：前往 [antigravity.google/download](https://antigravity.google/download) 下載最新版 DMG 覆寫安裝 `Antigravity.app`，再重新按兩下 **`install_mac.command`** 即可。

</details>

<details>
<summary><b>4. 如何切換簡體 / 繁體 / 英文，或徹底解除安裝還原官方原版？</b></summary>

- **日常切換語言（免重啟）**：直接開啟用戶端 **「設定 → 一般」** 中的 **「漢化與語言 (Antigravity CN)」** 卡片，一鍵即時切換 `簡體中文` / `繁體中文` / `English (Original)`。
- **徹底解除安裝還原官方原版**：再次執行對應平台的統一指令碼（`install_win.bat` / `install_mac.command` / `./install_linux.sh`），選擇 **`[3]` 解除安裝中文化，還原官方原版英文**（或直接執行 `node localization_engine.js --huifu`）。

</details>

<details>
<summary><b>5. 用戶端內按一下「檢查更新 / 下載並更新」提示受保護或連線失敗怎麼辦？</b></summary>

- **Git 工作區保護**：如果您是透過 `git clone` 取得原始碼且本機存在未提交修改，自更新器會自動拒絕覆寫以防止破壞您的開發變更；請直接使用 `git pull` 同步。
- **網路代理優先順序**：內建傳輸層依 `proxy_config/config.json` → `用戶端目錄/config.json` → 環境變數（`HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`）→ 作業系統系統代理（Windows 登錄檔 / macOS `scutil`）→ 直連 → 選用鏡像的順序自動偵測，可在卡片底部「更新通道」列直接檢視目前生效通道。
- **macOS / 唯讀目錄**：若目前套件目錄或用戶端目錄不可寫入，卡片會顯示可直接複製執行的終端機指令提示。

</details>

---

## 🔌 進階功能

### 1. 用戶端內線上自更新與白屏熔斷機制

- **預設零背景連線**：更新原則預設為 **`僅手動檢查（推薦·穩健）`**，不會在背景靜默發起網路請求；您可隨時按一下 **「檢查更新」**，或在下拉選單中主動啟用 **「隨用戶端啟動/更新自動檢查」**。
- **原子取代與 N-1 復原**：下載的更新套件經 SHA-256 雜湊驗證與全量 JS 語法預檢後才套用，自動保留 `.backup_prev/` 上一版本快照，並依白名單嚴格跳過 `proxy_config/`、`scratch/` 與個人偏好設定檔。
- **啟動白屏熔斷保護**：若某次官方用戶端大幅改版導致中文化層連續 2 次啟動健康偵測逾時，熔斷器會自動進入 **安全模式（原版英文渲染，不破壞 `app.asar.bak` 備份）**，確保您的工作流程永不中斷；待套件更新後即可從選單或設定卡片退出安全模式。

---

### 2. 網路透明代理自動注入（Windows 免 TUN 方案，v2.39.0+ 已非必需）

> [!NOTE]
> **從 Antigravity v2.39.0 開始，絕大多數使用者已不再需要 `proxy_config` 注入：**
> - 官方 v2.39.0 已修復 Windows / macOS 下忽略作業系統代理設定的問題，只要您的代理工具開啟了**系統代理**，Antigravity 登入與 API 請求即可直接套用系統代理；
> - 本中文化套件的內建線上自更新亦已支援自動偵測 Windows / macOS 系統代理（`system_proxy`）。
> - 僅當您**不開啟系統代理**（僅本機連接埠監聽）或需要針對 Antigravity 單獨強制代理分流時，才仍需依下方方式設定 `proxy_config/`；先前曾注入代理的使用者可依需求移除 `proxy_config/` 與安裝目錄中的代理 `.dll` / `config.json`。

如果您處於網路受限環境（例如連線 Google AI / Gemini API 遇到限制），且不想開啟系統代理或系統虛擬網卡 / 全域 TUN 模式，本專案仍保留安裝中文化時**自動聯動注入 Windows 免 TUN 強制代理工具**的能力（基於開源專案 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)**）：

1. 前往 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)** 下載最新編譯好的代理檔案（如 `.dll` 劫持模組及 `config.json`）。
2. 在目前 `antigravity2-cn` 根目錄新增 `proxy_config` 資料夾（已加入 `.gitignore`，不會被 Git 提交，且**內建自更新會自動跳過保留**）。
3. 將代理 `.dll` 與設定好本機代理連接埠（如 `socks5://127.0.0.1:18080` 或 `http://127.0.0.1:7890`）的 `config.json` 放入 `proxy_config/` 目錄。
   > [!WARNING]
   > 引擎會將 `proxy_config/` 下的**所有檔案**同步複製到軟體安裝目錄，請勿在此資料夾中放置無關檔案或壓縮檔。
4. 正常按兩下執行 **`install_win.bat`** 並選擇 `[2]` 繁體中文：引擎將自動偵測 `proxy_config/`，一步完成「繁體中文化 + 代理模組注入/覆寫更新」，同時用戶端內的線上自更新也會自動複用此代理設定。
5. **零破壞設計**：未建立 `proxy_config/` 時維持 100% 純淨中文化；解除安裝還原官方英文時會保留已注入的代理檔案。

---

### 3. 自訂與補充翻譯

發現漏譯或想微調特定詞條時，可以直接讓 Antigravity 裡的 AI 幫您改，也可以手動編輯 JSON 詞典：

#### 方式 A：透過 AI 助手自動補充/修改（推薦 🤖）

> [!IMPORTANT]
> **如何讓 AI 定位您的詞庫目錄？**
> 1. **最省心**：在 Antigravity 中按一下 **「開啟資料夾 (Open Folder)」** 直接開啟本 `antigravity2-cn` 目錄，在此工作區下直接傳圖或提出需求，AI 會自動定位並修改詞典。
> 2. **免開專案**：若正在其他專案工作區對話，請在提示詞中明確寫出中文化套件實際路徑，例如：
>    `「我的中文化包目錄在 C:\Users\您的使用者名稱\Downloads\antigravity2-cn，請幫我把截圖裡漏譯的內容補全到繁體詞典。」`

- **截圖補全**：直接貼上傳送未中文化介面的截圖並附帶指令：
  > **「幫我把這張截圖裡所有未中文化的英文選項和面板內容補全到繁體中文詞典中。」**
- **精確修改**：直接傳送文字描述：
  > **「幫我把漏譯的英文 'Allow agent to view and edit files outside of the current workspace automatically' 翻譯為 '允許代理自動檢視並編輯目前工作區之外的檔案'。」**

#### 方式 B：手動編輯詞典 JSON（極客向 📝）

直接編輯 `dicts/`（簡體）或 `dicts_tw/`（繁體）下的 6 個分模組 JSON 檔案（注意結尾英文逗號）：
- **`common.json`**：公共基礎詞彙、側邊欄概覽、登入頁、常用按鈕等
- **`menu_nav.json`**：系統及選單列翻譯
- **`page_main.json`**：主對話區、編輯器、工作區及核心互動文字
- **`page_agents.json`**：代理 / 子代理 / Swarm 協作相關文字
- **`page_settings.json`**：詳細設定面板與權限二級選單對照
- **`page_mcp_knowledge.json`**：官方與合作夥伴外掛程式 / MCP 市集及知識庫說明翻譯

```json
"Original English Text": "您的繁體中文翻譯"
```

> 儲存後，**完全結束 Antigravity** 並重新執行 **`install_win.bat` / `install_mac.command`**（或 `./install_linux.sh`）即可生效。

---

## 🛠️ 原理與開發

### 1. 中文化原理與專案結構

本引擎採用 **零依賴原生 ASAR 校驗重包 + 執行期雙態熱切換架構**，專為 **Antigravity 2.0+** 的 Electron 架構設計：

<details>
<summary><b>🔍 點擊展開注入原理與原始碼目錄詳情</b></summary>

#### 注入與安全機制
1. **自動釋放鎖與多級快取清除**：執行前自動偵測並安全關閉 Antigravity 進程；注入完成後遞迴清除 `Antigravity` / `Antigravity IDE` 頂層及 `Partitions/hub-browser-*` 等分區下的 `Cache`、`Code Cache`、`GPUCache` 位元組碼快取。
2. **安全備份與交易保護**：首次執行建立原始 `app.asar.bak` 備份；建置候選封裝並逐檔通過 `node --check` 與完整性校驗後才原子取代，支援隨時無損還原。
3. **精準注入點**：
   - `preload.js`：採用 `WeakMap` / `WeakSet` 精準節點追蹤與 Shadow DOM 穿透，內建 `SC + TW Diff` 緊湊詞典與 O(1) 語言切換引擎，在嚴格隔離程式碼編輯器、終端機與訊息正文的前提下動態中文化介面，並將「漢化與語言」控制卡片原生融入「設定 → 一般」；IPC 僅駐留 Preload 私有閉包，不向頁面 `window` 暴露特權介面。
   - `utils.js`：在主視窗載入並校驗目標來源後，向 Sidecar 伴生面板子框架（`http(s)://` 與 `plugin://`）注入動態中文化執行期並廣播語言切換事件。
   - `main.js` / `menu.js` / `tray.js` / `updater.js` / `loadingOverlay.js`：內建主處理程序狀態中心（`__agCnMain`）、白名單受控 IPC 橋接、啟動健康偵測與白屏熔斷器、系統級標題列選單/系統匣熱重新整理、啟動載入頁及 Windows 更新自癒掛鉤。
   - 主處理程序原生彈出視窗與內建頁面（`ipcHandlers.js`、`remoteManager.js`、`sshPrompts.js`、`deviceChooser.js`、`webauthn.js`、`webviewPopupSecurity.js`、`provisionSplash.js`）：全面涵蓋結束確認視窗、macOS Dock 選單、WSL/SSH 提示、裝置/Passkey 選取與彈出視窗連線安全資訊，皆支援依目前語言即時取值。

#### 專案檔案結構
- **`install_win.bat` / `install_mac.command` / `install_linux.sh`**：Windows / macOS / Linux 三端各保留一份統一入口指令碼，互動選擇初始語言（簡體 / 繁體）或解除安裝還原原版。
- **`localization_engine.js`**：核心排程引擎（環境偵測、進程釋放、簡繁差分詞典編譯、快取清除、macOS `Info.plist` 校驗與自動重新簽名）。
- **`src/`**：模組化核心原始碼
  - `preload_runtime.js`：前端 DOM 隔離、三語即時熱切換引擎與「設定 → 一般」控制卡片。
  - `main_patches.js`：主處理程序狀態中心、受控 IPC 橋接、白屏熔斷器與原生選單/系統匣/彈出視窗熱重新整理補丁集。
  - `net_transport.js`：零依賴跨平台網路傳輸層（支援 SOCKS5 遠端 DNS / HTTP CONNECT / 直連 / 選用鏡像級聯）。
  - `asar_patcher.js`：零依賴純 Node.js 二進位 ASAR 讀取、補丁寫入與完整性校驗器。
- **`dicts/` / `dicts_tw/`**：簡繁雙語對照詞典（各 6 個 JSON 模組）。
- **`scripts/`**：工程工具集（`self_update.js` 原子自更新與復原、`build_release_bundle.js` CI 發布包建置、`compare_dicts.js` 簡繁對齊與禁用詞校驗、`dev_tool.js` 版本升級介面/MCP 掃描、`ensure_localized.js` 更新自癒與自檢啟動）。
- **`.github/workflows/`**：`tests.yml`（雙平台回歸測試）與 `release.yml`（打 Tag 自動建置並發布 `manifest.json` + `runtime-bundle.json.gz` + ZIP）。
- **`tests/`**：基於 Node 原生 test runner 與 `jsdom` 的全量回歸測試套件。

</details>

### 2. 🇹🇼 繁體中文（台灣 `zh-TW`）在地化與術語校訂方案

本專案的繁體中文支援並非字元直轉，而是採取**獨立維護 + 台灣開發者標準術語校訂 + 自動化門禁校驗**：

<details>
<summary><b>📖 點擊展開台灣標準術語對照表與品質門禁說明</b></summary>

1. **術語對齊基準**：對齊 Microsoft / Visual Studio Code 繁體中文（台灣）語言套件、Google 台灣產品在地化規範及 macOS 系統介面慣用語，並結合開源台灣術語庫（如 `rajatim/zhtw` 與 `OpenCC` 台灣慣用詞表）及英文原鍵逐條審校。

| 英文概念 | 台灣繁體 (`dicts_tw/`) | 嚴禁誤用之非台灣詞彙 |
| :--- | :--- | :--- |
| Agent / Subagent | **代理** / **子代理** | ❌ 智能體 / 子智能體 |
| Settings / Config / Preferences | **設定** / **設定檔** / **偏好設定** | ❌ 設置 / 配置 / 配置文件 |
| Access / Permissions / Policy / Identity | **存取** / **權限** / **原則** / **身分** | ❌ 訪問 / 許可權 / 身份 |
| Save / Archive / Pin / Uninstall | **儲存** / **封存** / **釘選** / **解除安裝** | ❌ 保存 / 歸檔 / 置頂 / 卸載 |
| Send / Get / Sign in / Quit | **傳送** / **取得** / **登入** / **結束** | ❌ 發送 / 獲取 / 登錄 |
| View / Layout / Scroll / Drag / Click | **檢視** / **版面配置** / **捲動** / **拖曳** / **按一下** | ❌ 視圖 / 佈局 / 滾動 / 拖拽 |
| Undo / Reset / Disable / Replace | **復原** / **重設** / **停用** / **取代** | ❌ 撤銷 / 重置 / 禁用 / 替換 |
| Artifact / Repository / Workflow / Sandbox | **成品** / **程式碼存放庫** / **工作流程** / **沙箱** | ❌ 產物 / 交付件 / 倉庫 / 工作流 / 沙盒 |
| Audio / Video / Function / Token / Tab | **音訊** / **影片** / **函式** / **權杖** / **分頁** | ❌ 音頻 / 視頻 / 函數 / 令牌 / 標籤頁 / 選項卡 |
| Quotes / Menu / Instance / Popup | **「」** / **選單** / **執行個體** / **彈出視窗** | ❌ “” / 菜單 / 實例 / 彈窗 |

2. **語意與脈絡區分**：依英文原文區分多義詞，例如 `file` 譯為「**檔案**」、`document` 譯為「**文件**」；`Undo` 譯為「**復原**」、憑證 `revoked` 維持「**撤銷**」；`Unload/Unmount` 譯為「**卸載**」、`Uninstall` 譯為「**解除安裝**」。前端動態規則（[`src/preload_runtime.js`](src/preload_runtime.js)）與主處理程序補丁（[`src/main_patches.js`](src/main_patches.js)）均同步套用相同的台灣術語規範。
3. **自動化品質門禁**：[`scripts/compare_dicts.js`](scripts/compare_dicts.js) 強制檢查簡繁詞典鍵值 **100% 對齊**，並掃描 `dicts_tw/` **零容忍**簡體字殘留、港式異體字（`啓`/`爲` 等）與非台灣慣用詞。繁體相關資源與參數統一以 **`tw` / `TW`** 為識別尾碼（`dicts_tw/`、`README_TW.md`、`--tw`）。

</details>

### 3. 版本升級差異掃描與外掛程式/MCP 市集自動對齊（歡迎社群共建）

Antigravity 2.x 的前端 SPA 由用戶端內建 `language_server` 提供，官方與合作夥伴外掛程式/MCP 市集目錄會同步快取在本機 `~/.gemini/antigravity/cache/marketplaces/`。版本升級時無須逐頁截圖，可使用內建 [`scripts/dev_tool.js`](scripts/dev_tool.js) 自動提取差異：

1. 啟動最新版 Antigravity 用戶端（確保背景 `language_server` 處理程序正在執行）。
2. 在專案根目錄掃描差異並更新翻譯：
   ```bash
   # 1. 掃描全量介面、懸浮提示與範本文字差異 -> scratch/untranslated_ui_diff.json
   node scripts/dev_tool.js scan-ui

   # 2. 掃描本機官方/合作夥伴外掛程式與 MCP 市集變更 -> scratch/marketplace_catalog_diff.json
   node scripts/dev_tool.js scan-marketplace
   ```
3. 將 `scratch/` 增量檔案交由 AI 助手或手動補充至 `dicts/` 與 `dicts_tw/`（必要時調整 `src/preload_runtime.js` 動態規則）。
4. 執行校驗並更新基準，清除 `scratch/` 後即可測試並提交 PR：
   ```bash
   node scripts/compare_dicts.js
   node scripts/dev_tool.js scan-ui --update-baseline
   node scripts/dev_tool.js scan-marketplace --update-baseline
   ```

> [!TIP]
> 更多診斷指令（如 `port`、`search`、`slice`）可直接查閱 [`scripts/dev_tool.js`](scripts/dev_tool.js) 頂部註解。

### 4. 回歸測試

測試依賴固定為 jsdom `30.1.3`，需 Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`（建議使用 Node.js 24.15.0+）。在專案根目錄執行：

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

測試從目前原始碼產生翻譯指令碼，在 `jsdom` 與暫存資料夾中驗證三語即時熱切換、網路傳輸代理/回退、原子自更新與復原、主處理程序熔斷與 IPC 白名單、內容隔離、Shadow DOM、Swarm/Sidecar 閘道、多級快取清除及範本動態規則，不啟動或修改本機 Antigravity；GitHub Actions 會在 Windows 和 Linux 上自動執行上述檢查。

---

## 📈 Star 增長趨勢

[![Star History Chart](https://api.star-history.com/svg?repos=qqxpee/antigravity2-cn&type=Date)](https://star-history.com/#qqxpee/antigravity2-cn&Date)

---

## 🤝 致謝

- 感謝所有參與測試與回饋的貢獻者！
- 特別鳴謝 **[yuaotian/antigravity-proxy](https://github.com/yuaotian/antigravity-proxy)** 提供優秀的 Windows 免 TUN 強制代理注入方案。
- 特別鳴謝 **[yiheng8023/antigravity-chinese](https://github.com/yiheng8023/antigravity-chinese)** 開放的詞典成果（MIT 授權條款），為本專案 v2.26.0+ 新增特性詞條整合提供了重要基礎。

---

## 📄 授權條款

本專案採用 [MIT 授權條款](LICENSE) 開源。
