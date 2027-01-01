/**
 * JKK — app.js
 * Tampilan: masuk, navigasi, dan tujuh layar. Data dan antrean simpan ada di data.js, hitungan di logika.js.
 */
const VERSI = '1.3.0';

// ════════════════════════════════════════════════════════
// BAGIAN 1: MULAI, MASUK, DAN NAVIGASI
// ════════════════════════════════════════════════════════
const PAGE_TITLES = { beranda: 'Beranda', riwayat: 'Riwayat', rekap: 'Rekap', kategori: 'Kategori', pengaturan: 'Pengaturan' };
const NAMA_ORANG = { ayah: 'Ayah', ibu: 'Ibu' };
const state = kondisiAwal();
function kondisiAwal() {
  return {
    current: null, bulan: hariIni().slice(0, 7), hari: hariIni(), sidik: {}, tabel: {}, pernah: {},
    saring: { jenis: '', idKategori: '', dicatatOleh: '', cari: '', semua: false }, tampil: 50, draf: null,
    periode: 'bulanan', rekapJenis: 'keluar', catat: null, atur: null, galatMuat: null,
    beranda: Object.assign({ akhir: hariIni().slice(0, 7) }, pilihanBeranda())
  };
}
/** [REV 2026-12-28] Pilihan Beranda diingat di perangkat ini. jenis: '' (gabungan) | masuk | keluar, rentang: 1 | 6 | 12 | semua. */
function pilihanBeranda() {
  let p = {}; try { p = JSON.parse(localStorage.getItem('jkkBeranda') || '{}') || {}; } catch (e) {}
  return { jenis: ['masuk', 'keluar'].includes(p.jenis) ? p.jenis : '', rentang: ['1', '6', '12', 'semua'].includes(p.rentang) ? p.rentang : '6' };
}

async function initApp() {
  syncThemeControls(); syncSidebarPin();
  $('setText').checked = document.documentElement.getAttribute('data-text') === 'lg';
  requestAnimationFrame(() => document.body.classList.add('theme-ready'));
  initRipple(); initSpotlight(); initScrollShadow(); initPin(); initJejak(); initPapanKetik();
  $('versiApp').textContent = 'Versi ' + VERSI;
  if (MODE_CONTOH) { document.documentElement.classList.add('mode-contoh'); if (!window.JKK_CONTOH) await muatSkrip('js/contoh.js'); }
  susunTampak();
  sesi = MODE_CONTOH ? null : Sesi.baca();
  if (sesi && !Sesi.masihBerlaku(sesi)) { sesi = null; Sesi.simpan(); Simpanan.hapus(); }
  if (sesi) { Simpanan.pulihkan(); bukaAplikasi(); if (D.siap) segarkan().catch(() => {}); }
  else tampilkanLogin();
  hideLoadingOverlay();
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(updateIndicators);
  addEventListener('resize', debounce(updateIndicators, 120));
  if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:' && !window.JKK_PAKSA_CONTOH) navigator.serviceWorker.register('sw.js').catch(() => {});
}

function tampilkanLogin(pesan) {
  $('appShell').hidden = true; $('loginScreen').hidden = false;
  $('pinAwalForm').hidden = true; $('loginForm').hidden = false;
  $('loginPin').value = ''; galat('loginPin', '');
  $('loginInfo').hidden = !pesan; $('loginInfo').textContent = pesan || '';
  let terakhir = 'ayah';
  try { terakhir = localStorage.getItem('jkkNama') || 'ayah'; } catch (e) {}
  (document.querySelector(`#loginForm input[value="${terakhir === 'ibu' ? 'ibu' : 'ayah'}"]`)).checked = true;
  const siap = MODE_CONTOH || URL_SIAP;
  $('loginSetelan').hidden = siap; $('loginBtn').disabled = !siap; $('loginContoh').hidden = !MODE_CONTOH;
  if (siap) API.hangatkan();                                                // bangunkan server selagi PIN diketik
  if (siap && !coarse()) $('loginPin').focus();
  syncJejak();
}
/** Masuk dan data Beranda datang dalam satu perjalanan ke server. */
async function kirimLogin(e) {
  e.preventDefault();
  const pin = $('loginPin').value, idPengguna = document.querySelector('#loginForm input:checked').value;
  if (!galat('loginPin', /^\d{6}$/.test(pin) ? '' : 'PIN terdiri dari 6 angka.')) return $('loginPin').focus();
  const btn = $('loginBtn'); setBusy(btn, true, 'Memeriksa…');
  try {
    const r = await API.kirim('masuk', { idPengguna, pin, perangkat: Perangkat.baca(idPengguna) }, { sesudah: [['awal', {}]] }), d = r.data;
    try { localStorage.setItem('jkkNama', idPengguna); } catch (x) {}
    Perangkat.simpan(idPengguna, d.perangkat);
    if (d.wajibGantiPin) {
      state.pinAwal = { pin, token: d.token, pengguna: d.pengguna };
      $('loginForm').hidden = true; $('pinAwalForm').hidden = false; $('pinAwal1').focus();
    } else mulaiSesi(d, d.pengguna, r.sesudah);
  } catch (err) {
    galat('loginPin', err.message); $('loginPin').select();
  } finally { setBusy(btn, false); }
}
async function kirimPinAwal(e) {
  e.preventDefault();
  const a = $('pinAwal1').value, b = $('pinAwal2').value, p = state.pinAwal;
  if (!periksaPinBaru('pinAwal1', a, 'pinAwal2', b, p.pin)) return;
  const btn = $('pinAwalForm').querySelector('.btn-primary'); setBusy(btn, true, 'Menyimpan…');
  try {
    const r = await API.kirim('gantiPin', { pinLama: p.pin, pinBaru: a }, { token: p.token, sesudah: [['awal', {}]] });
    delete state.pinAwal; $('pinAwal1').value = $('pinAwal2').value = ''; Perangkat.simpan(p.pengguna.id, r.data.perangkat);
    mulaiSesi(r.data, p.pengguna, r.sesudah);
    showToast('PIN baru tersimpan', 'Pakai PIN ini untuk masuk berikutnya.', 'success');
  } catch (err) { if (err.code === 'SESI_HABIS') { delete state.pinAwal; tampilkanLogin('Waktu habis. Masuk lagi dengan PIN awal.'); } else galat('pinAwal1', err.message); }
  finally { setBusy(btn, false); }
}
function periksaPinBaru(idA, a, idB, b, lama) {
  const okA = galat(idA, !/^\d{6}$/.test(a) ? 'PIN terdiri dari 6 angka.' : a === lama ? 'PIN baru harus berbeda dari PIN lama.' : '');
  const okB = galat(idB, a === b ? '' : 'Kedua PIN belum sama.');
  if (!okA) $(idA).focus(); else if (!okB) $(idB).focus();
  return okA && okB;
}
function mulaiSesi(t, pengguna, sesudah) {
  sesi = { token: t.token, habis: t.habis, pengguna: { id: pengguna.id, nama: pengguna.nama } }; Sesi.simpan();
  const awal = sesudah && sesudah[0];
  if (awal && awal.ok) pasangAwal(awal.data);
  bukaAplikasi();
}
function bukaAplikasi() {
  $('loginScreen').hidden = true; $('appShell').hidden = false; $('loginPin').value = '';
  if (!D.siap) D.kategori = Simpanan.bacaKategori();                         // S2: form Catat bisa langsung dibuka
  Antre.pulihkan(); susunTampak(); Simpanan.data();
  syncBeranda(); syncPasang();
  navigateTo('beranda', { awal: true });
  gambarSinkron(); Antre.jalan();
  if (D.siap) siapkanRiwayat(); else muatAwal();
  const draft = state.catat && state.catat.draft === sesi.pengguna.id;
  if (draft) { delete state.catat.draft; tungguData().then(() => modal('catatModal', true)).catch(() => {}); }
  else state.catat = null;
}
/** Hanya terpakai saat aplikasi dibuka tanpa data tersimpan, misalnya di tab baru. */
function muatAwal() {
  state.galatMuat = null; gambarLayar();
  segarkan().catch(err => { if (sesi && !D.siap) { state.galatMuat = err; gambarLayar(); } });
}
const tungguData = () => D.siap ? Promise.resolve() : segarkan();

/** Akhiri sesi: token dan semua data keuangan dihapus dari perangkat. Isian Catat yang belum disimpan dipertahankan. */
function akhiriSesi(pesan) {
  if (!sesi) return;
  const saya = sesi.pengguna.id, adaDraft = !!pesan && $('catatModal').classList.contains('show') && state.catat;
  Antre.simpan(); Simpanan.hapus();
  sesi = null; Sesi.simpan();
  document.querySelectorAll('.modal.show').forEach(m => modal(m.id, false));
  const draft = adaDraft ? Object.assign(state.catat, { draft: saya }) : null;
  Object.assign(state, kondisiAwal(), { catat: draft });
  D = dataKosong(); Antre.isi = []; Antre.gagal = 0; clearTimeout(Antre._t); epoch++; susunTampak(); gambarSinkron();
  ['berandaBanner', 'berandaKpi', 'berandaGrafik', 'berandaKategori', 'berandaTransaksi', 'riwayatIsi', 'rekapHero', 'rekapGrafik', 'rekapKategori', 'rekapBanding', 'rekapRincian', 'katKeluar', 'katMasuk'].forEach(id => { $(id).innerHTML = ''; });
  $('cariCatatan').value = ''; $('aturForm').reset(); syncThemeControls(); syncActionBar();
  tampilkanLogin(pesan);
}
async function keluar() {
  const n = Antre.isi.length;
  if (n && !await confirmDialog({ title: `${n} perubahan belum terkirim`, message: `Perubahan itu tetap tersimpan di perangkat ini dan dikirim saat ${sesi.pengguna.nama} masuk lagi di sini.`, confirmLabel: 'Tetap keluar', danger: false })) return;
  API.kirim('keluar').catch(() => {});
  akhiriSesi();
}

/** Pindah layar: isinya digambar pada bingkai yang sama dengan ketukan, tanpa menunggu server. */
function navigateTo(sectionId, opts = {}) {
  if (!$('section-' + sectionId)) sectionId = 'beranda';
  const pindah = state.current !== sectionId, el = $('section-' + sectionId);
  state.current = sectionId;
  document.querySelectorAll('.content-section').forEach(s => { s.classList.toggle('active', s === el); s.classList.remove('tiba'); });
  document.querySelectorAll('[data-section]').forEach(link => {
    const on = link.dataset.section === sectionId;
    link.classList.toggle('active', on);
    on ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current');
    const icon = link.querySelector('i[data-icon]');
    if (icon) icon.className = 'bi ' + (on ? icon.dataset.iconOn || icon.dataset.icon + '-fill' : icon.dataset.icon);
  });
  $('pageTitle').textContent = PAGE_TITLES[sectionId];
  if (pindah) window.scrollTo(0, 0);
  gambarLayar(); updateIndicators(); syncActionBar(); syncJejak();
  if (opts.awal) return reveal(el);
  if (pindah) { el.classList.add('tiba'); $('mainContent').focus({ preventScroll: true }); }
}

// ── MENGGAMBAR ──────────────────────────────────────────────────────────────
// Satu pintu: layar yang terbuka digambar ulang hanya bila isinya memang berubah.
const LAYAR = {
  beranda: { sidik: () => [dataBeranda(), T.kategori, T.pengguna, T.pengaturan.batasKuning, state.tabel, !!Antre.gagal], gambar: renderBeranda, kerangka: () => { $('berandaBanner').innerHTML = ''; showLoading('berandaKpi', 'kpi'); showLoading('berandaGrafik', 'chart'); showLoading('berandaKategori', 'list', 5); showLoading('berandaTransaksi', 'list', 5); }, galat: 'berandaKpi' },
  riwayat: { sidik: () => [state.bulan, cariLuas() ? [epoch, D.versi, Object.keys(T.trx).length] : T.trx[state.bulan] || 0, T.kategori, T.pengguna, state.saring, state.tampil, !!Antre.gagal], gambar: () => { renderSaring(); renderRiwayat(); }, kerangka: () => showLoading('riwayatIsi', 'list', 7), galat: 'riwayatIsi' },
  rekap: { sidik: () => { const r = rentangRekap(); return [state.periode, state.rekapJenis, JKK.rekap(T.ringkasan, state.periode, r.sampai), T.kategori, T.pengaturan.batasKuning, state.tabel]; }, gambar: renderRekap, kerangka: () => { showLoading('rekapHero', 'hero'); showLoading('rekapGrafik', 'chart'); showLoading('rekapKategori', 'list', 6); showLoading('rekapBanding', 'table', 3); showLoading('rekapRincian', 'table', 5); }, galat: 'rekapHero' },
  kategori: { sidik: () => T.kategori, gambar: renderKategori, kerangka: () => { showLoading('katKeluar', 'list', 7); showLoading('katMasuk', 'list', 4); }, galat: 'katKeluar' },
  pengaturan: { sidik: () => [T.pengaturan, T.pengguna], gambar: () => { if (!aturBerubah()) renderPengaturan(); }, kerangka: () => {}, galat: null }
};
function gambarLayar() {
  const nama = state.current, L = LAYAR[nama]; if (!sesi || !L) return;
  if (hariIni() !== state.hari) { if (state.bulan === state.hari.slice(0, 7)) state.bulan = hariIni().slice(0, 7); state.hari = hariIni(); state.sidik = {}; }   // aplikasi terbuka melewati tengah malam
  sapa(); renderMonthNav();
  const bento = $('section-' + nama).querySelector('.bento');
  if (!T.siap) {
    if (state.galatMuat && L.galat) { if (bento) bento.hidden = true; return handleLoadError(L.galat, state.galatMuat, muatAwal); }
    if (bento) bento.hidden = false;
    if (state.sidik[nama] !== 'muat') { state.sidik[nama] = 'muat'; L.kerangka(); }
    return;
  }
  if (bento) bento.hidden = false;
  const s = JSON.stringify(L.sidik());
  if (state.sidik[nama] === s) return;
  state.sidik[nama] = s;
  const f = document.activeElement, pusat = f && f.dataset && f.dataset.action && $('section-' + nama).contains(f) ? `[data-action="${f.dataset.action}"]${f.dataset.id ? `[data-id="${CSS.escape(f.dataset.id)}"]` : ''}` : null;
  $('section-' + nama).classList.toggle('tenang', !!state.pernah[nama]);     // batang dan garis hanya bergerak pada tampilan pertama
  L.gambar(); state.pernah[nama] = 1;
  if (pusat && !document.contains(f)) { const g = [...$('section-' + nama).querySelectorAll(pusat)].find(x => x.offsetParent); if (g) g.focus({ preventScroll: true }); }
}
/** Daftar transaksi satu bulan. Bila belum ada di memori, ambil lalu gambar ulang. */
function trxBulan(ym) {
  if (T.trx[ym]) return T.trx[ym];
  muatRentang(ym, ym).then(() => gambarLayar(), err => { if (!sesi || state.bulan !== ym) return; const id = state.current === 'riwayat' ? 'riwayatIsi' : state.current === 'beranda' ? 'berandaTransaksi' : null; if (id) handleLoadError(id, err, () => { state.sidik[state.current] = ''; gambarLayar(); }); });
  return null;
}
/** Jari menyentuh atau kursor mendekati panah bulan: siapkan bulan itu lebih dulu. */
function siapkanBulan(e) {
  const b = e.target.closest && e.target.closest('[data-action="geser-bulan"], [data-ym]'); if (!b || !sesi || !D.siap) return;
  const ym = b.dataset.ym || JKK.geserBulan(state.bulan, Number(b.dataset.n));
  if (!T.trx[ym] && ym <= hariIni().slice(0, 7)) muatRentang(ym, ym).catch(() => {});
}

function sapa() {
  const jam = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date()));
  const saya = (T.pengguna.find(p => p.id === sesi.pengguna.id) || sesi.pengguna).nama;
  if (saya !== sesi.pengguna.nama) { sesi.pengguna.nama = saya; Sesi.simpan(); }
  const tulis = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  tulis('greetText', 'Selamat ' + (jam < 11 ? 'pagi' : jam < 15 ? 'siang' : jam < 18 ? 'sore' : 'malam'));
  tulis('appSubtitle', (T.pengaturan && T.pengaturan.namaKeluarga) || 'Jurnal Keuangan Keluarga');
  ['userName', 'greetName'].forEach(id => tulis(id, saya)); ['userAvatar', 'topAvatar'].forEach(id => tulis(id, initials(saya)));
  tulis('userRole', NAMA_ORANG[sesi.pengguna.id] === saya ? 'Akses penuh' : NAMA_ORANG[sesi.pengguna.id]);
}

/** Penanda pengiriman: diam saat semua sudah tersimpan, jujur saat belum. */
function gambarSinkron() {
  const ditolak = Antre.isi.filter(o => o.status === 'ditolak').length, n = Antre.isi.length - ditolak;
  const [jenis, ikon, teks] = !n && !ditolak ? ['', '', ''] : ditolak ? ['salah', 'exclamation-circle', `${ditolak} perlu diperbaiki`]
    : Antre.gagal ? ['tunda', 'cloud-slash', `${n} belum terkirim`] : ['kirim', 'arrow-repeat', 'Menyimpan…'];
  document.querySelectorAll('.sinkron').forEach(el => {
    el.hidden = !jenis; el.className = 'sinkron ' + jenis;
    const h = jenis ? `<i class="bi bi-${ikon}" aria-hidden="true"></i><span>${teks}</span>` : '';
    if (el.innerHTML !== h) el.innerHTML = h;
    el.disabled = jenis === 'kirim';
    el.setAttribute('aria-label', jenis === 'tunda' ? teks + '. Ketuk untuk mengirim sekarang.' : jenis === 'salah' ? teks + '. Ketuk untuk membukanya.' : teks);
  });
}
function bukaSinkron() {
  const o = Antre.isi.find(x => x.status === 'ditolak');
  if (!o) { showToast('Mengirim lagi', '', 'info', 1800); return Antre.ulangSekarang(); }
  if (o.data && o.data.tanggal) { state.bulan = o.data.tanggal.slice(0, 7); setSaring({ jenis: '', idKategori: '', dicatatOleh: '', cari: '' }); navigateTo('riwayat'); }
}
/** Orang lain lebih dulu mengubah transaksi yang sama. */
function saatKonflik(baru, op) {
  const siapa = namaOrang(baru.diubahOleh || baru.dicatatOleh);
  if (op.aksi === 'hapusTransaksi') return showToast('Transaksi belum dihapus', `Baru saja diubah ${siapa}. Periksa dulu, lalu hapus lagi bila perlu.`, 'warning', 7000);
  if (document.querySelector('.modal.show')) return showToast('Perubahan Anda tidak dipakai', `${kat(baru.idKategori).nama} tanggal ${tglPendek(baru.tanggal)} lebih dulu diubah ${siapa}.`, 'warning', 7000);
  openCatat(baru, `Transaksi ini baru saja diubah ${siapa}. Versi terbarunya sudah ditampilkan. Isian Anda tadi: ${kat(op.data.idKategori).nama}, ${formatRp(op.data.nominal)}, ${tglPendek(op.data.tanggal)}. Periksa, lalu simpan lagi bila perlu.`);
}

