// ReadLite - 配置管理服务（主进程）
// 负责读写 JSON 配置文件，持久化所有用户设置与阅读进度

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_SETTINGS = {
  // 悬浮窗口
  window: {
    x: null, y: null,           // null = 由系统决定（首次）
    width: 720, height: 72,
    opacity: 1.0,               // 0.1 ~ 1.0
    singleLine: true,           // true=单行, false=双行
    bgColor: '#000000',         // 背景色（透明背景用 '#000000' + transparent）
    transparentBg: true,        // 是否透明背景
    clickThrough: false,        // 鼠标穿透
    locked: false,              // 位置锁定（true 时禁止拖动）
    autoFit: true,              // 自动适配尺寸（根据行数/字数/字号收缩窗口）
    borderless: true,
    alwaysOnTop: true,
    autoHideControl: true,      // 控制栏悬停显示
    activateHighlight: false,   // 点击激活悬浮窗时是否显示高亮边框
    edge: 'top'                 // 默认靠上
  },

  // 文字显示
  text: {
    fontFamily: 'Microsoft YaHei',
    fontSize: 30,
    color: '#FFFFFF',
    lineHeight: 1.4,            // 行距倍数
    letterSpacing: 1,           // 字符间距 px
    textAlign: 'left'
  },

  // 阅读
  reading: {
    mode: 'scroll',             // 'scroll'(横向) | 'page'(分页) | 'vertical'(纵向提词器)
    defaultMode: 'scroll',
    autoPlay: false,
    // 每行显示字符数（含标点）
    charsPerLine: 20,
    // 切换动画风格：'none' 无动画 | 'fade' 淡入淡出 | 'instant' 直接显示
    transitionStyle: 'fade',
    // 模式 A 横向滚动
    scrollSpeed: 60,            // px/秒
    // 模式 B 分页
    pageInterval: 4000,         // 每页停留 ms
    pageLength: 80,             // 每页字符数
    // 模式 C 纵向滚动
    verticalSpeed: 40           // px/秒
  },

  // 快捷键
  hotkeys: {
    toggleHide: 'F8',
    playPause: 'F9',
    toggleMode: 'F10',
    exitClickThrough: 'Esc',
    prevPage: 'Left',
    nextPage: 'Right'
  },

  // 最近文件与进度
  recentFiles: [],
  fileProgress: {},
  progress: {
    file: null,
    chapter: null,
    paragraph: 0,
    offset: 0
  },

  // 书签
  bookmarks: {}
};

class SettingsService {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'settings.json');
    this.settings = null;
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf-8');
      const loaded = JSON.parse(raw);
      this.settings = this._deepMerge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), loaded);
    } catch (e) {
      this.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    }
    return this.settings;
  }

  get() {
    if (!this.settings) this.load();
    return this.settings;
  }

  getSection(key) {
    return this.get()[key] || {};
  }

  set(section, values) {
    if (!this.settings) this.load();
    Object.assign(this.settings[section], values);
    this.save();
  }

  setAll(values) {
    this.settings = this._deepMerge(this.settings, values);
    this.save();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch (e) {
      console.error('[SettingsService] 保存失败:', e.message);
    }
  }

  _deepMerge(base, override) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!override || typeof override !== 'object') return out;
    for (const key of Object.keys(override)) {
      const b = base[key];
      const o = override[key];
      if (o && typeof o === 'object' && !Array.isArray(o) && b && typeof b === 'object' && !Array.isArray(b)) {
        out[key] = this._deepMerge(b, o);
      } else {
        out[key] = o;
      }
    }
    return out;
  }
}

module.exports = { SettingsService, DEFAULT_SETTINGS };
