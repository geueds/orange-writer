const { contextBridge, ipcRenderer } = require('electron');
const methods = [
	'start', 'newScript', 'open', 'save', 'pdf', 'html', 'pages', 'analyze', 'complete', 'numberScenes', 'git', 'versions', 'options',
	'setLanguage', 'setGender', 'importTheme', 'searchThemes', 'sampleTheme', 'installTheme', 'uninstallTheme', 'confirmDiscard'
];
const listen = channel => callback => ipcRenderer.on(channel, (_, ...args) => callback(...args));
const argument = name => process.argv.find(text => text.startsWith('--' + name + '='))?.split('=')[1];
contextBridge.exposeInMainWorld('studio', {
	mac: process.platform === 'darwin',
	language: argument('language'),
	languageChoice: argument('language-choice'),
	...Object.fromEntries(methods.map(key => [key, (...args) => ipcRenderer.invoke(key, ...args)])),
	dirty: (id, state) => ipcRenderer.send('dirty', id, state),
	handover: (id, content) => ipcRenderer.send('handover', id, content),
	onHandover: listen('handover'),
	appearance: (look, theme) => ipcRenderer.send('appearance', look, theme),
	tab: (...args) => ipcRenderer.send('tab', ...args),
	onTabs: listen('tabs'),
	menu: id => ipcRenderer.send('menu', id),
	onMenus: listen('menus'),
	onAction: listen('action'),
	onDocument: listen('document'),
	onOptions: listen('options'),
	onTheme: listen('theme'),
	onUninstalled: listen('uninstalled'),
	onLanguage: listen('language'),
	onError: listen('error'),
	close: id => ipcRenderer.send('close-confirmed', id),
	ready: () => ipcRenderer.send('studio-ready')
});
