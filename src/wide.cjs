// Japanese, Chinese and Korean in the printed pages. Courier Prime has no glyphs
// for them, so they come from other monospaced fonts that match its look.
const path = require('node:path');
const { subset } = require('./subset.cjs');

const cjk = '\\u2E80-\\u303E\\u3041-\\u30FF\\u3105-\\u312F\\u3190-\\u31FF\\u3220-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\uFE30-\\uFE4F\\uFF01-\\uFF60\\uFFE0-\\uFFE6\\u{20000}-\\u{323AF}';
// Symbols missing in Courier Prime that these fonts draw as wide as an ideograph.
const symbols = '\\u2015\\u2016\\u203B\\u203C\\u2047-\\u2049\\u2160-\\u217B\\u2190-\\u2193\\u2460-\\u24FF\\u25A0\\u25A1\\u25B2\\u25B3\\u25BC\\u25BD\\u25C6\\u25C7\\u25CB\\u25CE\\u25CF\\u2605\\u2606\\u2640\\u2642\\u2660-\\u266F';
const half = '\\uFF61-\\uFF9F';
const hangul = '\\uAC00-\\uD7A3\\u3131-\\u3163';
const wide = new RegExp(`[${cjk}${symbols}]`, 'u');
const korean = new RegExp(`[${hangul}]`, 'u');
const ideographic = new RegExp(`[${cjk}${symbols}${half}]`, 'u');
const other = new RegExp(`[${cjk}${symbols}${half}${hangul}]`, 'u');

// A Courier character is 0.6 em wide, an ideograph 1 em and a Korean syllable 0.88 em.
const cell = char => wide.test(char) ? 5 / 3 : korean.test(char) ? 22 / 15 : 1;
function cells(text) {
	if (!other.test(text)) return text.length;
	let width = 0;
	for (const char of text) width += cell(char);
	return width;
}

