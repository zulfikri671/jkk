/* Dijalankan sebelum halaman digambar supaya tema dan sidebar tidak berkedip. */
(function () {
  var t = null, txt = null, pinned = null, h = document.documentElement;
  try { t = localStorage.getItem('theme'); txt = localStorage.getItem('textSize'); pinned = localStorage.getItem('sidebarPinned'); } catch (e) {}
  if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  h.setAttribute('data-theme', t); h.setAttribute('data-bs-theme', t);
  if (txt === 'lg') h.setAttribute('data-text', 'lg');
  if (pinned !== '0') h.classList.add('sidebar-pinned');
})();
