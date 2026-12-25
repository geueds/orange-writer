// No fim da página, "FADE IN:" se escreve quando a folha aparece. Depois o cursor desce e espera a primeira cena.
const folha = document.querySelector('.folha');
const inicio = folha.firstChild, frase = inicio.data;

function escrever(letras) {
	inicio.data = frase.slice(0, letras);
	if (letras < frase.length) setTimeout(escrever, 70 + Math.random() * 70, letras + 1);
	else setTimeout(() => folha.classList.remove('escrevendo'), 520);
}

// A folha está longe da vista quando a página abre, e ninguém vê o texto sumir para ser escrito.
if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
	inicio.data = '';
	folha.classList.add('escrevendo');
	new IntersectionObserver((entradas, observador) => {
		if (!entradas.at(-1).isIntersecting) return;
		observador.disconnect();
		setTimeout(escrever, 450, 1);
	}, { threshold: .5 }).observe(folha);
}
