// Extend the editor's own wrapping so a click or a selection still maps to
// Fountain source columns, even in the middle of a wrapped dialogue.
import { MonospaceLineBreaksComputerFactory as NativeFactory } from '../vscode/src/vs/editor/common/viewModel/monospaceLineBreaksComputer.ts';
import { ModelLineProjectionData, OutputPosition } from '../vscode/src/vs/editor/common/modelLineProjectionData.ts';

class IndentedProjection extends ModelLineProjectionData {
	constructor(data, indent) {
		super(data.injectionOffsets, data.injectionOptions, data.breakOffsets, data.breakOffsetsVisibleColumn, data.wrappedTextIndentLength);
		this.indent = indent;
	}

	getMinOutputOffset(row) {
		return row === 0 ? this.indent : super.getMinOutputOffset(row);
	}

	translateToOutputPosition(offset, affinity) {
		return offset === 0 ? new OutputPosition(0, this.indent) : super.translateToOutputPosition(offset, affinity);
	}

	normalizeOutputPosition(row, offset, affinity) {
		if (row === 0 && offset <= this.indent) return new OutputPosition(0, this.indent);
		return super.normalizeOutputPosition(row, offset, affinity);
	}
}

export class MonospaceLineBreaksComputerFactory {
	static create(options) {
		return new MonospaceLineBreaksComputerFactory(NativeFactory.create(options));
	}

	constructor(native) { this.native = native; }

	createLineBreaksComputer(context, font, tabSize, columns, ...settings) {
		// Monaco batches requests at a single wrap column. Batch once per
		// distinct right margin and return the projections in document order.
		const groups = new Map();
		let count = 0;
		return {
			addRequest: (line, previous) => {
				const prefix = context.getLineInjectedText(line)?.find(t => t.column === 1 && t.options.attachedData?.fountainEnd);
				const end = prefix ? Math.min(columns, prefix.options.attachedData.fountainEnd) : columns;
				if (!groups.has(end)) {
					groups.set(end, {
						computer: this.native.createLineBreaksComputer(context, font, tabSize, end, ...settings),
						requests: []
					});
				}
				const group = groups.get(end);
				group.requests.push({ index: count++, indent: prefix?.options.content.length || 0 });
				group.computer.addRequest(line, prefix ? null : previous);
			},
			finalize: () => {
				const result = new Array(count);
				for (const { computer, requests } of groups.values()) {
					computer.finalize().forEach((data, i) => {
						const { index, indent } = requests[i];
						result[index] = indent && data ? new IndentedProjection(data, indent) : data;
					});
				}
				return result;
			}
		};
	}
}
