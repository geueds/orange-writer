const bridge = require('./bridge.cjs');
const { pdfMarkup } = require('./emphasis.cjs');
const { parse, regex } = require('../.build/extension/out/afterwriting-parser');
const { getFountainConfig } = require('../.build/extension/out/configloader');
const { GeneratePdf } = require('../.build/extension/out/pdf/pdf');
const pdfmaker = require('../.build/extension/out/pdf/pdfmaker');
const { print_profiles } = require('../.build/extension/out/pdf/print');
const { FountainCompletionProvider } = require('../.build/extension/out/providers/Completion');
const { updateSceneNumbers, overwriteSceneNumbers } = require('../.build/extension/out/utils');
const { drawPages, htmlDocument, hasTitlePage } = require('./pages.cjs');
const wide = require('./wide.cjs');
const pageStyle = require('./pages.css');
const fontkit = require('../.build/extension/node_modules/fontkit');
const fs = require('node:fs');
const path = require('node:path');
const completion = new FountainCompletionProvider();
// In this mode Better Fountain hands over the paginated lines without drawing a PDF.
pdfmaker.get_pdf_stats = options => options;
let config = getFountainConfig();

let cached;
function configure(options) {
	bridge.configure(options);
	config = getFountainConfig();
	cached = undefined;
}

function parsed(text) {
	if (cached?.text !== text) cached = { text, result: timed(parse(text, config, false), wide.languageOf(text)) };
	return cached.result;
}

// Adds the time of the text in other alphabets, which Better Fountain leaves out.
function timed(document, language) {
	for (const token of document.tokens) {
		if (token.type !== 'action' && token.type !== 'dialogue') continue;
		const text = token.text.replace(regex.note_inline, '');
		const extra = token.type === 'action' ? wide.actionSeconds(text, language) : wide.speechSeconds(text, language);
		if (!extra) continue;
		token.time = (token.time || 0) + extra;
		document[token.type === 'action' ? 'lengthAction' : 'lengthDialogue'] += extra;
	}
	return document;
}

function layoutLines(text, tokens, caretLine) {
	const lines = text.split(/\r\n?|\n/);
	const margins = [];
	const dialogueTypes = new Set(['character', 'dialogue', 'parenthetical', 'more']);
	let pendingCharacter;
	for (const token of tokens) {
		const { line } = token;
		if (!dialogueTypes.has(token.type)) pendingCharacter = undefined;
		if (line == null) continue;
		let type = token.type;
		// A cue and a parenthetical alone do not confirm spoken dialogue.
		if (type === 'character') {
			pendingCharacter = { line, type };
			continue;
		}
		if (type === 'dialogue' && lines[line].trimStart().startsWith('(')) type = 'parenthetical';
		if (pendingCharacter && type === 'dialogue' && token.text?.trim()) {
			margins.push(pendingCharacter);
			pendingCharacter = undefined;
		}
		if (dialogueTypes.has(type) || type === 'transition' || type === 'centered') {
			margins.push({ line, type });
		}
		if (dialogueTypes.has(type) && line + 1 === caretLine && lines[caretLine] === '') {
			margins.push({ line: caretLine, type: 'dialogue' });
		}
	}
	return margins;
}

// Better Fountain times each line of action and dialogue. Speech is the sum of
// a character's own lines. Screen time is the sum of the scenes where the
// character speaks or is named in the action.
function characterTimes(tokens) {
	const characters = new Map();
	const scenes = [{ seconds: 0, action: '', speakers: new Set() }];
	let speaker;
	for (const token of tokens) {
		if (token.type === 'scene_heading') scenes.push({ seconds: 0, action: '', speakers: new Set() });
		const scene = scenes.at(-1);
		if (token.type === 'character') {
			const name = token.text.replace(/^@/, '').replace(/\s*\(.*\)\s*\^?$/, '').replace(/[*_]/g, '').trim();
			if (!characters.has(name)) characters.set(name, { name, lines: [], speech: 0, screen: 0, scenes: 0 });
			speaker = characters.get(name);
			speaker.lines.push(token.line);
			scene.speakers.add(name);
		}
		if (token.type !== 'action' && token.type !== 'dialogue') continue;
		scene.seconds += token.time || 0;
		if (token.type === 'action') scene.action += token.text + '\n';
		else if (speaker) speaker.speech += token.time || 0;
	}
	const total = scenes.reduce((sum, { seconds }) => sum + seconds, 0);
	const percent = seconds => total ? Math.round(100 * seconds / total) : 0;
	return [...characters.values()].map(({ name, lines, speech }) => {
		const mention = wide.mention(name);
		const present = scenes.filter(scene => scene.speakers.has(name) || mention.test(scene.action));
		const screen = present.reduce((sum, { seconds }) => sum + seconds, 0);
		return {
			name, lines, scenes: present.length, speech, screen,
			speechPercent: percent(speech), screenPercent: percent(screen)
		};
	}).sort((a, b) => b.screen - a.screen || b.speech - a.speech);
}

