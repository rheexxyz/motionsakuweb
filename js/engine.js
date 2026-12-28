// js/engine.js — pembungkus satu instance AM Runtime + sinkronisasi UI transport
const Engine = {
  am: null,
  sel: { layer: null, slot: null },
  init() {
    const am = this.am = window.AMPP.createAM({ attribution: false });
    am.mount($('#stage'));
    am.onLog(m => { const l = $('#log'); l.textContent += (typeof m === 'string' ? m : JSON.stringify(m)) + '\n'; l.scrollTop = l.scrollHeight; });
    this.bindTransport();
    setInterval(() => this.sync(), 250);
  },
  state() { return this.am.getState(); },
  loaded() { return this.state().durationMs > 0; },
  need() { if (!this.loaded()) throw new Error('Muat project dulu (tab Project).'); },
  sync() {
    const s = this.state(); if (!s) return;
    $('#status').textContent = s.isBusy ? (s.busyLabel || 'sibuk…') : s.durationMs ? `${s.title} · ${s.width}×${s.height}` : 'belum ada project';
    $('#empty').hidden = s.durationMs > 0;
    $('#tTime').textContent = `${Math.round(s.currentTimeMs)} / ${s.durationMs} ms`;
    if (document.activeElement !== $('#tSeek')) $('#tSeek').value = s.durationMs ? s.currentTimeMs / s.durationMs * 1000 : 0;
    $('#tMute').textContent = s.muted ? 'Unmute' : 'Mute';
  },
  bindTransport() {
    const am = this.am;
    $('#tPlay').onclick = () => guard(() => { this.need(); am.play(); });
    $('#tPause').onclick = () => am.pause();
    $('#tSeek').oninput = e => guard(() => { this.need(); return am.seek(e.target.value / 1000 * this.state().durationMs); });
    $('#tRes').onchange = e => guard(() => am.setPreviewResolution(+e.target.value));
    $('#tVol').oninput = e => am.setPreviewVolume(+e.target.value);
    $('#tMute').onclick = () => am.setPreviewMuted(!this.state().muted);
    $('#tFrame').onclick = () => guard(async () => {
      this.need();
      const f = await am.renderFrame({ timeMs: this.state().currentTimeMs, base64: false });
      download(f.blob, `motionsaku-${Math.round(this.state().currentTimeMs)}ms.png`);
      toast(`PNG ${f.width}×${f.height}, ${(f.sizeBytes / 1024) | 0} KB`);
    });
  },
  async load(input, projectName) {
    await this.am.loadPreset(input, projectName);
    await this.am.setPreviewResolution(+$('#tRes').value);
    await this.am.seek(0);
    this.sel = { layer: null, slot: null };
    toast('Project dimuat: ' + this.state().title);
  },
  reset() { this.am.pause(); this.am.destroy(); $('#stage').innerHTML = ''; $('#log').textContent = ''; this.init(); App.home(); }
};
const layerKey = l => l.key || l.id;
