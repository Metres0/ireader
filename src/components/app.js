const { invoke } = window.__TAURI__.core;
const { open } = window.__TAURI__.dialog;

let currentView = 'library';
let currentBook = null;
let currentChapterIndex = 0;
let chapterCache = new Map();
const MAX_CACHED_CHAPTERS = 5;
let sidebarVisible = true;
let currentSidebarTab = 'toc';
let searchQuery = '';
let scrollSaveTimer = null;
let settingsSaveTimer = null;
let sortOrder = 'recent';
let isTtsPlaying = false;
let availableZhVoices = [];
let ttsVoiceIdx = 0;

export function init() {
  render();
  setupGlobalEvents();
  setupDragDrop();
  setupBeforeUnload();
  restoreSettings();
  loadLibrary();
}

function render() {
  document.querySelector('#app').innerHTML = `
    <div id="bg-photo"></div>
    <div id="bg-overlay"></div>
    <div id="toast-container"></div>
    <div id="loading-overlay" class="hidden">
      <div class="loading-spinner"></div>
      <div class="loading-text">正在加载...</div>
    </div>

    <div class="toolbar glass glass--subtle">
      <div class="toolbar__left">
        <button class="glass-btn" id="btn-home" title="返回书架">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </button>
        <span class="toolbar__title" id="toolbar-title">iReader</span>
      </div>
      <div class="toolbar__right">
        <button class="glass-btn hidden" id="btn-toggle-sidebar" title="侧边栏 (Ctrl+B)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <line x1="15" y1="3" x2="15" y2="21"/>
          </svg>
        </button>
        <button class="glass-btn glass-btn--primary" id="btn-open">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:6px;vertical-align:middle">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
          打开书籍
        </button>
      </div>
    </div>

    <div class="content">
      <div id="library-view" class="library">
        <div class="library__toolbar" id="library-toolbar">
          <div class="library__sort">
            <button class="glass-btn sort-btn sort-btn--active" data-sort="recent">最近阅读</button>
            <button class="glass-btn sort-btn" data-sort="title">按书名</button>
            <button class="glass-btn sort-btn" data-sort="added">按添加</button>
          </div>
        </div>
        <div class="library__grid glass-scroll" id="book-grid"></div>
        <div class="library__empty hidden" id="library-empty">
          <div class="library__empty-icon">📚</div>
          <div class="library__empty-text">点击「打开书籍」或拖放文件开始阅读</div>
          <div style="font-size:13px;color:var(--text-muted)">支持 TXT、EPUB、PDF 格式</div>
        </div>
      </div>

      <div id="reader-view" class="reader hidden">
        <div class="reader__toolbar glass glass--subtle">
          <button class="glass-btn" id="btn-prev-chapter">上一章</button>
          <span class="reader__title" id="chapter-title"></span>
          <button class="glass-btn" id="btn-next-chapter">下一章</button>
        </div>
        <div class="reader__content glass glass--prominent glass-scroll" id="reader-content"></div>
        <div class="reader__footer">
          <span class="reader__progress" id="reader-progress"></span>
          <button class="glass-btn" id="btn-tts" title="朗读 (Ctrl+R)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z"/>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
            </svg>
          </button>
          <button class="glass-btn" id="btn-bookmark" title="添加书签 (Ctrl+D)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
            </svg>
          </button>
        </div>
      </div>

      <div id="sidebar" class="sidebar glass glass--subtle hidden">
        <div class="sidebar__header">
          <span class="sidebar__title" id="sidebar-title">目录</span>
          <button class="glass-btn" id="btn-close-sidebar" style="padding:4px 8px;font-size:12px">✕</button>
        </div>
        <div class="sidebar__tabs">
          <button class="sidebar__tab sidebar__tab--active" data-tab="toc">目录</button>
          <button class="sidebar__tab" data-tab="bookmarks">书签</button>
          <button class="sidebar__tab" data-tab="search">搜索</button>
          <button class="sidebar__tab" data-tab="settings">设置</button>
        </div>
        <div class="sidebar__content glass-scroll" id="sidebar-content"></div>
      </div>
    </div>
  `;
}

