// This is the complete list of VS Code editor contributions in Orange Writer.
import '../vscode/src/vs/editor/browser/coreCommands';
import '../vscode/src/vs/editor/contrib/clipboard/browser/clipboard';
import '../vscode/src/vs/editor/contrib/find/browser/findController';
import '../vscode/src/vs/editor/contrib/lineSelection/browser/lineSelection';
import '../vscode/src/vs/editor/contrib/wordOperations/browser/wordOperations';
import '../vscode/src/vs/editor/contrib/suggest/browser/suggestController';
import '../vscode/src/vs/editor/contrib/snippet/browser/snippetController2';
import '../vscode/src/vs/editor/contrib/tokenization/browser/tokenization';
import '../vscode/src/vs/base/browser/ui/codicons/codiconStyles';
export { editor, languages, Range } from '../vscode/src/vs/editor/editor.api';

// The search box keeps the words it was built with, so a new language needs a new one.
export function resetSearch(ed) {
	const search = ed.getContribution('editor.contrib.findController');
	if (!search?._widget) return;
	search.closeFindWidget();
	for (const name of ['_widget', '_findOptionsWidget']) {
		ed.removeOverlayWidget(search[name]);
		search[name].dispose();
		search[name] = null;
	}
}
