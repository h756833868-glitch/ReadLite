// ReadLite - 悬浮阅读窗口（主进程）
// 无边框、置顶、透明、可穿透的悬浮窗口

const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

class FloatingWindow {
  constructor(settings) {
    this.settings = settings;
    this.win = null;
    this.hidden = false;
    this._prevBounds = null;
    this.onBoundsChanged = null;   // 位置/尺寸变化后的持久化回调（由 main 注入）
    this._create();
  }

  _create() {
    const w = this.settings.window;
    const width = w.width || 720;
    const height = w.height || 72;

    this.win = new BrowserWindow({
      width,
      height,
      x: w.x ?? undefined,
      y: w.y ?? undefined,
      frame: false,
      transparent: true,
      resizable: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      fullscreenable: false,
      minimizable: false,
      maximizable: false,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'floating.js'),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });

    // 鼠标穿透初始状态
    this.win.setIgnoreMouseEvents(!!w.clickThrough, { forward: true });

    this.win.loadFile(path.join(__dirname, '..', 'renderer', 'floating.html'));

    this.win.once('ready-to-show', () => {
      if (!this.hidden) this.win.showInactive();
    });

    this.win.on('close', (e) => {
      // 点击关闭时仅隐藏，不退出（由主进程控制真正退出）
    });

    // 窗口移动/缩放时记忆位置
    this.win.on('move', () => this._saveBounds());
    this.win.on('resize', () => this._saveBounds());
    // 拖动/缩放结束时立即持久化，保证位置即使异常退出也能恢复
    this.win.on('moved', () => this._persistBounds());
    this.win.on('resized', () => this._persistBounds());
  }

  _persistBounds() {
    this._saveBounds();
    if (this.onBoundsChanged) this.onBoundsChanged(this._prevBounds);
  }

  _saveBounds() {
    if (!this.win || this.win.isDestroyed()) return;
    const b = this.win.getBounds();
    this._prevBounds = b;
  }

  show() {
    if (!this.win || this.win.isDestroyed()) { this._create(); }
    this.win.showInactive();
    this.hidden = false;
  }

  hide() {
    if (!this.win || this.win.isDestroyed()) return;
    this._saveBounds();
    this.win.hide();
    this.hidden = true;
  }

  toggle() {
    if (this.hidden || !this.win.isVisible()) {
      this.show();
    } else {
      this.hide();
    }
    return !this.hidden;
  }

  setClickThrough(enable) {
    if (!this.win) return;
    this.win.setIgnoreMouseEvents(!!enable, { forward: true });
    this.settings.window.clickThrough = !!enable;
  }

  setOpacity(op) {
    if (!this.win) return;
    this.win.setOpacity(op);
    this.settings.window.opacity = op;
  }

  send(channel, data) {
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send(channel, data);
    }
  }

  getBounds() {
    if (!this.win || this.win.isDestroyed()) return null;
    return this.win.getBounds();
  }

  // 根据 行数 × 每行字数 × 字号 自动调整窗口尺寸到紧凑区间
  // 返回 { width, height } 或 null（未开启或无法计算时）
  autoFit() {
    if (!this.win || this.win.isDestroyed()) return null;
    const s = this.settings;
    if (!s.window || s.window.autoFit === false) return null;

    const singleLine = s.window.singleLine !== false;
    const fontSize = (s.text && s.text.fontSize) || 30;
    const lineHeight = (s.text && s.text.lineHeight) || 1.4;
    const charsPerLine = (s.reading && s.reading.charsPerLine) || 20;
    const letterSpacing = (s.text && s.text.letterSpacing) ?? 1;

    // 中文字符近似全宽 = fontSize；英文/数字约 0.55 倍，这里按全宽估算（阅读中文为主）
    const charWidth = fontSize + letterSpacing;
    const lines = singleLine ? 1 : 2;

    // 文字区域宽度 = 每行字数 × 单字符宽度
    // 加安全余量：字体实际 advance width 略大于 fontSize，letter-spacing 也会在末字符后生效，
    // 预留 ~2% + 8px 余量，避免行尾文字被窗口边缘裁切导致"漏字"。
    let textWidth = charsPerLine * charWidth;
    textWidth = Math.ceil(textWidth * 1.03) + 8;
    // 高度 = 行数 × 字号 × 行距 + 行间距
    const textHeight = lines * fontSize * lineHeight + (lines > 1 ? fontSize * (lineHeight - 1) : 0);

    // padding（左右各 16）
    const padX = 32;
    // 上下预留：顶部拖动条 18px + 文字上下留白，底部控制栏不占额外高度（绝对定位悬浮）
    const padY = 18 + 14;

    let width = Math.ceil(textWidth + padX);
    let height = Math.ceil(textHeight + padY);

    // 合理区间限制：避免过小（至少能显示 5 字）或过大（不超过屏幕 90%）
    const minW = 5 * charWidth + padX;
    const { screen } = require('electron');
    const wa = screen.getPrimaryDisplay().workArea;
    const maxW = Math.floor(wa.width * 0.9);
    const maxH = Math.floor(wa.height * 0.5);

    width = Math.max(minW, Math.min(width, maxW));
    height = Math.max(30, Math.min(height, maxH));

    const b = this.win.getBounds();
    // 保持窗口左上角位置不变，只改尺寸
    this.win.setBounds({
      x: b.x,
      y: b.y,
      width,
      height
    });
    return { width, height };
  }
}

module.exports = { FloatingWindow };
