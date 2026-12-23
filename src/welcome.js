const $ = selector => document.querySelector(selector);
const { mac, run, onState } = window.welcome;
document.documentElement.classList.toggle('thin', !mac);
let current;

function add(parent, tag, text) {
	const node = document.createElement(tag);
	if (text) node.textContent = text;
	parent.append(node);
	return node;
}

// Today and the days just before it have names. Older dates are written in full.
function when(opened, lang) {
	const midnight = time => new Date(time).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(Date.now()) - midnight(opened)) / 864e5);
	return days >= 0 && days < 7
		? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-days, 'day')
		: new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(opened);
}

function draw(state) {
	const focused = document.activeElement?.closest('li')?.dataset.file;
	const place = [...document.querySelectorAll('li')].findIndex(item => item.dataset.file === focused);
	current = state;
	const { lang, texts, look, recent } = state;
	document.documentElement.lang = lang;
	document.documentElement.style.colorScheme = look.dark ? 'dark' : 'light';
	for (const [name, color] of Object.entries(look.colors)) document.documentElement.style.setProperty('--' + name, color);
	document.title = texts.title;
	// The name of the app stays on one line.
	$('h1').textContent = texts.title.replace('Orange Writer', name => name.replaceAll(' ', '\u00A0'));
	for (const button of document.querySelectorAll('.actions button')) button.textContent = texts[button.dataset.action];
	$('label span').textContent = texts.atStart;
	$('label input').checked = state.atStart;
	$('h2').textContent = texts.recent;
	$('p').textContent = texts.empty;
	$('p').hidden = recent.length > 0;
	$('ul').replaceChildren(...recent.map(({ file, name, title, folder, opened }) => {
		const item = document.createElement('li');
		item.dataset.file = file;
		const open = add(item, 'button');
		open.title = file;
		add(open, 'strong', name);
		add(open, 'time', when(opened, lang));
		const place = add(open, 'small');
		if (title) add(place, 'span', title);
		// A long path is cut at its start, because the last folders say the most.
		add(add(place, 'span'), 'bdi', folder);
		open.onclick = () => run('recent', file);
		const forget = add(item, 'button', '×');
		forget.className = 'forget';
		forget.title = texts.forget;
		forget.setAttribute('aria-label', texts.forget + ': ' + name);
		forget.onclick = () => run('forget', file);
		return item;
	}));
	const items = [...document.querySelectorAll('li')];
	if (place >= 0) (items.find(item => item.dataset.file === focused) ?? items[Math.min(place, items.length - 1)])?.firstChild.focus();
	document.body.hidden = false;
}

for (const button of document.querySelectorAll('.actions button')) button.onclick = () => run(button.dataset.action);
$('label input').onchange = event => run('atStart', event.target.checked);
addEventListener('keydown', event => {
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	const items = [...document.querySelectorAll('li')];
	if (!step || !items.length) return;
	event.preventDefault();
	const index = items.indexOf(document.activeElement?.closest('li'));
	items[index < 0 ? (step > 0 ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, index + step))].firstChild.focus();
});
// The dates change name at midnight, even if the window stays open.
addEventListener('focus', () => { if (current) draw(current); });
onState(draw);
run('state').then(draw);
