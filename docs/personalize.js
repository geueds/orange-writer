// "Personalize" troca de letreiro sem parar, uma sílaba de cada vez: outra fonte, outro peso, outra cor.
// Cada arquivo de assets/letreiros tem só as letras da palavra. Os créditos estão em sobre.html.
const letreiros = {
	latin: ['shrikhand', 'caprasimo', 'chango', 'modak', 'lobster', 'rye', 'abrilfatface', 'bungee', 'monoton', 'unifrakturcook', 'alfaslabone', 'anton', 'pacifico', 'fascinateinline', 'sonsieone', 'playfairdisplay'],
	ru: ['lobster', 'pacifico', 'oi', 'delagothicone', 'ruslandisplay', 'rubikwetpaint', 'rubikbubbles', 'yesevaone', 'playfairdisplay'],
	ja: ['delagothicone', 'reggaeone', 'pottaone', 'rampartone', 'hachimarupop', 'mochiypopone', 'trainone', 'shipporiminchob1'],
	zh: ['zcoolkuaile', 'zcoolqingkehuangyou', 'zcoolxiaowei', 'mashanzheng', 'zhimangxing', 'liujianmaocao', 'notoserifsc'],
	ko: ['blackhansans', 'jua', 'eastseadokdo', 'kiranghaerang', 'yeonsung', 'blackandwhitepicture', 'bagelfatone', 'gasoekone']
};
const cores = ['#f25a00', '#e3122f', '#f5267a', '#1c9a35', '#649600', '#a8219c'];
const palavra = document.getElementById('personalize');
const silabas = palavra.dataset.silabas.split('·');
const lingua = document.documentElement.lang.slice(0, 2);
const escrita = Object.hasOwn(letreiros, lingua) ? lingua : 'latin';
const quieto = matchMedia('(prefers-reduced-motion:reduce)');
const sortear = lista => lista[Math.floor(Math.random() * lista.length)];
const entre = (menor, maior) => menor + Math.random() * (maior - menor);

let pecas = [], fila = [], proxima, visivel = false;

// A mesma altura de tinta em todas as fontes, um pouco maior que a do título. Só depois vem a largura.
const altura = escrita === 'latin' || escrita === 'ru' ? .98 : 1.08;
function medir(fontes) {
	const lapis = document.createElement('canvas').getContext('2d');
	return fontes.map(fonte => {
		lapis.font = `100px ${fonte}`;
		const { actualBoundingBoxAscent: sobe, actualBoundingBoxDescent: desce } = lapis.measureText(silabas.join(''));
		const tamanho = 100 * altura / (sobe + (altura > 1 ? desce : 0));
		return { fonte, tamanho, larguras: silabas.map(texto => lapis.measureText(texto).width / 100 * tamanho) };
	});
}

// Cada sílaba tem um lugar de largura fixa, e a fonte encolhe ou cresce para caber nele. Assim o resto do título não se mexe.
function montar(fontes) {
	const medidas = medir(fontes);
	const linha = document.createElement('span');
	linha.className = 'silabas';
	linha.setAttribute('aria-hidden', 'true');
	pecas = silabas.map((texto, i) => {
		const ordem = medidas.map(({ larguras }) => larguras[i]).sort((a, b) => a - b);
		const lugar = ordem[Math.floor(ordem.length / 2)];
		const estilos = medidas.map(({ fonte, tamanho, larguras }) => ({ fonte, tamanho: tamanho * Math.min(altura > 1 ? 1.05 : 1.25, lugar / larguras[i]) }));
		const espaco = linha.appendChild(document.createElement('span'));
		espaco.style.width = lugar.toFixed(3) + 'em';
		const letras = espaco.appendChild(document.createElement('span'));
		letras.textContent = texto;
		return { letras, estilos };
	});
	// Quem ouve a página recebe a palavra inteira.
	const inteira = document.createElement('span');
	inteira.className = 'escondido';
	inteira.textContent = palavra.textContent;
	palavra.replaceChildren(inteira, linha);
	// A largura da palavra em em, para ela caber numa tela estreita.
	linha.style.setProperty('--largura', [...linha.children].reduce((soma, { style }) => soma + parseFloat(style.width), 0).toFixed(2));
	pecas.forEach((_, i) => trocar(i));
}

// Nunca repete a fonte nem a cor que a sílaba já tinha, nem as das vizinhas.
function trocar(i) {
	const peca = pecas[i];
	const perto = [pecas[i - 1], peca, pecas[i + 1]].filter(Boolean);
	peca.estilo = sortear(peca.estilos.filter(({ fonte }) => !perto.some(({ estilo }) => estilo?.fonte === fonte)));
	peca.cor = sortear(cores.filter(cor => !perto.some(outra => outra.cor === cor)));
	const pouso = `rotate(${entre(-4, 4).toFixed(1)}deg)`;
	Object.assign(peca.letras.style, { fontFamily: peca.estilo.fonte, fontSize: peca.estilo.tamanho.toFixed(3) + 'em', color: peca.cor, transform: pouso });
	return pouso;
}

function seguir() {
	clearTimeout(proxima);
	if (!visivel || quieto.matches) return;
	proxima = setTimeout(() => {
		// Todas mudam uma vez, fora de ordem, antes de alguma mudar de novo.
		if (!fila.length) fila = pecas.map((_, i) => i).sort(() => Math.random() - .5);
		const i = fila.pop();
		const pouso = trocar(i);
		pecas[i].letras.animate([
			{ transform: `translateY(${sortear([-1, 1]) * entre(.14, .26)}em) rotate(${entre(-14, 14)}deg) scale(.7)` },
			{ transform: pouso }
		], { duration: 380, easing: 'cubic-bezier(.2,2,.4,1)' });
		seguir();
	}, entre(120, 230));
}

async function comecar() {
	const pedidos = letreiros[escrita].map(async nome => {
		const fonte = new FontFace('letreiro-' + nome, `url(${new URL(`assets/letreiros/${escrita}/${nome}.woff2`, import.meta.url)})`);
		document.fonts.add(await fonte.load());
		return fonte.family;
	});
	const fontes = (await Promise.allSettled(pedidos)).flatMap(({ value }) => value ?? []);
	// Sem fontes para revezar entre vizinhas, a palavra fica como está.
	if (fontes.length < 4) return;
	montar(fontes);
	new IntersectionObserver(([{ isIntersecting }]) => {
		visivel = isIntersecting;
		seguir();
	}).observe(palavra);
	quieto.addEventListener('change', seguir);
}
// As fontes só são buscadas quando o título está chegando.
new IntersectionObserver(([{ isIntersecting }], observador) => {
	if (!isIntersecting) return;
	observador.disconnect();
	comecar();
}, { rootMargin: '900px' }).observe(palavra);
