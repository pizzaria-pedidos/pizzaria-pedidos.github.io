// =====================================================================
//  🎄 Tema de Natal — só visual (não mexe em pedido, IDs, campos nem WhatsApp).
//  Para DESLIGAR depois do Natal: apague as 2 linhas marcadas com 🎄 no index.html.
//  Carregado no <head> (sem defer) para pôr a classe "natal" antes de a página aparecer.
// =====================================================================
(function () {
  document.documentElement.classList.add('natal');

  var ARVORE = '<svg class="natal-arvore" viewBox="0 0 80 100" aria-hidden="true"><polygon points="40,8 72,88 8,88" fill="#1f6b33"/><polygon points="40,8 62,62 18,62" fill="#2a8a44"/><polygon points="40,8 54,38 26,38" fill="#34a052"/><rect x="35" y="88" width="10" height="10" fill="#6b3b1c"/><circle cx="32" cy="50" r="4" fill="#ffd54a"/><circle cx="50" cy="66" r="4" fill="#e53935"/><circle cx="38" cy="78" r="4" fill="#42a5f5"/><circle cx="56" cy="80" r="3.5" fill="#fff"/><circle cx="46" cy="44" r="3" fill="#e53935"/><polygon points="40,0 43,8 51,8 45,13 47,21 40,16 33,21 35,13 29,8 37,8" fill="#ffd54a"/></svg>';
  var CORES = ['#ffd54a', '#e53935', '#43a047', '#ffffff', '#42a5f5'];
  var sel = function (s) { return document.querySelector(s); };

  /** fio de pisca-pisca no topo do elemento (não recebe toques: pointer-events none) */
  function luzes(alvo) {
    if (!alvo || alvo.querySelector(':scope > .natal-luzes')) return;
    var fio = document.createElement('div');
    fio.className = 'natal-luzes';
    fio.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 40; i++) {   // 40 lâmpadas = 1600 px; o que passar da tela fica escondido
      var s = document.createElement('span');
      s.style.left = (i * 40 + 14.5) + 'px';
      s.style.background = s.style.color = CORES[i % CORES.length];
      s.style.animationDelay = (i % 3) * 0.4 + 's';
      fio.appendChild(s);
    }
    if (getComputedStyle(alvo).position === 'static') alvo.style.position = 'relative';
    alvo.prepend(fio);
  }
  /** roda fn uma vez só por elemento */
  function uma(s, fn) { var el = sel(s); if (el && !el.dataset.natal) { el.dataset.natal = '1'; fn(el); } }

  function aplicar() {
    // 1. boas-vindas
    luzes(sel('#tela-boasvindas'));
    uma('#bv-nome-loja', function (el) { el.insertAdjacentHTML('afterend', '<div class="natal-selo">🎄 Feliz Natal e Boas Festas!</div>'); });
    uma('#tela-boasvindas .bv-msg', function (el) { el.textContent = 'Ho ho ho! ' + el.textContent; });
    uma('#form-id', function (el) { el.insertAdjacentHTML('beforeend', '<p class="natal-rodape">❄️ Pizzas especiais de Natal no cardápio</p>'); });

    // 2. cardápio
    uma('.topo-capa', function (el) {
      el.insertAdjacentHTML('beforeend', '<div class="natal-capa-txt">Feliz Natal! 🎄<small>Sua ceia com sabor de pizza</small></div>' + ARVORE);
      luzes(el);
    });
    var tit = sel('#destaques h2');
    if (tit && !/Natal/.test(tit.textContent)) tit.textContent = tit.textContent.replace('Destaques', 'Destaques de Natal');
    // o carrossel é redesenhado pelo cliente.js: põe a faixa de novo quando some
    var d1 = sel('#carrossel .destaque');
    if (d1 && !d1.querySelector('.natal-faixa')) d1.insertAdjacentHTML('afterbegin', '<span class="natal-faixa">Especial de Natal</span>');
    var ics = document.querySelectorAll('nav.abas button .ic');
    if (ics[0] && ics[0].textContent !== '🎄') ics[0].textContent = '🎄';
    if (ics[1] && ics[1].textContent !== '🎁') ics[1].textContent = '🎁';

    // 3. carrinho (o título ganha 🎅 pelo CSS, sem mudar o texto)
    uma('#tela-carrinho .tela-corpo', function (el) {
      el.insertAdjacentHTML('afterbegin', '<div class="natal-aviso"><span aria-hidden="true">🎁</span><div><b>Falta pouco para a sua ceia!</b><span>Confira os itens e finalize no WhatsApp.</span></div></div>');
    });
    luzes(sel('#tela-carrinho .tela-topo'));
  }

  function iniciar() {
    aplicar();
    // o cliente.js redesenha o carrossel: reaplica (com uma pausa curta para não repetir à toa)
    var pend = false;
    var obs = new MutationObserver(function () {
      if (pend) return;
      pend = true;
      requestAnimationFrame(function () { pend = false; aplicar(); });
    });
    ['#carrossel', '#destaques'].forEach(function (s) { var el = sel(s); if (el) obs.observe(el, { childList: true }); });
    neve();
  }

  // ---------- neve caindo de leve, atrás do conteúdo ----------
  function neve() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var c = document.createElement('canvas');
    c.id = 'natal-neve';
    c.setAttribute('aria-hidden', 'true');
    document.body.prepend(c);
    var ctx = c.getContext('2d');
    var escuro = matchMedia('(prefers-color-scheme: dark)');
    var W, H, flocos;
    function tam() {
      var r = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      c.width = W * r; c.height = H * r;
      ctx.setTransform(r, 0, 0, r, 0, 0);
      flocos = Array.from({ length: Math.round(Math.min(70, W / 6)) }, function () {
        return { x: Math.random() * W, y: Math.random() * H, r: Math.random() * 2.2 + 0.8, v: Math.random() * 0.5 + 0.25, o: Math.random() * 0.4 + 0.35 };
      });
    }
    addEventListener('resize', tam);
    tam();
    (function loop() {
      ctx.clearRect(0, 0, W, H);
      // no fundo claro (creme) a neve branca sumiria: usa um azul-acinzentado clarinho
      var cor = escuro.matches ? '255,255,255' : '160,186,214';
      for (var i = 0; i < flocos.length; i++) {
        var f = flocos[i];
        f.y += f.v; f.x += Math.sin(f.y / 40) * 0.3;
        if (f.y > H) { f.y = -4; f.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7);
        ctx.fillStyle = 'rgba(' + cor + ',' + f.o + ')'; ctx.fill();
      }
      requestAnimationFrame(loop);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
