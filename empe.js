// Aberto dentro de outro aplicativo instalado do mesmo endereço, o site herda a tela deitada dele.
(function () {
  function emPe() {
    try { var p = screen.orientation && screen.orientation.lock && screen.orientation.lock('portrait'); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  emPe();
  ['load', 'pageshow', 'visibilitychange', 'orientationchange', 'click'].forEach(function (n) { addEventListener(n, emPe); });
})();
