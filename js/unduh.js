/**
 * JKK — unduh.js
 * Pembuat PDF dan Excel. Dimuat hanya saat tombol unduh pertama kali ditekan. Berkas dibuat di perangkat, tidak lewat server.
 */
window.JKK_UNDUH = (() => {
const PUSTAKA = {
  xlsx: 'vendor/xlsx.mini.min.js',
  jspdf: 'vendor/jspdf.umd.min.js',
  autotable: 'vendor/jspdf.plugin.autotable.min.js'
};
const namaBerkas = ext => {
  const r = rentangRekap();
  return `JKK_Rekap_${state.periode === 'tahunan' ? r.sampai.slice(0, 4) : state.periode === '6bulanan' ? `${r.dari}_sampai_${r.sampai}` : r.sampai}.${ext}`;
};
async function buatExcel() {
  const r = rentangRekap(), nama = namaBerkas('xlsx');
  await Promise.all([muatRentang(r.dari, r.sampai), muatSkrip(PUSTAKA.xlsx)]);
  const d = JKK.rekap(T.ringkasan, state.periode, r.sampai);
  const lembar = (aoa, lebar, kolomAngka) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = lebar.map(wch => ({ wch }));
    Object.keys(ws).forEach(a => { if (ws[a].t === 'n' && kolomAngka.includes(a.replace(/\d/g, ''))) ws[a].z = '#,##0'; });
    return ws;
  };
  const wb = XLSX.utils.book_new();
  const trx = [];
  for (let ym = r.dari; ym <= r.sampai; ym = JKK.geserBulan(ym, 1)) (T.trx[ym] || []).forEach(t => { if (t._tunda !== 'ditolak') trx.push(t); });
  trx.sort((a, b) => urutTrx(b, a));
  XLSX.utils.book_append_sheet(wb, lembar([['Tanggal', 'Jenis', 'Kategori', 'Nominal', 'Catatan', 'Dicatat oleh']].concat(
    trx.map(t => [t.tanggal, t.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran', kat(t.idKategori).nama, t.nominal, t.catatan, namaOrang(t.dicatatOleh)])), [12, 14, 24, 16, 40, 14], ['D']), 'Transaksi');
  const st = hitungStatus(d.masuk, d.keluar, T.pengaturan.batasKuning);
  const ringkas = [['Rekap JKK', r.label], [], ['Pemasukan', d.masuk], ['Pengeluaran', d.keluar], ['Selisih', d.masuk - d.keluar], ['Rasio pengeluaran', st.teks], [],
    ['Periode', 'Pemasukan', 'Pengeluaran', 'Selisih'], ...d.seri.map(s => [labelSeri(s.kunci).penuh, s.masuk, s.keluar, s.masuk - s.keluar]), [],
    ['Kategori', 'Jenis', 'Transaksi', 'Total'], ...urutRincian(d).map(k => [kat(k.idKategori).nama, k.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran', k.jumlah, k.total])];
  XLSX.utils.book_append_sheet(wb, lembar(ringkas, [26, 18, 18, 18], ['B', 'C', 'D']), 'Ringkasan');
  XLSX.writeFile(wb, nama, { compression: true });
  return nama;
}
/** Grafik digambar sebagai garis dan kotak PDF, jadi tetap tajam saat dicetak. */
function gambarGrafikPdf(doc, seri, warna, x, y, w, h) {
  const sumbu = langkahSumbu(Math.max(1, ...seri.map(s => Math.max(s.masuk, s.keluar)))), puncak = sumbu[sumbu.length - 1], kiri = x + 15, lb = w - 15, dasar = y + h - 6, tinggi = h - 9;
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...warna.redup).setLineWidth(.2).setDrawColor(...warna.garis);
  sumbu.forEach(v => { const yy = dasar - v / puncak * tinggi; doc.line(kiri, yy, kiri + lb, yy).text(bersih(v ? formatRingkas(v) : '0'), kiri - 2, yy + 1, { align: 'right' }); });
  const lk = lb / seri.length, tb = Math.min(6.5, lk * .3);
  seri.forEach((s, i) => {
    const cx = kiri + lk * (i + .5);
    [[s.masuk, warna.masuk, -tb - .3], [s.keluar, warna.keluar, .3]].forEach(([v, c, dx]) => { const t = v / puncak * tinggi; if (t > .05) doc.setFillColor(...c).rect(cx + dx, dasar - t, tb, t, 'F'); });
    doc.text(bersih(labelSeri(s.kunci).pendek), cx, dasar + 4.5, { align: 'center' });
  });
}
const bersih = s => String(s).replace(/\u00A0/g, ' ').replace(/\u2212/g, '-').replace(/\u2013/g, '-'); // huruf bawaan PDF tidak punya tanda ini
async function buatPdf() {
  const r = rentangRekap(), nama = namaBerkas('pdf'), d = JKK.rekap(T.ringkasan, state.periode, r.sampai);
  await muatSkrip(PUSTAKA.jspdf); await muatSkrip(PUSTAKA.autotable);
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4' }), kiri = 16, lebar = 178;
  const host = document.createElement('div'); host.setAttribute('data-theme', 'light'); document.body.appendChild(host);
  const gaya = getComputedStyle(host), rgb = n => { const h = gaya.getPropertyValue(n).trim().slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const biru = rgb('--hero-mid'), teks = rgb('--text-primary'), redup = rgb('--text-secondary'), hijau = rgb('--masuk'), aksen = rgb('--keluar'), garis = rgb('--border-color'), lembut = rgb('--bg-primary');
  host.remove();
  const rp = n => bersih(formatRp(n));
  doc.setFillColor(...biru).rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(17).text('Rekap Keuangan Keluarga', kiri, 14);
  doc.setFont('helvetica', 'normal').setFontSize(10.5).text(bersih([r.label, T.pengaturan.namaKeluarga].filter(Boolean).join('  |  ')), kiri, 21.5);
  const st = hitungStatus(d.masuk, d.keluar, T.pengaturan.batasKuning), w = (lebar - 12) / 4;
  [['Pemasukan', rp(d.masuk)], ['Pengeluaran', rp(d.keluar)], ['Selisih', rp(d.masuk - d.keluar)], ['Rasio pengeluaran', bersih(st.teks)]].forEach(([a, b], i) => {
    const x = kiri + i * (w + 4);
    doc.setFillColor(...lembut).roundedRect(x, 37, w, 18, 1.5, 1.5, 'F');
    doc.setTextColor(...redup).setFont('helvetica', 'normal').setFontSize(8.5).text(a, x + 3, 43.5);
    doc.setTextColor(...teks).setFont('helvetica', 'bold').setFontSize(b.length > 15 ? 9.5 : 11.5).text(b, x + 3, 50.5);
  });
  doc.setTextColor(...redup).setFont('helvetica', 'normal').setFontSize(9).text(`Status: ${STATUS_INFO[st.status][1]}.`, kiri, 61);
  doc.setTextColor(...teks).setFont('helvetica', 'bold').setFontSize(12).text('Pemasukan dan pengeluaran', kiri, 70);
  doc.setFontSize(9).setFont('helvetica', 'normal');
  doc.setFillColor(...hijau).rect(kiri, 73.4, 3, 3, 'F').text('Pemasukan', kiri + 4.5, 76);
  doc.setFillColor(...aksen).rect(kiri + 26, 73.4, 3, 3, 'F').text('Pengeluaran', kiri + 30.5, 76);
  gambarGrafikPdf(doc, d.seri, { masuk: hijau, keluar: aksen, redup, garis }, kiri, 79, lebar, 56);
  const tabel = (judul, y, head, body, kanan) => {
    if (y > 240) { doc.addPage(); y = 20; }
    doc.setTextColor(...teks).setFont('helvetica', 'bold').setFontSize(12).text(judul, kiri, y);
    doc.autoTable({ startY: y + 3, head: [head], body: body.map(b => b.map(bersih)), margin: { left: kiri, right: kiri, bottom: 18 }, theme: 'plain',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.7, textColor: teks, lineColor: garis, lineWidth: { bottom: .2 } }, headStyles: { fillColor: lembut, textColor: redup, fontStyle: 'bold' },
      columnStyles: Object.fromEntries(kanan.map(k => [k, { halign: 'right' }])), didParseCell: c => { if (c.section === 'head' && kanan.includes(c.column.index)) c.cell.styles.halign = 'right'; } });
    return doc.lastAutoTable.finalY + 10;
  };
  const rincian = y => tabel('Rincian per kategori', y, ['Kategori', 'Jenis', 'Transaksi', 'Total', 'Persentase'], urutRincian(d).map(k => [kat(k.idKategori).nama, k.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran', formatAngka(k.jumlah), formatRp(k.total), formatPersen(k.total / d[k.jenis] * 100)]), [2, 3, 4]);
  const kini = hariIni().slice(0, 7), awal = state.periode === 'bulanan' ? d.banding.map((b, i) => ({ b, a: d.banding[i - 1] })) : d.banding.slice(1).map((b, i) => ({ b, a: d.banding[i] }));
  rincian(tabel('Perbandingan antarbulan', 144, ['Bulan', 'Pemasukan', 'Pengeluaran', 'Selisih', 'Pengeluaran dari bulan sebelumnya'], awal.filter(x => x.b.bulan <= kini)
    .map(({ a, b }) => [namaBulan(b.bulan), formatRp(b.masuk), formatRp(b.keluar), formatRp(b.masuk - b.keluar), a ? perubahanLengkap(b.keluar, a.keluar) : '-']), [1, 2, 3, 4]));
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(...redup).text(`Dibuat dari JKK, ${tglPendek(hariIni())}`, kiri, 288).text(`${i} / ${n}`, kiri + lebar, 288, { align: 'right' }); }
  doc.save(nama);
  return nama;
}
return { pdf: buatPdf, excel: buatExcel };
})();
