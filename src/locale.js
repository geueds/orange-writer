// Translates the texts written in index.html, now and again whenever the language changes.
import { setLanguage, language, editorText, t } from './i18n.cjs';

setLanguage(window.studio.language);
globalThis.translateEditor = editorText;

const slots = [];
const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (texts.nextNode()) {
	const node = texts.currentNode;
	const source = node.data.trim();
	if (source) slots.push([source, text => { node.data = text; }]);
}
for (const name of ['title', 'aria-label']) {
	for (const node of document.querySelectorAll('[' + name + ']')) {
		slots.push([node.getAttribute(name), text => {
			node.setAttribute(name, text);
			if (name === 'title' && node.dataset.icon) node.setAttribute('aria-label', text);
		}]);
	}
}
// The shortcuts are written for macOS. The other systems use Ctrl and spell the keys out.
export const shortcuts = text => window.studio.mac ? text : text.replace(/⌘(⇧?)/g, (_, shift) => shift ? 'Ctrl+Shift+' : 'Ctrl+');
export function translatePage() {
	document.documentElement.lang = language();
	// A shortcut in parentheses stays as it is.
	for (const [source, write] of slots) write(source.replace(/^(.+?)( \([^)]*\))?$/, (_, text, shortcut = '') => t(text) + shortcuts(shortcut)));
}
translatePage();
