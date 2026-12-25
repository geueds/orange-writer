const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { version } = require('../scripts/site-pages.cjs');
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
