// ReadLite - 主进程入口
// 串联：设置服务、悬浮窗、设置窗口、托盘、全局快捷键、TXT 读取、IPC

const { app, ipcMain, dialog, screen } = require('electron');
const path = require('path');
const { FontLibrary } = require('./FontLibrary');
const { SettingsService } = require('./SettingsService');
const { TxtReaderService } = require('./TxtReaderService');
const { FloatingWindow } = require('./FloatingWindow');
const { MainWindow } = require('./MainWindow');
const { HotkeyManager } = require('./HotkeyManager');
const { TrayService } = require('./TrayService');

let settingsService, reader, floating, main, hotkeys, tray;
let fonts;
let playState = { playing: false };

// 单实例锁
if (process.platform === 'win32') app.setAppUserModelId('com.readlite.app');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (floating) floating.show();
    if (main) main.show();
  });

  app.whenReady().then(() => {
    init();
  });
}

function init() {
  settingsService = new SettingsService();
  settingsService.load();
  reader = new TxtReaderService();
  fonts = new FontLibrary(app.getPath('userData'));

  floating = new FloatingWindow(settingsService.get());
  // 拖动/缩放结束时立即持久化窗口位置与尺寸
  floating.onBoundsChanged = (b) => {
    if (b) settingsService.set('window', { x: b.x, y: b.y, width: b.width, height: b.height });
  };
  main = new MainWindow();
  for (const event of ['show', 'hide']) {
    floating.win.on(event, () => main.send('state:floating-visible', floating.win.isVisible()));
  }

  setupIpc();
  setupHotkeys();

  tray = new TrayService({
    onShowHide: () => toggleHide(),
    onPlayPause: () => togglePlay(),
    onOpenSettings: () => main.show(),
    onOpenFile: () => openFileDialog(),
    onQuit: () => quitApp()
  });

  // 应用退出时保存状态
  app.on('before-quit', () => {
    saveWindowState();
    if (tray) tray.destroy();
  });

  // 恢复上次阅读进度
  restoreProgress();
  if (!reader.getText()) main.show();

  // 启动时根据设置自动适配窗口尺寸（若开启 autoFit）
  setTimeout(() => floating.autoFit(), 200);

  console.log('[ReadLite] 启动完成');
}

function setupIpc() {
  ipcMain.handle('get-app-version', () => app.getVersion());
  ipcMain.handle('fonts:list', () => fonts.list());
  ipcMain.handle('fonts:read', (_event, id) => fonts.read(id));
  ipcMain.handle('fonts:import', async (event) => {
    if (event.sender !== main.win.webContents) return null;
    const selection = await dialog.showOpenDialog(main.win, {
      title: '导入字体文件',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '字体', extensions: ['ttf', 'otf', 'woff', 'woff2'] }]
    });
    if (selection.canceled) return null;
    return fonts.importFiles(selection.filePaths);
  });
  // ---- 文件 ----
  ipcMain.handle('open-file-dialog', async () => {
    return openFileDialog();
  });

  ipcMain.handle('open-file-path', async (e, filePath) => {
    return openFile(filePath);
  });

  ipcMain.handle('get-file-info', () => {
    return reader.getInfo();
  });

  // ---- 悬浮窗控制 ----
  ipcMain.handle('get-floating-visible', () => floating.win.isVisible());
  ipcMain.handle('toggle-hide', () => toggleHide());
  ipcMain.handle('toggle-play', () => togglePlay());
  ipcMain.handle('toggle-click-through', () => {
    const ct = !settingsService.get().window.clickThrough;
    floating.setClickThrough(ct);
    settingsService.set('window', { clickThrough: ct });
    floating.send('state:click-through', ct);
    return ct;
  });
  ipcMain.handle('set-opacity', (e, op) => {
    floating.setOpacity(op);
    settingsService.set('window', { opacity: op });
  });

  // ---- 设置 ----
  ipcMain.handle('get-settings', () => settingsService.get());
  ipcMain.handle('update-settings', (e, section, values) => {
    settingsService.set(section, values);
    applySettings(section, values);
    return settingsService.get();
  });

  // ---- 阅读进度 ----
  ipcMain.handle('save-progress', (e, progress) => {
    const file = reader.filePath;
    if (!file || progress.file !== file) return false;
    settingsService.setAll({ progress, fileProgress: { [file]: progress } });
    main.send('reading:progress', { offset: progress.offset, total: reader.totalChars });
    return true;
  });
  ipcMain.handle('add-bookmark', (e, bm) => {
    const bookmarks = settingsService.get().bookmarks || {};
    bookmarks[bm.key] = bm;
    settingsService.set('bookmarks', bookmarks);
    return bookmarks;
  });
  ipcMain.handle('remove-bookmark', (e, key) => {
    const bookmarks = settingsService.get().bookmarks || {};
    delete bookmarks[key];
    settingsService.set('bookmarks', bookmarks);
    return bookmarks;
  });
  ipcMain.handle('get-bookmarks', () => settingsService.get().bookmarks || {});

  // ---- 文本内容 ----
  ipcMain.handle('get-text', () => reader.getText());
  ipcMain.handle('get-chapters', () => reader.getChapters());
  // 跳转到指定字符偏移（章节跳转用）
  ipcMain.handle('jump-to-offset', (e, offset) => {
    floating.send('jump:offset', offset);
    return true;
  });

  // ---- 窗口 ----
  ipcMain.handle('open-main-window', () => { main.show(); });
  ipcMain.handle('quit-app', () => quitApp());
  ipcMain.handle('close-floating', () => { floating.hide(); });
  // 手动拖动：渲染层传入屏幕坐标增量，主进程移动窗口
  ipcMain.on('move-window-by', (e, { dx, dy }) => {
    if (!floating || !floating.win || floating.win.isDestroyed()) return;
    if (settingsService.get().window.locked) return;
    const b = floating.win.getBounds();
    floating.win.setBounds({
      x: Math.round(b.x + dx),
      y: Math.round(b.y + dy),
      width: b.width,
      height: b.height
    });
  });
}