function setupGlobalEvents() {
  document.getElementById('btn-open').addEventListener('click', handleOpenBook);
  document.getElementById('btn-home').addEventListener('click', goHome);
  document.getElementById('btn-prev-chapter').addEventListener('click', () => navigateChapter(-1));
  document.getElementById('btn-next-chapter').addEventListener('click', () => navigateChapter(1));
  document.getElementById('btn-bookmark').addEventListener('click', handleAddBookmark);
  document.getElementById('btn-tts').addEventListener('click', toggleTTS);
  document.getElementById('btn-close-sidebar').addEventListener('click', toggleSidebar);
  document.getElementById('btn-toggle-sidebar').addEventListener('click', toggleSidebar);
  document.getElementById('book-grid').addEventListener('click', handleLibraryClick);

  document.querySelectorAll('.sidebar__tab').forEach(tab => {
    tab.addEventListener('click', () => {
      currentSidebarTab = tab.dataset.tab;
      document.querySelectorAll('.sidebar__tab').forEach(t => t.classList.remove('sidebar__tab--active'));
      tab.classList.add('sidebar__tab--active');
      renderSidebarTab(currentSidebarTab);
    });
  });

  document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('sort-btn--active'));
      btn.classList.add('sort-btn--active');
      sortOrder = btn.dataset.sort;
      loadLibrary();
    });
  });

  document.addEventListener('keydown', handleKeyboard);

  const readerContent = document.getElementById('reader-content');
  if (readerContent) {
    readerContent.addEventListener('scroll', () => {
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = setTimeout(() => saveCurrentProgress(), 2000);
    });
  }
}

function setupDragDrop() {
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    document.getElementById('app').classList.add('drag-over');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !document.getElementById('app').contains(e.relatedTarget)) {
      document.getElementById('app').classList.remove('drag-over');
    }
  });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    document.getElementById('app').classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files);
    const validFiles = files.filter(f => {
      const ext = f.name.split('.').pop().toLowerCase();
      return ['txt', 'epub', 'pdf'].includes(ext);
    });

    if (validFiles.length === 0) {
      showToast('不支持的文件格式', 'error');
      return;
    }

    const paths = validFiles.map(f => f.path).filter(Boolean);
    if (paths.length === 0) {
      showToast('无法获取文件路径，请使用"打开书籍"按钮', 'error');
      return;
    }

    if (paths.length === 1) {
      await openBookByPath(paths[0]);
    } else {
      await batchOpenBooks(paths);
    }
  });
}

function setupBeforeUnload() {
  window.addEventListener('beforeunload', () => {
    if (currentBook) {
      const scrollEl = document.getElementById('reader-content');
      const scrollPos = scrollEl ? scrollEl.scrollTop / (scrollEl.scrollHeight || 1) : 0;
      invoke('save_progress', {
        bookId: currentBook.id,
        chapterIndex: currentChapterIndex,
        scrollPosition: Math.max(0, Math.min(1, scrollPos)),
      }).catch(() => {});
    }
  });
}

async function restoreSettings() {
  try {
    const settings = await invoke('get_settings');
    document.body.dataset.theme = settings.theme || 'default';
    applyFontFamily(settings.font_family || 'Microsoft YaHei');
    const readerEl = document.getElementById('reader-content');
    if (readerEl) {
      readerEl.style.fontSize = (settings.font_size || 17) + 'px';
      readerEl.style.lineHeight = ((settings.line_height || 19) / 10).toString();
    }
  } catch (e) {
    document.body.dataset.theme = 'default';
  }
}

function applyFontFamily(family) {
  document.body.style.fontFamily = `'${family}', 'PingFang SC', 'Noto Sans SC', sans-serif`;
}

function showLoading(text) {
  const overlay = document.getElementById('loading-overlay');
  overlay.querySelector('.loading-text').textContent = text || '正在加载...';
  overlay.classList.remove('hidden');
}

function hideLoading() {
  document.getElementById('loading-overlay').classList.add('hidden');
}

