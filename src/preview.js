// The paginated preview. The engine sends each page as HTML and only the
// pages that changed are redrawn, which keeps long screenplays responsive.
import { api, $ } from './panels.js';

export function pagePreview(ed, jump) {
	const root = $('#pages');
	const sheets = [];
	let options = {};
	let lines = [];
	let request = 0;
	// Follow whichever side the person is using, so the two never push each other.
	let leader = 'editor';
	for (const event of ['pointerenter', 'wheel', 'pointerdown']) {
		root.addEventListener(event, () => { leader = 'pages'; }, { passive: true });
		$('#writing').addEventListener(event, () => { leader = 'editor'; }, { passive: true });
	}
	ed.onKeyDown(() => { leader = 'editor'; });
	const linked = () => !root.hidden && options['fountain.general.synchronizedMarkupAndPreview'];

	function index() {
		lines = [];
		for (const node of root.querySelectorAll('[data-line]')) {
			const line = Number(node.dataset.line);
			if (!lines.length || line > lines.at(-1).line) lines.push({ line, node });
		}
	}
	// The last entry at or before a position, found by halving the list.
	function search(test) {
		let low = 0;
		let high = lines.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (test(lines[middle])) low = middle + 1;
			else high = middle;
		}
		return Math.max(0, low - 1);
	}
	const top = ({ node }) => node.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;

	function followEditor() {
		if (!linked() || leader !== 'editor' || !lines.length) return;
		const line = (ed.getVisibleRanges()[0]?.startLineNumber ?? 1) - 1;
		if (line === 0) { root.scrollTop = 0; return; }
		const i = search(entry => entry.line <= line);
		const next = lines[i + 1];
		const start = top(lines[i]);
		const progress = next ? Math.min(1, (line - lines[i].line) / (next.line - lines[i].line)) : 0;
		root.scrollTop = start + (next ? (top(next) - start) * progress : 0) - 24;
	}
	function followPages() {
		if (!linked() || leader !== 'pages' || !lines.length) return;
		const i = search(entry => top(entry) <= root.scrollTop + 24);
		ed.setScrollTop(root.scrollTop < 24 ? 0 : ed.getTopForLineNumber(lines[i].line + 1));
	}
	function mark() {
		root.querySelector('.current')?.classList.remove('current');
		if (!linked() || !lines.length || !ed.getModel()) return;
		const { line, node } = lines[search(entry => entry.line < ed.getPosition().lineNumber)];
		if (line === ed.getPosition().lineNumber - 1) node.classList.add('current');
	}
	root.addEventListener('scroll', followPages, { passive: true });
	ed.onDidScrollChange(followEditor);
	ed.onDidChangeCursorPosition(mark);
	root.addEventListener('click', event => {
		event.preventDefault();
		if (!getSelection().isCollapsed) return;
		const node = event.target.closest('[data-line]');
		if (node) jump(Number(node.dataset.line));
	});

	async function draw() {
		if (root.hidden || !ed.getModel()) return;
		const id = ++request;
		const { pages, width, height, language } = await api.pages(ed.getValue(1));
		if (id !== request) return;
		root.lang = language ?? '';
		root.style.setProperty('--page-width', width);
		root.style.setProperty('--page-height', height);
		root.style.setProperty('--page-units', parseFloat(width));
		while (sheets.length > pages.length) sheets.pop().node.remove();
		pages.forEach((html, i) => {
			if (!sheets[i]) {
				const node = document.createElement('section');
				node.className = 'sheet';
				node.append(document.createElement('div'));
				node.firstChild.className = 'flow';
				root.append(node);
				sheets.push({ node });
			}
			if (sheets[i].html === html) return;
			sheets[i].html = html;
			sheets[i].node.firstChild.innerHTML = html;
		});
		index();
		mark();
	}
	return {
		draw,
		// Another screenplay came to the front.
		async change() {
			leader = 'editor';
			await draw();
			followEditor();
		},
		async toggle() {
			root.hidden = !root.hidden;
			await draw();
			followEditor();
		},
		configure(next) {
			options = next;
			root.classList.toggle('themed', options['fountain.general.previewTheme'] === 'vscode');
			root.classList.toggle('textured', options['fountain.general.previewTexture']);
			mark();
			return draw();
		}
	};
}
