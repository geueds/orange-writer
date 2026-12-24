import { applyTheme, baseColors, interfaceColors, paintSample, paper } from './language.js';
import { sections } from './options.cjs';
import { languages, plural, t } from './i18n.cjs';
import { shortcuts } from './locale.js';
import { createElement, Trash } from 'lucide';

export const $ = selector => document.querySelector(selector);
export const api = window.studio;
export const dialog = $('dialog');
export const drawer = $('#drawer');
let host = dialog;
let body = host.querySelector('.body');
const themes = new Map();
// These come with the app and cannot be uninstalled.
const included = new Set([paper.id]);
let standard = paper;
let toastTimer;

export function notify(text) {
	const panel = dialog.open ? dialog : drawer.hidden ? null : drawer;
	if (panel) { panel.querySelector('.message').textContent = text; return; }
	$('#toast').textContent = text;
	$('#toast').hidden = false;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => $('#toast').hidden = true, 4600);
}
export function error(e) { notify((e.message ?? String(e)).replace(/^Error invoking remote method .*?Error: /, '')); }
function show(title, panel = dialog) {
	host = panel;
	body = host.querySelector('.body');
	host.querySelector('h2').textContent = title;
	body.replaceChildren();
	host.querySelector('.message').textContent = '';
	if (panel === dialog) { if (!dialog.open) dialog.showModal(); }
	else {
		closeDrawer();
		panel.hidden = false;
		panel.dataset.panel = title;
	}
	return body;
}
let onClose;
export function closeDrawer() {
	drawer.hidden = true;
	delete drawer.dataset.panel;
	onClose?.();
	onClose = undefined;
}
drawer.addEventListener('keydown', event => {
	if (event.key === 'Escape') { event.stopPropagation(); closeDrawer(); }
});
export function element(parent, tag, text = '') {
	const node = document.createElement(tag);
	node.textContent = text;
	parent.append(node);
	return node;
}
function button(parent, text, callback, style = '') {
	const btn = element(parent, 'button', text);
	btn.className = style;
	btn.onclick = async () => {
		btn.disabled = true;
		try { await callback(); } catch (e) { error(e); } finally { btn.disabled = false; }
	};
	return btn;
}
function field(hint, label, callback) {
	const row = element(body, 'div');
	row.className = 'row';
	const input = element(row, 'input');
	input.placeholder = hint;
	input.setAttribute('aria-label', hint);
	const btn = button(row, label, () => callback(input.value.trim()), 'primary');
	input.onkeydown = e => { if (e.key === 'Enter') btn.click(); };
	return input;
}
export function select(parent, label, choices, value) {
	const node = element(parent, 'select');
	node.setAttribute('aria-label', label);
	for (const choice of choices) element(node, 'option', choice.label).value = choice.value;
	node.value = value;
	return node;
}

const chosen = () => themes.get(localStorage.theme) || standard;
// The window background accepts six hexadecimal digits, without transparency.
const look = theme => {
	const { dark, background } = baseColors(theme);
	return { dark, background: background.length > 7 ? background.slice(0, 7) : background, colors: interfaceColors(theme) };
};
function tryTheme(theme) {
	applyTheme(theme);
	api.appearance(look(theme));
}
function chooseTheme(theme) {
	localStorage.theme = theme.id;
	applyTheme(theme);
	api.appearance(look(theme), theme);
}
// The first theme of the list is the app's default.
export function loadThemes(own, installed = []) {
	standard = own[0] ?? paper;
	for (const { id } of own) included.add(id);
	for (const theme of [standard, paper, ...own, ...installed]) themes.set(theme.id, theme);
	applyTheme(chosen());
	api.appearance({ ...look(chosen()), chosen: true });
}
export function receiveTheme(theme) {
	themes.set(theme.id, theme);
	applyTheme(theme);
}
let relist;
export function forgetThemes(ids) {
	for (const id of ids) themes.delete(id);
	relist?.();
}

// The app's own themes have translated names.
const themeName = ({ id, name }) => id.includes('/') ? name : t(name);

