// ReadLite - 主设置窗口（主进程）

const { BrowserWindow } = require('electron');
const path = require('path');

class MainWindow {
  constructor() {
    this.win = null;
    this._create();
  }

  _create() {
    this.win = new BrowserWindow({
      width: 920,
      height: 680,
      frame: true,
      resizable: true,
      autoHideMenuBar: true,
      show: false,
      title: 'ReadLite · 悬浮阅读器',
      icon: path.join(__dirname, '..', 'assets', 'readlite.ico'),
      backgroundColor: '#f5f6f8',
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'main.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    this.win.loadFile(path.join(__dirname, '..', 'renderer', 'main.html'));

    this.win.on('close', (e) => {
      // 设置窗口关闭仅隐藏，不退出应用（悬浮窗继续运行）
      if (!this._quitting) {
        e.preventDefault();
        this.win.hide();
      }
    });
  }

  show() {
    if (!this.win || this.win.isDestroyed()) { this._create(); }
    this.win.show();
    this.win.focus();
  }

  hide() { if (this.win) this.win.hide(); }

  send(channel, data) {
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send(channel, data);
    }
  }

  quit() {
    this._quitting = true;
    if (this.win) this.win.destroy();
  }
}

module.exports = { MainWindow };
