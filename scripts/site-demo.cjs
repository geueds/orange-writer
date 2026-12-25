// Takes the interface shown on the site from the app itself: its markup, styles, theme colors
// and printed page. Only the result is saved. The editor and the engine stay out of the site.
process.chdir(require('node:path').resolve(__dirname, '..'));
const { app, BrowserWindow, ipcMain } = require('electron');
const { cpSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { basename, resolve } = require('node:path');
const { transform } = require('esbuild');
const { zipSync } = require('fflate');
const engine = require('../dist/engine/better.cjs');
const { print_profiles } = require('../.build/extension/out/pdf/print');
const { languages } = require('../src/i18n.cjs');
const { defaults } = require('../src/options.cjs');
const { extractThemes, install } = require('../src/themes.cjs');
const store = require('./site-temas.json');
const { translate } = require('./site-pages.cjs');

const out = 'docs/demo/';
// Every example on the site comes from this screenplay, always in the original English.
const source = 'sopranos/The Sopranos - Pilot.fountain';
const whole = readFileSync(source, 'utf8');
const [excerpt, rest] = whole.split('INT. SOPRANO HOUSE - KITCHEN - DAY\n');
if (!rest) throw new Error('O trecho do exemplo mudou em ' + source);
const text = excerpt.trimEnd();
const rows = text.split('\n');
// To get its colors, the editor also receives what the site shows outside the window. First, the parenthetical
// of the Live Margins, which the excerpt does not have. Then, for each theme from Open VSX, the start of a scene.
const typed = [...rows, '', 'KIDS', '(bored, humoring)', 'Nice, dad.'];
const parenthetical = rows.length + 2;
const { scenes } = engine.analyze(whole);
const openings = store.map(({ tema, cena, linhas }) => {
	const { line } = scenes[cena - 1];
	const start = typed.push('');
	return { tema, start, end: typed.push(...whole.split('\n').slice(line, line + linhas)) };
});
// The menus that src/main.cjs gives to the window on Windows and Linux. On macOS they are at the top of the screen.
const menus = ['Arquivo', 'Editar', 'Roteiro', 'Visualizar', 'Janela'];
const longest = Math.max(...typed.map(row => row.length));
const info = engine.analyze(text);
const wait = ms => new Promise(done => setTimeout(done, ms));
const json = value => Buffer.from(JSON.stringify(value));
const escape = value => value.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function replace(source, before, after) {
	const result = source.replaceAll(before, after);
	if (result === source) throw new Error('A interface mudou. Não encontrei: ' + before);
	return result;
}

// VS Code's themes are loose files. As a package, they go through the same reader as any other.
const loose = ['2026-dark', 'dark_modern', 'dark_plus', 'dark_vs'];
const [dark] = extractThemes(zipSync({
	'extension/package.json': json({ publisher: 'vscode', name: 'themes', contributes: { themes: [{ label: 'Dark 2026', uiTheme: 'vs-dark', path: './2026-dark.json' }] } }),
	...Object.fromEntries(loose.map(name => ['extension/' + name + '.json', readFileSync('dist/themes/' + name + '.json')]))
}));
const [juice] = extractThemes(readFileSync('dist/themes/orange-juice.vsix'));

// The samples of scripts/site-temas.json come from Open VSX, just as when someone installs them in the app.
const storeThemes = () => Promise.all(store.map(async ({ tema, id, nome }) => {
	const theme = (await install(id)).find(({ name }) => name === nome);
	if (!theme) throw new Error('O pacote ' + id + ' não tem mais o tema ' + nome);
	return [tema, theme];
}));

app.setPath('userData', resolve('.build/site-demo'));
app.dock?.hide();
setTimeout(() => { console.error('O app não respondeu.'); app.exit(1); }, 120000).unref();
// The windows close one after the other while the next language is still to come.
app.on('window-all-closed', () => {});
ipcMain.handle('start', () => ({ themes: [juice, dark], options: defaults }));
ipcMain.handle('analyze', () => info);
ipcMain.handle('pages', () => engine.pages(text));

// These functions run inside the app's window.
const inside = {
	section(name, lines) {
		document.querySelector(`[data-section=${name}]`).click();
		const list = document.querySelector('#outline').cloneNode(true);
		// Choosing a gender changes the screenplay's data, so it is only in the app.
		for (const node of list.querySelectorAll('.genders, .person select')) node.remove();
		list.querySelectorAll('button').forEach((node, i) => { node.dataset.line = lines[i]; });
		return list.innerHTML;
	},
	parts() {
		const html = selector => document.querySelector(selector).outerHTML;
		return { header: html('header'), side: html('.sidehead') + html('aside nav'), guide: html('.guide'), footer: html('footer') };
	},
	menus() {
		return document.querySelector('#menubar').outerHTML;
	},
	pages() {
		const node = document.querySelector('#pages');
		return { classes: node.className, style: node.getAttribute('style'), html: node.innerHTML };
	},
	look() {
		const { style } = document.documentElement;
		const names = ['paper', 'ink', 'rail', 'accent', 'button', 'on', 'script'];
		return {
			scheme: style.colorScheme,
			colors: names.map(name => [name, style.getPropertyValue('--' + name)]),
			// The color and the style of each letter, line by line.
			lines: [...document.querySelectorAll('.view-line')].sort((a, b) => a.offsetTop - b.offsetTop).map(line =>
				[...line.querySelectorAll('[class^=mtk]')].flatMap(span => {
					const { color } = getComputedStyle(span);
					const style = ['b', 'i', 'u'].filter(name => span.classList.contains('mtk' + name)).join(' ');
					return Array.from(span.textContent.replaceAll('\u00a0', ' '), letter => [letter, color, style]);
				}))
		};
	}
};

async function capture(language, colors) {
	const window = new BrowserWindow({ show: false, enableLargerThanScreen: true, width: 1700, height: 28 * typed.length + 400, webPreferences: {
		offscreen: true, partition: 'demo-' + language, additionalArguments: ['--language=' + language], preload: resolve('dist/preload.cjs'),
		contextIsolation: true, sandbox: true, backgroundThrottling: false
	} });
	const page = window.webContents;
	const run = (name, ...args) => page.executeJavaScript(`(${inside[name].toString().replace(/^\w+/, 'function')})(...${JSON.stringify(args)})`);
	const ready = new Promise(done => ipcMain.once('studio-ready', done));
	await window.loadFile(resolve('dist/index.html'));
	await ready;
	page.send('document', { id: 1, text, info });
	page.send('tabs', { active: 1, list: [{ id: 1, name: basename(source), dirty: false }] });
	await wait(700);
	const sections = {
		characters: await run('section', 'characters', info.characters.map(item => item.lines[0])),
		locations: await run('section', 'locations', info.locations.map(item => item.lines[0])),
		scenes: await run('section', 'scenes', info.scenes.map(item => item.line))
	};
	const parts = await run('parts');
	page.send('action', 'preview');
	await wait(500);
	const pages = await run('pages');
	page.send('menus', ['Orange Writer', ...menus.map(name => translate(language, name))].map(label => ({ label, items: [] })));
	await wait(200);
	parts.menus = replace(await run('menus'), './icone.png', 'assets/icone.png');
	if (!colors) {
		window.destroy();
		return { sections, parts, pages };
	}
	page.send('action', 'preview');
	// One row for each line of the screenplay. The site wraps them again with CSS.
	page.send('action', 'margins');
	page.send('document', { id: 1, text: typed.join('\n'), info });
	await page.insertCSS(`#editor{width:${12 * longest + 100}px!important}`);
	const looks = {};
	for (const [name, theme] of [['orange-juice', juice], ['papel', undefined], ['dark-2026', dark], ...await storeThemes()]) {
		if (theme) page.send('theme', theme);
		else {
			page.send('action', 'themes');
			await wait(300);
			await page.executeJavaScript(`document.querySelector('.theme-card[data-theme=paper]').click()`);
			page.send('action', 'themes');
		}
		await wait(500);
		looks[name] = await run('look');
	}
	window.destroy();
	return { sections, parts, pages, looks };
}

// Letters with the same colors in every theme share one class.
function screenplay(looks) {
	const names = Object.keys(looks);
	const classes = new Map();
	const types = new Map(engine.analyze(typed.join('\n')).margins.map(({ line, type }) => [line, type]));
	const lines = typed.map((line, row) => {
		const letters = names.map(name => looks[name].lines[row] ?? []);
		for (const list of letters) {
			if (list.map(([letter]) => letter).join('') !== line) throw new Error('Linha ' + (row + 1) + ' diferente no editor: ' + line);
		}
		let content = '';
		let last;
		Array.from(line).forEach((letter, i) => {
			const key = letters.map(list => list[i][1]).join('|');
			if (!classes.has(key)) classes.set(key, 't' + classes.size);
			const name = [classes.get(key), letters[0][i][2]].filter(Boolean).join(' ');
			if (name !== last) content += (last ? '</span>' : '') + `<span class="${name}">`;
			content += escape(letter);
			last = name;
		});
		const type = types.get(row);
		return [`<div${type ? ` class="${type}"` : ''}`, `>${content}${last ? '</span>' : ''}</div>`];
	});
	const html = lines.slice(0, rows.length).map(([start, end], row) => `${start} data-line="${row}"${end}`).join('');
	const starts = Object.fromEntries(openings.map(({ tema, start, end }) => [tema, lines.slice(start, end).flat().join('')]));
	const css = names.map((name, i) => {
		const host = i ? `:host([data-tema=${name}])` : ':host';
		const tokens = [...classes].map(([key, id]) => [id, key.split('|')[i]]);
		const [[letter, color] = []] = looks[name].lines[parenthetical] ?? [];
		if (letter !== '(') throw new Error('A rubrica não apareceu no editor com o tema ' + name);
		tokens.push(['rubrica', color]);
		return `${host}{color-scheme:${looks[name].scheme};${[...looks[name].colors, ...tokens].map(([key, value]) => `--${key}:${value}`).join(';')}}`;
	}).join('\n') + '\n' + [...classes.values(), 'rubrica'].map(id => `.${id}{color:var(--${id})}`).join('');
	return { html, css, starts };
}

// The same measures as Live Margins, as parts of the column.
function margins() {
	const { action, font_width: letter, ...profile } = print_profiles[defaults['fountain.pdf.printProfile']];
	return ['character', 'parenthetical', 'dialogue'].map(type => {
		const left = (profile[type].feed - action.feed) / letter;
		const percent = columns => +(100 * columns / action.max).toFixed(3) + '%';
		return `.live-margins .roteiro .${type}{margin-left:${percent(Math.round(left))};margin-right:${percent(Math.max(0, action.max - Math.round(left + profile[type].max)))}}`;
	}).join('\n') + `\n.live-margins .roteiro .transition{text-align:right}.live-margins .roteiro .centered{text-align:center}.roteiro .b{font-weight:700}.roteiro .i{font-style:italic}.roteiro .u{text-decoration:underline}\n.app{--measure:${action.max}}`;
}

app.whenReady().then(async () => {
	const { looks, ...portuguese } = await capture('pt-BR', true);
	const script = screenplay(looks);
	let css = readFileSync('dist/studio.css', 'utf8').replace(/@font-face\{[^}]*\}/g, '') + readFileSync('dist/pages.css', 'utf8');
	css = replace(replace(css, ':root', ':host'), '100vh', '100%');
	// What the app only does outside macOS depends on the visitor's system, which docs/aparelho.js finds out.
	css = replace(replace(css, '.thin *', ':host([data-sistema]) *'), '.menus header', ':host([data-sistema]) header').replace(/(?<![\w.-])body(?=[\s{.])/g, '.app');
	const { code } = await transform(css + script.css + margins(), { loader: 'css', minify: true, target: ['chrome111', 'safari16.2', 'firefox113'] });
	mkdirSync(out, { recursive: true });
	writeFileSync(out + 'app.css', '/* Gerado por scripts/site-demo.cjs a partir dos estilos do app. */\n' + code);
	cpSync('dist/noisetexture.png', out + 'noisetexture.png');
	cpSync('dist/fonts/courier-prime-sans/regular.ttf', out + 'courier-prime-sans.ttf');
	cpSync('dist/courierprime/courier-prime.ttf', out + 'courier-prime.ttf');
	cpSync('dist/courierprime/courier-prime-bold.ttf', out + 'courier-prime-bold.ttf');

	// The site already has its own page structure and main title.
	const plain = html => html.replace(/<(header|footer)\b/, '<$1 role="none"').replace(/<(\/?)h1>/g, '<$1h2>');
	const styles = '<link rel="stylesheet" href="demo/app.css"><link rel="stylesheet" href="janela.css">';
	const template = content => `<template shadowrootmode="open">${styles}<div class="janela">${content}</div></template>`;
	const blocks = ({ sections, parts, pages }) => {
		const outline = Object.entries(sections).reverse().map(([name, html], i) => `<div data-list="${name}"${i ? ' hidden' : ''}>${html}</div>`).join('');
		return {
			janela: template(`<div class="app live-margins">${parts.menus}${plain(parts.header)}<main role="none">`
				+ `<aside role="none">${plain(parts.side)}<section id="outline" lang="en" translate="no">${outline}</section>${parts.guide}</aside>`
				+ `<section id="writing" tabindex="0" aria-label="Roteiro de exemplo"><div class="roteiro" lang="en" translate="no">${script.html}</div></section>`
				+ `<section id="pages" class="${pages.classes}" style="${escape(pages.style)}" lang="en" translate="no" tabindex="0" aria-label="Prévia da página" hidden>${pages.html}</section>`
				+ `</main>${plain(parts.footer)}<div id="toast" role="status" hidden></div></div>`),
			pagina: template(`<div class="papel" lang="en" translate="no" style="${escape(pages.style)}">${pages.html.replace(' current', '').replace(/(?<=<\/section>)<section class="sheet">[^]*/, '')}</div>`)
		};
	};
	const demos = { 'pt-BR': blocks(portuguese) };
	for (const language of Object.keys(languages)) demos[language] ??= blocks(await capture(language));
	const amostras = Object.fromEntries(Object.entries(script.starts).map(([name, html]) => [name,
		`<template shadowrootmode="open">${styles}<div class="trecho live-margins"><div class="roteiro" lang="en" translate="no">${html}</div></div></template>`]));
	// scripts/site-pages.cjs puts each one in its page.
	writeFileSync('.build/site-demo.json', JSON.stringify({ ...demos, amostras }));
	console.log('Demonstração capturada em', Object.keys(demos).length, 'idiomas •', Object.keys(looks).join(', '));
	app.exit();
}).catch(error => { console.error(error); app.exit(1); });
