// O sistema de quem visita, para oferecer o download certo. Vazio em celular, tablet e no que o app não atende.
const aparelho = (() => {
	const { userAgent, userAgentData, maxTouchPoints } = navigator;
	const plataforma = userAgentData?.platform || navigator.platform || '';
	const nomes = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
	// O iPad se apresenta como Mac, mas tem tela de toque.
	const movel = userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile|CrOS/.test(userAgent) || (/Mac/.test(plataforma) && maxTouchPoints > 1);
	const sistema = movel ? '' : /^Win/.test(plataforma) ? 'windows' : /^Mac/i.test(plataforma) ? 'macos' : /Linux/.test(plataforma) ? 'linux' : '';
	return { nomes, sistema };
})();
// O botão de baixar da página inicial leva ao download e já diz para qual sistema.
// O da abertura muda antes de aparecer. O do fim da página ainda não existe nessa hora.
function rotular() {
	for (const botao of document.querySelectorAll('.frase [data-baixar],.convite [data-baixar]')) {
		if (aparelho.sistema) botao.querySelector('span').textContent = botao.dataset.baixar.replace('{0}', aparelho.nomes[aparelho.sistema]);
	}
}
rotular();
document.addEventListener('DOMContentLoaded', rotular);
