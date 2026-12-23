// Draws the lines paginated by Better Fountain as HTML. It follows the same
// measures and rules as the extension's PDF writer, so the preview, the HTML
// file and the PDF break pages in the same place.
const { italic, bold, underline } = require('./emphasis.cjs');
const { regex } = require('../.build/extension/out/afterwriting-parser');
const { cells } = require('./wide.cjs');

const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The PDF uses 12 pt type, which makes one inch exactly 6 em.
const em = inches => +(inches * 6).toFixed(3) + 'em';
const toggles = { '*': italic, '**': bold, '***': italic | bold, '_': underline };

// Emphasis may start on one printed line and end on the next, so the state is kept between calls.
function inlineWriter() {
	let style = 0;
	let note = false;
	return (text, strong) => {
		let html = '';
		for (const part of text.replace(/\[\[/g, '*[[').replace(/\]\]/g, ']]*').split(/(\\\*|\*{1,3}|\\?_|\[\[|\]\])/)) {
			if (!part) continue;
			if (toggles[part]) { style ^= toggles[part]; continue; }
			if (part === '[[' || part === ']]') { note = part === '[['; continue; }
			const names = [
				(strong || style & bold) && 'b', style & italic && 'i', style & underline && 'u', note && 'note'
			].filter(Boolean).join(' ');
			const content = escape(part.replace(/^\\([*_])$/, '$1'));
			html += names ? `<span class="${names}">${content}</span>` : content;
		}
		return html;
	};
}

function titlePage(parsed) {
	const write = inlineWriter();
	const links = text => {
		let html = '';
		let offset = 0;
		for (const match of text.matchAll(regex.link)) {
			html += write(text.slice(offset, match.index));
			const label = write(match[3]);
			html += /^(https?:\/\/|mailto:)/i.test(match[6]) ? `<a href="${escape(match[6])}">${label}</a>` : label;
			offset = match.index + match[0].length;
		}
		return html + write(text.slice(offset));
	};
	return Object.entries(parsed.title_page).filter(([place, tokens]) => place !== 'hidden' && tokens.length).map(([place, tokens]) =>
		`<div class="title-${place}">` + tokens.toSorted((a, b) => a.index - b.index)
			.map(token => `<p data-line="${token.line}">${links(token.text)}</p>`).join('') + '</div>'
	).join('');
}

const hasTitlePage = parsed => Object.entries(parsed.title_page).some(([place, tokens]) => place !== 'hidden' && tokens.some(token => token.text));

function sectionNumbers() {
	const counts = [];
	return level => {
		counts.length = Math.min(counts.length, level);
		while (counts.length < level) counts.push(0);
		counts[level - 1]++;
		return counts.join('.');
	};
}

