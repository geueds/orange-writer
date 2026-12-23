const { app, BrowserWindow, ipcMain, screen } = require('electron');

const mac = process.platform === 'darwin';
// Outside macOS the menus and the window buttons have a row of their own above the header.
const menuHeight = mac ? 0 : 32;
const headerHeight = menuHeight + 55;

// A window is one interface that holds several screenplays, one for each tab. Opening or
// switching tabs only changes the text on the page. Nothing in the window loads again.
const windows = [];
const tabs = new Map();
let shared;

const isAlive = win => win && !win.isDestroyed();
const activeTab = () => windows.find(owner => owner.active)?.active;
const ownerOf = contents => windows.find(({ win }) => isAlive(win) && win.webContents === contents);

// Messages wait until the page is listening.
function send(owner, ...message) {
	if (!isAlive(owner.win)) return;
	if (owner.started) owner.win.webContents.send(...message);
	else owner.waiting.push(message);
}
function start(owner) {
	owner.started = true;
	for (const message of owner.waiting.splice(0)) send(owner, ...message);
}

function refresh(owner) {
	const { win, active } = owner;
	if (!active || !isAlive(win)) return;
	if (mac) win.setDocumentEdited(active.dirty);
	win.setTitle(mac ? active.name : (active.dirty ? '● ' : '') + active.name + ' — ' + app.name);
	send(owner, 'tabs', { active: active.id, list: owner.tabs.map(({ id, name, dirty }) => ({ id, name, dirty })) });
}
function select(tab) {
	tab.owner.active = tab;
	refresh(tab.owner);
}
function reveal(tab) {
	const { owner } = tab;
	if (owner.active !== tab) select(tab);
	if (!owner.shown) return;
	owner.win.show();
	owner.win.focus();
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const frame = ({ win }) => Promise.race([wait(200), win.webContents.executeJavaScript(
	'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))'
).catch(() => {})]);
// A new window appears only when its interface is already drawn.
async function present(owner) {
	await owner.drawn;
	if (isAlive(owner.win)) await frame(owner);
	if (!isAlive(owner.win)) return;
	owner.shown = true;
	owner.win.show();
}

// The window buttons are drawn by the system, over the page and in its colors.
const buttons = ({ background, colors }) => ({ color: background, symbolColor: colors.ink, height: menuHeight });
function paint({ win }, look) {
	win.setBackgroundColor(look.background);
	if (!mac) win.setTitleBarOverlay(buttons(look));
}

function createWindow(bounds) {
	const last = windows[0]?.win.getNormalBounds();
	const win = new BrowserWindow({
		width: 1280, height: 840, ...(last && { ...last, x: last.x + 26, y: last.y + 26 }), ...bounds,
		minWidth: 850, minHeight: 580, show: false, backgroundColor: shared.look().background, title: app.name,
		...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 } } : { titleBarStyle: 'hidden', titleBarOverlay: buttons(shared.look()) }),
		...shared.icon, webPreferences: shared.webPreferences()
	});
	const owner = { win, tabs: [], active: undefined, waiting: [], started: false, shown: false };
	owner.drawn = Promise.race([new Promise(resolve => { owner.ready = resolve; }), wait(4000)]);
	windows.push(owner);
	win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	win.webContents.on('will-navigate', event => event.preventDefault());
	win.webContents.session.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
	win.on('page-title-updated', event => event.preventDefault());
	win.on('focus', () => {
		windows.splice(windows.indexOf(owner), 1);
		windows.unshift(owner);
		shared.focused();
	});
	const keepUnsaved = event => {
		const unsaved = owner.tabs.find(tab => tab.dirty);
		if (!unsaved) return;
		event.preventDefault();
		owner.closing = true;
		shared.askToClose(unsaved);
	};
	win.on('close', keepUnsaved);
	// Windows is about to shut down or sign out.
	win.on('query-session-end', keepUnsaved);
	win.on('closed', () => {
		windows.splice(windows.indexOf(owner), 1);
		for (const { id } of owner.tabs) tabs.delete(id);
		shared.closed();
	});
	win.loadURL(shared.url);
	return owner;
}

// Opens beside the given tab, or in a window of its own.
function open(tab, content, beside) {
	const owner = beside?.owner ?? createWindow();
	tabs.set(tab.id, tab);
	attach(tab, owner, content, beside && owner.tabs.indexOf(beside) + 1);
	if (beside) reveal(tab);
	else owner.presented = present(owner);
}
function attach(tab, owner, content, index = owner.tabs.length) {
	tab.owner = owner;
	owner.tabs.splice(index, 0, tab);
	send(owner, 'document', { ...content, id: tab.id });
	select(tab);
}
function detach(tab) {
	const { owner } = tab;
	const index = owner.tabs.indexOf(tab);
	owner.tabs.splice(index, 1);
	if (!owner.tabs.length) { owner.active = undefined; owner.win.destroy(); }
	else if (owner.active === tab) select(owner.tabs[Math.min(index, owner.tabs.length - 1)]);
	else refresh(owner);
}
function close(tab) {
	if (tab.owner.tabs.length === 1) { tab.owner.win.close(); return; }
	tabs.delete(tab.id);
	detach(tab);
}

