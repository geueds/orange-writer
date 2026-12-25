process.chdir(require('node:path').resolve(__dirname, '..'));
const {app, BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const engine=require('../dist/engine/better.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.setPath('userData',path.resolve('.build/site-images'));
app.commandLine.appendSwitch('force-device-scale-factor','2');
app.dock?.hide();
const text=fs.readFileSync('src/examples/pt-BR.fountain','utf8').split('\n').slice(3).join('\n');
const {defaults}=require('../src/options.cjs');
const options={...defaults,'fountain.general.previewTheme':'paper'};
ipcMain.handle('start',()=>({themes:[],options}));
ipcMain.handle('analyze',(_, ...args)=>engine.analyze(...args));
ipcMain.handle('pages',(_, ...args)=>engine.pages(...args));
let view;
setTimeout(()=>app.exit(1),16000).unref();
app.whenReady().then(async()=>{
 view=new BrowserWindow({show:false,width:1100,height:730,webPreferences:{offscreen:true,additionalArguments:['--language=pt-BR'],preload:path.resolve('dist/preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const page=view.webContents;
 ipcMain.once('studio-ready',async()=>{
  await page.insertCSS('body::after{position:absolute;content:"";left:18px;top:20px;background:#ff6058;border-radius:50%;width:14px;height:14px;box-shadow:23px 0 #ffc139,46px 0 #29c940}.cursors-layer{display:none}');
  page.send('document',{id:1,text,info:engine.analyze(text)});
  page.send('tabs',{active:1,list:[{id:1,name:'A última sessão.fountain',dirty:false}]});
  async function save(name){
   await wait(650);
   const image=await page.capturePage();
   console.log(name,image.getSize());
   fs.mkdirSync('.build/capturas',{recursive:true});
   fs.writeFileSync('.build/capturas/'+name+'.png',image.toPNG());
  }
  await save('editor');
  view.setSize(1380,850);
  page.send('action','sidebar');
  page.send('action','preview');
  await save('previa');
  page.send('action','preview');
  page.send('action','focus');
  view.setSize(1100,730);
  await save('foco');
  app.exit();
 });
 await view.loadFile(path.resolve('dist/index.html'));
});