// Characters that do not start or end a line. Formatting marks stay with their text.
const noStart = /[、。，．・：；？！‼⁇⁈⁉）」』】〉》〕〗］｝〙〟’”ゝゞ々〻ーヽヾァィゥェォッャュョヮヵヶぁぃぅぇぉっゃゅょゎゕゖ…‥—―～〜゛゜｡､｣ﾞﾟｰ),.:;?!\]}*_\\]/u;
const noEnd = /[「『（【〈《〔〖［｛〘〝‘“｢(\[{*_\\]/u;

// Where to cut a line that is wider than max: at a space or beside an ideograph.
// Korean separates its words with spaces, like the European languages.
function breakAt(text, max) {
	let width = 0;
	let index = 0;
	let limit = 0;
	let found;
	let previous = '';
	for (const char of text) {
		if (width <= max + 1e-6) {
			limit = index;
			if (char === ' ') found = { end: index, next: index + 1 };
			else if (previous && previous !== ' ' && (ideographic.test(char) || ideographic.test(previous)) && !noStart.test(char) && !noEnd.test(previous)) {
				found = { end: index, next: index };
			}
		} else break;
		width += cell(char);
		index += char.length;
		previous = char;
	}
	return found ?? { end: limit, next: limit };
}

function wrap(text, max) {
	const lines = [];
	while (other.test(text) && cells(text) > max) {
		const { end, next } = breakAt(text, max);
		if (!next) break;
		lines.push(text.slice(0, end));
		text = text.slice(next);
	}
	return [...lines, text].join('\n');
}

const count = (text, pattern) => text.match(pattern)?.length ?? 0;
const kana = /[\u3041-\u3096\u30A1-\u30FA]/g;
const han = /\p{Script=Han}/gu;
const syllables = /[\uAC00-\uD7A3]/g;

// Korean has its own letters. The other two share ideographs, but only Japanese mixes them with kana.
function languageOf(text) {
	const phonetic = count(text, kana);
	const ideographs = count(text, han);
	if (count(text, syllables) > phonetic + ideographs) return 'ko';
	if (phonetic + ideographs) return phonetic * 5 >= ideographs ? 'ja' : 'zh-CN';
}

// Better Fountain only times Latin letters. It speaks 5.14 syllables a second,
// which is also the pace of Mandarin, at one syllable for each character.
// Japanese has 7.84 morae a second (Pellegrino et al., 2011): one for each kana,
// none for the small vowels that join the one before, and about two for each ideograph.
// Korean uses the mean of 17 languages, 6.63 syllables a second (Coupé et al., 2019).
// Cyrillic follows the rule for Latin letters, three for each syllable.
const syllable = 0.1945548;
const mora = 1 / 7.84;
function speechSeconds(text, language) {
	const cyrillic = count(text, /\p{Script=Cyrillic}/gu) / 3 * syllable;
	if (!language) return cyrillic;
	const joined = count(text, /[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/g);
	const ideographs = count(text, han);
	const spoken = language === 'ja'
		? (count(text, kana) + count(text, /ー/g) - joined + 2 * ideographs) * mora
		: (ideographs + count(text, kana)) * (language === 'ko' ? 1 / 6.63 : syllable);
	// Only pauses inside the line count, as in the other languages.
	const inside = text.trim().replace(/[\p{P}\s]+$/u, '');
	return cyrillic + spoken + count(text, syllables) / 6.63 + 0.75 * count(inside, /[。！？：]+/g) + 0.3 * count(inside, /[、，；]/g);
}

// Action runs at 20 Latin characters a second. The same action takes about 2.5
// times fewer characters in Japanese and Korean, and 3.5 times fewer in Chinese.
function actionSeconds(text, language) {
	return language ? count(text, new RegExp(`[${cjk}${symbols}${hangul}]`, 'gu')) * ((language === 'zh-CN' ? 3.5 : 2.5) - 1) / 20 : 0;
}

// The first font that has the character draws it, in the order of the language.
const families = { 'naemkung-typewriter': 'Naemkung Typewriter', 'biz-udmincho': 'BIZ UDMincho', 'lxgw-wenkai-mono': 'LXGW WenKai Mono' };
const order = language => language === 'zh-CN'
	? ['naemkung-typewriter', 'lxgw-wenkai-mono', 'biz-udmincho'] : ['naemkung-typewriter', 'biz-udmincho', 'lxgw-wenkai-mono'];
const fontFile = (id, strong) => path.join(__dirname, '../fonts', id, strong ? 'bold.ttf' : 'regular.ttf');

// One glyph for each character, in the middle of its own cell.
function layout(text) {
	const glyphs = [...text].map(char => this.glyphForCodePoint(char.codePointAt(0)));
	const positions = [...text].map((char, i) => {
		const xAdvance = cell(char) * 0.6 * this.unitsPerEm;
		return { xAdvance, yAdvance: 0, xOffset: (xAdvance - glyphs[i].advanceWidth) / 2, yOffset: 0 };
	});
	// PDFKit changes the scale of the positions before it reads the total.
	return { glyphs, positions, get advanceWidth() { return positions.reduce((sum, { xAdvance }) => sum + xAdvance, 0); } };
}

function openFonts(doc, language, strong) {
	const key = strong ? 'strong' : 'normal';
	doc.wideFonts ??= {};
	if (doc.wideFonts[key]) return doc.wideFonts[key];
	const { ascender, descender, lineGap } = doc.font('ScriptNormal')._font;
	return doc.wideFonts[key] = order(language).map(id => {
		const name = `Wide-${id}-${key}`;
		doc.registerFont(name, fontFile(id, strong));
		// Sharing the metrics of Courier Prime keeps both on the same baseline.
		const { font } = Object.assign(doc.font(name)._font, { ascender, descender, lineGap });
		return { name, font: Object.assign(font, { layout }) };
	});
}

// The @font-face rules for an exported page, with only the characters it uses.
function faces(html, language, open) {
	const rules = [];
	for (const strong of [false, true]) {
		let codes = [...new Set(html)].filter(char => other.test(char)).map(char => char.codePointAt(0));
		for (const id of order(language)) {
			if (!codes.length) break;
			const file = fontFile(id, strong);
			const font = open(file);
			const own = codes.filter(code => font.hasGlyphForCodePoint(code));
			codes = codes.filter(code => !own.includes(code));
			if (own.length) rules.push(`@font-face{font-family:'${families[id]}';font-weight:${strong ? 700 : 400};src:url(data:font/ttf;base64,${subset(file, font, own).toString('base64')})}`);
		}
	}
	return rules.join('\n');
}

// Splits a run of text by the font that can draw each character.
function parts(doc, part, language) {
	if (!other.test(part.text)) return [part];
	const strong = /Bold/.test(part.font);
	const fonts = openFonts(doc, language, strong);
	const result = [];
	for (const char of part.text) {
		const font = other.test(char) && fonts.find(({ font }) => font.hasGlyphForCodePoint(char.codePointAt(0)))?.name;
		const last = result.at(-1);
		if (last && last.font === (font || part.font)) last.text += char;
		// These fonts have no italics, so the letters are slanted, as browsers do.
		else result.push({ ...part, text: char, ...font && { font, oblique: /Oblique/.test(part.font) } });
	}
	return result;
}

function write(doc, language, text, x, y) {
	for (const part of parts(doc, { text, font: 'ScriptNormal' }, language)) {
		doc.font(part.font).text(part.text, x, y);
		x += doc.widthOfString(part.text);
	}
}

// Finds a character's name in the action. Japanese and Chinese have no spaces
// between words, but a katakana name does not end in the middle of a katakana word.
// Korean attaches particles to the name, and Russian changes its ending.
const particles = '이|가|은|는|을|를|의|와|과|도|만|에|게|서|께|한테|로|으로|랑|하고|야|아|여|씨|님|보다|처럼|까지|부터|조차|마저|라|고|다|였|었';
const endings = 'а|я|о|е|ё|и|ы|у|ю|й|ь|ом|ем|ём|ой|ей|ёй|ою|ею|ью|ого|его|ому|ему|ым|им|ый|ий|ая|яя|ую|юю';
const cyrillic = /^\p{Script=Cyrillic}/u;
const declined = name => name.split(/([^\p{L}]+)/u).map(word => {
	if (!cyrillic.test(word)) return RegExp.escape(word);
	const stem = word.replace(/(?:[ыи]й|[ая]я|[аяеёийоуыьэю])$/iu, '');
	return stem.length < 2 ? RegExp.escape(word) : `${RegExp.escape(stem)}(?:${endings})${stem === word ? '?' : ''}`;
}).join('');
const katakana = /[\u30A1-\u30FA\u30FC]/;
function mention(name) {
	const edge = char => korean.test(char) ? `[${hangul}]` : katakana.test(char) ? katakana.source : other.test(char) ? '' : `[[\\p{L}\\p{N}]--[${cjk}${half}${hangul}]]`;
	const before = edge(name.at(0));
	const after = korean.test(name.at(-1)) ? '' : edge(name.at(-1));
	const joined = after || !korean.test(name.at(-1)) ? '' : `(?=(?:${particles})*(?!${edge(name.at(-1))}))`;
	return new RegExp((before && `(?<!${before})`) + declined(name) + joined + (after && `(?!${after})`), 'iv');
}

module.exports = { cells, breakAt, wrap, languageOf, speechSeconds, actionSeconds, parts, write, faces, mention };
