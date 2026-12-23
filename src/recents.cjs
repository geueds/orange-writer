// The screenplays opened or saved lately, the newest first.
const fs = require('node:fs/promises');
const path = require('node:path');

const most = 20;
let entries = [];

function load(saved) {
	entries = (Array.isArray(saved) ? saved : [])
		.filter(entry => entry && typeof entry.file === 'string' && path.isAbsolute(entry.file) && Number.isFinite(entry.opened))
		.map(({ file, title, opened }) => ({ file, title: String(title ?? ''), opened }))
		.sort((a, b) => b.opened - a.opened).slice(0, most);
}
function forget(file) { entries = entries.filter(entry => entry.file !== file); }
function remember(file, title = '', opened = Date.now()) {
	forget(file);
	entries = [{ file, title, opened }, ...entries].slice(0, most);
}

// A file on a disk that is not connected stays in the list, but is not shown.
// A network disk that does not answer counts as disconnected.
async function available() {
	const found = await Promise.all(entries.map(({ file }) => Promise.race([
		fs.access(file).then(() => true, () => false),
		new Promise(resolve => setTimeout(resolve, 1500, false).unref())
	])));
	return entries.filter((_, i) => found[i]);
}

// Two files with the same name also show their folders.
function labels(list) {
	const name = ({ file }) => path.basename(file);
	return list.map(entry => list.some(other => other !== entry && name(other) === name(entry))
		? name(entry) + ' — ' + path.basename(path.dirname(entry.file)) : name(entry));
}

module.exports = { load, remember, forget, clear() { entries = []; }, available, labels, data: () => JSON.stringify(entries, null, '\t') };
