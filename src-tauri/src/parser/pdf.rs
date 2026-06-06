use crate::models::{Book, Chapter, current_timestamp};
use std::path::Path;

use super::{generate_id, get_book_type, split_chapters_by_heading, extract_title_from_line};

pub fn parse(file_path: &str) -> Result<Book, String> {
    let text = pdf_extract::extract_text(file_path)
        .map_err(|e| format!("PDF 解析失败: {}", e))?;

    if text.trim().is_empty() {
        return Err("PDF 文件没有可提取的文本内容（可能是扫描件，暂不支持 OCR）".to_string());
    }

    let title = Path::new(file_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("未知书名")
        .to_string();

    let chapters = split_pdf_chapters(&text);

    Ok(Book {
        id: generate_id(file_path),
        title,
        author: String::new(),
        file_path: file_path.to_string(),
        file_type: get_book_type(file_path),
        chapters,
        cover_data: None,
        added_at: current_timestamp(),
    })
}

fn split_pdf_chapters(text: &str) -> Vec<Chapter> {
    let splits = split_chapters_by_heading(text);

    let mut chapters = Vec::new();
    for i in 0..splits.len() {
        let start = splits[i].0;
        let end = if i + 1 < splits.len() {
            splits[i + 1].0
        } else {
            text.len()
        };

        let chunk = text[start..end].trim();
        if chunk.is_empty() {
            continue;
        }

        let title = if !splits[i].1.is_empty() {
            splits[i].1.clone()
        } else {
            extract_title_from_line(chunk, i)
        };

        chapters.push(Chapter {
            index: chapters.len(),
            title,
            content: chunk.to_string(),
            char_count: chunk.chars().count(),
        });
    }

    if chapters.is_empty() {
        chapters.push(Chapter {
            index: 0,
            title: "全文".to_string(),
            content: text.to_string(),
            char_count: text.chars().count(),
        });
    }

    chapters
}
