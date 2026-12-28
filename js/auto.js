// js/auto.js — alur otomatis: link TikTok -> komentar -> link AM -> muat -> font
const STYLES = [['extra ?bold', 800], ['semi ?bold', 600], ['black', 900], ['bold', 700], ['medium', 500], ['light', 300], ['thin', 100], ['regular', 400]];
// "googlefonts?name=Roboto&weight=900" -> {family:'Roboto', weight:'900'}; "Roboto-Bold" -> {family:'Roboto', weight:'700'}
function parseAmFont(raw, extra = {}) {
  let name = raw, w = extra.weight, italic = !!extra.italic;
  const imported = /^imported/i.test(raw);
  if (/^(googlefonts|imported)/i.test(raw)) { const p = new URLSearchParams(raw.split('?')[1] || ''); name = p.get('name') || name; w = p.get('weight') || w; }
  name = name.replace(/\.(ttf|otf|woff2?)$/i, '');
  let s = name.replace(/[-_+]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  if (/\b(italic|oblique)$/i.test(s)) { italic = true; s = s.replace(/\s*(italic|oblique)$/i, ''); }
  for (const [k, v] of STYLES) { const re = new RegExp('\\s*' + k + '$', 'i'); if (re.test(s) && s.replace(re, '').trim()) { s = s.replace(re, ''); w = w || v; break; } }
  return { family: s.trim() || name, weight: String(w || 400), italic, imported, full: name };
}
const fontRaw = f => (typeof f === 'string' ? f : f.name || f.fontName || f.family || f.font || '');

const Auto = {
  step(id, label, state) {
    const ol = $('#steps'); ol.hidden = false;
    let li = $('#s-' + id); if (!li) { li = document.createElement('li'); li.id = 's-' + id; ol.append(li); }
    li.className = state; li.textContent = label;
  },
  async run(input) {
    $('#steps').innerHTML = ''; $('#homeErr').textContent = ''; Editor.pkgMedia = [];
    let source = input;
    if (/tiktok\.com|youtu\.?be/.test(input)) {
      this.step('find', 'Mengambil video…', 'run');
      const s = await Api.finderSearch(input);
      const video = s.videos?.[0]; if (!video) throw new Error('Video tidak ditemukan.');
      this.step('find', 'Video ditemukan', 'ok');
      this.step('scan', 'Mencari link AM di komentar…', 'run');
      const { links, scanned } = await this.findLinks(input, video);
      if (!links.length) throw new Error(`Tidak ada link AM di deskripsi atau ${scanned} komentar.`);
      let link = links[0];
      this.step('scan', links.length > 1 ? `${links.length} link AM ditemukan` : 'Link AM ditemukan', 'ok');
      if (links.length > 1) { // part 1 / part 2 dst.
        const metas = await Promise.all(links.map(l => Api.linkMeta(l.url).catch(() => ({}))));
        const i = await this.choose('Ada beberapa bagian. Mau edit yang mana dulu?', links.map((l, k) => ({
          title: metas[k].title || metas[k].name || `Bagian ${k + 1}`, sub: l.type === 'xml' ? 'XML Google Drive' : 'Alight Motion', thumb: metas[k].thumb })));
        link = links[i];
      }
      source = link.type === 'xml' ? (await Api.driveXml(link.url)).xml : link.url;
    }
    let project;
    if (/^https?:/.test(source) && /alight/.test(source)) { // satu paket berisi beberapa project
      try {
        const pk = await Api.link(source);
        Editor.pkgMedia = (pk.files || []).filter(f => !f.xml);
        if (pk.projects?.length > 1) {
          const i = await this.choose('Link ini berisi beberapa bagian. Mau edit yang mana dulu?', pk.projects.map((p, k) => ({ title: p.title || p.name || `Bagian ${k + 1}`, sub: p.name })));
          project = pk.projects[i].name;
        }
      } catch (e) { if (e.message === 'Dibatalkan') throw e; console.warn(e); }
    }
    this.step('load', 'Memuat project…', 'run');
    await Engine.load(source, project);
    this.step('load', 'Project dimuat', 'ok');
    this.step('pics', 'Mengambil foto asli untuk pratinjau…', 'run'); await Editor.capture(); this.step('pics', `${Editor.originals.size} foto asli tersimpan`, 'ok');
    await this.fonts();
  },
  // Streaming: berhenti ~1,2 dtk setelah link pertama ketemu (sisa waktu untuk Part 2 dst.), hasil di-cache per link video.
  async findLinks(key, video) {
    const ck = 'ms:links:' + key;
    try { const c = JSON.parse(localStorage.getItem(ck)); if (c?.length) { this.step('scan', 'Link dari cache', 'run'); return { links: c, scanned: 0 }; } } catch {}
    const AM = /https?:\/\/(?:www\.)?(?:alightcreative\.com\/am\/share\/|alight\.link\/|drive\.google\.com\/|docs\.google\.com\/)[^\s"'<>)\]]+/gi;
    const found = new Map(); let scanned = 0, timer;
    const ctl = new AbortController();
    const arm = () => { if (found.size && !timer) timer = setTimeout(() => ctl.abort(), 1200); };
    const grab = t => { for (const m of String(t || '').matchAll(AM)) { const url = m[0].replace(/[.,;!]+$/, ''); if (!found.has(url)) found.set(url, { type: /google/.test(url) ? 'xml' : '5mb', url, audio: '' }); } };
    grab(video.description); grab(video.title); arm();
    try {
      await Api.finderResolveStream(video, (ev, d) => {
        if (ev === 'comment') { scanned++; grab(d.text); (d.links || []).forEach(l => grab(typeof l === 'string' ? l : l.url || JSON.stringify(l))); arm();
          this.step('scan', `Memindai komentar… ${scanned}${found.size ? ` · ${found.size} link` : ''}`, 'run'); }
        else if (ev === 'result') { (d.presetLinks || []).forEach(l => found.set(l.url, l)); scanned = d.commentsScanned ?? scanned; return false; }
        else if (ev === 'error') throw new Error(d.error || 'resolve gagal');
      }, ctl.signal);
    } catch (e) {
      if (e.name !== 'AbortError' && !found.size) { // cadangan: resolve JSON biasa
        const r = await Api.finderResolve(video); (r.presetLinks || []).forEach(l => found.set(l.url, l)); scanned = r.commentsScanned || scanned;
      } else if (e.name !== 'AbortError') console.warn(e);
    } finally { clearTimeout(timer); }
    const links = [...found.values()];
    if (links.length) try { localStorage.setItem(ck, JSON.stringify(links)); } catch {}
    return { links, scanned };
  },
  // Dialog pilihan; resolve indeks yang dipilih, reject "Dibatalkan" bila ditutup.
  choose(title, items) {
    return new Promise((res, rej) => {
      const d = $('#pick'); $('#pickTitle').textContent = title;
      $('#pickList').innerHTML = items.map((it, i) => `<button class="opt" data-i="${i}">${it.thumb ? `<img src="${esc(it.thumb)}" alt="">` : '<div class="ph"></div>'}<span><b>${esc(it.title)}</b><small>${esc(it.sub || '')}</small></span></button>`).join('');
      let done = false;
      const end = (fn, v) => { if (done) return; done = true; d.close(); fn(v); };
      $('#pickList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) end(res, +b.dataset.i); };
      $('#pickCancel').onclick = () => end(rej, new Error('Dibatalkan'));
      d.oncancel = e => { e.preventDefault(); end(rej, new Error('Dibatalkan')); };
      d.showModal();
    });
  },
  // Kumpulkan SEMUA font yang dipakai (daftar font scene + font di tiap layer teks).
  collectFonts() {
    const am = Engine.am, map = new Map();
    const add = (raw, extra) => { if (raw && !map.has(raw)) map.set(raw, extra || {}); };
    for (const f of am.getFonts()) add(fontRaw(f), { weight: f.weight, italic: f.italic });
    for (const l of am.getTextLayers()) for (const k of ['font', 'fontName', 'fontFamily']) add(typeof l[k] === 'string' ? l[k] : '', { weight: l.fontWeight, italic: l.italic });
    console.log('[MotionSaku] fonts', [...map.keys()], am.getFonts(), am.getTextLayers());
    return [...map.entries()];
  },

  // "Steelfish Eb It" -> cari "Steelfish Eb It", lalu "Steelfish". File dipilih dengan skor token (eb=extrabold, it=italic, ...).
  async searchFile(f) {
    const SYN = { eb: ['extrabold', 'ebold'], it: ['italic', 'ital'], bd: ['bold'], lt: ['light'], bk: ['black'], rg: ['regular'], md: ['medium'], sb: ['semibold'], th: ['thin'], hv: ['heavy'] };
    const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const words = f.full.split(/[\s_-]+/).filter(Boolean);
    const base = norm(words[0]);
    const tokens = words.slice(1).map(norm).filter(Boolean);
    if (f.weight !== '400') { const n = STYLES.find(([, v]) => v === +f.weight); if (n) tokens.push(norm(n[0])); }
    if (f.italic) tokens.push('italic');
    const score = n => tokens.reduce((s, t) => s + ((n.includes(t) || (SYN[t] || []).some(x => n.includes(x))) ? 1 : 0), 0) + (n.includes(norm(f.full)) ? 2 : 0);
    let best = null;
    for (const q of [...new Set([f.full, words.slice(0, 2).join(' '), words[0]])]) {
      let res; try { res = await Api.fontSearch(q); } catch (e) { console.warn(e); continue; }
      const hits = res.fonts.filter(h => norm(h.title).includes(base)).slice(0, 3);
      for (const hit of hits) {
        try {
          const pkg = await Api.fontPackage(hit.slug, hit.source);
          for (const x of pkg.fonts) { const sc = score(norm(x.name)); if (!best || sc > best.sc) best = { sc, pkg, x, via: `${hit.source_label}: ${x.name}` }; }
          if (best && best.sc >= tokens.length) break;
        } catch (e) { console.warn(e); }
      }
      if (best) break;
    }
    if (!best) return null;
    const b = await Api.fontFile(best.pkg.token, best.x.index);
    return { file: new File([b], best.x.name, { type: b.type }), via: best.via };
  },
  // Cari dengan NAMA (family), pakai bobot yang diminta project, lalu pasang dengan nama persis seperti di scene.
  async fonts() {
    const am = Engine.am, list = this.collectFonts();
    if (!list.length) return;
    let ok = 0;
    for (const [raw, extra] of list) {
      const id = 'f' + [...raw].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
      const f = parseAmFont(raw, extra), label = `${f.family} ${f.weight}${f.italic ? ' italic' : ''}`;
      this.step(id, `Font ${label}…`, 'run');
      let file = null, via = '';
      if (!f.imported) try { // 1) Google Fonts by nama
        const r = await fetch(`${API_BASE}/api/gfont?` + new URLSearchParams({ name: f.family, weight: f.weight, italic: f.italic ? 1 : 0 }));
        if (r.ok) { const b = await r.blob(); file = new File([b], f.family + '.ttf', { type: b.type }); via = 'Google Fonts' + (r.headers.get('X-Weight') !== f.weight ? ` (bobot ${r.headers.get('X-Weight')})` : ''); }
      } catch (e) { console.warn(e); }
      if (!file) try { // 2) dafont, fontspace, dst.: cari nama dasar saja, varian dipilih dari isi paket
        const found = await this.searchFile(f);
        if (found) { file = found.file; via = found.via; }
      } catch (e) { console.warn(e); }
      if (file) { try { await am.loadFont(raw, file); ok++; this.step(id, `Font ${label} ✓ ${via}`, 'ok'); continue; } catch (e) { console.warn(e); } }
      this.step(id, `Font ${label} tidak ditemukan`, 'bad');
    }
    await am.seek(am.getState().currentTimeMs);
    for (const ms of [800, 2500]) setTimeout(() => Engine.loaded() && am.seek(am.getState().currentTimeMs), ms);
    toast(`${ok}/${list.length} font terpasang`, ok < list.length);
  }
};
