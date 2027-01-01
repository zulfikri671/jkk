/**
 * JKK — data.js
 * Sambungan ke server, data di memori, dan antrean simpan.
 *
 * Kenapa tanpa jeda: ringkasan semua bulan dikirim sekali saat masuk, jadi Beranda dan Rekap dihitung di sini.
 * Setiap simpanan langsung tampil, lalu dikirim lewat antrean. Kiriman ulang aman karena server mengenali ID yang sama.
 */
const CFG = window.JKK_CONFIG || {};
const MODE_CONTOH = !!window.JKK_PAKSA_CONTOH || /[?&]contoh\b/.test(location.search);
const URL_SIAP = /^https?:\/\/(script\.google\.com\/(a\/)?macros\/[\w./-]+|localhost:\d+)\/exec$/.test(CFG.GAS_URL || '') && !/GANTI|XXXX/.test(CFG.GAS_URL);
const PESAN_JARINGAN = 'Periksa koneksi internet lalu coba lagi.';
const tidur = ms => new Promise(r => setTimeout(r, ms));
function apiError(message, code, data) { const e = new Error(message || PESAN_JARINGAN); e.code = code || 'SERVER'; e.data = data; return e; }

// ── SESI ────────────────────────────────────────────────────────────────────
// Token berumur paling lama 6 jam. Data keuangan hanya di sessionStorage (hilang saat tab ditutup).
let sesi = null;                       // { token, habis, pengguna: { id, nama } }
const Sesi = {
  simpan() { try { sesi ? localStorage.setItem('jkkSesi', JSON.stringify(sesi)) : localStorage.removeItem('jkkSesi'); } catch (e) {} },
  baca() { try { const s = JSON.parse(localStorage.getItem('jkkSesi') || 'null'); return s && s.token && s.pengguna ? s : null; } catch (e) { return null; } },
  masihBerlaku: s => !!s && Number(s.habis) > Date.now() + 5000
};
/** [REV 2026-12-30] W1: tanda dari server bahwa perangkat ini pernah masuk dengan PIN benar. Tidak bisa dipakai membuka data, jadi tetap disimpan setelah keluar. */
const Perangkat = {
  _semua() { try { return JSON.parse(localStorage.getItem('jkkPerangkat') || '{}') || {}; } catch (e) { return {}; } },
  baca(id) { return this._semua()[id] || ''; },
  simpan(id, tanda) { if (tanda && !MODE_CONTOH) try { localStorage.setItem('jkkPerangkat', JSON.stringify(Object.assign(this._semua(), { [id]: tanda }))); } catch (e) {} }
};

// ── PANGGILAN SERVER ────────────────────────────────────────────────────────
const AKSI_BACA = { awal: 1, transaksi: 1, cek: 1 };
const API = {
  ms: 0,
  /** Selalu text/plain: browser tidak mengirim permintaan pendahuluan, jadi setiap aksi cukup satu perjalanan. */
  async kirim(action, payload = {}, { sesudah, token } = {}) {
    const isi = Object.assign({}, payload); if (sesudah) isi._sesudah = sesudah;
    const badan = { action, token: token || (sesi ? sesi.token : ''), payload: isi };
    for (let coba = 0; ; coba++) {
      let res;
      try { res = await this._sekali(badan); }
      catch (e) { if (AKSI_BACA[action] && coba < 2) { await tidur(500 * (coba + 1)); continue; } throw apiError(PESAN_JARINGAN, 'JARINGAN'); }
      if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) { await tidur(700 * (coba + 1)); continue; }
      this.ms = res.ms || 0;
      if (res.ok) return res;
      const er = res.error || {};
      if (er.code === 'SESI_HABIS' && sesi && badan.token === sesi.token) akhiriSesi('Sesi berakhir. Masuk lagi untuk melanjutkan.');
      throw apiError(er.message, er.code, er.data);
    }
  },
  async _sekali(badan) {
    if (MODE_CONTOH) return window.JKK_CONTOH(badan);
    const henti = new AbortController(), t = setTimeout(() => henti.abort(), 40000);
    try {
      const r = await fetch(CFG.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(badan), redirect: 'follow', signal: henti.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return JSON.parse(await r.text());
    } finally { clearTimeout(t); }
  },
  /** Bangunkan server selagi pengguna mengetik PIN. */
  hangatkan() { if (!MODE_CONTOH && URL_SIAP) fetch(CFG.GAS_URL + '?w=1', { mode: 'no-cors' }).catch(() => {}); }
};

