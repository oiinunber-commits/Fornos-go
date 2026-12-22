// A pessoa escolhe a cor e o tema, e a página mostra a tela de verdade do aplicativo naquela cor.
(function () {
  var tela = document.getElementById('tela'), cor = 'red', modo = 'dark';
  var bolas = document.querySelectorAll('[data-cor]'), modos = document.querySelectorAll('[data-modo]');
  function marca(lista, chave, valor) { lista.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset[chave] === valor); }); }
  function troca() {
    var src = 'img/' + modo + '-' + cor + '.webp', nova = new Image();
    nova.onload = function () { if (src === 'img/' + modo + '-' + cor + '.webp') tela.src = src; };
    nova.src = src; marca(bolas, 'cor', cor); marca(modos, 'modo', modo);
  }
  bolas.forEach(function (b) {
    b.style.setProperty('--b', b.dataset.hex);
    b.addEventListener('click', function () { cor = b.dataset.cor; document.documentElement.style.setProperty('--cor', b.dataset.hex); troca(); });
  });
  modos.forEach(function (b) { b.addEventListener('click', function () { modo = b.dataset.modo; troca(); }); });
  // no iPhone, o botão principal é o do iPhone
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
    var a = document.querySelector('[data-android]'), i = document.querySelector('[data-iphone]');
    i.classList.remove('vazado'); a.classList.add('vazado'); i.parentNode.insertBefore(i, a);
  }
})();
