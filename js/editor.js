// js/editor.js — layar editor: foto, teks, layer lain
const Editor = {
  refresh: () => Engine.am.seek(Engine.am.getState().currentTimeMs),
  replaced: new Map(), // slotId -> object URL foto pengganti
  tab(id) { $$('#seg button').forEach(b => b.setAttribute('aria-selected', b.dataset.p === id)); $$('.pane').forEach(p => p.hidden = p.id !== 'p-' + id); },
  pkgMedia: [],            // file media dari paket share link (/api/link)
  originals: new Map(),    // slotId -> object URL foto asli (diambil saat project dicek)
  // Kandidat sumber gambar asli, urut dari yang paling bisa diandalkan.
  rawCands(s) {
    const base = x => { try { return decodeURIComponent(String(x || '').split('?')[0].split('/').pop()).toLowerCase(); } catch { return ''; } };
    const keys = [s.name, s.url, s.id, s.preview].map(base).filter(Boolean);
    const m = this.pkgMedia.find(f => keys.includes(String(f.name).toLowerCase()));
    return [...new Set([m && AM_HOST + m.url, s.preview, s.url].filter(Boolean))].map(u => ({ u, mime: m?.mime || s.mime || '' }));
  },
  cands(s) { const o = this.originals.get(s.id); return [...(o ? [{ u: o.u, mime: o.mime }] : []), ...this.rawCands(s)]; },
  // Ambil foto asli saat project dimuat, jadi pratinjau tetap ada walau URL sumber kedaluwarsa.
  async capture() {
    this.originals.forEach(o => URL.revokeObjectURL(o.u)); this.originals.clear();
    const slots = Engine.am.getMediaSlots();
    await Promise.race([
      Promise.allSettled(slots.map(async s => {
        for (const c of this.rawCands(s)) {
          try { const r = await fetch(c.u); if (!r.ok) continue; const b = await r.blob();
            if (!/^(image|video)\//.test(b.type)) continue; this.originals.set(s.id, { u: URL.createObjectURL(b), mime: b.type }); return; } catch {}
        }
      })), new Promise(r => setTimeout(r, 4000))]);
  },
  media(list, cls = '') {
    if (!list.length) return `<div class="ph ${cls}">Tanpa pratinjau</div>`;
    const f = list[0], vid = /video/i.test(f.mime) || /\.(mp4|mov|webm)(\?|$)/i.test(f.u);
    return vid ? `<video class="${cls}" src="${esc(f.u)}#t=0.1" muted playsinline preload="metadata"></video>`
      : `<img class="${cls}" data-c="${esc(JSON.stringify(list.map(x => x.u)))}" src="${esc(f.u)}" alt="">`;
  },
  build() {
    const am = Engine.am, layers = am.getLayers(), texts = am.getTextLayers(), slots = am.getMediaSlots();
    // Slot utama = replaceable; sisanya aset dekoratif bawaan preset (disembunyikan di bagian "Aset").
    console.log('[MotionSaku] slots', slots);
    let main = slots.filter(s => s.replaceable !== false), assets = slots.filter(s => s.replaceable === false);
    if (!main.length) { main = slots; assets = []; }
    const card = (s, i, label) => { const rep = this.replaced.get(s.id), c = this.cands(s);
      return `<button class="card ${rep ? 'done' : ''}" data-slot="${esc(s.id)}" title="Ganti">
      ${rep ? this.media([{ u: rep, mime: 'image/' }]) + this.media(c, 'orig') : this.media(c)}<b>${rep ? 'Diganti' : 'Ganti'}</b><span>${label} ${i + 1}${s.name ? ' · ' + esc(s.name) : ''}</span></button>`; };
    $('#nSlots').textContent = main.length; $('#nTexts').textContent = texts.length;
    $('#slots').innerHTML = main.map((s, i) => card(s, i, 'Foto')).join('') || '<p class="hint">Project ini tanpa foto utama.</p>';
    $('#assetsWrap').hidden = !assets.length; $('#nAssets').textContent = assets.length;
    $('#assets').innerHTML = assets.map((s, i) => card(s, i, 'Aset')).join('');
    $$('#p-slots img[data-c]').forEach(im => { const list = JSON.parse(im.dataset.c); let k = 0;
      im.onerror = () => { if (++k < list.length) im.src = list[k]; else im.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: 'Tanpa pratinjau' })); }; });
    $('#texts').innerHTML = texts.map((l, i) => `<label class="field"><span>Teks ${i + 1}</span>
      <textarea rows="2" data-t="${esc(layerKey(l))}">${esc(l.text ?? '')}</textarea></label>`).join('') || '<p class="hint">Project ini tanpa teks.</p>';
    const tk = new Set(texts.map(layerKey)), others = layers.filter(l => !tk.has(layerKey(l)));
    $('#nOthers').textContent = others.length;
    $('#others').innerHTML = others.map(l => `<label class="item" data-n="${esc((l.name || l.type || '').toLowerCase())}">
      <span class="t">${esc(l.name || l.type || l.id)} <small class="hint">${esc(l.type || '')}</small></span>
      <input type="checkbox" data-v="${esc(layerKey(l))}" ${l.visible === false ? '' : 'checked'}></label>`).join('') || '<p class="hint">Tidak ada.</p>';
  },
  bind() {
    $('#seg').onclick = e => { const b = e.target.closest('[data-p]'); if (b) this.tab(b.dataset.p); };
    $('#lyQ').oninput = e => { const q = e.target.value.toLowerCase(); $$('#others .item').forEach(i => i.hidden = !i.dataset.n.includes(q)); };
    const all = on => guard(async () => { for (const c of $$('#others .item:not([hidden]) input')) { c.checked = on; await Engine.am.setLayerVisibility(c.dataset.v, on); } await this.refresh(); });
    $('#lyOff').onclick = () => all(false); $('#lyOn').onclick = () => all(true);
    const am = () => Engine.am;
    $('#p-slots').onclick = e => { const b = e.target.closest('[data-slot]'); if (!b) return;
      guard(async () => { const f = await pickFile('image/*,video/*'); if (!f) return;
        await am().applyMedia(b.dataset.slot, f); this.replaced.set(b.dataset.slot, URL.createObjectURL(f)); await this.refresh(); this.build(); toast('Foto diganti'); }); };
    let t; $('#texts').oninput = e => { const k = e.target.dataset.t; if (!k) return;
      clearTimeout(t); t = setTimeout(() => guard(async () => { await am().setText(k, e.target.value); await this.refresh(); }), 250); };
    $('#others').onchange = e => { const k = e.target.dataset.v; if (k) guard(async () => { await am().setLayerVisibility(k, e.target.checked); await this.refresh(); }); };
    $('#tVideo').onclick = () => guard(async () => {
      const s = await am().checkExportSupport({ height: 720, fps: 30, needAudio: am().getState().hasAudio });
      if (s.mode === 'none') throw new Error(s.reason);
      const p = $('#vP'); p.hidden = false; p.value = 0;
      try {
        const v = await am().renderVideo({ height: 720, fps: 30, quality: 'high', audio: true, onProgress: g => p.value = g.progressPct || 0 });
        download(v.blobUrl, 'motionsaku.' + (v.type.includes('webm') ? 'webm' : 'mp4')); toast('Video tersimpan');
      } finally { p.hidden = true; }
    });
  }
};
