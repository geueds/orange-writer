const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('about', {
	mac: process.platform === 'darwin',
	state: () => ipcRenderer.invoke('about'),
	onState: callback => ipcRenderer.on('state', (_, state) => callback(state))
});
