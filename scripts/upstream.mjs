import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { resolve, sep } from 'node:path';

export const revision = '367f87eb3d7d8fabac203cb22e1559a181d60030';
export const version = '1.14.3';
const hash = '8c418dc937bd8141fcc883c7bb5f1f958109cb5dc20d16cee57b87e1e785c005';
const file = 'vendor/betterfountain.vsix';
const command = (name, ...args) => execFileSync(name, args, { stdio: 'inherit' });

function check(vsix) {
	if (createHash('sha256').update(vsix).digest('hex') !== hash) {
		throw new Error('Falha na verificação SHA-256 do Better Fountain.');
	}
	return vsix;
}
export async function prepare() {
	// The Electron of this system. Its license texts are part of the credits.
	command(process.execPath, 'node_modules/electron/install.js');
	if (!existsSync('vscode/.git')) {
		command('git', 'init', 'vscode');
		// The build looks for whole lines of these files, so Windows must not change their endings.
		command('git', '-C', 'vscode', 'config', 'core.autocrlf', 'false');
		command('git', '-C', 'vscode', 'config', 'core.eol', 'lf');
		command('git', '-C', 'vscode', 'remote', 'add', 'origin', 'https://github.com/microsoft/vscode.git');
		command('git', '-C', 'vscode', 'fetch', '--depth=1', 'origin', revision);
		command('git', '-C', 'vscode', 'sparse-checkout', 'set', 'src/vs/editor', 'src/vs/platform', 'src/vs/base', 'extensions/theme-defaults');
		command('git', '-C', 'vscode', 'checkout', '--detach', revision);
	}
	if (execFileSync('git', ['-C', 'vscode', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== revision) {
		throw new Error('Revisão inesperada do VS Code. Consulte scripts/upstream.mjs.');
	}
	mkdirSync('vendor', { recursive: true });
	if (!existsSync(file)) {
		const response = await fetch(`https://open-vsx.org/api/piersdeseilligny/betterfountain/${version}/file/piersdeseilligny.betterfountain-${version}.vsix`);
		if (!response.ok) throw new Error('O Open VSX respondeu ' + response.status + ' ao baixar o Better Fountain.');
		writeFileSync(file, check(new Uint8Array(await response.arrayBuffer())));
	}
	const vsix = check(readFileSync(file));
	const root = resolve('.build/extension');
	for (const [name, content] of Object.entries(unzipSync(vsix))) {
		if (!name.startsWith('extension/') || name.endsWith('/')) continue;
		const dest = resolve('.build', name);
		if (!dest.startsWith(root + sep)) throw new Error('Caminho inválido no VSIX.');
		mkdirSync(resolve(dest, '..'), { recursive: true });
		writeFileSync(dest, content);
	}
}
