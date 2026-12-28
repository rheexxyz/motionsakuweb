// server.js — static server + proxy /api/* ke am.zervida.my.id (tanpa dependency, Node 18+)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const UP = 'https://am.zervida.my.id';
const PORT = Number(process.env.PORT) || 5173;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };


// Font Google: runtime meminta /api/font?family=googlefonts?name=Roboto&weight=900 ke origin sendiri.
const fontCache = new Map();
async function googleFont(name, weight = '400', italic = false) {
  const key = `${name}|${weight}|${italic}`;
  if (fontCache.has(key)) return fontCache.get(key);
  const fam = encodeURIComponent(name).replace(/%20/g, '+');
  // Bobot diminta dulu; hanya jika family tidak punya bobot itu, turun ke 700 lalu 400.
  for (const w of [...new Set([weight, '700', '400'])]) {
    for (const spec of [`ital,wght@${italic ? 1 : 0},${w}`, `wght@${w}`]) {
      try {
        const r = await fetch(`https://fonts.googleapis.com/css2?family=${fam}:${spec}`);
        if (!r.ok) continue;
        const m = (await r.text()).match(/src:\s*url\(([^)]+)\)/); if (!m) continue;
        const url = m[1].replace(/["']/g, '');
        const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
        const hit = { buf, weight: w, type: url.endsWith('.woff2') ? 'font/woff2' : url.endsWith('.woff') ? 'font/woff' : 'font/ttf' };
        fontCache.set(key, hit); return hit;
      } catch {}
    }
  }
  return null;
}
function parseFontReq(u) {
  let family = u.searchParams.get('family') || '', weight = u.searchParams.get('weight') || '400';
  const italic = u.searchParams.get('italic') === '1';
  if (family.startsWith('googlefonts')) {
    const inner = new URLSearchParams(family.split('?')[1] || '');
    return { name: inner.get('name'), weight: weight || inner.get('weight') || '400', italic, google: true };
  }
  return { name: family, weight, italic, google: false };
}

http.createServer(async (req, res) => {
  try {
    if (req.url === '/config.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end('window.MS_PROXY = true;'); }
    if (req.url === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (req.url.startsWith('/api/gfont?')) {
      const u = new URL(req.url, 'http://x');
      const hit = await googleFont(u.searchParams.get('name') || '', u.searchParams.get('weight') || '400', u.searchParams.get('italic') === '1');
      if (!hit) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not on Google Fonts'); }
      res.writeHead(200, { 'Content-Type': hit.type, 'X-Weight': hit.weight, 'Access-Control-Expose-Headers': 'X-Weight' }); return res.end(hit.buf);
    }
    if (req.url.startsWith('/api/font?')) {
      const f = parseFontReq(new URL(req.url, 'http://x'));
      if (f.google && f.name) {
        const hit = await googleFont(f.name, f.weight, f.italic);
        if (hit) { res.writeHead(200, { 'Content-Type': hit.type, 'Cache-Control': 'public, max-age=86400' }); return res.end(hit.buf); }
      }
    }
    if (req.url.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = { 'content-type': req.headers['content-type'] || '' };
      if (req.headers.accept) headers.accept = req.headers.accept;
      const ac = new AbortController(); res.on('close', () => ac.abort());
      if (req.headers.range) headers.range = req.headers.range;
      const r = await fetch(UP + req.url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined, signal: ac.signal });
      if (r.status >= 400 && req.url.startsWith('/api/font?')) {
        const f = parseFontReq(new URL(req.url, 'http://x')); const hit = f.name && await googleFont(f.name, f.weight, f.italic);
        if (hit) { res.writeHead(200, { 'Content-Type': hit.type }); return res.end(hit.buf); }
      }
      if ((r.headers.get('content-type') || '').includes('text/event-stream')) {
        res.writeHead(r.status, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
        try { for await (const c of r.body) res.write(c); } catch {} // klien menutup stream = normal
        return res.end();
      }
      const out = {}; for (const h of ['content-type', 'content-range', 'accept-ranges', 'content-length', 'retry-after', 'content-disposition']) if (r.headers.get(h)) out[h] = r.headers.get(h);
      res.writeHead(r.status, out);
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = resolve(ROOT, '.' + rel);
    if (!file.startsWith(resolve(ROOT))) { res.writeHead(403); return res.end(); }
    res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch (e) { res.writeHead(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 502, { 'Content-Type': 'text/plain' }); res.end(String(e.message)); }
}).listen(PORT, () => console.log(`MotionSaku → http://localhost:${PORT}`));