// ════════════════════════════════════════════════════════
// BAGIAN 2: MODE GELAP 
// ════════════════════════════════════════════════════════
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-bs-theme', theme);
  try { localStorage.setItem('theme', theme); } catch (e) {}
  syncThemeControls();
}
function syncThemeControls() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.querySelectorAll('.js-theme-switch').forEach(i => { i.checked = dark; });
}

// ════════════════════════════════════════════════════════
// BAGIAN 3: SIDEBAR & INDIKATOR BERGESER
// ════════════════════════════════════════════════════════
function toggleSidebar() {
  // Kunci: sidebar tetap terbuka dan mendorong isi. Tanpa kunci: ringkas jadi ikon, melebar saat kursor masuk.
  const pinned = document.documentElement.classList.toggle('sidebar-pinned');
  try { localStorage.setItem('sidebarPinned', pinned ? '1' : '0'); } catch (e) {}
  syncSidebarPin();
  setTimeout(updateIndicators, 340);
}
function syncSidebarPin() {
  const on = document.documentElement.classList.contains('sidebar-pinned');
  document.querySelectorAll('[data-action="toggle-sidebar"]').forEach(b => {
    b.setAttribute('aria-pressed', String(on));
    const i = b.querySelector('i'); if (i) i.className = on ? 'bi bi-pin-angle-fill' : 'bi bi-pin-angle';
  });
}
/** Posisikan pil penanda di bawah item aktif: bottom nav, sidebar, dan semua segmented. */
function updateIndicators() {
  const bn = document.querySelector('.bottomnav .nav-link.active');
  const bnInd = document.querySelector('.bottomnav .nav-indicator');
  if (bn && bnInd) place(bnInd, { width: bn.offsetWidth - 8 + 'px', transform: `translateX(${bn.offsetLeft + 4}px)` });
  else if (bnInd) bnInd.style.width = '0px';
  const sb = document.querySelector('.sidebar-nav .nav-link.active');
  const sbInd = document.querySelector('.sidebar-nav .nav-indicator');
  if (sb && sbInd) place(sbInd, { transform: `translateY(${sb.offsetTop}px)` });
  document.querySelectorAll('.segmented').forEach(moveSegment);
}
function moveSegment(seg) {
  const btn = seg.querySelector('button[aria-pressed="true"]');
  const ind = seg.querySelector('.seg-indicator');
  if (btn && ind) place(ind, { width: btn.offsetWidth + 'px', transform: `translateX(${btn.offsetLeft}px)` });
}
function place(el, styles) {
  if (!el.offsetParent) return; // tersembunyi (mis. sidebar di HP): posisikan nanti
  if (!el.dataset.placed) { el.style.transition = 'none'; Object.assign(el.style, styles); void el.offsetWidth; el.style.transition = ''; el.dataset.placed = '1'; }
  else Object.assign(el.style, styles);
}
function selectSegment(seg, btn) {
  seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  moveSegment(seg); haptic(6);
}

// ════════════════════════════════════════════════════════
// BAGIAN 4: UTILITAS UI (nama sama dengan keluarga GAS)
// ════════════════════════════════════════════════════════
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatAngka = (n, d = 0) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const initials = n => String(n).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const $ = id => document.getElementById(id);

function hideLoadingOverlay() { const el = $('loadingOverlay'); if (el) el.remove(); }

/** Toast: type = success | danger | warning | info ('error' dianggap danger). aksi = { label, jalan } menambah satu tombol. */
function showToast(title, message = '', type = 'info', ms, aksi) {
  if (type === 'error') type = 'danger';
  const dur = ms || (type === 'danger' ? 6000 : type === 'success' ? 2600 : 3800);
  const icons = {
    success: '<svg class="check-draw" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    danger: '<i class="bi bi-x-lg"></i>', warning: '<i class="bi bi-exclamation-lg"></i>', info: '<i class="bi bi-info-lg"></i>'
  };
  const box = $('toastContainer');
  if (type === 'success') box.querySelectorAll('.toast-card.success').forEach(x => x.remove());   // mencatat beruntun tidak menumpuk pemberitahuan
  while (box.children.length >= 3) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast-card ' + type;
  el.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  el.innerHTML = `<span class="t-icon">${icons[type] || icons.info}</span>
    <div class="grow"><b>${escapeHtml(title)}</b>${message ? `<span>${escapeHtml(message)}</span>` : ''}</div>${aksi ? `
    <button type="button" class="t-aksi">${escapeHtml(aksi.label)}</button>` : ''}
    <button type="button" class="icon-btn" style="width:40px;height:40px;font-size:.9rem;margin:-4px -4px -4px 0" aria-label="Tutup"><i class="bi bi-x-lg"></i></button>
    <span class="t-progress" style="animation-duration:${dur}ms"></span>`;
  const close = () => { if (!el.isConnected) return; el.classList.add('is-leaving'); setTimeout(() => el.remove(), 220); };
  el.querySelector('.icon-btn').onclick = close;
  if (aksi) el.querySelector('.t-aksi').onclick = () => { close(); aksi.jalan(); };
  box.appendChild(el);
  setTimeout(close, dur);
  if (type === 'success') haptic([8, 40, 8]);
}

/** Skeleton sesuai bentuk konten: kpi | hero | chart | list | table | form */
function showLoading(containerId, variant = 'list', rows = 5) {
  const el = $(containerId);
  if (!el) return;
  el.setAttribute('aria-busy', 'true');
  const sk = (w, h, cls = '') => `<div class="sk ${cls}" style="width:${w};${h ? 'height:' + h + 'px' : ''}"></div>`;
  const tpl = {
    kpi: () => `<div class="kpi-grid">${Array.from({ length: 4 }, () => sk('100%', 0, 'sk-card')).join('')}</div>`,
    hero: () => sk('100%', 0, 'sk-card mb-4'),
    chart: () => sk('100%', 220),
    list: () => Array.from({ length: rows }, (_, i) => `<div class="sk-row">${sk('40px', 40, 'sk-circle')}<div class="skeleton flex-grow-1">${sk(70 - (i % 3) * 12 + '%')}${sk('40%', 10)}</div></div>`).join(''),
    table: () => Array.from({ length: rows }, () => `<div class="sk-row">${sk('34px', 34, 'sk-circle')}${sk('40%')}${sk('12%')}${sk('18%')}</div>`).join(''),
    form: () => `<div class="skeleton">${Array.from({ length: rows }, () => sk('30%') + sk('100%', 44)).join('')}</div>`
  };
  el.innerHTML = (tpl[variant] || tpl.list)() + '<span class="visually-hidden">Memuat data…</span>';
}

/** Status layar: kind = empty | error | forbidden | done; opts.compact untuk kartu kecil. */
function showState(containerId, kind, opts = {}) {
  const el = typeof containerId === 'string' ? $(containerId) : containerId;
  if (!el) return;
  el.removeAttribute('aria-busy');
  const def = { empty: ['list', 'Belum ada data'], error: ['error', 'Data tidak bisa dimuat'], forbidden: ['lock', 'Akses terbatas'], done: ['done', 'Semua beres'] }[kind] || ['list', ''];
  el.innerHTML = `<div class="state-box ${kind} ${opts.compact ? 'compact' : ''}" role="${kind === 'error' ? 'alert' : 'status'}">
      ${illus(opts.illus || def[0])}
      <div>${opts.title !== '' ? `<h3>${escapeHtml(opts.title || def[1])}</h3>` : ''}${opts.text ? `<p>${escapeHtml(opts.text)}</p>` : ''}
      <div class="actions"></div></div></div>`;
  const actions = el.querySelector('.actions');
  if (opts.actionLabel && opts.onAction) {
    const b = document.createElement('button');
    b.className = 'btn btn-primary ripple-host'; b.type = 'button';
    b.innerHTML = `<i class="bi ${opts.actionIcon || 'bi-plus-lg'}"></i> ${escapeHtml(opts.actionLabel)}`;
    b.onclick = opts.onAction; actions.appendChild(b);
  }
  if (opts.kedua) {
    const b = document.createElement('button');
    b.className = 'btn btn-secondary ripple-host'; b.type = 'button'; b.textContent = opts.kedua.label;
    b.onclick = opts.kedua.jalan; actions.appendChild(b);
  }
  if (opts.retry) {
    const b = document.createElement('button');
    b.className = 'btn btn-secondary ripple-host'; b.type = 'button';
    b.innerHTML = '<i class="bi bi-arrow-clockwise"></i> Coba lagi';
    b.onclick = opts.retry; actions.appendChild(b);
  }
  if (!actions.children.length) actions.remove();
}

/** Ilustrasi garis sederhana, warna dari token. */
function illus(name) {
  const svg = inner => `<svg class="illus" viewBox="0 0 132 96" aria-hidden="true">${inner}</svg>`;
  const lib = {
    kelas: '<rect class="bg" x="8" y="64" width="116" height="24" rx="12"/><rect class="ac" x="24" y="12" width="84" height="52" rx="9"/><path class="ln" d="M38 28h44M38 38h56M38 48h30"/><circle class="ac2" cx="106" cy="66" r="11"/><path class="ln" d="M101 66l4 4 7-8" style="opacity:1;stroke:var(--accent-2)"/>',
    chart: '<rect class="bg" x="10" y="14" width="112" height="70" rx="12"/><rect class="ac2" x="30" y="50" width="12" height="22" rx="3"/><rect class="ac" x="52" y="36" width="12" height="36" rx="3"/><rect class="ac2" x="74" y="44" width="12" height="28" rx="3"/><rect class="ac" x="96" y="28" width="12" height="44" rx="3"/>',
    list: '<rect class="bg" x="14" y="10" width="104" height="78" rx="12"/><circle class="ac" cx="34" cy="32" r="8"/><path class="ln" d="M50 29h44M50 36h28"/><circle class="ac2" cx="34" cy="60" r="8"/><path class="ln" d="M50 57h50M50 64h22"/>',
    calendar: '<rect class="ac" x="24" y="16" width="84" height="68" rx="12"/><path class="ln" d="M24 36h84M46 10v12M86 10v12"/><rect class="ac2" x="40" y="48" width="14" height="12" rx="3"/><rect class="bg" x="60" y="48" width="14" height="12" rx="3"/><rect class="bg" x="80" y="48" width="14" height="12" rx="3"/>',
    lock: '<rect class="bg" x="16" y="66" width="100" height="22" rx="11"/><rect class="warn" x="40" y="38" width="52" height="40" rx="10"/><path class="ln" d="M52 38V28a14 14 0 0 1 28 0v10" style="opacity:1;stroke:var(--warning)"/><circle cx="66" cy="57" r="4" style="fill:var(--warning)"/>',
    error: '<rect class="bg" x="16" y="66" width="100" height="22" rx="11"/><path class="bad" d="M40 66a16 16 0 0 1 2-32 22 22 0 0 1 42-4 18 18 0 0 1 8 36z"/><path class="ln" d="M58 44l16 14M74 44L58 58" style="opacity:1;stroke:var(--danger)"/>',
    done: '<circle class="ac2" cx="66" cy="46" r="30"/><path d="M52 47l10 10 18-20" fill="none" stroke="var(--accent-2)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    search: '<rect class="bg" x="14" y="66" width="104" height="22" rx="11"/><circle class="ac" cx="60" cy="40" r="22"/><path class="ln" d="M76 56l18 18" style="opacity:1;stroke:var(--accent);stroke-width:4"/>'
  };
  return svg(lib[name] || lib.list);
}

/** Tangani galat pemuatan layar secara seragam. */
function handleLoadError(containerId, err, retry) {
  if (err && err.code === 'FORBIDDEN') return showState(containerId, 'forbidden', { text: err.message });
  showState(containerId, 'error', { text: (err && err.message) || 'Periksa koneksi internet lalu coba lagi.', retry });
}

/** Tombol sibuk: nonaktif + spinner, lebar tetap. */
function setBusy(btn, on, teks) {
  if (!btn || on === btn.classList.contains('is-busy')) return;
  if (on) {
    btn.dataset.html = btn.innerHTML;
    btn.style.minWidth = Math.ceil(btn.offsetWidth) + 'px';
    btn.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span> ' + escapeHtml(teks || btn.textContent.trim());
  } else if (btn.dataset.html) { btn.innerHTML = btn.dataset.html; btn.style.minWidth = ''; }
  btn.disabled = on; btn.classList.toggle('is-busy', on); btn.setAttribute('aria-busy', on);
}

/** Bootstrap mengabaikan show/hide selagi modalnya masih bergerak. Di sini perintahnya ditunggu, bukan dibuang. */
function modal(id, buka) {
  const el = $(id), m = bootstrap.Modal.getOrCreateInstance(el), aksi = () => buka ? m.show() : m.hide();
  if (m._isTransitioning) el.addEventListener(m._isShown ? 'shown.bs.modal' : 'hidden.bs.modal', aksi, { once: true }); else aksi();
}
/** Konfirmasi memakai #deleteModal. Resolve true jika dikonfirmasi. */
function confirmDialog({ title, message, confirmLabel = 'Hapus', danger = true }) {
  return new Promise(resolve => {
    const el = $('deleteModal');
    $('deleteModalTitle').textContent = title;
    $('deleteModalBody').textContent = message;
    const btn = $('confirmDeleteBtn');
    btn.textContent = confirmLabel;
    btn.className = 'btn ripple-host ' + (danger ? 'btn-danger' : 'btn-primary');
    let ok = false;
    btn.onclick = () => { ok = true; modal('deleteModal', false); };
    el.addEventListener('hidden.bs.modal', () => resolve(ok), { once: true });
    modal('deleteModal', true);
  });
}

/** Formulir / rincian dalam modal (sheet bawah di HP). onSubmit(form, saveBtn, modal) boleh async. */
function openFormModal({ title, bodyHtml, saveLabel = 'Simpan', onSubmit, hideFooter = false }) {
  const el = $('formModal'), form = $('formModalForm');
  $('formModalTitle').textContent = title;
  $('formModalBody').innerHTML = bodyHtml;
  $('formModalFoot').classList.toggle('d-none', hideFooter);
  const save = $('formModalSave');
  save.textContent = saveLabel; form.oninput = null;
  const kendali = { hide: () => modal('formModal', false) };
  form.onsubmit = async e => { e.preventDefault(); if (onSubmit) await onSubmit(form, save, kendali); };
  el.addEventListener('shown.bs.modal', () => { const f = form.querySelector('input,select,textarea'); if (f && !coarse()) f.focus(); }, { once: true });
  modal('formModal', true);
  return kendali;
}

// ════════════════════════════════════════════════════════
// BAGIAN 5: GERAK (timbul, geser, pop-up, tekan, hitung naik)
// ════════════════════════════════════════════════════════
const prefersReduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = () => window.matchMedia && matchMedia('(pointer: coarse)').matches;
function haptic(pattern) { try { if (coarse() && navigator.vibrate) navigator.vibrate(pattern); } catch (e) {} }

/** Muncul berurutan: setiap [data-reveal] di dalam root mendapat jeda bertingkat. */
function reveal(root) {
  if (!root || prefersReduced()) return;
  const items = root.querySelectorAll('[data-reveal]');
  items.forEach((el, i) => el.style.setProperty('--i', i));
  root.classList.remove('is-revealing'); void root.offsetWidth; root.classList.add('is-revealing');
  clearTimeout(root._revealT);
  root._revealT = setTimeout(() => root.classList.remove('is-revealing'), 520 + items.length * 45);
}

/** Angka bergerak dari nilai yang tadi terlihat ke nilai baru. kunci membuatnya diingat antar gambar ulang. */
const nilaiLalu = {};
function countUp(el, to, { duration = 420, format = formatAngka, kunci = el.id } = {}) {
  if (!el) return;
  const from = nilaiLalu[kunci] || 0; nilaiLalu[kunci] = to;
  if (prefersReduced() || from === to) { el.textContent = format(to); return; }
  const t0 = performance.now(), ease = t => 1 - Math.pow(1 - t, 3); el.textContent = format(from);
  const step = now => {
    if (!el.isConnected) return;
    const p = Math.max(0, Math.min(1, (now - t0) / duration));
    el.textContent = format(from + (to - from) * ease(p));
    if (p < 1) requestAnimationFrame(step); else el.textContent = format(to);
  };
  requestAnimationFrame(step);
}
function pop(el) { if (!el) return; el.classList.remove('count-pop'); void el.offsetWidth; el.classList.add('count-pop'); }

/** Riak di titik sentuh untuk tombol, chip, item navigasi. */
function initRipple() {
  document.addEventListener('pointerdown', e => {
    const host = e.target.closest('.ripple-host, .chip-btn, .list-row.is-clickable, .tile--interactive');
    if (!host || prefersReduced()) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.style.overflow = 'hidden';
    const r = host.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement('span');
    s.className = 'ripple';
    Object.assign(s.style, { width: size + 'px', height: size + 'px', left: e.clientX - r.left - size / 2 + 'px', top: e.clientY - r.top - size / 2 + 'px' });
    host.appendChild(s);
    setTimeout(() => s.remove(), 650);
  }, { passive: true });
}

/** Sorotan cahaya yang mengikuti kursor (desktop). */
function initSpotlight() {
  if (coarse()) return;
  let raf = 0;
  document.addEventListener('pointermove', e => {
    const el = e.target.closest('.spotlight');
    if (!el || raf) return;
    raf = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', e.clientX - r.left + 'px');
      el.style.setProperty('--my', e.clientY - r.top + 'px');
      raf = 0;
    });
  }, { passive: true });
}

