// ReadLite - 系统托盘（主进程）

const { Tray, Menu, nativeImage, app } = require('electron');
const path = require('path');

class TrayService {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.tray = null;
    this._create();
  }

  _create() {
    // 生成一个简单的 16x16 图标（纯色方块，避免外部资源）
    const icon = this._makeIcon();
    this.tray = new Tray(icon);
    this.tray.setToolTip('ReadLite - 悬浮阅读器');
    this._refreshMenu();

    this.tray.on('click', () => {
      this.callbacks.onShowHide();
    });
  }

  _makeIcon() {
    // 用 PNG buffer 构造一个 16x16 蓝色圆点图标
    const { nativeImage } = require('electron');
    // 简单做法：读取同目录生成的 icon，若不存在则用空图标
    const iconPath = path.join(__dirname, '..', '..', 'build', 'tray.png');
    let img;
    try {
      img = nativeImage.createFromPath(iconPath);
    } catch (e) {
      img = nativeImage.createEmpty();
    }
    if (img.isEmpty()) {
      // 兜底：内嵌一个 base64 PNG（16x16 蓝色方块）
      const b64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAIklEQVR4nGNkYPj/n4GBgYGJgYGBgYGJgYGBgYGJgYGBAQAJCACUqQDX6AAAAABJRU5ErkJggg==';
      img = nativeImage.createFromDataURL('data:image/png;base64,' + b64);
    }
    return img;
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
