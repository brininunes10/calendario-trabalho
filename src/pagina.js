// Animações das páginas de texto (privacidade.html), como na página de privacidade do Mealheiro:
// as secções entram ao deslizar (os cartões de dentro um a seguir ao outro) e uma barra no topo
// mostra quanto já se leu. Com "reduzir movimento" ou sem IntersectionObserver, tudo aparece logo.
(function () {
  var calma = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var revela = [].slice.call(document.querySelectorAll('.revela'));
  revela.forEach(function (sec) {
    sec.querySelectorAll('.nao li, .direitos li, .quem li, .no').forEach(function (x, i) { x.style.transitionDelay = (i * 70) + 'ms'; });
  });
  if ('IntersectionObserver' in window && !calma) {
    document.documentElement.classList.add('anima');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    revela.forEach(function (el) { io.observe(el); });
  } else {
    revela.forEach(function (el) { el.classList.add('visto'); });
  }
  var barra = document.getElementById('progresso');
  if (!barra) return;
  var pedido = 0;
  function medir() {
    pedido = 0;
    var max = document.documentElement.scrollHeight - innerHeight;
    barra.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0) + ')';
  }
  addEventListener('scroll', function () { if (!pedido) pedido = requestAnimationFrame(medir); }, { passive: true });
  addEventListener('resize', medir);
  medir();
})();
