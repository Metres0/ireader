use crate::models::{AppData, BookMeta, BookType, Chapter, ReadingProgress, Bookmark, Settings};
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn get_data_dir(app_handle: &tauri::AppHandle) -> PathBuf {
    let data_dir = app_handle
        .path()
        .app_data_dir()
        .expect("无法获取应用数据目录");
    fs::create_dir_all(&data_dir).ok();
    data_dir
}

fn get_data_path(app_handle: &tauri::AppHandle) -> PathBuf {
    get_data_dir(app_handle).join("ireader_data.json")
}

fn get_books_dir(app_handle: &tauri::AppHandle) -> PathBuf {
    let dir = get_data_dir(app_handle).join("books");
    fs::create_dir_all(&dir).ok();
    dir
}

pub fn load_app_data(app_handle: &tauri::AppHandle) -> AppData {
    let path = get_data_path(app_handle);
    match fs::read_to_string(&path) {
        Ok(content) => {
            // Try new format first
            match serde_json::from_str::<AppData>(&content) {
                Ok(data) => return data,
                Err(_) => {}
            }
            // Try old format migration
            match migrate_from_old_format(app_handle, &content) {
                Some(data) => {
                    eprintln!("已从旧格式迁移数据");
                    save_app_data(app_handle, &data).ok();
                    return data;
                }
                None => {
                    eprintln!("数据文件损坏，已备份");
                    let backup = path.with_extension("json.bak");
                    fs::copy(&path, &backup).ok();
                    return AppData::default();
                }
            }
        }
        Err(_) => AppData::default(),
    }
}

fn migrate_from_old_format(app_handle: &tauri::AppHandle, content: &str) -> Option<AppData> {
    // Old format: library is Vec<Book> with chapters inline
    // New format: library is Vec<BookMeta>, chapters in separate files
    #[derive(serde::Deserialize)]
    struct OldBook {
        id: String,
        title: String,
        author: String,
        file_path: String,
        file_type: BookType,
        chapters: Vec<Chapter>,
        cover_data: Option<String>,
        added_at: i64,
    }

    #[derive(serde::Deserialize)]
    struct OldAppData {
        library: Vec<OldBook>,
        progress: Vec<ReadingProgress>,
        bookmarks: Vec<Bookmark>,
        #[serde(default)]
        settings: Settings,
    }

    let old_data: OldAppData = serde_json::from_str(content).ok()?;
    let books_dir = get_books_dir(app_handle);

    let mut library = Vec::new();
    for old_book in old_data.library {
        // Save chapters to separate file
        let content_path = books_dir.join(format!("{}.json", old_book.id));
        if let Ok(json) = serde_json::to_string(&old_book.chapters) {
            fs::write(&content_path, json).ok();
        }

        let total_chars = old_book.chapters.iter().map(|c| c.char_count).sum();
        library.push(BookMeta {
            id: old_book.id,
            title: old_book.title,
            author: old_book.author,
            file_path: old_book.file_path,
            file_type: old_book.file_type,
            chapter_count: old_book.chapters.len(),
            total_chars,
            cover_data: old_book.cover_data,
            added_at: old_book.added_at,
            last_opened_at: 0,
        });
    }

    Some(AppData {
        library,
        progress: old_data.progress,
        bookmarks: old_data.bookmarks,
        settings: old_data.settings,
    })
}

pub fn save_app_data(app_handle: &tauri::AppHandle, data: &AppData) -> Result<(), String> {
    let path = get_data_path(app_handle);
    let json = serde_json::to_string(data).map_err(|e| e.to_string())?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json).map_err(|e| format!("保存数据失败: {}", e))?;
    fs::rename(&tmp_path, &path).map_err(|e| format!("保存数据失败: {}", e))
}

pub fn save_book_content(app_handle: &tauri::AppHandle, book_id: &str, chapters: &[Chapter]) -> Result<(), String> {
    let path = get_books_dir(app_handle).join(format!("{}.json", book_id));
    let json = serde_json::to_string(chapters).map_err(|e| e.to_string())?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json).map_err(|e| format!("保存书籍内容失败: {}", e))?;
    fs::rename(&tmp_path, &path).map_err(|e| format!("保存书籍内容失败: {}", e))
}

pub fn load_book_content(app_handle: &tauri::AppHandle, book_id: &str) -> Result<Vec<Chapter>, String> {
    let path = get_books_dir(app_handle).join(format!("{}.json", book_id));
    let content = fs::read_to_string(&path).map_err(|e| format!("读取书籍内容失败: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("解析书籍内容失败: {}", e))
}

pub fn remove_book_content(app_handle: &tauri::AppHandle, book_id: &str) {
    let path = get_books_dir(app_handle).join(format!("{}.json", book_id));
    fs::remove_file(path).ok();
}