/** Topbar mendapat bayangan saat halaman digulir. */
function initScrollShadow() {
  // Topbar pulau: sembunyi saat digulir ke bawah, muncul lagi saat digulir ke atas.
  const tb = $('topbar');
  let last = 0;
  const onScroll = () => {
    const y = Math.max(0, scrollY);
    tb.classList.toggle('is-scrolled', y > 4);
    if (y <= 96) tb.classList.remove('is-hidden');
    else if (y > last + 6) tb.classList.add('is-hidden');
    else if (y < last - 6) tb.classList.remove('is-hidden');
    if (Math.abs(y - last) > 6) last = y;
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
}

// ════════════════════════════════════════════════════════
// BAGIAN 6: GRAFIK BATANG (tanpa pustaka, warnanya mengikuti tema)
// ════════════════════════════════════════════════════════
/** Garis sumbu yang bulat: 4 sampai 6 langkah dari 0. */
function langkahSumbu(maks) {
  const kasar = maks / 4, p = Math.pow(10, Math.floor(Math.log10(kasar))), langkah = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= kasar);
  const n = Math.ceil(maks / langkah);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * langkah * 100) / 100);
}
/** opsi (hanya dipakai Beranda): jenis = satu jenis saja · harian = per tanggal · gulir = bisa digeser · tahun = tulis tahunnya · ketuk = batang membuka bulan itu */
function grafikBatang(seri, { gerak = true, pilih, jenis, harian, gulir, tahun, ketuk } = {}) {
  if (jenis || harian || ketuk) return grafikBeranda(seri, { gerak, pilih, jenis, harian, gulir, tahun, ketuk });
  const maks = Math.max(1, ...seri.map(s => Math.max(s.masuk, s.keluar))), sumbu = langkahSumbu(maks), puncak = sumbu[sumbu.length - 1], pct = v => (v / puncak * 100).toFixed(2) + '%';
  const banyak = seri.length > 6 ? ' banyak' : '';
  return `<div class="grafik${gerak ? ' gerak' : ''}${banyak}" aria-hidden="true"><div class="sumbu">${sumbu.map(v => `<span style="bottom:${pct(v)}">${v ? formatRingkas(v) : '0'}</span>`).join('')}</div>
    <div class="bidang">${sumbu.map((v, i) => `<i class="garis${i ? '' : ' dasar'}" style="bottom:${pct(v)}"></i>`).join('')}
    ${seri.map((s, i) => { const lb = labelSeri(s.kunci); return `<div class="kolom" data-kolom="${i}" style="--i:${i}"><span class="btg masuk" style="height:${pct(s.masuk)}"></span><span class="btg keluar" style="height:${pct(s.keluar)}"></span><span class="lb">${banyak ? `<span class="hanya-lebar">${lb.pendek}</span><span class="hanya-hp">${lb.pendek[0]}</span>` : lb.pendek}</span></div>`; }).join('')}</div><div class="petunjuk" hidden></div></div>`;
}
/** [REV 2026-12-28] Grafik Beranda: per tanggal, 6 bulan, 1 tahun, atau semua bulan. */
function grafikBeranda(seri, { gerak, pilih, jenis, harian, gulir, tahun, ketuk }) {
  const tampil = jenis ? [jenis] : ['masuk', 'keluar'], sumbu = langkahSumbu(Math.max(1, ...seri.map(s => Math.max(...tampil.map(j => s[j]))))), puncak = sumbu[sumbu.length - 1], pct = v => (v / puncak * 100).toFixed(2) + '%';
  const rapat = !harian && !gulir && seri.length > 6;
  const label = (s, i) => {
    const p = labelSeri(s.kunci).pendek;
    if (harian) return i === 0 || (i + 1) % 5 === 0 ? p : '';
    return (rapat ? `<span class="hanya-lebar">${p}</span><span class="hanya-hp">${p[0]}</span>` : p) + (tahun && (i === 0 || s.kunci.slice(5) === '01') ? `<small>${s.kunci.slice(0, 4)}</small>` : '');
  };
  return `<div class="grafik${gerak ? ' gerak' : ''}${jenis ? ' tunggal' : ''}${harian ? ' harian' : ''}${tahun ? ' tahun' : ''}${gulir ? ' bisa-gulir' : ''}" aria-hidden="true"><div class="sumbu">${sumbu.map(v => `<span style="bottom:${pct(v)}">${v ? formatRingkas(v) : '0'}</span>`).join('')}</div>
    <div class="bidang">${sumbu.map((v, i) => `<i class="garis${i ? '' : ' dasar'}" style="bottom:${pct(v)}"></i>`).join('')}<div class="gulung"><div class="deret"${gulir ? ` style="min-width:${seri.length * 46}px"` : ''}>
    ${seri.map((s, i) => `<div class="kolom${s.kunci === pilih ? ' terpilih' : ''}" data-kolom="${i}"${ketuk ? ` data-action="buka-bulan" data-bulan="${s.kunci}"` : ''} style="--i:${Math.min(i, 12)}">${tampil.map(j => `<span class="btg ${j}" style="height:${pct(s[j])}${s[j] ? ';min-height:2px' : ''}"></span>`).join('')}<span class="lb">${label(s, i)}</span></div>`).join('')}</div></div></div><div class="petunjuk" hidden></div></div>`;
}
/** Keterangan angka saat batang disentuh atau disorot. */
function initGrafik() {
  let aktif = null;
  const tutup = () => { if (aktif) { aktif.classList.remove('on'); const p = aktif.closest('.grafik'); if (p) p.querySelector('.petunjuk').hidden = true; aktif = null; } };
  const buka = e => {
    const k = e.target.closest && e.target.closest('.kolom'); if (k === aktif) return; tutup(); if (!k) return;
    const g = k.closest('.grafik'), induk = g.closest('[id$="Grafik"]'), s = grafikData[induk.id].seri[Number(k.dataset.kolom)], p = g.querySelector('.petunjuk'), satu = grafikData[induk.id].opsi.jenis;
    p.innerHTML = `<b>${escapeHtml(labelSeri(s.kunci).penuh)}</b>` + (satu ? `<span><i class="${satu}"></i>${NAMA_JENIS[satu]} <em>${formatRp(s[satu])}</em></span>` : `<span><i class="masuk"></i>Pemasukan <em>${formatRp(s.masuk)}</em></span><span><i class="keluar"></i>Pengeluaran <em>${formatRp(s.keluar)}</em></span><span class="sls">Selisih <em>${formatRp(s.masuk - s.keluar)}</em></span>`);
    p.hidden = false; k.classList.add('on'); aktif = k;
    const a = g.getBoundingClientRect(), b = k.getBoundingClientRect(), x = b.left - a.left + b.width / 2 - p.offsetWidth / 2;
    p.style.left = Math.max(0, Math.min(x, a.width - p.offsetWidth)) + 'px';
  };
  document.addEventListener('pointerover', buka, { passive: true }); document.addEventListener('pointerdown', buka, { passive: true });
  document.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') tutup(); });      // di HP keterangan tetap tampil setelah jari diangkat
  document.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('gulung')) tutup(); }, { passive: true, capture: true });
}

// ════════════════════════════════════════════════════════
// BAGIAN 7: FORMAT DAN HITUNGAN
// ════════════════════════════════════════════════════════
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const NBSP = '\u00A0', MINUS = '\u2212';
const NAMA_JENIS = { masuk: 'Pemasukan', keluar: 'Pengeluaran' };

