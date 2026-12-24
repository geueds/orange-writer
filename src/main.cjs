const { app, BrowserWindow, dialog, Menu, ipcMain, nativeTheme, shell, systemPreferences } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const page = require('./page.cjs');
const files = require('./files.cjs');
const themes = require('./themes.cjs');
const git = require('./git.cjs');
const windows = require('./windows.cjs');
const settings = require('./options.cjs');
const casts = require('./casts.cjs');
const recents = require('./recents.cjs');
const welcome = require('./welcome.cjs');
const about = require('./about.cjs');
const menubar = require('./menubar.cjs');
const engine = require('./engine/better.cjs');
const { t, match, languages, setLanguage, language } = require('./i18n.cjs');
const examples = {
	'en-US': require('./examples/en-US.fountain'), 'pt-BR': require('./examples/pt-BR.fountain'), es: require('./examples/es.fountain'),
	fr: require('./examples/fr.fountain'), de: require('./examples/de.fountain'), ja: require('./examples/ja.fountain'), 'zh-CN': require('./examples/zh-CN.fountain'),
	ko: require('./examples/ko.fountain'), ru: require('./examples/ru.fountain')
};
const title = 'Orange Writer';
const mac = process.platform === 'darwin';
// On macOS the icon belongs to the app itself. Elsewhere each window carries it.
const icon = mac ? {} : { icon: path.join(__dirname, process.platform === 'win32' ? 'icone.ico' : 'icone.png') };
app.setName(title);
// Windows groups the windows in the taskbar by this name.
if (process.platform === 'win32') app.setAppUserModelId('app.orangewriter');

app.setPath('userData', path.join(app.getPath('appData'), title));
const themeFile = path.join(app.getPath('userData'), 'temas.json');
const castFile = path.join(app.getPath('userData'), 'personagens.json');
const recentFile = path.join(app.getPath('userData'), 'recentes.json');
const optionsFile = path.join(app.getPath('userData'), 'configuracoes.json');
const indexURL = page('index.html');
const scriptFilter = () => ({ name: t('Roteiro Fountain'), extensions: files.scriptExtensions });

// Every tab is one screenplay with its own state. All tabs and windows share this process.
const sessions = windows.tabs;
let options = settings.defaults;
let languageChoice = 'auto';
let look = themes.defaultLook();
let welcomeAtStart = true;
let recentList = [];
let quitting = false;
let menuList;

