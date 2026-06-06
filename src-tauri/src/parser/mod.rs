pub mod epub;
pub mod pdf;
pub mod txt;

use crate::models::{Book, BookType};
use std::path::Path;
use std::sync::LazyLock;
use regex::Regex;

static CHAPTER_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?m)^(第[一二三四五六七八九十百千零〇\d]+[章节回卷篇集部].*|Chapter\s+\d+.*|CHAPTER\s+\d+.*)").unwrap()
});

pub fn parse_file(file_path: &str) -> Result<Book, String> {
    let path = Path::new(file_path);
    if !path.exists() {
        return Err(format!("文件不存在: {}", file_path));
    }
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    match extension.as_str() {
        "txt" => txt::parse(file_path),
        "epub" => epub::parse(file_path),
        "pdf" => pdf::parse(file_path),
        _ => Err(format!("不支持的文件格式: .{}", extension)),
    }
}

pub fn generate_id(file_path: &str) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    file_path.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

pub fn get_book_type(file_path: &str) -> BookType {
    let ext = Path::new(file_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    match ext.as_str() {
        "txt" => BookType::Txt,
        "epub" => BookType::Epub,
        "pdf" => BookType::Pdf,
        _ => BookType::Txt,
    }
}

pub fn split_chapters_by_heading(content: &str) -> Vec<(usize, String)> {
    let mut splits: Vec<(usize, String)> = Vec::new();
    for mat in CHAPTER_RE.find_iter(content) {
        let title = mat.as_str().trim().to_string();
        splits.push((mat.start(), title));
    }
    if splits.is_empty() || splits[0].0 > 0 {
        splits.insert(0, (0, String::new()));
    }
    splits
}

pub fn extract_title_from_line(text: &str, fallback_index: usize) -> String {
    let first_line = text.lines().next().unwrap_or("").trim();
    if first_line.chars().count() < 50 && !first_line.is_empty() {
        first_line.to_string()
    } else {
        format!("第{}章", fallback_index + 1)
    }
}
