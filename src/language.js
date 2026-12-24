import { editor, languages, Range } from './editor.js';
import { MetadataConsts, TokenMetadata } from '../vscode/src/vs/editor/common/encodedTokenAttributes';
import { emphasis, italic, bold, underline } from './emphasis.cjs';
import { margin } from './margins.js';
import * as tm from 'vscode-textmate';
import * as onig from 'vscode-oniguruma';
import wasm from 'vscode-oniguruma/release/onig.wasm';
import syntax from '../.build/extension/syntaxes/fountain.tmLanguage.json';
import { contributes } from '../.build/extension/package.json';

export const paper = {
	id: 'paper', name: 'Papel', base: 'vs',
	colors: {
		'editor.background': '#FFFFFF', 'editor.foreground': '#252A29', 'editorCursor.foreground': '#206353',
		'editor.selectionBackground': '#CDE7DE', 'sideBar.background': '#F2F3EF', 'button.background': '#236354'
	},
	tokens: [
		{ scope: 'keyword.other.class, entity.name.section', settings: { foreground: '#1D6051' } },
		{ scope: 'keyword.other.title-page, constant.numeric', settings: { foreground: '#97612B' } },
		{ scope: 'entity.name.type, variable.other', settings: { foreground: '#78462A' } },
		{ scope: 'constant.character.escape, comment', settings: { foreground: '#73786F' } }
	]
};
let registry, grammar, tokenizer, samples, sampleGrammar;
const { id, aliases, extensions } = contributes.languages[0];
languages.register({ id, aliases, extensions });
languages.setLanguageConfiguration(id, {
	brackets: [['(', ')']],
	autoClosingPairs: ['()', '[]', '**', '__'].map(([open,close]) => ({open,close})),
	surroundingPairs: ['**','__','()','[]','""'].map(([open,close]) => ({open,close}))
});

// A theme only picks colors. Whatever font style it asks for is cleared, and
// the marks in the screenplay alone decide bold, italic and underline.
function styleTokens(line, tokens) {
	const plain = tokens.map((value, i) => i % 2 ? value & ~MetadataConsts.FONT_STYLE_MASK : value);
	if (!/[*_]/.test(line) || !plain.length) return plain;
	const runs = emphasis(line);
	if (!runs.some(run => run.style)) return plain;
	const result = [];
	let tokenIndex = 0;
	let runIndex = 0;
	let start = 0;
	while (start < line.length) {
		const { style } = runs[runIndex];
		let metadata = plain[tokenIndex + 1];
		if (style & italic) metadata |= MetadataConsts.ITALIC_MASK;
		if (style & bold) metadata |= MetadataConsts.BOLD_MASK;
		if (style & underline) metadata |= MetadataConsts.UNDERLINE_MASK;
		if (result.at(-1) !== metadata) result.push(start, metadata);
		const nextToken = plain[tokenIndex + 2] ?? line.length;
		const nextRun = runs[runIndex + 1]?.start ?? line.length;
		start = Math.min(nextToken, nextRun);
		if (start === nextToken) tokenIndex += 2;
		if (start === nextRun) runIndex++;
	}
	return Uint32Array.from(result);
}
languages.registerCompletionItemProvider(id, {
	triggerCharacters: [' ', '-', ':'],
	async provideCompletionItems(model, position, context, token) {
		const { lineNumber, column } = position;
		const line = model.getLineContent(lineNumber).slice(0, column - 1);
		if (context.triggerKind !== 0 && !/^(?:INT|EXT|EST|I\/E|INT\/EXT)\.|^[A-Za-z ]+:\s*$/i.test(line)) return;
		const prefix = line.match(/^(?:INT|EXT|EST|I\/E|INT\/EXT)\.\s+/i);
		const start = line.endsWith('-') || line.includes(':') ? column : prefix ? prefix[0].length + 1 : model.getWordUntilPosition(position).startColumn;
		const items = await window.studio.complete(model.getValue(1), lineNumber - 1, column - 1);
		if (token.isCancellationRequested) return;
		return { suggestions: items.filter(item => item.label.trim()).map(item => ({
			...item, kind: languages.CompletionItemKind.Text, range: new Range(lineNumber, start, lineNumber, column)
		})) };
	}
});

