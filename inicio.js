// A pessoa escolhe o tema, e a página mostra a tela de verdade do aplicativo.
(function () {
  var tela = document.getElementById('tela'), modos = document.querySelectorAll('[data-modo]');
  modos.forEach(function (b) {
    b.addEventListener('click', function () {
      tela.src = 'img/' + b.dataset.modo + '-red.webp';
      modos.forEach(function (o) { o.setAttribute('aria-pressed', o === b); });
    });
  });
  // no iPhone, o botão principal é o do iPhone
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
    var a = document.querySelector('[data-android]'), i = document.querySelector('[data-iphone]');
    i.classList.remove('vazado'); a.classList.add('vazado'); i.parentNode.insertBefore(i, a);
  }
})();
