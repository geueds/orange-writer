import { createElement, X } from 'lucide';
import { t } from './i18n.cjs';

// A single screenplay shows only its title. With more, each one gets a tab, and together
// they fill the bar. Dragging sideways changes the order. Dragging out of the bar gives the tab its own window, or moves it to the window it is released on.
export function tabBar(bar, api) {
	const list = bar.querySelector('[role=tablist]');
	let dragging = false;
	let waiting;

	const showActive = () => list.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
	new ResizeObserver(showActive).observe(list);

	function draw({ active, list: tabs }) {
		if (dragging) { waiting = { active, list: tabs }; return; }
		const label = ({ name }) => name.replace(/\.(fountain|spmd)$/i, '');
		bar.classList.toggle('single', tabs.length === 1);
		if (tabs.length === 1) {
			const title = document.createElement('span');
			title.textContent = label(tabs[0]);
			title.title = tabs[0].name;
			list.replaceChildren(title);
			return;
		}
		list.replaceChildren(...tabs.map(tab => {
			const node = document.createElement('div');
			node.className = 'tab';
			node.tabIndex = tab.id === active ? 0 : -1;
			node.setAttribute('role', 'tab');
			node.setAttribute('aria-selected', tab.id === active);
			node.classList.toggle('dirty', tab.dirty);
			node.title = tab.name + (tab.dirty ? ' (' + t('Não salvo') + ')' : '');
			const close = document.createElement('button');
			close.setAttribute('aria-label', t('Fechar {0}', tab.name));
			close.tabIndex = -1;
			close.append(createElement(X, { width: 11, height: 11, 'stroke-width': 2.2 }));
			close.onpointerdown = event => event.stopPropagation();
			close.onclick = event => { event.stopPropagation(); api.tab('close', tab.id); };
			const name = document.createElement('span');
			name.textContent = label(tab);
			node.append(close, name);
			node.onpointerdown = event => { if (event.button === 0) follow(event, node, tab.id); };
			node.onauxclick = event => { if (event.button === 1) api.tab('close', tab.id); };
			node.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); api.tab('select', tab.id); } };
			return node;
		}));
		showActive();
	}

	function follow(start, node, id) {
		const nodes = [...list.children];
		const from = nodes.indexOf(node);
		const width = node.getBoundingClientRect().width + parseFloat(getComputedStyle(list).columnGap);
		let index = from;
		let outside = false;
		node.setPointerCapture(start.pointerId);
		const move = event => {
			const x = event.clientX - start.clientX;
			if (!dragging && Math.hypot(x, event.clientY - start.clientY) < 5) return;
			dragging = true;
			const { top, bottom } = bar.getBoundingClientRect();
			const out = event.clientY < top - 40 || event.clientY > bottom + 24 || event.clientX < -24 || event.clientX > innerWidth + 24;
			if (out !== outside) api.tab(out ? 'out' : 'back', id);
			else if (out) api.tab('move', id);
			outside = out;
			node.classList.add('dragged');
			node.classList.toggle('away', out);
			index = out ? from : Math.max(0, Math.min(nodes.length - 1, from + Math.round(x / width)));
			nodes.forEach((other, i) => {
				const shift = i > from && i <= index ? -width : i < from && i >= index ? width : 0;
				other.style.transform = 'translateX(' + (other === node ? out ? 0 : x : shift) + 'px)';
			});
		};
		const finish = event => {
			node.onpointermove = node.onpointerup = node.onpointercancel = null;
			const moved = dragging;
			dragging = false;
			if (event.type === 'pointercancel') { if (outside) api.tab('back', id); }
			else if (outside) api.tab('drop', id);
			else if (moved && index !== from) api.tab('reorder', id, index);
			else api.tab('select', id);
			node.classList.remove('dragged', 'away');
			for (const other of nodes) other.style.transform = '';
			if (waiting) draw(waiting);
			waiting = undefined;
		};
		node.onpointermove = move;
		node.onpointerup = node.onpointercancel = finish;
	}
	return draw;
}
