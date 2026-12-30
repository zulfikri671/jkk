/**
 * JKK — contoh.js
 * Server tiruan untuk mode contoh (alamat diakhiri ?contoh). Datanya karangan, hanya di memori, dan hilang saat halaman ditutup.
 * Dipakai untuk mencoba tampilan sebelum backend dipasang. Tidak dimuat pada pemakaian biasa.
 */
window.JKK_CONTOH = (() => {
  const kini = hariIni(), ini = kini.slice(0, 7), pin = { ayah: '123456', ibu: '123456' };
  const K = (idKategori, nama, jenis, ikon, warna, anggaran = 0) => ({ idKategori, nama, jenis, ikon, warna, status: 'aktif', anggaran, riwayatAnggaran: [] });
  let versi = 1, no = 0, benih = 7, pengaturan = { batasKuning: 80, emailPeringatan: true, namaKeluarga: 'Keluarga Contoh', cadangan: kini };
  const pengguna = [{ id: 'ayah', nama: 'Ayah', email: 'ayah@contoh.com' }, { id: 'ibu', nama: 'Ibu', email: 'ibu@contoh.com' }], trx = [], terhapus = {};
  let kategori = [K('m1', 'Gaji', 'masuk', 'wallet2', '#2E8B57'), K('m2', 'Tunjangan', 'masuk', 'award', '#0E8C8C'), K('m3', 'Usaha Sampingan', 'masuk', 'shop', '#2F6FD0'), K('m4', 'Pemasukan Lain', 'masuk', 'plus-circle', '#6B7A90'),
    K('k1', 'Belanja Dapur', 'keluar', 'basket', '#2E8B57', 2400000), K('k2', 'Listrik dan Air', 'keluar', 'lightning-charge', '#C8641B', 550000), K('k3', 'Internet dan Pulsa', 'keluar', 'wifi', '#2F6FD0'), K('k4', 'Transportasi', 'keluar', 'car-front', '#0E8C8C', 700000), K('k5', 'Pendidikan', 'keluar', 'mortarboard', '#8062DC'), K('k6', 'Kesehatan', 'keluar', 'heart-pulse', '#C2488A'), K('k7', 'Cicilan', 'keluar', 'credit-card', '#94703F'), K('k8', 'Sosial dan Donasi', 'keluar', 'people', '#2F6FD0'), K('k9', 'Hiburan', 'keluar', 'film', '#C2488A', 150000), K('k10', 'Pengeluaran Lain', 'keluar', 'three-dots', '#6B7A90')];
  const acak = (a, b, k = 1000) => { benih = (benih * 48271) % 2147483647; return Math.round((a + (b - a) * (benih / 2147483647)) / k) * k; };
  const isi = (ym, hari, id, nominal, catatan, oleh) => {
    const tanggal = `${ym}-${String(hari).padStart(2, '0')}`; if (tanggal > kini) return;
    no++; trx.push({ id: 'c' + no, tanggal, jenis: kategori.find(k => k.idKategori === id).jenis, idKategori: id, nominal, catatan, dicatatOleh: oleh, waktuInput: `${tanggal}T${String(6 + no % 14).padStart(2, '0')}:${String(no * 7 % 60).padStart(2, '0')}:00+07:00`, diubahOleh: '', waktuUbah: '' });
  };
  for (let i = -13; i <= 0; i++) {
    const ym = JKK.geserBulan(ini, i);
    isi(ym, 1, 'm1', 6500000, 'Gaji ' + bulanSaja(ym), 'ayah'); isi(ym, 1, 'm2', 1500000, 'Tunjangan', 'ayah');
    [6, 14, 21].forEach(h => isi(ym, h, 'm3', acak(400000, 900000, 25000), 'Pesanan kue', 'ibu'));
    isi(ym, 2, 'k7', 1850000, 'Angsuran rumah', 'ayah'); isi(ym, 3, 'k5', acak(600000, 850000, 25000), 'SPP dan buku', 'ibu');
    isi(ym, 5, 'k2', acak(420000, 560000), 'Token listrik dan PDAM', 'ayah'); isi(ym, 6, 'k3', 385000, 'Internet rumah', 'ayah');
    for (let h = 2; h <= 28; h += 4) isi(ym, h, 'k1', acak(260000, 480000), ['Pasar mingguan', 'Beras dan minyak', 'Sayur dan lauk', ''][h % 4], h % 3 ? 'ibu' : 'ayah');
    for (let h = 4; h <= 28; h += 6) isi(ym, h, 'k4', acak(60000, 150000, 5000), 'Bensin', 'ayah');
    [7, 14, 21].forEach(h => isi(ym, h, 'k8', 50000, 'Infak dan arisan', 'ibu'));
    isi(ym, 12, 'k9', acak(100000, 300000, 5000), 'Jalan-jalan', 'ibu'); if (i % 2) isi(ym, 17, 'k6', acak(90000, 350000, 5000), 'Obat dan periksa', 'ibu');
    isi(ym, 19, 'k10', acak(50000, 220000, 5000), 'Perlengkapan rumah', 'ibu'); if (i === -5) isi(ym, 23, 'k10', 3400000, 'Servis motor dan kulkas', 'ayah');
  }
  const galat = (code, message, data) => { throw Object.assign(new Error(message), { code, data }); }, salin = x => JSON.parse(JSON.stringify(x));
  const ringkasan = () => trx.reduce((o, t) => { const ym = t.tanggal.slice(0, 7); JKK.tambah(o[ym] = o[ym] || JKK.bulanKosong(), t, 1); return o; }, {});
  const bulan = yms => { const r = ringkasan(); return Object.fromEntries(yms.map(ym => [ym, r[ym] || null])); };
  const daftarKat = () => kategori.map(k => ({ ...k, jumlahPakai: trx.filter(t => t.idKategori === k.idKategori).length }));
  const antara = (a, b) => trx.filter(t => t.tanggal.slice(0, 7) >= a && t.tanggal.slice(0, 7) <= b), naik = () => versi++;
  const AKSI = {
    masuk: (s, p) => pin[p.idPengguna] === p.pin ? { token: 'contoh.' + p.idPengguna, habis: Date.now() + 216e5, pengguna: { id: p.idPengguna, nama: pengguna.find(u => u.id === p.idPengguna).nama }, wajibGantiPin: false } : galat('VALIDATION', 'PIN salah. PIN contoh: 123456.'),
    keluar: () => ({}), cek: () => ({ versi: 'c' + versi }), prosesAntrean: () => ({ terkirim: 0 }),
    gantiPin: (s, p) => { if (pin[s] !== p.pinLama) galat('VALIDATION', 'PIN lama salah.'); pin[s] = p.pinBaru; return { token: 'contoh.' + s, habis: Date.now() + 216e5 }; },
    awal: () => ({ versi: 'c' + versi, pengguna, kategori: daftarKat(), pengaturan, ringkasan: ringkasan(), dari: JKK.geserBulan(ini, -1), sampai: ini, transaksi: antara(JKK.geserBulan(ini, -1), ini) }),
    transaksi: (s, p) => ({ dari: p.dari, sampai: p.sampai, transaksi: antara(p.dari, p.sampai) }),
    simpanTransaksi: (s, { data: d }) => {
      const h = JKK.periksaTransaksi(d, hariIni()); if (h.galat) galat('VALIDATION', Object.values(h.galat)[0]);
      let t = trx.find(x => x.id === d.id); const yms = [d.tanggal.slice(0, 7)], w = new Date().toISOString();
      if (t) { yms.push(t.tanggal.slice(0, 7)); Object.assign(t, h.data, { diubahOleh: s, waktuUbah: w }); } else trx.push(t = { id: d.id, ...h.data, dicatatOleh: s, waktuInput: w, diubahOleh: '', waktuUbah: '' });
      naik(); return { transaksi: t, ringkasan: bulan(yms) };
    },
    hapusTransaksi: (s, { id }) => { const i = trx.findIndex(t => t.id === id); if (i < 0) return { id, ringkasan: {} }; const [t] = trx.splice(i, 1); terhapus[id] = t; naik(); return { id, ringkasan: bulan([t.tanggal.slice(0, 7)]) }; },
    pulihkanTransaksi: (s, { id }) => { const t = trx.find(x => x.id === id) || terhapus[id]; if (!t) galat('NOT_FOUND', 'Transaksi ini sudah tidak ada.'); if (terhapus[id]) { trx.push(t); delete terhapus[id]; naik(); } return { transaksi: t, ringkasan: bulan([t.tanggal.slice(0, 7)]) }; },
    simpanKategori: (s, { data: d }) => { const k = kategori.find(x => x.idKategori === d.idKategori); if (k && d.anggaran !== undefined && d.anggaran !== k.anggaran) k.riwayatAnggaran = JKK.ubahAnggaran(k.riwayatAnggaran, k.anggaran, d.anggaran, ini); if (k) Object.assign(k, { nama: d.nama, ikon: d.ikon, warna: d.warna, status: 'aktif' }, d.anggaran === undefined ? {} : { anggaran: d.anggaran }); else kategori.push(K(d.idKategori, d.nama, d.jenis, d.ikon, d.warna, d.anggaran)); naik(); return { kategori: daftarKat() }; },
    hapusKategori: (s, { id }) => { const k = kategori.find(x => x.idKategori === id), pakai = trx.some(t => t.idKategori === id); if (pakai) k.status = 'nonaktif'; else kategori = kategori.filter(x => x !== k); naik(); return { hasil: pakai ? 'disembunyikan' : 'dihapus', kategori: daftarKat() }; },
    simpanPengaturan: (s, { data: d }) => { pengaturan = { cadangan: kini, batasKuning: d.batasKuning, emailPeringatan: d.emailPeringatan, namaKeluarga: d.namaKeluarga }; pengguna.forEach(u => { u.email = d.email[u.id]; if (u.id === s) u.nama = d.namaTampilan; }); naik(); return { pengguna, pengaturan }; }
  };
  const jalankan = (aksi, token, p) => { try { return { ok: true, data: salin(AKSI[aksi](String(token).split('.')[1], p || {})) }; } catch (e) { return { ok: false, error: { code: e.code || 'SERVER', message: e.message, data: e.data } }; } };
  return async badan => {
    await new Promise(r => setTimeout(r, 260));
    const { _sesudah, ...p } = badan.payload || {}, lama = 'c' + versi, r = jalankan(badan.action, badan.token, p);
    if (r.ok) { r.versiLama = lama; r.versi = 'c' + versi; if (_sesudah) r.sesudah = _sesudah.map(([a, x]) => jalankan(a, (r.data.token || badan.token), x)); }
    return r;
  };
})();