function showToast(message, type) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast--${type || 'info'}`;
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('toast--visible'));
  setTimeout(() => {
    toast.classList.remove('toast--visible');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

async function handleOpenBook() {
  try {
    const filePath = await open({
      multiple: false,
      filters: [{
        name: '书籍文件',
        extensions: ['txt', 'epub', 'pdf']
      }]
    });
    if (!filePath) return;
    await openBookByPath(filePath);
  } catch (err) {
    showToast('打开书籍失败: ' + err, 'error');
  }
}

async function batchOpenBooks(filePaths) {
  showLoading(`正在导入 ${filePaths.length} 本书籍...`);
  try {
    const result = await invoke('batch_open_books', { filePaths });
    showToast(`成功导入 ${result.length} 本书籍`, 'success');
    loadLibrary();
  } catch (err) {
    showToast(err, 'error');
  } finally {
    hideLoading();
  }
}

async function openBookByPath(filePath) {
  showLoading('正在解析书籍...');
  try {
    const book = await invoke('open_book', { filePath });
    stripChapterContent(book);
    currentBook = book;
    const progress = await invoke('get_progress', { bookId: book.id });
    currentChapterIndex = progress ? progress.chapter_index : 0;
    showReader();
    if (progress && progress.scroll_position > 0) {
      requestAnimationFrame(() => {
        const el = document.getElementById('reader-content');
        if (el) el.scrollTop = progress.scroll_position * el.scrollHeight;
      });
    }
  } catch (err) {
    showToast('打开失败: ' + err, 'error');
  } finally {
    hideLoading();
  }
}

async function loadLibrary() {
  try {
    let books = await invoke('get_library_meta');

    switch (sortOrder) {
      case 'recent':
        books.sort((a, b) => (b.last_opened_at || b.added_at) - (a.last_opened_at || a.added_at));
        break;
      case 'title':
        books.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
        break;
      case 'added':
        books.sort((a, b) => b.added_at - a.added_at);
        break;
    }

    renderLibrary(books);
  } catch (err) {
    showToast('加载书架失败', 'error');
  }
}

function renderLibrary(books) {
  const grid = document.getElementById('book-grid');
  const empty = document.getElementById('library-empty');

  if (books.length === 0) {
    grid.classList.add('hidden');
    empty.classList.remove('hidden');
    return;
  }

  grid.classList.remove('hidden');
  empty.classList.add('hidden');

  const icons = { Txt: '📄', Epub: '📖', Pdf: '📕' };
  grid.innerHTML = books.map(book => `
    <div class="book-card glass glass--card" data-id="${escapeAttr(book.id)}">
      ${book.cover_data
        ? `<div class="book-card__cover"><img src="${escapeAttr(book.cover_data)}" alt="${escapeHtml(book.title)}"></div>`
        : `<div class="book-card__icon">${icons[book.file_type] || '📄'}</div>`
      }
      <div class="book-card__info">
        <div class="book-card__title">${escapeHtml(book.title)}</div>
        <div class="book-card__meta">${book.author ? escapeHtml(book.author) + ' · ' : ''}${book.chapter_count} 章 · ${formatCharCount(book.total_chars)}</div>
      </div>
      <div class="book-card__actions">
        <button class="glass-btn book-card__btn btn-read" data-id="${escapeAttr(book.id)}">阅读</button>
        <button class="glass-btn book-card__btn btn-remove" data-id="${escapeAttr(book.id)}" style="color:var(--text-muted)">移除</button>
      </div>
    </div>
  `).join('');
}

async function handleLibraryClick(e) {
  const readBtn = e.target.closest('.btn-read');
  const removeBtn = e.target.closest('.btn-remove');

  if (readBtn) {
    e.stopPropagation();
    const id = readBtn.dataset.id;
    showLoading('正在加载书籍...');
    try {
      const book = await invoke('get_book', { bookId: id });
      stripChapterContent(book);
      currentBook = book;
      const progress = await invoke('get_progress', { bookId: book.id });
      currentChapterIndex = progress ? progress.chapter_index : 0;
      showReader();
      if (progress && progress.scroll_position > 0) {
        requestAnimationFrame(() => {
          const el = document.getElementById('reader-content');
          if (el) el.scrollTop = progress.scroll_position * el.scrollHeight;
        });
      }
    } catch (err) {
      showToast('打开失败: ' + err, 'error');
    } finally {
      hideLoading();
    }
  } else if (removeBtn) {
    e.stopPropagation();
    const id = removeBtn.dataset.id;
    if (confirm('确定要移除这本书吗？')) {
      try {
        await invoke('remove_book', { bookId: id });
        loadLibrary();
        showToast('已移除', 'info');
      } catch (err) {
        showToast('移除失败: ' + err, 'error');
      }
    }
  }
}

function showReader() {
  currentView = 'reader';
  document.getElementById('library-view').classList.add('hidden');
  document.getElementById('reader-view').classList.remove('hidden');
  document.getElementById('sidebar').classList.remove('hidden');
  document.getElementById('btn-toggle-sidebar').classList.remove('hidden');
  document.getElementById('toolbar-title').textContent = currentBook.title;
  sidebarVisible = true;
  renderChapter();
  renderSidebarTab('toc');
}

async function goHome() {
  await saveCurrentProgress();
  currentView = 'library';
  document.getElementById('library-view').classList.remove('hidden');
  document.getElementById('reader-view').classList.add('hidden');
  document.getElementById('sidebar').classList.add('hidden');
  document.getElementById('btn-toggle-sidebar').classList.add('hidden');
  document.getElementById('toolbar-title').textContent = 'iReader';
  currentBook = null;
  loadLibrary();
}

function stripChapterContent(book) {
  for (const ch of book.chapters) {
    ch._content = ch.content;
    ch.content = '';
  }
}

async function loadChapterContent(chapterIndex) {
  if (chapterCache.has(chapterIndex)) {
    return chapterCache.get(chapterIndex);
  }
  const ch = await invoke('get_chapter', { bookId: currentBook.id, chapterIndex });
  if (chapterCache.size >= MAX_CACHED_CHAPTERS) {
    const firstKey = chapterCache.keys().next().value;
    chapterCache.delete(firstKey);
  }
  chapterCache.set(chapterIndex, ch.content);
  return ch.content;
}

function renderChapter() {
  if (!currentBook) return;
  const chapter = currentBook.chapters[currentChapterIndex];
  if (!chapter) return;

  document.getElementById('chapter-title').textContent = chapter.title;

  const contentEl = document.getElementById('reader-content');
  contentEl.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:40px">加载中...</p>';

  loadChapterContent(currentChapterIndex).then(content => {
    if (currentBook && currentChapterIndex >= 0) {
      contentEl.innerHTML = '';
      const fragment = document.createDocumentFragment();
      const paragraphs = splitParagraphs(content);
      for (const para of paragraphs) {
        const p = document.createElement('p');
        if (searchQuery) {
          p.innerHTML = highlightSearch(escapeHtml(para), searchQuery);
        } else {
          p.textContent = para;
        }
        fragment.appendChild(p);
      }
      contentEl.appendChild(fragment);
    }
  });

  const totalChapters = currentBook.chapters.length;
  const percentage = ((currentChapterIndex + 1) / totalChapters * 100).toFixed(1);
  document.getElementById('reader-progress').textContent =
    `第${currentChapterIndex + 1}章/共${totalChapters}章 (${percentage}%)`;

  const prevBtn = document.getElementById('btn-prev-chapter');
  const nextBtn = document.getElementById('btn-next-chapter');
  prevBtn.disabled = currentChapterIndex === 0;
  nextBtn.disabled = currentChapterIndex === totalChapters - 1;

  updateTocActive();
}

async function navigateChapter(delta) {
  if (!currentBook) return;
  const newIndex = currentChapterIndex + delta;
  if (newIndex < 0 || newIndex >= currentBook.chapters.length) return;
  await saveCurrentProgress();
  currentChapterIndex = newIndex;
  renderChapter();
}

async function saveCurrentProgress() {
  if (!currentBook) return;
  const scrollEl = document.getElementById('reader-content');
  const scrollPos = scrollEl ? scrollEl.scrollTop / (scrollEl.scrollHeight || 1) : 0;
  try {
    await invoke('save_progress', {
      bookId: currentBook.id,
      chapterIndex: currentChapterIndex,
      scrollPosition: Math.max(0, Math.min(1, scrollPos)),
    });
  } catch (err) {
    console.error('保存进度失败:', err);
  }
}

async function handleAddBookmark() {
  if (!currentBook) return;
  const chapter = currentBook.chapters[currentChapterIndex];
  const scrollEl = document.getElementById('reader-content');
  const scrollPos = scrollEl ? scrollEl.scrollTop : 0;

  const visibleLines = Math.floor(scrollEl.clientHeight / 30);
  const currentLine = Math.floor(scrollPos / 30);
  const startLine = Math.max(0, currentLine);
  const lines = chapter.content.split('\n').filter(l => l.trim());
  const snippetLines = lines.slice(startLine, startLine + 3);
  const snippet = snippetLines.join(' ').substring(0, 80) + (snippetLines.length > 0 ? '...' : '');

  try {
    await invoke('add_bookmark', {
      bookId: currentBook.id,
      chapterIndex: currentChapterIndex,
      position: Math.floor(scrollPos),
      textSnippet: snippet || chapter.content.substring(0, 80) + '...',
    });
    showToast('书签已添加', 'info');
  } catch (err) {
    showToast('添加书签失败: ' + err, 'error');
  }
}

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  sidebarVisible = !sidebarVisible;
  sidebar.classList.toggle('hidden', !sidebarVisible);
  if (sidebarVisible && currentSidebarTab === 'toc') {
    scrollToCurrentTocItem();
  }
}

function updateTocActive() {
  if (currentSidebarTab !== 'toc') return;
  document.querySelectorAll('.toc-item').forEach(item => {
    const idx = parseInt(item.dataset.index, 10);
    item.classList.toggle('toc-item--active', idx === currentChapterIndex);
  });
  scrollToCurrentTocItem();
}

function scrollToCurrentTocItem() {
  const activeItem = document.querySelector('.toc-item--active');
  if (activeItem) {
    activeItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

async function renderSidebarTab(tab) {
  const container = document.getElementById('sidebar-content');

  if (tab === 'toc') {
    if (!currentBook) { container.innerHTML = ''; return; }
    container.innerHTML = `<ul class="toc-list">
      ${currentBook.chapters.map((ch, i) => `
        <li class="toc-item ${i === currentChapterIndex ? 'toc-item--active' : ''}" data-index="${i}">
          ${escapeHtml(ch.title)}
        </li>
      `).join('')}
    </ul>`;
    container.querySelectorAll('.toc-item').forEach(item => {
      item.addEventListener('click', async () => {
        await saveCurrentProgress();
        currentChapterIndex = parseInt(item.dataset.index, 10);
        renderChapter();
      });
    });
    scrollToCurrentTocItem();
  } else if (tab === 'bookmarks') {
    if (!currentBook) { container.innerHTML = ''; return; }
    const bookmarks = await invoke('get_bookmarks', { bookId: currentBook.id });
    if (bookmarks.length === 0) {
      container.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px">暂无书签</div>';
      return;
    }
    container.innerHTML = bookmarks.map(bm => `
      <div class="bookmark-item" data-chapter="${bm.chapter_index}" data-bm-id="${escapeAttr(bm.id)}">
        <div class="bookmark-item__text">${escapeHtml(bm.text_snippet)}</div>
        <div class="bookmark-item__meta">
          <span>${currentBook.chapters[bm.chapter_index]?.title || ''}</span>
          <button class="glass-btn bookmark-delete-btn" data-bm-id="${escapeAttr(bm.id)}" style="padding:2px 8px;font-size:11px;color:var(--text-muted)">删除</button>
        </div>
      </div>
    `).join('');
    container.querySelectorAll('.bookmark-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('.bookmark-delete-btn')) return;
        currentChapterIndex = parseInt(item.dataset.chapter, 10);
        renderChapter();
      });
    });
    container.querySelectorAll('.bookmark-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await invoke('remove_bookmark', { bookmarkId: btn.dataset.bmId });
          showToast('书签已删除', 'info');
          renderSidebarTab('bookmarks');
        } catch (err) {
          showToast('删除失败', 'error');
        }
      });
    });
  } else if (tab === 'search') {
    container.innerHTML = `
      <div class="search-box">
        <input type="text" class="glass-input" id="search-input" placeholder="搜索书内文字... (Ctrl+F)" style="width:100%;margin-bottom:12px">
        <div id="search-results"></div>
      </div>
    `;
    const input = document.getElementById('search-input');
    let debounceTimer;
    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => performSearch(input.value), 300);
    });
    input.focus();
  } else if (tab === 'settings') {
    const settings = await invoke('get_settings').catch(() => ({ font_size: 17, line_height: 19, theme: 'default', font_family: 'Microsoft YaHei' }));
    container.innerHTML = `
      <div class="settings-group">
        <div class="settings-group__label">背景主题</div>
        <div class="theme-grid">
          ${['default','forest','ocean','mountain','night','rain','abstract','day-warm','day-cool'].map(t => `
            <div class="theme-swatch ${settings.theme === t ? 'theme-swatch--active' : ''}" data-theme="${t}" style="background:${getThemePreview(t)}">
              <span class="theme-swatch__label">${getThemeName(t)}</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group__label">字体</div>
        <div class="settings-row">
          <span class="settings-row__label">字体族</span>
          <select class="glass-input" id="font-family-select" style="width:140px;padding:6px 10px;font-size:13px">
            ${['Microsoft YaHei','SimSun','KaiTi','FangSong','DengXian','Source Han Serif CN','Noto Serif SC'].map(f =>
              `<option value="${f}" ${settings.font_family === f ? 'selected' : ''}>${f}</option>`
            ).join('')}
          </select>
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group__label">阅读设置</div>
        <div class="settings-row">
          <span class="settings-row__label">字号</span>
          <input type="range" class="glass-slider" id="font-size-slider" min="14" max="24" value="${settings.font_size || 17}">
          <span id="font-size-value" style="font-size:13px;color:var(--text-muted);width:30px;text-align:right">${settings.font_size || 17}px</span>
        </div>
        <div class="settings-row">
          <span class="settings-row__label">行距</span>
          <input type="range" class="glass-slider" id="line-height-slider" min="15" max="25" value="${settings.line_height || 19}">
          <span id="line-height-value" style="font-size:13px;color:var(--text-muted);width:30px;text-align:right">${((settings.line_height || 19) / 10).toFixed(1)}</span>
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group__label">数据管理</div>
        <div class="settings-row">
          <span class="settings-row__label">书架数据</span>
          <div style="display:flex;gap:6px">
            <button class="glass-btn" id="btn-export" style="font-size:11px;padding:5px 10px">导出</button>
            <button class="glass-btn" id="btn-import" style="font-size:11px;padding:5px 10px">导入</button>
          </div>
        </div>
      </div>
    `;
    container.querySelectorAll('.theme-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        container.querySelectorAll('.theme-swatch').forEach(s => s.classList.remove('theme-swatch--active'));
        sw.classList.add('theme-swatch--active');
        document.body.dataset.theme = sw.dataset.theme;
        persistSettings();
      });
    });
    document.getElementById('font-family-select').addEventListener('change', (e) => {
      applyFontFamily(e.target.value);
      persistSettings();
    });
    document.getElementById('font-size-slider').addEventListener('input', (e) => {
      const size = parseInt(e.target.value, 10);
      document.getElementById('reader-content').style.fontSize = size + 'px';
      document.getElementById('font-size-value').textContent = size + 'px';
      persistSettings();
    });
    document.getElementById('line-height-slider').addEventListener('input', (e) => {
      const lh = parseInt(e.target.value, 10);
      document.getElementById('reader-content').style.lineHeight = (lh / 10).toString();
      document.getElementById('line-height-value').textContent = (lh / 10).toFixed(1);
      persistSettings();
    });

    document.getElementById('btn-export').addEventListener('click', async () => {
      try {
        const json = await invoke('export_library');
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ireader_backup_' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(url);
        showToast('书架数据已导出', 'success');
      } catch (err) {
        showToast('导出失败: ' + err, 'error');
      }
    });

    document.getElementById('btn-import').addEventListener('click', async () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const count = await invoke('import_library', { json: text });
          showToast(`已导入 ${count} 本书`, 'success');
          loadLibrary();
        } catch (err) {
          showToast('导入失败: ' + err, 'error');
        }
      };
      input.click();
    });
  }
}

