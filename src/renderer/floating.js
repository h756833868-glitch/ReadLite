// ReadLite - 悬浮窗阅读引擎（渲染层）
// 负责：文本布局分页、三种阅读模式（横向滚动/定时分页/纵向滚动）、
//       手动翻页、上下滚动、进度保存、显示样式应用

(function () {
  'use strict';

  const api = window.readlite;

  // ---- 状态 ----
  let text = '';               // 完整文本
  let info = null;             // 文件信息
  let settings = null;         // 设置快照

  let mode = 'scroll';         // scroll | page | vertical
  let playing = false;
  let clickThrough = false;
  let singleLine = true;
  let locked = false;          // 位置锁定
  let transitionStyle = 'fade'; // none | fade | instant
  let windowFocused = document.hasFocus();    // 窗口是否聚焦（用于滚轮翻页）
  let activeTimer = null;      // 激活高亮淡出计时器
  let activateHighlight = false; // 点击激活时是否显示高亮边框

  // 当前阅读位置（字符偏移）
  let charOffset = 0;
  const backOffsets = [];

  // 动画
  let rafId = null;
  let lastTs = 0;

  // 章节数据
  let chapters = [];           // [{title, charIndex}]

  // 书签数据
  let bookmarks = {};          // { key: {offset, title, time} }

  // 手动拖动状态
  let lastDragX = 0, lastDragY = 0;

  // DOM
  const line1 = document.getElementById('line1');
  const line2 = document.getElementById('line2');
  const reader = document.getElementById('reader');
  const scrollView = document.getElementById('scroll-view');
  const statusTip = document.getElementById('status-tip');
  const body = document.body;

  // ---- 初始化 ----
  async function init() {
    try {
      settings = await api.getSettings();
      mode = settings.reading.defaultMode || settings.reading.mode || 'scroll';
      transitionStyle = settings.reading.transitionStyle || 'fade';
      singleLine = settings.window.singleLine !== false;
      clickThrough = !!settings.window.clickThrough;
      locked = !!settings.window.locked;

      applyWindowSettings(settings.window);
      applyTextSettings(settings.text);
      applyReadingSettings(settings.reading);

      bindControls();
      bindEvents();

      // 尝试恢复进度
      const textRes = await api.getText();
      if (textRes) {
        text = textRes;
        const chs = await api.getChapters();
        chapters = chs || [];
        info = { chapters: chapters };
        bookmarks = (await api.getBookmarks()) || {};
        const prog = settings.progress;
        info.filePath = prog?.file;
        setReadingOffset(prog?.offset);
        renderChapterList();
      }
      render();
    } catch (err) {
      // 兜底：任何初始化错误都不应导致"文字不显示 + 按钮全部失效"
      console.error('[floating] init 失败:', err);
      bindControls();
      bindEvents();
      try {
        body.classList.add('empty');
        setLineText(line1, '拖入 TXT 文件开始阅读');
      } catch (e) {}
    }
  }

  // ---- 设置应用 ----
  function applyWindowSettings(w) {
    if (!w) return;
    // 同步到 settings 快照
    if (!settings.window) settings.window = {};
    Object.assign(settings.window, w);
    if (w.singleLine !== undefined) singleLine = w.singleLine;
    if (w.locked !== undefined) locked = w.locked;
    if (w.activateHighlight !== undefined) {
      activateHighlight = !!w.activateHighlight;
      // 关闭高亮时立即移除高亮类
      if (!activateHighlight) body.classList.remove('active');
    }
    if (w.transparentBg !== undefined) {
      if (w.transparentBg) {
        body.style.background = 'rgba(0,0,0,0)';
      } else {
        body.style.background = w.bgColor || '#000000';
      }
    } else if (w.bgColor) {
      body.style.background = w.bgColor;
    }
    updateLines();
    updateLocked();
    updateOutline();
  }

  const importedFonts = new Map();

  function loadImportedFont(id) {
    if (!importedFonts.has(id)) {
      const loading = api.readFont(id).then(async bytes => {
        if (!bytes) throw new Error('字体文件不存在');
        const face = new FontFace(id, Uint8Array.from(bytes));
        await face.load();
        document.fonts.add(face);
      }).catch(error => {
        importedFonts.delete(id);
        console.warn('[ReadLite] 无法加载字体', error);
        return false;
      });
      importedFonts.set(id, loading);
    }
    return importedFonts.get(id);
  }

  function applyTextSettings(t) {
    // 防御：保留旧值，避免部分更新导致回退默认
    const cur = (settings && settings.text) || {};
    const color = t.color !== undefined ? t.color : (cur.color || '#ffffff');
    const fontFamily = t.fontFamily !== undefined ? t.fontFamily : (cur.fontFamily || 'Microsoft YaHei');
    const fontSize = t.fontSize !== undefined ? t.fontSize : (cur.fontSize || 30);
    const lineHeight = t.lineHeight !== undefined ? t.lineHeight : (cur.lineHeight || 1.4);
    const letterSpacing = t.letterSpacing !== undefined ? t.letterSpacing : (cur.letterSpacing ?? 1);
    const textAlign = t.textAlign !== undefined ? t.textAlign : (cur.textAlign || 'center');

    // 同步回 settings.text 快照，供后续部分更新合并
    if (!settings.text) settings.text = {};
    Object.assign(settings.text, {
      color, fontFamily, fontSize, lineHeight, letterSpacing, textAlign
    });

    const root = document.documentElement;
    root.style.setProperty('--text-color', color);

    const lineHeightPx = Math.round(fontSize * lineHeight) + 'px';
    [line1, line2].forEach(el => {
      el.style.fontFamily = fontFamily.startsWith('readlite-font-') ? 'Microsoft YaHei, sans-serif' : fontFamily;
      el.style.fontSize = fontSize + 'px';
      el.style.lineHeight = lineHeightPx;
      el.style.letterSpacing = letterSpacing + 'px';
      el.style.color = color;
    });
    // 行间距用 gap 控制
    scrollView.style.rowGap = Math.round(fontSize * (lineHeight - 1)) + 'px';

    if (fontFamily.startsWith('readlite-font-')) {
      loadImportedFont(fontFamily).then(loaded => {
        if (settings.text.fontFamily !== fontFamily) return;
        if (loaded === false) { showTip('字体无法加载，已使用默认字体'); return; }
        for (const line of [line1, line2]) line.style.fontFamily = fontFamily + ', "Microsoft YaHei", sans-serif';
        render();
      });
    }
    updateOutline();
  }

  function applyReadingSettings(r) {
    if (!r) return;
    // 同步到 settings 快照，供 getCharsPerLine 等读取
    if (!settings.reading) settings.reading = {};
    Object.assign(settings.reading, r);
    if (r.mode) mode = r.mode;
    if (r.singleLine !== undefined) singleLine = r.singleLine;
    if (r.transitionStyle !== undefined) transitionStyle = r.transitionStyle;
  }

  function updateLines() {
    if (singleLine) {
      body.classList.remove('two-lines');
      line2.style.display = 'none';
    } else {
      body.classList.add('two-lines');
      line2.style.display = 'block';
    }
  }

  function updateLocked() {
    // 锁定状态仅用于样式（控制栏已移除锁定按钮，锁定通过设置界面控制）
    if (locked) {
      body.classList.add('locked');
    } else {
      body.classList.remove('locked');
    }
  }

  // 根据文字颜色亮度与背景是否透明，决定是否加描边。
  // 目的：文字清晰锐利优先；仅在「透明背景 + 浅色文字」时才加轻量描边保证可读性。
  function updateOutline() {
    const w = (settings && settings.window) || {};
    const transparent = !!w.transparentBg;
    const color = ((settings && settings.text) || {}).color || '#ffffff';
    const isLightText = isLightColor(color);

    // 透明背景且文字偏浅 → 加描边（保证在浅色桌面上也可见）
    const needOutline = transparent && isLightText;

    // 描边颜色：用与文字相反的颜色（深色文字加白描边，浅色文字加黑描边）
    const outlineColor = isLightText ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.55)';
    document.documentElement.style.setProperty('--outline-color', outlineColor);

    [line1, line2].forEach(el => el.classList.toggle('outlined', needOutline));
  }

  // 判断颜色是否偏浅（亮度阈值 > 0.55）
  function isLightColor(hex) {
    try {
      const c = String(hex).replace('#', '');
      const r = parseInt(c.substr(0, 2), 16);
      const g = parseInt(c.substr(2, 2), 16);
      const b = parseInt(c.substr(4, 2), 16);
      // 感知亮度
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
    } catch (e) {
      return true; // 解析失败默认当作浅色
    }
  }

  // ---- 分页构建 ----
  // ---- 渲染 ----
  function render() {
    if (!text) {
      body.classList.add('empty');
      setLineText(line1, '拖入 TXT 文件开始阅读');
      setLineText(line2, '');
      return;
    }
    body.classList.remove('empty');
    if (mode === 'page') {
      renderLines(charOffset);
    } else if (mode === 'vertical') {
      renderVerticalMode();
    } else {
      renderScrollMode();
    }
  }

  // 模式 A：横向滚动
  function renderScrollMode() {
    renderLines(Math.floor(charOffset));
    startScrollAnimation();
  }

  // 每行字数（含标点）：优先取用户设置，缺省 20 字
  function getCharsPerLine() {
    const cpl = settings.reading.charsPerLine || settings.text.charsPerLine;
    if (cpl && cpl > 0) return Math.floor(cpl);
    return 20;
  }

  function setReadingOffset(offset) {
    charOffset = normalizeOffset(Math.min(offset || 0, Math.max(0, text.length - 1)));
    backOffsets.length = 0;
  }

  function normalizeOffset(offset) {
    const start = Math.max(0, Math.floor(offset));
    return start > 0 && isLowSurrogate(start) ? start - 1 : start;
  }

  function isLowSurrogate(offset) {
    const code = text.charCodeAt(offset);
    return code >= 0xDC00 && code <= 0xDFFF;
  }

  function advanceOffset(offset, count) {
    while (count-- > 0 && offset < text.length) {
      offset += isLowSurrogate(offset + 1) ? 2 : 1;
    }
    return offset;
  }

  function getScreenLength() {
    const capacity = getCharsPerLine() * (singleLine ? 1 : 2);
    const pageLimit = Math.floor(Number(settings.reading.pageLength)) || 80;
    return mode === 'page' ? Math.min(capacity, Math.max(1, pageLimit)) : capacity;
  }

  function setLineText(line, content) {
    line.firstElementChild.textContent = content;
  }

  function lineEnd(line, start, count) {
    const span = line.firstElementChild;
    const original = span.textContent;
    let low = 1;
    let high = count;
    let end = advanceOffset(start, count > 0 ? 1 : 0);
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const candidate = advanceOffset(start, middle);
      span.textContent = text.slice(start, candidate);
      if (span.getBoundingClientRect().width <= line.clientWidth) {
        end = candidate;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    span.textContent = original;
    return end;
  }

  function screenBounds(start) {
    const limit = getScreenLength();
    const middle = lineEnd(line1, start, Math.min(getCharsPerLine(), limit));
    const used = Array.from(text.slice(start, middle)).length;
    const end = singleLine ? middle : lineEnd(line2, middle, Math.min(getCharsPerLine(), limit - used));
    return { middle, end };
  }

  function renderLines(offset) {
    const start = normalizeOffset(offset);
    const { middle, end } = screenBounds(start);
    setLineText(line1, text.slice(start, middle));
    setLineText(line2, text.slice(middle, end));
  }

  // ---- 切换动画（作用于分页/手动翻页的文字替换） ----
  let transitionTimer = null;
  // 应用一次切换动画：none/instant 直接替换；fade 淡出→替换→淡入
  function applyTransition(applyNew) {
    clearTimeout(transitionTimer);
    const style = transitionStyle || 'none';
    if (style === 'none' || style === 'instant') {
      applyNew();
      return;
    }
    // 淡入淡出：先淡出旧文字，再替换并淡入
    const lines = singleLine ? [line1] : [line1, line2];
    lines.forEach(el => el.classList.add('fading-out'));
    transitionTimer = setTimeout(() => {
      applyNew();
      lines.forEach(el => {
        el.classList.remove('fading-out');
        el.classList.add('fading-in');
      });
      transitionTimer = setTimeout(() => {
        lines.forEach(el => el.classList.remove('fading-in'));
      }, 220);
    }, 140);
  }

  function startScrollAnimation() {
    if (rafId) cancelAnimationFrame(rafId);
    const speed = settings.reading.scrollSpeed || 60;

    function step(ts) {
      if (!playing || mode !== 'scroll') { rafId = null; return; }
      if (!lastTs) lastTs = ts;
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;

      const fs = (settings.text && settings.text.fontSize) || parseFloat(line1.style.fontSize) || 30;
      const charsPerSec = speed / fs;
      const deltaChars = charsPerSec * dt;
      const prevOffset = charOffset;
      charOffset += deltaChars;
      if (charOffset >= text.length) charOffset = 0;
      if (Math.floor(charOffset) !== Math.floor(prevOffset)) {
        renderLines(Math.floor(charOffset));
        updateProgress();
      }
      rafId = requestAnimationFrame(step);
    }
    lastTs = 0;
    rafId = requestAnimationFrame(step);
  }

  // 模式 C：纵向滚动
  function renderVerticalMode() {
    renderLines(Math.floor(charOffset));
    startVerticalAnimation();
  }

  function startVerticalAnimation() {
    if (rafId) cancelAnimationFrame(rafId);
    const speed = settings.reading.verticalSpeed || 40;

    function step(ts) {
      if (!playing || mode !== 'vertical') { rafId = null; return; }
      if (!lastTs) lastTs = ts;
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;

      const fs = (settings.text && settings.text.fontSize) || parseFloat(line1.style.fontSize) || 30;
      const charsPerSec = speed / fs;
      const deltaChars = charsPerSec * dt;
      const prev = charOffset;
      charOffset += deltaChars;
      if (charOffset >= text.length) charOffset = 0;
      if (Math.floor(charOffset) !== Math.floor(prev)) {
        renderLines(Math.floor(charOffset));
        updateProgress();
      }
      rafId = requestAnimationFrame(step);
    }
    lastTs = 0;
    rafId = requestAnimationFrame(step);
  }

  // ---- 手动翻页 ----
  function nextPage() {
    turnPage(true);
  }

  function prevPage() {
    turnPage(false);
  }

  function turnPage(forward) {
    if (!text) return false;
    const start = normalizeOffset(charOffset);
    let target;
    if (forward) {
      target = screenBounds(start).end;
      if (target >= text.length) return false;
      backOffsets.push({ start, end: target });
    } else {
      if (start === 0) return false;
      const previous = backOffsets.at(-1);
      if (previous?.end === start && screenBounds(previous.start).end === start) {
        target = backOffsets.pop().start;
      } else {
        backOffsets.length = 0;
        target = start - 1;
        let candidate = start;
        for (let i = 0; i < getScreenLength() && candidate > 0; i++) {
          candidate = normalizeOffset(candidate - 1);
          const end = screenBounds(candidate).end;
          if (end >= start) target = candidate;
        }
      }
    }
    stopAnimation();
    charOffset = target;
    applyTransition(render);
    updateProgress();
    return true;
  }

  // ---- 上下滚动（垂直滚动 scroll-view，用于内容超宽换行后的浏览） ----
  function scrollDown() {
    scrollView.scrollBy({ top: 40, behavior: 'smooth' });
  }
  function scrollUp() {
    scrollView.scrollBy({ top: -40, behavior: 'smooth' });
  }

  function stopAnimation() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    lastTs = 0;
  }

  // ---- 播放控制 ----
  let pageTimer = null;
  function setPlaying(p) {
    playing = p;
    // 播放状态用短暂提示反馈（控制栏已移除）
    showTip(playing ? '▶ 播放中' : '⏸ 已暂停');
    if (playing) {
      lastTs = 0;
      render();
      startPageTimer();
    } else {
      stopAnimation();
      stopPageTimer();
    }
    updateProgress();
  }

  // 分页模式的自动定时翻页
  function startPageTimer() {
    stopPageTimer();
    if (mode !== 'page') return;
    const interval = settings.reading.pageInterval || 4000;
    pageTimer = setTimeout(function tick() {
      if (!playing || mode !== 'page') { pageTimer = null; return; }
      if (!turnPage(true)) {
        setPlaying(false);
        return;
      }
      pageTimer = setTimeout(tick, interval);
    }, interval);
  }
  function stopPageTimer() {
    if (pageTimer) { clearTimeout(pageTimer); pageTimer = null; }
  }

  function togglePlay() { setPlaying(!playing); }

  function toggleMode() {
    const order = ['scroll', 'page', 'vertical'];
    const i = order.indexOf(mode);
    mode = order[(i + 1) % order.length];
    stopAnimation();
    stopPageTimer();
    if (playing) startPageTimer();
    render();
    showTip('模式：' + ({ scroll: '横向滚动', page: '定时分页', vertical: '纵向提词器' }[mode]));
    api.updateSettings('reading', { mode });
  }

  function toggleLines() {
    singleLine = !singleLine;
    updateLines();
    render();
    api.updateSettings('window', { singleLine });
    showTip(singleLine ? '单行模式' : '双行模式');
  }

  function toggleLock() {
    locked = !locked;
    updateLocked();
    api.updateSettings('window', { locked });
    showTip(locked ? '已锁定位置（不可拖动）' : '已解锁（可拖动）');
  }

  // ---- 章节跳转 ----
  // 说明：悬浮窗已移除章节面板，章节跳转完全通过设置界面（jump:offset 事件）完成。
  // 以下函数仅保留 jumpToChapter（供潜在的编程式调用），其余为安全空实现。
  function renderChapterList() {
    // 悬浮窗不再渲染章节列表
  }

  function jumpToChapter(index) {
    if (!chapters || !chapters[index]) return;
    stopAnimation();
    setReadingOffset(chapters[index].charIndex);
    render();
    updateProgress();
    showTip('已跳转到：' + chapters[index].title);
  }

  function highlightCurrentChapter() {
    // 悬浮窗不再高亮章节列表
  }

  function toggleChapterPanel() {
    // 悬浮窗已无章节面板
  }

  // ---- 书签 ----
  async function toggleBookmark() {
    const file = (info && info.filePath) || (settings.progress && settings.progress.file);
    if (!file || !text) { showTip('请先打开文件'); return; }
    const key = file + '::' + Math.floor(charOffset);
    // 检查当前位置是否已有书签（偏移接近即视为同一处）
    const existingKey = Object.keys(bookmarks).find(k => {
      const bm = bookmarks[k];
      return bm && bm.file === file && Math.abs(bm.offset - Math.floor(charOffset)) < 5;
    });
    if (existingKey) {
      // 取消书签
      bookmarks = await api.removeBookmark(existingKey);
      showTip('已取消书签');
    } else {
      const chapter = findChapter(charOffset);
      const bm = {
        key,
        file,
        offset: Math.floor(charOffset),
        chapter: chapter ? chapter.title : null,
        preview: text.slice(Math.floor(charOffset), Math.floor(charOffset) + 20),
        time: Date.now()
      };
      bookmarks = await api.addBookmark(bm);
      showTip('已添加书签');
    }
  }

  // ---- 进度保存 ----
  function updateProgress() {
    const chapter = findChapter(charOffset);
    api.saveProgress({
      file: info && info.filePath || (settings.progress && settings.progress.file),
      chapter: chapter ? chapter.title : null,
      offset: Math.floor(charOffset)
    });
  }

  function findChapter(offset) {
    if (!chapters || !chapters.length) return null;
    let cur = null;
    for (const ch of chapters) {
      if (ch.charIndex <= offset) cur = ch;
      else break;
    }
    return cur;
  }

  // ---- 状态提示 ----
  let tipTimer = null;
  function showTip(msg) {
    statusTip.textContent = msg;
    statusTip.classList.add('show');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => statusTip.classList.remove('show'), 1200);
  }

  // ---- 事件绑定 ----
  // 控制栏已移除，此函数保留为空（init 中仍调用以保持结构）
  function bindControls() {
    // 无按钮需要绑定
  }

  // ---- 手动拖动 + 点击激活（整个窗口空白区域均可拖动/点击） ----
  function bindDrag() {
    let pointer = null;
    let moved = false;
    reader.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || clickThrough || pointer !== null) return;
      if (locked) { activateWindow(); return; }
      pointer = e.pointerId;
      reader.setPointerCapture(pointer);
      moved = false;
      lastDragX = e.screenX;
      lastDragY = e.screenY;
    });
    reader.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointer || locked || clickThrough) return;
      const dx = e.screenX - lastDragX;
      const dy = e.screenY - lastDragY;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      body.style.cursor = 'move';
      if (dx || dy) api.moveWindowBy(dx, dy);
      lastDragX = e.screenX;
      lastDragY = e.screenY;
    });
    function endDrag(e) {
      if (e.pointerId !== pointer) return;
      pointer = null;
      body.style.cursor = '';
      if (e.type === 'pointerup' && !moved && !clickThrough) activateWindow();
    }
    reader.addEventListener('pointerup', endDrag);
    reader.addEventListener('pointercancel', endDrag);
    reader.addEventListener('lostpointercapture', endDrag);
  }

  // 激活悬浮窗：获得焦点 → 滚轮翻页可用，并显示激活视觉提示
  function activateWindow() {
    try { window.focus(); } catch (e) {}
    windowFocused = true;
    setActiveHighlight(true);
    // 短暂提示，让用户知道已激活
    showTip('已激活 · 滚轮翻页');
    // 几秒后自动淡出激活高亮，但功能保持（直到失焦）
    clearTimeout(activeTimer);
    activeTimer = setTimeout(() => setActiveHighlight(false), 1500);
  }

  // 是否显示激活高亮边框（受设置项 activateHighlight 控制）
  function setActiveHighlight(show) {
    if (show && activateHighlight) {
      body.classList.add('active');
    } else {
      body.classList.remove('active');
    }
  }

  function cycleOpacity() {
    const steps = [1.0, 0.8, 0.6, 0.4, 0.2];
    return function () {
      const cur = settings.window.opacity || 1.0;
      const i = steps.indexOf(cur);
      const next = steps[(i + 1) % steps.length];
      settings.window.opacity = next;
      api.setOpacity(next);
      showTip('透明度 ' + Math.round(next * 100) + '%');
    };
  }

  function bindEvents() {
    // 手动拖动（整个空白区域可拖动窗口）
    bindDrag();

    // 焦点感知：点击悬浮窗激活（获得焦点）→ 滚轮翻页可用；失焦（点其他页面）→ 滚轮恢复系统行为
    window.addEventListener('focus', () => {
      windowFocused = true;
      setActiveHighlight(true);
      clearTimeout(activeTimer);
      activeTimer = setTimeout(() => setActiveHighlight(false), 1500);
    });
    window.addEventListener('blur', () => {
      windowFocused = false;
      setActiveHighlight(false);
    });

    // 拖拽文件
    document.addEventListener('dragover', (e) => { e.preventDefault(); });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file && file.path) {
        api.openFileByPath ? api.openFileByPath(file.path) : api.openFile();
      }
    });

    // 滚轮翻页：仅在窗口聚焦（已点击激活）时翻页；失焦后滚轮由系统/其他应用处理
    document.addEventListener('wheel', (e) => {
      if (clickThrough || !windowFocused) return;
      e.preventDefault();
      if (e.deltaY > 0) nextPage();
      else if (e.deltaY < 0) prevPage();
    }, { passive: false });

    // 键盘
    document.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') prevPage();
      else if (e.key === 'ArrowRight') nextPage();
      else if (e.key === 'ArrowUp') { e.preventDefault(); scrollUp(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); scrollDown(); }
      else if (e.key === 'PageDown') nextPage();
      else if (e.key === 'PageUp') prevPage();
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'Escape') api.toggleClickThrough();
    });

    // 主进程事件
    api.on('file:load', async (data) => {
      if (data.error) { showTip('打开失败：' + data.error); return; }
      text = data.text || '';
      const chs = await api.getChapters();
      chapters = chs || [];
      info = { chapters: chapters, filePath: data.info && data.info.filePath };
      setReadingOffset(data.progress?.offset);
      render();
      renderChapterList();
      showTip('已加载：' + (info.filePath || '').split(/[\\/]/).pop());
    });

    api.on('state:play', (p) => setPlaying(p));
    api.on('state:click-through', (ct) => {
      clickThrough = ct;
      showTip(ct ? '已开启鼠标穿透（按 Esc 退出）' : '已关闭鼠标穿透');
    });
    api.on('settings:window', (v) => {
      const wasSingleLine = singleLine;
      applyWindowSettings(v);
      if (singleLine !== wasSingleLine) render();
    });
    api.on('settings:text', (v) => {
      applyTextSettings(v);
      render();
    });
    api.on('settings:reading', (v) => {
      applyReadingSettings(v);
      render();
      if (playing) startPageTimer();
    });
    api.on('hotkey:toggle-mode', () => toggleMode());
    api.on('hotkey:prev', () => prevPage());
    api.on('hotkey:next', () => nextPage());
    api.on('hotkey:exit', () => {
      if (clickThrough) api.toggleClickThrough();
    });
    // 设置界面发起的章节跳转
    api.on('jump:offset', (offset) => {
      if (typeof offset === 'number') {
        stopAnimation();
        setReadingOffset(offset);
        render();
        updateProgress();
        highlightCurrentChapter();
      }
    });

    // 窗口尺寸变化时重新估算
    window.addEventListener('resize', () => {
      render();
    });
  }

  init();
})();
