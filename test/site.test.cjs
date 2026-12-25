const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { version, address, card, ids, source } = require('../scripts/site-pages.cjs');
const site = resolve(__dirname, '../docs') + '/';

// Without this, someone on the site while it changes would see the new page with the old styles.
test('as páginas do site pedem os estilos e scripts que estão em docs/', () => {
	const pages = readdirSync(site, { recursive: true }).filter(file => file.endsWith('.html') && !file.startsWith('licencas'));
	assert.equal(pages.length, 30);
	for (const page of pages) {
		const files = [...readFileSync(site + page, 'utf8').matchAll(/(?:href|src)="(?:\.\.\/)?([\w/-]+\.(?:css|js))(?:\?v=(\w+))?"/g)];
		assert.ok(files.length, page);
		for (const [, file, mark] of files) assert.equal(mark, version(file), `${page} pede outra versão de ${file}: rode npm run site:pages`);
	}
});

// Whoever receives a link sees the image in the language of the page it opens.
test('todo link do site leva a imagem de compartilhamento do seu idioma', () => {
	for (const id of ids) {
		const image = readFileSync(site + card.file(id));
		assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [card.width, card.height], card.file(id));
		for (const page of ['index.html', 'download.html', 'sobre.html'].flatMap(file => id === source ? [file, `${id}/${file}`] : `${id}/${file}`)) {
			const [, found] = readFileSync(site + page, 'utf8').match(/<meta property="og:image" content="([^"]+)">/) ?? [];
			assert.equal(found, `${address}${card.file(id)}?v=${version(card.file(id))}`, page);
		}
	}
});