// ── DATA DI MEMORI ──────────────────────────────────────────────────────────
// D = data yang sudah dipastikan server · T = yang tampil di layar (D + isi antrean)
let D = dataKosong(), T = null;
let epoch = 0;                         // naik setiap server menerima tulisan, supaya jawaban lama tidak menimpa yang baru
function dataKosong() { return { versi: '', pengguna: [], kategori: [], pengaturan: null, ringkasan: {}, trx: {}, siap: false }; }
const urutTrx = (a, b) => b.tanggal.localeCompare(a.tanggal) || String(b.waktuInput).localeCompare(String(a.waktuInput)) || b.id.localeCompare(a.id);
const bulanTrx = t => t.tanggal.slice(0, 7);

function susunTampak() {
  const r = Object.assign({}, D.ringkasan), t = Object.assign({}, D.trx), kt = D.kategori.map(k => Object.assign({}, k)), salin = {}, salinT = {};
  const v = { pengguna: D.pengguna, kategori: kt, pengaturan: D.pengaturan, ringkasan: r, trx: t, siap: D.siap };
  const bln = ym => { if (!salin[ym]) { salin[ym] = 1; r[ym] = r[ym] ? JKK.salinBulan(r[ym]) : JKK.bulanKosong(); } return r[ym]; };
  const daftar = ym => { if (!t[ym] && !D.ringkasan[ym]) t[ym] = []; if (!t[ym]) return null; if (!salinT[ym]) { salinT[ym] = 1; t[ym] = t[ym].slice(); } return t[ym]; };
  const buang = x => { const l = daftar(bulanTrx(x)); if (l) { const i = l.findIndex(y => y.id === x.id); if (i >= 0) l.splice(i, 1); } };
  const pakai = (id, n) => { const k = kt.find(x => x.idKategori === id); if (k) k.jumlahPakai += n; };
  const selip = (l, x) => { const i = l.findIndex(y => urutTrx(x, y) < 0); l.splice(i < 0 ? l.length : i, 0, x); };
  Antre.isi.forEach(op => {
    const d = op.data;
    if (op.aksi === 'simpanTransaksi') {
      const ditolak = op.status === 'ditolak';
      if (op.lama) { buang(op.lama); JKK.tambah(bln(bulanTrx(op.lama)), op.lama, -1); pakai(op.lama.idKategori, -1); }
      const l = daftar(bulanTrx(d)), baris = Object.assign({ dicatatOleh: sesi ? sesi.pengguna.id : '', waktuInput: op.waktu, diubahOleh: '', waktuUbah: '' }, op.lama || {}, { id: d.id, tanggal: d.tanggal, jenis: d.jenis, idKategori: d.idKategori, nominal: d.nominal, catatan: d.catatan }, { _tunda: ditolak ? 'ditolak' : 'antre', _pesan: op.pesan || '', _baru: d.baru });
      if (l) selip(l, baris);
      if (!ditolak) { JKK.tambah(bln(bulanTrx(d)), d, 1); pakai(d.idKategori, 1); }
    } else if (op.aksi === 'hapusTransaksi') { buang(op.lama); JKK.tambah(bln(bulanTrx(op.lama)), op.lama, -1); }
    else if (op.aksi === 'pulihkanTransaksi') { const l = daftar(bulanTrx(op.lama)); if (!l || !l.some(y => y.id === op.id)) { if (l) selip(l, Object.assign({}, op.lama, { _tunda: 'antre' })); JKK.tambah(bln(bulanTrx(op.lama)), op.lama, 1); } }
    else if (op.aksi === 'simpanKategori') { const k = kt.find(x => x.idKategori === d.idKategori); if (k && k.riwayatAnggaran && d.anggaran !== undefined && d.anggaran !== k.anggaran) k.riwayatAnggaran = JKK.ubahAnggaran(k.riwayatAnggaran, k.anggaran, d.anggaran, hariIni().slice(0, 7)); if (k) Object.assign(k, { nama: d.nama, ikon: d.ikon, warna: d.warna, status: 'aktif' }, d.anggaran === undefined ? {} : { anggaran: d.anggaran }); else kt.push({ anggaran: d.anggaran || 0, idKategori: d.idKategori, nama: d.nama, jenis: d.jenis, ikon: d.ikon, warna: d.warna, status: 'aktif', jumlahPakai: 0 }); }
    else if (op.aksi === 'hapusKategori') { const i = kt.findIndex(x => x.idKategori === op.id); if (i >= 0) { if (kt[i].jumlahPakai > 0) kt[i].status = 'nonaktif'; else kt.splice(i, 1); } }
    else if (op.aksi === 'simpanPengaturan') {
      v.pengaturan = Object.assign({}, v.pengaturan, { batasKuning: d.batasKuning, emailPeringatan: d.emailPeringatan, namaKeluarga: d.namaKeluarga });
      v.pengguna = v.pengguna.map(u => Object.assign({}, u, { email: d.email[u.id] || '' }, sesi && u.id === sesi.pengguna.id ? { nama: d.namaTampilan } : {}));
    }
  });
  T = v;
}
/** Dipanggil setiap data berubah: susun ulang, simpan, lalu gambar layar yang sedang terbuka. */
function dataBerubah({ gambar = true } = {}) { susunTampak(); Simpanan.data(); if (gambar) gambarLayar(); }

