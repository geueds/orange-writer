// Writes the site in every language of the app. docs/index.html, docs/download.html, and docs/sobre.html are the Portuguese
// originals. Each language gets a folder with the three pages, its texts, and the interface captured in that language.
const { createHash } = require('node:crypto');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { languages, locales } = require('../src/i18n.cjs');
const own = require('./site-textos.json');
const store = require('./site-temas.json');

const site = resolve(__dirname, '../docs') + '/';
const source = 'pt-BR';
const ids = Object.keys(languages);
const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attribute = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// GitHub Pages has browsers keep every file for ten minutes. With a mark of its content in the address, each style and
// script always matches the page that asks for it, even for someone on the site while it changes.
const version = file => createHash('sha256').update(readFileSync(site + file)).digest('hex').slice(0, 8);

// What a link to the site shows when shared. The image comes from scripts/site-cartao.cjs. These addresses must be complete.
const address = 'https://geueds.github.io/orange-writer/';
const card = { width: 1600, height: 900, file: id => `assets/cartao/${id}.png` };
function share(html, id, path) {
	const [title, description] = [/<title>([^<]*)/, /<meta name="description" content="([^"]*)/].map(pattern => html.match(pattern)[1]);
	const image = card.file(id);
	const tags = { 'og:type': 'website', 'og:site_name': 'Orange Writer', 'og:title': title, 'og:description': description, 'og:url': address + path.replace('index.html', ''), 'og:image': `${address}${image}?v=${version(image)}`, 'og:image:width': card.width, 'og:image:height': card.height, 'og:image:alt': 'Orange Writer' };
	return Object.entries(tags).map(([name, content]) => `<meta property="${name}" content="${content}">`).join('') + '<meta name="twitter:card" content="summary_large_image">';
}

// The site's own texts, and the ones it shares with the app, always with the app's words.
const shared = ['Prévia', 'Modo foco', 'Papel', 'Idioma', 'Ln {0}   Col {1}', 'Créditos e licenças', 'Buscar por projeto, autor ou licença'];
const about = 'Sobre o Orange Writer';
function translate(id, text) {
	if (id === source) return text;
	const { texts, about: credits } = locales[id];
	const found = text === about ? texts['Sobre o {0}']?.replace('{0}', 'Orange Writer') : own[text]?.[id] ?? texts[text] ?? credits[text];
	if (!found) throw new Error(`Falta traduzir o site para ${id}: ${text}`);
	return found;
}
const keys = [...Object.keys(own), ...shared, about].sort((a, b) => b.length - a.length);
// A text fills a whole tag or attribute, sometimes next to an icon.
const units = new RegExp(`(?<=[>"]\\s*)(?:${keys.map(quote).join('|')})(?=\\s*[<"])`, 'g');

// Anything readable left in the originals that no key covers would appear in Portuguese everywhere.
const names = /^(?:Orange|Writer|Orange Writer|Live Margins|Orange Juice|Dark 2026|Better Fountain|Monaco|GitHub|macOS|Windows|Linux|FADE IN:|)$/;
function check(html, file) {
	const rest = html.replace(/<!--(\w+)-->[^]*?<!--\/\1-->|<script>[^]*?<\/script>/g, '').replace(units, '');
	const texts = [...rest.matchAll(/>([^<>]+)</g), ...rest.matchAll(/ (?:title|alt|placeholder|aria-label|content|data-(?!entrada|modo|tema|para|cursor)[\w-]+)="([^"]*)"/g)].map(([, text]) => text.trim());
	const missing = texts.filter(text => !names.test(text) && !/^(width=device-width|default-src)/.test(text));
	if (missing.length) throw new Error(`Texto sem tradução em ${file}: ${missing.join(' | ')}`);
}

