use crate::models::{Book, Chapter, current_timestamp};
use epub::doc::EpubDoc;
use std::path::Path;
use std::sync::LazyLock;
use std::io::{Read, Seek};
use regex::Regex;
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;

use super::{generate_id, get_book_type};

static HEADING_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<h[1-3][^>]*>(.*?)</h[1-3]>").unwrap()
});

static TAG_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"<[^>]+>").unwrap()
});

static SPACES_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\n{3,}").unwrap()
});

static SCRIPT_STYLE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<(script|style)[^>]*>.*?</\1>").unwrap()
});

static NUMERIC_ENTITY_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"&#(\d+);").unwrap()
});

static HEX_ENTITY_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"&#x([0-9a-fA-F]+);").unwrap()
});

pub fn parse(file_path: &str) -> Result<Book, String> {
    let mut epub_doc =
        EpubDoc::new(file_path).map_err(|e| format!("打开 EPUB 失败: {}", e))?;

    let title = epub_doc
        .mdata("title")
        .map(|m| m.value.clone())
        .unwrap_or_else(|| {
            Path::new(file_path)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("未知书名")
                .to_string()
        });

    let author = epub_doc
        .mdata("creator")
        .map(|m| m.value.clone())
        .unwrap_or_default();

    let spine: Vec<String> = epub_doc
        .spine
        .iter()
        .map(|s| s.idref.clone())
        .collect();

    let mut chapters = Vec::new();

    for (i, item_id) in spine.iter().enumerate() {
        if let Some((content, _)) = epub_doc.get_resource(item_id) {
            let text = String::from_utf8_lossy(&content).to_string();
            let chapter_title = extract_epub_title(&text, i);
            let plain_text = strip_html(&text);

            if plain_text.trim().is_empty() {
                continue;
            }

            let trimmed = plain_text.trim().to_string();
            chapters.push(Chapter {
                index: chapters.len(),
                title: chapter_title,
                content: trimmed.clone(),
                char_count: trimmed.chars().count(),
            });
        }
    }

    if chapters.is_empty() {
        return Err("EPUB 文件没有可读内容".to_string());
    }

    // Extract cover image
    let cover_data = extract_cover(&mut epub_doc);

    Ok(Book {
        id: generate_id(file_path),
        title,
        author,
        file_path: file_path.to_string(),
        file_type: get_book_type(file_path),
        chapters,
        cover_data,
        added_at: current_timestamp(),
    })
}

fn extract_cover<R: Read + Seek>(epub_doc: &mut EpubDoc<R>) -> Option<String> {
    // Try to get cover from metadata
    if let Some(cover_id) = epub_doc.get_cover_id() {
        if let Some((cover_data, mime)) = epub_doc.get_resource(&cover_id) {
            let base64 = BASE64.encode(&cover_data);
            return Some(format!("data:{};base64,{}", mime, base64));
        }
    }
    // Fallback: try to find cover in resources
    let resource_ids: Vec<String> = epub_doc.resources.keys().cloned().collect();
    for id in &resource_ids {
        if let Some(resource) = epub_doc.resources.get(id) {
            if resource.mime.starts_with("image/") && (id.contains("cover") || id.contains("Cover")) {
                if let Some((cover_data, mime)) = epub_doc.get_resource(id) {
                    let base64 = BASE64.encode(&cover_data);
                    return Some(format!("data:{};base64,{}", mime, base64));
                }
            }
        }
    }
    None
}

fn strip_html(html: &str) -> String {
    // Remove script and style content first
    let no_scripts = SCRIPT_STYLE_RE.replace_all(html, "");
    // Remove all tags
    let no_tags = TAG_RE.replace_all(&no_scripts, "\n");
    // Normalize whitespace
    let no_spaces = SPACES_RE.replace_all(&no_tags, "\n\n");
    // Decode HTML entities
    let decoded = decode_entities(&no_spaces);
    decoded.trim().to_string()
}

fn decode_entities(text: &str) -> String {
    let mut result = text.to_string();
    result = result.replace("&amp;", "&");
    result = result.replace("&lt;", "<");
    result = result.replace("&gt;", ">");
    result = result.replace("&quot;", "\"");
    result = result.replace("&nbsp;", " ");
    result = result.replace("&#39;", "'");
    result = result.replace("&apos;", "'");
    // Use pre-compiled regexes
    result = NUMERIC_ENTITY_RE.replace_all(&result, |caps: &regex::Captures| {
        let code: u32 = caps[1].parse().unwrap_or(0);
        char::from_u32(code).map(|c| c.to_string()).unwrap_or_default()
    }).to_string();
    result = HEX_ENTITY_RE.replace_all(&result, |caps: &regex::Captures| {
        let code = u32::from_str_radix(&caps[1], 16).unwrap_or(0);
        char::from_u32(code).map(|c| c.to_string()).unwrap_or_default()
    }).to_string();
    result
}

fn extract_epub_title(html: &str, fallback: usize) -> String {
    if let Some(caps) = HEADING_RE.captures(html) {
        let title = strip_html(&caps[1]);
        if !title.trim().is_empty() {
            return title.trim().to_string();
        }
    }
    format!("第{}章", fallback + 1)
}
