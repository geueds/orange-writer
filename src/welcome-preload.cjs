const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('welcome', {
	mac: process.platform === 'darwin',
	run: (action, value) => ipcRenderer.invoke('welcome', action, value),
	onState: callback => ipcRenderer.on('state', (_, state) => callback(state))
});
