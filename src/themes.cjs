const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { parse } = require('jsonc-parser');
const { unzipSync, strFromU8 } = require('fflate');
const { t } = require('./i18n.cjs');

const maxBytes = 24 * 1024 * 1024;
const color = /^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i;
const namePart = /^[\w-]+$/;
const versionPart = /^\w[\w.+-]*$/;
const origin = 'https://open-vsx.org';
const textsFile = 'extension/package.nls.json';
const textKey = /^%(.+)%$/;
class NoColors extends Error {}

function readJson(text) {
	const errors = [];
	const value = parse(text, errors, { allowTrailingComma: true });
	if (errors.length || !value) throw new Error(t('JSON de tema inválido.'));
	return value;
}

// Extract color data only. Nothing from a VSIX is written as a file or loaded as a module.
// Font styles are left out on purpose: only the screenplay decides bold and italic.
function loadColors(read, file, depth = 0) {
	if (depth > 8) throw new Error(t('Tema com muitas referências.'));
	const source = readJson(read(file));
	const parent = source.include ? loadColors(read, path.posix.join(path.posix.dirname(file), source.include), depth + 1) : {};
	const colors = { ...parent.colors };
	for (const [key, value] of Object.entries(source.colors ?? {})) {
		if (/^[\w.-]+$/.test(key) && color.test(value)) colors[key] = value;
	}
	const tokens = [...(parent.tokens ?? [])];
	if (Array.isArray(source.tokenColors)) {
		for (const { scope, settings } of source.tokenColors) {
			if (!settings) continue;
			const style = {};
			if (color.test(settings.foreground)) style.foreground = settings.foreground;
			if (color.test(settings.background)) style.background = settings.background;
			const scopes = Array.isArray(scope) ? scope.filter(s => typeof s === 'string') : typeof scope === 'string' ? scope : '';
			tokens.push({ scope: scopes, settings: style });
		}
	}
	return { colors, tokens };
}

function extractThemes(data) {
	if (data.length > maxBytes) throw new Error(t('Pacote de tema maior que 24 MB.'));
	let size = 0;
	const files = unzipSync(data, { filter(entry) {
		if (!/^extension\/.+\.jsonc?$/i.test(entry.name)) return false;
		size += entry.originalSize;
		if (size > maxBytes) throw new Error(t('O conteúdo do tema é muito grande.'));
		return true;
	} });
	return readThemes(file => {
		if (!file.startsWith('extension/') || !Object.hasOwn(files, file)) throw new Error(t('Arquivo de cores ausente.'));
		return strFromU8(files[file]);
	});
}

function themeEntries(manifest) {
	const entries = manifest.contributes?.themes;
	const compatible = Array.isArray(entries) && entries.length <= 150
		? entries.filter(entry => typeof entry.path === 'string' && /\.jsonc?$/i.test(entry.path)) : [];
	if (!compatible.length) throw new NoColors(t('Este pacote não contém temas de cores compatíveis.'));
	return compatible;
}

// As in VS Code, a name such as %themeLabel% is a key to the package's own texts.
// Without a text for it there is no name, never the key itself.
function packageTexts(read) {
	let texts;
	return value => {
		const key = textKey.exec(value)?.[1];
		if (!key) return value;
		if (!texts) try { texts = readJson(read(textsFile)); } catch { texts = {}; }
		const text = texts[key]?.message ?? texts[key];
		return typeof text === 'string' ? text : '';
	};
}

// Every variant carries the name of the package that brought it.
const packageOf = id => String(id).split('/')[0];

function readThemes(read, limit) {
	const manifest = readJson(read('extension/package.json'));
	const text = packageTexts(read);
	const pkg = [manifest.publisher, manifest.name].join('.');
	const themes = [];
	let total = 0;
	for (const entry of themeEntries(manifest).slice(0, limit)) {
		const base = ['vs', 'vs-dark', 'hc-black', 'hc-light'].includes(entry.uiTheme) ? entry.uiTheme : 'vs-dark';
		const name = String(text(entry.label) || entry.id || text(manifest.displayName) || pkg).slice(0, 100);
		const theme = { id: pkg + '/' + entry.path, name, base, ...loadColors(read, path.posix.join('extension', entry.path)) };
		total += JSON.stringify(theme).length;
		if (total > maxBytes) throw new Error(t('As variantes do tema são muito grandes.'));
		themes.push(theme);
	}
	return themes;
}

// The app's own theme is a VSIX that comes with it. Being the first of the list makes it the default.
const ownThemes = () => extractThemes(fs.readFileSync(path.join(__dirname, 'themes', 'orange-juice.vsix')));

// What a window looks like before any theme has been chosen.
function defaultLook() {
	const [{ base, colors }] = ownThemes();
	const background = colors['editor.background'];
	return { dark: base !== 'vs', background, colors: {
		paper: background, ink: colors['editor.foreground'], rail: colors['sideBar.background'],
		accent: colors['orangeWriter.accent'], button: colors['button.background'], on: colors['button.foreground']
	} };
}

