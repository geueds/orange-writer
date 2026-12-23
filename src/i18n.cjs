// The interface is written in Portuguese, and each Portuguese text is the key of its translations.
// The main process and the page each load this module and are told which language to use.
const languages = {
	'en-US': 'English (US)', 'pt-BR': 'Português (Brasil)', es: 'Español', fr: 'Français',
	de: 'Deutsch', ja: '日本語', 'zh-CN': '简体中文', ko: '한국어', ru: 'Русский'
};
const locales = {
	'en-US': require('./locales/en-US.json'), 'pt-BR': require('./locales/pt-BR.json'), es: require('./locales/es.json'),
	fr: require('./locales/fr.json'), de: require('./locales/de.json'), ja: require('./locales/ja.json'), 'zh-CN': require('./locales/zh-CN.json'),
	ko: require('./locales/ko.json'), ru: require('./locales/ru.json')
};
let current = 'pt-BR';

const primary = tag => tag.split(/[-_]/)[0].toLowerCase();
// The first of the person's languages that has a translation. English serves everyone else.
const match = preferred => preferred.map(tag => Object.keys(languages).find(id => primary(id) === primary(tag))).find(Boolean) ?? 'en-US';

function setLanguage(id) { current = Object.hasOwn(languages, id) ? id : 'en-US'; }
const t = (text, ...values) => (locales[current].texts[text] ?? text).replace(/\{(\d)\}/g, (mark, i) => values[i] ?? mark);
// Russian has one more plural, written before the usual one and a bar: "сцены|сцен".
const russian = new Intl.PluralRules('ru');
function plural(count, one, many) {
	if (current !== 'ru') return t(count === 1 || (count === 0 && current === 'fr') ? one : many, count);
	const form = russian.select(count);
	return form === 'one' ? t(one, count) : t(many, count).split('|')[form === 'few' ? 0 : 1];
}

module.exports = {
	languages, locales, match, setLanguage, t, plural,
	language: () => current,
	about: () => locales[current].about,
	// The editor's own search box and suggestions come in English.
	editorText: text => locales[current].editor[text]
};
