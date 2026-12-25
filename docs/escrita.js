// O Live Margins funcionando na página. O trecho é digitado letra por letra e, a cada letra, todas as
// linhas são lidas de novo com as regras do app (layoutLines, em src/engine.cjs). Nada é gravado.
// Uma diferença, de propósito: aqui a rubrica já leva o nome para o meio. No app, só a fala leva.
const cena = /^(?:int|ext|est|int\.?\/ext|i\.?\/e)[. ]./i;
const nome = /^[^\p{Ll}]*\p{Lu}[^\p{Ll}]*$/u;

// O tipo de cada linha, que define a margem, e a cor que o app dá a ela.
function ler(linhas) {
	const lidas = [];
	let personagem, falando = false;
	linhas.forEach((linha, i) => {
		const lida = { tipo: '', cor: 't3' };
		lidas.push(lida);
		if (!linha) {
			// Depois de uma fala, a linha em que o cursor está já abre na margem do diálogo.
			if (falando && i === linhas.length - 1 && lidas[i - 1].tipo) lida.tipo = 'dialogue';
			falando = false;
		} else if (falando) {
			const rubrica = linha.startsWith('(');
			lida.tipo = rubrica ? 'parenthetical' : 'dialogue';
			lida.cor = rubrica && linha.endsWith(')') ? 'rubrica' : 't4';
			// Um nome sozinho ainda não é diálogo. O que vem embaixo confirma.
			personagem.tipo = 'character';
		} else if (cena.test(linha)) lida.cor = 't2';
		else if (nome.test(linha)) {
			lida.cor = 't1';
			falando = !!linhas[i + 1];
			// O cursor pode estar na linha logo abaixo do nome, ainda vazia.
			personagem = lida;
		}
	});
	return lidas;
}

const hospedeiro = document.getElementById('escrita');
const trecho = hospedeiro.shadowRoot.querySelector('.trecho');
const pronto = trecho.querySelector('.pronto');
const texto = Array.from(pronto.children, linha => linha.textContent).join('\n');
const margens = document.getElementById('margens'), escrever = document.getElementById('escrever');

let digitado, cursor, letras = 0, proxima, visivel = false, pausado = false;

function desenhar() {
	const linhas = texto.slice(0, letras).split('\n');
	ler(linhas).forEach(({ tipo, cor }, i) => {
		// As linhas continuam as mesmas. Só a classe muda, e a margem desliza até o lugar.
		const linha = digitado.children[i] ?? digitado.appendChild(document.createElement('div'));
		linha.className = tipo;
		const letra = document.createElement('span');
		letra.className = cor;
		letra.textContent = linhas[i];
		linha.replaceChildren(letra);
	});
	digitado.lastChild.append(cursor);
}

// O ritmo de quem escreve: respira na pontuação, no fim da linha e antes da fala.
function espera() {
	const anterior = texto[letras - 1];
	if (anterior === '\n') return texto[letras] === '\n' ? 160 : 620;
	return (/[.,!?)]/.test(anterior) && texto[letras] !== '.' ? 200 : 34) + Math.random() * 40;
}

function seguir() {
	clearTimeout(proxima);
	const andando = !!digitado && letras < texto.length && !pausado && visivel;
	trecho.classList.toggle('parado', !andando);
	escrever.textContent = escrever.dataset[!digitado || letras === texto.length ? 'repetir' : pausado ? 'continuar' : 'pausar'];
	if (!digitado) return;
	if (andando) {
		proxima = setTimeout(() => {
			letras++;
			desenhar();
			seguir();
		}, espera());
	} else if (letras === texto.length) {
		// No fim, o texto digitado dá lugar ao pronto, que é igual e pode ser copiado.
		proxima = setTimeout(() => {
			digitado.remove();
			digitado = undefined;
		}, 2400);
	}
}

function comecar() {
	digitado?.remove();
	digitado = document.createElement('div');
	digitado.className = 'roteiro digitado';
	digitado.setAttribute('aria-hidden', 'true');
	cursor = document.createElement('i');
	cursor.className = 'cursor';
	trecho.append(digitado);
	letras = 0;
	pausado = false;
	desenhar();
	seguir();
}

escrever.onclick = () => {
	if (!digitado || letras === texto.length) return comecar();
	pausado = !pausado;
	seguir();
};
margens.onclick = () => {
	// Sem as margens o texto ocupa menos linhas. A altura fica, para a página não pular.
	trecho.style.minHeight = trecho.classList.contains('live-margins') ? trecho.offsetHeight + 'px' : '';
	const ligadas = trecho.classList.toggle('live-margins');
	margens.setAttribute('aria-pressed', ligadas);
	margens.textContent = ligadas ? margens.dataset.desativar : margens.dataset.ativar;
};

// Começa quando o trecho aparece e espera quando ele sai da tela. Com movimento reduzido, só pelo botão.
let comecou = matchMedia('(prefers-reduced-motion:reduce)').matches;
new IntersectionObserver(([{ isIntersecting }]) => {
	visivel = isIntersecting;
	if (visivel && !comecou) {
		comecou = true;
		comecar();
	} else seguir();
}, { threshold: .5 }).observe(hospedeiro);
