// The welcome window: what to start and the screenplays opened lately.
// It stays in front of an editor window, and leaves when the person goes to the editor.
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const os = require('node:os');
const path = require('node:path');
const page = require('./page.cjs');
const { t, language } = require('./i18n.cjs');

const mac = process.platform === 'darwin';
const url = page('welcome.html');
let win;
let shared;
let used = false;
const window = () => win && !win.isDestroyed() ? win : undefined;

const shortFolder = file => {
	const folder = path.dirname(file);
	const home = os.homedir();
	return folder === home || folder.startsWith(home + path.sep) ? '~' + folder.slice(home.length) : folder;
};
const state = () => ({
	lang: language(), look: shared.look(), atStart: shared.atStart(),
	texts: {
		title: t('Bem-vindo ao {0}', app.name), create: t('Novo roteiro'), open: t('Abrir roteiro…'), example: t('Abrir exemplo'),
		recent: t('Recentes'), empty: t('Os roteiros que você abrir ou salvar aparecem aqui.'),
		forget: t('Remover dos recentes'), atStart: t('Mostrar esta janela ao abrir o app')
	},
	recent: shared.recent().map(({ file, title, opened }) => {
		const name = path.basename(file, path.extname(file));
		return { file, name, opened, title: title === name ? '' : title, folder: shortFolder(file) };
	})
});

function update() {
	if (!window()) return;
	win.setTitle(t('Bem-vindo ao {0}', app.name));
	win.setBackgroundColor(shared.look().background);
	win.webContents.send('state', state());
}
function open() {
	if (window()) { win.show(); win.focus(); return; }
	used = false;
	const size = { width: 780, height: 480 };
	const parent = shared.parent();
	const around = parent?.getBounds();
	win = new BrowserWindow({
		...size, ...(parent && {
			parent, x: Math.round(around.x + (around.width - size.width) / 2), y: Math.round(around.y + (around.height - size.height) / 2)
		}), useContentSize: !mac, resizable: false, maximizable: false, fullscreenable: false, show: false,
		title: t('Bem-vindo ao {0}', app.name), backgroundColor: shared.look().background, autoHideMenuBar: true, ...shared.icon,
		...(mac && { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 } }),
		webPreferences: { preload: path.join(__dirname, 'welcome-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false }
	});
	const own = win;
	// The menus are in the main window. Without this, Alt would bring them here too.
	if (!mac) own.autoHideMenuBar = false;
	own.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	own.webContents.on('will-navigate', event => event.preventDefault());
	own.on('page-title-updated', event => event.preventDefault());
	own.on('focus', () => { used = true; });
	own.once('ready-to-show', () => own.show());
	own.loadURL(url);
}
function close() { window()?.close(); }
function leave() { if (used) close(); }

ipcMain.handle('welcome', async (event, action, value) => {
	if (event.sender !== window()?.webContents || event.senderFrame?.url !== url) throw new Error(t('Origem inválida.'));
	if (action === 'state') return state();
	try { await shared.actions[action]?.(value); }
	catch (error) {
		const options = { type: 'warning', message: error.message };
		if (window()) await dialog.showMessageBox(win, options);
		else await dialog.showMessageBox(options);
	}
});

module.exports = { open, close, leave, update, window, setup(values) { shared = values; } };
