// Aberto dentro de outro aplicativo instalado do mesmo endereço, o site herda a tela deitada dele.
(function () {
  var o = window.screen && screen.orientation, h = document.documentElement;
  if (!o || !o.lock) return;
  var deitada = function () { return /^landscape/.test(o.type); };
  var mostra = function () { h.style.visibility = ''; };
  // só pede quando está deitada: pedir de novo em pé fazia a tela virar mais vezes
  function emPe() {
    if (!deitada()) return mostra();
    try { var p = o.lock('portrait'); if (p && p.then) p.then(mostra, mostra); else mostra(); } catch (e) { mostra(); }
  }
  var dentroDeApp = window.matchMedia && (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches);
  if (dentroDeApp && deitada()) { h.style.visibility = 'hidden'; h.style.background = '#101010'; setTimeout(mostra, 900); }
  emPe();
  addEventListener('pageshow', emPe); addEventListener('click', emPe);
})();
