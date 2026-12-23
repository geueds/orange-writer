import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeNotices } from './notices.mjs';
import { packTheme } from './theme.mjs';
import { prepare, revision, version } from './upstream.mjs';
await prepare();
// Every change to a source file has to find it. The filters are written with /, and Windows separates folders with \.
const pending = new Set();
function onLoad(ctx, filter, load) {
	pending.add(filter.source);
	ctx.onLoad({ filter: new RegExp(filter.source.replaceAll('\\/', '[\\\\/]')) }, args => {
		pending.delete(filter.source);
		return load(args);
	});
}
const upstream = '.build/extension';
mkdirSync('dist/engine', { recursive: true });
const node = { metafile: true, bundle: true, platform: 'node', loader: { '.fountain': 'text', '.css': 'text' }, target: 'node24', external: ['electron'], legalComments: 'eof' };
const engineBuild = await build({
	...node, entryPoints: ['src/engine.cjs'], outfile: 'dist/engine/better.cjs',
	plugins: [{ name: 'better-fountain-adapter', setup(ctx) {
		const patch = (filter, problem, ...changes) => onLoad(ctx, filter, ({ path }) => {
			let contents = readFileSync(path, 'utf8');
			for (const [before, after] of changes) {
				const changed = contents.replace(before, after);
				if (changed === contents) throw new Error(problem);
				contents = changed;
			}
			return { contents, loader: 'js' };
		});
		const wide = ['"use strict";', `"use strict";\nconst wide = require(${JSON.stringify(resolve('src/wide.cjs'))});`];
		// A scene on the first line has no preceding lines. Check the
		// heading's own lines so its number is also printed in the PDF.
		patch(/\/out\/pdf\/liner\.js$/, 'Verifique a numeração do Better Fountain.',
			['token.is("scene_heading") && lines.length', 'token.is("scene_heading") && token.lines.length'],
			// Ideographs are wider than letters and have no spaces between them. Without
			// a space the extension also dropped the character where it cut the line.
			wide,
			['if (text.length <= max) {', 'if (wide.cells(text) <= max) {'],
			[/var pointer = text\.substr[^]*?max - 1;\s*\}/, 'const { end: pointer, next } = wide.breakAt(text, max);'],
			['text.substr(pointer + 1)', 'text.substr(next)']);
		// The text box resets each run to 12 pt and PDFKit wraps it at the page width.
		// The watermark needs its own size and a single line along the diagonal.
		patch(/\/out\/pdf\/pdfmaker\.js$/, 'Verifique a marca-d’água do Better Fountain.',
			['text: elem,\n', 'text: elem, fontSize: doc._fontSize,\n'],
			["color: '#eeeeee',", "color: '#eeeeee', width: 2 * diagonal,"],
			// Japanese, Chinese and Korean characters need their own font and width.
			wide,
			["doc.font('ScriptNormal');\n            doc.text.apply(doc, arguments);", 'wide.write(doc, opts.config.language, ...arguments);'],
			// A long section printed its whole text, and added a bookmark, on each of its lines.
			['let sectiontext = sectiontoken.text;', 'let sectiontext = hasInvisibleSection ? sectiontoken.text : line.text;'],
			[/if \(oc != undefined\)\s*oc\.addItem\(sectiontext\);/, `if (oc != undefined && (hasInvisibleSection || line === line.token.lines[0]))
                                oc.addItem(hasInvisibleSection ? sectiontext : sectiontext.replace(line.text, () => sectiontoken.text));`],
			['inline(title_token.text)', 'inline(title_token.unwrapped ?? title_token.text)'],
			['doc.widthOfString(text)', 'wide.cells(text) * print.font_width * 72'],
			[/textobjects\.push\((\{[^]*?\n {20}\})\);/, 'textobjects.push(...wide.parts(doc, $1, opts.config.language));'],
			["txt.replace(/\\*/g, '').replace(/_/g, '').length", "wide.cells(txt.replace(/\\*/g, '').replace(/_/g, ''))"],
			['helpers_1.default.blank_text(continuation_header)', "' '.repeat(Math.ceil(wide.cells(continuation_header)))"],
			// A short watermark would grow past the edges of the page.
			["watermark.replace(/\\*/g, '').length", "wide.cells(watermark.replace(/\\*/g, ''))"],
			['(1.667 * diagonal) / len * 72', '(1.667 * diagonal) / Math.max(5, len) * 72'],
			['doc.format_text(watermark, 2,', 'doc.format_text(watermark, 2 + diagonal * Math.max(0, 5 - len) / 10,'],
			['scene_continued_text.length', 'wide.cells(scene_continued_text)'],
			['line.text.length', 'wide.cells(line.text)']);
		patch(/\/textbox-for-pdfkit\/js\/pdfTextbox\.js$/, 'Verifique a marca-d’água do Better Fountain.',
			['link: textPart.link,', 'link: textPart.link, lineBreak: textPart.lineBreak,']);
		ctx.onResolve({ filter: /^(vscode|font-finder|\.\.\/extension|\.\/providers\/Preview|\.\/telemetry)$/ },
			() => ({ path: resolve('src/bridge.cjs') }));
		ctx.onResolve({ filter: /^username$/ }, () => ({ path: 'username', namespace: 'private' }));
		ctx.onLoad({ filter: /.*/, namespace: 'private' }, () => ({ contents: "module.exports = async () => ''" }));
	} }]
});
const result = await build({
	entryPoints: [existsSync('src/studio.js') ? 'src/studio.js' : 'src/editor.js'], bundle: true,
	format: 'esm', target: 'chrome135', outfile: 'dist/editor.js', metafile: true, minify: true, legalComments: 'eof',
	tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
	loader: { '.ttf': 'file', '.svg': 'dataurl', '.png': 'dataurl', '.wasm': 'binary' },
	plugins: [{ name: 'vscode-assets', setup(ctx) {
		ctx.onResolve({ filter: /\/monospaceLineBreaksComputer\.js$/ }, args => {
			if (/[\\/]codeEditorWidget\.ts$/.test(args.importer)) return { path: resolve('src/lineBreaks.js') };
		});
		// A Korean syllable is narrower than an ideograph in the script's font.
		onLoad(ctx, /\/monospaceLineBreaksComputer\.ts$/, ({ path }) => {
			const source = readFileSync(path, 'utf8');
			const contents = source.replace('): number {\n	if (charCode === CharCode.Tab)', '): number {\n	if (charCode >= 0xAC00 && charCode <= 0xD7A3) {\n		return 22 / 15;\n	}\n	if (charCode === CharCode.Tab)')
				.replace('strings.isFullWidthCharacter(prevCharCode) ? fullWidthCharacterColumns(columnsForFullWidthChar, useTwoCellFullwidthCharacters) : 1', 'computeCharWidth(prevCharCode, 0, 1, columnsForFullWidthChar, useTwoCellFullwidthCharacters)');
			if (!contents.includes('22 / 15') || contents.includes('isFullWidthCharacter(prevCharCode)')) throw new Error('A quebra de linha mudou no VS Code.');
			return { contents, loader: 'ts' };
		});
		onLoad(ctx, /\/modesRegistry\.ts$/, ({ path }) => {
			// Keep the editor's internal fallback ID but drop all default language registrations.
			const source = readFileSync(path, 'utf8');
			const index = source.indexOf('ModesRegistry.registerLanguage({');
			if (index < 0) throw new Error('Registro de linguagens mudou no VS Code.');
			return { contents: source.slice(0, index), loader: 'ts' };
		});
		// The editor reads its texts while loading. Look them up on use instead, in the chosen language.
		const translated = (filter, change) => onLoad(ctx, filter, ({ path }) => {
			const source = readFileSync(path, 'utf8');
			const contents = change(source);
			if (contents === source) throw new Error('Os textos do editor mudaram no VS Code: ' + path);
			return { contents, loader: 'ts' };
		});
		const onUse = source => source.replace(/^((?:export )?const NLS_\w+) = (nls\..*;)$/gm, '$1 = () => $2')
			.replace(/^(?!import |(?:export )?const NLS_).*$/gm, line => line.replace(/\bNLS_\w+/g, '$&()'));
		translated(/\/vs\/nls\.ts$/, source => source.replace('return _format(message, args);', 'return _format(globalThis.translateEditor?.(message) ?? message, args);'));
		translated(/\/(findWidget|findController|findInput|findInputToggles|replaceInput)\.ts$/, onUse);
		translated(/\/suggestWidget\.ts$/, source => source.replace(/private static (LOADING_MESSAGE|NO_SUGGESTIONS_MESSAGE): string = (.*);/g, 'private static get $1(): string { return $2; }'));
		// A tooltip only checked if it fit in the window, but the writing area cuts it at the header.
		// Without room above the button, it opens below.
		translated(/\/platform\/hover\/browser\/hoverWidget\.ts$/, source => source.replace('- hoverPointerOffset < 0) {', "- hoverPointerOffset < (this._hoverContainer.closest('#writing')?.getBoundingClientRect().top ?? 0)) {"));
		ctx.onResolve({ filter: /\/codicon\.ttf$/ }, () => ({ path: resolve('node_modules/@vscode/codicons/dist/codicon.ttf') }));
	} }]
});
if (pending.size) throw new Error('Arquivos que o build altera e não encontrou: ' + [...pending].join(', '));
const sources = Object.keys(result.metafile.inputs);
if (!sources.includes('src/lineBreaks.js')) throw new Error('Live Margins não foi integrado ao editor.');
if (sources.some(p => /^vscode\/(extensions|src\/vs\/(workbench|sessions|server))\//.test(p))) {
	throw new Error('Componente do VS Code fora do núcleo de edição.');
}
writeFileSync('.build/sources.json', JSON.stringify(sources, null, 2));
const mainBuild = await build({
		...node, entryPoints: ['src/main.cjs'], outfile: 'dist/main.cjs',
		external: ['electron', './engine/better.cjs'],
		// The UMD wrapper forwards require to a factory, hiding its dependencies from esbuild.
		alias: { 'jsonc-parser': 'jsonc-parser/lib/esm/main.js' }
	});
for (const [src, dest] of [
	[upstream + '/out/courierprime', 'courierprime'],
	['src/fonts', 'fonts'],
	['src/icons/icone.png', 'icone.png'],
	['src/icons/icone.ico', 'icone.ico'],
	[upstream + '/out/noisetexture.png', 'noisetexture.png'],
	[upstream + '/node_modules/pdfkit/js/data', 'engine/data'],
	['notices/Adobe.txt', 'engine/data/readme.txt'],
	['vscode/extensions/theme-defaults/themes', 'themes'],
	...['index.html', 'preload.cjs', 'about.html', 'about.js', 'about.css', 'about-preload.cjs', 'welcome.html', 'welcome.js', 'welcome.css', 'welcome-preload.cjs', 'studio.css', 'pages.css'].map(f => ['src/' + f, f])
]) {
	if (existsSync(src)) cpSync(src, 'dist/' + dest, { recursive: true });
}
packTheme('dist/themes/orange-juice.vsix');
writeNotices([engineBuild, result, mainBuild], revision, version);
console.log(`Orange Writer • VS Code ${revision.slice(0, 9)} • Better Fountain ${version} • ${sources.filter(p => p.startsWith('vscode/')).length} módulos do VS Code`);
