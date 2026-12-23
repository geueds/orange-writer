// The About window: the app's name and version and, one step away, the credits.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const page = require('./page.cjs');
const { t, language, about } = require('./i18n.cjs');

const mac = process.platform === 'darwin';
const url = page('about.html');
const licenses = path.join(__dirname, 'sobre', 'licencas');
let win;
let shared;
const window = () => win && !win.isDestroyed() ? win : undefined;
const name = () => t('Sobre o {0}', app.name);
const state = () => ({ lang: language(), look: shared.look(), version: t('Versão') + ' ' + app.getVersion(), texts: about() });

function update() {
	if (!window()) return;
	win.setTitle(name());
	win.setBackgroundColor(shared.look().background);
	win.webContents.send('state', state());
}
function open() {
	if (window()) { win.show(); win.focus(); return; }
	win = new BrowserWindow({
		width: 380, height: 440, useContentSize: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, show: false,
		title: name(), backgroundColor: shared.look().background, autoHideMenuBar: true, ...shared.icon,
		...(mac && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 } }),
		webPreferences: { preload: path.join(__dirname, 'about-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false }
	});
	const own = win;
	// The menus are in the main window. Without this, Alt would bring them here too.
	if (!mac) own.autoHideMenuBar = false;
	// Projects open in the browser, and the license texts in the system's own reader.
	own.webContents.setWindowOpenHandler(({ url: link }) => {
		const target = new URL(link);
		const file = path.join(licenses, path.basename(target.pathname));
		if (target.protocol === 'https:') shell.openExternal(target.href);
		else if (/\.(txt|html)$/i.test(file) && link === pathToFileURL(file).href) shell.openPath(file);
		return { action: 'deny' };
	});
	own.webContents.on('will-navigate', event => event.preventDefault());
	own.on('page-title-updated', event => event.preventDefault());
	own.once('ready-to-show', () => own.show());
	own.loadURL(url);
}
function close() { window()?.close(); }

ipcMain.handle('about', event => {
	if (event.sender !== window()?.webContents || event.senderFrame?.url !== url) throw new Error(t('Origem inválida.'));
	return state();
});

module.exports = { open, close, update, window, setup(values) { shared = values; } };
