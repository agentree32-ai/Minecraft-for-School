// Localhost-only static server with Range support (CheerpJ reads JARs lazily via Range requests).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2]); const port = +process.argv[3] || 8080;
const types = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm','.class':'application/octet-stream','.jar':'application/java-archive'};
http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const p = path.join(root, u);
  if (process.env.LOGREQ) console.log(req.method, u, req.headers.range || '');
  if (u === '/ping') { // out-of-band checkpoint from Java code running inside CheerpJ
    fs.appendFileSync(path.join(path.dirname(root), 'out', 'ping.log'), new Date().toISOString() + ' ' + (new URL(req.url, 'http://x').searchParams.get('m') || '') + '\n');
    res.writeHead(200, {'Content-Type': 'text/plain', 'Cross-Origin-Resource-Policy': 'same-origin'}); return res.end('ok');
  }
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.stat(p, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end(); }
    const h = {'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Accept-Ranges':'bytes',
      'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Embedder-Policy':'credentialless', 'Cache-Control':'no-store'};
    const r = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (r) { const s = r[1] ? +r[1] : st.size - +r[2]; const en = r[1] && r[2] ? Math.min(+r[2], st.size-1) : st.size-1;
      res.writeHead(206, {...h, 'Content-Range': `bytes ${s}-${en}/${st.size}`, 'Content-Length': en-s+1});
      if (req.method==='HEAD') return res.end(); return fs.createReadStream(p, {start:s, end:en}).pipe(res); }
    res.writeHead(200, {...h, 'Content-Length': st.size}); if (req.method==='HEAD') return res.end();
    fs.createReadStream(p).pipe(res);
  });
}).listen(port, '127.0.0.1', () => console.log('listening', port));