// The page has the text being written, so it hands the screenplay over before a move.
const handovers = new Map();
ipcMain.on('handover', (event, id, content) => {
	if (tabs.get(id)?.owner.win.webContents === event.sender) handovers.get(id)?.(content);
});
async function move(tab, target) {
	if (tab.moving || !isAlive(target.win)) return;
	tab.moving = true;
	try {
		const content = await new Promise(resolve => {
			handovers.set(tab.id, resolve);
			send(tab.owner, 'handover', tab.id);
		});
		if (!isAlive(target.win) || !tabs.has(tab.id)) return;
		detach(tab);
		attach(tab, target, content);
	} finally {
		handovers.delete(tab.id);
		tab.moving = false;
	}
}

// The tab stays where it is until the new window is ready to receive it.
async function separate(tab, bounds) {
	if (tab.owner.tabs.length === 1) return;
	const { width, height } = tab.owner.win.getNormalBounds();
	const owner = createWindow({ width, height, ...bounds });
	await owner.drawn;
	if (tabs.has(tab.id) && tab.owner.tabs.length > 1) await move(tab, owner);
	if (owner.tabs.length) await present(owner);
	else if (isAlive(owner.win)) owner.win.destroy();
}
async function mergeAll() {
	const [target, ...others] = windows.filter(owner => owner.shown);
	if (!others.length) return;
	const { active } = target;
	for (const owner of others) for (const tab of [...owner.tabs]) await move(tab, target);
	reveal(active);
}
function step(tab, by) {
	const { tabs: list } = tab.owner;
	select(list[(list.indexOf(tab) + by + list.length) % list.length]);
}

// While a tab is outside its bar, a small picture of its page follows the pointer.
// Wayland does not tell where the pointer is on the screen, nor lets a window choose its place.
const wayland = process.platform === 'linux' && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY);
let ghost;
const ghostSize = { width: 260, height: 172 };
const near = ({ x, y }) => ({ x: Math.round(x - 60), y: Math.round(y - 14), ...ghostSize });
async function showGhost(tab, point) {
	const own = ghost = new BrowserWindow({
		...near(point), frame: false, transparent: true, focusable: false, resizable: false, skipTaskbar: true, show: false, hasShadow: true,
		webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
	});
	own.setIgnoreMouseEvents(true);
	own.setAlwaysOnTop(true, 'pop-up-menu');
	const { win } = tab.owner;
	await frame(tab.owner);
	const image = isAlive(win) ? await win.webContents.capturePage().catch(() => undefined) : undefined;
	if (own.isDestroyed()) return;
	const picture = image && !image.isEmpty() ? '<img src="' + image.resize({ width: ghostSize.width * 2 }).toDataURL() + '">' : '';
	await own.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
		'<style>body{margin:0;overflow:hidden;border-radius:10px;height:100vh;background:#8886;opacity:.92}img{width:100%;display:block}</style>' + picture
	)).catch(() => {});
	if (!own.isDestroyed()) own.showInactive();
}
function hideGhost() {
	if (isAlive(ghost)) ghost.destroy();
	ghost = undefined;
}

function windowAt({ x, y }, except) {
	return windows.find(owner => {
		if (owner === except || !owner.shown || owner.win.isMinimized() || !owner.win.isVisible()) return false;
		const bounds = owner.win.getBounds();
		return x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + headerHeight;
	});
}

// Released over the header of another window, the tab joins it. Released anywhere else, it gets a new window.
async function drag(tab, phase) {
	const point = screen.getCursorScreenPoint();
	if (phase === 'out') {
		select(tab);
		if (!isAlive(ghost) && !wayland) showGhost(tab, point);
	} else if (phase === 'move') { if (isAlive(ghost)) ghost.setBounds(near(point)); }
	else hideGhost();
	if (phase !== 'drop') return;
	const target = windowAt(point, tab.owner);
	if (!target) return separate(tab, { x: Math.round(point.x - 180), y: Math.round(point.y - (menuHeight + headerHeight) / 2) });
	await move(tab, target);
	reveal(tab);
}
function reorder(tab, index) {
	const { tabs: list } = tab.owner;
	list.splice(list.indexOf(tab), 1);
	list.splice(Math.max(0, Math.min(list.length, index)), 0, tab);
	select(tab);
}

module.exports = {
	windows, tabs, activeTab, ownerOf, send, start, paint, open, close, select, reveal, refresh, separate, mergeAll, step, drag, reorder,
	setup(values) { shared = values; }
};