// Each card shows the same scene in the theme's own colors. Resting on a card,
// with the pointer or the keyboard, tries that theme on the whole window.
function themeCard(parent, theme, choose, origin) {
	const card = button(parent, '', () => choose(theme), 'theme-card');
	card.dataset.theme = theme.id;
	paintSample(element(card, 'div'), theme);
	const label = element(card, 'b', themeName(theme));
	if (origin) element(label, 'small', origin);
	card.title = themeName(theme);
	let timer;
	const start = () => { clearTimeout(timer); timer = setTimeout(() => tryTheme(theme), 70); };
	const stop = () => clearTimeout(timer);
	card.addEventListener('pointerenter', start);
	card.addEventListener('pointerleave', stop);
	card.addEventListener('focus', () => { if (card.matches(':focus-visible')) start(); });
	card.addEventListener('blur', stop);
	return card;
}
function markChosen() {
	for (const card of drawer.querySelectorAll('.theme-card')) card.classList.toggle('active', card.dataset.theme === chosen().id);
}

let store = false;
export function themePanel() {
	show(t('Temas de cores'), drawer);
	const tabs = element(body, 'nav');
	const input = element(body, 'input');
	const results = element(body, 'div');
	results.className = 'themes';
	let round = 0;
	let timer;
	let watcher;
	onClose = () => {
		round++;
		clearTimeout(timer);
		watcher?.disconnect();
		relist = undefined;
		tryTheme(chosen());
	};
	relist = () => { if (!store) installedList(); };
	results.addEventListener('pointerleave', () => setTimeout(() => {
		if (!drawer.hidden && !results.matches(':hover')) tryTheme(chosen());
	}, 90));
	results.addEventListener('focusout', event => {
		if (!results.contains(event.relatedTarget) && !results.matches(':hover')) tryTheme(chosen());
	});
	results.addEventListener('keydown', event => {
		const columns = getComputedStyle(results).gridTemplateColumns.split(' ').length;
		const step = { ArrowDown: columns, ArrowUp: -columns, ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		const cards = [...results.querySelectorAll('.theme-card')];
		const { activeElement: focused } = document;
		cards[cards.indexOf(focused.closest('.owned')?.firstChild ?? focused) + step]?.focus();
	});

	function choose(theme) {
		chooseTheme(theme);
		markChosen();
	}
	function installedList() {
		const query = input.value.trim().toLowerCase();
		const matches = [...themes.values()].filter(theme => themeName(theme).toLowerCase().includes(query));
		results.replaceChildren();
		for (const theme of matches) {
			if (included.has(theme.id)) { themeCard(results, theme, choose); continue; }
			const place = element(results, 'div');
			place.className = 'owned';
			themeCard(place, theme, choose);
			const remove = button(place, '', () => uninstall(theme), 'uninstall');
			remove.title = t('Desinstalar {0}', themeName(theme));
			remove.setAttribute('aria-label', remove.title);
			remove.append(createElement(Trash, { width: 14, height: 14, 'stroke-width': 1.7 }));
		}
		if (!matches.length) element(results, 'p', t('Nenhum tema instalado com esse nome.'));
		if (!query) button(results, t('Importar tema de um arquivo .vsix…'), async () => {
			const list = await api.importTheme();
			if (!list?.length) return;
			for (const theme of list) themes.set(theme.id, theme);
			choose(list[0]);
			installedList();
			markChosen();
		}, 'outlined');
		markChosen();
	}
	async function uninstall(theme) {
		const ids = await api.uninstallTheme(theme.id);
		if (!ids) return;
		forgetThemes(ids);
		if (ids.includes(localStorage.theme)) choose(standard); else tryTheme(chosen());
		// The list stays where it was, for whoever is removing several.
		input.focus({ preventScroll: true });
		notify(plural(ids.length, '{0} tema desinstalado.', '{0} temas desinstalados.'));
	}
	async function install(id, theme) {
		notify(t('Instalando {0}…', theme.name));
		const list = await api.installTheme(id);
		for (const item of list) themes.set(item.id, item);
		choose(themes.get(theme.id) || list[0]);
		notify(t('{0} instalado.', theme.name));
	}
	// The slot holds the place of a package until its colors arrive.
	async function fill(slot, item, all) {
		const { themes: variants, total } = await api.sampleTheme(item.id, item.version, all);
		if (!slot.isConnected) return;
		const cards = document.createElement('div');
		const origin = item.name + ' · ' + item.author;
		for (const theme of variants) themeCard(cards, theme, () => install(item.id, theme), origin);
		if (variants.length < total) button(cards, t('Ver as {0} variantes de {1}', total, item.name), async () => {
			const more = [...shown.slice(0, -1)];
			await fill(shown.at(-1), item, true);
			for (const card of more) card.remove();
		}, 'outlined more');
		const shown = [...cards.children];
		// Icon packs share the store's theme category. They have no colors to show.
		slot.replaceWith(...shown);
		markChosen();
	}
	async function storeList() {
		const id = ++round;
		watcher?.disconnect();
		results.replaceChildren();
		element(results, 'p', t('Buscando no Open VSX…'));
		let list;
		try { list = await api.searchThemes(input.value.trim()); }
		catch (e) { if (id === round) { results.replaceChildren(); error(e); } return; }
		if (id !== round) return;
		results.replaceChildren();
		notify('');
		if (!list.length) element(results, 'p', t('Nenhum tema encontrado.'));
		// Fetch colors only for the results that come near the visible area.
		const pending = new Map();
		watcher = new IntersectionObserver(entries => {
			for (const { target, isIntersecting } of entries) {
				if (!isIntersecting || !pending.has(target)) continue;
				const item = pending.get(target);
				pending.delete(target);
				watcher.unobserve(target);
				fill(target, item).catch(() => { target.textContent = t('Não foi possível carregar as cores de {0}.', item.name); });
			}
		}, { root: drawer, rootMargin: '500px' });
		for (const item of list) {
			const slot = element(results, 'p', item.name);
			slot.className = 'slot';
			pending.set(slot, item);
			watcher.observe(slot);
		}
	}
	function refresh() {
		round++;
		notify('');
		input.placeholder = t(store ? 'Buscar no Open VSX' : 'Buscar nos temas instalados');
		input.setAttribute('aria-label', input.placeholder);
		for (const tab of tabs.children) tab.classList.toggle('active', (tab.value === 'store') === store);
		if (store) storeList(); else { watcher?.disconnect(); installedList(); }
	}
	for (const [label, value] of [[t('Instalados'), ''], ['Open VSX', 'store']]) {
		const tab = element(tabs, 'button', label);
		tab.value = value;
		tab.onclick = () => { store = value === 'store'; refresh(); input.focus(); };
	}
	input.oninput = () => {
		if (!store) { installedList(); return; }
		clearTimeout(timer);
		timer = setTimeout(storeList, 350);
	};
	input.onkeydown = event => {
		if (event.key !== 'ArrowDown') return;
		event.preventDefault();
		results.querySelector('.theme-card')?.focus();
	};
	refresh();
	input.focus();
}

let { languageChoice } = api;
export const receiveLanguage = choice => { languageChoice = choice; };
export function optionsPanel(options) {
	show(t('Configurações'), drawer);
	const inputs = new Map();
	// Text still being typed must survive a change to another setting.
	const typing = new Set();
	const own = element(element(body, 'fieldset'), 'label');
	element(own, 'span', t('Idioma'));
	const language = select(own, t('Idioma'), [
		{ value: 'auto', label: t('Automático (idioma do sistema)') }, ...Object.entries(languages).map(([value, label]) => ({ value, label }))
	], languageChoice);
	language.onchange = () => api.setLanguage(language.value).catch(error);
	const change = (key, value) => api.options({ [key]: value }).catch(error);
	for (const { title, fields } of sections) {
		const group = element(body, 'fieldset');
		element(group, 'legend', t(title));
		for (const { key, label: text, type, values } of fields) {
			const label = t(text);
			const row = element(group, 'label');
			element(row, 'span', label);
			let input;
			if (values) {
				input = select(row, label, values.map(choice => ({ value: choice.value, label: t(choice.label) })), options[key]);
				input.onchange = () => change(key, input.value);
			} else {
				input = element(row, 'input');
				input.type = type === 'boolean' ? 'checkbox' : 'text';
				input.maxLength = 300;
				let timer;
				if (type === 'boolean') input.onchange = () => change(key, input.checked);
				else input.oninput = () => {
					clearTimeout(timer);
					typing.add(key);
					timer = setTimeout(() => { typing.delete(key); change(key, input.value); }, 250);
				};
			}
			input.dataset.key = key;
			inputs.set(key, input);
		}
	}
	button(body, t('Restaurar o padrão do Better Fountain'), () => api.options(null), 'outlined');
	const update = next => {
		for (const [key, input] of inputs) {
			if (input.type === 'checkbox') input.checked = next[key];
			else if (input !== document.activeElement && !typing.has(key)) input.value = next[key];
		}
	};
	update(options);
	drawer.updateOptions = update;
	body.querySelector('select').focus();
}

const colors = () => [
	[t('Somente asteriscos na margem'), ''], [t('Amarelo'), '255,252,82'], [t('Verde'), '117,255,82'], [t('Azul'), '82,194,255'], [t('Vermelho'), '252,101,96'],
	[t('Magenta'), '252,114,222'], [t('Ciano'), '122,250,250'], [t('Laranja'), '252,186,78'], [t('Marrom'), '181,140,101']
];
export async function highlightsPanel(characters, exportPdf) {
	const versions = await api.versions().catch(() => []);
	show(t('Exportar PDF com destaques'));
	element(body, 'b', t('Personagens'));
	const list = element(body, 'div');
	list.className = 'checks';
	for (const { name } of characters) {
		const label = element(list, 'label');
		const input = element(label, 'input');
		input.type = 'checkbox';
		input.value = name;
		label.append(name);
	}
	if (!characters.length) element(list, 'p', t('Nenhum personagem com falas.'));
	let since;
	let color;
	element(body, 'b', t('Alterações desde uma versão do Git'));
	if (versions.length) {
		since = select(body, t('Versão'), [
			{ label: t('Não destacar'), value: '' }, ...versions.map(({ hash, date, message }) => ({ value: hash, label: date + '  ' + message }))
		], '');
		color = select(body, t('Cor do destaque'), colors().map(([label, value]) => ({ label, value })), '');
	} else element(body, 'p', t('Registre uma versão no painel do Git para comparar.'));
	button(body, t('Exportar PDF…'), async () => {
		const done = await exportPdf({
			characters: [...list.querySelectorAll(':checked')].map(input => input.value),
			since: since?.value || undefined, color: color?.value ? color.value.split(',').map(Number) : undefined
		});
		if (done) dialog.close();
	}, 'primary');
}

export function helpPanel() {
	show(t('Guia do Fountain'));
	for (const [name, text] of [
		[t('Cabeçalho de cena'), t('INT. APARTAMENTO - DIA')],
		[t('Ação'), t('A porta se abre devagar.')],
		[t('Personagem e diálogo'), t('LIA\n(baixinho)\nTem alguém aí?')],
		[t('Transição'), t('> CORTA PARA PRETO.')],
		[t('Nota de escrita'), t('[[Rever a fala de Lia]]')],
		[t('Formatação'), t('*itálico*   **negrito**   ***negrito e itálico***\n_sublinhado_   \\*asterisco literal\\*')]
	]) {
		element(body, 'b', name);
		element(body, 'p', text).style.whiteSpace = 'pre-wrap';
	}
	element(body, 'p', shortcuts(t('Separe os blocos por uma linha em branco. Use Ctrl + Espaço para sugestões e ⌘⇧V para ver a prévia.')));
}

export async function gitPanel(save) {
	show(t('Git e GitHub'));
	const state = await api.git('status');
	const run = async (operation, value) => {
		notify(t('Aguarde…'));
		const result = await api.git(operation, value);
		if (operation === 'clone' && result?.opened) { dialog.close(); return; }
		await gitPanel(save);
		if (result && operation !== 'clone') notify(t('Concluído.'));
	};
	if (!state.saved) {
		element(body, 'p', t('Salve seu roteiro em uma pasta própria para começar o histórico de versões.'));
		button(body, t('Salvar roteiro…'), async () => { if (await save()) await gitPanel(save); }, 'outlined');
	} else if (!state.repo) {
		element(body, 'p', state.cwd);
		button(body, t('Criar repositório Git nesta pasta'), () => run('init'), 'outlined');
	} else {
		element(body, 'b', state.root + '  ·  ' + (state.branch || 'HEAD'));
		element(body, 'p', t(state.changed ? 'Há alterações salvas para registrar.' : 'Nenhuma alteração salva pendente.'));
		if (state.changed) field(t('Descreva esta versão'), t('Registrar versão'), value => run('commit', value));
		if (state.hasOrigin) {
			const row = element(body, 'div');
			row.className = 'row';
			button(row, t('Receber'), () => run('pull'));
			button(row, t('Enviar'), () => run('push'), 'primary');
			if (state.web) button(row, t('Ver no GitHub'), () => api.git('visit'));
		} else {
			field(t('autor/repositório ou URL SSH'), t('Conectar'), value => run('connect', value));
			button(body, t('Criar repositório no GitHub ↗'), () => api.git('create'), 'outlined');
		}
		if (state.history) {
			element(body, 'b', t('Histórico do roteiro'));
			element(body, 'p', state.history).style.whiteSpace = 'pre-wrap';
		}
	}
	element(body, 'b', t('Clonar do GitHub'));
	field(t('autor/repositório ou URL SSH'), t('Clonar…'), value => run('clone', value));
	element(body, 'p', t('O acesso usa as credenciais do Git ou a chave SSH configurada neste computador.'));
}
