// Carries the undo history along when a screenplay moves to another window.
import { StandaloneServices } from '../vscode/src/vs/editor/standalone/browser/standaloneServices';
import { IUndoRedoService } from '../vscode/src/vs/platform/undoRedo/common/undoRedo';
import { SingleModelEditStackElement } from '../vscode/src/vs/editor/common/model/editStack';

export function takeHistory(model) {
	model.pushStackElement();
	return StandaloneServices.get(IUndoRedoService).getElements(model.uri).past
		.filter(step => step instanceof SingleModelEditStackElement)
		.map(step => { step.close(); return { label: step.label, code: step.code, data: step._data }; });
}
export function restoreHistory(model, steps) {
	const service = StandaloneServices.get(IUndoRedoService);
	for (const { label, code, data } of steps) {
		const step = new SingleModelEditStackElement(label, code, model, null);
		step._data = data;
		service.pushElement(step);
	}
}
