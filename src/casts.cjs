// The gender chosen for each character. Fountain has no field for it, so the app
// remembers it by file and leaves the screenplay untouched.
const { existsSync } = require('node:fs');
const path = require('node:path');
const { genders } = require('./genders.cjs');

let casts = {};
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const clean = value => Object.fromEntries(Object.entries(isRecord(value) ? value : {}).filter(([, gender]) => genders.includes(gender)));

function load(saved) {
	casts = Object.fromEntries(Object.entries(isRecord(saved) ? saved : {}).filter(([, cast]) => isRecord(cast))
		.map(([file, { title, genders }]) => [file, { title: String(title ?? ''), genders: clean(genders) }]));
}

// A file renamed or moved outside the app keeps its choices, as long as only
// one missing file has the same title or the same name.
function find(file, title) {
	if (!file) return {};
	if (!casts[file]) {
		const moved = Object.keys(casts).filter(old =>
			((title && casts[old].title === title) || path.basename(old) === path.basename(file)) && !existsSync(old));
		if (moved.length !== 1) return {};
		casts[file] = casts[moved[0]];
		delete casts[moved[0]];
	}
	return { ...casts[file].genders };
}
function keep(file, title, chosen = {}) {
	if (!casts[file] && !Object.keys(chosen).length) return false;
	casts[file] = { title, genders: chosen };
	return true;
}
function assign(chosen, name, gender) {
	const next = { ...chosen };
	delete next[name];
	if (genders.includes(gender)) next[name] = gender;
	return next;
}

module.exports = { load, find, keep, assign, data: () => JSON.stringify(casts, null, '\t') };