function pasangAwal(d) {
  const lama = D, trx = {};
  for (let ym = d.dari; ym <= d.sampai; ym = JKK.geserBulan(ym, 1)) trx[ym] = [];
  d.transaksi.forEach(t => { (trx[bulanTrx(t)] = trx[bulanTrx(t)] || []).push(t); });
  // Bulan lain yang sudah dimuat tetap dipakai selama ringkasannya tidak berubah.
  Object.keys(lama.trx).forEach(ym => { if (!trx[ym] && JSON.stringify(lama.ringkasan[ym]) === JSON.stringify(d.ringkasan[ym])) trx[ym] = lama.trx[ym]; });
  Object.keys(trx).forEach(ym => trx[ym].sort(urutTrx));
  D = { versi: d.versi, pengguna: d.pengguna, kategori: d.kategori, pengaturan: d.pengaturan, ringkasan: d.ringkasan, trx, siap: true };
}
const Simpanan = {
  _t: 0,
  kunci: () => 'jkkData_' + (sesi ? sesi.pengguna.id : ''),
  data() { clearTimeout(this._t); this._t = setTimeout(() => { this.kategori(); if (sesi && D.siap && !MODE_CONTOH) try { sessionStorage.setItem(this.kunci(), JSON.stringify(D)); } catch (e) { try { sessionStorage.removeItem(this.kunci()); } catch (x) {} } }, 500); },
  pulihkan() { try { const d = JSON.parse(sessionStorage.getItem(this.kunci()) || 'null'); if (d && d.siap) { D = d; return true; } } catch (e) {} return false; },
  /** [REV 2026-12-30] S2: hanya nama, ikon, dan warna kategori, tanpa angka apa pun, supaya form Catat bisa dibuka tanpa menunggu server. */
  kunciKategori: () => 'jkkKategori_' + (sesi ? sesi.pengguna.id : ''),
  kategori() { if (sesi && D.siap && !MODE_CONTOH) try { localStorage.setItem(this.kunciKategori(), JSON.stringify(D.kategori.map(k => ({ idKategori: k.idKategori, nama: k.nama, jenis: k.jenis, ikon: k.ikon, warna: k.warna, status: k.status })))); } catch (e) {} },
  bacaKategori() { try { const k = JSON.parse(localStorage.getItem(this.kunciKategori()) || '[]'); return Array.isArray(k) ? k.map(x => Object.assign(x, { jumlahPakai: 0 })) : []; } catch (e) { return []; } },
  hapus() { clearTimeout(this._t); try { Object.keys(localStorage).filter(k => k.startsWith('jkkKategori_')).forEach(k => localStorage.removeItem(k)); } catch (e) {} try { Object.keys(sessionStorage).filter(k => k.startsWith('jkkData_')).forEach(k => sessionStorage.removeItem(k)); } catch (e) {} }
};