function persistSettings() {
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = setTimeout(async () => {
  const fontSlider = document.getElementById('font-size-slider');
  const lhSlider = document.getElementById('line-height-slider');
  const activeTheme = document.querySelector('.theme-swatch--active');
  const fontSelect = document.getElementById('font-family-select');
  try {
    await invoke('save_settings', {
      settings: {
        font_size: fontSlider ? parseInt(fontSlider.value, 10) : 17,
        line_height: lhSlider ? parseInt(lhSlider.value, 10) : 19,
        theme: activeTheme ? activeTheme.dataset.theme : 'default',
        font_family: fontSelect ? fontSelect.value : 'Microsoft YaHei',
      }
    });
  } catch (e) {
    console.error('保存设置失败:', e);
  }
  }, 600);
}

async function performSearch(query) {
  if (!currentBook || !query.trim()) {
    document.getElementById('search-results').innerHTML = '';
    searchQuery = '';
    if (currentBook) renderChapter();
    return;
  }
  searchQuery = query.trim();

  try {
    const results = await invoke('search_book', { bookId: currentBook.id, query: searchQuery });

    const resultsEl = document.getElementById('search-results');
    if (results.length === 0) {
      resultsEl.innerHTML = '<div style="color:var(--text-muted);padding:12px;text-align:center">未找到匹配内容</div>';
      return;
    }

    resultsEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;margin-bottom:8px">找到 ${results.length} 处匹配</div>` + results.slice(0, 50).map(r => `
      <div class="search-result-item" data-chapter="${r.chapter_index}" data-position="${r.position}">
        <div class="search-result-item__title">${escapeHtml(r.chapter_title)}</div>
        <div class="search-result-item__snippet">${highlightSearch(escapeHtml(r.snippet), searchQuery)}</div>
      </div>
    `).join('');

    resultsEl.querySelectorAll('.search-result-item').forEach(item => {
      item.addEventListener('click', () => {
        currentChapterIndex = parseInt(item.dataset.chapter, 10);
        renderChapter();
        const pos = parseInt(item.dataset.position, 10);
        requestAnimationFrame(() => {
          const el = document.getElementById('reader-content');
          if (el) {
            const lines = currentBook.chapters[currentChapterIndex].content.substring(0, pos).split('\n').length;
            el.scrollTop = Math.max(0, (lines - 1) * 30);
          }
        });
      });
    });
  } catch (err) {
    console.error('搜索失败:', err);
  }
}

function highlightSearch(html, query) {
  if (!query) return html;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  return html.replace(re, '<mark>$1</mark>');
}

function handleKeyboard(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      handleAddBookmark();
      return;
    }
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      if (currentBook) {
        sidebarVisible = true;
        document.getElementById('sidebar').classList.remove('hidden');
        currentSidebarTab = 'search';
        document.querySelectorAll('.sidebar__tab').forEach(t => t.classList.remove('sidebar__tab--active'));
        document.querySelector('.sidebar__tab[data-tab="search"]')?.classList.add('sidebar__tab--active');
        renderSidebarTab('search');
      }
      return;
    }
    if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      toggleSidebar();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      toggleTTS();
      return;
    }
    return;
  }

  if (!currentBook || currentView !== 'reader') return;

  switch (e.key) {
    case 'ArrowLeft':
      navigateChapter(-1);
      break;
    case 'ArrowRight':
      navigateChapter(1);
      break;
    case 'PageUp':
      e.preventDefault();
      document.getElementById('reader-content').scrollBy({ top: -window.innerHeight * 0.8, behavior: 'smooth' });
      break;
    case 'PageDown':
      e.preventDefault();
      document.getElementById('reader-content').scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' });
      break;
    case 'Home':
      e.preventDefault();
      document.getElementById('reader-content').scrollTop = 0;
      break;
    case 'End':
      e.preventDefault();
      const el = document.getElementById('reader-content');
      el.scrollTop = el.scrollHeight;
      break;
    case 'Escape':
      goHome();
      break;
  }
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function splitParagraphs(content) {
  const rawParagraphs = content.split(/\n\s*\n/);
  return rawParagraphs
    .map(p => p.replace(/\s*\n\s*/g, ''))
    .map(p => p.trim())
    .filter(p => p.length > 0);
}

function toggleTTS() {
  if (isTtsPlaying) {
    window.speechSynthesis.cancel();
    isTtsPlaying = false;
    document.getElementById('btn-tts').classList.remove('glass-btn--primary');
    return;
  }
  if (!currentBook) return;
  const chapter = currentBook.chapters[currentChapterIndex];
  if (!chapter) return;

  startTTS(chapter.content);
}

function getChineseVoices() {
  const voices = speechSynthesis.getVoices();
  return voices.filter(v =>
    v.lang.startsWith('zh-') || v.lang === 'zh'
  );
}

function ensureVoicesLoaded() {
  return new Promise(resolve => {
    const voices = speechSynthesis.getVoices();
    if (voices.length > 0) {
      availableZhVoices = getChineseVoices();
      resolve(availableZhVoices);
    } else {
      speechSynthesis.onvoiceschanged = () => {
        availableZhVoices = getChineseVoices();
        resolve(availableZhVoices);
      };
    }
  });
}

async function startTTS(rawText) {
  await ensureVoicesLoaded();
  window.speechSynthesis.cancel();

  const text = rawText.replace(/\n{2,}/g, '。').replace(/\n/g, '，');
  const chunks = splitTtsText(text, 300);

  if (chunks.length === 0) return;

  document.getElementById('btn-tts').classList.add('glass-btn--primary');
  isTtsPlaying = true;

  const synth = window.speechSynthesis;
  let currentIdx = 0;

  function speakNext() {
    if (!isTtsPlaying || currentIdx >= chunks.length) {
      isTtsPlaying = false;
      document.getElementById('btn-tts').classList.remove('glass-btn--primary');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunks[currentIdx]);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.9;

    if (availableZhVoices.length > ttsVoiceIdx) {
      utterance.voice = availableZhVoices[ttsVoiceIdx];
    }

    utterance.onend = () => {
      currentIdx++;
      speakNext();
    };
    utterance.onerror = (e) => {
      if (e.error !== 'canceled' && e.error !== 'interrupted') {
        currentIdx++;
        speakNext();
      }
    };
    synth.speak(utterance);
  }

  speakNext();
}

function splitTtsText(text, maxLen) {
  const chunks = [];
  const sentences = text.split(/(?<=[。！？；.!?;])/);
  let current = '';
  for (const s of sentences) {
    if (current.length + s.length > maxLen && current.length > 0) {
      chunks.push(current);
      current = s;
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

function escapeAttr(text) {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatCharCount(n) {
  if (n >= 10000) return (n / 10000).toFixed(1) + '万字';
  return n + '字';
}

function getThemePreview(theme) {
  const previews = {
    default: 'linear-gradient(135deg,#1a1a2e,#0f3460)',
    forest: 'linear-gradient(135deg,#1a3a1a,#2d5016)',
    ocean: 'linear-gradient(135deg,#0a2a4a,#1a4a6e)',
    mountain: 'linear-gradient(135deg,#2a2a1a,#4a3a2a)',
    night: 'linear-gradient(135deg,#0a0a2e,#1a1a3e)',
    rain: 'linear-gradient(135deg,#2a3a4a,#3a4a5a)',
    abstract: 'linear-gradient(135deg,#2a1a4a,#4a2a6a)',
    'day-warm': 'linear-gradient(135deg,#f5e6d3,#e8d5c4)',
    'day-cool': 'linear-gradient(135deg,#e3eef5,#d0e0ed)',
  };
  return previews[theme] || previews.default;
}

function getThemeName(theme) {
  const names = {
    default: '深邃蓝',
    forest: '森林绿',
    ocean: '海洋蓝',
    mountain: '山峦棕',
    night: '夜空紫',
    rain: '雨雾灰',
    abstract: '抽象紫',
    'day-warm': '暖阳',
    'day-cool': '清凉',
  };
  return names[theme] || theme;
}
