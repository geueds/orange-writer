const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
const { zipSync, strToU8 } = require('fflate');
const files = require('../src/files.cjs');
const git = require('../src/git.cjs');
const { extractThemes } = require('../src/themes.cjs');
const options = require('../src/options.cjs');
const engine = require('../dist/engine/better.cjs');
const script = 'Title: Maré\n\nINT. CASA - DIA\n\nANA\nOlá, João.\n\nEXT. RUA - NOITE\n\n';

async function temp(t) {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fsp-'));
	t.after(() => fs.rm(dir, { recursive: true, force: true }));
	return dir;
}

test('Better Fountain analisa, sugere, numera e exporta sem alterar o texto', async () => {
	const doc = structuredClone(engine.analyze(script));
	assert.equal(doc.scenes.length, 2);
	assert.equal(doc.characters[0].name, 'ANA');
	assert.equal(doc.locations[1].name, 'RUA');
	assert.ok(engine.complete(script, 9, 0).some(c => c.label === 'ANA'));
	assert.match(engine.numberScenes(script), /RUA - NOITE #2#/);
	assert.match(engine.numberScenes(script.replace('DIA', 'DIA #7#')), /DIA #7#/);
	assert.equal((await engine.pdf(script)).subarray(0, 5).toString(), '%PDF-');
	assert.deepEqual(engine.analyze(script), doc);
});

test('título do roteiro sem marcas de formatação', () => {
	for (const [source, title] of [
		['Title: Maré', 'Maré'], ['title: **A *grande* _maré_**', 'A grande maré'], ['Title: **Ainda digitando', 'Ainda digitando'],
		['Title:\n\t_**BRICK & STEEL**_\n\t_**FULL RETIRED**_\nAuthor: Ana', 'BRICK & STEEL FULL RETIRED'],
		['Title: Nota \\*cinco\\* [[rever]]', 'Nota *cinco*'], ['Author: Ana', ''], ['Title:', ''], ['', ''], ['INT. CASA - DIA', '']
	]) assert.equal(engine.analyze(source + '\n\nINT. CASA - DIA\n').title, title, source);
});

test('somente Fountain e proteção de versões externas', async t => {
	const dir = await temp(t);
	for (const ext of ['js', 'ts', 'py', 'json', 'txt', 'md', 'fountain.js']) {
		const file = path.join(dir, 'Teste.' + ext);
		await assert.rejects(files.saveScript(file, 'teste'), /fountain/);
		await assert.rejects(files.openFile(file), /fountain/);
	}
	assert.equal(files.scriptName('Teste.spmd'), 'Teste.spmd');
	const saved = await files.saveScript(path.join(dir, 'Roteiro'), script);
	assert.match(saved.file, /\.fountain$/);
	assert.equal((await files.openFile(saved.file)).text, script);
	await fs.writeFile(saved.file, 'mudou');
	await assert.rejects(files.saveScript(saved.file, 'outro', saved), /mudou/);
	assert.equal(await fs.readFile(saved.file, 'utf8'), 'mudou');
});

test('Git preserva o índice de outros arquivos e sincroniza com remoto local', async t => {
	const cwd = await temp(t);
	const run = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
	const { file } = await files.saveScript(path.join(cwd, 'Ação'), script);
	await git.change(file, 'init');
	run('config', 'user.name', 'Teste');
	run('config', 'user.email', 'teste@example.invalid');
	run('config', 'commit.gpgSign', 'false');
	await fs.writeFile(path.join(cwd, 'outro'), 'texto');
	run('add', 'outro');
	await git.change(file, 'commit', 'Primeiro tratamento');
	assert.equal(run('diff', '--cached', '--name-only'), 'outro');
	assert.equal(run('ls-tree', 'HEAD', '--name-only', '-z').replace(/\0$/, ''), 'Ação.fountain');
	assert.match((await git.status(file)).history, /Primeiro tratamento/);
	run('restore', '--staged', 'outro');
	const remote = await temp(t);
	run('init', '--bare', '-b', 'main', remote);
	run('remote', 'add', 'origin', remote);
	await git.change(file, 'push');
	await fs.writeFile(file, script.replace('Olá', 'Oi') + 'Fim.\n');
	const [version] = await git.versions(file);
	assert.equal(version.message, 'Primeiro tratamento');
	assert.deepEqual(await git.changedLines(file, version.hash), [6, 10]);
	await assert.rejects(git.changedLines(file, '--output=x'), /inválida/);
	run('restore', 'Ação.fountain');
	assert.equal(run('--git-dir', remote, 'show', 'main:Ação.fountain'), script.trim());
	await git.change(file, 'pull');
	assert.equal(git.github('git@github.com:pessoa/filme.git').web, 'https://github.com/pessoa/filme');
	assert.throws(() => git.github('https://outro.exemplo/pessoa/filme'));
});

test('VSIX misto fornece só cores e tokens, sem código ou linguagens', () => {
	const manifest = { publisher: 'teste', name: 'lua', main: 'run.js', contributes: {
		languages: [{id:'javascript'}], themes: [{ label: 'Lua', uiTheme: 'vs-dark', path: './themes/lua.json' }]
	} };
	const pack = () => zipSync({
		'extension/package.json': strToU8(JSON.stringify(manifest)),
		'extension/run.js': strToU8('throw Error()'),
		'extension/themes/lua.json': strToU8('{"include":"./base.json","tokenColors":[{"scope":"string","settings":{"foreground":"#abcdef","fontStyle":"bold italic"}}],"colors":{"editor.background":"#222","bad":"url(x)"}}'),
		'extension/themes/base.json': strToU8('{"colors":{"editor.foreground":"#ffffff",},}')
	});
	const [theme] = extractThemes(pack());
	assert.deepEqual(theme.colors, { 'editor.foreground': '#ffffff', 'editor.background': '#222' });
	assert.deepEqual(theme.tokens, [{ scope: 'string', settings: { foreground: '#abcdef' } }]);
	assert.deepEqual(Object.keys(theme).sort(), ['base','colors','id','name','tokens']);
	delete manifest.contributes.themes;
	assert.throws(() => extractThemes(pack()), /temas/);
});

test('nome de tema em forma de chave vem dos textos do pacote', () => {
	const names = (labels, texts) => extractThemes(zipSync({
		'extension/package.json': strToU8(JSON.stringify({ publisher: 'teste', name: 'lua', displayName: '%displayName%',
			contributes: { themes: labels.map(label => ({ path: './lua.json', ...label })) } })),
		'extension/lua.json': strToU8('{"colors":{}}'),
		...(texts && { 'extension/package.nls.json': strToU8(texts) })
	})).map(theme => theme.name);
	const labels = [{ label: '%themeLabel%' }, { label: '%night.label%' }, { label: '100% Lua' }, { label: '%missing%', id: 'Lua Cheia' }, { label: '%missing%' }];
	assert.deepEqual(names(labels, '{"displayName":"Temas Lua","themeLabel":"Lua","night.label":{"message":"Lua Nova","comment":[]}}'),
		['Lua', 'Lua Nova', '100% Lua', 'Lua Cheia', 'Temas Lua']);
	assert.deepEqual(names([labels[0], labels[3]]), ['teste.lua', 'Lua Cheia']);
	assert.deepEqual(names([labels[0]], '{'), ['teste.lua']);
});

test('o tema padrão vem no app como VSIX e dá uma cor legível a cada parte do roteiro', async () => {
	const { Registry, INITIAL } = require('vscode-textmate');
	const onig = require('vscode-oniguruma');
	const themes = extractThemes(await fs.readFile(path.join(__dirname, '../dist/themes/orange-juice.vsix')));
	assert.deepEqual(themes.map(({ base, name }) => [base, name]), [['vs', 'Orange Juice'], ['vs-dark', 'Orange Juice Dark']]);
	const [light, dark] = themes;
	assert.deepEqual(Object.keys(dark.colors), Object.keys(light.colors));
	assert.deepEqual(dark.tokens.map(token => token.scope), light.tokens.map(token => token.scope));
	const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
		.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
	const contrast = (a, b) => { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
	const { buffer, byteOffset, byteLength } = await fs.readFile(require.resolve('vscode-oniguruma/release/onig.wasm'));
	await onig.loadWASM(buffer.slice(byteOffset, byteOffset + byteLength));
	const syntax = JSON.parse(await fs.readFile(path.join(__dirname, '../.build/extension/syntaxes/fountain.tmLanguage.json'), 'utf8'));
	const registry = new Registry({
		onigLib: Promise.resolve({ createOnigScanner: list => new onig.OnigScanner(list), createOnigString: text => new onig.OnigString(text) }),
		loadGrammar: async scope => scope === syntax.scopeName ? syntax : null
	});
	const grammar = await registry.loadGrammar(syntax.scopeName);
	for (const { colors, tokens } of themes) {
		const background = colors['editor.background'], ink = colors['editor.foreground'];
		for (const color of [ink, ...tokens.map(token => token.settings.foreground)]) assert.ok(contrast(color, background) >= 4.5, color);
		assert.ok(contrast(ink, colors['sideBar.background']) >= 7);
		assert.ok(contrast(colors['button.foreground'], colors['button.background']) >= 4.5);

		registry.setTheme({ settings: [{ settings: { foreground: ink, background } }, ...tokens] });
		const palette = registry.getColorMap();
		let state = INITIAL;
		const colorAt = {};
		const lines = ['Title: Maré', '', '# Ato', '', '= Resumo', '', 'INT. CASA - DIA #1#', '', 'Ana entra. [[rever]]', '', 'ANA (V.O.)', '(baixo)', 'Olá.', '~Canta', '', 'CORTA TO:', '', '/* fora */', '', '==='];
		for (const line of lines) {
			const { tokens: found, ruleStack } = grammar.tokenizeLine2(line, state);
			state = ruleStack;
			for (let i = 0; i < found.length; i += 2) colorAt[line.slice(found[i], found[i + 2])] = palette[found[i + 1] >>> 15 & 511];
		}
		const parts = ['Title', ': Maré', '# Ato', '= Resumo', 'INT. CASA - DIA ', '#1#', 'Ana entra. ', '[[rever]]', 'ANA ', '(V.O.)', '(baixo)', 'Olá.', '~Canta', 'CORTA TO:', '/* fora */', '==='];
		const color = Object.fromEntries(parts.map(part => [part, colorAt[part] ?? assert.fail(part + ' em ' + JSON.stringify(colorAt))]));
		assert.equal(color['Ana entra. '], ink.toUpperCase());
		const distinct = ['# Ato', '= Resumo', 'INT. CASA - DIA ', '#1#', 'Ana entra. ', '[[rever]]', 'ANA ', '(baixo)', 'Olá.', '~Canta', '/* fora */', '==='];
		assert.equal(new Set(distinct.map(part => color[part])).size, distinct.length, JSON.stringify(color));
	}
});

const plain = html => html.replace(/<[^>]+>/g, '');
const configure = (t, changes) => {
	t.after(() => engine.configure(options.defaults));
	engine.configure(options.complete(Object.fromEntries(Object.entries(changes).map(([k, v]) => ['fountain.' + k, v]))));
};

test('todas as configurações do Better Fountain estão no painel', () => {
	const shown = options.sections.flatMap(({ fields }) => fields);
	assert.deepEqual([...shown.map(f => f.key), ...options.live].sort(), Object.keys(options.definitions).sort());
	assert.ok(shown.every(({ label, values }) => label && (!values || values.every(v => v.label))));
	const fixed = options.complete({ 'fountain.pdf.printProfile': 'a3', 'fountain.pdf.printNotes': true, outra: 1 });
	assert.deepEqual(fixed, { ...options.defaults, 'fountain.pdf.printNotes': true });
});

test('tempo de tela soma as cenas em que o personagem fala ou é citado', () => {
	const { characters } = engine.analyze('INT. A - DIA\n\nANA-LU\nOi, tudo bem com você?\n\nEXT. B - DIA\n\nana-lu corre. Mariana observa.\n\nZÉ (O.S.)\nVem!\n\nEXT. C - DIA\n\nNinguém aqui.\n');
	const [first, second] = characters;
	assert.deepEqual([first.name, first.scenes, second.name, second.scenes], ['ANA-LU', 2, 'ZÉ', 1]);
	assert.ok(first.screen > first.speech && first.screenPercent < 100 && second.screen < first.screen);
	assert.equal(engine.analyze('INT. A - DIA\n\nANA\nOi.\n\nMARIANA\nOi.\n\nEXT. B - DIA\n\nMariana sai.\n').characters.find(c => c.name === 'ANA').scenes, 1);
});

test('prévia e HTML seguem as configurações de página', async t => {
	const long = 'INT. **CASA** - DIA\n\nANA\n' + 'Uma fala que ocupa mais de uma página inteira. '.repeat(70) + '\n\nEXT. RUA - DIA\n\nUm <b> & *itálico*. [[nota]]\n';
	const before = engine.pages(long).pages;
	assert.equal(before.length, 2);
	assert.match(plain(before[0]), /\(MORE\)$/);
	assert.match(before[0], /<span class="b">INT. CASA - DIA<\/span>/);
	assert.match(before[1], /Um &lt;b&gt; &amp; <span class="i">itálico<\/span>/);
	configure(t, {
		'pdf.textMORE': '(SEGUE)', 'pdf.textCONTD': '(CONT.)', 'pdf.sceneContinuationTop': true, 'pdf.sceneContinuationBottom': true,
		'pdf.textSceneContinued': 'CONTINUA', 'pdf.eachSceneOnNewPage': true, 'pdf.emboldenSceneHeaders': false, 'pdf.printNotes': true,
		'pdf.pageHeader': 'Topo', 'pdf.pageFooter': 'Pé', 'pdf.watermark': 'RASCUNHO', 'pdf.printProfile': 'usletter', 'pdf.sceneNumbers': 'left'
	});
	const { pages, width } = engine.pages(long);
	assert.equal(width, '51em');
	assert.equal(pages.length, 3);
	assert.match(plain(pages[0]), /\(CONTINUA\).*\(SEGUE\)$/);
	assert.match(plain(pages[1]), /1 CONTINUA:.*ANA \(CONT\.\)/);
	assert.match(pages[0], /INT\. <span class="b">CASA<\/span> - DIA/);
	assert.ok(pages.every(page => /Topo/.test(page) && /Pé/.test(page) && /RASCUNHO/.test(page)));
	assert.match(pages[2], /class="i note">nota</);
	const html = engine.html(long, 'Maré <1>');
	assert.match(html, /<title>Maré &lt;1&gt;<\/title>/);
	assert.equal(html.match(/class="sheet"/g).length, 3);
	assert.equal((await engine.pdf(long, { characters: ['ANA'], changes: { lines: [4] } })).toString('latin1').match(/\/Type \/Page\n/g).length, 3);
});

test('sem página de título não sobra uma folha em branco', async () => {
	assert.equal(engine.pages('INT. A - DIA\n\nOi.\n').pages.length, 1);
	assert.equal(engine.pages('Title: Maré\n\nINT. A - DIA\n\nOi.\n').pages.length, 2);
	assert.equal((await engine.pdf('INT. A - DIA\n\nOi.\n')).toString('latin1').match(/\/Type \/Page\n/g).length, 1);
});

test('todos os textos têm tradução nos nove idiomas, com as mesmas variáveis', () => {
	const { languages, locales, match, setLanguage, t, plural } = require('../src/i18n.cjs');
	const { app } = require('./texts.cjs');
	const marks = text => (text.match(/\{\d\}/g) ?? []).sort().join();
	const { editor, about } = locales.es;
	assert.equal(Object.keys(languages).length, 9);
	for (const [id, locale] of Object.entries(locales)) {
		if (id !== 'pt-BR') assert.deepEqual([Object.keys(locale.texts).sort(), Object.keys(locale.about).sort()], [app.toSorted(), Object.keys(about).sort()], id);
		if (id !== 'en-US') assert.deepEqual(Object.keys(locale.editor), Object.keys(editor), id);
		for (const [source, text] of [locale.texts, locale.about].flatMap(Object.entries)) {
			assert.ok(text, id + ': ' + source);
			for (const form of text.split('|')) assert.equal(marks(form), marks(source), id + ': ' + source);
		}
	}
	assert.deepEqual([['pt-PT'], ['es-419', 'en'], ['zh-Hans-CN'], ['it-IT', 'fr-CA'], ['ko-KR'], ['ru-RU'], ['pl-PL'], []].map(match), ['pt-BR', 'es', 'zh-CN', 'fr', 'ko', 'ru', 'en-US', 'en-US']);
	setLanguage('fr');
	assert.deepEqual([plural(0, '{0} cena', '{0} cenas'), plural(2, '{0} cena', '{0} cenas'), t('Exportar {0}', '$&')], ['0 scène', '2 scènes', 'Exporter en $&']);
	setLanguage('ru');
	assert.deepEqual([1, 3, 5, 11, 21, 22].map(n => plural(n, '{0} cena', '{0} cenas')), ['1 сцена', '3 сцены', '5 сцен', '11 сцен', '21 сцена', '22 сцены']);
	setLanguage('pt-BR');
	assert.equal(plural(0, '{0} cena', '{0} cenas'), '0 cenas');
});

test('japonês, chinês, coreano e russo saem no PDF, quebram nas margens e contam tempo', async () => {
	const { cells, breakAt, wrap, languageOf, mention } = require('../src/wide.cjs');
	const { readFileSync } = require('node:fs');
	const example = id => readFileSync(`src/examples/${id}.fountain`, 'utf8');
	assert.deepEqual([languageOf(example('ja')), languageOf(example('zh-CN')), languageOf(example('fr'))], ['ja', 'zh-CN', undefined]);
	assert.equal(cells('ação'), 4);
	assert.equal(Math.round(cells('最後の上')), 7);
	// A full stop does not start a line, and no character is lost at the cut.
	assert.equal(wrap('今日は水曜日。明日', 10), '今日は水曜\n日。明日');
	assert.deepEqual(breakAt('sem quebra', 5), { end: 3, next: 4 });
	assert.deepEqual(breakAt('semquebra', 5), { end: 5, next: 5 });
	assert.ok(mention('托马斯').test('然后托马斯走进来') && mention('リア').test('夜。リアが') && mention('LIA').test('LIAが'));
	assert.ok(!mention('リア').test('アリアを') && !mention('LIA').test('JULIA'));
	// Korean breaks at spaces, and its particles are not part of the name.
	assert.equal(languageOf(example('ko')), 'ko');
	assert.equal(wrap('리아가 필름을 본다', 9), '리아가\n필름을 본다');
	assert.ok(['리아가 온다', '리아에게서는', '(리아)', '리아.'].every(text => mention('리아').test(text)));
	assert.ok(['코리아가', '리아나가'].every(text => !mention('리아').test(text)));
	// Russian names change their ending.
	assert.ok(['Лию', 'с Лией', 'Лия.'].every(text => mention('ЛИЯ').test(text)) && mention('ТОМАС').test('Томасу') && mention('СТАРЫЙ ВОР').test('Старого вора'));
	assert.ok(!mention('ЛИЯ').test('Лист') && !mention('ЛИЯ').test('Юлия') && !mention('РОМА').test('роман'));
	const reference = engine.analyze(example('en-US')).seconds;
	for (const [id, font] of [['ja', 'BIZUDMincho'], ['zh-CN', 'LXGWWenKaiMono'], ['ko', 'NaemkungTypewriter'], ['ru', 'CourierPrime']]) {
		const { seconds, characters } = engine.analyze(example(id));
		assert.ok(Math.abs(seconds - reference) < reference / 4, `${id}: ${seconds}s`);
		assert.ok(characters.every(({ speech }) => speech > 2), id);
		const html = engine.html(example(id), 'x');
		if (id !== 'ru') assert.match(html, new RegExp(`<html lang="${id}">[^]*font-family:'${font.slice(0, 3)}`));
		assert.ok(html.length < 1.2e6, id);
		const file = await engine.pdf(example(id));
		assert.ok(file.includes(font), id);
		// Every run of text starts inside the margins, whatever the scale of its font.
		const starts = [...file.toString('latin1').matchAll(/^1 0 \S+ 1 (\S+) \S+ Tm$/gm)].map(([, x]) => Number(x));
		assert.ok(starts.length > 30 && Math.max(...starts) < 535, `${id}: ${Math.max(...starts)}`);
	}
});

test('o gênero escolhido vira porcentagem e segue o arquivo renomeado', t => {
	const casts = require('../src/casts.cjs');
	const { shares } = require('../src/genders.cjs');
	const { mkdtempSync, writeFileSync, renameSync, rmSync } = require('node:fs');
	const folder = mkdtempSync(path.join(os.tmpdir(), 'casts-'));
	t.after(() => { casts.load({}); rmSync(folder, { recursive: true }); });
	const result = shares([{ name: 'ANA', speech: 3 }, { name: 'ZÉ', speech: 1 }, { name: 'LU', speech: 0 }, { name: 'X', speech: 0 }], { ANA: 'woman', ZÉ: 'man' });
	const of = id => result.find(({ gender }) => gender === id);
	assert.deepEqual([of('woman').characters, of('woman').speech, of('man').speech, of('').characters, of('').speech], [25, 75, 25, 50, 0]);
	assert.ok(shares([{ name: 'ANA', speech: 0 }], {}).every(group => Number.isFinite(group.speech) && Number.isFinite(group.characters)));
	const [before, after] = ['a.fountain', 'b.fountain'].map(name => path.join(folder, name));
	writeFileSync(before, 'x');
	casts.load({ [before]: { title: 'Maré', genders: { ANA: 'woman', ZÉ: 'outro' } }, ruim: 3 });
	assert.deepEqual(casts.find(before, 'Maré'), { ANA: 'woman' });
	assert.deepEqual(casts.find(after, 'Maré'), {});
	renameSync(before, after);
	assert.deepEqual(casts.find(after, 'Maré'), { ANA: 'woman' });
});

test('os recentes guardam ordem, limite e só mostram o que existe', async t => {
	const recents = require('../src/recents.cjs');
	const dir = await temp(t);
	t.after(() => recents.clear());
	await fs.mkdir(path.join(dir, 'x'));
	const [a, b, c] = ['a.fountain', 'b.fountain', 'x/a.fountain'].map(name => path.join(dir, name));
	for (const file of [a, b, c]) await fs.writeFile(file, '');
	recents.load([{ file: a, title: 'A', opened: 1 }, { file: b, opened: 3 }, null, { file: 'relativo.fountain', opened: 9 }, { file: c }]);
	assert.deepEqual((await recents.available()).map(({ file, title }) => [file, title]), [[b, ''], [a, 'A']]);
	recents.remember(a, 'Novo');
	recents.remember(c);
	const list = await recents.available();
	assert.deepEqual(list.map(({ file }) => file), [c, a, b]);
	assert.deepEqual(recents.labels(list), ['a.fountain — x', 'a.fountain — ' + path.basename(dir), 'b.fountain']);
	await fs.rename(b, b + 'x');
	assert.equal((await recents.available()).length, 2);
	assert.equal(JSON.parse(recents.data()).length, 3);
	for (let i = 0; i < 30; i++) recents.remember(path.join(dir, i + '.fountain'));
	assert.equal(JSON.parse(recents.data()).length, 20);
	recents.forget(path.join(dir, '29.fountain'));
	assert.equal(path.basename(JSON.parse(recents.data())[0].file), '28.fountain');
});

test('os menus da janela descrevem o mesmo menu do sistema e só executam o que ainda existe', () => {
	const menubar = require('../src/menubar.cjs');
	const ran = [];
	const item = (label, more = {}) => ({ label, type: 'normal', visible: true, enabled: true, click: (...args) => ran.push([label, ...args.slice(1)]), ...more });
	const menu = { items: [item('Arquivo', { submenu: { items: [
		item('Salvar como…', { accelerator: 'CmdOrCtrl+Shift+S' }), { type: 'separator', visible: true }, item('Oculto', { visible: false }),
		item('Ampliar', { role: 'zoomIn', getDefaultRoleAccelerator: () => 'CommandOrControl+Plus' }),
		item('Refazer', { getDefaultRoleAccelerator: () => 'Shift+CommandOrControl+Z' }),
		item('Exportar', { enabled: false }), item('Recentes', { submenu: { items: [item('a.fountain', { toolTip: '/x/a.fountain' })] } })
	] } })] };
	const [{ label, items }] = menubar.describe(menu);
	assert.equal(label, 'Arquivo');
	assert.deepEqual(items.map(entry => entry.separator ? '-' : [entry.label, entry.keys]), [
		['Salvar como…', 'Ctrl+Shift+S'], '-', ['Ampliar', 'Ctrl++'], ['Refazer', 'Ctrl+Shift+Z'], ['Exportar', ''], ['Recentes', undefined]
	]);
	const [recent] = items.at(-1).items;
	assert.equal(recent.hint, '/x/a.fountain');
	const win = { webContents: {} };
	for (const { id } of [recent, items[0], items[4], items[5]]) menubar.run(id, win);
	assert.deepEqual(ran, [['a.fountain', win, win.webContents], ['Salvar como…', win, win.webContents]]);
	menubar.describe(menu);
	menubar.run(recent.id, win);
	assert.equal(ran.length, 2);
});