// ── MEMUAT DAN MENYEGARKAN ──────────────────────────────────────────────────
let _segar = null, _ulangSegar = false, terakhirCek = 0;
/** Ambil data terbaru. Bila ada tulisan yang masuk selagi menunggu, jawabannya dibuang dan diambil lagi. */
function segarkan() {
  if (_segar) { _ulangSegar = true; return _segar; }
  const mulai = epoch;
  return _segar = API.kirim('awal').then(r => {
    _segar = null; terakhirCek = Date.now();
    if (!sesi) return;
    if (mulai !== epoch || _ulangSegar) { _ulangSegar = false; return segarkan(); }
    pasangAwal(r.data); dataBerubah(); siapkanRiwayat();
  }, e => { _segar = null; _ulangSegar = false; throw e; });
}
/** Tanya versi saja. Data baru diambil hanya bila ada perubahan dari perangkat lain. */
async function cekPerubahan() {
  if (!sesi || !D.siap || document.hidden || Antre.sibuk) return;
  terakhirCek = Date.now();
  try { const r = await API.kirim('cek'); if (sesi && r.data.versi !== D.versi && !Antre.sibuk) await segarkan(); } catch (e) {}
}
const _muat = {};
/** Pastikan daftar transaksi dari..sampai ada di memori. Bulan tanpa catatan tidak perlu ditanyakan ke server. */
function muatRentang(dari, sampai) {
  const kurang = [];
  for (let ym = dari; ym <= sampai; ym = JKK.geserBulan(ym, 1)) if (!D.trx[ym]) { if (D.ringkasan[ym]) kurang.push(ym); else D.trx[ym] = []; }
  if (!kurang.length) { susunTampak(); return Promise.resolve(); }
  const a = kurang[0], b = kurang[kurang.length - 1], k = a + b;
  if (_muat[k]) return _muat[k];
  const mulai = epoch;
  return _muat[k] = API.kirim('transaksi', { dari: a, sampai: b }).then(r => {
    delete _muat[k]; if (!sesi) return;
    const g = {}; for (let ym = a; ym <= b; ym = JKK.geserBulan(ym, 1)) g[ym] = [];
    r.data.transaksi.forEach(t => g[bulanTrx(t)].push(t));
    if (mulai !== epoch) return muatRentang(dari, sampai);                 // ada tulisan yang masuk selagi menunggu, ambil lagi
    Object.keys(g).forEach(ym => { if (!D.trx[ym]) D.trx[ym] = g[ym].sort(urutTrx); });
    susunTampak(); Simpanan.data();
  }, e => { delete _muat[k]; throw e; });
}
/** Saat senggang, ambil daftar 12 bulan terakhir sekaligus supaya pindah bulan di Riwayat tidak menunggu. */
function siapkanRiwayat() {
  const kerja = () => {
    if (!sesi || !D.siap) return;
    const kini = hariIni().slice(0, 7); let n = 0, dari = kini;
    for (let i = 0; i < 12; i++) { const ym = JKK.geserBulan(kini, -i), r = D.ringkasan[ym]; if (r) n += Object.keys(r.c).reduce((s, id) => s + r.c[id][1], 0); if (n > 2500) break; dari = ym; }
    muatRentang(dari, kini).catch(() => {});
  };
  window.requestIdleCallback ? requestIdleCallback(kerja, { timeout: 2500 }) : setTimeout(kerja, 800);
}