async function openFileDialog() {
  const parent = (main && main.win && !main.win.isDestroyed()) ? main.win : null;
  const result = await dialog.showOpenDialog(parent, {
    title: '打开 TXT 文件',
    filters: [{ name: '文本文件', extensions: ['txt'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return openFile(result.filePaths[0]);
}

function openFile(filePath) {
  try {
    const info = reader.readFile(filePath);
    // 记录最近文件
    const recent = settingsService.get().recentFiles || [];
    const idx = recent.findIndex(r => r.path === filePath);
    if (idx >= 0) recent.splice(idx, 1);
    recent.unshift({ path: filePath, name: path.basename(filePath), time: Date.now() });
    if (recent.length > 20) recent.length = 20;
    settingsService.set('recentFiles', recent);

    // 重置进度到文件开头（若上次读过此文件则恢复）
    const { progress: saved, fileProgress } = settingsService.get();
    const resume = fileProgress?.[filePath] || (saved?.file === filePath ? saved : {
      file: filePath, chapter: null, paragraph: 0, offset: 0
    });
    settingsService.set('progress', resume);

    // 通知悬浮窗加载
    floating.send('file:load', {
      info,
      text: reader.getText(),
      progress: resume
    });
    floating.show();
    main.send('file:load', { info });
    main.send('reading:progress', { offset: resume.offset, total: info.totalChars });
    return info;
  } catch (e) {
    console.error('[ReadLite] 打开文件失败:', e.message);
    return { error: e.message };
  }
}

function restoreProgress() {
  const saved = settingsService.get().progress;
  if (saved && saved.file) {
    try {
      reader.readFile(saved.file);
      console.log('[ReadLite] 恢复阅读进度:', saved.file, 'offset=', saved.offset);
    } catch (e) {
      console.error('[ReadLite] 恢复进度失败:', e.message);
    }
  }
}

function toggleHide() {
  const visible = floating.toggle();
  return visible;
}

function togglePlay() {
  playState.playing = !playState.playing;
  floating.send('state:play', playState.playing);
  return playState.playing;
}

function saveWindowState() {
  if (!floating) return;
  const b = floating.getBounds();
  if (b) {
    settingsService.set('window', { x: b.x, y: b.y, width: b.width, height: b.height });
  }
}

function applySettings(section, values) {
  // 发送合并后的完整 section，避免悬浮窗因缺字段而回退默认值（如字体变白）
  const merged = settingsService.getSection(section);
  if (section === 'window') {
    if ('opacity' in merged) floating.setOpacity(merged.opacity);
    if ('clickThrough' in merged) floating.setClickThrough(merged.clickThrough);
    floating.send('settings:window', merged);
    // 行数/autoFit 变化时自动适配尺寸
    if ('singleLine' in values || 'autoFit' in values) floating.autoFit();
  }
  if (section === 'text') {
    floating.send('settings:text', merged);
    // 字号/字间距变化时自动适配尺寸
    if ('fontSize' in values || 'letterSpacing' in values || 'lineHeight' in values) floating.autoFit();
  }
  if (section === 'reading') {
    floating.send('settings:reading', merged);
    // 每行字数变化时自动适配尺寸
    if ('charsPerLine' in values) floating.autoFit();
  }
}

function setupHotkeys() {
  hotkeys = new HotkeyManager();
  const cfg = settingsService.get().hotkeys;
  hotkeys.rebuild(cfg, {
    toggleHide: () => toggleHide(),
    playPause: () => togglePlay(),
    toggleMode: () => floating.send('hotkey:toggle-mode', null),
    exitClickThrough: () => {
      if (settingsService.get().window.clickThrough) {
        floating.setClickThrough(false);
        settingsService.set('window', { clickThrough: false });
        floating.send('state:click-through', false);
      } else {
        floating.send('hotkey:exit', null);
      }
    },
    prevPage: () => floating.send('hotkey:prev', null),
    nextPage: () => floating.send('hotkey:next', null)
  });
}

function quitApp() {
  saveWindowState();
  if (hotkeys) hotkeys.unregisterAll();
  // 先销毁悬浮窗，再退出；before-quit 里的 saveWindowState 因 getBounds 有 isDestroyed 防护而安全
  if (floating && floating.win && !floating.win.isDestroyed()) floating.win.destroy();
  if (main) main.quit();
  app.quit();
}

app.on('window-all-closed', (e) => {
  // 悬浮阅读器常驻，不因窗口关闭退出
});

app.on('activate', () => {
  if (floating) floating.show();
});
