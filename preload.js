const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shadow', {
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  installUpdate: (zipUrl) => ipcRenderer.invoke('app:installUpdate', zipUrl),
  settingsGet: () => ipcRenderer.invoke('settings:get'),
  settingsSet: (patch) => ipcRenderer.invoke('settings:set', patch),
  windowSetPosition: (preset) => ipcRenderer.invoke('window:setPosition', preset),
  shortcutsGet: () => ipcRenderer.invoke('shortcuts:get'),
  shortcutsSet: (next) => ipcRenderer.invoke('shortcuts:set', next),
  shortcutsCapture: (on) => ipcRenderer.invoke('shortcuts:capture', on),
  quitApp: () => ipcRenderer.send('app:quit'),
  ask: (payload) => ipcRenderer.send('ask', payload),
  cancelAsk: () => ipcRenderer.invoke('ask:cancel'),
  captureToggle: () => ipcRenderer.invoke('capture:toggle'),
  captureState: () => ipcRenderer.invoke('capture:state'),
  transcriptGet: () => ipcRenderer.invoke('transcript:get'),
  micPcm: (arrayBuffer) => ipcRenderer.send('mic:pcm', arrayBuffer),
  systemPcm: (arrayBuffer) => ipcRenderer.send('system:pcm', arrayBuffer),
  setIgnoreMouse: (v) => ipcRenderer.send('mouse:ignore', v),
  openPane: (url) => ipcRenderer.send('open-pane', url),
  log: (msg) => ipcRenderer.send('log', msg),
  privilegedInstall: () => ipcRenderer.invoke('privileged:install'),
  privilegedKillLockdown: () => ipcRenderer.invoke('privileged:killLockdown'),
  privilegedPing: () => ipcRenderer.invoke('privileged:ping'),
  on: (channel, cb) => {
    const allowed = ['capture:state', 'llm:start', 'llm:token', 'llm:done', 'llm:error', 'status', 'stt:state', 'transcript', 'overlay:scroll', 'overlay:focus-input', 'overlay:panic', 'shortcuts:changed', 'update:progress'];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => cb(data));
  }
});
