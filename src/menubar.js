// The menus inside the window, on Windows and Linux. They open with a click, with Alt or F10,
// and with Alt and the first letter of a menu. The arrows, Enter and Escape do the rest.
const bar = document.querySelector('#menubar');

export function menuBar(run) {
	// The open menus, from the first to the innermost, and the button they came from.
	const open = [];
	let button;
	let before;
	let hover;
	let alone = false;

	const buttons = () => [...bar.querySelectorAll('button')];
	const choices = menu => [...menu.querySelectorAll('button:not(:disabled)')];
	const inside = node => bar.contains(node) || open.some(menu => menu.contains(node));

	function shut(level = 0) {
		clearTimeout(hover);
		for (const menu of open.splice(level)) {
			menu.origin.setAttribute('aria-expanded', false);
			menu.remove();
		}
		if (level) return;
		button = undefined;
		document.body.classList.remove('menu-open');
	}
	// What had the focus gets it back, so a command finds the text and the selection it is about.
	function leave() {
		shut();
		if (before?.isConnected) before.focus({ preventScroll: true });
		else if (inside(document.activeElement)) document.activeElement.blur();
		before = undefined;
	}
	function enter() {
		if (!inside(document.activeElement)) before = document.activeElement;
	}
	function choose(item) {
		if (!open.length) return;
		leave();
		run(item);
	}

	function show(items, origin, place) {
		const menu = document.createElement('div');
		menu.className = 'menu';
		menu.tabIndex = -1;
		menu.origin = origin;
		menu.setAttribute('role', 'menu');
		menu.setAttribute('aria-label', origin.dataset.label);
		for (const item of items) {
			if (item.separator) {
				menu.append(document.createElement('hr'));
				continue;
			}
			const node = document.createElement('button');
			node.setAttribute('role', 'menuitem');
			node.dataset.label = item.label;
			node.tabIndex = -1;
			node.disabled = !item.enabled;
			if (item.hint) node.title = item.hint;
			const label = document.createElement('span');
			label.textContent = item.label;
			const side = document.createElement('kbd');
			side.textContent = item.items ? '›' : item.keys;
			side.ariaHidden = !!item.items;
			node.append(label, side);
			const level = open.length + 1;
			if (item.items) {
				node.setAttribute('aria-haspopup', 'menu');
				node.setAttribute('aria-expanded', false);
				node.branch = () => { if (open[level]?.origin !== node) { shut(level); show(item.items, node, 'side'); } };
			}
			node.onpointerenter = () => {
				node.focus({ preventScroll: true });
				clearTimeout(hover);
				// On the way to a submenu the pointer may cross other items.
				hover = setTimeout(() => node.branch ? node.branch() : shut(level), 160);
			};
			// The button may go down on the menu's name and up on the item.
			node.onpointerup = node.onclick = () => node.branch ? node.branch() : choose(item);
			menu.append(node);
		}
		menu.onpointerleave = () => { if (open.at(-1) === menu) menu.focus({ preventScroll: true }); };
		menu.onpointerdown = event => event.preventDefault();
		document.body.append(menu);
		origin.setAttribute('aria-expanded', true);
		open.push(menu);
		const from = origin.getBoundingClientRect();
		const { width, height } = menu.getBoundingClientRect();
		const left = place === 'below' ? from.left : from.right + width > innerWidth ? from.left - width : from.right;
		const top = place === 'below' ? from.bottom : from.top - 5;
		menu.style.left = Math.max(4, Math.min(left, innerWidth - width - 4)) + 'px';
		menu.style.top = Math.max(4, Math.min(top, innerHeight - height - 4)) + 'px';
		return menu;
	}
	function pull(node, first) {
		enter();
		shut();
		button = node;
		document.body.classList.add('menu-open');
		const menu = show(node.items, node, 'below');
		(first && choices(menu)[0] || menu).focus({ preventScroll: true });
	}
	// Goes around the list, from the last to the first and back.
	function step(nodes, by) {
		const at = nodes.indexOf(document.activeElement);
		const next = nodes[at < 0 ? (by > 0 ? 0 : nodes.length - 1) : (at + by + nodes.length) % nodes.length];
		next?.focus();
		next?.scrollIntoView({ block: 'nearest' });
	}
	function aside(by) {
		const all = buttons();
		const next = all[(all.indexOf(button ?? document.activeElement) + by + all.length) % all.length];
		if (button) pull(next, true); else next.focus();
	}
	// With more than one match, the same letter goes to the next.
	function letter(nodes, key) {
		const at = nodes.indexOf(document.activeElement) + 1;
		return [...nodes.slice(at), ...nodes.slice(0, at)].find(node => node.dataset.label.toLowerCase().startsWith(key.toLowerCase()));
	}

	function key(event) {
		const menu = open.at(-1);
		const active = document.activeElement;
		const nodes = menu ? choices(menu) : buttons();
		const back = () => {
			if (open.length < 2) return false;
			const { origin } = menu;
			shut(open.length - 1);
			origin.focus();
			return true;
		};
		const act = () => {
			if (!menu) { if (active.items) pull(active, true); return; }
			if (!nodes.includes(active)) return;
			if (!active.branch) { active.click(); return; }
			active.branch();
			choices(open.at(-1))[0]?.focus();
		};
		const actions = {
			ArrowDown: () => menu ? step(nodes, 1) : act(), ArrowUp: () => menu ? step(nodes, -1) : act(),
			Home: () => nodes[0]?.focus(), End: () => nodes.at(-1)?.focus(),
			ArrowRight: () => active.branch ? act() : aside(1), ArrowLeft: () => back() || aside(-1),
			Enter: act, ' ': act, Tab: leave, Escape: () => back() || leave()
		};
		if (Object.hasOwn(actions, event.key)) actions[event.key]();
		else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
			const found = letter(nodes, event.key);
			found?.focus();
			if (found && !menu) pull(found, true);
		} else return;
		event.preventDefault();
		event.stopPropagation();
	}

	addEventListener('keydown', event => {
		if (inside(document.activeElement)) key(event);
		const { key: name, defaultPrevented, ctrlKey, altKey, shiftKey, metaKey, repeat } = event;
		alone = name === 'Alt' && !ctrlKey && !shiftKey && !metaKey && (alone || !repeat);
		if (defaultPrevented || ctrlKey || shiftKey || metaKey || document.querySelector('dialog[open]')) return;
		if (name === 'F10') toggle();
		else if (altKey && name.length === 1) {
			const found = letter(buttons(), name);
			if (!found) return;
			pull(found, true);
		} else return;
		event.preventDefault();
	});
	addEventListener('keyup', event => {
		if (event.key !== 'Alt' || !alone) return;
		alone = false;
		event.preventDefault();
		if (!document.querySelector('dialog[open]')) toggle();
	});
	function toggle() {
		if (inside(document.activeElement)) { leave(); return; }
		enter();
		buttons()[0]?.focus();
	}
	addEventListener('pointerdown', event => {
		alone = false;
		if (open.length && !inside(event.target)) leave();
	}, true);
	addEventListener('blur', () => {
		alone = false;
		if (open.length) leave();
	});
	addEventListener('resize', () => { if (open.length) leave(); });

	return function draw(menus) {
		if (inside(document.activeElement)) leave(); else shut();
		bar.hidden = false;
		document.body.classList.add('menus');
		bar.replaceChildren(...menus.map(({ label, items }, index) => {
			const node = document.createElement('button');
			node.items = items;
			node.dataset.label = label;
			node.tabIndex = -1;
			node.setAttribute('role', 'menuitem');
			node.setAttribute('aria-haspopup', 'menu');
			node.setAttribute('aria-expanded', false);
			if (!index) {
				const image = document.createElement('img');
				image.src = './icone.png';
				image.alt = '';
				node.append(image);
			}
			node.append(label);
			node.onpointerdown = event => {
				// The writing area keeps the cursor and the selection.
				event.preventDefault();
				if (event.button !== 0) return;
				node.releasePointerCapture(event.pointerId);
				if (button === node) leave(); else pull(node);
			};
			node.onpointerenter = () => { if (button && button !== node) pull(node); };
			// Assistive technology clicks without a pointer.
			node.onclick = event => { if (!event.detail && button !== node) pull(node, true); };
			return node;
		}));
	};
}
