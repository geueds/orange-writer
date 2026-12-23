const $ = selector => document.querySelector(selector);
const { mac, state, onState } = window.about;
document.documentElement.classList.toggle('thin', !mac);
const search = $('input');
let texts = {};
let groups = [];

const t = text => texts[text] ?? text;
// Names stay as they are. Only the words that join them are translated.
const credit = text => texts[text] ?? text.replaceAll(' e colaboradores', t(' e colaboradores')).replaceAll(' e ', t(' e '));
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function add(parent, tag, text) {
	const node = document.createElement(tag);
	if (text) node.textContent = text;
	parent.append(node);
	return node;
}
function link(parent, text, url) {
	const node = add(parent, 'a', text);
	node.href = url;
	node.target = '_blank';
	return node;
}

const main = 'Texto da licença';
function kind(file) {
	if (file.startsWith('LICENSES.chromium')) return 'Avisos do Chromium';
	if (/notice/i.test(file)) return 'Avisos de terceiros';
	if (file.includes('LICENSE-CODE')) return 'Licença do código';
	if (file === 'swc.txt') return 'Licença do repositório';
	if (file.includes('Brotli-Google')) return 'Aviso do Google';
	return main;
}

// The project's name leads to its page and its license to the full text. Any other notices come after the author.
function row({ name, url, license, note, texts: files }) {
	const item = document.createElement('article');
	add(link(item, '', url), 'strong', t(name));
	const text = files.find(file => kind(file) === main);
	if (text) link(item, credit(license), './sobre/licencas/' + text).title = t(main);
	else add(item, 'span', credit(license));
	const others = files.filter(file => file !== text);
	if (!note && !others.length) return item;
	const more = add(item, 'small');
	if (note) add(more, 'span', credit(note));
	for (const file of others) link(add(more, 'span'), t(kind(file)), './sobre/licencas/' + file);
	return item;
}

function list() {
	groups = [];
	$('#list').replaceChildren();
	for (const entry of window.creditos) {
		let group = groups.at(-1);
		if (group?.section !== entry.section) {
			group = { section: entry.section, title: add($('#list'), 'h3', t(entry.section)), rows: [] };
			groups.push(group);
		}
		const item = row(entry);
		$('#list').append(item);
		group.rows.push({ item, text: normalize([entry.name, entry.note, entry.license, item.textContent].join(' ')) });
	}
	filter();
}
function filter() {
	const query = normalize(search.value.trim());
	for (const { title, rows } of groups) {
		for (const { item, text } of rows) item.hidden = !text.includes(query);
		title.hidden = rows.every(({ item }) => item.hidden);
	}
	$('[role=status]').textContent = groups.every(({ title }) => title.hidden) ? t('Nenhum resultado. Tente outro termo.') : '';
}

function show(credits) {
	$('main').hidden = credits;
	$('section').hidden = !credits;
	if (credits) search.focus();
	else $('#open').focus({ focusVisible: false });
}

function draw({ lang, look, version, texts: translated }) {
	const root = document.documentElement;
	root.style.colorScheme = look.dark ? 'dark' : 'light';
	for (const [name, color] of Object.entries(look.colors)) root.style.setProperty('--' + name, color);
	$('main p').textContent = version;
	if (root.lang !== lang) {
		root.lang = lang;
		texts = translated;
		$('#open').textContent = $('h2').textContent = t('Créditos e licenças');
		$('#back').title = t('Voltar');
		$('#back').setAttribute('aria-label', t('Voltar'));
		search.placeholder = t('Buscar por projeto, autor ou licença');
		search.setAttribute('aria-label', search.placeholder);
		list();
	}
	document.body.hidden = false;
}

$('#open').onclick = () => show(true);
$('#back').onclick = () => show(false);
search.oninput = () => { filter(); $('#list').scrollTop = 0; };
// Escape undoes one step at a time: the search, the credits, the window.
addEventListener('keydown', event => {
	if (event.key !== 'Escape' || event.isComposing) return;
	event.preventDefault();
	if ($('section').hidden) window.close();
	else if (search.value) { search.value = ''; filter(); }
	else show(false);
});
onState(draw);
state().then(draw);
