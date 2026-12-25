import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../docs/', import.meta.url));
const clients = new Set();
const types = {'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain'};
// Arquivo externo, e não inline, para respeitar a CSP de sobre.html.
const refresh = `<script src="/__refresh.js"></script>`;
const refreshScript = `new EventSource('/__changes').onmessage=()=>location.reload();`;
createServer(async (req, res) => {
	try {
		let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
		if (pathname === '/__changes') {
			res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
			res.write(': ready\n\n');
			clients.add(res);
			res.on('close', () => clients.delete(res));
			return;
		}
		if (pathname === '/__refresh.js') {
			res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
			res.end(refreshScript);
			return;
		}
		if (pathname.endsWith('/')) pathname += 'index.html';
		const file = resolve(root, '.' + pathname);
		if (!file.startsWith(resolve(root)+sep) || !(await stat(file)).isFile()) throw Error();
		const data = await readFile(file);
		const ext = extname(file);
		res.writeHead(200, {'Content-Type': (types[ext] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control':'no-cache'});
		res.end(ext === '.html' && !pathname.startsWith('/licencas/') ? data.toString().replace('</body>',refresh+'</body>') : data);
	} catch { res.writeHead(404); res.end('404'); }
}).listen(4173,'127.0.0.1',()=>console.log('Orange Writer • http://127.0.0.1:4173/'));
let timer;
watch(root, {recursive:true}, () => {
	clearTimeout(timer);
	timer=setTimeout(()=>{ for (const res of clients) res.write('data: update\n\n'); },350);
});