function drawPages({ parsed, config, print }) {
	const pages = [];
	if (config.print_title_page) pages.push(titlePage(parsed));
	const write = inlineWriter();
	const separate = text => inlineWriter()(text);
	const textRight = print.action.feed + print.action.max * print.font_width;
	const numberSection = sectionNumbers();
	const continuations = {};
	let rows;
	let count = 0;
	let extras;
	let page = 0;
	let scene;
	let level = 0;
	let numbered;
	let afterSection = false;

	const fixed = (name, left, top, html) => `<div class="${name}" style="left:${em(left)};top:${em(top)}">${html}</div>`;
	const alignRight = text => textRight - cells(text) * print.font_width;
	const finish = () => pages.push(extras + `<div class="rows" style="top:${em(print.top_margin)}">${rows}</div>`);
	function start(continued = '') {
		rows = '';
		count = 0;
		extras = '';
		page++;
		if (config.print_watermark) {
			const mark = config.print_watermark.replace(/_/g, '');
			const diagonal = Math.hypot(print.page_width, print.page_height) - 4;
			// A short word would grow past the edges of the page.
			const size = 1.667 * diagonal / Math.max(5, cells(mark.replace(/\*/g, ''))) * 6;
			const angle = Math.atan(print.page_height / print.page_width) * 180 / Math.PI;
			extras += `<div class="watermark" style="font-size:${size.toFixed(2)}em;--angle:${angle.toFixed(1)}deg">${separate(mark)}</div>`;
		}
		if (config.print_header) {
			const space = config.print_header.match(/^\s*/)[0].length >= continued.length ? '' : ' '.repeat(Math.ceil(cells(continued)) + 1);
			extras += fixed('running', 1.5, print.page_number_top_margin - 0.1, space + separate(config.print_header));
		}
		if (config.print_footer) extras += fixed('running', 1.5, print.page_height - 0.5, separate(config.print_footer));
		if (continued) extras += fixed('continued', print.action.feed, print.page_number_top_margin, escape(continued));
		if (config.show_page_numbers && page > 1) {
			const text = page + '.';
			extras += fixed('page-number', alignRight(text), print.page_number_top_margin, text);
		}
	}

	start();
	for (const line of parsed.lines) {
		const { type, token } = line;
		if (type === 'page_break') {
			const text = config.text_scene_continued || 'CONTINUED';
			if (config.scene_continuation_bottom && line.scene_split) {
				extras += fixed('continued', alignRight(`(${text})`), print.top_margin + print.font_height * (count + 2), escape(`(${text})`));
			}
			finish();
			let continued = '';
			if (config.scene_continuation_top && line.scene_split) {
				continuations[scene] = (continuations[scene] || 0) + 1;
				continued = (config.scenes_numbers !== 'none' && scene ? scene + ' ' : '') + text + ':'
					+ (continuations[scene] > 1 ? ` (${continuations[scene]})` : '');
				continued = continued.replace(/[*_]/g, '');
			}
			start(continued);
			continue;
		}
		count++;
		const source = token?.line == null ? '' : ` data-line="${token.line}"`;
		if (type === 'separator') {
			rows += `<div${source}></div>`;
			continue;
		}
		let { text } = line;
		let feed = print[type]?.feed || print.action.feed;
		let numbers = '';
		if (type === 'parenthetical' && !text.startsWith('(')) text = ' ' + text;
		if (type === 'transition') feed = alignRight(text);
		if (type === 'section') {
			level = token.level;
			feed += level * print.section.level_indent;
			if (config.number_sections) {
				if (numbered?.token !== token) numbered = { token, number: numberSection(level) };
				const first = token.lines[0] === line;
				text = (first ? numbered.number + '. ' : ' '.repeat(numbered.number.length + 2)) + text;
			}
		}
		if (type === 'synopsis') feed = afterSection ? feed + level * print.section.level_indent : print.action.feed;
		if (type === 'scene_heading' && config.embolden_scene_headers) text = '**' + text + '**';
		if (print[type]?.italic && text) text = '*' + text + '*';
		if (line.number) {
			scene = String(line.number);
			const strong = config.embolden_scene_headers ? ' b' : '';
			const place = left => `<span class="scene-number${strong}" style="left:${em(left)}">${escape(scene)}</span>`;
			if (/both|left/.test(config.scenes_numbers)) numbers += place(feed - (scene.length + 4) * print.font_width);
			if (/both|right/.test(config.scenes_numbers)) numbers += place(feed + (print.scene_heading.max + 1) * print.font_width);
		}
		const strong = kind => kind === 'character' && config.embolden_character_names;
		if (token?.dual) {
			for (const [i, right] of (line.right_column ?? []).entries()) {
				let left = print[right.type]?.feed || print.action.feed;
				left -= (left - print.left_margin) / 2;
				left += (print.page_width - print.right_margin - print.left_margin) / 2;
				numbers += `<span class="right" data-line="${right.token.line}" style="left:${em(left)};top:${i}em">${inlineWriter()(right.text, strong(right.type))}</span>`;
			}
			feed -= (feed - print.left_margin) / 2;
		}
		const place = type === 'centered' ? '' : ` style="padding-left:${em(feed)}"`;
		rows += `<div class="${type}"${source}${place}>${write(text, strong(type))}${numbers}</div>`;
		if (type === 'section') afterSection = true;
		else if (type !== 'synopsis') afterSection = false;
	}
	finish();
	return { pages, width: em(print.page_width), height: em(print.page_height) };
}

function htmlDocument({ pages, width, height, language }, { title, css, fonts, paper }) {
	return `<!DOCTYPE html>
<html${language ? ` lang="${language}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
${fonts}
${css}
body{margin:0;background:#ebeae8;font-size:min(16px,calc((100vw - 16px) / ${parseFloat(width)}))}
main{padding:24px 0;display:grid;gap:24px;justify-content:center}
.sheet{box-shadow:0 0 28px #0003}
@page{size:${paper};margin:0}
@media print{body{background:none;font-size:12pt}main{display:block;padding:0}.sheet{box-shadow:none;break-after:page}.sheet:last-child{break-after:auto}}
</style>
</head>
<body>
<main style="--page-width:${width};--page-height:${height}">
${pages.map(page => `<section class="sheet"><div class="flow">${page}</div></section>`).join('\n')}
</main>
</body>
</html>
`;
}

module.exports = { drawPages, htmlDocument, hasTitlePage };