/** Tanggal hari ini di zona waktu WIB, format YYYY-MM-DD. */
function hariIni() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
const geserBulan = JKK.geserBulan;
const namaBulan = ym => `${BULAN[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const bulanSaja = ym => BULAN[Number(ym.slice(5, 7)) - 1];
const tglPendek = t => `${Number(t.slice(8, 10))} ${BULAN_PENDEK[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
function tglKepala(t) {
  const kini = hariIni(), kemarin = new Date(kini + 'T00:00:00Z'); kemarin.setUTCDate(kemarin.getUTCDate() - 1);
  const awal = t === kini ? 'Hari ini' : t === kemarin.toISOString().slice(0, 10) ? 'Kemarin' : HARI[new Date(t + 'T00:00:00Z').getUTCDay()];
  return `${awal}, ${tglPendek(t)}`;
}
function waktuBaca(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const j = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(d);
  return `${tglPendek(p)}, ${j}`;
}
const formatRp = (n, plus) => (n < 0 ? MINUS : plus ? '+' : '') + 'Rp' + NBSP + formatAngka(Math.abs(Math.round(n)));
function formatRingkas(n) {
  const a = Math.abs(n), t = n < 0 ? MINUS : '';
  const d = (v, s) => t + (Math.round(v * 10) / 10).toLocaleString('id-ID') + ' ' + s;
  return a >= 1e9 ? d(a / 1e9, 'M') : a >= 1e6 ? d(a / 1e6, 'jt') : a >= 1e3 ? d(a / 1e3, 'rb') : t + a;
}
/** [REV 2026-12-30] S6c: angka miliaran ditulis sedikit lebih kecil supaya tidak terpotong. */
const angkaPanjang = n => formatRp(n).length > 15 ? ' panjang' : '';
function muatAngka(el, n) { el.classList.toggle('panjang', !!angkaPanjang(n)); }
const formatPersen = v => (Math.round(v * 10) / 10).toLocaleString('id-ID') + '%';
const nominalTrx = t => `<span class="rp ${t.jenis}">${formatRp(t.jenis === 'masuk' ? t.nominal : -t.nominal, true)}</span>`;

/** PRD F7. Aturan statusnya ada di logika.js, di sini hanya teksnya. */
function hitungStatus(masuk, keluar, batas) {
  const status = JKK.status(masuk, keluar, batas);
  if (status === 'netral') return { status, persen: null, teks: '–' };
  const r = keluar / masuk * 100;
  // Dibulatkan ke bawah agar 79,9% tidak tertulis 80% saat statusnya masih aman; 100,01% ditulis 100,1%.
  return { status, persen: r, teks: status === 'merah' && Math.floor(r) === 100 ? formatPersen(Math.ceil(r * 10) / 10) : formatAngka(Math.floor(r)) + '%' };
}
const STATUS_INFO = {
  netral: ['bi-info-circle', 'Belum ada pemasukan tercatat'], aman: ['bi-check-circle', 'Aman'],
  kuning: ['bi-exclamation-triangle', 'Mendekati batas'], merah: ['bi-exclamation-octagon', 'Melebihi pemasukan']
};
function teksPerubahan(kini, lalu, nama) {
  if (!lalu) return 'Belum ada pembanding';
  if (kini === lalu) return `Sama dengan ${nama}`;
  return `${kini > lalu ? 'Naik' : 'Turun'} ${formatPersen(Math.abs(kini - lalu) / lalu * 100)} dari ${nama}`;
}
function perubahanLengkap(kini, lalu, denganPersen = true) {
  if (!lalu) return 'Belum ada pembanding';
  if (kini === lalu) return 'Tidak berubah';
  const s = `${kini > lalu ? 'Naik' : 'Turun'} ${formatRp(Math.abs(kini - lalu))}`;
  return denganPersen ? `${s} (${formatPersen(Math.abs(kini - lalu) / lalu * 100)})` : s;
}
const kat = id => T.kategori.find(k => k.idKategori === id) || { idKategori: id, nama: 'Kategori terhapus', ikon: 'three-dots', warna: '#6B7A90', status: 'nonaktif' };
const warnaAman = w => /^#[0-9a-f]{6}$/i.test(w) ? w : '#6B7A90';
const ikonAman = i => /^[a-z0-9-]+$/.test(i || '') ? i : 'three-dots';
const ikonKat = (k, cls = '') => `<span class="kat-ikon ${cls}" style="--k:${warnaAman(k.warna)}" aria-hidden="true"><i class="bi bi-${ikonAman(k.ikon)}"></i></span>`;
const namaOrang = id => (T.pengguna.find(p => p.id === id) || {}).nama || NAMA_ORANG[id] || '–';

/** Galat di bawah isian. Kembalikan true bila tidak ada galat. */
function galat(id, pesan) {
  const err = $(id + '-err'), input = $(id);
  if (err) err.textContent = pesan || '';
  if (input) { input.classList.toggle('is-invalid', !!pesan); input.setAttribute('aria-invalid', pesan ? 'true' : 'false'); }
  return !pesan;
}

// ════════════════════════════════════════════════════════
// BAGIAN 8: PEMILIH BULAN (dipakai Beranda, Riwayat, dan Rekap)
// ════════════════════════════════════════════════════════
function rentangRekap() {
  if (state.periode === 'tahunan') { const y = state.bulan.slice(0, 4); return { dari: y + '-01', sampai: y + '-12', label: 'Tahun ' + y }; }
  if (state.periode === '6bulanan') {
    const dari = geserBulan(state.bulan, -5), sama = dari.slice(0, 4) === state.bulan.slice(0, 4);
    return { dari, sampai: state.bulan, label: `${sama ? bulanSaja(dari) : namaBulan(dari)} sampai ${namaBulan(state.bulan)}`,
      pendek: `${BULAN_PENDEK[Number(dari.slice(5)) - 1]}${sama ? '' : ' ' + dari.slice(0, 4)}–${BULAN_PENDEK[Number(state.bulan.slice(5)) - 1]} ${state.bulan.slice(0, 4)}` };
  }
  return { dari: state.bulan, sampai: state.bulan, label: namaBulan(state.bulan) };
}
function renderMonthNav() {
  const kini = hariIni().slice(0, 7);
  document.querySelectorAll('.content-section.active [data-month-nav]').forEach(el => {
    const tahunan = el.dataset.monthNav === 'rekap' && state.periode === 'tahunan';
    const label = el.dataset.monthNav === 'rekap' ? (rentangRekap().pendek || rentangRekap().label) : namaBulan(state.bulan);
    const habis = tahunan ? state.bulan.slice(0, 4) >= kini.slice(0, 4) : state.bulan >= kini;
    const benda = tahunan ? 'Tahun' : 'Bulan';
    const kunci = label + habis + tahunan; if (el.dataset.isi === kunci) return; el.dataset.isi = kunci;
    const f = el.contains(document.activeElement) ? document.activeElement.dataset.n : null;
    el.innerHTML = `<button type="button" class="icon-btn" data-action="geser-bulan" data-n="${tahunan ? -12 : -1}" aria-label="${benda} sebelumnya"><i class="bi bi-chevron-left"></i></button>
      <button type="button" class="label" data-action="pilih-bulan" aria-label="${escapeHtml(label)}, ketuk untuk memilih bulan"><i class="bi bi-calendar3" aria-hidden="true"></i>${escapeHtml(label)}</button>
      <button type="button" class="icon-btn" data-action="geser-bulan" data-n="${tahunan ? 12 : 1}" aria-label="${benda} berikutnya" ${habis ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button>`;
    if (f) { const b = el.querySelector(`[data-n="${f}"]:not(:disabled)`); if (b) b.focus(); }
  });
}
function gantiBulan(ym) {
  const kini = hariIni().slice(0, 7);
  state.bulan = ym > kini ? kini : ym; state.tampil = 50; state.saring.semua = false;
  gambarLayar();
}
function pilihBulan() {
  let tahun = Number(state.bulan.slice(0, 4));
  const kini = hariIni().slice(0, 7), batas = Number(kini.slice(0, 4));
  const m = openFormModal({ title: 'Pilih bulan', hideFooter: true, bodyHtml: '<div id="pilihBulanIsi"></div>' });
  const gambar = () => {
    $('pilihBulanIsi').innerHTML = `<div class="tahun-nav"><button type="button" class="icon-btn" data-t="-1" aria-label="Tahun sebelumnya"><i class="bi bi-chevron-left"></i></button><b aria-live="polite">${tahun}</b><button type="button" class="icon-btn" data-t="1" aria-label="Tahun berikutnya" ${tahun >= batas ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button></div>
      <div class="bulan-grid">${BULAN.map((n, i) => { const ym = `${tahun}-${String(i + 1).padStart(2, '0')}`; return `<button type="button" data-ym="${ym}" aria-pressed="${ym === state.bulan}" ${ym > kini ? 'disabled' : ''}>${n}</button>`; }).join('')}</div>`;
  };
  gambar();
  $('pilihBulanIsi').onclick = e => {
    const t = e.target.closest('[data-t]'), b = e.target.closest('[data-ym]');
    if (t) { tahun += Number(t.dataset.t); gambar(); }
    if (b) { m.hide(); gantiBulan(b.dataset.ym); }
  };
}

// ════════════════════════════════════════════════════════
// BAGIAN 9: GRAFIK DAN DAFTAR KATEGORI (dipakai Beranda dan Rekap)
// ════════════════════════════════════════════════════════
const labelSeri = k => /^\d{4}-\d{2}-\d{2}$/.test(k) ? { pendek: String(Number(k.slice(8))), penuh: tglPendek(k) } : /^\d{4}-\d{2}$/.test(k) ? { pendek: BULAN_PENDEK[Number(k.slice(5)) - 1], penuh: namaBulan(k) } : { pendek: k.replace('-', '–'), penuh: `Tanggal ${k.replace('-', '–')}` };

const grafikData = {}, grafikGerak = {}, kunciSeri = s => s.map(x => x.kunci).join();
/** Tampilkan grafik atau tabelnya. pilih = kunci bulan yang nilainya ditulis di legenda. */
function renderGrafik(id, seri, pilih, opsi = {}) {
  grafikData[id] = { seri, pilih, opsi };
  const el = $(id), tabel = !!state.tabel[id], tampil = opsi.jenis ? [opsi.jenis] : ['masuk', 'keluar'], kaki = opsi.catatan ? `<p class="ringkas">${opsi.catatan}</p>` : '';
  el.removeAttribute('aria-busy');
  const btn = document.querySelector(`[data-action="tabel-grafik"][data-target="${id}"]`);
  btn.textContent = tabel ? 'Lihat grafik' : 'Lihat tabel'; btn.setAttribute('aria-pressed', String(tabel));
  if (opsi.jenis && seri.some(s => s.masuk || s.keluar) && !seri.some(s => s[opsi.jenis])) {
    btn.hidden = true;
    el.innerHTML = `<div class="chart-box"><div class="chart-empty"><div><b>Belum ada ${NAMA_JENIS[opsi.jenis].toLowerCase()} pada rentang ini</b><small>Pilih rentang yang lebih panjang atau bulan lain.</small></div></div></div>`;
    return;
  }
  if (!seri.some(s => s.masuk || s.keluar)) {
    btn.hidden = true;
    el.innerHTML = '<div class="chart-box"><div class="chart-empty"><div><b>Grafik muncul setelah transaksi pertama</b><small>Catat satu pemasukan atau pengeluaran untuk mulai.</small></div></div></div>';
    return;
  }
  btn.hidden = false;
  if (tabel && opsi.ketuk !== undefined) return tabelBeranda(el, seri, tampil, opsi, kaki);
  if (tabel) {
    el.innerHTML = `<div class="tabel-seri"><table class="tabel-ringkas"><caption>Dalam rupiah</caption><thead><tr><th scope="col">${/^\d{4}-/.test(seri[0].kunci) ? 'Bulan' : 'Tanggal'}</th><th scope="col">Masuk</th><th scope="col">Keluar</th><th scope="col">Selisih</th></tr></thead><tbody>
      ${seri.map(s => `<tr><th scope="row">${escapeHtml(labelSeri(s.kunci).pendek)}</th><td>${formatAngka(s.masuk)}</td><td>${formatAngka(s.keluar)}</td><td>${s.masuk < s.keluar ? MINUS : ''}${formatAngka(Math.abs(s.masuk - s.keluar))}</td></tr>`).join('')}</tbody></table></div>`;
    return;
  }
  const p = opsi.jumlah || (pilih && seri.find(s => s.kunci === pilih));
  const nilai = v => p ? ` <b>${formatRingkas(v)}</b>` : '';
  const ringkas = seri.filter(s => !opsi.harian || tampil.some(j => s[j])).map(s => `${labelSeri(s.kunci).penuh}: ${tampil.map(j => `${j} ${formatRingkas(s[j])}`).join(', ')}`).join('; ');
  const kunci = kunciSeri(seri) + (opsi.jenis || ''), gerak = grafikGerak[id] !== kunci; grafikGerak[id] = kunci;
  const gulungLama = !gerak && el.querySelector('.gulung'), geser = gulungLama ? gulungLama.scrollLeft : null;
  el.innerHTML = `<div class="legenda">${opsi.judul ? `<b class="bulan-pilih">${opsi.judul}</b>` : ''}${tampil.map(j => `<span><i class="${j}"></i>${NAMA_JENIS[j]}${p ? nilai(p[j]) : ''}</span>`).join('')}</div>
    <div class="chart-box" role="img" aria-label="${escapeHtml(`Grafik ${opsi.jenis ? NAMA_JENIS[opsi.jenis].toLowerCase() : 'pemasukan dan pengeluaran'}. ` + ringkas)}">${grafikBatang(seri, Object.assign({}, opsi, { gerak, pilih }))}</div>${kaki}`;
  if (opsi.gulir) aturGulung(el, geser);
}

/** Ruang untuk bilah geser, lalu perlihatkan bulan yang dipilih. */
function aturGulung(el, geser) {
  const g = el.querySelector('.gulung'), k = g.querySelector('.kolom.terpilih');
  g.closest('.grafik').style.setProperty('--sb', g.offsetHeight - g.clientHeight + 'px');
  if (geser !== null) g.scrollLeft = geser;
  if (k && (geser === null || k.offsetLeft < g.scrollLeft || k.offsetLeft + k.offsetWidth > g.scrollLeft + g.clientWidth)) g.scrollLeft = k.offsetLeft + k.offsetWidth * 2 - g.clientWidth;
}
/** Tabel grafik Beranda. Nama bulan bisa ditekan, jadi pengguna papan ketik juga bisa membuka bulan itu. */
function tabelBeranda(el, seri, tampil, opsi, kaki) {
  const satu = tampil.length === 1, baris = opsi.harian ? seri.filter(s => tampil.some(j => s[j])) : seri;
  const nama = s => { const l = opsi.harian ? labelSeri(s.kunci).pendek : `${labelSeri(s.kunci).pendek} ${s.kunci.slice(0, 4)}`; return opsi.ketuk ? `<button type="button" data-action="buka-bulan" data-bulan="${s.kunci}" aria-label="Buka ${labelSeri(s.kunci).penuh}">${l}</button>` : l; };
  el.innerHTML = `<div class="tabel-seri${baris.length > 12 ? ' panjang' : ''}"><table class="tabel-ringkas"><caption>Dalam rupiah</caption><thead><tr><th scope="col">${opsi.harian ? 'Tanggal' : 'Bulan'}</th>${satu ? `<th scope="col">${NAMA_JENIS[tampil[0]]}</th>` : '<th scope="col">Masuk</th><th scope="col">Keluar</th><th scope="col">Selisih</th>'}</tr></thead><tbody>
    ${baris.map(s => `<tr${s.kunci === opsi.bulan ? ' class="terpilih"' : ''}><th scope="row">${nama(s)}</th>${tampil.map(j => `<td>${formatAngka(s[j])}</td>`).join('')}${satu ? '' : `<td>${s.masuk < s.keluar ? MINUS : ''}${formatAngka(Math.abs(s.masuk - s.keluar))}</td>`}</tr>`).join('')}</tbody></table></div>${kaki}`;
}

/** Daftar kategori dengan batang. maks = jumlah teratas, sisanya digabung menjadi Lainnya. */
function renderKategoriBatang(id, semua, jenis, { maks = 99, klik = false } = {}) {
  const el = $(id), rows = semua.filter(k => k.jenis === jenis && k.total > 0).sort((a, b) => b.total - a.total);
  el.removeAttribute('aria-busy');
  const total = rows.reduce((s, k) => s + k.total, 0), nama = jenis === 'masuk' ? 'pemasukan' : 'pengeluaran';
  if (!total) return showState(el, 'empty', { illus: 'list', title: `Belum ada ${nama}`, text: 'Kategori terbesar akan tampil di sini.' });
  const atas = rows.slice(0, maks), sisa = rows.slice(maks);
  const isi = atas.map(r => ({ ...kat(r.idKategori), total: r.total, klik }));
  if (sisa.length) isi.push({ nama: 'Lainnya', ikon: 'three-dots', warna: '#6B7A90', total: sisa.reduce((s, k) => s + k.total, 0) });
  const puncak = Math.max(...isi.map(k => k.total)), pct = v => v / total * 100;
  el.innerHTML = `<div class="kat-list">${isi.map((k, i) => {
    const t = k.klik ? 'button' : 'div', a = k.klik ? ` type="button" data-action="lihat-kategori" data-id="${escapeHtml(k.idKategori)}"` : '';
    return `<${t} class="kat-row"${a}>${ikonKat(k, 'sm')}<span class="isi d-block"><span class="atas"><span class="nama">${escapeHtml(k.nama)}</span><span class="rp">${formatRp(k.total)}</span><small>${pct(k.total) < 1 ? '<1%' : Math.round(pct(k.total)) + '%'}</small></span><span class="batang d-block"><i class="${jenis}" style="width:${(k.total / puncak * 100).toFixed(1)}%;--i:${i}"></i></span></span></${t}>`;
  }).join('')}</div><p class="ringkas mt-auto">Terbesar: ${escapeHtml(kat(rows[0].idKategori).nama)}, ${Math.round(pct(rows[0].total))}% dari ${nama}.</p>`;
}

// ════════════════════════════════════════════════════════
// BAGIAN 10: LAYAR BERANDA
// ════════════════════════════════════════════════════════
/**
 * [REV 2026-12-28] Semua angka Beranda untuk jenis dan rentang yang dipilih.
 * Dihitung dari ringkasan bulan dan transaksi yang sudah ada di memori, jadi tidak menunggu server.
 */
function dataBeranda() {
  const p = state.beranda, { jenis, rentang } = p, R = T.ringkasan, kini = hariIni().slice(0, 7), tercatat = Object.keys(R).sort(), pertama = tercatat[0] || kini, trx = T.trx[state.bulan];
  let bulan = [], dari, sampai;
  if (rentang === 'semua') {
    sampai = kini; dari = [pertama, state.bulan, geserBulan(kini, -5)].sort()[0];                 // paling sedikit 6 bulan supaya bentuknya terbaca
    if (dari < geserBulan(kini, -239)) dari = geserBulan(kini, -239);
  } else {
    const n = rentang === '6' ? 6 : 12;
    if (rentang === '1' || state.bulan > p.akhir || state.bulan < geserBulan(p.akhir, 1 - n)) p.akhir = state.bulan;   // jendela diam selama bulan pilihan masih terlihat
    sampai = p.akhir; dari = geserBulan(sampai, 1 - n);
  }
  for (let ym = dari; ym <= sampai; ym = geserBulan(ym, 1)) bulan.push({ kunci: ym, masuk: R[ym] ? R[ym].m : 0, keluar: R[ym] ? R[ym].k : 0 });
  const isi = bulan.filter(s => s.kunci >= pertama), stat = { n: isi.length };
  ['masuk', 'keluar'].forEach(j => {
    const total = isi.reduce((a, s) => a + s[j], 0), atas = isi.reduce((a, s) => s[j] > (a ? a[j] : 0) ? s : a, null);
    stat[j] = { total, rata: isi.length ? Math.round(total / isi.length) : 0, puncak: atas && atas.kunci, nilai: atas ? atas[j] : 0 };
  });
  let seri = bulan;
  if (rentang === '1') {
    seri = Array.from({ length: JKK.hariDalamBulan(state.bulan) }, (_, i) => ({ kunci: `${state.bulan}-${String(i + 1).padStart(2, '0')}`, masuk: 0, keluar: 0 }));
    (trx || []).forEach(t => { if (t._tunda !== 'ditolak') seri[Number(t.tanggal.slice(8)) - 1][t.jenis] += t.nominal; });
  }
  return { jenis, rentang, b: JKK.beranda(R, state.bulan), seri, stat, siap: !!trx, terbaru: trx ? trx.filter(t => !jenis || t.jenis === jenis).slice(0, 5) : null };
}
/** Kalimat di bawah grafik. */
function catatanGrafik(d) {
  const j = d.jenis || 'keluar', s = d.stat;
  if (d.rentang === '1') {
    const atas = d.seri.reduce((a, x) => x[j] > (a ? a[j] : 0) ? x : a, null); if (!atas) return '';
    const hari = d.b.bulan === hariIni().slice(0, 7) ? Number(hariIni().slice(8)) : d.seri.length;
    return `${NAMA_JENIS[j]} terbesar tanggal ${Number(atas.kunci.slice(8))}: <b>${formatRp(atas[j])}</b>.${j === 'keluar' ? ` Rata-rata per hari ${formatRp(d.b.keluar / hari)}.` : ''}`;
  }
  if (d.jenis) return `Total ${s.n} bulan: <b>${formatRp(s[j].total)}</b>.`;
  return `Rata-rata per bulan: masuk <b>${formatRp(s.masuk.rata)}</b>, keluar <b>${formatRp(s.keluar.rata)}</b>.${s.keluar.puncak ? ` Pengeluaran tertinggi ${namaBulan(s.keluar.puncak)}, <b>${formatRp(s.keluar.nilai)}</b>.` : ''}`;
}
/** Kartu angka saat Beranda menampilkan satu jenis saja. */
function kartuJenis(d, judulBulan, catatan) {
  const { jenis, b } = d, s = d.stat[jenis], g = garisMini(b.seri.map(x => x[jenis]), 270, 44), lalu = geserBulan(b.bulan, -1), ini = b.bulan === hariIni().slice(0, 7) ? 'bulan ini' : bulanSaja(b.bulan), v = b[jenis], l = b[jenis + 'Lalu'];
  const banding = !l ? 'Belum ada catatan' : v === l ? `Sama dengan ${ini}` : `${ini[0].toUpperCase() + ini.slice(1)} ${v > l ? 'naik' : 'turun'} ${formatPersen(Math.abs(v - l) / l * 100)}`;
  const dari = d.rentang === 'semua' ? `Dari ${d.stat.n} bulan tercatat` : `Dari ${d.stat.n} bulan`;
  return `<div class="kpi-grid">
    <div class="tile tile--hero kpi kpi--selisih"><span class="kpi-label">${NAMA_JENIS[jenis]} ${judulBulan}</span><span class="kpi-value" data-rp="${b[jenis]}"></span>
      <span class="kpi-note">${catatan}</span>
      <svg class="garis-mini" viewBox="0 0 270 44" role="img" aria-label="${NAMA_JENIS[jenis]} 6 bulan terakhir, bulan ini ${formatRingkas(b[jenis])}"><path pathLength="1" d="${g.d}"/><circle cx="${g.x}" cy="${g.y}" r="4"/></svg></div>
    <div class="tile kpi kpi--${jenis}"><span class="kpi-ikon" aria-hidden="true"><i class="bi bi-arrow-${jenis === 'masuk' ? 'down-left' : 'up-right'}"></i></span>
      <span class="min-w-0"><span class="kpi-label d-block">${namaBulan(lalu)}</span><span class="kpi-value d-block" data-rp="${b[jenis + 'Lalu']}"></span><span class="kpi-note">${banding}</span></span></div>
    <div class="tile kpi kpi--baris"><span class="kpi-label">Rata-rata per bulan</span><span class="kpi-value" data-rp="${s.rata}"></span><span class="kpi-note">${dari}</span></div>
    <div class="tile kpi kpi--baris${s.puncak ? ' tile--interactive spotlight" role="button" tabindex="0" data-action="buka-bulan" data-bulan="' + s.puncak : ''}"><span class="kpi-label">Bulan tertinggi</span><span class="kpi-value" data-rp="${s.nilai}"></span><span class="kpi-note">${s.puncak ? namaBulan(s.puncak) : 'Belum ada catatan'}</span></div></div>`;
}
/** [REV 2026-12-28] Pemakaian anggaran tiap kategori pada satu bulan, yang paling boros lebih dulu. Batas kuningnya sama dengan di Pengaturan. */
function dataAnggaran(ym) {
  const c = (T.ringkasan[ym] || JKK.bulanKosong()).c;
  return T.kategori.map(k => ({ k, anggaran: k.jenis === 'keluar' ? JKK.anggaranBulan(k, ym) : 0 })).filter(({ k, anggaran }) => anggaran > 0 && (k.status === 'aktif' || c[k.idKategori]))   // W2: angka yang berlaku pada bulan itu
    .map(({ k, anggaran }) => { const pakai = c[k.idKategori] ? c[k.idKategori][0] : 0; return { k, anggaran, pakai, status: JKK.status(anggaran, pakai, T.pengaturan.batasKuning) }; })
    .sort((a, b) => b.pakai / b.anggaran - a.pakai / a.anggaran);
}
/** Kartu anggaran, dan banner yang menyebut kategori mana saja yang melewati batas. */
function renderAnggaran(ym, jenis) {
  const rows = jenis === 'masuk' ? [] : dataAnggaran(ym), lewat = rows.filter(r => r.status === 'merah'), el = $('berandaAnggaran');
  $('kartuAnggaran').hidden = !rows.length;
  if (!rows.length) return void (el.innerHTML = '');
  if (lewat.length) {
    const di = ym === hariIni().slice(0, 7) ? '' : ` pada ${namaBulan(ym)}`, nama = lewat.slice(0, 3).map(r => `<b>${escapeHtml(r.k.nama)}</b>`), sisa = lewat.length - nama.length;
    if (sisa) nama.push(`${sisa} lainnya`);
    $('berandaBanner').insertAdjacentHTML('beforeend', `<div class="banner merah" role="status" id="bannerAnggaran"><i class="bi bi-exclamation-octagon" aria-hidden="true"></i><span class="grow">${lewat.length === 1 ? `${nama[0]} melewati anggaran sebesar ${formatRp(lewat[0].pakai - lewat[0].anggaran)}${di}.` : `${lewat.length} kategori melewati anggaran${di}: ${nama.length > 2 ? nama.slice(0, -1).join(', ') + ', dan ' + nama[nama.length - 1] : nama.join(' dan ')}.`}</span><button type="button" data-action="lihat-anggaran">Lihat anggaran</button></div>`);
  }
  $('anggaranSub').textContent = `${namaBulan(ym)}, terpakai ${formatRp(rows.reduce((s, r) => s + r.pakai, 0))} dari ${formatRp(rows.reduce((s, r) => s + r.anggaran, 0))}`;
  el.innerHTML = `<div class="anggaran-list">${rows.map(r => {
    const persen = Math.floor(r.pakai / r.anggaran * 100), sisa = r.anggaran - r.pakai;
    const ket = r.status === 'merah' ? `Lebih ${formatRp(-sisa)}` : !sisa ? 'Anggaran habis' : `Sisa ${formatRp(sisa)}`;
    return `<button type="button" class="kat-row anggaran ${r.status}" data-action="lihat-kategori" data-id="${escapeHtml(r.k.idKategori)}">${ikonKat(r.k, 'sm')}<span class="isi d-block"><span class="atas"><span class="nama">${escapeHtml(r.k.nama)}</span><span class="rp">${formatRp(r.pakai)}</span><small>${persen}%</small></span>
      <span class="jalur d-block"><i style="width:${Math.min(100, persen)}%"></i></span><span class="bawah"><span class="status-teks ${r.status}">${r.status === 'aman' ? '' : `<i class="bi ${STATUS_INFO[r.status][0]}" aria-hidden="true"></i>`}${ket}</span><span>dari ${formatRp(r.anggaran)}</span></span></span></button>`;
  }).join('')}</div>`;
}
/** Keadaan anggaran satu kategori sebelum dan sesudah mencatat. */
function statusAnggaran(id, ym) { return (D.siap && dataAnggaran(ym).find(r => r.k.idKategori === id)) || { status: 'netral' }; }

function setBeranda(ubah) {
  Object.assign(state.beranda, ubah);
  try { localStorage.setItem('jkkBeranda', JSON.stringify({ jenis: state.beranda.jenis, rentang: state.beranda.rentang })); } catch (e) {}
  gambarLayar();
}
/** Samakan kedua pilihan di layar dengan yang diingat. */
function syncBeranda() {
  [['berandaJenisSeg', 'jenis'], ['berandaRentangSeg', 'rentang']].forEach(([id, k]) => $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset[k] === state.beranda[k]))));
}
function renderBeranda() {
  const d = dataBeranda(), b = d.b, { jenis } = d, harian = d.rentang === '1';
  if (!d.siap) trxBulan(state.bulan);
  const kini = b.bulan === hariIni().slice(0, 7), lalu = bulanSaja(geserBulan(b.bulan, -1)), selisih = b.masuk - b.keluar;
  const batas = T.pengaturan.batasKuning, st = hitungStatus(b.masuk, b.keluar, batas), [ikon, ket] = STATUS_INFO[st.status];
  renderBanner('berandaBanner', b, st, kini); renderAnggaran(b.bulan, jenis);
  const nilai = b.seri.map(s => s.masuk - s.keluar), g = garisMini(nilai, 270, 44);
  const hari = Number(hariIni().slice(8)), catatanBulan = kini ? (hari === 1 ? `1 ${namaBulan(b.bulan)}` : `1 sampai ${hari} ${namaBulan(b.bulan)}`) : 'Sebulan penuh';
  $('berandaKpi').removeAttribute('aria-busy');
  $('berandaKpi').innerHTML = jenis ? kartuJenis(d, kini ? 'bulan ini' : namaBulan(b.bulan), catatanBulan) : `<div class="kpi-grid">
    <div class="tile tile--hero kpi kpi--selisih"><span class="kpi-label">Selisih ${kini ? 'bulan ini' : namaBulan(b.bulan)}</span><span class="kpi-value" data-rp="${selisih}"></span>
      <span class="kpi-note">${catatanBulan}</span>
      <svg class="garis-mini" viewBox="0 0 270 44" role="img" aria-label="Selisih 6 bulan terakhir, bulan ini ${formatRingkas(selisih)}"><path pathLength="1" d="${g.d}"/><circle cx="${g.x}" cy="${g.y}" r="4"/></svg></div>
    <div class="tile kpi kpi--masuk tile--interactive spotlight" role="button" tabindex="0" data-action="lihat-jenis" data-jenis="masuk"><span class="kpi-ikon" aria-hidden="true"><i class="bi bi-arrow-down-left"></i></span>
      <span class="min-w-0"><span class="kpi-label d-block">Pemasukan</span><span class="kpi-value d-block" data-rp="${b.masuk}"></span><span class="kpi-note">${teksPerubahan(b.masuk, b.masukLalu, lalu)}</span></span></div>
    <div class="tile kpi kpi--keluar tile--interactive spotlight" role="button" tabindex="0" data-action="lihat-jenis" data-jenis="keluar"><span class="kpi-ikon" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>
      <span class="min-w-0"><span class="kpi-label d-block">Pengeluaran</span><span class="kpi-value d-block" data-rp="${b.keluar}"></span><span class="kpi-note">${teksPerubahan(b.keluar, b.keluarLalu, lalu)}</span></span></div>
    <div class="tile kpi kpi--rasio"><span class="kpi-label">Rasio pengeluaran</span><span class="kpi-value">${st.teks}</span>${meter(st, batas)}
      <span class="status-teks ${st.status}"><i class="bi ${ikon}" aria-hidden="true"></i>${ket}</span></div></div>`;
  $('berandaKpi').querySelectorAll('[data-rp]').forEach((el, i) => { muatAngka(el, Number(el.dataset.rp)); countUp(el, Number(el.dataset.rp), { format: formatRp, kunci: 'beranda' + jenis + i }); });
  $('judulGrafik').textContent = (jenis ? NAMA_JENIS[jenis] : 'Pemasukan dan pengeluaran') + (harian ? ' per tanggal' : '');
  $('judulKategori').textContent = jenis === 'masuk' ? 'Sumber pemasukan' : 'Pengeluaran terbesar';
  $('judulTransaksi').textContent = jenis ? NAMA_JENIS[jenis] + ' terbaru' : 'Transaksi terbaru';
  const semua = $('semuaTransaksi'); if (jenis) { semua.removeAttribute('data-section-link'); semua.dataset.action = 'lihat-jenis'; semua.dataset.jenis = jenis; } else { delete semua.dataset.action; semua.dataset.sectionLink = 'riwayat'; }
  if (harian && !d.siap) { showLoading('berandaGrafik', 'chart'); delete grafikGerak.berandaGrafik; }
  else renderGrafik('berandaGrafik', d.seri, harian ? null : b.bulan, { jenis, harian, ketuk: !harian, gulir: !harian && d.seri.length > 12, tahun: !harian && d.seri[0].kunci.slice(0, 4) !== d.seri[d.seri.length - 1].kunci.slice(0, 4), bulan: b.bulan, judul: namaBulan(b.bulan), jumlah: { masuk: b.masuk, keluar: b.keluar }, catatan: catatanGrafik(d) });
  renderKategoriBatang('berandaKategori', b.kategori, jenis || 'keluar', { maks: 5, klik: true });
  if (d.terbaru) renderTransaksi('berandaTransaksi', d.terbaru, { aksi: false, kosong: jenis && { illus: 'list', title: `Belum ada ${NAMA_JENIS[jenis].toLowerCase()} ${kini ? 'bulan ini' : 'pada ' + namaBulan(b.bulan)}`, text: 'Catat yang pertama agar rekapnya mulai terisi.', actionLabel: `Catat ${NAMA_JENIS[jenis].toLowerCase()}`, onAction: () => openCatat({ jenis }) } }); else showLoading('berandaTransaksi', 'list', 5);
}
function renderBanner(id, b, st, kini) {
  const di = kini ? '' : ` pada ${namaBulan(b.bulan)}`;
  $(id).innerHTML = st.status === 'kuning' || st.status === 'merah'
    ? `<div class="banner ${st.status}" role="status"><i class="bi ${STATUS_INFO[st.status][0]}" aria-hidden="true"></i><span class="grow">${st.status === 'kuning' ? `Pengeluaran sudah mencapai ${st.teks} dari pemasukan${di}.` : `Pengeluaran melebihi pemasukan sebesar ${formatRp(b.keluar - b.masuk)}${di}.`}</span><button type="button" data-action="lihat-rekap">Lihat rincian</button></div>` : '';
}
function meter(st, batas) {
  const w = st.persen === null ? 0 : Math.min(100, st.persen);
  const warna = { aman: '--meter-aman', kuning: '--meter-kuning', merah: '--meter-merah', netral: '--meter-jalur' }[st.status];
  return `<div class="meter" role="img" aria-label="${st.persen === null ? 'Rasio belum bisa dihitung' : `Pengeluaran ${st.teks} dari pemasukan, batas peringatan ${batas}%`}"><span class="isi" style="width:${w.toFixed(1)}%;background:var(${warna})"></span><span class="batas" style="left:${batas}%"></span><span class="batas-teks" style="left:min(${batas}%, calc(100% - 34px))">Batas ${batas}%</span></div>`;
}
function garisMini(vals, w, h) {
  const min = Math.min(...vals), max = Math.max(...vals), pad = 5;
  const pts = vals.map((v, i) => [pad + i / (vals.length - 1) * (w - pad * 2), h - pad - (v - min) / (max - min || 1) * (h - pad * 2)].map(n => n.toFixed(1)));
  return { d: pts.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' '), x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
}