export async function initializeGrammar() {
	await onig.loadWASM(wasm.buffer);
	const create = () => new tm.Registry({
		onigLib: Promise.resolve({
			createOnigScanner: patterns => new onig.OnigScanner(patterns),
			createOnigString: text => new onig.OnigString(text)
		}),
		loadGrammar: async scope => scope === syntax.scopeName ? syntax : null
	});
	const load = source => source.loadGrammarWithConfiguration(syntax.scopeName, languages.getEncodedLanguageId(id), {});
	registry = create();
	grammar = await load(registry);
	// Samples color the same grammar with other themes, away from the open screenplay.
	samples = create();
	sampleGrammar = await load(samples);
}

export function baseColors({ base, colors }) {
	const dark = base === 'vs-dark' || base === 'hc-black';
	return {
		dark,
		background: colors['editor.background'] || (dark ? '#1e1e1e' : '#ffffff'),
		foreground: colors['editor.foreground'] || (dark ? '#dddddd' : '#222222')
	};
}
const themeSettings = (theme, { foreground, background }) => ({ settings: [{ settings: { foreground, background } }, ...theme.tokens] });

const sampleLines = [
	['scene', 'INT. DR. MELFI\'S WAITING ROOM - DAY #1#'], ['', ''],
	['action', 'THOMAS SOPRANO, 40, sits and waits. Uneasily. Staring confusedly at a vaguely erotic Klimpt reproduction. Inner door opens. DR. JENNIFER MELFI (attractive, 35) appears.'], ['', ''],
	['character', 'MELFI'], ['dialogue', 'Mr. Soprano?'], ['', ''],
	['scene', 'INT. DR. MELFI\'S OFFICE - DAY #2#'], ['', ''],
	['action', 'Melfi gestures Tommy to a choice of seating.'], ['', ''],
	['character', 'MELFI'], ['dialogue', 'Have a seat.']
];

// The scene is wider than its card, which cuts it, so the lines wrap out of sight.
// It always has the Live Margins, here as a percentage of its width.
export function paintSample(node, theme) {
	const base = baseColors(theme);
	node.classList.add('sample');
	node.style.backgroundColor = base.background;
	node.style.color = base.foreground;
	if (sampleGrammar) samples.setTheme(themeSettings(theme, base));
	const palette = samples?.getColorMap();
	const scene = document.createElement('div');
	node.replaceChildren(scene);
	let state = tm.INITIAL;
	scene.append(...sampleLines.map(([kind, line]) => {
		const row = document.createElement('div');
		const { indent, end } = margin(kind, 100) ?? { indent: 0, end: 100 };
		row.style.padding = `0 ${100 - end}% 0 ${indent}%`;
		if (!sampleGrammar) { row.textContent = line; return row; }
		const { tokens, ruleStack } = sampleGrammar.tokenizeLine2(line, state);
		state = ruleStack;
		for (let i = 0; line && i < tokens.length; i += 2) {
			const span = document.createElement('span');
			span.textContent = line.slice(tokens[i], tokens[i + 2]);
			span.style.color = palette[TokenMetadata.getForeground(tokens[i + 1])];
			row.append(span);
		}
		return row;
	}));
}

let applied;
// The colors of the interface around the text. A theme made for this app may set its
// accent apart from its buttons. In the others both are the same.
export function interfaceColors(theme) {
	const { background, foreground } = baseColors(theme);
	const button = theme.colors['button.background'] || '#246352';
	return {
		paper: background, ink: foreground, rail: theme.colors['sideBar.background'] || background,
		accent: theme.colors['orangeWriter.accent'] || button, button, on: theme.colors['button.foreground'] || '#ffffff'
	};
}
export function applyTheme(theme) {
	if (applied?.theme === theme && applied.ready === !!grammar) return;
	applied = { theme, ready: !!grammar };
	const { base, colors } = theme;
	const { dark, background, foreground } = baseColors(theme);
	for (const [key, value] of Object.entries(interfaceColors(theme))) document.documentElement.style.setProperty('--' + key, value);
	document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
	editor.defineTheme('studio', { base, inherit: true, colors, rules: [] });
	editor.setTheme('studio');
	if (!grammar) return;
	registry.setTheme(themeSettings(theme, { foreground, background }));
	languages.setColorMap(registry.getColorMap());
	tokenizer?.dispose();
	tokenizer = languages.setTokensProvider(id, {
		getInitialState: () => tm.INITIAL,
		tokenizeEncoded(line, state) {
			const { tokens, ruleStack } = grammar.tokenizeLine2(line, state, 30);
			return { tokens: styleTokens(line, tokens), endState: ruleStack };
		}
	});
}
