// Draws the image that appears when someone shares a link to the site, one per language, in docs/assets/cartao/.
// On the orange field the field is the fruit: only the illustrated leaf, the name, and what the app is.
const { resolve } = require('node:path');
process.chdir(resolve(__dirname, '..'));
const { app, BrowserWindow } = require('electron');
const { mkdirSync, writeFileSync } = require('node:fs');
const { translate, ids, card } = require('./site-pages.cjs');

const frame = resolve('.build/site-cartao.html');
// Some places crop the image to 1.91:1, which takes 31px from the top and from the bottom. Nothing gets that close to the edge.
const draw = id => `<!doctype html>
<html lang="${id}"><head><meta charset="utf-8"><link rel="stylesheet" href="../docs/sistema.css">
<style>
.ow-pagina{position:relative;width:${card.width}px;height:${card.height}px;overflow:hidden;background:var(--casca);color:var(--escrita)}
.ow-pagina>*{position:absolute;white-space:nowrap}
img{top:80px;right:94px;width:580px;height:auto}
h1.capa{left:84px;bottom:106px;font-size:220px;line-height:.88}
p.titulo-3{left:96px;top:92px;font-size:52px}
p:is(:lang(ru),:lang(ja),:lang(zh),:lang(ko)){font-weight:700;letter-spacing:0;line-height:1.25}
</style></head>
<body class="ow-pagina"><img src="../docs/assets/folha.svg" alt=""><h1 class="capa">Orange Writer</h1><p class="titulo-3">${phrase(id)}</p></body></html>`;

// The page title already says it in every language: "Orange Writer — Editor de roteiros".
function phrase(id) {
	const text = translate(id, 'Orange Writer — Editor de roteiros').split(' — ')[1];
	return text[0].toUpperCase() + text.slice(1);
}

// The graphics card leaves the edges of the leaf and the letters rougher.
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
	mkdirSync('.build', { recursive: true });
	mkdirSync('docs/assets/cartao', { recursive: true });
	const window = new BrowserWindow({ show: false, useContentSize: true, width: card.width, height: card.height, webPreferences: { offscreen: { deviceScaleFactor: 1 } } });
	for (const id of ids) {
		writeFileSync(frame, draw(id));
		await window.loadFile(frame);
		await window.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(done => setTimeout(done, 250)))');
		const image = await window.webContents.capturePage();
		const { width, height } = image.getSize();
		if (width !== card.width || height !== card.height) throw new Error(`O cartão saiu com ${width} × ${height}`);
		writeFileSync('docs/' + card.file(id), image.toPNG());
	}
	console.log('Cartão em', ids.length, 'idiomas');
	app.quit();
}).catch(error => { console.error(error); app.exit(1); });
