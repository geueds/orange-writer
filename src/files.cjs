const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { t } = require('./i18n.cjs');

const scriptExtensions = ['fountain', 'spmd'];
const isScript = file => scriptExtensions.includes(path.extname(file).toLowerCase().slice(1));
const digest = data => createHash('sha256').update(data).digest('hex');

function scriptName(file) {
	if (!path.extname(file)) return file + '.fountain';
	if (!isScript(file)) throw new Error(t('Use a extensão .fountain ou .spmd.'));
	return file;
}

async function openFile(file) {
	if (!isScript(file)) throw new Error(t('O Orange Writer abre apenas roteiros .fountain ou .spmd.'));
	const actual = await fs.realpath(file);
	if (!isScript(actual)) throw new Error(t('Destino fora dos formatos Fountain.'));
	const data = await fs.readFile(actual);
	const text = new TextDecoder('utf8', { fatal: true }).decode(data);
	if (text.includes('\0')) throw new Error(t('O arquivo não é um roteiro de texto.'));
	return { file: actual, text, hash: digest(data), bom: data.subarray(0, 3).equals(Buffer.from('\uFEFF')) };
}

// On Windows an antivirus or a cloud folder may hold the file for an instant.
async function replace(temp, file) {
	for (let wait = 20; ; wait *= 2) {
		try { return await fs.rename(temp, file); }
		catch (error) {
			if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || wait > 1000) throw error;
			await new Promise(resolve => setTimeout(resolve, wait));
		}
	}
}

async function writeAtomic(file, data) {
	const temp = path.join(path.dirname(file), '.fountain-' + randomUUID() + '.tmp');
	const old = await fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
	if (old && !old.isFile()) throw new Error(t('Selecione um arquivo regular.'));
	try {
		await fs.writeFile(temp, data, { flag: 'wx', mode: old?.mode ?? 0o600, flush: true });
		await replace(temp, file);
	} finally {
		await fs.unlink(temp).catch(() => {});
	}
}

async function saveScript(file, text, previous) {
	file = scriptName(file);
	if (previous?.file === file) {
		const current = await fs.readFile(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
		if (!current || digest(current) !== previous.hash) {
			throw new Error(t('O roteiro mudou no disco. Use Salvar como para preservar as duas versões.'));
		}
	}
	const data = Buffer.from((previous?.bom ? '\uFEFF' : '') + text);
	await writeAtomic(file, data);
	return { file, text, hash: digest(data), bom: previous?.bom };
}

module.exports = { isScript, scriptExtensions, scriptName, openFile, saveScript, writeAtomic };
