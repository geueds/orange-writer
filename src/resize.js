// The borders beside the text can be dragged. Sizes are kept for the next windows.
// Double-clicking a border returns to the original size.
import { $, drawer } from './panels.js';

const root = document.documentElement;
const aside = $('aside');
const writing = $('#writing');
const pages = $('#pages');
const textWidth = 260;
const width = node => node.hidden ? 0 : node.getBoundingClientRect().width;
const between = (low, value, high) => Math.max(low, Math.min(high, value));

// The left panels have a width of their own. The preview has a share of what remains.
const left = {
	name: () => drawer.hidden ? '--side' : '--drawer',
	size: () => width(drawer.hidden ? aside : drawer),
	limits: () => {
		const room = $('main').clientWidth - textWidth - (pages.hidden ? 0 : textWidth);
		return drawer.hidden ? [240, between(240, room, 520)] : [400, between(400, room, 900)];
	},
	value: size => Math.round(size) + 'px',
	direction: 1
};
const right = {
	name: () => '--preview',
	size: () => width(pages),
	limits: () => { const all = width(pages) + width(writing); return [textWidth, Math.max(textWidth, all - textWidth)]; },
	value: size => {
		// Padding and border are not part of what the two sides share.
		const style = getComputedStyle(pages);
		const fixed = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth);
		return String((size - fixed) / (width(pages) + width(writing) - fixed));
	},
	direction: -1
};

function store(name, value) {
	if (value) { root.style.setProperty(name, value); localStorage.setItem('size' + name, value); }
	else { root.style.removeProperty(name); localStorage.removeItem('size' + name); }
}
// The page that was being read stays in view while its size changes.
function keepPlace(change) {
	const place = pages.scrollTop / pages.scrollHeight;
	change();
	if (!pages.hidden) pages.scrollTop = place * pages.scrollHeight;
}

export function resizable() {
	for (const name of ['--side', '--drawer', '--preview']) {
		const saved = localStorage.getItem('size' + name);
		if (saved) root.style.setProperty(name, saved);
	}
	for (const [sash, panel] of [[$('#sash-left'), left], [$('#sash-right'), right]]) {
		const resize = size => {
			const [low, high] = panel.limits();
			keepPlace(() => store(panel.name(), panel.value(between(low, size, high))));
		};
		sash.onpointerdown = start => {
			if (start.button !== 0) return;
			start.preventDefault();
			const size = panel.size();
			sash.setPointerCapture(start.pointerId);
			document.body.classList.add('resizing');
			sash.classList.add('active');
			sash.onpointermove = event => {
				if (event.clientX !== start.clientX) resize(size + (event.clientX - start.clientX) * panel.direction);
			};
			sash.onlostpointercapture = () => {
				sash.onpointermove = sash.onlostpointercapture = null;
				document.body.classList.remove('resizing');
				sash.classList.remove('active');
			};
		};
		sash.ondblclick = () => keepPlace(() => store(panel.name()));
		sash.onkeydown = event => {
			const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
			if (!step) return;
			event.preventDefault();
			resize(panel.size() + step * panel.direction);
		};
	}
}
