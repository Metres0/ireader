# iReader 全面改进计划

## Context

iReader 是一个 Windows 桌面小说阅读器（Tauri v2 + Rust + 原生 JS），已完成基础功能和第一轮改进。用户要求继续增加功能和优化。经过全面代码审查，发现 7 个 Bug、5 项性能瓶颈、20+ 个可新增功能、UX 打磨点和死代码。本计划分 6 阶段依次实施。

---

## 阶段 1：Bug 修复 + 代码清理

### Rust 后端
- **`src-tauri/src/parser/epub.rs`**：
  - `decode_entities` 中 `numeric_re` 和 `hex_re` 改为 `LazyLock` 静态
  - `strip_html` 增加 `<script>...</script>` 和 `<style>...</style>` 内容剥离
- **`src-tauri/Cargo.toml`**：
  - 移除 `tauri-plugin-opener` 依赖
  - `tauri` 的 `devtools` feature 改为条件编译（仅 debug）
  - 加 `[profile.release]`：`lto = true`, `strip = true`, `codegen-units = 1`
- **`src-tauri/src/lib.rs`**：移除 `tauri_plugin_opener::init()`
- **`src-tauri/tauri.conf.json`**：版本号改为 `"0.2.0"`
- **`package.json`**：版本号改为 `"0.2.0"`

### 前端
- **`src/components/app.js`**：
  - `renderLibrary`：移除重复 `addEventListener`，改为事件委托
  - 拖放：`file.path` 不可用时显示错误 toast
  - `restoreSettings`：移除 `localStorage` fallback
  - `handleAddBookmark`：`position` 传实际滚动位置
- **`src/index.html`**：移除 `<script>` 的 `defer` 属性

### 验证：`cargo check` 零警告 + `npm run tauri dev` 正常启动

---

## 阶段 2：性能优化

### 数据分离存储
- **`src-tauri/src/storage.rs`**：主文件只存元数据，每本书内容存为 `books/{id}.json`
- **`src-tauri/src/models.rs`**：`AppData.library` 改为 `Vec<BookMeta>`
- **`src-tauri/src/commands.rs`**：
  - `open_book`：分离存储 chapters
  - `get_book` / `get_chapter`：从独立文件加载
  - 新增 `search_book(bookId, query)` Rust 端全文搜索

### 虚拟滚动
- **`src/components/app.js`**：`renderChapter` 改为虚拟滚动

### 验证：大书籍滚动流畅 + 保存时磁盘写入量减小

---

## 阶段 3：高价值新功能

- EPUB 封面提取 + TOC 解析
- 批量导入 `batch_open_books`
- 书籍刷新 `refresh_book`
- 阅读统计 `ReadingStats`
- 书架排序（最近阅读/添加时间/书名）
- 自动保存：滚动停止 2 秒后 debounce 保存

### 验证：批量导入 + EPUB 封面 + 阅读统计

---

## 阶段 4：中价值功能

- 字体选择（Settings 加 font_family）
- 日间模式（2 个浅色主题 + prefers-color-scheme）
- PDF outline 解析
- TXT 作者检测
- 快捷键系统（Ctrl+D/F/,/PageUp/Down/Home/End）
- 进度百分比显示
- TOC 自动滚动到当前章节

### 验证：快捷键 + 日间模式 + 进度显示

---

## 阶段 5：低价值功能

- 自定义背景图（本地图片选择）
- 书架导出/导入
- 阅读笔记（选中文本添加批注）
- TTS 朗读（speechSynthesis API）
- 最小化到托盘（tauri tray API）
- 窗口状态记忆

### 验证：各功能独立测试

---

## 阶段 6：UX 打磨 + 代码清理

- `.glass-btn--danger` 红色样式
- 主题色块加文字标签
- 书签显示实际位置文本
- 跨书搜索
- 空书架引导优化
- 清理死 CSS
- `cargo clippy` 零警告
- 最终更新 `AGENTS.md`

### 验证：视觉检查 + clippy + 全功能回归

---

## 关键文件清单

| 文件 | 阶段 |
|------|------|
| `src-tauri/Cargo.toml` | 1, 2 |
| `src-tauri/tauri.conf.json` | 1 |
| `package.json` | 1 |
| `src-tauri/src/lib.rs` | 1, 5 |
| `src-tauri/src/models.rs` | 2, 3, 4, 5 |
| `src-tauri/src/storage.rs` | 2 |
| `src-tauri/src/commands.rs` | 1, 2, 3, 5, 6 |
| `src-tauri/src/parser/epub.rs` | 1, 3 |
| `src-tauri/src/parser/pdf.rs` | 4 |
| `src-tauri/src/parser/txt.rs` | 4 |
| `src/components/app.js` | 1, 2, 3, 4, 5, 6 |
| `src/styles/glass.css` | 1, 4, 6 |
| `src/styles/themes.css` | 4, 6 |
| `src/styles/main.css` | 3, 6 |
| `src/index.html` | 1 |
| `AGENTS.md` | 6 |
