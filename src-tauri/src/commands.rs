use crate::models::{AppData, Bookmark, Book, BookMeta, Chapter, ReadingProgress, SearchResult, Settings, current_timestamp};
use crate::parser;
use crate::storage;
use std::sync::Mutex;
use tauri::State;
use uuid::Uuid;

pub struct AppState {
    pub data: Mutex<AppData>,
}

#[tauri::command]
pub fn open_book(file_path: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<Book, String> {
    let book = parser::parse_file(&file_path)?;

    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    let meta = BookMeta::from(&book);
    if !data.library.iter().any(|b| b.id == book.id) {
        data.library.push(meta);
        storage::save_app_data(&app, &data)?;
    }
    storage::save_book_content(&app, &book.id, &book.chapters)?;

    Ok(book)
}

#[tauri::command]
pub fn get_library_meta(state: State<'_, AppState>) -> Result<Vec<BookMeta>, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    Ok(data.library.clone())
}

#[tauri::command]
pub fn get_book(book_id: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<Book, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    let meta = data.library
        .iter()
        .find(|b| b.id == book_id)
        .ok_or_else(|| "未找到该书籍".to_string())?;

    let chapters = storage::load_book_content(&app, &book_id)?;

    Ok(Book {
        id: meta.id.clone(),
        title: meta.title.clone(),
        author: meta.author.clone(),
        file_path: meta.file_path.clone(),
        file_type: meta.file_type.clone(),
        chapters,
        cover_data: meta.cover_data.clone(),
        added_at: meta.added_at,
    })
}

#[tauri::command]
pub fn get_chapter(book_id: String, chapter_index: usize, app: tauri::AppHandle) -> Result<Chapter, String> {
    let chapters = storage::load_book_content(&app, &book_id)?;
    chapters
        .into_iter()
        .find(|c| c.index == chapter_index)
        .ok_or_else(|| "未找到该章节".to_string())
}

#[tauri::command]
pub fn remove_book(book_id: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<(), String> {
    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    data.library.retain(|b| b.id != book_id);
    data.progress.retain(|p| p.book_id != book_id);
    data.bookmarks.retain(|b| b.book_id != book_id);
    storage::remove_book_content(&app, &book_id);
    storage::save_app_data(&app, &data)?;
    Ok(())
}

#[tauri::command]
pub fn save_progress(
    book_id: String,
    chapter_index: usize,
    scroll_position: f64,
    state: State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    if scroll_position.is_nan() || scroll_position.is_infinite() || scroll_position < 0.0 || scroll_position > 1.0 {
        return Err("无效的滚动位置".to_string());
    }

    let mut data = state.data.lock().map_err(|e| e.to_string())?;

    if let Some(meta) = data.library.iter_mut().find(|b| b.id == book_id) {
        meta.last_opened_at = current_timestamp();
    }

    let now = current_timestamp();

    if let Some(progress) = data.progress.iter_mut().find(|p| p.book_id == book_id) {
        progress.chapter_index = chapter_index;
        progress.scroll_position = scroll_position;
        progress.last_read_at = now;
    } else {
        data.progress.push(ReadingProgress {
            book_id,
            chapter_index,
            scroll_position,
            last_read_at: now,
        });
    }

    storage::save_app_data(&app, &data)?;
    Ok(())
}

#[tauri::command]
pub fn get_progress(book_id: String, state: State<'_, AppState>) -> Result<Option<ReadingProgress>, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    Ok(data.progress.iter().find(|p| p.book_id == book_id).cloned())
}

#[tauri::command]
pub fn add_bookmark(
    book_id: String,
    chapter_index: usize,
    position: usize,
    text_snippet: String,
    state: State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<Bookmark, String> {
    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    let now = current_timestamp();

    let bookmark = Bookmark {
        id: Uuid::new_v4().to_string(),
        book_id,
        chapter_index,
        position,
        text_snippet,
        created_at: now,
    };

    data.bookmarks.push(bookmark.clone());
    storage::save_app_data(&app, &data)?;
    Ok(bookmark)
}

#[tauri::command]
pub fn get_bookmarks(book_id: String, state: State<'_, AppState>) -> Result<Vec<Bookmark>, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    Ok(data
        .bookmarks
        .iter()
        .filter(|b| b.book_id == book_id)
        .cloned()
        .collect())
}

#[tauri::command]
pub fn remove_bookmark(bookmark_id: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<(), String> {
    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    data.bookmarks.retain(|b| b.id != bookmark_id);
    storage::save_app_data(&app, &data)?;
    Ok(())
}

#[tauri::command]
pub fn save_settings(settings: Settings, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<(), String> {
    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    data.settings = settings;
    storage::save_app_data(&app, &data)?;
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    Ok(data.settings.clone())
}

#[tauri::command]
pub fn search_book(book_id: String, query: String, app: tauri::AppHandle) -> Result<Vec<SearchResult>, String> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }

    let chapters = storage::load_book_content(&app, &book_id)?;
    let query_lower = query.to_lowercase();
    let mut results = Vec::new();

    for chapter in &chapters {
        let content_lower = chapter.content.to_lowercase();
        let mut start = 0;
        while let Some(idx) = content_lower[start..].find(&query_lower) {
            let abs_idx = start + idx;
            let snippet_start = abs_idx.saturating_sub(30);
            let snippet_end = (abs_idx + query.len() + 30).min(chapter.content.len());
            let snippet = chapter.content[snippet_start..snippet_end].to_string();

            results.push(SearchResult {
                chapter_index: chapter.index,
                chapter_title: chapter.title.clone(),
                snippet,
                position: abs_idx,
            });

            start = abs_idx + 1;
            if results.len() >= 200 {
                return Ok(results);
            }
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn batch_open_books(file_paths: Vec<String>, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mut succeeded = Vec::new();
    let mut failed = Vec::new();

    for path in file_paths {
        match parser::parse_file(&path) {
            Ok(book) => {
                let mut data = state.data.lock().map_err(|e| e.to_string())?;
                let meta = BookMeta::from(&book);
                if !data.library.iter().any(|b| b.id == book.id) {
                    data.library.push(meta);
                }
                storage::save_book_content(&app, &book.id, &book.chapters).ok();
                succeeded.push(book.title);
            }
            Err(e) => {
                failed.push(format!("{}: {}", path, e));
            }
        }
    }

    let data = state.data.lock().map_err(|e| e.to_string())?;
    storage::save_app_data(&app, &data)?;

    if failed.is_empty() {
        Ok(succeeded)
    } else {
        Err(format!("成功 {} 本, 失败 {} 本:\n{}", succeeded.len(), failed.len(), failed.join("\n")))
    }
}

#[tauri::command]
pub fn refresh_book(book_id: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<Book, String> {
    let file_path = {
        let data = state.data.lock().map_err(|e| e.to_string())?;
        data.library
            .iter()
            .find(|b| b.id == book_id)
            .map(|b| b.file_path.clone())
            .ok_or_else(|| "未找到该书籍".to_string())?
    };

    let book = parser::parse_file(&file_path)?;

    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    if let Some(meta) = data.library.iter_mut().find(|b| b.id == book_id) {
        meta.chapter_count = book.chapters.len();
        meta.total_chars = book.chapters.iter().map(|c| c.char_count).sum();
    }
    storage::save_app_data(&app, &data)?;
    storage::save_book_content(&app, &book_id, &book.chapters)?;

    Ok(book)
}

#[tauri::command]
pub fn export_library(state: State<'_, AppState>) -> Result<String, String> {
    let data = state.data.lock().map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&*data).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_library(json: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<usize, String> {
    let imported: AppData = serde_json::from_str(&json).map_err(|e| format!("JSON 解析失败: {}", e))?;
    let mut data = state.data.lock().map_err(|e| e.to_string())?;
    let mut count = 0;
    for meta in imported.library {
        if !data.library.iter().any(|b| b.id == meta.id) {
            data.library.push(meta);
            count += 1;
        }
    }
    storage::save_app_data(&app, &data)?;
    Ok(count)
}

#[tauri::command]
pub fn search_all_books(query: String, state: State<'_, AppState>, app: tauri::AppHandle) -> Result<Vec<SearchResult>, String> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }

    let data = state.data.lock().map_err(|e| e.to_string())?;
    let query_lower = query.to_lowercase();
    let mut results = Vec::new();

    for meta in &data.library {
        if let Ok(chapters) = storage::load_book_content(&app, &meta.id) {
            for chapter in &chapters {
                let content_lower = chapter.content.to_lowercase();
                if content_lower.contains(&query_lower) {
                    let idx = content_lower.find(&query_lower).unwrap_or(0);
                    let snippet_start = idx.saturating_sub(30);
                    let snippet_end = (idx + query.len() + 30).min(chapter.content.len());
                    results.push(SearchResult {
                        chapter_index: chapter.index,
                        chapter_title: format!("{} · {}", meta.title, chapter.title),
                        snippet: chapter.content[snippet_start..snippet_end].to_string(),
                        position: idx,
                    });
                    break;
                }
            }
        }
        if results.len() >= 50 {
            break;
        }
    }

    Ok(results)
}
