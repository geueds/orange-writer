import { constants, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, renameSync, rmSync, existsSync, utimesSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const name = 'Orange Writer';
const { version } = JSON.parse(readFileSync('package.json'));
const dest = resolve('release', name + '.app');
const staging = mkdtempSync(resolve('.build', 'mac-'));
const bundle = staging + '/' + name + '.app';
const contents = bundle + '/Contents';
const resources = contents + '/Resources';
const plist = contents + '/Info.plist';
mkdirSync('release',{recursive:true});
cpSync('node_modules/electron/dist/Electron.app', bundle, {recursive:true,verbatimSymlinks:true,mode:constants.COPYFILE_FICLONE});
renameSync(contents + '/MacOS/Electron', contents + '/MacOS/' + name);
for (const [key,value] of Object.entries({CFBundleDisplayName:name,CFBundleName:name,CFBundleExecutable:name,CFBundleIdentifier:'app.orangewriter',CFBundleVersion:version,CFBundleShortVersionString:version,CFBundleIconFile:'orange.icns'})) {
	execFileSync('plutil',['-replace',key,'-string',value,plist]);
}
execFileSync('plutil',['-replace','CFBundleDocumentTypes','-json',JSON.stringify([{CFBundleTypeName:'Fountain',CFBundleTypeRole:'Editor',CFBundleTypeExtensions:['fountain','spmd']}]),plist]);
cpSync('src/icons/macos.icns',resources + '/orange.icns');
rmSync(resources + '/electron.icns');
// Each build has its own folder. An open app keeps the files it started with, and the next launch uses the new ones.
const build = 'dist-' + Date.now().toString(36);
cpSync('dist',resources + '/app/' + build,{recursive:true});
if (spawnSync('pgrep',['-f',dest + '/Contents/MacOS/']).status === 0) {
	const current = dest + '/Contents/Resources/app/';
	for (const entry of readdirSync(current,{withFileTypes:true})) {
		if (entry.isDirectory()) cpSync(current + entry.name,resources + '/app/' + entry.name,{recursive:true});
	}
}
writeFileSync(resources + '/app/package.json',JSON.stringify({name:'orange-writer',productName:name,version,main:build + '/main.cjs'}));
execFileSync('codesign',['--force','--deep','--sign','-',bundle],{stdio:'inherit'});
// Only what is inside the bundle changes, so the Dock keeps pointing at the same app.
const previous = staging + '/previous';
if (existsSync(dest)) {
	renameSync(dest + '/Contents', previous);
	try { renameSync(contents, dest + '/Contents'); }
	catch (error) { renameSync(previous, dest + '/Contents'); throw error; }
} else renameSync(bundle, dest);
utimesSync(dest, new Date(), new Date());
// Each run keeps the app it replaced. The older ones go away, except one that is still open.
const inUse = spawnSync('lsof',['-Fn','-c','Orange','-c','Electron'],{encoding:'utf8',maxBuffer:2 ** 28}).stdout ?? '';
for (const folder of readdirSync('.build').filter(folder => folder.startsWith('mac-')).map(folder => resolve('.build',folder))) {
	if (folder !== staging && !inUse.includes(folder + '/')) rmSync(folder,{recursive:true,force:true});
}
console.log(dest);
