// A small TrueType font with only the given characters, so an exported page
// carries its own Japanese, Chinese or Korean letters without the whole font.
const { readFileSync } = require('node:fs');

const pad = data => Buffer.concat([data, Buffer.alloc(-data.length & 3)]);
function checksum(data) {
	let sum = 0;
	for (let i = 0; i < data.length; i += 4) sum = (sum + data.readUInt32BE(i)) >>> 0;
	return sum;
}

function subset(path, font, codes) {
	const file = readFileSync(path);
	const tables = {};
	for (let i = 0; i < file.readUInt16BE(4); i++) {
		const entry = 12 + 16 * i;
		const start = file.readUInt32BE(entry + 8);
		tables[file.toString('latin1', entry, entry + 4)] = file.subarray(start, start + file.readUInt32BE(entry + 12));
	}
	const long = tables.head.readInt16BE(50);
	const offset = id => long ? tables.loca.readUInt32BE(4 * id) : 2 * tables.loca.readUInt16BE(2 * id);
	const metrics = tables.hhea.readUInt16BE(34);

	// Some glyphs are built from others, which come along with a new number.
	const ids = new Map([[0, 0]]);
	const number = id => {
		if (!ids.has(id)) ids.set(id, ids.size);
		return ids.get(id);
	};
	const pairs = codes.map(code => [code, number(font.glyphForCodePoint(code).id)]);
	const outlines = [];
	const sizes = [];
	for (const id of ids.keys()) {
		const glyph = pad(Buffer.from(tables.glyf.subarray(offset(id), offset(id + 1))));
		if (glyph.length && glyph.readInt16BE(0) < 0) {
			for (let at = 10, more = true; more;) {
				const flags = glyph.readUInt16BE(at);
				glyph.writeUInt16BE(number(glyph.readUInt16BE(at + 2)), at + 2);
				at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
				more = flags & 0x20;
			}
		}
		outlines.push(glyph);
		const size = Buffer.alloc(4);
		const own = Math.min(id, metrics - 1);
		tables.hmtx.copy(size, 0, 4 * own, 4 * own + 2);
		const bearing = id < metrics ? 4 * id + 2 : 4 * metrics + 2 * (id - metrics);
		tables.hmtx.copy(size, 2, bearing, bearing + 2);
		sizes.push(size);
	}
	const loca = Buffer.alloc(4 * (outlines.length + 1));
	let end = 0;
	outlines.forEach((glyph, i) => loca.writeUInt32BE(end += glyph.length, 4 * (i + 1)));

	const cmap = Buffer.alloc(28 + 12 * pairs.length);
	cmap.writeUInt16BE(1, 2);
	cmap.writeUInt16BE(3, 4);
	cmap.writeUInt16BE(10, 6);
	cmap.writeUInt32BE(12, 8);
	cmap.writeUInt16BE(12, 12);
	cmap.writeUInt32BE(cmap.length - 12, 16);
	cmap.writeUInt32BE(pairs.length, 24);
	pairs.sort(([a], [b]) => a - b).forEach(([code, id], i) => {
		cmap.writeUInt32BE(code, 28 + 12 * i);
		cmap.writeUInt32BE(code, 32 + 12 * i);
		cmap.writeUInt32BE(id, 36 + 12 * i);
	});
	const changed = (name, change) => {
		const data = Buffer.from(tables[name]);
		change(data);
		return data;
	};
	const post = Buffer.alloc(32);
	tables.post.copy(post, 0, 0, 32);
	post.writeUInt32BE(0x30000, 0);
	const output = {
		'OS/2': tables['OS/2'], cmap, 'cvt ': tables['cvt '], fpgm: tables.fpgm, glyf: Buffer.concat(outlines),
		head: changed('head', data => { data.writeUInt32BE(0, 8); data.writeInt16BE(1, 50); }),
		hhea: changed('hhea', data => data.writeUInt16BE(outlines.length, 34)),
		hmtx: Buffer.concat(sizes), loca,
		maxp: changed('maxp', data => data.writeUInt16BE(outlines.length, 4)),
		name: tables.name, post, prep: tables.prep
	};
	const entries = Object.entries(output).filter(([, data]) => data);
	const power = Math.floor(Math.log2(entries.length));
	const header = Buffer.alloc(12 + 16 * entries.length);
	header.writeUInt32BE(0x10000, 0);
	header.writeUInt16BE(entries.length, 4);
	header.writeUInt16BE(16 << power, 6);
	header.writeUInt16BE(power, 8);
	header.writeUInt16BE(16 * entries.length - (16 << power), 10);
	const bodies = [];
	let at = header.length;
	entries.forEach(([tag, data], i) => {
		const body = pad(data);
		const entry = 12 + 16 * i;
		header.write(tag, entry, 'latin1');
		header.writeUInt32BE(checksum(body), entry + 4);
		header.writeUInt32BE(at, entry + 8);
		header.writeUInt32BE(data.length, entry + 12);
		bodies.push(body);
		at += body.length;
	});
	const result = Buffer.concat([header, ...bodies]);
	const head = header.length + bodies.slice(0, entries.findIndex(([tag]) => tag === 'head')).reduce((sum, body) => sum + body.length, 0);
	result.writeUInt32BE((0xB1B0AFBA - checksum(result)) >>> 0, head + 8);
	return result;
}

module.exports = { subset };
