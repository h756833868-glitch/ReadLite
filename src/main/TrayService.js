// ReadLite - 系统托盘（主进程）

const { Tray, Menu } = require('electron');
const path = require('path');

class TrayService {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.tray = null;
    this._create();
  }

  _create() {
    this.tray = new Tray(path.join(__dirname, '..', 'assets', 'readlite.ico'));
    this.tray.setToolTip('ReadLite · 悬浮阅读器');
    this._refreshMenu();

    this.tray.on('click', () => {
      this.callbacks.onShowHide();
    });
  }

  _refreshMenu() {
    const menu = Menu.buildFromTemplate([
      { label: '显示 / 隐藏悬浮窗', click: () => this.callbacks.onShowHide() },
      { label: '播放 / 暂停', click: () => this.callbacks.onPlayPause() },
      { type: 'separator' },
      { label: '打开设置', click: () => this.callbacks.onOpenSettings() },
      { label: '打开 TXT 文件', click: () => this.callbacks.onOpenFile() },
      { type: 'separator' },
      { label: '退出 ReadLite', click: () => this.callbacks.onQuit() }
    ]);
    this.tray.setContextMenu(menu);
  }

  destroy() {
    if (this.tray) this.tray.destroy();
  }
}

module.exports = { TrayService };
