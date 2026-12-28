// ReadLite - 设置窗口逻辑

(function () {
  'use strict';
  const api = window.readlite;

  // Tab 切换
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      item.classList.add('active');
      document.getElementById('tab-' + item.dataset.tab).classList.add('active');
    });
  });

  // 打开文件
  document.getElementById('btn-open').addEventListener('click', openFile);
  document.getElementById('btn-open2').addEventListener('click', openFile);

  async function openFile() {
    const info = await api.openFile();
    if (info && !info.error) {
      refreshFileInfo(info);
      loadRecent();
      loadChapters();
    }
  }

  async function refreshFileInfo(info) {
    const el = document.getElementById('file-info');
    const name = (info.filePath || '').split(/[\\/]/).pop();
    el.innerHTML = `文件名：${name}<br/>编码：${info.encoding}<br/>字符数：${info.totalChars}<br/>章节：${info.chapterCount} 章`;
  }

  // 章节跳转列表
  let mainChapters = [];
  async function loadChapters() {
    const chs = await api.getChapters();
    mainChapters = chs || [];
    const list = document.getElementById('main-chapter-list');
    list.innerHTML = '';
    if (!mainChapters.length) {
      const empty = document.createElement('div');
      empty.className = 'chapter-item';
      empty.textContent = '（未识别到章节）';
      list.appendChild(empty);
      return;
    }
    mainChapters.forEach((ch, i) => {
      const div = document.createElement('div');
      div.className = 'chapter-item';
      div.textContent = (i + 1) + '. ' + ch.title;
      div.title = ch.title;
      div.addEventListener('click', () => {
        api.jumpToOffset(ch.charIndex);
        highlightChapter(i);
      });
      list.appendChild(div);
    });
  }

  function highlightChapter(idx) {
    document.querySelectorAll('#main-chapter-list .chapter-item').forEach((el, i) => {
      el.classList.toggle('active', i === idx);
    });
  }

  // 书签列表
  async function loadBookmarks() {
    const bookmarks = await api.getBookmarks();
    const list = document.getElementById('bookmark-list');
    list.innerHTML = '';
    const entries = Object.values(bookmarks || {}).sort((a, b) => (b.time || 0) - (a.time || 0));
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'bm-item';
      empty.textContent = '（暂无书签，在悬浮窗控制栏点 🔖 添加）';
      empty.style.color = '#999';
      list.appendChild(empty);
      return;
    }
    entries.forEach(bm => {
      const row = document.createElement('div');
      row.className = 'bm-item';
      const info = document.createElement('span');
      info.className = 'bm-info';
      const chapter = bm.chapter ? (' · ' + bm.chapter) : '';
      info.textContent = (bm.preview || '') + chapter;
      info.title = '跳转到该书签';
      const del = document.createElement('span');
      del.className = 'bm-del';
      del.textContent = '✕';
      del.title = '删除书签';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await api.removeBookmark(bm.key);
        loadBookmarks();
      });
      row.appendChild(info);
      row.appendChild(del);
      row.addEventListener('click', () => {
        api.openFileByPath(bm.file).then(async (res) => {
          if (res && !res.error) {
            await api.jumpToOffset(bm.offset);
            loadRecent();
            loadChapters();
          }
        });
      });
      list.appendChild(row);
    });
  }

  // 显示悬浮窗
  const floatingButton = document.getElementById('btn-show-float');
  function showFloatingState(visible) {
    floatingButton.dataset.visible = String(visible);
    floatingButton.querySelector('.floating-state').textContent = visible ? '已显示' : '已隐藏';
    floatingButton.title = visible ? '点击隐藏悬浮窗' : '点击显示悬浮窗';
    floatingButton.setAttribute('aria-pressed', String(visible));
    floatingButton.disabled = false;
  }
  api.on('state:floating-visible', showFloatingState);
  api.getFloatingVisible().then(showFloatingState);
  floatingButton.addEventListener('click', async () => showFloatingState(await api.toggleHide()));

  // 退出
  document.getElementById('btn-quit').addEventListener('click', () => api.quitApp());

  // 最近文件
  async function loadRecent() {
    const s = await api.getSettings();
    const recent = s.recentFiles || [];
    const list = document.getElementById('recent-list');
    list.innerHTML = '';
    recent.forEach(r => {
      const li = document.createElement('li');
      li.textContent = r.name;
      li.title = r.path;
      li.addEventListener('click', () => api.openFileByPath(r.path).then(info => {
        if (info && !info.error) { refreshFileInfo(info); loadRecent(); }
      }));
      list.appendChild(li);
    });
  }

  const progressBar = document.getElementById("reading-progress");
  const progressLabel = document.getElementById("reading-percent");
  let totalChars = 0;

  function showProgress({ offset, total }) {
    totalChars = total;
    progressBar.disabled = total < 2;
    const percent = total > 1 ? 100 * (offset || 0) / (total - 1) : 0;
    progressBar.value = Math.max(0, Math.min(100, percent)).toFixed(1);
    progressLabel.textContent = progressBar.value + "%";
  }

  progressBar.addEventListener("input", () => {
    progressLabel.textContent = progressBar.value + "%";
  });
  progressBar.addEventListener("change", () => {
    if (totalChars > 1) api.jumpToOffset(Math.round((totalChars - 1) * progressBar.value / 100));
  });
  api.on("reading:progress", showProgress);

  // ---- 表单绑定 ----
  async function loadForm() {
    const s = await api.getSettings();
    const w = s.window, t = s.text, r = s.reading;

    // 行数
    const single = w.singleLine !== false;
    document.querySelector(`input[name="lines"][value="${single ? 'single' : 'double'}"]`).checked = true;

    await loadFonts(t.fontFamily);
    document.getElementById('font-size').value = t.fontSize || 30;
    document.getElementById('fontsize-val').textContent = t.fontSize || 30;
    document.getElementById('text-color').value = t.color || '#ffffff';
    document.getElementById('transparent-bg').checked = w.transparentBg !== false;
    document.getElementById('bg-color').value = w.bgColor || '#000000';
    document.getElementById('opacity').value = Math.round((w.opacity || 1) * 100);
    document.getElementById('opacity-val').textContent = Math.round((w.opacity || 1) * 100);
    document.getElementById('line-height').value = t.lineHeight || 1.4;
    document.getElementById('letter-spacing').value = t.letterSpacing ?? 1;
    document.getElementById('click-through').checked = !!w.clickThrough;
    document.getElementById('locked').checked = !!w.locked;
    document.getElementById('auto-fit').checked = w.autoFit !== false;
    document.getElementById('activate-highlight').checked = !!w.activateHighlight;

    document.getElementById('default-mode').value = r.defaultMode || r.mode || 'scroll';
    document.getElementById('chars-per-line').value = r.charsPerLine || 20;
    document.getElementById('transition-style').value = r.transitionStyle || 'fade';
    document.getElementById('scroll-speed').value = r.scrollSpeed || 60;
    document.getElementById('scroll-speed-val').textContent = r.scrollSpeed || 60;
    document.getElementById('vertical-speed').value = r.verticalSpeed || 40;
    document.getElementById('vertical-speed-val').textContent = r.verticalSpeed || 40;
    document.getElementById('page-interval').value = Math.round((r.pageInterval || 4000) / 1000);
    document.getElementById('page-interval-val').textContent = Math.round((r.pageInterval || 4000) / 1000);
    document.getElementById('page-length').value = r.pageLength || 80;

    loadRecent();
    refreshFileInfoFromSettings(s);
  }

  async function refreshFileInfoFromSettings(s) {
    const p = s.progress;
    const info = await api.getFileInfo();
    if (info?.filePath) {
      refreshFileInfo(info);
      showProgress({ offset: p?.offset, total: info.totalChars });
    }
  }

  // 行数
  document.querySelectorAll('input[name="lines"]').forEach(el => {
    el.addEventListener('change', () => {
      api.updateSettings('window', { singleLine: el.value === 'single' });
    });
  });

  async function loadFonts(selected) {
    const list = document.getElementById('font-family');
    list.querySelector('optgroup')?.remove();
    const imported = await api.listFonts();
    if (imported.length > 0) {
      const group = document.createElement('optgroup');
      group.label = '已导入';
      for (const font of imported) group.append(new Option(font.name, font.id));
      list.append(group);
    }
    list.value = Array.from(list.options).some(option => option.value === selected) ? selected : 'Microsoft YaHei';
  }

  document.getElementById('import-fonts').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const status = document.getElementById('font-import-status');
    button.disabled = true;
    try {
      const result = await api.importFonts();
      if (!result) return;
      const list = document.getElementById('font-family');
      await loadFonts(list.value);
      const messages = [];
      if (result.added) messages.push('已导入 ' + result.added + ' 款');
      if (result.duplicates) messages.push('已存在 ' + result.duplicates + ' 款');
      if (result.failed.length) messages.push('无法导入：' + result.failed.join('、'));
      status.textContent = messages.join('。');
    } catch {
      status.textContent = '导入失败，请重试。';
    } finally {
      button.disabled = false;
    }
  });

  // 字体
  document.getElementById('font-family').addEventListener('change', e => {
    api.updateSettings('text', { fontFamily: e.target.value });
  });

  document.getElementById('font-size').addEventListener('input', e => {
    document.getElementById('fontsize-val').textContent = e.target.value;
    api.updateSettings('text', { fontSize: parseInt(e.target.value) });
  });

  document.getElementById('text-color').addEventListener('input', e => {
    api.updateSettings('text', { color: e.target.value });
  });

  document.getElementById('transparent-bg').addEventListener('change', e => {
    api.updateSettings('window', { transparentBg: e.target.checked });
  });

  document.getElementById('bg-color').addEventListener('input', e => {
    api.updateSettings('window', { bgColor: e.target.value });
  });

  document.getElementById('opacity').addEventListener('input', e => {
    document.getElementById('opacity-val').textContent = e.target.value;
    api.updateSettings('window', { opacity: parseInt(e.target.value) / 100 });
  });

  document.getElementById('line-height').addEventListener('change', e => {
    api.updateSettings('text', { lineHeight: parseFloat(e.target.value) });
  });

  document.getElementById('letter-spacing').addEventListener('change', e => {
    api.updateSettings('text', { letterSpacing: parseInt(e.target.value) });
  });

  document.getElementById('click-through').addEventListener('change', e => {
    api.updateSettings('window', { clickThrough: e.target.checked });
  });

  document.getElementById('locked').addEventListener('change', e => {
    api.updateSettings('window', { locked: e.target.checked });
  });

  document.getElementById('activate-highlight').addEventListener('change', e => {
    api.updateSettings('window', { activateHighlight: e.target.checked });
  });

  document.getElementById('auto-fit').addEventListener('change', e => {
    api.updateSettings('window', { autoFit: e.target.checked });
  });

  // 护眼配色预设：一键设置文字色 + 背景色 + 透明开关
  document.querySelectorAll('#preset-colors .preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const fg = btn.dataset.fg;
      const bg = btn.dataset.bg;
      const transparent = btn.dataset.transparent === '1';
      // 同步界面控件
      document.getElementById('text-color').value = fg;
      document.getElementById('bg-color').value = bg;
      document.getElementById('transparent-bg').checked = transparent;
      // 高亮当前预设
      document.querySelectorAll('#preset-colors .preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      // 应用设置
      api.updateSettings('text', { color: fg });
      api.updateSettings('window', { bgColor: bg, transparentBg: transparent });
    });
  });

  // 阅读
  document.getElementById('default-mode').addEventListener('change', e => {
    api.updateSettings('reading', { defaultMode: e.target.value });
  });

  document.getElementById('chars-per-line').addEventListener('change', e => {
    const v = Math.max(1, parseInt(e.target.value) || 20);
    e.target.value = v;
    api.updateSettings('reading', { charsPerLine: v });
  });

  document.getElementById('transition-style').addEventListener('change', e => {
    api.updateSettings('reading', { transitionStyle: e.target.value });
  });

  document.getElementById('scroll-speed').addEventListener('input', e => {
    document.getElementById('scroll-speed-val').textContent = e.target.value;
    api.updateSettings('reading', { scrollSpeed: parseInt(e.target.value) });
  });

  document.getElementById('vertical-speed').addEventListener('input', e => {
    document.getElementById('vertical-speed-val').textContent = e.target.value;
    api.updateSettings('reading', { verticalSpeed: parseInt(e.target.value) });
  });

  document.getElementById('page-interval').addEventListener('input', e => {
    document.getElementById('page-interval-val').textContent = e.target.value;
    api.updateSettings('reading', { pageInterval: parseInt(e.target.value) * 1000 });
  });

  document.getElementById('page-length').addEventListener('change', e => {
    api.updateSettings('reading', { pageLength: parseInt(e.target.value) });
  });

  // 初始化
  api.getAppVersion().then(version => {
    document.getElementById('app-version').textContent = '版本 ' + version;
  }).catch(error => console.warn('[ReadLite] 无法读取版本号', error));
  loadForm();
  loadChapters();
  loadBookmarks();

  // 监听文件加载事件
  api.on('file:load', (data) => {
    if (data && data.info && !data.error) {
      refreshFileInfo(data.info);
      loadChapters();
      loadBookmarks();
    }
  });
})();
