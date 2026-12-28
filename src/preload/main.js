// ReadLite - 设置窗口 preload

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('readlite', {
  openFile: () => ipcRenderer.invoke('open-file-dialog'),
  openFileByPath: (p) => ipcRenderer.invoke('open-file-path', p),
  getFileInfo: () => ipcRenderer.invoke('get-file-info'),
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  importFonts: () => ipcRenderer.invoke('fonts:import'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  updateSettings: (section, values) => ipcRenderer.invoke('update-settings', section, values),
  saveProgress: (progress) => ipcRenderer.invoke('save-progress', progress),
  getText: () => ipcRenderer.invoke('get-text'),
  getChapters: () => ipcRenderer.invoke('get-chapters'),
  jumpToOffset: (offset) => ipcRenderer.invoke('jump-to-offset', offset),
  getBookmarks: () => ipcRenderer.invoke('get-bookmarks'),
  addBookmark: (bm) => ipcRenderer.invoke('add-bookmark', bm),
  removeBookmark: (key) => ipcRenderer.invoke('remove-bookmark', key),
  getFloatingVisible: () => ipcRenderer.invoke('get-floating-visible'),
  toggleHide: () => ipcRenderer.invoke('toggle-hide'),
  togglePlay: () => ipcRenderer.invoke('toggle-play'),
  quitApp: () => ipcRenderer.invoke('quit-app'),

  on: (channel, cb) => {
    const valid = ['file:load', 'reading:progress', 'state:floating-visible', 'state:play', 'state:click-through'];
    if (valid.includes(channel)) ipcRenderer.on(channel, (e, d) => cb(d));
  }
});
