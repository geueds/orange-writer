// Only the data types and editor operations used by Better Fountain's writing modules.
const { defaults } = require('./options.cjs');
const settings = {};
function configure(options) {
	for (const [key, value] of Object.entries(options)) {
		const split = key.lastIndexOf('.');
		(settings[key.slice(0, split)] ??= {})[key.slice(split + 1)] = value;
	}
}
configure(defaults);

class Position {
	constructor(line, character) { this.line = line; this.character = character; }
}
class Range {
	constructor(start, end) { this.start = start; this.end = end; }
}
class ThemeColor {
	constructor(id) { this.id = id; }
}
class MarkdownString {
	constructor(value = '') { this.value = value; }
	appendCodeblock(text) { this.value += '\n' + text; }
}

module.exports = {
	configure, Position, Range, ThemeColor, MarkdownString,
	CompletionItemKind: { Constant: 14, Text: 0, Keyword: 13 },
	extensions: { getExtension: () => ({ extensionPath: __dirname }) },
	window: { createTextEditorDecorationType: () => ({}) },
	workspace: { getConfiguration: group => settings[group] },
	parsedDocuments: new Map(),
	reportTelemetry() {},
	previews: [],
	list: async () => ({ 'Courier Prime': true }),
	listVariants: async () => []
};
