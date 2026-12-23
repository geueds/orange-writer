// Makes the Linux version: a folder ready to use, the same folder in a .tar.gz for any
// distribution, and a .deb that also adds the app to the menu and opens .fountain files.
// node scripts/linux.mjs [x64|arm64]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { architecture, bundle, identity, name, unpack, version } from './bundle.mjs';

const require = createRequire(import.meta.url);
const texts = require('./site-textos.json');
const id = 'orange-writer';
const arch = architecture('linux');
const files = await bundle('linux', arch);
files[id] = files.electron;
delete files.electron;
const programs = [id, 'chrome-sandbox', 'chrome_crashpad_handler'];

// Tar archives are written here so that every file has the right owner and permissions, also when made on Windows.
function tar(entries) {
	const blocks = [];
	const add = (path, { data = Buffer.alloc(0), mode = 0o644, link = '', type = link ? '2' : '0' }) => {
		const header = Buffer.alloc(512);
		// A long path is split at a folder. The header has room for both parts.
		const cut = Buffer.byteLength(path) > 100 ? path.lastIndexOf('/', path.length - 2) : -1;
		const [prefix, base] = cut < 0 ? ['', path] : [path.slice(0, cut), path.slice(cut + 1)];
		if (Buffer.byteLength(base) > 100 || Buffer.byteLength(prefix) > 155) throw new Error('Caminho longo demais para o pacote: ' + path);
		const octal = (value, at, size) => header.write(value.toString(8).padStart(size - 1, '0'), at);
		header.write(base, 0);
		octal(mode, 100, 8);
		octal(0, 108, 8);
		octal(0, 116, 8);
		octal(data.length, 124, 12);
		octal(Math.floor(Date.now() / 1000), 136, 12);
		header.write('        ', 148);
		header.write(type, 156);
		header.write(link, 157);
		header.write('ustar\0' + '00', 257);
		header.write('root', 265);
		header.write('root', 297);
		header.write(prefix, 345);
		header.write(header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148);
		blocks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
	};
	const folders = new Set();
	for (const [path, entry] of Object.entries(entries)) {
		const parts = path.split('/');
		for (let i = 1; i < parts.length; i++) {
			const folder = parts.slice(0, i).join('/') + '/';
			if (folder !== './' && !folders.has(folder)) add(folder, { mode: 0o755, type: '5' });
			folders.add(folder);
		}
		add(path, entry);
	}
	return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
const app = (folder, sandbox) => Object.fromEntries(Object.entries(files).map(([path, data]) => [
	folder + path, { data, mode: path === 'chrome-sandbox' ? sandbox : programs.includes(path) ? 0o755 : 0o644 }
]));

const folder = `release/linux-${arch}/${id}`;
unpack(folder, files, programs);
const archive = `release/${id}-${version}-linux-${arch}`;
writeFileSync(archive + '.tar.gz', tar(app(id + '/', 0o755)));

// The app in the system's menu, in the same languages as its interface.
const comment = 'Escreva seu roteiro em Fountain.<br>Para Windows, macOS e Linux.';
const phrase = text => text.split('<br>')[0].replace(/[.。]$/, '');
const translations = Object.entries({ 'pt-BR': comment, ...texts[comment] }).map(([language, text]) => [language.replace('-', '_'), phrase(text)]);
const desktop = `[Desktop Entry]
Type=Application
Name=${name}
Comment=${phrase(texts[comment]['en-US'])}
${translations.map(([language, text]) => `Comment[${language}]=${text}`).join('\n')}
Exec=${id} %F
Icon=${identity}
Terminal=false
StartupNotify=true
StartupWMClass=${identity}
Categories=Office;WordProcessor;
MimeType=text/x-fountain;
`;
const mime = `<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
	<mime-type type="text/x-fountain">
		<comment>Fountain screenplay</comment>
		<comment xml:lang="pt_BR">Roteiro Fountain</comment>
		<sub-class-of type="text/plain"/>
		<glob pattern="*.fountain"/>
		<glob pattern="*.spmd"/>
	</mime-type>
</mime-info>
`;
// The .ico has a PNG of each size that the menus use.
const ico = readFileSync('src/icons/icone.ico');
const icons = Object.fromEntries(Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
	const at = 6 + 16 * i;
	const size = ico[at] || 256;
	const start = ico.readUInt32LE(at + 12);
	return [size, ico.subarray(start, start + ico.readUInt32LE(at + 8))];
}));
icons[512] = readFileSync('src/icons/icone.png');

const debian = { x64: 'amd64', arm64: 'arm64' }[arch];
const root = {
	// Without special permission for this file, Ubuntu does not let Chromium isolate the pages, and the app does not open.
	...app(`./usr/lib/${id}/`, 0o4755),
	['./usr/bin/' + id]: { link: `../lib/${id}/${id}`, mode: 0o777 },
	[`./usr/share/applications/${identity}.desktop`]: { data: Buffer.from(desktop) },
	[`./usr/share/mime/packages/${identity}.xml`]: { data: Buffer.from(mime) },
	...Object.fromEntries(Object.entries(icons).map(([size, data]) => [`./usr/share/icons/hicolor/${size}x${size}/apps/${identity}.png`, { data }]))
};
const control = `Package: ${id}
Version: ${version}
Architecture: ${debian}
Maintainer: ${name}
Installed-Size: ${Math.ceil(Object.values(root).reduce((sum, { data }) => sum + (data?.length ?? 0), 0) / 1024)}
Depends: libasound2t64 | libasound2, libatk-bridge2.0-0, libatk1.0-0, libatspi2.0-0, libc6, libcairo2, libcups2, libdbus-1-3, libexpat1, libgbm1, libglib2.0-0, libgtk-3-0, libnspr4, libnss3, libpango-1.0-0, libudev1, libx11-6, libxcb1, libxcomposite1, libxdamage1, libxext6, libxfixes3, libxkbcommon0, libxrandr2, xdg-utils
Recommends: git
Section: editors
Priority: optional
Description: Screenplay editor for the Fountain format
`;
// A .deb is an "ar" archive with three members: the format version, the description and the files.
function ar(members) {
	const blocks = [Buffer.from('!<arch>\n')];
	for (const [member, data] of Object.entries(members)) {
		const fields = [[member, 16], [Math.floor(Date.now() / 1000), 12], [0, 6], [0, 6], [100644, 8], [data.length, 10]];
		blocks.push(Buffer.from(fields.map(([value, size]) => String(value).padEnd(size)).join('') + '`\n'), data, Buffer.alloc(data.length % 2, '\n'));
	}
	return Buffer.concat(blocks);
}
const deb = `release/${id}_${version}_${debian}.deb`;
writeFileSync(deb, ar({ 'debian-binary': Buffer.from('2.0\n'), 'control.tar.gz': tar({ './control': { data: Buffer.from(control) } }), 'data.tar.gz': tar(root) }));
console.log([folder, archive + '.tar.gz', deb].join('\n'));
