# iReader — Agent Instructions

## What This Is

Windows desktop novel reader (Tauri v2 + Rust backend + vanilla HTML/CSS/JS frontend).
Visual style: water-droplet glass effect over real photograph backgrounds.
Supports TXT, EPUB, PDF.

## Architecture

```
src-tauri/          → Rust: Tauri shell, file parsing, data persistence
src/                → Frontend: vanilla JS, CSS glass effects, DOM rendering
```

- All file I/O and parsing happens in Rust, exposed via `#[tauri::command]`
- Frontend calls Rust through `window.__TAURI__.core.invoke('command_name', { args })`
- No frontend framework — vanilla DOM only
- Books parsed into chapters; reader loads one chapter at a time
- App data stored as JSON in Tauri app data dir
- **Book content stored separately** in `books/{id}.json` for performance
- Main `ireader_data.json` only stores metadata (BookMeta), progress, bookmarks, settings
- Atomic writes: data saved to `.json.tmp` then renamed to prevent corruption
- Auto-migration from old format (full Book inline) to new format (separate files)

## Commands

```bash
# Full dev (run from project root)
npm run tauri dev

# Production build
npm run tauri build

# Rust checks (run from src-tauri/)
cargo check
cargo clippy
cargo test
```

## Key Rust Crates

- `tauri` v2 — app shell, IPC, window management
- `tauri-plugin-dialog` — native file open/save dialogs
- `epub` — EPUB parsing
- `pdf-extract` — PDF text extraction
- `encoding_rs` — UTF-8/GBK encoding detection (UTF-8 first, GBK fallback)
- `regex` — chapter splitting patterns (cached via `LazyLock`)
- `serde` / `serde_json` — serialization for app data
- `uuid` — unique bookmark IDs
- `base64` — EPUB cover image encoding

## File Layout

```
src-tauri/src/
  main.rs           → Tauri entry, register all commands
  lib.rs            → Module declarations, plugin setup, AppState init
  commands.rs       → #[tauri::command] functions (16 commands)
  parser/mod.rs     → Parser dispatch + shared utilities (chapter splitting, ID generation)
  parser/txt.rs     → TXT parser (UTF-8/GBK auto-detect, BOM strip, regex chapter splitting)
  parser/epub.rs    → EPUB parser (spine traversal, HTML stripping, cover extraction, TOC)
  parser/pdf.rs     → PDF parser (text extraction, chapter detection)
  models.rs         → Book, BookMeta, Chapter, Bookmark, ReadingProgress, Settings, SearchResult
  storage.rs        → Read/write JSON + separate book content files + migration

src/
  index.html        → Single page shell
  main.js           → Entry point, imports app.js
  components/
    app.js          → All UI logic: library, reader, sidebar, settings, search, drag-drop, toast
  styles/
    main.css        → Layout, typography, responsive breakpoints, scrollbar styling
    glass.css       → Water-droplet glass effect, toast, loading overlay, accessibility
    themes.css      → Background photo variants with CSS gradient fallbacks + light themes
```

## Glass Effect System (Critical Visual Identity)

The water-droplet look is the defining feature. CSS in `styles/glass.css`:

- `.glass` — base panel: `backdrop-filter: blur(14px) saturate(180%)`, multi-layer box-shadow
- `.glass::before` — top-left highlight arc via radial-gradient (simulates overhead light)
- `.glass::after` — dual-color border via mask-composite trick (light top-left, dark bottom-right)
- `.glass--card` — variant for clickable cards with hover lift
- `.glass--prominent` — variant for main reading area
- `.glass--subtle` — variant for toolbars
- `.glass-btn` — water droplet button with inset highlights
- `.glass-btn:disabled` — reduced opacity, no pointer events
- `.glass-btn--primary` — blue accent variant
- `.glass-btn--danger` — red destructive variant

Key rules:
- Always use `backdrop-filter` — the real photo background must show through
- Layer multiple gradients; single flat color kills the effect
- Highlight arc goes top-left, simulating overhead light
- Keep text readable: ensure sufficient contrast against blurred background
- Buttons inside `.glass` panels do NOT have their own `backdrop-filter` (performance)

## Tauri Commands (16)

| Command | Description |
|---------|-------------|
| `open_book(filePath)` | Parse file, save metadata + chapters separately, return full Book |
| `get_library_meta()` | Return Vec<BookMeta> (no chapter content) |
| `get_book(bookId)` | Load metadata + chapters from separate file, return full Book |
| `get_chapter(bookId, index)` | Load single chapter from content file |
| `remove_book(bookId)` | Remove metadata + content file + progress + bookmarks |
| `save_progress(bookId, chapterIndex, scrollPosition)` | Save reading position + update last_opened_at |
| `get_progress(bookId)` | Get last reading position |
| `add_bookmark(bookId, chapterIndex, position, textSnippet)` | Add bookmark (UUID) |
| `get_bookmarks(bookId)` | List bookmarks for book |
| `remove_bookmark(bookmarkId)` | Delete bookmark |
| `save_settings(settings)` | Persist font size, line height, theme, font family |
| `get_settings()` | Load persisted settings |
| `search_book(bookId, query)` | Rust-side full-text search, returns Vec<SearchResult> |
| `batch_open_books(filePaths)` | Batch import multiple files |
| `refresh_book(bookId)` | Re-parse file, update chapters |

## Themes

9 built-in themes: default, forest, ocean, mountain, night, rain, abstract, day-warm, day-cool.
Light themes (day-warm, day-cool) override CSS variables for text/bg colors.
Theme previews show gradient swatches with Chinese labels.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `ArrowLeft` / `ArrowRight` | Previous/next chapter |
| `PageUp` / `PageDown` | Scroll page |
| `Home` / `End` | Scroll to top/bottom |
| `Escape` | Return to library |
| `Ctrl+D` | Add bookmark |
| `Ctrl+F` | Open search in sidebar |
| `Ctrl+B` | Toggle sidebar |

## Conventions

- Rust code: standard `rustfmt` defaults, `snake_case` functions, `CamelCase` types
- JS: ES modules, no framework, `camelCase` for functions
- CSS: BEM-ish naming (`.glass-panel`, `.glass-panel__highlight`, `.glass-panel--active`)
- Tauri commands return `Result<T, String>` — errors serialized as strings to frontend
- All user-facing text in Chinese (zh-CN)
- Use `escapeHtml()` and `escapeAttr()` in JS for any user-generated content in DOM

## Common Pitfalls

- `backdrop-filter` requires transparency; fully opaque background kills the blur
- Tauri v2 uses `window.__TAURI__.core.invoke` (not v1 API)
- EPUB parsing: must handle both EPUB 2 and EPUB 3 manifests
- EPUB cover extraction uses `base64::Engine::encode` (not deprecated `base64::encode`)
- `EpubDoc` requires generic parameter `R: Read + Seek`
- PDF text extraction is lossy — scanned PDFs return empty text (no OCR)
- Windows encoding: TXT files often use GBK; auto-detect tries UTF-8 first, falls back to GBK
- Tauri `withGlobalTauri: true` in tauri.conf.json exposes `window.__TAURI__` without npm package
- Capabilities: dialog permissions must be in `src-tauri/capabilities/default.json`
- `BookMeta` (metadata only) vs `Book` (full content) — use `get_library_meta` for list views
- Settings are persisted via `save_settings`/`get_settings` commands, not localStorage
- Bookmark IDs use UUID v4 — never use timestamps as IDs (collision risk)
- Old data format (Vec<Book> inline) auto-migrates to new format (Vec<BookMeta> + separate files)
