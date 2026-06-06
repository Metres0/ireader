use crate::models::{Book, Chapter, current_timestamp};
use encoding_rs::{GBK, UTF_8};
use std::fs;

use super::{generate_id, get_book_type, split_chapters_by_heading, extract_title_from_line};

pub fn parse(file_path: &str) -> Result<Book, String> {
    let raw_bytes = fs::read(file_path).map_err(|e| format!("读取文件失败: {}", e))?;

    let (utf8_text, _, had_errors) = UTF_8.decode(&raw_bytes);
    let content = if had_errors {
        let (gbk_text, _, _) = GBK.decode(&raw_bytes);
        gbk_text.into_owned()
    } else {
        utf8_text.into_owned()
    };
    let content = content.strip_prefix('\u{feff}').unwrap_or(&content).to_string();

    let filename = std::path::Path::new(file_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("未知书名");

    let (title, author) = extract_metadata(&content, filename);

    let chapters = split_chapters(&content);

    Ok(Book {
        id: generate_id(file_path),
        title,
        author,
        file_path: file_path.to_string(),
        file_type: get_book_type(file_path),
        chapters,
        cover_data: None,
        added_at: current_timestamp(),
    })
}

fn extract_metadata(content: &str, filename: &str) -> (String, String) {
    let first_lines: Vec<&str> = content.lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .take(20)
        .collect();

    let author_patterns = [
        "作者：", "作者:", "作者：", "作者:",
        "Author:", "AUTHOR:", "author:",
        "@ author:", "by ",
    ];

    let title_patterns = ["书名：", "书名:", "小说名：", "《", "Title:", "TITLE:"];

    let mut title = filename.to_string();
    let mut author = String::new();

    for line in &first_lines {
        for pat in &author_patterns {
            if let Some(idx) = line.find(pat) {
                let extracted = line[idx + pat.len()..].trim();
                if !extracted.is_empty() && extracted.len() < 50 {
                    author = extracted.to_string();
                }
            }
        }
        for pat in &title_patterns {
            if let Some(idx) = line.find(pat) {
                if *pat == "《" {
                    if let Some(end) = line.find("》") {
                        title = line[idx + pat.len()..end].to_string();
                    }
                } else {
                    let extracted = line[idx + pat.len()..].trim();
                    if !extracted.is_empty() && extracted.len() < 60 {
                        title = extracted.to_string();
                    }
                }
            }
        }
    }

    // Auto-detect: very long first line might be a title
    if author.is_empty() && !first_lines.is_empty() {
        if first_lines[0].len() < 30 && first_lines[0].chars().count() < 15 {
            title = first_lines[0].to_string();
        }
    }

    (title, author)
}

fn split_chapters(content: &str) -> Vec<Chapter> {
    let splits = split_chapters_by_heading(content);

    let mut chapters = Vec::new();
    for i in 0..splits.len() {
        let start = splits[i].0;
        let end = if i + 1 < splits.len() {
            splits[i + 1].0
        } else {
            content.len()
        };

        let chapter_text = &content[start..end];
        let trimmed = chapter_text.trim();

        if trimmed.is_empty() {
            continue;
        }

        let title = if !splits[i].1.is_empty() {
            splits[i].1.clone()
        } else {
            extract_title_from_line(trimmed, i)
        };

        chapters.push(Chapter {
            index: chapters.len(),
            title,
            content: trimmed.to_string(),
            char_count: trimmed.chars().count(),
        });
    }

    if chapters.is_empty() {
        chapters.push(Chapter {
            index: 0,
            title: "全文".to_string(),
            content: content.to_string(),
            char_count: content.chars().count(),
        });
    }

    chapters
}
