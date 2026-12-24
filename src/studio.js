import { translatePage } from './locale.js';
import { editor, resetSearch } from './editor.js';
import { initializeGrammar, applyTheme, paper } from './language.js';
import { liveMargins } from './margins.js';
import { pagePreview } from './preview.js';
import {
	$, api, dialog, drawer, element, select, error, notify, closeDrawer, themePanel, optionsPanel, highlightsPanel, gitPanel, helpPanel, loadThemes, receiveTheme, forgetThemes, receiveLanguage
} from './panels.js';
import { tabBar } from './tabs.js';
import { menuBar } from './menubar.js';
import { setLanguage, language, plural, t } from './i18n.cjs';
import { genders, shares } from './genders.cjs';
import { resizable } from './resize.js';
import { takeHistory, restoreHistory } from './history.js';
import { createElement, PanelLeft, Save, Palette, Maximize, BookOpen, Download, FilePlus, FolderOpen, CircleHelp, GitBranch, Settings, X } from 'lucide';

const icons = { PanelLeft, Save, Palette, Maximize, BookOpen, Download, FilePlus, FolderOpen, CircleHelp, GitBranch, Settings, X };
for (const btn of document.querySelectorAll('[data-icon]')) {
	btn.prepend(createElement(icons[btn.dataset.icon], {width:16,height:16,'stroke-width':1.7}));
}
document.documentElement.classList.toggle('thin', !api.mac);
applyTheme(paper);
resizable();
// The larger fonts load only for a script in Korean, Japanese or Chinese. The last two
// share many characters, so the language of the script decides which comes first.
const wideFonts = {
	ko: ['Naemkung Typewriter', 'BIZ UDMincho', 'LXGW WenKai Mono'], ja: ['Naemkung Typewriter', 'BIZ UDMincho', 'LXGW WenKai Mono'],
	'zh-CN': ['Naemkung Typewriter', 'LXGW WenKai Mono', 'BIZ UDMincho']
};
const scriptFont = id => ['Courier Prime Sans', 'Courier Prime', ...wideFonts[id] ?? []].map(name => `"${name}"`).join(', ') + ', monospace';
let fontFamily = scriptFont(language());
function useFont(id = language()) {
	const next = scriptFont(id);
	document.documentElement.style.setProperty('--script', next);
	if (next !== fontFamily) ed.updateOptions({ fontFamily: fontFamily = next });
}
const ed = editor.create($('#editor'), {
	model:null, theme:'studio', automaticLayout:true, lineNumbers:'off',
	minimap:{enabled:false}, fontFamily, fontSize:18, lineHeight:28,
	padding:{top:55,bottom:80}, wordWrap:'on', scrollBeyondLastLine:false, glyphMargin:false,
	folding:false, lineDecorationsWidth:0, renderLineHighlight:'none', contextmenu:false, renderWhitespace:'none',
	guides:{indentation:false}, bracketPairColorization:{enabled:false}, matchBrackets:'never', quickSuggestions:false,
	overviewRulerLanes:0, scrollbar:{verticalScrollbarSize:6}, ariaLabel:t('Roteiro Fountain')
});
useFont();
const margins = liveMargins(ed, $('#margins'));
// Monaco normally steps over the second star in an empty pair. In Fountain,
// the second and third stars expand that pair to bold and bold italic.
ed.onKeyDown(event => {
	const { key, isComposing, metaKey, ctrlKey, altKey } = event.browserEvent;
	if ((key !== '*' && key !== '_') || isComposing || metaKey || ctrlKey || altKey) return;
	const [selection, other] = ed.getSelections();
	if (other || !selection.isEmpty()) return;
	const { lineNumber, column } = ed.getPosition();
	const line = ed.getModel().getLineContent(lineNumber);
	const before = line.slice(0, column - 1);
	const after = line.slice(column - 1);
	const opening = key === '*' && before.match(/(?:^|[\s(_>“"'])(\*{1,2})$/)?.[1];
	const expand = opening && after.startsWith(opening) && after[opening.length] !== '*';
	const literal = before.endsWith('\\');
	if (!literal && !after.startsWith(key)) return;
	event.preventDefault();
	if (literal || expand) {
		ed.executeEdits('fountain', [{ range: selection, text: literal ? key : '**' }]);
	}
	ed.setPosition({ lineNumber, column: column + 1 });
});
// Enter just before the closing parenthesis leaves the parenthetical, as in Better Fountain.
ed.onKeyDown(event => {
	const { key, isComposing, shiftKey, metaKey, ctrlKey, altKey } = event.browserEvent;
	if (key !== 'Enter' || isComposing || shiftKey || metaKey || ctrlKey || altKey) return;
	if (!options['fountain.general.parentheticalNewLineHelper'] || !ed.getSelection().isEmpty()) return;
	const { lineNumber, column } = ed.getPosition();
	const line = ed.getModel().getLineContent(lineNumber);
	if (column === line.length && /^\s*(\(.*\)|@.*\(.*\)|[^\p{Ll}]*\p{Lu}[^\p{Ll}]*\(.*\))$/u.test(line)) {
		ed.setPosition({ lineNumber, column: column + 1 });
	}
});
// Every tab is a text model in this same editor, with its own undo history and place on the page.
const docs = new Map();
let doc, section = 'scenes', info, timer, revision = 0, options = {}, loading = false;
const dirty = item => item.model.getValue() !== item.clean;
function cursor() {
	if (!doc) return;
	const {lineNumber,column} = ed.getPosition();
	$('#cursor').textContent = t('Ln {0}   Col {1}', lineNumber, column);
	const active = info?.scenes.findLastIndex(scene => scene.line < lineNumber);
	[...$('#outline').children].forEach((b,i) => b.classList.toggle('active', section === 'scenes' && i === active));
}
function jump(line) {
	ed.setPosition({lineNumber:line+1,column:1});
	ed.revealLineInCenterIfOutsideViewport(line+1);
	ed.focus();
}
function outline() {
	const list = $('#outline');
	list.replaceChildren();
	if (!info?.[section].length) {
		element(list, 'p', t({scenes:'Comece uma cena com INT. ou EXT. para vê-la aqui.',characters:'Os personagens aparecem aqui quando têm falas.',locations:'Os locais aparecem nos cabeçalhos de cena.'}[section]));
		return;
	}
	if (section === 'characters') {
		genderSummary(list);
		element(list, 'p', t('Tempo de tela: cenas em que o personagem fala ou é citado na ação.'));
	}
	info[section].forEach(item => {
		const person = section === 'characters' && element(list, 'div');
		const b = element(person || list,'button');
		const lines = item.lines?.length;
		if (section === 'characters') {
			b.className = 'character';
			const name = element(b,'span', item.name);
			element(name,'strong', item.screenPercent + '%');
			const bar = element(b,'i');
			bar.style.setProperty('--screen', item.screenPercent + '%');
			bar.style.setProperty('--speech', Math.min(item.speechPercent, item.screenPercent) + '%');
			element(b,'small', t('Tela {0} · Fala {1} ({2}%)', clock(item.screen), clock(item.speech), item.speechPercent));
			element(b,'small', plural(lines, '{0} fala', '{0} falas') + ' · ' + plural(item.scenes, '{0} cena', '{0} cenas'));
			genderChoice(person, item.name);
		} else {
			element(b,'em',section === 'scenes' ? String(item.scene).padStart(2,'0') : String(lines));
			const text = (item.text || item.name).replace(/\*+|_/g,'');
			const parts = item.text && text.match(/^(INT\.?\/EXT|INT|EXT|EST|I\/E)\.?\s+(.+?)(?:\s+[-–—]\s+(.+))?$/i);
			const name = element(b,'span', parts ? parts[2] : text);
			if (parts) element(name,'small',[parts[1],parts[3]].filter(Boolean).join(' · '));
		}
		b.onclick = () => jump(item.line ?? item.lines.find(n => n >= ed.getPosition().lineNumber) ?? item.lines[0]);
	});
	cursor();
}
const genderNames = () => ({ woman: t('Feminino'), man: t('Masculino'), nonbinary: t('Não binário'), '': t('Não definido') });
function genderSummary(list) {
	const box = element(list, 'section');
	box.className = 'genders';
	const names = genderNames();
	const groups = shares(info.characters, info.genders ?? {}).filter(({ count }) => count);
	element(box, 'b', t('Gênero'));
	for (const [key, label] of [['characters', t('Personagens')], ['speech', t('Tempo de fala')]]) {
		element(box, 'small', label);
		const bar = element(box, 'i');
		const legend = element(box, 'div');
		for (const group of groups) {
			const part = element(bar, 'span');
			part.dataset.gender = group.gender;
			part.style.flexGrow = group[key];
			const text = element(legend, 'span', names[group.gender] + ' ' + Math.round(group[key]) + '%');
			text.dataset.gender = group.gender;
		}
	}
	if (groups[0].gender === '') element(box, 'p', t('Escolha o gênero de cada personagem na lista abaixo.'));
}
function genderChoice(parent, name) {
	parent.className = 'person';
	const chosen = info.genders?.[name] ?? '';
	const names = genderNames();
	const node = select(parent, t('Gênero de {0}', name), ['', ...genders].map(value => ({ value, label: names[value] })), chosen);
	node.dataset.gender = chosen;
	node.dataset.name = name;
	node.onchange = async () => {
		const item = doc;
		try {
			const result = await api.setGender(item.id, name, node.value);
			if (item.info) item.info.genders = result;
			if (item !== doc || section !== 'characters') return;
			outline();
			[...document.querySelectorAll('.person select')].find(other => other.dataset.name === name)?.focus();
		} catch (e) { error(e); }
	};
}
const clock = seconds => Math.floor(Math.round(seconds) / 60) + ':' + String(Math.round(seconds) % 60).padStart(2,'0');
const preview = pagePreview(ed, jump);
function configure(next) {
	options = next;
	margins.setPaper(options['fountain.pdf.printProfile']);
	drawer.updateOptions?.(options);
	preview.configure(options).catch(error);
}
function changed() {
	if (loading) return;
	$('#hint').hidden = !!ed.getValue();
	$('#dirty').hidden = !dirty(doc);
	api.dirty(doc.id, dirty(doc));
	analyze(55);
}
function analyze(delay) {
	const id = ++revision;
	const item = doc;
	clearTimeout(timer);
	timer = setTimeout(async () => {
		try {
			const result = await api.analyze(item.id, ed.getValue(1), ed.getPosition().lineNumber - 1);
			if (id !== revision) return;
			describe(result);
			await preview.draw();
		} catch(e) { error(e); }
	},delay);
}
const stale = item => item.known !== item.model.getVersionId();
async function catchUp(item) {
	const version = item.model.getVersionId();
	const result = await api.analyze(item.id, item.model.getValue(1), 0).catch(() => undefined);
	if (result && item !== doc && !item.model.isDisposed() && item.model.getVersionId() === version) Object.assign(item, { info: result, known: version });
}
function describe(result) {
	info = doc.info = result;
	doc.known = doc.model.getVersionId();
	margins.update(info);
	summary();
}
// Chinese and Japanese do not separate words, so each of their characters counts as one.
const ideograms = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}';
const word = new RegExp('[' + ideograms + ']|[^\\s' + ideograms + ']+', 'gu');
function summary() {
	const count = ed.getValue().match(word)?.length ?? 0;
	$('#stats').textContent = [
		plural(count, '{0} palavra', '{0} palavras'), plural(info.scenes.length, '{0} cena', '{0} cenas'),
		t('{0}min {1}s', Math.floor(info.seconds/60), info.seconds%60)
	].join('   ·   ');
	useFont(info.language);
	outline();
}
function changeLanguage({ id, choice }) {
	setLanguage(id);
	receiveLanguage(choice);
	translatePage();
	resetSearch(ed);
	ed.updateOptions({ ariaLabel: t('Roteiro Fountain') });
	if (doc) { cursor(); summary(); }
	if (!drawer.hidden) {
		if (drawer.dataset.action === 'themes') themePanel(); else optionsPanel(options);
	}
}
// A screenplay arrives new, reloaded from the disk, or from another window.
function receive({ id, text, info: known, clean, view, history = [] }) {
	let item = docs.get(id);
	if (!item) docs.set(id, item = { id, model: editor.createModel('', 'fountain') });
	loading = true;
	item.model.setValue(text);
	loading = false;
	restoreHistory(item.model, history);
	Object.assign(item, { clean: clean ?? item.model.getValue(), info: known, known: item.model.getVersionId(), view });
	if (item === doc) { ed.setScrollTop(0); present(); }
}
function present() {
	describe(doc.info);
	if (doc.view) ed.restoreViewState(doc.view);
	$('#hint').hidden = !!ed.getValue();
	$('#dirty').hidden = !dirty(doc);
	api.dirty(doc.id, dirty(doc));
	cursor();
	preview.change().catch(error);
	if (drawer.hidden) ed.focus();
}
function arrange({ active, list }) {
	const next = docs.get(active);
	if (next && next !== doc) {
		if (doc) {
			doc.view = ed.saveViewState();
			// Text typed just before the change still has to be analyzed.
			if (docs.has(doc.id) && stale(doc)) catchUp(doc);
		}
		if (dialog.open) dialog.close();
		doc = next;
		revision++;
		clearTimeout(timer);
		ed.setModel(doc.model);
		const pending = stale(doc);
		present();
		if (pending) analyze(0);
	}
	for (const [id, item] of docs) {
		if (list.some(tab => tab.id === id)) continue;
		docs.delete(id);
		item.model.dispose();
	}
}
async function save(asCopy = false) {
	const item = doc;
	if (options['fountain.general.numberScenesOnSave']) await numberScenes(true);
	const text = item.model.getValue();
	if (!await api.save(item.id, text, asCopy)) return false;
	item.clean = text;
	if (item === doc) changed(); else if (docs.has(item.id)) api.dirty(item.id, dirty(item));
	return !dirty(item);
}
async function numberScenes(overwrite) {
	const { model } = doc;
	const before = model.getValue();
	const text = await api.numberScenes(before,overwrite);
	if (model !== doc.model || before !== model.getValue() || text === before) return;
	const position = ed.getPosition();
	ed.pushUndoStop();
	ed.executeEdits('studio',[{range:model.getFullModelRange(),text}]);
	ed.pushUndoStop();
	ed.setPosition(position);
}
async function closeDocument() {
	const item = doc;
	if (dirty(item)) {
		const answer = await api.confirmDiscard(item.id);
		if (answer !== 'discard' && !(answer === 'save' && item === doc && await save())) return;
	}
	api.dirty(item.id, false);
	api.close(item.id);
}
async function action(key) {
	try {
		if (dialog.open) dialog.close();
		switch(key) {
			case 'new': await api.newScript(); break;
			case 'open': await api.open(); break;
			case 'close': await closeDocument(); break;
			case 'save': case 'saveAs': await save(key === 'saveAs'); break;
			case 'pdf': await api.pdf(doc.id, ed.getValue()); break;
			case 'html': await api.html(doc.id, ed.getValue()); break;
			case 'highlights': await highlightsPanel(info?.characters ?? [], choices => api.pdf(doc.id, ed.getValue(), choices)); break;
			case 'sidebar': if (!drawer.hidden) { closeDrawer(); break; } $('aside').hidden = !$('aside').hidden; break;
			case 'margins': $('#margins').click(); break;
			case 'focus': document.body.classList.toggle('focus'); ed.focus(); break;
			case 'preview':
				$('#preview').setAttribute('aria-pressed', $('#pages').hidden);
				await preview.toggle(); break;
			case 'characters':
				closeDrawer();
				$('aside').hidden = false;
				$('[data-section=characters]').click(); break;
			case 'help': helpPanel(); break;
			case 'themes': case 'options': {
				const opened = drawer.dataset.action === key && !drawer.hidden;
				closeDrawer();
				if (opened) { ed.focus(); break; }
				if (key === 'themes') themePanel(); else optionsPanel(options);
				drawer.dataset.action = key; break;
			}
			case 'git': await gitPanel(save); break;
			case 'find': case 'replace': ed.focus(); ed.trigger('studio', key === 'find' ? 'actions.find' : 'editor.action.startFindReplaceAction'); break;
			case 'number': case 'renumber': await numberScenes(key === 'renumber'); break;
		}
	} catch(e) { error(e); }
}
for (const b of document.querySelectorAll('[data-action]')) b.onclick = () => action(b.dataset.action);
for (const b of document.querySelectorAll('[data-section]')) b.onclick = () => {
	$('aside nav .active').classList.remove('active'); b.classList.add('active');
	section = b.dataset.section; outline();
};
dialog.querySelector('.dialogtop button').onclick = () => dialog.close();
drawer.querySelector('.dialogtop button').onclick = () => { closeDrawer(); ed.focus(); };
dialog.onclose = () => ed.focus();
ed.onDidChangeModelContent(changed);
ed.onDidChangeCursorPosition(cursor);
const drawTabs = tabBar($('#tabs'), api);
api.onTabs(state => { arrange(state); drawTabs(state); });
api.onDocument(receive);
api.onHandover(id => {
	const item = docs.get(id);
	if (item) api.handover(id, { text: item.model.getValue(), clean: item.clean, info: item.info, view: item === doc ? ed.saveViewState() : item.view, history: takeHistory(item.model) });
});
api.onAction(action);
// The menus of this window. What they do to the text happens here, and the rest in the main process.
const drawMenus = menuBar(({ id, role }) => {
	const command = { undo: 'undo', redo: 'redo', selectall: 'editor.action.selectAll' }[role];
	if (command && ed.hasTextFocus()) ed.trigger('menu', command); else api.menu(id);
});
api.onMenus(drawMenus);
// Outside macOS the page would paste with this shortcut before the menus could see it.
if (!api.mac) addEventListener('keydown', event => {
	if (event.keyCode !== 86 || !event.ctrlKey || !event.shiftKey || event.altKey) return;
	event.preventDefault();
	event.stopPropagation();
	if (!event.repeat) action('preview');
}, true);
api.onOptions(configure);
api.onTheme(receiveTheme);
api.onUninstalled(forgetThemes);
api.onLanguage(changeLanguage);
api.onError(notify);
// Reload Monaco’s measurements once all four bundled styles are ready.
Promise.all(['400','700','italic 400','italic 700'].map(style =>
	document.fonts.load(style + ' 18px "Courier Prime Sans"')
)).then(() => editor.remeasureFonts(), () => editor.remeasureFonts());
// The other fonts load the first time a script needs them.
document.fonts.addEventListener('loadingdone', () => editor.remeasureFonts());
api.start().then(async data => {
	configure(data.options);
	if (data.menus) drawMenus(data.menus);
	await initializeGrammar();
	loadThemes(data.themes, data.installed);
	api.ready();
}).catch(error);
