const { execFile } = require('node:child_process');
const { existsSync } = require('node:fs');
const { promisify } = require('node:util');
const path = require('node:path');
const { isScript } = require('./files.cjs');
const { t } = require('./i18n.cjs');

async function git(cwd, ...args) {
	try {
		const { stdout } = await promisify(execFile)('git', [
			'--literal-pathspecs', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.ext.allow=never',
			'-c', 'core.fsmonitor=false', ...args
		], {
			cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' },
			windowsHide: true, timeout: 90000, maxBuffer: 4 * 1024 * 1024
		});
		return stdout.trimEnd();
	} catch (error) {
		// Windows and many Linux systems come without Git.
		if (error.code === 'ENOENT' && existsSync(cwd)) throw new Error(t('O Git não está instalado neste computador. Instale-o e tente de novo.'));
		const message = (error.stderr || error.message).replace(/(https?:\/\/)[^/\s]+@/g, '$1').trim();
		throw new Error(message);
	}
}

function github(input) {
	const match = /^(?:(?:https:\/\/github\.com\/|git@github\.com:))?([\w-]+)\/([\w.-]+?)\/?$/i.exec(input.trim());
	if (!match) throw new Error(t('Use o endereço do GitHub ou o formato autor/repositório.'));
	const repo = match[2].replace(/\.git$/i, '');
	if (!repo || /^\.+$/.test(repo)) throw new Error(t('Nome de repositório inválido.'));
	const slug = match[1] + '/' + repo;
	const web = 'https://github.com/' + slug;
	return { repo, web, remote: (input.startsWith('git@') ? 'git@github.com:' + slug : web) + '.git' };
}

async function status(file) {
	if (!file) return { saved: false };
	const cwd = path.dirname(file);
	const name = path.basename(file);
	const root = await git(cwd, 'rev-parse', '--show-toplevel').catch(() => null);
	if (!root) return { saved: true, repo: false, cwd };
	const [branch, remote, changes, history] = await Promise.all([
		git(cwd, 'branch', '--show-current'),
		git(cwd, 'remote', 'get-url', 'origin').catch(() => ''),
		git(cwd, 'status', '--porcelain', '--', name),
		git(cwd, 'log', '-8', '--format=%h%x09%cs%x09%s', '--', name).catch(() => '')
	]);
	let web;
	try { web = github(remote).web; } catch { /* An existing Git remote may use another host. */ }
	return { saved: true, repo: true, root, branch, web, hasOrigin: !!remote, changed: !!changes, history };
}

async function change(file, action, input = '') {
	if (!file || !isScript(file)) throw new Error(t('Salve o roteiro primeiro.'));
	const cwd = path.dirname(file);
	const name = path.basename(file);
	const info = await status(file);
	if (action === 'init' && !info.repo) return git(cwd, 'init', '-b', 'main');
	if (!info.repo) throw new Error(t('Crie um repositório primeiro.'));
	if (action === 'commit') {
		if (!input.trim()) throw new Error(t('Descreva esta versão do roteiro.'));
		await git(cwd, 'add', '--', name);
		return git(cwd, 'commit', '--only', '-m', input.trim(), '--', name);
	}
	if (action === 'connect') return git(cwd, 'remote', 'add', 'origin', github(input).remote);
	if (!info.branch || !info.hasOrigin) throw new Error(t('Conecte uma branch a um repositório remoto.'));
	if (action === 'push') return git(cwd, 'push', '--set-upstream', 'origin', 'HEAD:refs/heads/' + info.branch);
	if (action === 'pull') {
		if (await git(cwd, 'status', '--porcelain', '--untracked-files=no')) throw new Error(t('Registre as alterações locais antes de receber versões.'));
		return git(cwd, 'pull', '--ff-only', 'origin', info.branch);
	}
	throw new Error(t('Ação Git inválida.'));
}

async function versions(file) {
	const { repo } = await status(file);
	if (!repo) return [];
	const log = await git(path.dirname(file), 'log', '-40', '--format=%H%x09%cs%x09%s', '--', path.basename(file)).catch(() => '');
	return log.split('\n').filter(Boolean).map(line => {
		const [hash, date, ...message] = line.split('\t');
		return { hash, date, message: message.join(' ') };
	});
}

// Lines of the saved file, counted from 1, that were added or changed since a version.
async function changedLines(file, hash) {
	if (!/^[0-9a-f]{40,64}$/.test(hash)) throw new Error(t('Versão inválida.'));
	const diff = await git(path.dirname(file), 'diff', '--no-ext-diff', '--no-color', '-U0', hash, '--', path.basename(file));
	const lines = [];
	for (const [, start, count = '1'] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
		for (let i = 0; i < +count; i++) lines.push(+start + i);
	}
	return lines;
}

async function clone(parent, input) {
	const { remote, repo } = github(input);
	await git(parent, 'clone', '--', remote, repo);
	return path.join(parent, repo);
}

module.exports = { github, status, change, clone, versions, changedLines };
