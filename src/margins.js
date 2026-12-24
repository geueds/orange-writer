import { editor, Range } from './editor.js';
import { print_profiles } from '../.build/extension/out/pdf/print.js';

let profile = print_profiles.a4;
let measure = profile.action.max;
const roles = ['character', 'parenthetical', 'dialogue', 'more'];

function dimensions(type, columns) {
	const scale = columns / measure;
	const left = (profile[type].feed - profile.action.feed) / profile.font_width;
	return {
		indent: Math.round(left * scale),
		end: Math.round((left + profile[type].max) * scale)
	};
}

export function margin(type, columns, length) {
	if (roles.includes(type)) return dimensions(type, columns);
	if (type === 'transition' || type === 'centered') {
		const space = Math.max(0, columns - length);
		return { indent: type === 'transition' ? space : Math.floor(space / 2), end: columns };
	}
}

export function liveMargins(ed, button) {
	let enabled = localStorage.liveMargins !== 'off';
	// What is known about each open screenplay.
	const layouts = new WeakMap();
	const decorations = new Map();

	function redraw() {
		const model = ed.getModel();
		if (!model) return;
		const { blocks, version } = layouts.get(model) ?? { blocks: [] };
		const columns = ed.getLayoutInfo().wrappingColumn;
		const next = new Map();
		if (enabled && columns > 1 && version === model.getVersionId()) {
			for (const block of blocks) {
				const line = block.line + 1;
				if (!Number.isInteger(line) || line > model.getLineCount()) continue;
				const width = model.getLineLength(line);
				const size = margin(block.type, columns, width);
				if (size?.indent && size.end > size.indent) next.set(line, size);
			}
		}

		// Reuse tracked lines across edits. Replacing all decorations on each
		// keystroke would reflow the entire screenplay and move the selection.
		const removed = [];
		for (const [id, size] of decorations) {
			const range = model.getDecorationRange(id);
			const wanted = range && next.get(range.startLineNumber);
			if (wanted && range.startColumn === 1 && wanted.indent === size.indent && wanted.end === size.end) {
				next.delete(range.startLineNumber);
			} else {
				removed.push(id);
				decorations.delete(id);
			}
		}
		if (!removed.length && !next.size) return;
		const additions = Array.from(next, ([line, { indent, end }]) => ({
			range: new Range(line, 1, line, 1),
			options: {
				description: 'fountain-live-margin', showIfCollapsed: true,
				stickiness: editor.TrackedRangeStickiness.GrowsOnlyWhenTypingBefore,
				before: {
					content: ' '.repeat(indent), cursorStops: editor.InjectedTextCursorStops.Right,
					attachedData: { fountainEnd: end }
				}
			}
		}));
		const ids = ed.deltaDecorations(removed, additions);
		let index = 0;
		for (const size of next.values()) decorations.set(ids[index++], size);
	}

	function configure() {
		button.setAttribute('aria-pressed', String(enabled));
		document.body.classList.toggle('live-margins', enabled);
		document.body.style.setProperty('--measure', measure);
		ed.updateOptions({
			wrappingStrategy: 'simple', wrappingIndent: enabled ? 'same' : 'none',
			wordWrap: enabled ? 'bounded' : 'on', wordWrapColumn: measure
		});
		redraw();
	}

	button.onclick = () => {
		enabled = !enabled;
		localStorage.liveMargins = enabled ? 'on' : 'off';
		configure();
		ed.focus();
	};
	ed.onDidLayoutChange(() => {
		const model = ed.getModel();
		if (model && layouts.get(model)?.version === model.getVersionId()) redraw();
	});
	// The editor clears its decorations from a screenplay that leaves the page.
	ed.onDidChangeModel(() => {
		decorations.clear();
		redraw();
	});
	configure();
	return {
		update(info) {
			const model = ed.getModel();
			layouts.set(model, { version: model.getVersionId(), blocks: info.margins });
			redraw();
		},
		setPaper(name) {
			if (profile === print_profiles[name]) return;
			profile = print_profiles[name];
			measure = profile.action.max;
			configure();
		}
	};
}
