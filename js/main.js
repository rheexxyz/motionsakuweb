// js/main.js — bootstrap dan pergantian layar
const App = {
  home() { $('#home').hidden = false; $('#editor').hidden = true; $('#btnHome').hidden = true; $('#steps').hidden = true; },
  edit() { Editor.replaced.forEach(URL.revokeObjectURL); Editor.replaced.clear(); Editor.tab('slots'); Editor.build(); $('#home').hidden = true; $('#editor').hidden = false; $('#btnHome').hidden = false; }
};
window.addEventListener('DOMContentLoaded', () => {
  if (!window.AMPP) { $('#homeErr').textContent = 'AM Runtime gagal dimuat dari CDN.'; return; }
  Engine.init(); Editor.bind(); App.home();
  $('#btnHome').onclick = () => Engine.reset();
  $('#homeForm').onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true;
    try { await Auto.run($('#homeUrl').value.trim()); App.edit(); }
    catch (err) { $('#homeErr').textContent = err.message || String(err); }
    finally { btn.disabled = false; }
  };
});
