// Makes the Windows version: a folder ready to use and the same folder in a ZIP.
// node scripts/windows.mjs [x64|arm64]
import { zipSync } from 'fflate';
import { readFileSync, writeFileSync } from 'node:fs';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';
import { architecture, bundle, name, unpack, version } from './bundle.mjs';

const arch = architecture('win32');
const files = await bundle('win32', arch);

// The icon and the details that Windows shows in the file's properties and in the taskbar.
const program = NtExecutable.from(files['electron.exe']);
const resources = NtExecutableResource.from(program);
const icons = Data.IconFile.from(readFileSync('src/icons/icone.ico')).icons.map(icon => icon.data);
for (const { id, lang } of Resource.IconGroupEntry.fromEntries(resources.entries)) {
	Resource.IconGroupEntry.replaceIconsForResource(resources.entries, id, lang, icons);
}
const [details] = Resource.VersionInfo.fromEntries(resources.entries);
details.setFileVersion(version);
details.setProductVersion(version);
for (const language of details.getAllLanguagesForStringValues()) {
	details.setStringValues(language, {
		ProductName: name, FileDescription: name, InternalName: name, OriginalFilename: name + '.exe',
		CompanyName: name, LegalCopyright: '', FileVersion: version, ProductVersion: version
	});
}
details.outputToResourceEntries(resources.entries);
resources.outputResource(program);
files[name + '.exe'] = new Uint8Array(program.generate());
delete files['electron.exe'];

const folder = `release/windows-${arch}/${name}`;
unpack(folder, files);
const zip = `release/orange-writer-${version}-windows-${arch}.zip`;
writeFileSync(zip, zipSync(Object.fromEntries(Object.entries(files).map(([path, data]) => [name + '/' + path, data])), { level: 6 }));
console.log(folder + '\n' + zip);
