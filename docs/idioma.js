// A entrada do site leva cada pessoa para a língua dela, como o app faz: a primeira das línguas
// do navegador que tiver tradução, ou inglês. Quem escolhe outra no menu volta sempre para ela.
let escolhida;
try { escolhida = localStorage.idioma; } catch { /* Sem permissão para guardar, vale o navegador. */ }
const entrada = document.currentScript.dataset.entrada?.split(' ');
if (entrada) {
	const base = codigo => codigo.split('-')[0].toLowerCase();
	const preferida = navigator.languages.map(codigo => entrada.find(id => base(id) === base(codigo))).find(Boolean);
	const pagina = location.pathname.split('/').pop() || 'index.html';
	location.replace((entrada.includes(escolhida) ? escolhida : preferida ?? 'en-US') + '/' + pagina + location.hash);
}
addEventListener('click', event => {
	const link = event.target.closest('.idiomas a');
	if (link) try { localStorage.idioma = link.hreflang; } catch { /* A página abre do mesmo jeito. */ }
	for (const menu of document.querySelectorAll('.idiomas[open]')) if (!menu.contains(event.target)) menu.open = false;
});
addEventListener('keydown', event => {
	const menu = event.key === 'Escape' && document.querySelector('.idiomas[open]');
	if (!menu) return;
	menu.open = false;
	menu.querySelector('summary').focus();
});