const globe = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c5 5 5 13.4 0 18.4M12 2.8c-5 5-5 13.4 0 18.4"/></svg>';
function menu(id, file, root) {
	const links = ids.map(other => `<li><a href="${root}${other}/${file}" lang="${other}" hreflang="${other}"${other === id ? ' aria-current="true"' : ''}>${languages[other]}</a></li>`);
	return `<details class="idiomas" translate="no"><summary aria-label="${attribute(translate(id, 'Idioma') + ': ' + languages[id])}">${globe}<span>${languages[id].replace(/ \(.*\)/, '')}</span></summary><ul>${links.join('')}</ul></details>`;
}

// Themes from Open VSX, each with its credit and the start of a scene.
function samples(scenes) {
	return store.map(({ tema, id, nome, credito, licenca }) => `\n<figure><div class="amostra" data-tema="${tema}">${scenes[tema]}</div>`
		+ `<figcaption translate="no"><a class="ow-elo" href="https://open-vsx.org/extension/${id}">${nome}</a><span>${credito} · <a class="ow-elo" href="${licenca}">MIT</a></span></figcaption></figure>`).join('') + '\n';
}

function build(demos) {
	const pages = Object.fromEntries(['index.html', 'download.html', 'sobre.html'].map(file => [file, readFileSync(site + file, 'utf8')]));
	for (const [file, html] of Object.entries(pages)) check(html, file);
	for (const key of Object.keys(own)) {
		if (!Object.values(pages).some(html => html.includes(key)) && !demos[source].janela.includes(key) && key !== 'Registros: {0}') throw new Error('Texto que o site não usa mais: ' + key);
	}
	const fill = (html, name, content) => html.replace(new RegExp(`(<!--${name}-->)[^]*?(<!--/${name}-->)`), (_, start, end) => start + content + end);
	function page(id, file, root) {
		// The demonstration is only filled in at the end, so its texts are never taken for the site's.
		let html = ['cartao', 'janela', 'pagina', 'temas', 'idiomas', 'textos'].reduce((text, name) => fill(text, name, ''), pages[file]);
		html = html.replace(units, text => attribute(translate(id, text)).replace(/&quot;/g, '"')).replace('<html lang="pt-BR"', `<html lang="${id}"`);
		html = fill(html, 'idiomas', menu(id, file, root));
		html = fill(html, 'cartao', share(html, id, (root && id + '/') + file));
		if (file === 'index.html') {
			const labels = demos[id].janela.replace(/(?<=aria-label=")(?:Roteiro de exemplo|Prévia da página)(?=")/g, text => attribute(translate(id, text)));
			html = fill(fill(fill(html, 'janela', labels), 'pagina', demos[id].pagina), 'temas', samples(demos.amostras));
		} else if (file === 'sobre.html') {
			const texts = { ...(id !== source && locales[id].about), 'Registros: {0}': translate(id, 'Registros: {0}') };
			html = fill(html, 'textos', `<script type="application/json" id="textos">${JSON.stringify(texts).replace(/</g, '\\u003c')}</script>`);
		}
		return html.replace(/(href|src)="((?:demo\/)?[\w-]+\.(?:css|js))(?:\?v=\w+)?"/g, (_, name, file) => `${name}="${root}${file}?v=${version(file)}"`)
			.replace(/(href|src)="(?=assets\/)/g, `$1="${root}`);
	}
	for (const file of Object.keys(pages)) {
		writeFileSync(site + file, page(source, file, ''));
		for (const id of ids) {
			mkdirSync(site + id, { recursive: true });
			// Only the entrance sends people to their own language. These pages stay where they are.
			writeFileSync(site + id + '/' + file, page(id, file, '../').replace(/ data-entrada="[^"]*"/, ''));
		}
	}
	console.log('Site em', ids.length, 'idiomas •', ids.join(', '));
}

module.exports = { translate, keys, own, ids, source, version, address, card };
if (require.main === module) build(JSON.parse(readFileSync(resolve(__dirname, '../.build/site-demo.json'), 'utf8')));
