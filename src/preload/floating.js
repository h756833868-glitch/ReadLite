// ReadLite - 悬浮窗 preload
// 通过 contextBridge 暴露安全的 IPC API 给渲染层

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('readlite', {
  // 主动调用
  openFile: () => ipcRenderer.invoke('open-file-dialog'),
  openFileByPath: (p) => ipcRenderer.invoke('open-file-path', p),
  toggleHide: () => ipcRenderer.invoke('toggle-hide'),
  togglePlay: () => ipcRenderer.invoke('toggle-play'),
  toggleClickThrough: () => ipcRenderer.invoke('toggle-click-through'),
  setOpacity: (op) => ipcRenderer.invoke('set-opacity', op),
  saveProgress: (progress) => ipcRenderer.invoke('save-progress', progress),
  readFont: (id) => ipcRenderer.invoke('fonts:read', id),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  updateSettings: (section, values) => ipcRenderer.invoke('update-settings', section, values),
  getText: () => ipcRenderer.invoke('get-text'),
  getChapters: () => ipcRenderer.invoke('get-chapters'),
  addBookmark: (bm) => ipcRenderer.invoke('add-bookmark', bm),
  removeBookmark: (key) => ipcRenderer.invoke('remove-bookmark', key),
  getBookmarks: () => ipcRenderer.invoke('get-bookmarks'),
  openMainWindow: () => ipcRenderer.invoke('open-main-window'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  moveWindowBy: (dx, dy) => ipcRenderer.send('move-window-by', { dx, dy }),

  // 主进程推送的事件
  on: (channel, cb) => {
    const valid = [
      'file:load', 'state:play', 'state:click-through',
      'settings:window', 'settings:text', 'settings:reading',
      'hotkey:toggle-mode', 'hotkey:exit', 'hotkey:prev', 'hotkey:next',
      'jump:offset'
    ];
    if (valid.includes(channel)) {
      ipcRenderer.on(channel, (event, data) => cb(data));
    }
  }
});