function builtinThemes() {
	return [...ownThemes(), ...[
		['2026-dark', 'Dark 2026', 'vs-dark'], ['2026-light', 'Light 2026', 'vs'],
		['dark_plus', 'Dark+', 'vs-dark'], ['light_plus', 'Light+', 'vs'],
		['hc_black', 'Alto contraste escuro', 'hc-black'], ['hc_light', 'Alto contraste claro', 'hc-light']
	].map(([id, name, base]) => ({
		id, name, base, ...loadColors(f => fs.readFileSync(path.join(__dirname, 'themes', f), 'utf8'), id + '.json')
	}))];
}

async function download(url, limit = maxBytes) {
	if (new URL(url).origin !== origin) throw new Error(t('Endereço fora do Open VSX.'));
	const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
	if (!response.ok) throw new Error(t('Open VSX indisponível ({0}).', response.status));
	const chunks = [];
	let received = 0;
	for await (const chunk of response.body) {
		received += chunk.length;
		if (received > limit) throw new Error(t('Resposta do Open VSX maior que o limite permitido.'));
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

async function search(query) {
	const params = new URLSearchParams({
		category: 'Themes', size: '40', query: String(query).slice(0, 120), sortBy: query ? 'relevance' : 'downloadCount', sortOrder: 'desc'
	});
	const { extensions } = JSON.parse(await download(origin + '/api/-/search?' + params));
	return extensions.filter(e => !e.deprecated && namePart.test(e.namespace) && namePart.test(e.name) && versionPart.test(e.version))
		.map(e => ({ id: e.namespace + '/' + e.name, version: e.version, name: e.displayName || e.name, author: e.namespace }));
}

function checkId(id) {
	const parts = String(id).split('/');
	if (parts.length !== 2 || !parts.every(p => namePart.test(p))) throw new Error(t('Identificador de tema inválido.'));
}

async function downloadPackage(id) {
	const { files } = JSON.parse(await download(origin + '/api/' + id + '/latest'));
	const data = await download(files.download);
	if (files.sha256) {
		const sha = (await download(files.sha256, 1024)).toString().trim().split(/\s+/)[0];
		if (createHash('sha256').update(data).digest('hex') !== sha) throw new Error(t('Falha na verificação do pacote.'));
	}
	return data;
}

// Read the manifest and the first color files straight from Open VSX. It
// serves them one by one, so a theme can be shown without its package.
const samples = new Map();
async function readSample(id, version, limit) {
	const files = new Map();
	const load = async file => {
		if (!file.startsWith('extension/')) throw new Error(t('Arquivo de cores ausente.'));
		if (files.has(file)) return;
		const url = [origin, 'vscode/unpkg', id, version, ...file.split('/').map(encodeURIComponent)].join('/');
		files.set(file, (await download(url, 4 * 1024 * 1024)).toString());
	};
	const loadColorFile = async (file, depth = 0) => {
		await load(file);
		const { include } = readJson(files.get(file));
		if (include && depth < 8) await loadColorFile(path.posix.join(path.posix.dirname(file), include), depth + 1);
	};
	let entries;
	try {
		await load('extension/package.json');
		entries = themeEntries(readJson(files.get('extension/package.json')));
		const wanted = entries.slice(0, limit);
		await Promise.all([
			...wanted.map(entry => loadColorFile(path.posix.join('extension', entry.path))),
			// A theme without its texts still has colors to show.
			wanted.some(entry => textKey.test(entry.label)) && load(textsFile).catch(() => {})
		]);
	} catch (error) {
		if (error instanceof NoColors) return { themes: [], total: 0 };
		// Open VSX does not serve single files for a few packages, such as Microsoft's own themes.
		const data = await downloadPackage(id);
		try {
			const themes = extractThemes(data);
			return { themes, total: themes.length };
		} catch (problem) {
			if (problem instanceof NoColors) return { themes: [], total: 0 };
			throw problem;
		}
	}
	return { themes: readThemes(file => {
		if (!files.has(file)) throw new Error(t('Arquivo de cores ausente.'));
		return files.get(file);
	}, limit), total: entries.length };
}

function sample(id, version, all) {
	checkId(id);
	if (!versionPart.test(version)) throw new Error(t('Versão de tema inválida.'));
	const key = [id, version, !!all].join('/');
	if (!samples.has(key)) {
		const request = readSample(id, version, all ? 150 : 3);
		samples.set(key, request);
		request.catch(() => samples.delete(key));
		if (samples.size > 150) samples.delete(samples.keys().next().value);
	}
	return samples.get(key);
}

async function install(id) {
	checkId(id);
	return extractThemes(await downloadPackage(id));
}

module.exports = { packageOf, builtinThemes, defaultLook, extractThemes, search, sample, install, maxBytes };
