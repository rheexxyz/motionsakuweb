# MotionSaku

Editor Alight Motion berbasis browser di atas AM Runtime (Browser API v1.0).

## Jalankan
- Penuh (semua endpoint HTTP): `npm start` → http://localhost:5173
  `server.js` menyajikan file statis dan mem-proxy `/api/*` ke am.zervida.my.id,
  karena Search, Font, dan Preset Finder hanya same-origin.
- Statis: buka `index.html` lewat server HTTP apa pun. Memuat project, edit, dan
  export tetap jalan; Search/Font/Finder butuh proxy.

## Struktur
- `js/engine.js` instance runtime, transport, log
- `js/api.js` klien HTTP API
- `js/auto.js` alur otomatis (TikTok → komentar → link AM → muat → font)
- `js/editor.js` layar editor: foto, teks, layer lain
- `css/style.css` tampilan

Tidak dicakup: endpoint /api/amprem/* (klaim Premium) sengaja tidak dipasang.