// ── ANTREAN SIMPAN ──────────────────────────────────────────────────────────
const idBaru = awalan => awalan + '_' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
const JEDA_ULANG = [2, 5, 10, 20, 30, 60];
const Antre = {
  isi: [], sibuk: false, gagal: 0, _t: 0, _selesai: new Set(),
  // Hanya catatan yang BELUM terkirim yang disimpan di localStorage, supaya tidak hilang bila aplikasi tertutup. Terhapus begitu diterima server.
  kunci: () => 'jkkAntre_' + (sesi ? sesi.pengguna.id : ''),
  // [REV 2026-12-30] W4: simpanan ini dipakai bersama semua jendela yang terbuka. Tiap catatan punya kode, dan catatan milik jendela lain tidak ditimpa.
  _baca() { try { const a = JSON.parse(localStorage.getItem(this.kunci()) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
  _asing() { const punya = new Set(this.isi.map(o => o.kode)); return this._baca().filter(o => o.kode && !punya.has(o.kode) && !this._selesai.has(o.kode)); },
  _siapkan: o => Object.assign(o, { kode: o.kode || idBaru('op') }, o.status === 'kirim' ? { status: 'antre', coba: (o.coba || 0) + 1 } : {}),
  simpan() { if (!sesi || MODE_CONTOH) return; try { const semua = this._asing().concat(this.isi); semua.length ? localStorage.setItem(this.kunci(), JSON.stringify(semua)) : localStorage.removeItem(this.kunci()); } catch (e) {} },
  pulihkan() { this.gagal = 0; this.isi = this._baca().map(this._siapkan); },
  /** Ambil alih catatan dari jendela yang sudah ditutup. Yang umurnya di bawah satu menit dibiarkan, karena jendelanya mungkin masih mengirim. */
  _titipan() { if (!sesi || MODE_CONTOH) return; const t = this._asing().filter(o => Date.now() - new Date(o.waktu) > 60000).map(this._siapkan); if (t.length) { this.isi = t.concat(this.isi); epoch++; dataBerubah(); gambarSinkron(); } },
  /** Jendela lain menulis simpanan: ikuti isian yang lebih baru, dan pastikan catatan jendela ini masih ada di sana. */
  dariJendelaLain() {
    const ada = new Map(this._baca().map(o => [o.kode, o])); let baru = false;
    this.isi.forEach(o => { const x = ada.get(o.kode); if (x && o.data && x.data && o.status !== 'kirim' && (x.ubah || 0) > (o.ubah || 0)) { Object.assign(o, { data: x.data, ubah: x.ubah, status: 'antre' }); delete o.pesan; baru = true; } });
    if (this.isi.some(o => !ada.has(o.kode))) this.simpan();
    if (baru) { epoch++; dataBerubah(); }
  },
  menunggu() { return this.isi.filter(o => o.status !== 'ditolak').length; },
  _tambah(op) { const o = Object.assign({ status: 'antre', coba: 0, waktu: new Date().toISOString() }, op, { kode: idBaru('op') }); this.isi.push(o); this._ubah(); return o; },
  _ubah() { if (this._tahan) return; epoch++; this.simpan(); dataBerubah(); gambarSinkron(); this.jalan(); },
  /** [REV 2027-01-01] Banyak perubahan sekaligus: layar cukup digambar sekali, pengirimannya tetap lewat antrean yang sama. */
  sekaligus(fn) { this._tahan = true; try { fn(); } finally { this._tahan = false; } this._ubah(); },
  /** t = isi baru, lama = baris yang tampil sebelumnya (null untuk catatan baru) */
  simpanTrx(t, lama) {
    const tunggu = this.isi.find(o => o.aksi === 'simpanTransaksi' && o.data.id === t.id && o.status !== 'kirim');
    if (tunggu) { Object.assign(tunggu.data, t); tunggu.status = 'antre'; tunggu.ubah = Date.now(); delete tunggu.pesan; return this._ubah(); }
    this._tambah({ aksi: 'simpanTransaksi', data: Object.assign({}, t, { baru: !lama, waktuUbah: lama ? lama.waktuUbah || '' : '' }), lama: lama ? bersihkanBaris(lama) : null });
  },
  hapusTrx(t) {
    const o = this.isi.find(x => x.aksi === 'simpanTransaksi' && x.data.id === t.id && x.status !== 'kirim');
    let lama = bersihkanBaris(t), asal = null;
    if (o && (o.coba === 0 || o.status === 'ditolak')) { asal = o; this._lepas(o); if (o.data.baru) { this._ubah(); return { asal }; } lama = o.lama; }   // belum pernah terkirim, cukup dibuang
    return { op: this._tambah({ aksi: 'hapusTransaksi', id: t.id, lama, waktuUbah: lama.waktuUbah || '' }), asal, lama };
  },
  /** [REV 2026-12-30] S4: h = hasil hapusTrx. Bila hapusnya belum sempat dikirim, cukup ditarik dari antrean. */
  urungkan(h) {
    if (!sesi) return;
    if (h.op && !(this.isi.includes(h.op) && h.op.status === 'antre' && !h.op.coba)) {
      this._tambah({ aksi: 'pulihkanTransaksi', id: h.op.id, lama: h.lama });
      if (h.asal) { const { baru, waktuUbah, ...isi } = h.asal.data; this.simpanTrx(isi, h.lama); }
      return;
    }
    if (h.op) this._lepas(h.op);
    h.asal ? this._tambah(h.asal) : this._ubah();
  },
  simpanKat(d) { this._tambah({ aksi: 'simpanKategori', data: d }); },
  hapusKat(id) { this._tambah({ aksi: 'hapusKategori', id }); },
  simpanAtur(d) { this.isi.filter(o => o.aksi === 'simpanPengaturan' && o.status === 'antre').forEach(o => this._lepas(o)); this._tambah({ aksi: 'simpanPengaturan', data: d }); },

  async jalan() {
    clearTimeout(this._t);
    if (this.sibuk || !sesi) return;
    const op = this.isi.find(o => o.status === 'antre'); if (!op) return;
    this.sibuk = true; op.status = 'kirim'; this.simpan(); gambarSinkron();
    const muatan = op.aksi === 'hapusTransaksi' ? { id: op.id, waktuUbah: op.waktuUbah } : op.aksi === 'hapusKategori' || op.aksi === 'pulihkanTransaksi' ? { id: op.id } : { data: Object.assign({}, op.data) };
    try {
      const r = await API.kirim(op.aksi, muatan);
      this.gagal = 0; this.sibuk = false; if (sesi) this._diterima(op, r);
    } catch (e) { this.sibuk = false; if (sesi) this._ditolak(op, e); else op.status = 'antre'; }
    gambarSinkron();
    if (!this.gagal) this.jalan();
  },
  _lepas(op) { this._selesai.add(op.kode); this.isi = this.isi.filter(o => o !== op); },
  _buang(op) { this._lepas(op); this.simpan(); },
  _diterima(op, r) {
    this._buang(op); epoch++;
    const d = r.data, lain = D.versi !== r.versiLama; D.versi = r.versi;
    Object.keys(d.ringkasan || {}).forEach(ym => { if (d.ringkasan[ym]) D.ringkasan[ym] = d.ringkasan[ym]; else delete D.ringkasan[ym]; });
    if (d.transaksi) {
      const t = d.transaksi, pakai = (id, n) => { const k = D.kategori.find(x => x.idKategori === id); if (k) k.jumlahPakai += n; };
      gantiBaris(t); if (op.data) { if (op.data.baru) pakai(t.idKategori, 1); else if (op.lama.idKategori !== t.idKategori) { pakai(op.lama.idKategori, -1); pakai(t.idKategori, 1); } }
      this.isi.forEach(o => { if ((o.id || (o.data && o.data.id)) === t.id) { if (o.data) { o.data.waktuUbah = t.waktuUbah; o.data.baru = false; o.lama = t; } else { o.waktuUbah = t.waktuUbah; o.lama = t; } } });
      this.simpan();
    }
    if (op.aksi === 'hapusTransaksi') Object.keys(D.trx).forEach(ym => { D.trx[ym] = D.trx[ym].filter(t => t.id !== op.id); });
    if (d.kategori) D.kategori = d.kategori;
    if (d.pengaturan) { D.pengaturan = d.pengaturan; D.pengguna = d.pengguna; }
    dataBerubah();
    if (r.nq) API.kirim('prosesAntrean').then(x => { if (x.data.terkirim) showToast('Email peringatan dikirim', 'Pengeluaran bulan ini melebihi pemasukan.', 'info'); }).catch(() => {});
    if (lain) segarkan().catch(() => {});                                   // ada perubahan dari perangkat lain
  },
  _ditolak(op, e) {
    if (['JARINGAN', 'SERVER', 'SERVER_BUSY'].includes(e.code)) {            // dicoba lagi otomatis, isinya tidak hilang
      op.status = 'antre'; op.coba++; this.simpan();
      if (++this.gagal === 1) showToast('Belum terkirim', 'Catatan aman di perangkat ini dan akan dikirim lagi otomatis.', 'warning');
      this._t = setTimeout(() => this.jalan(), JEDA_ULANG[Math.min(this.gagal - 1, JEDA_ULANG.length - 1)] * 1000);
      return dataBerubah();
    }
    if (e.code === 'SESI_HABIS' || e.code === 'GANTI_PIN') { op.status = 'antre'; return this.simpan(); }
    if (op.aksi === 'simpanTransaksi' && op.data.baru && e.code !== 'CONFLICT') { op.status = 'ditolak'; op.pesan = e.message; this.simpan(); dataBerubah(); return showToast('Catatan belum diterima', e.message + ' Ketuk catatannya untuk memperbaiki.', 'danger'); }
    this._buang(op); epoch++;
    const terbaru = e.data && e.data.transaksi;
    if (terbaru) gantiBaris(terbaru);
    D.versi = ''; dataBerubah();
    if (op.aksi === 'hapusTransaksi' && e.code === 'NOT_FOUND') return segarkan().catch(() => {});
    segarkan().catch(() => {});
    if (e.code === 'CONFLICT' && terbaru) saatKonflik(terbaru, op); else showToast(op.aksi === 'simpanKategori' || op.aksi === 'hapusKategori' ? 'Kategori belum berubah' : op.aksi === 'simpanPengaturan' ? 'Pengaturan belum tersimpan' : 'Perubahan belum diterima', e.message, 'danger');
  },
  ulangSekarang() { this.gagal = 0; this._titipan(); this.jalan(); }
};
const bersihkanBaris = t => { const r = Object.assign({}, t); ['_tunda', '_pesan', '_baru'].forEach(k => delete r[k]); return r; };
function gantiBaris(t) {
  Object.keys(D.trx).forEach(ym => { D.trx[ym] = D.trx[ym].filter(x => x.id !== t.id); });
  const ym = bulanTrx(t);
  if (D.trx[ym]) { D.trx[ym] = D.trx[ym].concat(t).sort(urutTrx); }
}

// ── PERISTIWA LATAR ─────────────────────────────────────────────────────────
let terakhirAktif = Date.now();
['pointerdown', 'keydown'].forEach(n => addEventListener(n, () => { terakhirAktif = Date.now(); }, { passive: true, capture: true }));
setInterval(() => { const jeda = Date.now() - terakhirAktif > 120000 ? 180000 : 60000; if (Date.now() - terakhirCek > jeda) cekPerubahan(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (sesi && !Sesi.masihBerlaku(sesi)) return akhiriSesi('Sesi berakhir. Masuk lagi untuk melanjutkan.'); Antre.ulangSekarang(); if (Date.now() - terakhirCek > 20000) cekPerubahan(); } });
addEventListener('online', () => { Antre.ulangSekarang(); if (sesi && !D.siap && !_segar) muatAwal(); });
addEventListener('storage', e => { if (sesi && e.key === Antre.kunci()) Antre.dariJendelaLain(); });
addEventListener('beforeunload', e => { if (sesi && !MODE_CONTOH && Antre.menunggu()) { e.preventDefault(); e.returnValue = ''; } });
