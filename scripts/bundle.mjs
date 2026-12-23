// What the Windows and Linux packages share: the Electron of that system with the app inside.
// Everything stays in memory until it is written, so each package can be made on any system.
import { downloadArtifact } from '@electron/get';
import { unzipSync } from 'fflate';
import { chmodSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);
export const name = 'Orange Writer';
export const { version } = require('../package.json');
// The same identity as on macOS. Linux uses it to match the window with its entry in the menu.
export const identity = 'app.orangewriter';

// The architecture comes from the command line. Without one, it is this computer's when
// the package is for the same system, and x64 otherwise.
export function architecture(platform) {
	const arch = process.argv[2] ?? (process.platform === platform ? process.arch : 'x64');
	if (!['x64', 'arm64'].includes(arch)) throw new Error('Arquitetura inválida: ' + arch + '. Use x64 ou arm64.');
	return arch;
}

// Returns the files of the app by path. The download is kept in Electron's own cache.
export async function bundle(platform, arch) {
	const zip = await downloadArtifact({
		version: require('electron/package.json').version, artifactName: 'electron', platform, arch, checksums: require('electron/checksums.json')
	});
	const files = {};
	for (const [path, data] of Object.entries(unzipSync(readFileSync(zip)))) if (!path.endsWith('/')) files[path] = data;
	delete files['resources/default_app.asar'];
	files['LICENSE.electron.txt'] = files.LICENSE;
	delete files.LICENSE;
	for (const entry of readdirSync('dist', { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || entry.name === '.DS_Store') continue;
		const file = join(entry.parentPath, entry.name);
		files['resources/app/' + relative('.', file).split(sep).join('/')] = readFileSync(file);
	}
	files['resources/app/package.json'] = Buffer.from(JSON.stringify({
		name: 'orange-writer', productName: name, version, main: 'dist/main.cjs', desktopName: identity + '.desktop'
	}));
	return files;
}

// Leaves the app ready to open in a folder of release/.
export function unpack(folder, files, executables = []) {
	try { rmSync(folder, { recursive: true, force: true }); }
	catch (error) { throw new Error('Feche o ' + name + ' aberto em ' + folder + ' e tente de novo.', { cause: error }); }
	for (const [path, data] of Object.entries(files)) {
		const file = join(folder, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, data);
	}
	for (const path of executables) chmodSync(join(folder, path), 0o755);
}
