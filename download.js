// Os arquivos vêm do release mais recente do GitHub, na hora em que a página abre. Publicar um release novo já muda
// o que a página oferece, sem mexer no site. Rascunhos e pré-lançamentos não contam como o mais recente.
(() => {
	const repositorio = 'https://github.com/geueds/orange-writer';
	const api = 'https://api.github.com/repos/geueds/orange-writer/releases/latest';
	const { nomes } = aparelho;
	const get = id => document.getElementById(id);
	const destaque = get('destaque'), titulo = destaque.querySelector('h1'), versao = get('versao'), baixar = get('baixar');
	const textos = destaque.dataset, geral = versao.textContent, lingua = document.documentElement.lang;
	const sistemas = destaque.querySelectorAll('.sistemas a');
	// O primeiro formato que o release tiver para o sistema vai no botão. Os outros ficam logo abaixo.
	const formatos = ['dmg', 'pkg', 'exe', 'msi', 'deb', 'rpm', 'appimage', 'zip', 'tar.gz'];
	let release, falhou = false, arm;

	function ler({ tag_name, published_at, assets }) {
		const arquivos = assets.flatMap(({ name, size, browser_download_url: url }) => {
			const formato = formatos.find(fim => name.toLowerCase().endsWith('.' + fim));
			const sistema = /macos|\.(dmg|pkg)$/i.test(name) ? 'macos' : /windows|\.(exe|msi)$/i.test(name) ? 'windows' : /linux|\.(deb|rpm|appimage)$/i.test(name) ? 'linux' : '';
			return formato && sistema ? [{ sistema, formato, arm: /arm64|aarch64/i.test(name), tamanho: size, url }] : [];
		});
		return { numero: tag_name.replace(/^v/, ''), data: published_at, arquivos };
	}

	function descrever({ sistema, formato, arm, tamanho }) {
		const processador = sistema === 'macos' ? (arm ? 'Apple silicon' : 'Intel') : arm ? 'ARM64' : textos.intel;
		const distribuicao = { deb: textos.debian, 'tar.gz': textos.distribuicoes }[formato];
		const megabytes = new Intl.NumberFormat(lingua, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 }).format(tamanho / 1e6).replace(/\s/g, '\u00a0');
		return [distribuicao, processador, '.' + formato, megabytes].filter(Boolean).join(' · ');
	}

	function mostrar() {
		const pedido = location.hash.slice(1);
		const sistema = Object.hasOwn(nomes, pedido) ? pedido : aparelho.sistema;
		const nome = nomes[sistema];
		titulo.textContent = sistema ? textos.titulo.replace('{0}', nome) : textos.escolha;
		get('arquivos').hidden = !sistema;
		get('outros').hidden = !sistema;
		for (const link of sistemas) link.hidden = link.hash === '#' + sistema;
		for (const passos of document.querySelectorAll('[data-para]')) passos.hidden = Boolean(sistema) && passos.dataset.para !== sistema;

		// O processador deste aparelho só diz algo sobre o sistema dele. Nos outros, vale o mais comum em cada um.
		const prefere = (sistema === aparelho.sistema ? arm : undefined) ?? sistema === 'macos';
		const ordem = arquivo => (arquivo.arm === prefere ? 0 : formatos.length) + formatos.indexOf(arquivo.formato);
		const [primeiro, ...resto] = (release?.arquivos ?? []).filter(arquivo => arquivo.sistema === sistema).sort((a, b) => ordem(a) - ordem(b));
		const falta = Boolean(sistema && release && !primeiro);
		const quando = release && `${textos.versao.replace('{0}', release.numero)} · ${new Date(release.data).toLocaleDateString(lingua, { dateStyle: 'long' })}`;
		versao.textContent = falta ? textos.falta.replace('{0}', release.numero).replace('{1}', nome) : quando ?? (!sistema ? geral : falhou ? textos.falha : textos.busca);

		baixar.href = primeiro?.url ?? repositorio + (falta ? '/releases' : '/releases/latest');
		baixar.querySelector('span').textContent = falta ? get('anteriores').textContent : baixar.dataset.baixar.replace('{0}', nome);
		get('arquivo').textContent = primeiro ? descrever(primeiro) : '';
		get('variantes').replaceChildren(...resto.map(arquivo => {
			const link = Object.assign(document.createElement('a'), { className: 'ow-elo', href: arquivo.url, textContent: descrever(arquivo) });
			const item = document.createElement('li');
			item.append(link);
			return item;
		}));
	}

	mostrar();
	addEventListener('hashchange', mostrar);
	// O sistema escolhido sai da lista, e o foco segue para o botão dele.
	for (const link of sistemas) link.addEventListener('click', () => setTimeout(() => baixar.focus({ preventScroll: true })));

	navigator.userAgentData?.getHighEntropyValues?.(['architecture']).then(({ architecture }) => {
		if (architecture) arm = architecture === 'arm';
		mostrar();
	}, () => {});
	if (/aarch64|arm64/i.test(navigator.userAgent + navigator.platform)) arm = true;

	// Se o GitHub não responder, vale a última resposta que este navegador recebeu.
	fetch(api, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) }).then(async resposta => {
		if (!resposta.ok) throw new Error('GitHub: ' + resposta.status);
		release = ler(await resposta.json());
		try { localStorage.release = JSON.stringify(release); } catch { /* Sem permissão para guardar, a página funciona igual. */ }
	}).catch(() => {
		falhou = true;
		try { release = JSON.parse(localStorage.release); } catch { /* Primeira visita: o botão leva ao GitHub. */ }
	}).then(mostrar);
})();