// The title as plain text, on one line, with no formatting marks, notes or links.
function plainTitle({ title_page: page }) {
	const text = Object.values(page).flat().find(token => token.type === 'title')?.text ?? '';
	return text.replace(/\[\[[^]*?\]\]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.split('\n').map(line => line.trim().replace(/^>\s*(.*?)\s*<$/, '$1')).join(' ')
		.replace(/\\([*_])|[*_]/g, '$1').replace(/\s+/g, ' ').trim();
}

function analyze(text, caretLine) {
	const document = parsed(text);
	const { properties, lengthAction, lengthDialogue, tokens } = document;
	return {
		title: plainTitle(document),
		language: wide.languageOf(text),
		scenes: properties.scenes,
		margins: layoutLines(text, tokens, caretLine),
		characters: characterTimes(tokens),
		locations: [...properties.locations.values()].map(items => ({ name: items[0].name, lines: items.map(i => i.line) })),
		seconds: Math.round(lengthAction + lengthDialogue)
	};
}

function complete(text, line, character) {
	const lines = text.split('\n');
	const document = {
		uri: 'roteiro.fountain',
		getText: ({ start, end }) => {
			const from = Math.max(start.line, 0);
			const slice = lines.slice(from, end.line + 1);
			slice[slice.length - 1] = slice.at(-1).slice(0, end.character);
			return slice.join('\n').slice(start.character);
		}
	};
	bridge.parsedDocuments.set(document.uri, parsed(text));
	return completion.provideCompletionItems(document, new bridge.Position(line, character))
		.map(({ label, insertText, sortText, command }) => ({
			label, sortText, insertText: (insertText ?? label) + (command?.command === 'type' ? '\n' : '')
		}));
}

function numberScenes(text, overwrite) {
	let output = text;
	bridge.window.activeTextEditor = {
		document: { getText: () => text, lineCount: text.split('\n').length },
		edit: fn => fn({ replace: (_range, value) => { output = value; } })
	};
	try {
		(overwrite ? overwriteSceneNumbers : updateSceneNumbers)();
		return output;
	} finally {
		delete bridge.window.activeTextEditor;
	}
}

function printable(text) {
	// The pagination pass mutates its input, so never pass the document cached for editing.
	const document = parse(text, config, false);
	// Better Fountain consumes *, **, ***, and _ as font switches. Protect
	// literal markers before it wraps the text into separate printed lines.
	for (const token of [...document.tokens, ...Object.values(document.title_page).flat()]) {
		if (token.text) token.text = pdfMarkup(token.text);
		// The extension wraps the whole heading in **. A bold word inside it would switch bold off.
		if (token.type === 'scene_heading' && config.embolden_scene_headers) {
			token.text = token.text.replace(/\\\*|\*{2,3}/g, mark => ({ '**': '', '***': '*' })[mark] ?? mark);
		}
	}
	// The PDF writer wraps the title page only at spaces.
	const language = wide.languageOf(text);
	const paper = print_profiles[config.print_profile] ?? print_profiles.a4;
	const across = (paper.page_width - 2 * paper.right_margin) / paper.font_width;
	const columns = { tl: 3, tc: 3, tr: 3, bl: 2, br: 2, cc: 1 };
	for (const [place, count] of Object.entries(language ? columns : {})) {
		for (const token of document.title_page[place] ?? []) {
			token.unwrapped = token.text;
			token.text = token.text.split('\n').map(line => line.search(regex.link) < 0 ? wide.wrap(line, across / count) : line).join('\n');
		}
	}
	// Without title fields the extension would print an empty first page.
	return { document, options: { ...config, language, print_title_page: config.print_title_page && hasTitlePage(document) } };
}

const pages = text => {
	const { document, options } = printable(text);
	return { ...drawPages(GeneratePdf('$STATS$', options, { highlighted_changes: {} }, document)), language: options.language };
};

let fonts;
function html(text, title) {
	fonts ??= [['', 400, 'normal'], ['-bold', 700, 'normal'], ['-italic', 400, 'italic'], ['-bold-italic', 700, 'italic']].map(([name, weight, style]) => {
		const data = fs.readFileSync(path.join(__dirname, '../courierprime/courier-prime' + name + '.ttf'), 'base64');
		return `@font-face{font-family:'Courier Prime';font-weight:${weight};font-style:${style};src:url(data:font/ttf;base64,${data})}`;
	}).join('\n');
	const drawn = pages(text);
	const others = wide.faces(drawn.pages.join(''), drawn.language, file => fontkit.openSync(file));
	return htmlDocument(drawn, { title, css: pageStyle, fonts: fonts + '\n' + others, paper: config.print_profile === 'usletter' ? 'letter' : 'A4' });
}

async function pdf(text, { characters = [], changes = {} } = {}) {
	const { document, options } = printable(text);
	const result = await GeneratePdf('$PREVIEW$', options, { highlighted_characters: characters, highlighted_changes: changes }, document);
	return Buffer.from(result.data, 'base64');
}

module.exports = { configure, analyze, complete, numberScenes, pages, html, pdf };