const send = (session, ...message) => windows.send(session.owner, ...message);
const broadcast = (...message) => { for (const owner of windows.windows) windows.send(owner, ...message); };
const parent = session => session?.owner.win ?? welcome.window();
// Until it is saved, a screenplay goes by its own Title field.
const displayName = ({ current, title: written }) => current?.file ? path.basename(current.file) : written || t('Sem Título');
// Windows refuses more characters in a file name than the other systems.
const forbidden = process.platform === 'win32' ? /[/:\\<>"|?*]/g : /[/:\\]/g;
const fileName = session => session.title?.replace(forbidden, '-').replace(/^\.+/, '').slice(0, 120).trim();
const demo = () => ({ text: examples[language()] });

// Records the file a tab now holds. The page gets the text together with its first analysis.
function select(session, doc, genders) {
	const text = doc?.text ?? '';
	const info = engine.analyze(text);
	info.genders = genders ?? casts.find(doc?.file, info.title);
	Object.assign(session, { current: doc, dirty: false, title: info.title, genders: info.genders });
	session.name = displayName(session);
	if (doc?.file) remember(doc.file, info.title);
	return { text, info };
}

// The list is checked against the disk, then shown in the menu and in the welcome window.
async function showRecents() {
	recentList = await recents.available();
	menus();
	welcome.update();
}
function changeRecents(change) {
	change();
	writing = writing.then(() => files.writeAtomic(recentFile, recents.data())).catch(error => console.error(error.message));
	return showRecents();
}
function remember(file, written) {
	app.addRecentDocument(file);
	return changeRecents(() => recents.remember(file, written));
}
function clearRecents() {
	app.clearRecentDocuments();
	return changeRecents(recents.clear);
}
async function openRecent(file) {
	if (!recentList.some(entry => entry.file === file)) return;
	try { return await openPath(file, windows.activeTab()); }
	catch (error) {
		if (error.code !== 'ENOENT') throw error;
		await showRecents();
		throw new Error(t('Este arquivo não está mais neste lugar.'));
	}
}

// The colors come from the chosen theme. Before the first window they are the default theme's.
const hex = value => /^#[0-9a-f]{3,8}$/i.test(value);
function cleanLook({ dark, background, colors } = {}) {
	if (!hex(background)) return themes.defaultLook();
	const names = ['paper', 'ink', 'rail', 'accent', 'button', 'on'];
	return { dark: !!dark, background, ...names.every(name => hex(colors?.[name])) && { colors: Object.fromEntries(names.map(name => [name, colors[name]])) } };
}
const complete = look => ({
	...look, colors: look.colors ?? { paper: look.background, ink: look.dark ? '#dddddd' : '#282b29', rail: look.dark ? '#ffffff0a' : '#0000000a', accent: '#246352', button: '#246352', on: '#ffffff' }
});
const fullLook = () => complete(look);

const askToClose = session => { windows.reveal(session); send(session, 'action', 'close'); };
windows.setup({
	closed: () => menus(), focused: () => welcome.leave(), icon, url: indexURL, askToClose, look: fullLook,
	webPreferences: () => ({
		preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false,
		additionalArguments: ['--language=' + language(), '--language-choice=' + languageChoice]
	})
});

let lastId = 0;
function createTab(doc, beside) {
	const session = { id: ++lastId };
	windows.open(session, select(session, doc), beside);
	menus();
	return arrive(session);
}
// The welcome window leaves only when the screenplay is already on screen.
function arrive(session) {
	Promise.resolve(session.owner.presented).then(welcome.close);
	return session;
}
function replace(session, doc) {
	send(session, 'document', { ...select(session, doc), id: session.id });
	windows.refresh(session.owner);
}

// An untouched blank screenplay receives the document. Otherwise it opens in a new tab.
function show(doc, from) {
	if (!from || from.current || from.dirty) return createTab(doc, from);
	replace(from, doc);
	windows.reveal(from);
	return arrive(from);
}

async function openPath(file, from) {
	const actual = await fs.realpath(file).catch(() => file);
	const existing = [...sessions.values()].find(session => session.current?.file === actual);
	if (existing) {
		windows.reveal(existing);
		remember(actual, existing.title);
		return arrive(existing);
	}
	return show(await files.openFile(actual), from);
}

// Finder may send many files at once. Open them in order, so only the first one fills a blank window.
let queue = app.whenReady();
let awaited = 0;
function openLater(file) {
	awaited++;
	queue = queue.then(() => openPath(file, windows.activeTab())).catch(report).finally(() => { awaited--; });
}

async function open(session, defaultPath) {
	const { filePaths } = await dialog.showOpenDialog(welcome.window() ?? parent(session), {
		title: t('Abrir roteiro'), defaultPath, filters: [scriptFilter()], properties: ['openFile', 'multiSelections']
	});
	for (const file of filePaths) session = await openPath(file, session) ?? session;
	return filePaths.length > 0;
}

// Outside macOS the system may return a name without its extension, and then it did not ask about
// the file that already has the complete name.
async function chooseDestination(session, options, complete) {
	const { canceled, filePath } = await dialog.showSaveDialog(parent(session), { ...options, properties: ['showOverwriteConfirmation'] });
	if (canceled || !filePath) return;
	const file = complete(filePath);
	if (file === filePath || !await fs.access(file).then(() => true, () => false)) return file;
	if (await confirm(session, t('“{0}” já existe. Deseja substituir?', path.basename(file)), path.dirname(file), t('Substituir'))) return file;
}

async function save(session, text, asCopy) {
	const { current } = session;
	let file = current?.file;
	try {
		if (!file || asCopy) {
			file = await chooseDestination(session, {
				title: t('Salvar roteiro'), defaultPath: file || (fileName(session) || t('Sem Título')) + '.fountain', filters: [scriptFilter()]
			}, files.scriptName);
			if (!file) { quitting = session.owner.closing = false; return; }
		}
		select(session, await files.saveScript(file, text, current), session.genders);
		storeCast(session);
		windows.refresh(session.owner);
		return true;
	}
	catch (error) { quitting = session.owner.closing = false; throw error; }
}

async function exportFile(session, text, kind, create) {
	if (!text.trim()) throw new Error(t('Escreva uma cena antes de exportar.'));
	const extension = '.' + kind.toLowerCase();
	const base = session.current?.file?.replace(/\.(spmd|fountain)$/i, '') || fileName(session) || t('Roteiro');
	const filePath = await chooseDestination(session, {
		title: t('Exportar {0}', kind), filters: [{ name: kind, extensions: [extension.slice(1)] }], defaultPath: base + extension
	}, file => path.extname(file) ? file : file + extension);
	if (!filePath) return;
	if (path.extname(filePath).toLowerCase() !== extension) throw new Error(t('Use a extensão {0}.', extension));
	await files.writeAtomic(filePath, await create(path.basename(base)));
	shell.showItemInFolder(filePath);
	return true;
}

async function exportPdf(session, text, { characters = [], since, color } = {}) {
	const changes = {};
	if (since) {
		if (session.dirty || !session.current?.file) throw new Error(t('Salve o roteiro antes de destacar as alterações.'));
		changes.lines = await git.changedLines(session.current.file, since);
		if (!changes.lines.length) throw new Error(t('Nenhuma linha mudou desde essa versão.'));
		if (color) changes.highlightColor = color;
	}
	return exportFile(session, text, 'PDF', () => engine.pdf(text, { characters, changes }));
}

async function readJson(file, fallback) {
	try { return JSON.parse(await fs.readFile(file, 'utf8')); }
	catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
const installed = () => readJson(themeFile, []);
let writing = Promise.resolve();
const storeOptions = () => {
	const data = JSON.stringify({ language: languageChoice, options, look, welcome: welcomeAtStart }, null, '\t');
	writing = writing.then(() => files.writeAtomic(optionsFile, data)).catch(error => console.error(error.message));
	return writing;
};

function storeCast({ current, title: written, genders }) {
	if (!current?.file || !casts.keep(current.file, written, genders)) return;
	writing = writing.then(() => files.writeAtomic(castFile, casts.data())).catch(error => console.error(error.message));
}
async function setGender(session, name, gender) {
	session.genders = casts.assign(session.genders, name, gender);
	storeCast(session);
	await writing;
	return session.genders;
}

async function changeOptions(_session, changes) {
	for (const [key, value] of Object.entries(changes ?? settings.defaults)) {
		if (!settings.valid(key, value)) throw new Error(t('Configuração inválida.'));
	}
	options = { ...options, ...(changes ?? settings.defaults) };
	engine.configure(options);
	broadcast('options', options);
	await storeOptions();
}

const isLanguage = choice => choice === 'auto' || Object.hasOwn(languages, choice);
const applyLanguage = () => setLanguage(languageChoice === 'auto' ? match(app.getPreferredSystemLanguages()) : languageChoice);
async function changeLanguage(_session, choice) {
	if (!isLanguage(choice)) throw new Error(t('Configuração inválida.'));
	languageChoice = choice;
	// The system's own open and save panels follow this choice the next time the app starts.
	if (mac && app.isPackaged) {
		if (choice === 'auto') systemPreferences.removeUserDefault('AppleLanguages');
		else systemPreferences.setUserDefault('AppleLanguages', 'array', [choice === 'zh-CN' ? 'zh-Hans' : choice]);
	}
	applyLanguage();
	menus();
	for (const session of sessions.values()) session.name = displayName(session);
	broadcast('language', { id: language(), choice });
	for (const owner of windows.windows) windows.refresh(owner);
	welcome.update();
	about.update();
	await storeOptions();
}

async function storeThemes(variants) {
	const list = new Map((await installed()).map(t => [t.id, t]));
	for (const theme of variants) list.set(theme.id, theme);
	await files.writeAtomic(themeFile, JSON.stringify([...list.values()]));
	return variants;
}

async function importTheme(session) {
	const { filePaths } = await dialog.showOpenDialog(parent(session), {
		title: t('Importar tema de cores'), filters: [{ name: t('Tema do VS Code'), extensions: ['vsix'] }], properties: ['openFile']
	});
	if (!filePaths.length) return;
	if ((await fs.stat(filePaths[0])).size > themes.maxBytes) throw new Error(t('O pacote excede 24 MB.'));
	return storeThemes(themes.extractThemes(await fs.readFile(filePaths[0])));
}

// A package may have brought variants nobody asked for, so one can leave alone or take the others along.
async function uninstallTheme(session, id) {
	const list = await installed();
	const theme = list.find(theme => theme.id === id);
	if (!theme) return [id];
	const others = list.filter(other => other !== theme && themes.packageOf(other.id) === themes.packageOf(id));
	const names = others.map(({ name }) => name).join(', ');
	const { response } = await dialog.showMessageBox(parent(session), {
		type: 'question', message: t('Desinstalar “{0}”?', theme.name), noLink: true,
		...(others.length ? {
			detail: t('O mesmo pacote trouxe também: {0}.', names),
			buttons: [t('Só este tema'), t('Todo o pacote'), t('Cancelar')], defaultId: 2, cancelId: 2
		} : {
			detail: t('Para usar este tema de novo, será preciso instalá-lo outra vez.'),
			buttons: [t('Desinstalar'), t('Cancelar')], defaultId: 1, cancelId: 1
		})
	});
	if (response === (others.length ? 2 : 1)) return;
	const gone = [theme, ...response === 1 ? others : []].map(({ id }) => id);
	await files.writeAtomic(themeFile, JSON.stringify((await installed()).filter(({ id }) => !gone.includes(id))));
	broadcast('uninstalled', gone);
	return gone;
}

async function confirm(session, message, detail, button) {
	return (await dialog.showMessageBox(parent(session), {
		type: 'question', message, detail, buttons: [button, t('Cancelar')], defaultId: 1, cancelId: 1, noLink: true
	})).response === 0;
}

async function versionControl(session, operation, input) {
	const file = session.current?.file;
	if (operation === 'status') return git.status(file);
	if (operation === 'create') return shell.openExternal('https://github.com/new');
	if (operation === 'visit') {
		const { web } = await git.status(file);
		if (web) await shell.openExternal(web);
		return;
	}
	if (operation === 'clone') {
		const { filePaths } = await dialog.showOpenDialog(parent(session), { title: t('Escolha onde clonar o repositório'), properties: ['openDirectory', 'createDirectory'] });
		if (!filePaths.length) return;
		return { opened: await open(session, await git.clone(filePaths[0], input)) };
	}
	if (session.dirty) throw new Error(t('Salve o roteiro antes de usar o Git.'));
	if (operation === 'init' && !(await confirm(session, t('Criar um repositório Git nesta pasta?'), path.dirname(file), t('Criar')))) return;
	if (operation === 'push' || operation === 'pull') {
		const info = await git.status(file);
		const push = operation === 'push';
		const detail = (info.web || 'origin') + ' • ' + info.branch + '\n' + t(push
			? 'O envio inclui todos os commits pendentes desta branch.'
			: 'A atualização pode alterar outros arquivos da pasta do repositório.');
		if (!await confirm(session, t(push ? 'Enviar versões para o remoto?' : 'Receber versões do remoto?'), detail, t(push ? 'Enviar' : 'Receber'))) return;
	}
	await git.change(file, operation, input);
	if (operation === 'pull') replace(session, await files.openFile(file));
	return { ok: true };
}

const handlers = {
	start: async (_session, owner) => {
		const list = await installed();
		setImmediate(() => windows.start(owner));
		return { themes: themes.builtinThemes(), installed: list, options, menus: menuList };
	},
	newScript: session => { createTab(null, session); },
	open: session => open(session),
	save,
	pdf: exportPdf,
	html: (session, text) => exportFile(session, text, 'HTML', name => engine.html(text, name)),
	pages: (_session, text) => engine.pages(text),
	analyze: (session, ...args) => {
		const result = engine.analyze(...args);
		session.title = result.title;
		result.genders = session.genders;
		const name = displayName(session);
		if (name !== session.name) {
			session.name = name;
			windows.refresh(session.owner);
		}
		return result;
	},
	complete: (_session, ...args) => engine.complete(...args),
	numberScenes: (_session, ...args) => engine.numberScenes(...args),
	options: changeOptions,
	setLanguage: changeLanguage,
	setGender,
	git: versionControl,
	versions: session => session.current?.file ? git.versions(session.current.file) : [],
	importTheme,
	searchThemes: (_session, query) => themes.search(query),
	sampleTheme: (_session, ...args) => themes.sample(...args),
	installTheme: async (_session, id) => storeThemes(await themes.install(id)),
	uninstallTheme,
	confirmDiscard: async session => {
		const { response } = await dialog.showMessageBox(parent(session), {
			type: 'warning', message: t('Salvar as alterações em “{0}”?', displayName(session)),
			detail: t('As alterações não salvas serão perdidas.'), buttons: [t('Salvar'), t('Cancelar'), t('Descartar')], cancelId: 1, defaultId: 0, noLink: true
		});
		if (response === 1) quitting = session.owner.closing = false;
		return ['save', 'cancel', 'discard'][response];
	}
};
// These act on the screenplay they name, even if another tab is in front by then.
const named = new Set(['save', 'pdf', 'html', 'analyze', 'confirmDiscard', 'setGender']);
for (const [channel, handler] of Object.entries(handlers)) {
	ipcMain.handle(channel, (event, ...args) => {
		const owner = windows.ownerOf(event.sender);
		if (!owner || event.senderFrame?.url !== indexURL) throw new Error(t('Origem inválida.'));
		if (channel === 'start') return handler(undefined, owner);
		const session = named.has(channel) ? owner.tabs.find(({ id }) => id === args[0]) : owner.active;
		if (!session) throw new Error(t('Este roteiro já foi fechado.'));
		return handler(session, ...(named.has(channel) ? args.slice(1) : args));
	});
}

about.setup({ icon, look: fullLook });
welcome.setup({
	icon, look: fullLook, parent: () => windows.activeTab()?.owner.win, atStart: () => welcomeAtStart, recent: () => recentList,
	actions: {
		create: () => {
			const session = windows.activeTab();
			if (!session || session.current || session.dirty) { createTab(null); return; }
			windows.reveal(session);
			arrive(session);
		},
		open: () => open(windows.activeTab()),
		example: () => { show(demo(), windows.activeTab()); },
		recent: openRecent,
		forget: file => changeRecents(() => recents.forget(file)),
		atStart: value => { welcomeAtStart = !!value; return storeOptions(); }
	}
});

// Something the menu started has failed.
function report(error) {
	const active = windows.activeTab();
	if (active) send(active, 'error', error.message);
	else dialog.showErrorBox(title, error.message);
}

function menus() {
	const separator = { type: 'separator' };
	const working = sessions.size > 0;
	const command = (label, accelerator, run) => ({ label, accelerator, click: () => run(windows.activeTab()) });
	const item = (label, name, accelerator) => ({ ...command(label, accelerator, session => {
		if (!session) return;
		welcome.close();
		send(session, 'action', name);
	}), enabled: working });
	const openedNames = recents.labels(recentList);
	const openedMenu = [
		...recentList.map(({ file }, i) => ({ label: openedNames[i], toolTip: file, click: () => openRecent(file).catch(report) })),
		...(recentList.length ? [separator] : []), { label: t('Limpar menu'), enabled: recentList.length > 0, click: clearRecents }
	];
	const template = [
		{ label: title, submenu: [
			{ label: t('Sobre o {0}', title), click: about.open }, separator,
			item(t('Configurações…'), 'options', 'CmdOrCtrl+,'), separator,
			...(mac ? [{ role: 'hide', label: t('Ocultar {0}', title) }] : []), { role: 'quit', label: t('Sair') }
		] },
		{ label: t('Arquivo'), submenu: [
			command(t('Novo roteiro'), 'CmdOrCtrl+N', () => createTab(null)), command(t('Nova aba'), 'CmdOrCtrl+T', session => createTab(null, session)),
			command(t('Abrir roteiro…'), 'CmdOrCtrl+O', session => open(session).catch(report)), { label: t('Abrir recentes'), submenu: openedMenu }, command(t('Abrir exemplo'), undefined, session => show(demo(), session)),
			separator, item(t('Salvar'), 'save', 'CmdOrCtrl+S'), item(t('Salvar como…'), 'saveAs', 'CmdOrCtrl+Shift+S'), separator,
			item(t('Exportar PDF…'), 'pdf', 'CmdOrCtrl+Shift+B'), item(t('Exportar PDF com destaques…'), 'highlights'), item(t('Exportar HTML…'), 'html', 'CmdOrCtrl+Shift+E'),
			separator, command(t('Fechar aba'), 'CmdOrCtrl+W', session => {
				if (about.window()?.isFocused()) about.close();
				else if (welcome.window()?.isFocused()) welcome.close();
				else if (session) closeTab(session);
			}),
			{ role: 'close', label: t('Fechar janela'), accelerator: 'CmdOrCtrl+Shift+W' }
		] },
		{ label: t('Editar'), submenu: [
			{ role: 'undo', label: t('Desfazer') }, { role: 'redo', label: t('Refazer') }, separator,
			{ role: 'cut', label: t('Recortar') }, { role: 'copy', label: t('Copiar') }, { role: 'paste', label: t('Colar') },
			{ role: 'selectAll', label: t('Selecionar tudo') }, separator,
			item(t('Localizar'), 'find', 'CmdOrCtrl+F'), item(t('Substituir'), 'replace', mac ? 'CmdOrCtrl+Alt+F' : 'Ctrl+H')
		] },
		{ label: t('Roteiro'), submenu: [
			item(t('Prévia'), 'preview', 'CmdOrCtrl+Shift+V'), item(t('Personagens'), 'characters'), separator,
			item(t('Numerar cenas sem número'), 'number'), item(t('Renumerar todas as cenas'), 'renumber'), separator,
			item(t('Versões com Git e GitHub'), 'git', 'CmdOrCtrl+Shift+G'), item(t('Guia do Fountain'), 'help', 'CmdOrCtrl+/')
		] },
		{ label: t('Visualizar'), submenu: [
			item(t('Alternar Live Margins'), 'margins'),
			item(t('Navegador do roteiro'), 'sidebar', 'CmdOrCtrl+B'), item(t('Modo foco'), 'focus', 'CmdOrCtrl+Shift+F'),
			item(t('Temas de cores…'), 'themes', 'CmdOrCtrl+Shift+T'), separator,
			{ role: 'zoomIn', label: t('Ampliar') }, { role: 'zoomOut', label: t('Reduzir') },
			{ role: 'resetZoom', label: t('Tamanho real') }, { role: 'togglefullscreen', label: t('Tela cheia') }
		] }
	];
	template.push({ label: t('Janela'), ...(mac && { role: 'windowMenu' }), submenu: [
		{ role: 'minimize', label: t('Minimizar') }, ...(mac ? [{ role: 'zoom', label: t('Zoom') }] : []), separator,
		command(t('Aba anterior'), 'Ctrl+Shift+Tab', session => session && windows.step(session, -1)),
		command(t('Próxima aba'), 'Ctrl+Tab', session => session && windows.step(session, 1)),
		command(t('Mover aba para nova janela'), undefined, session => session && windows.separate(session)),
		command(t('Juntar todas as janelas'), undefined, windows.mergeAll), separator,
		command(t('Bem-vindo ao {0}', title), 'CmdOrCtrl+Shift+1', () => welcome.open()),
		...(mac ? [separator, { role: 'front', label: t('Trazer todas para a frente') }] : [])
	] });
	const menu = Menu.buildFromTemplate(template);
	Menu.setApplicationMenu(menu);
	if (mac) return;
	menuList = menubar.describe(menu);
	broadcast('menus', menuList);
}

const receive = (channel, handler) => ipcMain.on(channel, (event, ...args) => {
	const owner = windows.ownerOf(event.sender);
	if (owner) handler(owner, ...args);
});
const within = (owner, id) => owner.tabs.find(tab => tab.id === id);
receive('dirty', (owner, id, value) => {
	const session = within(owner, id);
	if (!session || session.dirty === !!value) return;
	session.dirty = !!value;
	windows.refresh(owner);
});
receive('close-confirmed', (owner, id) => {
	const session = within(owner, id);
	if (!session || session.dirty) return;
	const more = owner.tabs.length > 1;
	windows.close(session);
	if (quitting) app.quit();
	else if (more && owner.closing) owner.win.close();
});
const closeTab = session => { if (session.dirty) askToClose(session); else windows.close(session); };
receive('tab', (owner, operation, id, index) => {
	const tab = within(owner, id);
	if (!tab) return;
	else if (operation === 'select') windows.select(tab);
	else if (operation === 'close') closeTab(tab);
	else if (operation === 'reorder') windows.reorder(tab, Number(index) || 0);
	else if (['out', 'move', 'back', 'drop'].includes(operation)) windows.drag(tab, operation);
});
receive('menu', (owner, id) => menubar.run(id, owner.win));
receive('studio-ready', owner => {
	owner.ready();
	console.info('Orange Writer — editor e gramática Fountain carregados.');
});
// A theme being tried out only changes the look. The chosen one is also sent to the other windows.
receive('appearance', (owner, next, theme) => {
	if (!hex(next?.background)) return;
	nativeTheme.themeSource = next.dark ? 'dark' : 'light';
	const shown = complete(cleanLook(next));
	for (const each of theme ? windows.windows : [owner]) windows.paint(each, shown);
	if (!theme && !next.chosen) return;
	const before = JSON.stringify(look);
	look = cleanLook(next);
	if (before !== JSON.stringify(look)) {
		welcome.update();
		about.update();
		storeOptions();
	}
	if (!theme) return;
	for (const other of windows.windows) if (other !== owner) windows.send(other, 'theme', theme);
});

const scriptsIn = args => args.filter(files.isScript);
if (!app.requestSingleInstanceLock()) app.quit();
else {
	app.on('second-instance', (_event, args, cwd) => {
		const active = windows.activeTab();
		if (active) windows.reveal(active);
		else welcome.open();
		for (const file of scriptsIn(args)) openLater(path.resolve(cwd, file));
	});
	app.on('open-file', (event, file) => {
		event.preventDefault();
		if (files.isScript(file)) openLater(file);
	});
	app.on('before-quit', event => {
		quitting = true;
		const unsaved = [...sessions.values()].find(session => session.dirty);
		if (!unsaved) return;
		event.preventDefault();
		askToClose(unsaved);
	});
	app.on('window-all-closed', () => app.quit());
	// Opened files wait for this step, so the first one takes the initial blank window.
	// With no file to open, the welcome window comes in front of it.
	const opened = queue;
	queue = opened.then(async () => {
		const saved = await readJson(optionsFile, {}).catch(() => ({}));
		casts.load(await readJson(castFile, {}).catch(() => ({})));
		recents.load(await readJson(recentFile, []).catch(() => []));
		recentList = await recents.available();
		welcomeAtStart = saved.welcome !== false;
		options = settings.complete(saved.options);
		if (isLanguage(saved.language)) languageChoice = saved.language;
		applyLanguage();
		engine.configure(options);
		look = cleanLook(saved.look);
		nativeTheme.themeSource = look.dark ? 'dark' : 'light';
		menus();
		const example = process.argv.includes('--exemplo');
		const session = createTab(example ? demo() : null);
		if (welcomeAtStart && !awaited && !example) session.owner.presented.then(() => {
			if (sessions.has(session.id) && !session.current && !session.dirty) welcome.open();
		});
	});
	for (const file of scriptsIn(process.argv.slice(app.isPackaged ? 1 : 2))) openLater(path.resolve(file));
}
