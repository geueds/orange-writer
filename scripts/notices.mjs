import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
const read = path => readFileSync(path, 'utf8');
const pkg = root => JSON.parse(read(root + '/package.json'));
const safe = s => s.replace(/[^a-zA-Z0-9._-]/g, '_');
const ext = '.build/extension';
const out = 'site/licencas';
const modules = 'node_modules/';
const mit = read('notices/Afterwriting.txt').split('Permission is hereby')[1];
const declared = new Set(['dfa@1.2.0','@swc/helpers@0.3.17','base64-stream@1.0.0','brotli@1.3.3','textbox-for-pdfkit@0.2.1']);
function author(m) {
 return (m.author?.name || m.author || '').split('<')[0].trim();
}
function inventory(root, list) {
 for (const d of readdirSync(root,{withFileTypes:true})) {
  if (!d.isDirectory() || d.name.startsWith('.')) continue;
  const dir = root + '/' + d.name;
  if (d.name.startsWith('@')) { inventory(dir,list); continue; }
  if (existsSync(dir+'/package.json')) list.add(dir);
  if (existsSync(dir+'/node_modules')) inventory(dir+'/node_modules',list);
 }
}
export function writeNotices(builds, revision, version) {
 const paths = new Set();
 for (const build of builds) for (const output of Object.values(build.metafile.outputs)) {
  for (const [source,info] of Object.entries(output.inputs)) {
   const name = source.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
   if (name && info.bytesInOutput) paths.add(name[1]);
  }
 }
 paths.add(modules+'@vscode/codicons');
 const used = new Set(paths);
 inventory(ext+'/node_modules',paths);
 mkdirSync(out,{recursive:true});
 const catalog = [], files = new Set();
 function copy(path, name=basename(path)) {
  cpSync(path,out+'/'+name); files.add(name); return name;
 }
 function add(section, name, note, license, url, texts=[]) {
  catalog.push({section,name,note,license,url,texts});
 }
 const gh = project => 'https://github.com/'+project;
 const local = file => copy('notices/'+file+'.txt');
 const base = 'O editor e o formato', origins='Créditos do Better Fountain', runtime='Aplicativo e fontes';
 add(base,'Better Fountain '+version,'Piers Deseilligny','MIT',gh('piersdeseilligny/betterfountain'),[copy(ext+'/LICENSE.md','BetterFountain.txt')]);
 add(base,'Visual Studio Code · Code – OSS','Microsoft','MIT',gh('microsoft/vscode/tree/'+revision),[copy('vscode/LICENSE.txt','VSCode.txt'),copy('vscode/ThirdPartyNotices.txt','VSCode-notices.txt')]);
 add(base,'Fountain','John August, Stu Maschwitz e colaboradores','Especificação','https://fountain.io/');
 add(base,'Fountain para Sublime Text','Jonathan Poritsky','Em revisão',gh('poritsky/fountain-sublime-text'));
 add(base,'Fountain.js','Matt Daly','MIT',gh('mattdaly/Fountain.js'),[local('Fountain.js')]);
 add(base,'Afterwriting','Piotr Jamróz','MIT',gh('ifrost/afterwriting-labs'),[local('Afterwriting')]);
 add(runtime,'Courier Prime','Alan Dague-Greene, Dimka Novikov e Quote-Unquote Apps','SIL OFL 1.1','https://quoteunquoteapps.com/courierprime/',[local('CourierPrime')]);
 add(runtime,'Métricas AFM das 14 fontes básicas de PDF','Adobe Systems','Termos da Adobe',gh('matplotlib/matplotlib/tree/main/lib/matplotlib/mpl-data/fonts/pdfcorefonts'),[local('Adobe')]);
 add(runtime,'Courier Prime Sans','Alan Dague-Greene e Quote-Unquote Apps','SIL OFL 1.1',gh('quoteunquoteapps/CourierPrimeSans'),[copy('src/fonts/courier-prime-sans/LICENSE.md','CourierPrimeSans.txt')]);
 for (const [slug,desc,by,project] of [['biz-udmincho','BIZ UDMincho','Morisawa e colaboradores','googlefonts/morisawa-biz-ud-mincho'],['lxgw-wenkai-mono','LXGW WenKai Mono','LXGW e Fontworks','lxgw/LxgwWenKai'],['naemkung-typewriter','Naemkung Typewriter','Naemkung Company','naemkung-company/naemkung-typewriter']]) {
  add(runtime,desc,by,'SIL OFL 1.1',gh(project),[copy('src/fonts/'+slug+'/LICENSE.txt',desc.replaceAll(' ','')+'.txt')]);
 }
 const electron = pkg('node_modules/electron').version;
 if (electron !== '43.10.0') throw Error('Atualize as licenças do Node.js e Electron para a nova versão.');
 add(runtime,'Electron '+electron,'Electron e colaboradores','MIT e outras','https://www.electronjs.org/',[copy('node_modules/electron/dist/LICENSE','Electron.txt'),copy('node_modules/electron/dist/LICENSES.chromium.html')]);
 add(runtime,'Node.js 24.24.0','OpenJS Foundation e colaboradores','MIT e outras','https://nodejs.org/',[local('Node-24.24.0')]);
 add(origins,'jsdiff','Kevin Decker','BSD-3-Clause',gh('kpdecker/jsdiff'),[copy(ext+'/node_modules/diff/LICENSE','jsdiff.txt')]);
 add(origins,'D3','Mike Bostock e colaboradores','BSD-3-Clause',gh('d3/d3'),[local('d3')]);
 add(origins,'DataTables','SpryMedia e colaboradores','MIT','https://datatables.net/',[local('DataTables')]);
 add(origins,'jQuery','OpenJS Foundation e colaboradores','MIT','https://jquery.com/',[local('jquery')]);
 add(origins,'PDF.js','Mozilla e colaboradores','Apache-2.0',gh('mozilla/pdf.js'),[local('Apache-2.0')]);
 add(origins,'vscode-pdfviewer','tomoki1207 e colaboradores','MIT',gh('tomoki1207/vscode-pdfviewer'),[local('vscode-pdfviewer')]);
 add(origins,'Language Server Sample','Microsoft','MIT',gh('microsoft/vscode-extension-samples/tree/main/lsp-sample'),[local('vscode-extension-samples')]);
 const tool='Site e ferramentas de compilação';
 add(tool,'DM Sans',read('notices/DM-Sans.txt').split('\n')[0],'SIL OFL 1.1',gh('google/fonts/tree/main/ofl/dmsans'),[local('DM-Sans')]);
 // The fonts of the animated word on the site, all under the same license. One document carries every copyright notice.
 const signs=JSON.parse(read('notices/letreiros.json'));
 writeFileSync(out+'/Letreiros.txt',signs.map(f=>f.nome+'\n'+f.copyright.join('\n')).join('\n\n')+read('notices/DM-Sans.txt').replace(/^.*/,'\n').replace('This Font Software is','These fonts are'));
 files.add('Letreiros.txt');
 for (const f of signs) add(tool,f.nome,f.autor,'SIL OFL 1.1',gh('google/fonts/tree/main/ofl/'+f.nome.toLowerCase().replaceAll(' ','')),['Letreiros.txt']);
 add(tool,'esbuild '+pkg('node_modules/esbuild').version,'Evan Wallace','MIT',gh('evanw/esbuild'),[copy('node_modules/esbuild/LICENSE.md','esbuild.txt')]);
 add(tool,'resedit '+pkg('node_modules/resedit').version,'jet','MIT',gh('jet2jet/resedit-js'),[copy('node_modules/resedit/LICENSE','resedit.txt')]);
 const seen=new Set();
 const details={
  '@vscode/codicons':'Microsoft',
  'vscode-oniguruma':'Microsoft e K. Kosako',
  'lucide':'Lucide e colaboradores, Cole Bemis',
  'brotli':'Devon Govett e Google',
  '@swc/helpers':'강동윤'
 };
 for (const dir of [...paths].sort((a,b)=>Number(used.has(b))-Number(used.has(a)) || a.localeCompare(b))) {
  const m=pkg(dir), key=m.name+'@'+m.version, shipped=used.has(dir);
  if(seen.has(key)) continue;
  seen.add(key);
  const names=readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile() && /^(licen[sc]e|copying|notices?|thirdpartynotices)/i.test(f.name)).map(f=>f.name);
  const texts=names.map(f=>copy(dir+'/'+f,safe(key+'-'+f)+'.txt'));
  let license=m.license?.type || m.license || (m.name==='png-js'?'MIT':'Ver avisos');
  if (typeof license!=='string') license=JSON.stringify(license);
  if(m.name==='lucide') license='ISC e MIT';
  if(m.name==='@vscode/codicons' && shipped) license='CC BY 4.0 e MIT';
  const note=details[m.name] || author(m);
  if(!texts.length && key==='fontkit@1.9.0') texts.push(local('fontkit'));
  if(!texts.length && declared.has(key) && license==='MIT') {
   const filename=safe(key)+'.txt';
   writeFileSync(out+'/'+filename, key+'\nAuthor (package.json): '+author(m)+'\nLicense declared in package.json: MIT\nStandard MIT terms for reference. The package contains no standalone license file.\n\nPermission is hereby'+mit);
   files.add(filename); texts.push(filename);
  }
  if(m.name==='@swc/helpers') texts.push(local('swc'));
  if(m.name==='brotli') {
   const filename='Brotli-Google.txt';
   writeFileSync(out+'/'+filename,read(dir+'/dec/decode.js').split('*/')[0]+'*/\n'+read('notices/Apache-2.0.txt'));
   files.add(filename); texts.push(filename);
  }
  if(shipped && !texts.length) throw Error('Falta licença de '+key);
  add(shipped?'Dependências incluídas no app':'Outros pacotes do VSIX original',key,note,license,'https://www.npmjs.com/package/'+m.name+'/v/'+m.version,texts);
 }
 writeFileSync('site/creditos.js','window.creditos = '+JSON.stringify(catalog,null,1)+';\n');
 const dest='dist/sobre/';
 rmSync(dest,{recursive:true,force:true});
 mkdirSync(dest+'licencas',{recursive:true});
 for(const f of files) cpSync(out+'/'+f,dest+'licencas/'+f);
 cpSync('site/creditos.js',dest+'creditos.js');
 console.log('Créditos compartilhados • '+catalog.length+' registros • '+files.size+' documentos');
}
