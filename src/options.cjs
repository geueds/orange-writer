// The Better Fountain settings, grouped for this app. Types, choices and
// defaults always come from the extension's own manifest.
const { contributes } = require('../.build/extension/package.json');

const definitions = {};
for (const { properties } of contributes.configuration) Object.assign(definitions, properties);
const defaults = Object.fromEntries(Object.entries(definitions).map(([key, { default: value }]) => [key, value]));

// The preview and the statistics follow each edit here, so there is nothing to refresh on save.
const live = ['fountain.general.refreshStatisticsOnSave', 'fountain.general.refreshPdfPreviewOnSave'];

const choices = {
	vscode: 'Cores do tema', paper: 'Papel', a4: 'A4', usletter: 'Carta (EUA)',
	none: 'Não mostrar', left: 'À esquerda', right: 'À direita', both: 'Dos dois lados'
};

const sections = [
	['Prévia', {
		'general.previewTheme': 'Cores da página',
		'general.previewTexture': 'Textura de papel',
		'general.synchronizedMarkupAndPreview': 'Rolar o texto e a prévia juntos'
	}],
	['Entre uma página e outra', {
		'pdf.splitDialog': 'Dividir diálogos entre páginas',
		'pdf.textMORE': 'Quando o diálogo é cortado',
		'pdf.textCONTD': 'Quando o personagem continua na página seguinte',
		'pdf.sceneContinuationBottom': 'Avisar no fim da página que a cena continua',
		'pdf.sceneContinuationTop': 'Avisar no topo da página que a cena continua',
		'pdf.textSceneContinued': 'Texto do aviso de cena',
		'pdf.eachSceneOnNewPage': 'Começar cada cena em uma nova página'
	}],
	['Página', {
		'pdf.printProfile': 'Tamanho do papel',
		'pdf.printTitlePage': 'Página de título',
		'pdf.showPageNumbers': 'Número da página',
		'pdf.pageHeader': 'Cabeçalho',
		'pdf.pageFooter': 'Rodapé',
		'pdf.watermark': 'Marca-d’água'
	}],
	['Cenas', {
		'pdf.emboldenSceneHeaders': 'Cabeçalhos de cena em negrito',
		'pdf.sceneNumbers': 'Números de cena',
		'pdf.doubleSpaceBetweenScenes': 'Espaço duplo entre cenas'
	}],
	['Personagens e diálogos', {
		'pdf.emboldenCharacterNames': 'Nomes de personagens em negrito',
		'pdf.showDialogueNumbers': 'Numerar os diálogos',
		'pdf.useDualDialogue': 'Diálogo simultâneo em duas colunas'
	}],
	['O que aparece na página', {
		'pdf.printHeaders': 'Cabeçalhos de cena',
		'pdf.printActions': 'Ação',
		'pdf.printDialogues': 'Diálogos',
		'pdf.printNotes': 'Notas',
		'pdf.printSynopsis': 'Sinopses',
		'pdf.printSections': 'Seções',
		'pdf.numberSections': 'Numerar as seções',
		'pdf.mergeEmptyLines': 'Juntar linhas vazias seguidas'
	}],
	['Marcadores do PDF', {
		'pdf.createBookmarks': 'Criar marcadores de seções e cenas',
		'pdf.invisibleSectionBookmarks': 'Incluir seções que não são impressas'
	}],
	['Escrita', {
		'general.numberScenesOnSave': 'Renumerar todas as cenas ao salvar',
		'general.parentheticalNewLineHelper': 'Enter sai dos parênteses e pula a linha'
	}]
].map(([title, labels]) => ({
	title,
	fields: Object.entries(labels).map(([name, label]) => {
		const { type, enum: values } = definitions['fountain.' + name];
		return { key: 'fountain.' + name, label, type, values: values?.map(value => ({ value, label: choices[value] })) };
	})
}));

function valid(key, value) {
	if (!Object.hasOwn(definitions, key)) return false;
	const { type, enum: values } = definitions[key];
	return typeof value === type && (!values || values.includes(value)) && (type !== 'string' || value.length <= 300);
}

// A missing or damaged entry falls back to the extension's default.
const complete = saved => Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, valid(key, saved?.[key]) ? saved[key] : value]));

module.exports = { sections, definitions, defaults, live, valid, complete };
