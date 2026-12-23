// Match pairs before applying any style. A literal or unfinished marker must
// not switch the PDF writer's font for the rest of the screenplay.
const italic = 1;
const bold = 2;
const underline = 4;
const styles = new Map([['*', italic], ['**', bold], ['***', bold | italic], ['_', underline]]);

function emphasis(text) {
	const marks = [];
	const pending = new Map();
	for (const match of text.matchAll(/\\[*_]|\*+|_|\n/g)) {
		const [marker] = match;
		if (marker === '\n') {
			pending.clear();
			continue;
		}
		const start = match.index;
		const end = start + marker.length;
		const mark = { start, end, marker, toggle: 0 };
		marks.push(mark);
		const style = styles.get(marker);
		if (!style) continue;
		const canClose = start > 0 && !/\s/.test(text[start - 1]);
		if (canClose && pending.has(style)) {
			pending.get(style).toggle = mark.toggle = style;
			pending.delete(style);
		} else if (canClose && marker === '***' && pending.has(italic) && pending.has(bold)) {
			// A single *** can end an inner italic phrase and its outer bold phrase.
			pending.get(italic).toggle = italic;
			pending.get(bold).toggle = bold;
			pending.delete(italic);
			pending.delete(bold);
			mark.toggle = style;
		} else if (end < text.length && !/\s/.test(text[end])) {
			pending.set(style, mark);
		}
	}

	const runs = [];
	let offset = 0;
	let style = 0;
	for (const { start, end, marker, toggle } of marks) {
		if (start > offset) runs.push({ start: offset, text: text.slice(offset, start), style });
		if (toggle) {
			runs.push({ start, marker, text: '', style: style | toggle });
			style ^= toggle;
		} else {
			runs.push({ start, text: marker.replace(/^\\/, ''), style });
		}
		offset = end;
	}
	if (offset < text.length) runs.push({ start: offset, text: text.slice(offset), style });
	return runs;
}

function pdfMarkup(text) {
	if (!/[*_]/.test(text)) return text;
	return emphasis(text).map(run => run.marker || run.text.replace(/[*_]/g, '\\$&')).join('');
}

module.exports = { emphasis, pdfMarkup, italic, bold, underline };