/** Tabel di layar lebar, daftar per tanggal di HP. */
function renderTransaksi(id, rows, { aksi = true, kosong } = {}) {
  const el = $(id);
  el.removeAttribute('aria-busy');
  if (!rows.length) return showState(el, 'empty', kosong || { illus: 'list', title: `Belum ada transaksi ${state.bulan === hariIni().slice(0, 7) ? 'bulan ini' : 'pada ' + namaBulan(state.bulan)}`, text: 'Catat yang pertama agar rekapnya mulai terisi.', actionLabel: 'Catat transaksi', onAction: () => openCatat() });
  const tanda = t => !t._tunda ? '' : t._tunda === 'ditolak' ? '<span class="tanda salah"><i class="bi bi-exclamation-circle" aria-hidden="true"></i>Perlu diperbaiki</span>' : Antre.gagal ? '<span class="tanda"><i class="bi bi-clock" aria-hidden="true"></i>Belum terkirim</span>' : '';
  const tabel = `<table class="data-table hanya-lebar"><thead><tr><th scope="col">Tanggal</th><th scope="col">Kategori</th><th scope="col">Catatan</th><th scope="col">Dicatat oleh</th><th scope="col" class="num">Nominal</th>${aksi ? '<th scope="col" aria-label="Tindakan"></th>' : ''}</tr></thead><tbody>
    ${rows.map(t => { const k = kat(t.idKategori), nm = `${k.nama} ${formatRp(t.nominal)}`; return `<tr class="${t._tunda || ''}"><td class="tgl">${tglPendek(t.tanggal)}</td><td><span class="sel-kat">${ikonKat(k, 'sm')}<span>${escapeHtml(k.nama)}</span></span></td><td class="catatan" title="${escapeHtml(t.catatan)}">${escapeHtml(t.catatan) || '–'}</td><td>${tanda(t) || escapeHtml(namaOrang(t.dicatatOleh))}</td><td class="num">${nominalTrx(t)}</td>${aksi ? `<td class="aksi-sel"><span class="aksi"><button type="button" class="icon-btn" data-action="ubah-trx" data-id="${escapeHtml(t.id)}" aria-label="${escapeHtml('Ubah ' + nm)}"><i class="bi bi-pencil"></i></button><button type="button" class="icon-btn" data-action="catat-lagi" data-id="${escapeHtml(t.id)}" aria-label="${escapeHtml('Catat lagi ' + nm)}" title="Catat lagi"><i class="bi bi-copy"></i></button><button type="button" class="icon-btn" data-action="hapus-trx" data-id="${escapeHtml(t.id)}" aria-label="${escapeHtml('Hapus ' + nm)}"><i class="bi bi-trash"></i></button></span></td>` : ''}</tr>`; }).join('')}</tbody></table>`;
  let tgl = '';
  const daftar = rows.map(t => {
    const k = kat(t.idKategori), kepala = t.tanggal !== tgl ? `<div class="tgl-kepala">${tglKepala(t.tanggal)}</div>` : ''; tgl = t.tanggal;
    return `${kepala}<div class="list-row is-clickable ${t._tunda || ''}" role="button" tabindex="0" data-action="buka-trx" data-id="${escapeHtml(t.id)}">${ikonKat(k)}<div class="grow"><div class="title">${escapeHtml(k.nama)}</div><div class="sub">${tanda(t)}<span>${escapeHtml([t.catatan, namaOrang(t.dicatatOleh)].filter(Boolean).join(' · '))}</span></div></div>${nominalTrx(t)}</div>`;
  }).join('');
  el.innerHTML = `${tabel}<div class="list hanya-hp">${daftar}</div>`;
}

