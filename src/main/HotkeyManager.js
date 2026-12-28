// ReadLite - 全局快捷键管理（主进程）
// 使用 Electron globalShortcut 实现系统级热键

const { globalShortcut } = require('electron');

class HotkeyManager {
  constructor() {
    this.registered = {}; // key -> accelerator
    this.handlers = {};   // key -> callback
  }

  /**
   * 注册一个全局快捷键
   * @param {string} key  逻辑名（如 'toggleHide'）
   * @param {string} accelerator  形如 'F8' / 'CommandOrControl+Shift+P'
   * @param {Function} cb
   */
  register(key, accelerator, cb) {
    this.unregister(key);
    if (!accelerator) return false;
    try {
      const ok = globalShortcut.register(accelerator, () => {
        if (this.handlers[key]) this.handlers[key]();
      });
      if (ok) {
        this.registered[key] = accelerator;
        this.handlers[key] = cb;
        return true;
      }
      return false;
    } catch (e) {
      console.error(`[Hotkey] 注册失败 ${accelerator}:`, e.message);
      return false;
    }
  }

  unregister(key) {
    if (this.registered[key]) {
      try { globalShortcut.unregister(this.registered[key]); } catch (e) {}
      delete this.registered[key];
      delete this.handlers[key];
    }
  }

  unregisterAll() {
    for (const key of Object.keys(this.registered)) {
      this.unregister(key);
    }
  }

  /**
   * 重新注册所有快捷键（根据最新配置）
   * @param {object} hotkeyMap  { toggleHide: 'F8', ... }
   * @param {object} callbacks  { toggleHide: fn, ... }
   */
  rebuild(hotkeyMap, callbacks) {
    this.unregisterAll();
    for (const key of Object.keys(hotkeyMap)) {
      const accel = hotkeyMap[key];
      const cb = callbacks[key];
      if (accel && cb) {
        this.register(key, accel, cb);
      }
    }
    return this.registered;
  }
}

module.exports = { HotkeyManager };
