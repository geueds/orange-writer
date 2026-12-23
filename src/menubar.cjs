// macOS shows the menus at the top of the screen. On Windows and Linux they are part of the window:
// the page draws them from this description, and each choice comes back to run the same item as its shortcut.
let entries = new Map();
let last = 0;

// Written as people read it on these systems: Ctrl+Shift+S.
const shortcut = item => (item.accelerator ?? item.getDefaultRoleAccelerator?.() ?? '')
	.replace(/CmdOrCtrl|CommandOrControl|Control/, 'Ctrl').replace('Shift+Ctrl', 'Ctrl+Shift').replace(/Plus$/, '+');

function list(menu) {
	return menu.items.filter(item => item.visible !== false).map(item => {
		if (item.type === 'separator') return { separator: true };
		entries.set(++last, item);
		return {
			id: last, label: item.label, hint: item.toolTip, role: item.role?.toLowerCase(), enabled: item.enabled !== false,
			...(item.submenu ? { items: list(item.submenu) } : { keys: shortcut(item) })
		};
	});
}
// Every description has new numbers, so a choice made in an older one is ignored.
function describe(menu) {
	entries = new Map();
	return list(menu);
}
function run(id, win) {
	const item = entries.get(id);
	if (item && !item.submenu && item.enabled !== false) item.click({}, win, win.webContents);
}

module.exports = { describe, run };
