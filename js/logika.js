/**
 * JKK — logika murni. Isi berkas ini SAMA PERSIS dengan backend/Logika.gs,
 * sehingga hitungan di layar selalu sama dengan hitungan di server.
 */
var JKK = (function () {
  var BATAS_NOMINAL = 9999999999;

  function geserBulan(ym, n) {
    var y = Number(ym.slice(0, 4)), i = y * 12 + Number(ym.slice(5, 7)) - 1 + n;
    return Math.floor(i / 12) + '-' + ('0' + (i % 12 + 1)).slice(-2);
  }
  function hariDalamBulan(ym) { return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate(); }
  function tanggalSah(t) { return /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(t) && Number(t.slice(8)) >= 1 && Number(t.slice(8)) <= hariDalamBulan(t.slice(0, 7)); }
  /** Potongan ke-0 = tanggal 1–7, ke-1 = 8–14, …, ke-4 = 29–akhir. */
  function potongan(t) { return Math.min(4, Math.floor((Number(t.slice(8, 10)) - 1) / 7)); }

  /**
   * Ringkasan satu bulan:
   * m, k = total masuk, keluar · g = 10 angka (masuk, keluar × 5 potongan) · c = { idKategori: [total, jumlah, jenis] } · u = waktu perubahan terakhir
   */
  function bulanKosong() { return { m: 0, k: 0, g: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], c: {}, u: '' }; }
  function salinBulan(b) { var c = {}; Object.keys(b.c).forEach(function (id) { c[id] = b.c[id].slice(); }); return { m: b.m, k: b.k, g: b.g.slice(), c: c, u: b.u }; }
  function tambah(b, t, tanda) {
    var masuk = t.jenis === 'masuk', v = t.nominal * tanda, x = b.c[t.idKategori] || (b.c[t.idKategori] = [0, 0, t.jenis]);
    if (masuk) b.m += v; else b.k += v;
    b.g[potongan(t.tanggal) * 2 + (masuk ? 0 : 1)] += v;
    x[0] += v; x[1] += tanda;
    if (x[1] <= 0) delete b.c[t.idKategori];
    return b;
  }

  /**
   * [REV 2026-12-30] W2: anggaran satu kategori pada bulan tertentu.
   * riwayatAnggaran = [[mulai, nominal], …] urut dari yang paling lama; mulai '' berarti sejak awal. Tanpa riwayat, satu angka berlaku untuk semua bulan.
   */
  function anggaranBulan(k, ym) {
    var r = k.riwayatAnggaran, v = 0;
    if (!r || !r.length) return Number(k.anggaran) || 0;
    r.forEach(function (x) { if (x[0] <= ym) v = x[1]; });
    return v;
  }
  /** Catat angka baru mulai bulan ym. Bulan sebelumnya tetap memakai angka lama. */
  function ubahAnggaran(riwayat, lama, baru, ym) {
    var r = (riwayat && riwayat.length ? riwayat : [['', lama || 0]]).filter(function (x) { return x[0] < ym; });
    if (!r.length || r[r.length - 1][1] !== baru) r.push([ym, baru]);
    return r;
  }

  /** PRD F7. Dibandingkan sebagai bilangan bulat supaya batasnya tepat. */
  function status(masuk, keluar, batas) { return !masuk ? 'netral' : keluar > masuk ? 'merah' : keluar * 100 >= batas * masuk ? 'kuning' : 'aman'; }

  function bulanDari(ringkasan, ym) { return ringkasan[ym] || bulanKosong(); }
  function daftarKategori(kumpulan) {
    var c = {};
    kumpulan.forEach(function (b) { Object.keys(b.c).forEach(function (id) { var x = b.c[id], y = c[id] || (c[id] = { idKategori: id, jenis: x[2], total: 0, jumlah: 0 }); y.total += x[0]; y.jumlah += x[1]; }); });
    return Object.keys(c).map(function (id) { return c[id]; });
  }
  function beranda(ringkasan, ym) {
    var b = bulanDari(ringkasan, ym), l = bulanDari(ringkasan, geserBulan(ym, -1));
    return { bulan: ym, masuk: b.m, keluar: b.k, masukLalu: l.m, keluarLalu: l.k, kategori: daftarKategori([b]),
      seri: [-5, -4, -3, -2, -1, 0].map(function (n) { var k = geserBulan(ym, n), x = bulanDari(ringkasan, k); return { kunci: k, masuk: x.m, keluar: x.k }; }) };
  }
  function rekap(ringkasan, periode, akhir) {
    var n = periode === 'tahunan' ? 12 : periode === '6bulanan' ? 6 : 1, bulan = [], i;
    for (i = n - 1; i >= 0; i--) bulan.push(geserBulan(akhir, -i));
    var isi = bulan.map(function (k) { return bulanDari(ringkasan, k); }), seri;
    if (n > 1) seri = bulan.map(function (k, j) { return { kunci: k, masuk: isi[j].m, keluar: isi[j].k }; });
    else {
      var h = hariDalamBulan(akhir), g = isi[0].g;
      seri = [[1, 7], [8, 14], [15, 21], [22, 28], [29, h]].map(function (r, j) { return { kunci: r[0] === r[1] ? String(r[0]) : r[0] + '-' + r[1], awal: r[0], masuk: g[j * 2], keluar: g[j * 2 + 1] }; }).filter(function (s) { return s.awal <= h; });
    }
    return { masuk: isi.reduce(function (s, b) { return s + b.m; }, 0), keluar: isi.reduce(function (s, b) { return s + b.k; }, 0), seri: seri, kategori: daftarKategori(isi),
      banding: [geserBulan(bulan[0], -1)].concat(bulan).map(function (k) { var x = bulanDari(ringkasan, k); return { bulan: k, masuk: x.m, keluar: x.k }; }) };
  }

  /** Periksa isian transaksi. Kembalikan { galat: { isian: pesan } } atau { data }. */
  function periksaTransaksi(d, hariIni) {
    var g = {}, nominal = d.nominal, catatan = String(d.catatan === undefined || d.catatan === null ? '' : d.catatan).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
    if (d.jenis !== 'masuk' && d.jenis !== 'keluar') g.jenis = 'Pilih Pengeluaran atau Pemasukan.';
    if (typeof nominal !== 'number' || nominal !== Math.floor(nominal) || nominal < 1) g.nominal = 'Isi nominal lebih dari 0.';
    else if (nominal > BATAS_NOMINAL) g.nominal = 'Nominal paling besar Rp 9.999.999.999.';
    if (!d.idKategori) g.kategori = 'Pilih satu kategori.';
    if (!tanggalSah(String(d.tanggal || ''))) g.tanggal = 'Isi tanggal transaksi.';
    else if (d.tanggal > hariIni) g.tanggal = 'Tanggal tidak boleh lebih dari hari ini.';
    if (catatan.length > 150) g.catatan = 'Catatan paling panjang 150 karakter.';
    return Object.keys(g).length ? { galat: g } : { data: { tanggal: d.tanggal, jenis: d.jenis, idKategori: String(d.idKategori), nominal: nominal, catatan: catatan } };
  }

  return { BATAS_NOMINAL: BATAS_NOMINAL, geserBulan: geserBulan, hariDalamBulan: hariDalamBulan, tanggalSah: tanggalSah, bulanKosong: bulanKosong, salinBulan: salinBulan, tambah: tambah, status: status, anggaranBulan: anggaranBulan, ubahAnggaran: ubahAnggaran, beranda: beranda, rekap: rekap, periksaTransaksi: periksaTransaksi };
})();
if (typeof module !== 'undefined') module.exports = JKK;
