// A demonstração mostra a interface do app com um roteiro fixo. Não há editor aqui:
// escrever, abrir, salvar e exportar só existem no aplicativo.
for (const modelo of document.querySelectorAll('template[shadowrootmode]')) {
	modelo.parentNode.attachShadow({ mode: 'open' }).append(modelo.content);
}
const demo = document.getElementById('demo');
const $ = selector => demo.shadowRoot.querySelector(selector);
const $$ = selector => demo.shadowRoot.querySelectorAll(selector);
const janela = $('.app'), lateral = $('aside'), roteiro = $('#writing'), paginas = $('#pages'), aviso = $('#toast');
const modos = document.querySelectorAll('[data-modo]'), temas = document.querySelectorAll('button[data-tema]');
// Os atalhos vêm escritos como no macOS. Nos outros sistemas o app usa Ctrl (shortcuts, em src/locale.js).
if (demo.dataset.sistema) for (const botao of $$('[title*="⌘"]')) {
	for (const nome of ['title', 'aria-label']) botao.setAttribute(nome, botao.getAttribute(nome).replace('⌘', 'Ctrl+'));
}
const marcar = (botoes, chave, valor) => { for (const b of botoes) b.setAttribute('aria-pressed', b.dataset[chave] === valor); };

function atualizar() {
	const foco = janela.classList.contains('focus');
	$('#preview').setAttribute('aria-pressed', !paginas.hidden);
	marcar(modos, 'modo', foco ? 'foco' : paginas.hidden ? 'editor' : 'previa');
	acompanhar();
}
// As linhas quebram em outro ponto quando a largura muda. A que está no topo continua no topo.
let ancora;
function semSair(mudar) {
	if (roteiro.clientHeight) {
		const topo = roteiro.scrollTop;
		const linha = [...$('.roteiro').children].find(no => no.offsetTop + no.offsetHeight > topo);
		ancora = topo > 0 && linha && { linha, resto: topo - linha.offsetTop };
	}
	mudar();
	if (roteiro.clientHeight) roteiro.scrollTo({ top: ancora ? ancora.linha.offsetTop + ancora.resto : 0, behavior: 'instant' });
}
// Em telas estreitas a lateral começa fechada e abre por cima do texto.
function mostrarLateral(sim) {
	lateral.hidden = !sim;
	lateral.classList.toggle('aberto', sim);
}
function mudarModo(modo) {
	janela.classList.toggle('focus', modo === 'foco');
	paginas.hidden = modo !== 'previa';
	lateral.hidden = modo === 'previa';
	lateral.classList.toggle('aberto', false);
	atualizar();
}
function mudarTema(tema) {
	demo.dataset.tema = tema;
	document.getElementById('escrita').dataset.tema = tema;
	marcar(temas, 'tema', tema);
}
function irPara(linha) {
	const alvo = roteiro.querySelector(`[data-line="${linha}"]`);
	roteiro.scrollTop = linha ? alvo.offsetTop - 55 : 0;
	const cenas = [...$$('[data-list=scenes] button')];
	const cena = cenas.filter(b => Number(b.dataset.line) <= linha).at(-1);
	for (const b of cenas) b.classList.toggle('active', b === cena);
	$('#cursor').textContent = demo.dataset.cursor.replace('{0}', linha + 1).replace('{1}', 1);
	for (const p of paginas.querySelectorAll('.current')) p.classList.toggle('current', false);
	paginas.querySelector(`.rows [data-line="${linha}"]`)?.classList.add('current');
	acompanhar();
}
// A prévia mostra o mesmo ponto do roteiro, como no app.
function acompanhar() {
	const impressa = paginas.querySelector('.current');
	if (!impressa || paginas.hidden) return;
	let topo = -24;
	for (let no = impressa; no && no !== paginas; no = no.offsetParent) topo += no.offsetTop;
	paginas.scrollTop = Number(impressa.dataset.line) ? topo : 0;
}
let relogio;
function avisar(texto) {
	aviso.textContent = texto;
	aviso.hidden = false;
	clearTimeout(relogio);
	relogio = setTimeout(() => { aviso.hidden = true; }, 3200);
}
const acoes = {
	sidebar: () => semSair(() => mostrarLateral(!lateral.offsetWidth)),
	focus: () => semSair(() => { janela.classList.toggle('focus'); atualizar(); }),
	preview: () => semSair(() => { paginas.hidden = !paginas.hidden; atualizar(); }),
	themes: () => {
		const atual = [...temas].findIndex(b => b.getAttribute('aria-pressed') === 'true');
		mudarTema(temas[(atual + 1) % temas.length].dataset.tema);
	}
};
janela.addEventListener('click', event => {
	const botao = event.target.closest('button');
	const linha = event.target.closest('#outline button, #pages [data-line]')?.dataset.line;
	if (linha) { irPara(Number(linha)); lateral.classList.toggle('aberto', false); }
	else if (!botao) return;
	else if (botao.id === 'margins') semSair(() => botao.setAttribute('aria-pressed', janela.classList.toggle('live-margins')));
	else if (botao.dataset.section) {
		$('nav .active').classList.toggle('active', false);
		botao.classList.add('active');
		for (const lista of $$('[data-list]')) lista.hidden = lista.dataset.list !== botao.dataset.section;
	} else (acoes[botao.dataset.action] ?? (() => avisar(demo.dataset.aviso)))();
});
for (const b of modos) b.onclick = () => semSair(() => mudarModo(b.dataset.modo));
for (const b of temas) b.onclick = () => mudarTema(b.dataset.tema);
