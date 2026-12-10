const { contextBridge, ipcRenderer } = require('electron');
const methods = ['initialize', 'listLocal', 'listRemote', 'saveSite', 'deleteSite', 'connect', 'disconnect', 'chooseDirectory', 'chooseKey', 'enqueue', 'cancelTransfer', 'clearTransfers', 'mkdir', 'rename', 'remove', 'reveal', 'trustHost', 'saveBookmark', 'deleteBookmark'];
const api = Object.fromEntries(methods.map(name => [name, (...args) => ipcRenderer.invoke(name, ...args)]));
api.on = (channel, callback) => {
  if (!['state', 'log', 'hostKey'].includes(channel)) throw new Error('不支持的事件');
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};
contextBridge.exposeInMainWorld('harbor', api);
