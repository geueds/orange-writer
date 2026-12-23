// Every Portuguese text that the interface translates, read from the source itself.
const fs = require('node:fs');
const path = require('node:path');
const { sections } = require('../src/options.cjs');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function translated(source) {
	const found = [];
	for (const call of source.matchAll(/(?<![\w.])(?:t|plural)\(/g)) {
		const literals = /'((?:[^'\\\n]|\\.)*)'|([()])/g;
		literals.lastIndex = call.index + call[0].length;
		for (let depth = 1, part; depth && (part = literals.exec(source));) {
			if (part[2]) depth += part[2] === '(' ? 1 : -1;
			else found.push(part[1].replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c));
		}
	}
	return found;
}
function inPage(html) {
	const body = html.slice(html.indexOf('<body>')).replace(/<script.*?<\/script>/gs, '');
	const texts = [...body.matchAll(/>([^<>]+)</g), ...body.matchAll(/(?:title|aria-label)="([^"]+)"/g)].map(([, text]) => text.trim());
	return texts.filter(Boolean).map(text => text.replace(/^(.+?) \([^)]*\)$/, '$1'));
}
const names = ['Fountain', 'HTML', 'PDF', 'A4', 'Open VSX', 'Orange Writer'];
const unique = list => [...new Set(list)].filter(text => !names.includes(text));

exports.app = unique([
	...['main.cjs', 'welcome.cjs', 'about.cjs', 'files.cjs', 'git.cjs', 'themes.cjs', 'panels.js', 'studio.js', 'tabs.js'].flatMap(file => translated(read('src/' + file))),
	...sections.flatMap(({ title, fields }) => [title, ...fields.flatMap(({ label, values }) => [label, ...(values ?? []).map(value => value.label)])]),
	...inPage(read('src/index.html')), 'Papel', 'Alto contraste escuro', 'Alto contraste claro'
]);
