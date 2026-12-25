// O sistema de quem visita, para oferecer o download certo. Vazio em celular, tablet e no que o app não atende.
const aparelho = (() => {
	const { userAgent, userAgentData, maxTouchPoints } = navigator;
	const plataforma = userAgentData?.platform || navigator.platform || '';
	const nomes = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
	// Tablets com Android podem se apresentar como Linux, mas só têm a tela de toque.
	const android = /Android/.test(userAgent + plataforma) || (/Linux/.test(plataforma) && matchMedia('(hover:none) and (pointer:coarse)').matches);
	// O iPad se apresenta como Mac, mas tem tela de toque.
	const movel = android || userAgentData?.mobile || /iPhone|iPad|iPod|Mobile|CrOS/.test(userAgent) || (/Mac/.test(plataforma) && maxTouchPoints > 1);
	const sistema = movel ? '' : /^Win/.test(plataforma) ? 'windows' : /^Mac/i.test(plataforma) ? 'macos' : /Linux/.test(plataforma) ? 'linux' : '';
	// O desenho da janela na demonstração. O Android vê a do Windows. Vazio é a do macOS, que o iPhone e o iPad também veem.
	const janela = android ? 'windows' : sistema === 'macos' ? '' : sistema;
	return { nomes, sistema, janela };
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
// A página chama isto dentro de #demo, antes da janela, para ela já aparecer com o desenho certo.
function vestir(demo) {
	if (aparelho.janela) demo.dataset.sistema = aparelho.janela;
}
