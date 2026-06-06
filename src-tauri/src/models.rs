use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Book {
    pub id: String,
    pub title: String,
    pub author: String,
    pub file_path: String,
    pub file_type: BookType,
    pub chapters: Vec<Chapter>,
    pub cover_data: Option<String>,
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookMeta {
    pub id: String,
    pub title: String,
    pub author: String,
    pub file_path: String,
    pub file_type: BookType,
    pub chapter_count: usize,
    pub total_chars: usize,
    pub cover_data: Option<String>,
    pub added_at: i64,
    #[serde(default)]
    pub last_opened_at: i64,
}

impl From<&Book> for BookMeta {
    fn from(book: &Book) -> Self {
        BookMeta {
            id: book.id.clone(),
            title: book.title.clone(),
            author: book.author.clone(),
            file_path: book.file_path.clone(),
            file_type: book.file_type.clone(),
            chapter_count: book.chapters.len(),
            total_chars: book.chapters.iter().map(|c| c.char_count).sum(),
            cover_data: book.cover_data.clone(),
            added_at: book.added_at,
            last_opened_at: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Chapter {
    pub index: usize,
    pub title: String,
    pub content: String,
    pub char_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum BookType {
    Txt,
    Epub,
    Pdf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadingProgress {
    pub book_id: String,
    pub chapter_index: usize,
    pub scroll_position: f64,
    pub last_read_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bookmark {
    pub id: String,
    pub book_id: String,
    pub chapter_index: usize,
    pub position: usize,
    pub text_snippet: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Settings {
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_line_height")]
    pub line_height: u32,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_font_family")]
    pub font_family: String,
}

fn default_font_size() -> u32 { 17 }
fn default_line_height() -> u32 { 19 }
fn default_theme() -> String { "default".to_string() }
fn default_font_family() -> String { "Microsoft YaHei".to_string() }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppData {
    pub library: Vec<BookMeta>,
    pub progress: Vec<ReadingProgress>,
    pub bookmarks: Vec<Bookmark>,
    #[serde(default)]
    pub settings: Settings,
}

impl Default for AppData {
    fn default() -> Self {
        Self {
            library: Vec::new(),
            progress: Vec::new(),
            bookmarks: Vec::new(),
            settings: Settings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResult {
    pub chapter_index: usize,
    pub chapter_title: String,
    pub snippet: String,
    pub position: usize,
}

pub fn current_timestamp() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}
