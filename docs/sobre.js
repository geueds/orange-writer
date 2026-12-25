const get=id=>document.getElementById(id);
const append=(p,tag,txt)=>{const el=document.createElement(tag);el.textContent=txt;p.append(el);return el};
function link(parent,name,url){
 const el=append(parent,'a',name);
 el.href=url;el.target='_blank';el.rel='noopener noreferrer';
}
// Os créditos usam as traduções do app. Nomes ficam como estão, só as palavras que os ligam mudam.
const texts=JSON.parse(get('textos').textContent);
const t=text=>texts[text]??text;
const credit=text=>texts[text]??text.replaceAll(' e colaboradores',t(' e colaboradores')).replaceAll(' e ',t(' e '));
const licenses=new URL('licencas/',document.querySelector('script[src*="creditos.js"]').src);
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const groups=new Map();
for(const c of window.creditos){
 if(!groups.has(c.section)){
  const box=append(get('lista'),'details','');
  box.open=groups.size<2;
  const title=append(box,'summary',t(c.section));
  groups.set(c.section,{box,title,rows:[],open:box.open});
 }
 const group=groups.get(c.section);
 const row=append(group.box,'article','');
 const line=append(row,'div','');
 link(line,t(c.name),c.url);
 append(line,'small',credit(c.license));
 if(c.note)append(row,'p',credit(c.note));
 const docs=append(row,'div','');
 for(const file of c.texts)link(docs,t(file.startsWith('LICENSES.chromium')?'Avisos do Chromium':/notice/i.test(file)?'Avisos de terceiros':file.includes('LICENSE-CODE')?'Licença do código':file==='swc.txt'?'Licença do repositório':file.includes('Brotli-Google')?'Aviso do Google':'Texto da licença'),new URL(file,licenses));
 group.rows.push({row,text:normalize(Object.values(c).join(' ')+' '+row.textContent)});
}
function filter(){
 const q=normalize(get('busca').value.trim());
 let total=0;
 for(const [name,g] of groups){
  let visible=0;
  for(const item of g.rows){
   item.row.hidden=!item.text.includes(q);
   if(!item.row.hidden)visible++;
  }
  g.title.textContent=t(name)+' ('+visible+')';
  g.box.hidden=!visible;g.box.open=!!q||g.open;total+=visible;
 }
 get('count').textContent=total?t('Registros: {0}').replace('{0}',total):t('Nenhum resultado. Tente outro termo.');
}
get('busca').addEventListener('input',filter);
filter();
