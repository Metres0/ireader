mod commands;
mod models;
mod parser;
mod storage;

use commands::AppState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data = storage::load_app_data(app.handle());
            app.manage(AppState {
                data: Mutex::new(data),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::open_book,
            commands::get_library_meta,
            commands::get_book,
            commands::get_chapter,
            commands::remove_book,
            commands::save_progress,
            commands::get_progress,
            commands::add_bookmark,
            commands::get_bookmarks,
            commands::remove_bookmark,
            commands::save_settings,
            commands::get_settings,
            commands::search_book,
            commands::batch_open_books,
            commands::refresh_book,
            commands::export_library,
            commands::import_library,
            commands::search_all_books,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
