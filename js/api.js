// js/api.js — klien HTTP API publik am.zervida.my.id
// Endpoint ber-CORS (*): project-xml, drive-xml, drive-media, tiktok, link.
// Endpoint lain same-origin, jadi lewat server.js (proxy) bila MS_PROXY = true.
const AM_HOST = 'https://am.zervida.my.id';
const API_BASE = window.MS_PROXY ? '' : 'https://am.zervida.my.id';
const SAME_ORIGIN_ONLY = ['media-search', 'font-', 'preset-finder', 'youtube-audio', 'remote-xml'];

async function http(path, { method = 'GET', body, raw } = {}) {
  if (!window.MS_PROXY && SAME_ORIGIN_ONLY.some(p => path.includes('/api/' + p)))
    throw new Error('Endpoint ini same-origin. Jalankan "npm start" (server.js) lalu buka http://localhost:5173');
  const r = await fetch(API_BASE + path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).error; } catch {}
    const ra = r.headers.get('Retry-After');
    throw new Error(`${r.status} ${m || r.statusText}${ra ? ` (coba lagi ${ra}s)` : ''}`);
  }
  return raw ? r : r.json();
}
const q = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

const Api = {
  // Search media: pinterest | bing-image | google-image | tiktok
  mediaSearch: (platform, query, type = 'image') => http(`/api/media-search/${platform}`, { method: 'POST', body: { query, type } }),
  mediaDownload: async (platform, id) => (await http(`/api/media-search/${platform}/${id}`, { raw: true })).blob(),
  mediaPreviewUrl: (platform, id) => `${API_BASE}/api/media-search/${platform}/${id}/preview`,
  // Font
  fontSearch: (text, source = 'all') => http('/api/font-search?' + q({ q: text, source })),
  fontPackage: (slug, source = 'dafont') => http('/api/font-package?' + q({ slug, source })),
  fontFile: async (token, index) => (await http(`/api/font-package/${token}/${index}`, { raw: true })).blob(),
  fontDownload: async (slug, source = 'dafont') => (await http('/api/font-download?' + q({ slug, source }), { raw: true })).blob(),
  // Preset Finder
  finderSearch: query => http('/api/preset-finder/search', { method: 'POST', body: { query } }),
  finderResolve: video => http('/api/preset-finder/resolve', { method: 'POST', body: { video } }),
  // SSE: onEvent(nama, data) boleh return false untuk berhenti lebih awal.
  async finderResolveStream(video, onEvent, signal) {
    const r = await fetch(API_BASE + '/api/preset-finder/resolve?stream=1', { method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify({ video }) });
    if (!r.ok || !r.body) throw new Error('resolve ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) return;
      buf += dec.decode(value, { stream: true });
      for (let i; (i = buf.indexOf('\n\n')) >= 0;) {
        const blk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = (/event:\s*(.+)/.exec(blk)?.[1] || 'message').trim();
        const raw = blk.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
        let data; try { data = JSON.parse(raw); } catch { continue; }
        if (onEvent(ev, data) === false) { await rd.cancel(); return; }
      }
    }
  },
  finderSuggest: text => http('/api/preset-finder/suggestions?' + q({ q: text })),
  finderRecent: (o = {}) => http('/api/preset-finder/recent?' + q(o)),
  linkMeta: url => http('/api/preset-finder/link-meta', { method: 'POST', body: { url } }),
  mediaRefresh: url => http('/api/preset-finder/media-refresh?' + q({ url })),
  audioFallback: url => http('/api/preset-finder/audio-fallback?' + q({ url })),
  youtubeAudio: url => http('/api/youtube-audio?' + q({ url })),
  tiktok: url => http('/api/tiktok?' + q({ url })),
  // Converter 5MB -> XML
  link: link => http('/api/link', { method: 'POST', body: { link } }),
  projectXml: (url, project) => http('/api/project-xml?' + q({ url, project })),
  linkXml: (packageId, name) => http(`/api/link/${packageId}/xml/${encodeURIComponent(name)}`, { raw: true }).then(r => r.text()),
  // XML langsung / Google Drive
  remoteXml: url => http('/api/remote-xml?' + q({ url })),
  driveXml: url => http('/api/drive-xml?' + q({ url })),
  driveMediaUrl: (url, kind = 'audio') => `${API_BASE}/api/drive-media?` + q({ url, kind })
};