// ════════════════════════════════════════════════════════
// BAGIAN 11: LAYAR RIWAYAT
// ════════════════════════════════════════════════════════
const saringAktif = () => ['jenis', 'idKategori', 'dicatatOleh'].filter(k => state.saring[k]).length;
function opsiSaring(kunci) {
  const s = state.saring, o = (v, t) => `<option value="${escapeHtml(v)}" ${s[kunci] === v ? 'selected' : ''}>${escapeHtml(t)}</option>`;
  if (kunci === 'jenis') return o('', 'Semua jenis') + o('keluar', 'Pengeluaran') + o('masuk', 'Pemasukan');
  if (kunci === 'dicatatOleh') return o('', 'Semua pencatat') + T.pengguna.map(p => o(p.id, p.nama)).join('');
  const grup = (j, t) => s.jenis && s.jenis !== j ? '' : `<optgroup label="${t}">${T.kategori.filter(k => k.jenis === j).map(k => o(k.idKategori, k.nama)).join('')}</optgroup>`;
  return o('', 'Semua kategori') + grup('keluar', 'Pengeluaran') + grup('masuk', 'Pemasukan');
}
function renderSaring() {
  document.querySelectorAll('#section-riwayat [data-saring]').forEach(el => { el.innerHTML = opsiSaring(el.dataset.saring); });
  const n = saringAktif();
  $('saringBtn').innerHTML = `<i class="bi bi-funnel"></i> Saring${n ? ` <span class="hitung" aria-label="${n} saringan aktif">${n}</span>` : ''}`;
  if ($('cariCatatan').value.trim() !== state.saring.cari.trim()) $('cariCatatan').value = state.saring.cari;
}
function setSaring(ubah) {
  Object.assign(state.saring, ubah.cari === '' ? { semua: false } : {}, ubah);
  const k = state.saring.idKategori && kat(state.saring.idKategori);
  if (k && state.saring.jenis && k.jenis !== state.saring.jenis) state.saring.idKategori = '';
  state.tampil = 50;
}
/** [REV 2026-12-30] S3: cari di semua bulan. Hanya berlaku selama ada kata pencarian atau saringan. */
const cariLuas = () => state.saring.semua && !!(saringAktif() || state.saring.cari.trim());
const semuaTermuat = () => Object.keys(T.ringkasan).every(ym => T.trx[ym]);
function cariSemua() { state.saring.semua = !state.saring.semua; state.tampil = 50; gambarLayar(); window.scrollTo(0, 0); }
function muatSemua() {
  const ym = Object.keys(T.ringkasan).sort(), ulang = () => { state.sidik.riwayat = ''; gambarLayar(); };
  muatRentang(ym[0], ym[ym.length - 1]).then(() => { if (sesi && cariLuas() && semuaTermuat()) ulang(); }, err => { if (sesi && state.current === 'riwayat' && cariLuas()) handleLoadError('riwayatIsi', err, ulang); });
}
function hasilSaring() {
  const s = state.saring, cari = s.cari.trim().toLowerCase();
  return (cariLuas() ? Object.keys(T.trx).sort().reverse().flatMap(ym => T.trx[ym]) : T.trx[state.bulan] || []).filter(t => (!s.jenis || t.jenis === s.jenis) && (!s.idKategori || t.idKategori === s.idKategori) && (!s.dicatatOleh || t.dicatatOleh === s.dicatatOleh) && (!cari || String(t.catatan).toLowerCase().includes(cari)));
}
function renderRiwayat() {
  const luas = cariLuas();
  if (luas && !semuaTermuat()) { muatSemua(); return showLoading('riwayatIsi', 'list', 7); }
  if (!luas && !trxBulan(state.bulan)) return showLoading('riwayatIsi', 'list', 7);
  const rows = hasilSaring(), disaring = saringAktif() || state.saring.cari.trim(), hapus = { actionLabel: 'Hapus saringan', actionIcon: 'bi-x-lg', onAction: resetSaring };
  const kosong = !disaring ? undefined : Object.assign({ illus: 'search', title: 'Tidak ada yang cocok' }, luas ? Object.assign({ text: 'Sudah dicari di semua bulan. Ubah kata pencarian atau hapus saringannya.' }, hapus)
    : { text: `Yang dicari baru ${namaBulan(state.bulan)}.`, actionLabel: 'Cari di semua bulan', actionIcon: 'bi-search', onAction: cariSemua, kedua: { label: 'Hapus saringan', jalan: resetSaring } });
  renderTransaksi('riwayatIsi', rows.slice(0, state.tampil), { kosong });
  if (!rows.length) return;
  const jml = j => rows.filter(t => t.jenis === j).reduce((s, t) => s + t.nominal, 0);
  $('riwayatIsi').insertAdjacentHTML('afterbegin', `<div class="jumlah" role="status"><span><b>${formatAngka(rows.length)}</b> transaksi${luas ? ' di semua bulan' : ''}</span><span>Masuk <b class="rp">${formatRp(jml('masuk'))}</b></span><span>Keluar <b class="rp">${formatRp(jml('keluar'))}</b></span>${disaring ? `<span class="jumlah-aksi"><button type="button" class="link-btn border-0 bg-transparent" data-action="cari-semua">${luas ? `Hanya ${namaBulan(state.bulan)}` : 'Cari di semua bulan'}</button><button type="button" class="link-btn border-0 bg-transparent" data-action="reset-saring">Hapus saringan</button></span>` : ''}</div>`);
  const sisa = rows.length - state.tampil;
  if (sisa > 0) $('riwayatIsi').insertAdjacentHTML('beforeend', `<div class="lanjut"><button type="button" class="btn btn-secondary ripple-host" data-action="lebih-banyak">Tampilkan ${Math.min(50, sisa)} lagi</button></div>`);
}
function resetSaring() { setSaring({ jenis: '', idKategori: '', dicatatOleh: '', cari: '' }); gambarLayar(); }
function bukaSaring() {
  const pilih = (k, t) => `<div class="isian"><label class="form-label" for="s-${k}">${t}</label><select class="form-select" id="s-${k}" name="${k}">${opsiSaring(k)}</select></div>`;
  openFormModal({ title: 'Saring transaksi', saveLabel: 'Terapkan', bodyHtml: pilih('jenis', 'Jenis') + pilih('idKategori', 'Kategori') + pilih('dicatatOleh', 'Dicatat oleh'),
    onSubmit: (form, btn, m) => { setSaring({ jenis: form.jenis.value, idKategori: form.idKategori.value, dicatatOleh: form.dicatatOleh.value }); gambarLayar(); m.hide(); } });
  $('s-jenis').onchange = e => { const lama = { ...state.saring }; state.saring.jenis = e.target.value; $('s-idKategori').innerHTML = opsiSaring('idKategori'); state.saring = lama; };
}
const cariTrx = id => { for (const ym in T.trx) { const t = T.trx[ym].find(x => x.id === id); if (t) return t; } };
function bukaTrx(id) {
  const t = cariTrx(id); if (!t) return;
  if (t._tunda === 'ditolak') return openCatat(t, t._pesan);
  const k = kat(t.idKategori), baris = (a, b) => b ? `<div><dt>${a}</dt><dd>${escapeHtml(b)}</dd></div>` : '';
  openFormModal({ title: t.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran', hideFooter: true, bodyHtml: `
    <div class="rincian-atas">${ikonKat(k)}<div class="min-w-0"><b>${nominalTrx(t)}</b><span class="muted small">${escapeHtml(k.nama)}</span></div></div>
    <dl class="rincian">${baris('Tanggal', tglPendek(t.tanggal))}${baris('Catatan', t.catatan)}${baris('Dicatat oleh', `${namaOrang(t.dicatatOleh)}, ${waktuBaca(t.waktuInput)}`)}${baris('Terakhir diubah', t.diubahOleh && `${namaOrang(t.diubahOleh)}, ${waktuBaca(t.waktuUbah)}`)}</dl>
    <button type="button" class="btn btn-secondary ripple-host w-100 mt-3" data-action="catat-lagi" data-id="${escapeHtml(t.id)}"><i class="bi bi-copy"></i> Catat lagi hari ini</button>
    <div class="dua-tombol mt-2"><button type="button" class="btn btn-secondary btn-hapus ripple-host" data-action="hapus-trx" data-id="${escapeHtml(t.id)}"><i class="bi bi-trash"></i> Hapus</button><button type="button" class="btn btn-primary ripple-host" data-action="ubah-trx" data-id="${escapeHtml(t.id)}"><i class="bi bi-pencil"></i> Ubah</button></div>` });
}
/** Tutup modal yang terbuka dan tunggu animasinya selesai, supaya modal berikutnya tidak bertumpuk. */
function tutupModal(id) {
  const el = $(id);
  if (!el.classList.contains('show')) return Promise.resolve();
  return new Promise(r => { el.addEventListener('hidden.bs.modal', r, { once: true }); modal(id, false); });
}
async function hapusTrx(id) {
  const t = cariTrx(id); if (!t) return;
  await tutupModal('formModal');
  const nama = kat(t.idKategori).nama;
  const ok = await confirmDialog({ title: `Hapus ${nama} ${formatRp(t.nominal)}?`, message: `Transaksi tanggal ${tglPendek(t.tanggal)} tidak dihitung lagi di rekap.`, confirmLabel: 'Hapus transaksi' });
  if (!ok) return;
  const kini = cariTrx(id) || t;                                            // bisa sudah diperbarui selagi dialog terbuka
  const h = Antre.hapusTrx(kini);
  showToast('Transaksi dihapus', `${nama}, ${formatRp(t.nominal)}`, 'success', 7000, { label: 'Urungkan', jalan: () => { if (!sesi) return; Antre.urungkan(h); showToast('Transaksi dikembalikan', `${nama}, ${formatRp(t.nominal)}`, 'success'); } });
}

// ════════════════════════════════════════════════════════
// BAGIAN 12: FORM CATAT DAN UBAH TRANSAKSI
// ════════════════════════════════════════════════════════
const angkaNominal = () => Number($('nominal').value.replace(/\D/g, '') || 0);

/** openCatat() = baru, openCatat({ jenis }) = baru dengan jenis, openCatat({ salin }) = baru dengan isi yang sama, openCatat(transaksi) = ubah. */
async function openCatat(awal = {}, info) {
  await tutupModal('formModal');
  if (!D.siap && !T.kategori.length) try { await tungguData(); } catch (err) { return showToast('Form belum bisa dibuka', err.message, 'danger'); }   // S2: cukup daftar kategori yang diingat
  const ubah = !!awal.id, draf = !ubah && !awal.jenis && !awal.salin ? state.draf : null, isi = awal.salin || draf; state.draf = null;
  state.catat = ubah ? { id: awal.id, baru: false, jenis: awal.jenis, awal } : { id: idBaru('trx'), baru: true, jenis: (isi || awal).jenis || 'keluar' };
  $('catatTitle').textContent = ubah ? 'Ubah transaksi' : 'Catat transaksi';
  $('catatSimpan').textContent = ubah ? 'Simpan perubahan' : 'Simpan transaksi';
  $('catatTutup').textContent = 'Batal';
  $('tanggal').max = hariIni();
  isiCatat(ubah ? awal : Object.assign({ jenis: state.catat.jenis, nominal: 0, idKategori: '', tanggal: hariIni(), catatan: '' }, isi));
  if (draf) showToast('Isian tadi dikembalikan', 'Belum sempat disimpan saat form tertutup.', 'info');
  if (info) infoCatat(info);
  const el = $('catatModal');
  el.addEventListener('shown.bs.modal', () => { moveSegment($('jenisSeg')); $('nominal').focus(); }, { once: true });
  modal('catatModal', true);
}
function isiCatat(t) {
  $('catatInfo').hidden = true;
  ['nominal', 'kategori', 'tanggal'].forEach(f => galatCatat(f, ''));
  $('nominal').value = t.nominal ? formatAngka(t.nominal) : '';
  $('tanggal').value = t.tanggal; $('catatan').value = t.catatan || '';
  hitungCatatan(); setJenis(t.jenis, t.idKategori);
}
function setJenis(jenis, idKategori = '') {
  state.catat.jenis = jenis;
  const seg = $('jenisSeg'), btn = seg.querySelector(`[data-jenis="${jenis}"]`);
  seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn))); moveSegment(seg);
  const rows = T.kategori.filter(k => k.jenis === jenis && (k.status === 'aktif' || k.idKategori === idKategori));
  $('katGrid').innerHTML = rows.map(k => `<label class="kat-opt"><input type="radio" class="visually-hidden" name="kategori" value="${escapeHtml(k.idKategori)}" ${k.idKategori === idKategori ? 'checked' : ''}><span>${ikonKat(k, 'sm')}${escapeHtml(k.nama)}</span></label>`).join('');
  galatCatat('kategori', '');
}
function galatCatat(f, pesan) {
  if (f === 'nominal') $('nominal').closest('.nominal-box').classList.toggle('is-invalid', !!pesan);
  return galat(f, pesan);
}
const hitungCatatan = () => { $('catatanHitung').textContent = `${$('catatan').value.length}/150`; };
/** Titik ribuan otomatis, posisi kursor dipertahankan menurut jumlah angka di kanannya. */
function formatNominal(input) {
  const kanan = input.value.slice(input.selectionStart).replace(/\D/g, '').length;
  const digit = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 10);
  input.value = digit ? formatAngka(Number(digit)) : '';
  let i = input.value.length, n = 0;
  while (i > 0 && n < kanan) { i--; if (/\d/.test(input.value[i])) n++; }
  input.setSelectionRange(i, i);
}
/** [REV 2026-12-30] S5: transaksi yang sama untuk hari ini, misalnya gaji, cicilan, atau listrik. Kategori yang sudah disembunyikan perlu dipilih ulang. */
function catatLagi(id) {
  const t = cariTrx(id); if (!t) return;
  openCatat({ salin: { jenis: t.jenis, nominal: t.nominal, idKategori: kat(t.idKategori).status === 'aktif' ? t.idKategori : '', catatan: t.catatan } });
}
/** [REV 2026-12-30] S1: form tertutup oleh tombol Kembali, bukan oleh Batal. Isiannya disimpan supaya bisa dilanjutkan. */
function simpanDraf() {
  const c = state.catat; if (!c || !c.baru || !(angkaNominal() || $('catatan').value.trim())) return;
  const pilih = $('katGrid').querySelector('input:checked');
  state.draf = { jenis: c.jenis, nominal: angkaNominal(), idKategori: pilih ? pilih.value : '', tanggal: $('tanggal').value || hariIni(), catatan: $('catatan').value };
}
/** Simpan langsung tampil di layar, lalu dikirim lewat antrean. Tidak ada yang perlu ditunggu. */
function simpanCatat(e) {
  e.preventDefault();
  const c = state.catat; if (!c || !sesi) return;
  const pilih = $('katGrid').querySelector('input:checked'), h = JKK.periksaTransaksi({ jenis: c.jenis, nominal: angkaNominal(), idKategori: pilih ? pilih.value : '', tanggal: $('tanggal').value, catatan: $('catatan').value }, hariIni()), g = h.galat || {};
  const cek = {}; ['nominal', 'kategori', 'tanggal'].forEach(f => { cek[f] = galatCatat(f, g[f] || ''); });
  const salah = Object.keys(cek).find(k => !cek[k]);
  if (salah) return (salah === 'kategori' ? $('katGrid').querySelector('input') : $(salah)).focus();
  const d = h.data, ym = d.tanggal.slice(0, 7), nama = kat(d.idKategori).nama, merah = () => { const b = T.ringkasan[ym] || JKK.bulanKosong(); return D.siap && JKK.status(b.m, b.k, T.pengaturan.batasKuning) === 'merah'; };
  const tadi = merah(), agrTadi = statusAnggaran(d.idKategori, ym).status, lama = c.baru ? null : cariTrx(c.id);
  if (!c.baru && !lama) return infoCatat('Transaksi ini sudah dihapus dari perangkat lain.');
  $('catatInfo').hidden = true;
  if (D.siap && c.baru && !D.trx[ym] && !D.ringkasan[ym]) D.trx[ym] = [];
  Antre.simpanTrx(Object.assign({ id: c.id }, d), lama);
  const agr = statusAnggaran(d.idKategori, ym), lewat = agr.status === 'merah' && agrTadi !== 'merah', dekat = agr.status === 'kuning' && agrTadi === 'aman', dicatat = c.baru ? 'Transaksi dicatat' : 'Perubahan dicatat';
  if (lewat || dekat) document.querySelectorAll('.toast-card.success').forEach(x => x.remove());
  if (lewat) showToast(`${nama} melewati anggaran`, `${dicatat}. Lebih ${formatRp(agr.pakai - agr.anggaran)} dari ${formatRp(agr.anggaran)} untuk ${namaBulan(ym)}.`, 'warning', 6500);
  else if (dekat) showToast(`${nama} mendekati anggaran`, `${dicatat}. Sisa ${formatRp(agr.anggaran - agr.pakai)} untuk ${namaBulan(ym)}.`, 'warning', 5000);
  else showToast(dicatat, `${nama}, ${formatRp(d.nominal)}`, 'success');
  if (!tadi && merah()) showToast(`Pengeluaran ${ym === hariIni().slice(0, 7) ? 'bulan ini' : namaBulan(ym)} melebihi pemasukan`, 'Lihat rinciannya di Beranda.', 'warning', 6500);
  if (c.baru) {
    state.catat = { id: idBaru('trx'), baru: true, jenis: c.jenis };
    isiCatat({ jenis: c.jenis, nominal: 0, idKategori: '', tanggal: d.tanggal, catatan: '' });
    $('catatTutup').textContent = 'Selesai'; $('catatModal').querySelector('.modal-body').scrollTop = 0;
    $('nominal').focus();
  } else modal('catatModal', false);
}
function infoCatat(pesan) {
  const el = $('catatInfo'); el.innerHTML = `<i class="bi bi-exclamation-octagon" aria-hidden="true"></i><span>${escapeHtml(pesan)}</span>`;
  el.hidden = false; $('catatModal').querySelector('.modal-body').scrollTop = 0;
}

// ════════════════════════════════════════════════════════
// BAGIAN 13: LAYAR REKAP (pembuat PDF dan Excel ada di unduh.js)
// ════════════════════════════════════════════════════════
function renderRekap() {
  const r = rentangRekap(), d = JKK.rekap(T.ringkasan, state.periode, r.sampai), st = hitungStatus(d.masuk, d.keluar, T.pengaturan.batasKuning), [ikon, ket] = STATUS_INFO[st.status];
  $('rekapSub').textContent = r.label;
  document.querySelectorAll('#section-rekap .unduh .btn').forEach(b => { if (!b.classList.contains('is-busy')) b.disabled = !(d.masuk || d.keluar); });
  $('rekapHero').removeAttribute('aria-busy');
  $('rekapHero').innerHTML = `<div class="tile tile--hero rekap-hero"><div><span class="kpi-label d-block">Selisih ${escapeHtml(r.label.replace(/^Tahun/, 'tahun'))}</span><span class="kpi-value d-block" id="rekapSelisih"></span><span class="kpi-note"><i class="bi ${ikon}" aria-hidden="true"></i> ${ket}</span></div>
    <dl><div><dt>Pemasukan</dt><dd class="${angkaPanjang(d.masuk).trim()}">${formatRp(d.masuk)}</dd></div><div><dt>Pengeluaran</dt><dd class="${angkaPanjang(d.keluar).trim()}">${formatRp(d.keluar)}</dd></div><div><dt>Rasio pengeluaran</dt><dd>${st.teks}</dd></div></dl></div>`;
  muatAngka($('rekapSelisih'), d.masuk - d.keluar); countUp($('rekapSelisih'), d.masuk - d.keluar, { format: formatRp });
  renderGrafik('rekapGrafik', d.seri);
  renderKategoriBatang('rekapKategori', d.kategori, state.rekapJenis, { klik: state.periode === 'bulanan' });
  renderBanding(d); renderRincian(d);
}
function renderBanding(d) {
  const el = $('rekapBanding'), kini = hariIni().slice(0, 7), td = (l, v, p) => `<td data-label="${l}" class="num${p ? ' dua' : ''}"><span class="rp">${v}</span>${p ? `<small class="d-block muted fw-medium">${p}</small>` : ''}</td>`;
  el.removeAttribute('aria-busy');
  if (state.periode === 'bulanan') {
    const [a, b] = d.banding, na = namaBulan(a.bulan), nb = namaBulan(b.bulan);
    $('bandingSub').textContent = `${nb} dibanding ${na}`;
    const baris = [['Pemasukan', a.masuk, b.masuk, true], ['Pengeluaran', a.keluar, b.keluar, true], ['Selisih', a.masuk - a.keluar, b.masuk - b.keluar, false]];
    const ada = a.masuk || a.keluar;
    el.innerHTML = `<table class="data-table"><thead><tr><th scope="col">Jumlah</th><th scope="col" class="num">${bulanSaja(a.bulan)}</th><th scope="col" class="num">${bulanSaja(b.bulan)}</th><th scope="col" class="num">Perubahan</th></tr></thead><tbody>
      ${baris.map(([n, x, y, p]) => `<tr><td class="cell-title"><b class="fw-semibold">${n}</b></td>${td(bulanSaja(a.bulan), formatRp(x))}${td(bulanSaja(b.bulan), formatRp(y))}<td data-label="Perubahan" class="num fw-medium">${ada ? (p ? perubahanLengkap(y, x) : y === x ? 'Tidak berubah' : perubahanLengkap(y, x || 1e-9, false)) : 'Belum ada pembanding'}</td></tr>`).join('')}</tbody></table>`;
    return;
  }
  $('bandingSub').textContent = 'Perubahan dihitung terhadap bulan sebelumnya';
  const rows = d.banding.slice(1).map((b, i) => ({ b, a: d.banding[i] })).filter(x => x.b.bulan <= kini).reverse();
  el.innerHTML = `<table class="data-table"><thead><tr><th scope="col">Bulan</th><th scope="col" class="num">Pemasukan</th><th scope="col" class="num">Pengeluaran</th><th scope="col" class="num">Selisih</th></tr></thead><tbody>
    ${rows.map(({ a, b }) => `<tr><td class="cell-title"><b class="fw-semibold">${namaBulan(b.bulan)}</b></td>${td('Pemasukan', formatRp(b.masuk), perubahanLengkap(b.masuk, a.masuk))}${td('Pengeluaran', formatRp(b.keluar), perubahanLengkap(b.keluar, a.keluar))}${td('Selisih', formatRp(b.masuk - b.keluar))}</tr>`).join('')}</tbody></table>`;
}
const urutRincian = d => d.kategori.filter(k => k.total > 0).sort((a, b) => a.jenis.localeCompare(b.jenis) || b.total - a.total);
function renderRincian(d) {
  const el = $('rekapRincian'), rows = urutRincian(d); el.removeAttribute('aria-busy');
  if (!rows.length) return showState(el, 'empty', { illus: 'calendar', title: 'Belum ada transaksi di periode ini', text: 'Pilih periode lain atau catat transaksi baru.', actionLabel: 'Catat transaksi', onAction: () => openCatat() });
  el.innerHTML = `<table class="data-table"><thead><tr><th scope="col">Kategori</th><th scope="col">Jenis</th><th scope="col" class="num">Transaksi</th><th scope="col" class="num">Total</th><th scope="col" class="num">Persentase</th></tr></thead><tbody>
    ${rows.map(r => { const k = kat(r.idKategori); return `<tr><td class="cell-title"><span class="sel-kat">${ikonKat(k, 'sm')}<b class="fw-medium">${escapeHtml(k.nama)}</b></span></td><td data-label="Jenis">${r.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'}</td><td data-label="Transaksi" class="num">${formatAngka(r.jumlah)}</td><td data-label="Total" class="num">${formatRp(r.total)}</td><td data-label="Persentase" class="num">${formatPersen(r.total / d[r.jenis] * 100)}</td></tr>`; }).join('')}</tbody></table>`;
}

const skrip = {};
/** Muat berkas skrip hanya saat dibutuhkan, sekali saja. */
function muatSkrip(url) {
  return skrip[url] = skrip[url] || new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = url; s.onload = resolve;
    s.onerror = () => { delete skrip[url]; s.remove(); reject(apiError('Alat pembuat berkas belum termuat. ' + PESAN_JARINGAN, 'JARINGAN')); };
    document.head.appendChild(s);
  });
}
async function unduh(btn, jenis) {
  setBusy(btn, true, 'Menyiapkan…');
  try { if (!window.JKK_UNDUH) await muatSkrip('js/unduh.js'); showToast('Berkas siap', await window.JKK_UNDUH[jenis](), 'success'); }
  catch (err) { if (sesi) showToast('Berkas belum bisa dibuat', err.message, 'danger'); }
  finally { setBusy(btn, false); }
}

// ════════════════════════════════════════════════════════
// BAGIAN 14: LAYAR KATEGORI
// ════════════════════════════════════════════════════════
const WARNA_KATEGORI = [['Biru', '#2F6FD0'], ['Toska', '#0E8C8C'], ['Hijau', '#2E8B57'], ['Oranye', '#C8641B'], ['Magenta', '#C2488A'], ['Ungu', '#8062DC'], ['Cokelat', '#94703F'], ['Abu', '#6B7A90']];
const IKON_KATEGORI = [['basket', 'Keranjang'], ['cup-hot', 'Minuman'], ['house', 'Rumah'], ['lightning-charge', 'Listrik'], ['droplet', 'Air'], ['wifi', 'Internet'], ['phone', 'Ponsel'], ['car-front', 'Mobil'], ['fuel-pump', 'Bensin'], ['bicycle', 'Sepeda'], ['airplane', 'Perjalanan'], ['mortarboard', 'Pendidikan'], ['book', 'Buku'], ['heart-pulse', 'Kesehatan'], ['credit-card', 'Kartu'], ['people', 'Sosial'], ['gift', 'Hadiah'], ['film', 'Hiburan'], ['controller', 'Permainan'], ['bag', 'Belanja'], ['scissors', 'Perawatan'], ['tools', 'Perbaikan'], ['flower1', 'Tanaman'], ['piggy-bank', 'Tabungan'], ['wallet2', 'Dompet'], ['award', 'Penghargaan'], ['shop', 'Usaha'], ['briefcase', 'Pekerjaan'], ['plus-circle', 'Tambahan'], ['three-dots', 'Lainnya']];

function renderKategori() {
  [['keluar', 'katKeluar', 'jumlahKeluar'], ['masuk', 'katMasuk', 'jumlahMasuk']].forEach(([jenis, id, lencana]) => {
    const semua = T.kategori.filter(k => k.jenis === jenis), aktif = semua.filter(k => k.status === 'aktif'), mati = semua.filter(k => k.status !== 'aktif');
    $(lencana).textContent = `${aktif.length} aktif`;
    const agr = k => k.anggaran > 0 ? `<span>Anggaran ${formatRp(k.anggaran)}</span>` : '';
    const pakai = k => k.jumlahPakai ? `Dipakai ${formatAngka(k.jumlahPakai)} kali` : 'Belum pernah dipakai';
    const tombol = (aksi, ikon, label, k) => `<button type="button" class="icon-btn" data-action="${aksi}" data-id="${escapeHtml(k.idKategori)}" aria-label="${escapeHtml(label + ' ' + k.nama)}"><i class="bi bi-${ikon}"></i></button>`;
    $(id).removeAttribute('aria-busy');
    $(id).innerHTML = `<div class="list">${aktif.map(k => `<div class="list-row">${ikonKat(k)}<div class="grow"><div class="title">${escapeHtml(k.nama)}</div><div class="sub">${agr(k)}<span${k.anggaran > 0 ? ' class="hanya-lebar"' : ''}>${pakai(k)}</span></div></div><span class="aksi">${tombol('ubah-kategori', 'pencil', 'Ubah', k)}${tombol('hapus-kategori', 'trash', 'Hapus', k)}</span></div>`).join('')}</div>
      ${mati.length ? `<div class="sub-kepala">Disembunyikan (${mati.length})</div><div class="list">${mati.map(k => `<div class="list-row nonaktif">${ikonKat(k)}<div class="grow"><div class="title">${escapeHtml(k.nama)}</div><div class="sub"><span>${pakai(k)}</span></div></div><button type="button" class="link-btn border-0 bg-transparent m-0" data-action="aktifkan-kategori" data-id="${escapeHtml(k.idKategori)}" aria-label="${escapeHtml('Aktifkan lagi ' + k.nama)}">Aktifkan</button></div>`).join('')}</div>` : ''}${jenis === 'masuk' ? kakiPemasukan() : ''}`;
  });
}
/** Backend versi 1.0.0 belum mengenal anggaran. Isiannya dikunci supaya angka tidak hilang diam-diam. */
const bisaAnggaran = () => !D.siap || D.kategori.some(k => k.anggaran !== undefined);
/** Backend versi 1.1.0 memakai satu angka untuk semua bulan. Mulai 1.2.0 angka baru berlaku mulai bulan ini. */
const bantuAnggaran = ubah => 'Anda diberi tahu saat pengeluaran kategori ini melewati batas.' + (ubah && D.kategori.some(k => k.riwayatAnggaran) ? ` Angka baru berlaku mulai ${namaBulan(hariIni().slice(0, 7))}, bulan sebelumnya tidak berubah.` : '');
const asalKategori = k => ({ nama: k.nama, ikon: k.ikon, warna: k.warna, anggaran: k.anggaran || 0 });
function openKategoriForm(id) {
  const lama = id && kat(id), k = lama || { nama: '', jenis: document.querySelector('#katSeg [aria-pressed="true"]').dataset.jenis, ikon: 'basket', warna: '#2F6FD0' };
  const asal = asalKategori(k);                                              // S6a: isi saat form dibuka, supaya server tahu mana yang benar-benar diubah
  if (innerWidth >= 1024 && !lama) k.jenis = 'keluar';
  openFormModal({
    title: lama ? 'Ubah kategori' : 'Tambah kategori', saveLabel: 'Simpan kategori',
    bodyHtml: `<div class="pratinjau-kat"><span id="katContohIkon">${ikonKat(k)}</span><span id="katContohNama" class="text-truncate">${escapeHtml(k.nama) || 'Nama kategori'}</span></div>
      <div class="isian"><label class="form-label" for="katNama">Nama</label><input class="form-control" id="katNama" name="nama" maxlength="30" value="${escapeHtml(k.nama)}" autocomplete="off" placeholder="Misalnya: Tabungan"><div class="field-error" id="katNama-err" role="alert"></div></div>
      ${lama ? `<p class="form-text">Jenis: ${k.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'}. Jenis tidak bisa diubah agar rekap lama tetap benar.</p>` : `<div class="isian"><span class="form-label d-block" id="katJenisLbl">Jenis</span><div class="segmented full" id="katJenisSeg" role="group" aria-labelledby="katJenisLbl"><span class="seg-indicator" aria-hidden="true"></span><button type="button" aria-pressed="${k.jenis === 'keluar'}" data-jenis="keluar">Pengeluaran</button><button type="button" aria-pressed="${k.jenis === 'masuk'}" data-jenis="masuk">Pemasukan</button></div></div>`}
      <div class="isian" id="katAnggaranIsi" ${k.jenis === 'keluar' ? '' : 'hidden'}><label class="form-label" for="katAnggaran">Anggaran per bulan <span class="muted">(boleh kosong)</span></label><div class="input-group"><span class="input-group-text">Rp</span><input class="form-control" id="katAnggaran" inputmode="numeric" autocomplete="off" placeholder="Misalnya: 2.000.000" value="${k.anggaran > 0 ? formatAngka(k.anggaran) : ''}" aria-describedby="katAnggaranBantu" ${bisaAnggaran() ? '' : 'disabled'}></div><div class="form-text" id="katAnggaranBantu">${bisaAnggaran() ? bantuAnggaran(!!lama) : 'Perbarui dulu backend di Apps Script agar anggaran bisa disimpan.'}</div></div>
      <fieldset class="isian"><legend class="form-label">Warna</legend><div class="warna-grid">${WARNA_KATEGORI.map(([n, h]) => `<label class="petak" title="${n}"><input type="radio" class="visually-hidden" name="warna" value="${h}" aria-label="${n}" ${h === k.warna ? 'checked' : ''}><span><span class="titik" style="--k:${h}"></span></span></label>`).join('')}</div></fieldset>
      <fieldset><legend class="form-label">Ikon</legend><div class="ikon-grid">${IKON_KATEGORI.map(([i, n]) => `<label class="petak" title="${n}"><input type="radio" class="visually-hidden" name="ikon" value="${i}" aria-label="${n}" ${i === k.ikon ? 'checked' : ''}><span><i class="bi bi-${i}" aria-hidden="true"></i></span></label>`).join('')}</div></fieldset>`,
    onSubmit: async (form, btn, m) => {
      const nama = form.nama.value.trim().replace(/\s+/g, ' '), seg = $('katJenisSeg'), jenis = lama ? k.jenis : seg.querySelector('[aria-pressed="true"]').dataset.jenis;
      const kembar = T.kategori.find(x => x.jenis === jenis && x.idKategori !== id && x.nama.toLowerCase() === nama.toLowerCase());
      if (!galat('katNama', !nama ? 'Isi nama kategori.' : kembar ? (kembar.status === 'aktif' ? 'Nama ini sudah dipakai.' : 'Nama ini ada di daftar yang disembunyikan. Aktifkan lagi dari sana.') : '')) return form.nama.focus();
      Antre.simpanKat(Object.assign({ idKategori: id || idBaru('kat'), baru: !lama, nama, jenis, ikon: form.ikon.value, warna: form.warna.value }, jenis === 'keluar' && bisaAnggaran() ? { anggaran: Number($('katAnggaran').value.replace(/\D/g, '')) } : {}, lama ? { asal } : {}));
      m.hide(); tampilkanJenis(jenis); showToast(lama ? 'Kategori diperbarui' : 'Kategori ditambahkan', nama, 'success');
    }
  });
  $('formModalForm').oninput = () => { const f = $('formModalForm'); if (!f.ikon) return; $('katContohIkon').innerHTML = ikonKat({ ikon: f.ikon.value, warna: f.warna.value }); $('katContohNama').textContent = f.nama.value.trim() || 'Nama kategori'; };
  $('formModal').addEventListener('shown.bs.modal', updateIndicators, { once: true });
}
function tampilkanJenis(jenis) {
  document.querySelectorAll('.kat-kolom > [data-jenis]').forEach(el => el.classList.toggle('tampil', el.dataset.jenis === jenis));
  const seg = $('katSeg'); selectSegment(seg, seg.querySelector(`[data-jenis="${jenis}"]`));
}
async function hapusKategori(id) {
  const k = kat(id);
  if (T.kategori.filter(x => x.jenis === k.jenis && x.status === 'aktif').length <= 1)
    return showToast('Kategori terakhir tidak bisa dihapus', `${k.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'} harus punya minimal satu kategori aktif.`, 'warning');
  const ok = await confirmDialog(k.jumlahPakai
    ? { title: `Sembunyikan ${k.nama}?`, message: `Kategori ini sudah dipakai ${formatAngka(k.jumlahPakai)} kali. Namanya hilang dari form, tetapi rekap lama tetap utuh. Anda bisa mengaktifkannya lagi.`, confirmLabel: 'Sembunyikan', danger: false }
    : { title: `Hapus ${k.nama}?`, message: 'Kategori ini belum pernah dipakai dan akan dihapus permanen.', confirmLabel: 'Hapus kategori' });
  if (!ok) return;
  Antre.hapusKat(id); showToast(k.jumlahPakai ? 'Kategori disembunyikan' : 'Kategori dihapus', k.nama, 'success');
}
function aktifkanKategori(id) {
  const k = kat(id);
  Antre.simpanKat({ idKategori: id, baru: false, nama: k.nama, jenis: k.jenis, ikon: k.ikon, warna: k.warna, asal: asalKategori(k) }); showToast('Kategori aktif lagi', k.nama, 'success');
}

// ── [REV 2027-01-01] KATEGORI PEMASUKAN: siap pakai, dan memindahkan pemasukan lama ──
/** nama, ikon, warna, dan pola nama yang dianggap serupa. Yang serupa sudah ada (termasuk yang disembunyikan) tidak ditawarkan lagi. */
const PEMASUKAN_SIAP = [['Gaji Bulanan', 'wallet2', '#2E8B57', /gaji/i], ['Sampingan', 'shop', '#2F6FD0', /samping/i], ['Hadiah', 'gift', '#C2488A', /hadiah|kado/i], ['Bonus dan THR', 'award', '#C8641B', /bonus|\bthr\b/i],
  ['Honor', 'briefcase', '#8062DC', /honor/i], ['Penjualan', 'bag', '#0E8C8C', /jual/i], ['Hasil Investasi', 'piggy-bank', '#94703F', /invest|dividen/i]].map(([nama, ikon, warna, pola]) => ({ nama, ikon, warna, pola }));
const siapPakai = () => PEMASUKAN_SIAP.filter(s => !T.kategori.some(k => k.jenis === 'masuk' && s.pola.test(k.nama)));
function kakiPemasukan() {
  const siap = siapPakai(), ada = Object.values(T.ringkasan).some(b => b.m > 0);
  return (siap.length ? `<div class="sub-kepala" id="siapLbl">Tambah sekali ketuk</div><div class="siap-pakai" role="group" aria-labelledby="siapLbl">${siap.map(s => `<button type="button" class="siap ripple-host" data-action="tambah-siap" data-nama="${s.nama}" aria-label="Tambah kategori ${s.nama}">${ikonKat(s, 'sm')}<span>${s.nama}</span><i class="bi bi-plus-lg" aria-hidden="true"></i></button>`).join('')}</div>` : '')
    + (ada ? `<div class="pindah-ajak"><p>Pemasukan yang sudah dicatat bisa dipindahkan ke kategori lain, banyak sekaligus.</p><button type="button" class="btn btn-secondary ripple-host" data-action="pindah-pemasukan"><i class="bi bi-tags" aria-hidden="true"></i> Atur pemasukan lama</button></div>` : '');
}
function tambahSiap(nama) {
  const s = siapPakai().find(x => x.nama === nama); if (!s) return '';
  const id = idBaru('kat'); Antre.simpanKat({ idKategori: id, baru: true, nama: s.nama, jenis: 'masuk', ikon: s.ikon, warna: s.warna });
  return id;
}

/** Semua pemasukan dari semua bulan, yang terbaru di atas. Catatan yang masih perlu diperbaiki tidak ikut. */
const pemasukanSemua = () => Object.keys(T.trx).sort().reverse().flatMap(ym => T.trx[ym].filter(t => t.jenis === 'masuk' && t._tunda !== 'ditolak'));
const PINDAH_TAMPIL = 100;
function openPindah() {
  const p = state.pindah = { ke: '', dari: '', pilih: new Set(), tampil: PINDAH_TAMPIL };
  openFormModal({
    title: 'Atur pemasukan lama', saveLabel: 'Pindahkan',
    bodyHtml: `<div class="pindah-atas"><div><label class="form-label" for="pindahDari">Tampilkan</label><select class="form-select" id="pindahDari"></select></div>
      <div><label class="form-label" for="pindahKe">Pindahkan ke</label><select class="form-select" id="pindahKe" aria-describedby="pindahKe-err"></select></div><div class="field-error" id="pindahKe-err" role="alert"></div></div>
      <div class="pindah-pilih" id="pindahPilih" hidden><span id="pindahJumlah" role="status"></span><button type="button" class="link-btn border-0 bg-transparent" data-action="pindah-semua" id="pindahSemua"></button></div><div id="pindahIsi"></div>`,
    onSubmit: kirimPindah
  });
  const batal = $('formModalFoot').querySelector('[data-bs-dismiss]'); batal.textContent = 'Selesai';
  $('formModal').addEventListener('hidden.bs.modal', () => { batal.textContent = 'Batal'; $('formModalSave').disabled = false; if (state.pindah === p) state.pindah = null; }, { once: true });
  $('pindahDari').onchange = e => { Object.assign(p, { dari: e.target.value, pilih: new Set(), tampil: PINDAH_TAMPIL }); gambarPindah(); };
  $('pindahKe').onchange = e => { p.ke = e.target.value; galat('pindahKe', ''); tandaiPindah(); };
  $('pindahIsi').onchange = e => { const c = e.target; c.checked ? p.pilih.add(c.value) : p.pilih.delete(c.value); galat('pindahKe', ''); tandaiPindah(); };
  muatPindah();
}
/** Daftar transaksi bulan lama mungkin belum ada di memori. Ambil dulu, sekali saja. */
function muatPindah() {
  const p = state.pindah; if (!p) return;
  if (semuaTermuat()) return gambarPindah();
  isiPindahKe(); showLoading('pindahIsi', 'list', 6); $('formModalSave').disabled = true;
  const ym = Object.keys(T.ringkasan).sort();
  muatRentang(ym[0], ym[ym.length - 1]).then(() => { if (state.pindah === p) gambarPindah(); }, err => { if (state.pindah === p) handleLoadError('pindahIsi', err, muatPindah); });
}
function isiPindahKe() {
  const p = state.pindah, o = (v, t) => `<option value="${escapeHtml(v)}" ${p.ke === v ? 'selected' : ''}>${escapeHtml(t)}</option>`, siap = siapPakai();
  $('pindahKe').innerHTML = o('', 'Pilih kategori') + `<optgroup label="Kategori Anda">${T.kategori.filter(k => k.jenis === 'masuk' && k.status === 'aktif').map(k => o(k.idKategori, k.nama)).join('')}</optgroup>` + (siap.length ? `<optgroup label="Buat baru">${siap.map(s => o('siap:' + s.nama, '+ ' + s.nama)).join('')}</optgroup>` : '');
}
const barisPindah = () => { const p = state.pindah; return pemasukanSemua().filter(t => !p.dari || t.idKategori === p.dari); };
function gambarPindah() {
  const p = state.pindah, semua = pemasukanSemua(), n = {}; semua.forEach(t => { n[t.idKategori] = (n[t.idKategori] || 0) + 1; });
  const o = (v, t, j) => `<option value="${escapeHtml(v)}" ${p.dari === v ? 'selected' : ''}>${escapeHtml(t)} (${formatAngka(j)})</option>`;
  $('pindahDari').innerHTML = o('', 'Semua', semua.length) + Object.keys(n).concat(p.dari && !n[p.dari] ? p.dari : []).sort((a, b) => (n[b] || 0) - (n[a] || 0)).map(id => o(id, kat(id).nama, n[id] || 0)).join('');
  isiPindahKe();
  const rows = barisPindah(), el = $('pindahIsi'); el.removeAttribute('aria-busy');
  if (!rows.length) showState(el, 'empty', p.dari ? { illus: 'done', title: `Tidak ada lagi di ${kat(p.dari).nama}`, text: 'Semuanya sudah dipindahkan.' } : { illus: 'list', title: 'Belum ada pemasukan', text: 'Pemasukan yang sudah dicatat akan tampil di sini.' });
  else el.innerHTML = `<div class="list">${rows.slice(0, p.tampil).map(t => { const k = kat(t.idKategori); return `<label class="list-row is-clickable pindah-baris"><input type="checkbox" class="form-check-input" value="${escapeHtml(t.id)}" data-kat="${escapeHtml(t.idKategori)}">${ikonKat(k, 'sm')}<span class="grow"><span class="title d-block">${escapeHtml(k.nama)}</span><span class="sub"><span>${escapeHtml([tglPendek(t.tanggal), t.catatan].filter(Boolean).join(' · '))}</span></span></span>${nominalTrx(t)}</label>`; }).join('')}</div>
    ${rows.length > p.tampil ? `<div class="lanjut"><button type="button" class="btn btn-secondary ripple-host" data-action="pindah-lagi">Tampilkan ${Math.min(PINDAH_TAMPIL, rows.length - p.tampil)} lagi</button></div>` : ''}`;
  tandaiPindah();
}
/** Yang benar-benar akan pindah: dicentang, dan belum berada di kategori tujuan. */
const akanPindah = () => { const p = state.pindah; return barisPindah().filter(t => p.pilih.has(t.id) && t.idKategori !== p.ke); };
function tandaiPindah() {
  const p = state.pindah, n = akanPindah().length, bisa = barisPindah().filter(t => t.idKategori !== p.ke).length;
  $('pindahIsi').querySelectorAll('.pindah-baris input').forEach(c => { c.disabled = c.dataset.kat === p.ke; c.checked = !c.disabled && p.pilih.has(c.value); });
  $('pindahPilih').hidden = !bisa;
  $('pindahJumlah').textContent = n ? `${formatAngka(n)} dicentang` : 'Belum dicentang';
  $('pindahSemua').textContent = n && n === bisa ? 'Kosongkan' : `Centang semua (${formatAngka(bisa)})`;
  $('formModalSave').textContent = n ? `Pindahkan ${formatAngka(n)} pemasukan` : 'Pindahkan'; $('formModalSave').disabled = false;
}
function pindahSemua() {
  const p = state.pindah, bisa = barisPindah().filter(t => t.idKategori !== p.ke), penuh = akanPindah().length === bisa.length;
  p.pilih = new Set(penuh ? [] : bisa.map(t => t.id)); galat('pindahKe', ''); tandaiPindah();
}
/** Kembalikan daftar kategori asalnya, untuk Urungkan. Baris yang sudah dihapus dari perangkat lain dilewati. */
function pindahkan(daftar) {
  const ubah = daftar.map(d => ({ t: cariTrx(d.id), ke: d.idKategori })).filter(x => x.t && x.t.idKategori !== x.ke);
  if (ubah.length) Antre.sekaligus(() => ubah.forEach(({ t, ke }) => Antre.simpanTrx({ id: t.id, tanggal: t.tanggal, jenis: t.jenis, idKategori: ke, nominal: t.nominal, catatan: t.catatan }, t)));
  return ubah.map(({ t }) => ({ id: t.id, idKategori: t.idKategori }));
}
function kirimPindah() {
  const p = state.pindah; if (!p || !sesi) return;
  if (!semuaTermuat()) return muatPindah();                                   // ada data baru dari perangkat lain selagi jendela ini terbuka
  const rows = akanPindah();
  if (!galat('pindahKe', !p.pilih.size ? 'Centang dulu pemasukannya.' : !p.ke ? 'Pilih kategori tujuan.' : !rows.length ? 'Yang dicentang sudah ada di kategori itu.' : '')) return $(p.pilih.size ? 'pindahKe' : 'pindahSemua').focus();
  if (p.ke.startsWith('siap:')) p.ke = tambahSiap(p.ke.slice(5)) || '';
  if (!p.ke) return gambarPindah();
  const nama = kat(p.ke).nama, asal = pindahkan(rows.map(t => ({ id: t.id, idKategori: p.ke }))), jumlah = `${formatAngka(asal.length)} pemasukan`;
  p.pilih = new Set(); gambarPindah(); $('formModalBody').scrollTop = 0;
  // Server menolak pemindahan ke kategori yang disembunyikan, jadi Urungkan hanya ditawarkan bila semua asalnya masih aktif.
  const bisaUrung = asal.every(a => kat(a.idKategori).status === 'aktif');
  showToast(`Dipindahkan ke ${nama}`, jumlah, 'success', 7000, bisaUrung && { label: 'Urungkan', jalan: () => { if (!sesi) return; pindahkan(asal); if (state.pindah) gambarPindah(); showToast('Dikembalikan ke kategori semula', jumlah, 'success'); } });
}

// ════════════════════════════════════════════════════════
// BAGIAN 15: LAYAR PENGATURAN
// ════════════════════════════════════════════════════════
const isiAtur = () => ({ namaTampilan: $('aturNama').value.trim(), namaKeluarga: $('aturKeluarga').value.trim(), batasKuning: Number($('aturBatas').value), emailPeringatan: $('aturEmailAktif').checked, email: { ayah: $('aturEmailAyah').value.trim(), ibu: $('aturEmailIbu').value.trim() } });
const aturBerubah = () => !!state.atur && JSON.stringify(isiAtur()) !== state.atur;
function renderPengaturan() {
  const email = id => (T.pengguna.find(p => p.id === id) || {}).email || '';
  $('aturNama').value = sesi.pengguna.nama; $('aturKeluarga').value = T.pengaturan.namaKeluarga || ''; $('aturBatas').value = T.pengaturan.batasKuning; $('aturEmailAktif').checked = !!T.pengaturan.emailPeringatan;
  $('aturEmailAyah').value = email('ayah'); $('aturEmailIbu').value = email('ibu');
  ['aturNama', 'aturEmailAyah', 'aturEmailIbu'].forEach(i => galat(i, ''));
  $('cadanganInfo').textContent = T.pengaturan.cadangan ? `Cadangan otomatis terakhir ${tglPendek(T.pengaturan.cadangan)}, di Google Drive` : '';
  syncBatas(); state.atur = JSON.stringify(isiAtur()); syncActionBar();
}
function syncBatas() { const r = $('aturBatas'); $('aturBatasNilai').textContent = r.value + '%'; r.style.setProperty('--fill', (r.value - r.min) / (r.max - r.min) * 100 + '%'); }
function syncActionBar() { $('actionBar').classList.toggle('show', state.current === 'pengaturan' && aturBerubah()); }
function simpanAtur() {
  const d = isiAtur(), sah = e => !e || /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(e);
  const ok = [galat('aturNama', d.namaTampilan ? '' : 'Isi nama tampilan.'),
    galat('aturEmailAyah', !sah(d.email.ayah) ? 'Tulis email lengkap, misalnya nama@gmail.com.' : d.emailPeringatan && !d.email.ayah && !d.email.ibu ? 'Isi minimal satu email agar peringatan bisa dikirim.' : ''),
    galat('aturEmailIbu', sah(d.email.ibu) ? '' : 'Tulis email lengkap, misalnya nama@gmail.com.')];
  const i = ok.indexOf(false);
  if (i >= 0) return $(['aturNama', 'aturEmailAyah', 'aturEmailIbu'][i]).focus();
  state.atur = null; Antre.simpanAtur(d); renderPengaturan(); showToast('Pengaturan tersimpan', '', 'success');
}
function openGantiPin() {
  const isian = (id, label, ac) => `<div class="isian"><label class="form-label" for="${id}">${label}</label><div class="pin-wrap"><input class="form-control" type="password" id="${id}" inputmode="numeric" maxlength="6" autocomplete="${ac}" aria-describedby="${id}-err"><button class="icon-btn" type="button" data-action="lihat-pin" data-target="${id}" aria-label="Tampilkan ${label}" aria-pressed="false"><i class="bi bi-eye"></i></button></div><div class="field-error" id="${id}-err" role="alert"></div></div>`;
  openFormModal({ title: 'Ganti PIN', saveLabel: 'Simpan PIN', bodyHtml: isian('pinLama', 'PIN lama', 'current-password') + isian('pinBaru', 'PIN baru', 'new-password') + isian('pinUlang', 'Ulangi PIN baru', 'new-password'),
    onSubmit: async (form, btn, m) => {
      const lama = $('pinLama').value;
      if (!galat('pinLama', /^\d{6}$/.test(lama) ? '' : 'PIN terdiri dari 6 angka.')) return $('pinLama').focus();
      if (!periksaPinBaru('pinBaru', $('pinBaru').value, 'pinUlang', $('pinUlang').value, lama)) return;
      setBusy(btn, true, 'Menyimpan…');
      try { const r = await API.kirim('gantiPin', { pinLama: lama, pinBaru: $('pinBaru').value }); if (sesi) { sesi.token = r.data.token; sesi.habis = r.data.habis; Sesi.simpan(); Perangkat.simpan(sesi.pengguna.id, r.data.perangkat); } m.hide(); showToast('PIN diganti', 'Pakai PIN baru untuk masuk berikutnya.', 'success'); }
      catch (err) { galat('pinLama', err.message); $('pinLama').select(); } finally { setBusy(btn, false); }
    } });
}
/** Isian PIN hanya menerima angka, termasuk hasil tempel. */
function initPin() {
  document.addEventListener('input', e => { if (e.target.closest('.pin-wrap')) { const v = e.target.value.replace(/\D/g, '').slice(0, 6); if (v !== e.target.value) e.target.value = v; galat(e.target.id, ''); } });
}

// ════════════════════════════════════════════════════════
// BAGIAN 15B: PASANG APLIKASI (PWA) [REV 2026-12-28]
// ════════════════════════════════════════════════════════
let ajakanPasang = null;                                                      // diberikan Chrome dan Edge bila aplikasi siap dipasang
const sudahTerpasang = () => ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(m => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
const diApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ingat = { baca: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, tulis: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
function syncPasang() {
  const sembunyi = sudahTerpasang() || (!ajakanPasang && ingat.baca('jkkTerpasang') === '1');
  document.querySelectorAll('.js-pasang').forEach(el => { el.hidden = sembunyi; });
  $('pasangKartu').hidden = sembunyi || ingat.baca('jkkPasangTutup') === '1' || !(ajakanPasang || diApple());
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ajakanPasang = e; ingat.tulis('jkkTerpasang', null); syncPasang(); });
addEventListener('appinstalled', () => { ajakanPasang = null; ingat.tulis('jkkTerpasang', '1'); syncPasang(); showToast('JKK terpasang', 'Buka dari ikonnya di layar utama.', 'success', 5000); });
function tutupPasang() { ingat.tulis('jkkPasangTutup', '1'); syncPasang(); showToast('Ajakan ditutup', 'Tombolnya tetap ada di Pengaturan.', 'info'); }
async function pasang() {
  if (window.JKK_PAKSA_CONTOH) return showToast('Hanya di alamat situs', 'Pratinjau ini tidak bisa dipasang. Buka JKK dari alamat situs Anda.', 'info', 5000);
  if (ajakanPasang) { const a = ajakanPasang; ajakanPasang = null; try { a.prompt(); await a.userChoice; } catch (e) {} return syncPasang(); }
  const ua = navigator.userAgent, ikon = n => `<i class="bi bi-${n}" aria-hidden="true"></i>`;
  const langkah = diApple() ? ['Buka alamat ini di <b>Safari</b>.', `Ketuk tombol <b>Bagikan</b> ${ikon('box-arrow-up')}. Bila tidak terlihat, ketuk tiga titik ${ikon('three-dots')} lebih dulu.`, 'Pilih <b>Tambah ke Layar Utama</b> (Add to Home Screen), lalu ketuk <b>Tambah</b>.', 'Buka JKK dari ikonnya, lalu masuk sekali lagi dengan PIN Anda.']
    : /Android/.test(ua) ? ['Buka alamat ini di <b>Chrome</b>.', `Ketuk menu tiga titik ${ikon('three-dots-vertical')} di kanan atas.`, 'Pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.']
    : /Macintosh/.test(ua) && !/Chrome|Firefox/.test(ua) ? ['Di bilah menu Safari, buka <b>File</b>.', 'Pilih <b>Tambah ke Dock</b> (Add to Dock).']
    : ['Buka alamat ini di <b>Chrome</b> atau <b>Edge</b>.', 'Klik ikon pasang di ujung kanan kolom alamat.', `Bila ikonnya tidak ada, buka menu tiga titik ${ikon('three-dots-vertical')} lalu cari pilihan <b>Instal</b> JKK.`];
  openFormModal({ title: 'Pasang JKK', hideFooter: true, bodyHtml: `<ol class="langkah">${langkah.map(l => `<li><span>${l}</span></li>`).join('')}</ol>` });
}

// ════════════════════════════════════════════════════════
// BAGIAN 15C: TOMBOL KEMBALI DAN PAPAN KETIK [REV 2026-12-30]
// ════════════════════════════════════════════════════════
/**
 * S1: tombol Kembali menutup jendela yang terbuka dulu, lalu ke Beranda, baru keluar dari aplikasi.
 * Tiap lapis (layar selain Beranda, jendela yang terbuka) punya satu langkah di riwayat browser. n = langkah yang sedang terpasang.
 */
const Jejak = { n: 0, tunggu: false, mati: false, terbuka: new Set(), _t: 0 };
const lapisJejak = () => !sesi ? 0 : (state.current && state.current !== 'beranda' ? 1 : 0) + (Jejak.terbuka.size ? 1 : 0);
function syncJejak() {
  clearTimeout(Jejak._t);
  Jejak._t = setTimeout(() => {
    if (Jejak.mati || Jejak.tunggu) return;
    try {
      while (Jejak.n < lapisJejak()) { history.pushState({ jkk: Jejak.n + 1 }, ''); Jejak.n++; }
      if (Jejak.n > lapisJejak()) { Jejak.tunggu = true; history.go(lapisJejak() - Jejak.n); }
    } catch (e) { Jejak.mati = true; }                                         // misalnya pratinjau di dalam bingkai
  }, 40);
}
function initJejak() {
  if (window.self !== window.top) { Jejak.mati = true; return; }              // di dalam bingkai (pratinjau), riwayat milik halaman luar tidak disentuh
  try { history.replaceState(null, ''); history.scrollRestoration = 'manual'; } catch (e) { Jejak.mati = true; }     // manual: menutup jendela tidak boleh menggeser halaman
  document.addEventListener('show.bs.modal', e => { Jejak.terbuka.add(e.target.id); syncJejak(); });
  document.addEventListener('hidden.bs.modal', e => { Jejak.terbuka.delete(e.target.id); syncJejak(); });
  addEventListener('popstate', e => {
    Jejak.n = (e.state && e.state.jkk) || 0;
    if (Jejak.tunggu) { Jejak.tunggu = false; return syncJejak(); }
    if (lapisJejak() > Jejak.n) {
      const id = [...Jejak.terbuka].pop();
      if (id) { if (id === 'catatModal') simpanDraf(); Jejak.terbuka.delete(id); modal(id, false); }
      if (lapisJejak() > Jejak.n) navigateTo('beranda');
    }
    syncJejak();
  });
}
/** S6d: papan ketik HP menutupi bagian bawah layar. Jendela yang terbuka dipendekkan setinggi itu supaya tombol Simpan tetap terlihat. */
function initPapanKetik() {
  const v = window.visualViewport; if (!v || !coarse()) return;
  let tadi = 0;
  const atur = () => {
    const t = Math.round(innerHeight - v.height - v.offsetTop), papan = Math.abs(v.scale - 1) < .01 && t > 120 ? t : 0;
    if (papan === tadi) return; const buka = !tadi && papan; tadi = papan;
    document.documentElement.style.setProperty('--papan', papan + 'px');
    const f = document.activeElement; if (buka && f && f.closest('.modal.show')) f.scrollIntoView({ block: 'nearest' });
  };
  v.addEventListener('resize', atur); v.addEventListener('scroll', atur);
}

// ════════════════════════════════════════════════════════
// BAGIAN 16: PERISTIWA GLOBAL
// ════════════════════════════════════════════════════════
const ACTIONS = {
  'toggle-sidebar': toggleSidebar,
  'catat': () => openCatat(),
  'keluar': keluar, 'sinkron': bukaSinkron,
  'lihat-pin': el => { const i = $(el.dataset.target), buka = i.type === 'password'; i.type = buka ? 'text' : 'password'; el.setAttribute('aria-pressed', String(buka)); el.querySelector('i').className = 'bi ' + (buka ? 'bi-eye-slash' : 'bi-eye'); i.focus(); },
  'geser-bulan': el => gantiBulan(geserBulan(state.bulan, Number(el.dataset.n))),
  'pilih-bulan': pilihBulan,
  'tabel-grafik': el => { const id = el.dataset.target, g = grafikData[id]; if (!g) return; state.tabel[id] = !state.tabel[id]; delete grafikGerak[id]; renderGrafik(id, g.seri, g.pilih, g.opsi); },
  'lihat-anggaran': () => $('kartuAnggaran').scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'center' }),
  'buka-bulan': el => { haptic(6); gantiBulan(el.dataset.bulan); }, 'pasang': pasang, 'tutup-pasang': tutupPasang,
  'saring': bukaSaring, 'reset-saring': resetSaring, 'cari-semua': cariSemua, 'catat-lagi': el => catatLagi(el.dataset.id),
  'lebih-banyak': () => { state.tampil += 50; gambarLayar(); },
  'lihat-jenis': el => { setSaring({ jenis: el.dataset.jenis, idKategori: '', dicatatOleh: '', cari: '' }); navigateTo('riwayat'); },
  'lihat-kategori': el => { setSaring({ jenis: '', idKategori: el.dataset.id, dicatatOleh: '', cari: '' }); navigateTo('riwayat'); },
  'lihat-rekap': () => { setPeriode('bulanan'); navigateTo('rekap'); },
  'buka-trx': el => bukaTrx(el.dataset.id),
  'ubah-trx': el => { const t = cariTrx(el.dataset.id); if (t) openCatat(t); },
  'hapus-trx': el => hapusTrx(el.dataset.id),
  'unduh-pdf': el => unduh(el, 'pdf'), 'unduh-excel': el => unduh(el, 'excel'),
  'tambah-kategori': () => openKategoriForm(), 'ubah-kategori': el => openKategoriForm(el.dataset.id),
  'hapus-kategori': el => hapusKategori(el.dataset.id), 'aktifkan-kategori': el => aktifkanKategori(el.dataset.id),
  'tambah-siap': el => { if (tambahSiap(el.dataset.nama)) showToast('Kategori ditambahkan', el.dataset.nama, 'success'); },
  'pindah-pemasukan': openPindah, 'pindah-semua': pindahSemua, 'pindah-lagi': () => { state.pindah.tampil += PINDAH_TAMPIL; gambarPindah(); },
  'ganti-pin': openGantiPin, 'simpan-atur': simpanAtur, 'batal-atur': renderPengaturan
};
function setPeriode(p) { state.periode = p; const seg = $('periodeSeg'); selectSegment(seg, seg.querySelector(`[data-periode="${p}"]`)); }

document.addEventListener('click', e => {
  if (e.target.closest('.skip-link')) { e.preventDefault(); return $('mainContent').focus(); }
  const nav = e.target.closest('a[data-section], [data-section-link]');
  if (nav) { e.preventDefault(); navigateTo(nav.dataset.section || nav.dataset.sectionLink); return; }
  const act = e.target.closest('[data-action]');
  if (act && ACTIONS[act.dataset.action]) { if (act.tagName === 'A') e.preventDefault(); ACTIONS[act.dataset.action](act, e); return; }
  const seg = e.target.closest('.segmented button');
  if (!seg || seg.getAttribute('aria-pressed') === 'true') return;
  const box = seg.closest('.segmented');
  if (box.id === 'jenisSeg') { haptic(6); return setJenis(seg.dataset.jenis); }
  selectSegment(box, seg);
  if (box.id === 'berandaJenisSeg') setBeranda({ jenis: seg.dataset.jenis });
  if (box.id === 'berandaRentangSeg') setBeranda({ rentang: seg.dataset.rentang });
  if (box.id === 'periodeSeg') { state.periode = seg.dataset.periode; gambarLayar(); }
  if (box.id === 'rekapKatSeg') { state.rekapJenis = seg.dataset.jenis; gambarLayar(); }
  if (box.id === 'katSeg') tampilkanJenis(seg.dataset.jenis);
  if (box.id === 'katJenisSeg') $('katAnggaranIsi').hidden = seg.dataset.jenis !== 'keluar';
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('div[role="button"]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('js-theme-switch')) applyTheme(t.checked ? 'dark' : 'light');
  if (t.id === 'setText') { t.checked ? document.documentElement.setAttribute('data-text', 'lg') : document.documentElement.removeAttribute('data-text'); try { localStorage.setItem('textSize', t.checked ? 'lg' : ''); } catch (x) {} updateIndicators(); }
  if (t.dataset.saring) { setSaring({ [t.dataset.saring]: t.value }); gambarLayar(); }
  if (t.name === 'kategori') galatCatat('kategori', '');
  if (t.id === 'tanggal') galatCatat('tanggal', '');
});
const cariTunda = debounce(() => { if (!sesi) return; state.saring.cari = $('cariCatatan').value; state.tampil = 50; gambarLayar(); }, 90);
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'nominal') { formatNominal(t); galatCatat('nominal', ''); }
  if (t.id === 'katAnggaran') formatNominal(t);
  if (t.id === 'catatan') hitungCatatan();
  if (t.id === 'cariCatatan') cariTunda();
  if (t.id === 'aturBatas') syncBatas();
  if (t.closest('#aturForm')) syncActionBar();
});
$('loginForm').addEventListener('submit', kirimLogin);
$('pinAwalForm').addEventListener('submit', kirimPinAwal);
$('catatForm').addEventListener('submit', simpanCatat);
$('aturForm').addEventListener('submit', e => { e.preventDefault(); if (aturBerubah()) simpanAtur(); });
['pointerover', 'touchstart', 'focusin'].forEach(n => document.addEventListener(n, siapkanBulan, { passive: true }));
initGrafik();
initApp();
