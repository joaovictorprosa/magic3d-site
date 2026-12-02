/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — motion.js
   Loader · smooth scroll (Lenis) · reveals · hero · tilt ·
   galeria horizontal · cursor · navegação · CTA flutuante
   (A cena 3D do processo vive em scene.js / main.js)
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var CFG = window.MAGIC3D || {};
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasGSAP = typeof window.gsap !== 'undefined';
  var hasST = hasGSAP && typeof window.ScrollTrigger !== 'undefined';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  if (!hasST) document.documentElement.classList.remove('js');
  if (hasST) gsap.registerPlugin(ScrollTrigger);
  if (hasGSAP) gsap.defaults({ ease: 'power3.out', duration: 0.9 });

  /* ───────────── 1. Links de contato (config.js → toda a página) ───────────── */
  var waURL = (function () {
    var num = String(CFG.whatsapp || '').replace(/\D/g, '');
    var msg = encodeURIComponent(CFG.whatsappMessage || 'Olá, Magic 3D!');
    return 'https://wa.me/' + num + '?text=' + msg;
  })();
  var waFor = function (msg) {
    var num = String(CFG.whatsapp || '').replace(/\D/g, '');
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg);
  };
  /* botões genéricos + botões com mensagem própria (peça/categoria específica) */
  $$('[data-whatsapp]').forEach(function (a) {
    a.href = a.dataset.msg ? waFor(a.dataset.msg) : waURL;
    a.target = '_blank';
    a.rel = 'noopener';
  });
  var y = $('#year'); if (y) y.textContent = String(new Date().getFullYear());

  /* ───────────── 2. Smooth scroll ───────────── */
  var lenis = null;
  if (typeof window.Lenis !== 'undefined' && !REDUCED) {
    lenis = new window.Lenis({
      duration: 1.05, lerp: 0.1, smoothWheel: true,
      wheelMultiplier: 1, touchMultiplier: 1.6, syncTouch: false
    });
    if (hasGSAP) {
      lenis.on('scroll', function () { if (hasST) ScrollTrigger.update(); });
      gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
      gsap.ticker.lagSmoothing(0);
    } else {
      var raf = function (t) { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
    window.MAGIC_LENIS = lenis;
  }
  function scrollToTarget(target) {
    var el = typeof target === 'string' ? $(target) : target;
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { offset: -10, duration: 1.15 });
    else el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute('href');
    if (!id || id === '#') return;
    e.preventDefault();
    closeMenu();
    scrollToTarget(id);
  });

  /* ───────────── 3. Loader ───────────── */
  var loader = $('#loader'), loaderBar = $('#loaderBar'), loaderPct = $('#loaderPct'), loaderHint = $('#loaderHint');
  var progress = 0, target = 0, loaderDone = false;
  var hints = ['CARREGANDO ESTÚDIO', 'PREPARANDO MESH', 'CALIBRANDO EXTRUSOR', 'AQUECENDO BICO 210°C', 'TUDO PRONTO'];
  function tickProgress() {
    if (loaderDone || !loaderBar) return;
    progress += (target - progress) * 0.08;
    if (target - progress < 0.4) progress = target;
    var p = Math.max(0, Math.min(100, Math.round(progress)));
    loaderBar.style.width = p + '%';
    if (loaderPct) loaderPct.textContent = ('00' + p).slice(-3) + '%';
    if (loaderHint) loaderHint.textContent = hints[Math.min(hints.length - 1, Math.floor(p / 25))];
    requestAnimationFrame(tickProgress);
  }
  requestAnimationFrame(tickProgress);

  var t0 = performance.now();
  var sceneReady = false;
  document.addEventListener('magic:scene-ready', function () { sceneReady = true; });
  function bump(v) { target = Math.max(target, v); }
  bump(12);
  setTimeout(function () { bump(38); }, 260);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { bump(72); });
  } else { bump(72); }
  /* não espera o evento `load` (que inclui o three.js de 655 KB):
     a primeira tela aparece com HTML + CSS + fontes */
  setTimeout(function () { bump(96); }, 420);
  setTimeout(function () { bump(100); }, 2200);   // trava de segurança
  // espera o conteúdo essencial + tempo mínimo de leitura do loader
  var waitReady = setInterval(function () {
    var minTime = REDUCED ? 0 : 1100;
    /* o 3D pode chegar depois (tem fallback SVG) — não segura o hero */
    var ready = target >= 96 || (sceneReady && target >= 72);
    if ((ready && performance.now() - t0 > minTime) || performance.now() - t0 > 2600) {
      clearInterval(waitReady);
      target = 100;
      setTimeout(function () { finishLoader(); }, REDUCED ? 0 : 260);
    }
  }, 120);

  function finishLoader() {
    if (loaderDone) return;
    loaderDone = true;
    if (loaderBar) loaderBar.style.width = '100%';
    if (loaderPct) loaderPct.textContent = '100%';
    document.body.classList.remove('is-loading');
    if (hasGSAP && loader && !REDUCED) {
      gsap.to(loader, {
        autoAlpha: 0, duration: 0.7, ease: 'power2.inOut', delay: 0.1,
        onComplete: function () { loader.classList.add('is-done'); loader.style.display = 'none'; }
      });
    } else if (loader) {
      loader.classList.add('is-done');
      loader.style.display = 'none';
    }
    document.dispatchEvent(new Event('magic:ready'));
    if (hasST) ScrollTrigger.refresh();
  }

  /* ───────────── 4. Hero ───────────── */
  function splitLetters(el) {
    var text = el.getAttribute('data-letters') || el.textContent;
    el.setAttribute('aria-label', text);
    el.textContent = '';
    var frag = document.createDocumentFragment();
    text.split('').forEach(function (ch) {
      var s = document.createElement('span');
      s.className = 'ltr';
      s.textContent = ch === ' ' ? '\u00A0' : ch;
      frag.appendChild(s);
    });
    el.appendChild(frag);
    return $$('.ltr', el);
  }
  var letterGroups = $$('[data-letters]').map(splitLetters);
  var heroTL = null;
  if (hasGSAP && !REDUCED) {
    gsap.set(letterGroups.flat(), { yPercent: 118, opacity: 0 });
    gsap.set('.hero__sparkFill', { opacity: 0, scale: 0.9, transformOrigin: '50% 50%' });
    gsap.set('.hero__sparkDraw', { strokeDashoffset: 1 });
  }
  function heroIntro() {
    if (!hasGSAP || REDUCED) {
      gsap && gsap.set('.reveal-up', { clearProps: 'all' });
      return;
    }
    heroTL = gsap.timeline({ defaults: { ease: 'power3.out' } });
    /* fromTo (e não .from): o CSS já começa em opacity 0, e .from() animaria de 0 para 0,
       deixando o texto do hero invisível para sempre */
    heroTL
      .to('.hero__sparkDraw', { strokeDashoffset: 0, duration: 2.1, ease: 'power1.inOut' }, 0)
      .to('.hero__sparkFill', { opacity: 1, scale: 1, duration: 1.4, ease: 'power2.out' }, 0.85)
      .fromTo('.hero .reveal-up', { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.09 }, 0.35)
      .to(letterGroups[0], { yPercent: 0, opacity: 1, duration: 0.95, stagger: 0.045 }, 0.45)
      .to(letterGroups[1], { yPercent: 0, opacity: 1, duration: 0.95, stagger: 0.045 }, 0.62)
      .to(letterGroups[2], { yPercent: 0, opacity: 1, duration: 0.95, stagger: 0.045 }, 0.79)
      .fromTo('.hero__facts > div', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.08 }, 1.15)
      .eventCallback('onComplete', function () {
        gsap.set('.hero .reveal-up', { y: 0, opacity: 1 });   // garante o estado final
      });
  }
  document.addEventListener('magic:ready', heroIntro);

  /* Rede de segurança: aconteça o que acontecer (GSAP ausente, erro na timeline,
     navegador sem WebGL), o texto do hero NÃO pode ficar invisível — é o CTA. */
  document.addEventListener('magic:ready', function () {
    setTimeout(function () {
      $$('.hero .reveal-up').forEach(function (el) {
        if (parseFloat(getComputedStyle(el).opacity) < 0.9) {
          el.style.opacity = 1;
          el.style.transform = 'none';
        }
      });
      $$('.hero__facts > div').forEach(function (el) { el.style.opacity = 1; el.style.transform = 'none'; });
    }, 3200);
  });

  /* partículas do hero (canvas 2D, barato) */
  (function heroParticles() {
    var cv = $('#heroParticles');
    if (!cv || REDUCED) return;
    var ctx = cv.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0, h = 0, parts = [], targets = [], formed = false, t = 0;

    function sampleShape() {
      // amostra pontos DENTRO do símbolo (usa Path2D + isPointInPath)
      var ptsArr = [];
      var d = (window.MAGIC_SPARK && window.MAGIC_SPARK.d) || '';
      if (!d || !window.Path2D) return ptsArr;
      var size = Math.min(w, h) * 0.62;
      var cx = w * 0.68, cy = h * 0.5;   // posição do símbolo no hero (desktop à direita)
      if (window.innerWidth < 1100) { cx = w * 0.5; cy = h * 0.32; }
      var sx = size / 2.1, sy = size / 2.1;
      var p2 = new Path2D(d);
      var off = document.createElement('canvas').getContext('2d');
      off.setTransform(sx, 0, 0, sy, cx, cy);
      var step = 3;
      for (var gx = -1.05; gx <= 1.05; gx += step / sx) {
        for (var gy = -1.05; gy <= 1.05; gy += step / sy) {
          if (off.isPointInPath(p2, gx, gy)) {
            ptsArr.push([cx + gx * sx, cy - gy * sy]);
          }
        }
      }
      return ptsArr;
    }

    function resize() {
      var r = cv.parentElement.getBoundingClientRect();
      w = r.width; h = r.height;
      cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targets = sampleShape();
      var n = Math.min(targets.length, window.innerWidth < 760 ? 340 : 900);
      parts = [];
      for (var i = 0; i < n; i++) {
        var tg = targets[(i * 7 + 3) % targets.length];
        parts.push({
          x: Math.random() * w, y: Math.random() * h,
          tx: tg[0], ty: tg[1],
          s: 0.5 + Math.random() * 1.5,
          a: 0.25 + Math.random() * 0.55,
          yl: Math.random() * 2 - 1,
          yellow: Math.random() < 0.13
        });
      }
    }

    function draw() {
      t += 0.006;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (formed) {
          p.x += (p.tx - p.x) * 0.055 + Math.sin(t * 1.3 + i) * 0.16;
          p.y += (p.ty - p.y) * 0.055 + Math.cos(t * 1.1 + i) * 0.16;
        } else {
          p.x += Math.sin(t * 0.9 + i * 0.7) * 0.28;
          p.y -= 0.22 + p.yl * 0.1;
          if (p.y < -8) { p.y = h + 8; p.x = Math.random() * w; }
        }
        ctx.beginPath();
        ctx.fillStyle = p.yellow ? 'rgba(255,200,69,' + p.a + ')' : 'rgba(123,92,255,' + p.a + ')';
        ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(draw);
    }
    resize();
    window.addEventListener('resize', function () { clearTimeout(window.__hpT); window.__hpT = setTimeout(resize, 180); });
    document.addEventListener('magic:ready', function () { setTimeout(function () { formed = true; }, 250); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) resize(); });
    draw();
  })();

  /* ───────────── 5. Navegação ───────────── */
  var nav = $('#nav'), burger = $('#burger'), menu = $('#menu'), lastY = window.scrollY;
  function onScrollNav() {
    var sy = window.scrollY;
    if (!nav) return;
    nav.classList.toggle('is-stuck', sy > 40);
    if (sy > 600 && sy > lastY + 6 && !(menu && menu.classList.contains('is-open'))) nav.classList.add('is-hidden');
    else if (sy < lastY - 6 || sy < 300) nav.classList.remove('is-hidden');
    lastY = sy;
    var fab = $('#fab');
    if (fab) fab.classList.toggle('is-on', sy > window.innerHeight * 0.85);
  }
  window.addEventListener('scroll', onScrollNav, { passive: true });
  onScrollNav();

  function closeMenu() {
    if (!menu || menu.hidden) return;
    menu.classList.remove('is-open');
    document.body.classList.remove('is-menu');
    if (burger) burger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('is-loading');
    if (lenis) lenis.start();
    setTimeout(function () { menu.hidden = true; }, 400);
  }
  if (burger && menu) {
    burger.addEventListener('click', function () {
      var open = burger.getAttribute('aria-expanded') === 'true';
      if (open) { closeMenu(); return; }
      menu.hidden = false;
      requestAnimationFrame(function () { menu.classList.add('is-open'); });
      burger.setAttribute('aria-expanded', 'true');
      document.body.classList.add('is-loading');
      document.body.classList.add('is-menu');   /* esconde o CTA flutuante */
      if (lenis) lenis.stop();
    });
  }
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });

  /* ───────────── 6. Reveals genéricos ───────────── */
  if (hasST && !REDUCED) {
    $$('.reveal-up').forEach(function (el) {
      if (el.closest('.hero')) return;   // o hero tem timeline própria
      gsap.to(el, {
        y: 0, opacity: 1, duration: 0.95, ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true }
      });
    });
  } else {
    $$('.reveal-up').forEach(function (el) { el.style.opacity = 1; el.style.transform = 'none'; });
  }

  /* ───────────── 7. Cards de nicho (tilt + glow) ───────────── */
  $$('[data-tilt]').forEach(function (card) {
    var rect = null;
    card.addEventListener('pointerenter', function () { rect = card.getBoundingClientRect(); });
    card.addEventListener('pointermove', function (e) {
      if (REDUCED) return;
      if (!rect) rect = card.getBoundingClientRect();
      var px = (e.clientX - rect.left) / rect.width - 0.5;
      var py = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty('--mx', ((px + 0.5) * 100) + '%');
      card.style.setProperty('--my', ((py + 0.5) * 100) + '%');
      if (hasGSAP) {
        gsap.to(card, {
          rotationY: px * 7, rotationX: -py * 7, y: -4,
          transformPerspective: 900, duration: 0.5, ease: 'power2.out'
        });
      }
    });
    card.addEventListener('pointerleave', function () {
      if (!hasGSAP) return;
      gsap.to(card, { rotationY: 0, rotationX: 0, y: 0, duration: 0.7, ease: 'power3.out' });
    });
  });

  /* ───────────── 8. Galeria (scroll horizontal) ───────────── */
  (function gallery() {
    var section = $('.gallery'), track = $('#galTrack'), bar = $('#galBar');
    if (!section || !track) return;
    var mobile = window.matchMedia('(max-width: 760px)').matches;

    if (mobile) {
      section.classList.add('is-native');
      track.addEventListener('scroll', function () {
        var max = track.scrollWidth - track.clientWidth;
        if (bar) bar.style.width = (max > 0 ? (track.scrollLeft / max) * 100 : 0) + '%';
      }, { passive: true });
      return;
    }
    if (!hasST || REDUCED) return;
    var getDist = function () {
      return Math.max(0, track.scrollWidth - window.innerWidth + 40);
    };
    /* o trilho anda ~1.8x mais rápido que o scroll: 12 peças sem arrastar a página por 10 telas */
    var getScrollDist = function () { return Math.max(400, getDist() * 0.42); };
    var tween = gsap.to(track, {
      x: function () { return -getDist(); },
      ease: 'none',
      scrollTrigger: {
        trigger: section, start: 'top top',
        end: function () { return '+=' + getScrollDist(); },
        scrub: 1, pin: $('.gallery__pin'), anticipatePin: 1, invalidateOnRefresh: true,
        onUpdate: function (self) { if (bar) bar.style.width = (self.progress * 100) + '%'; }
      }
    });
    return tween;
  })();

  /* ───────────── 8b. Filtros da galeria (8 categorias) ───────────── */
  /* ───────────── 8b. Lightbox da galeria (peça em tamanho real) ───────────── */
  (function lightbox() {
    var lb = $('#lb');
    if (!lb) return;
    var img = $('#lbImg'), cat = $('#lbCat'), nome = $('#lbNome'), pos = $('#lbPos');
    var prev = $('#lbPrev'), next = $('#lbNext'), close = $('#lbClose'), stage = $('#lbStage');
    var aberturas = $$('.shot__open');
    var pecas = $$('.shot');
    var atual = 0, aberto = false, ultimoFoco = null;

    function dados(i) {
      var fig = pecas[i];
      if (!fig) return null;
      var im = fig.querySelector('img');
      var t = fig.querySelector('figcaption .mono');
      var n = fig.querySelector('figcaption em');
      return {
        src: im ? (im.getAttribute('src') || '') : '',
        alt: im ? (im.getAttribute('alt') || '') : '',
        cat: t ? t.textContent.trim() : '',
        nome: n ? n.textContent.trim() : '',
      };
    }

    var atualizaMsg = function (d) {
      /* o CTA do lightbox vai para o WhatsApp com o nome da peça */
      var cta = $('.lb__cta', lb);
      if (cta && d) {
        cta.setAttribute('data-msg', 'Olá, Magic 3D! Gostei da peça «' + d.nome + '» que vi no site. Vocês fazem uma pra mim?');
        cta.href = 'https://wa.me/' + String(CFG.whatsapp || '').replace(/\D/g, '') +
          '?text=' + encodeURIComponent(cta.getAttribute('data-msg'));
      }
    };

    function mostra(i) {
      var n = pecas.length;
      atual = (i + n) % n;
      var d = dados(atual);
      if (!d) return;
      img.src = d.src;
      img.alt = d.alt;
      if (cat) cat.textContent = d.cat;
      if (nome) nome.textContent = d.nome;
      if (pos) pos.textContent = ('0' + (atual + 1)).slice(-2) + ' / ' + n;
      atualizaMsg(d);
    }
    function abre(i) {
      if (aberto) return;
      ultimoFoco = document.activeElement;
      aberto = true;
      mostra(i);
      lb.hidden = false;
      requestAnimationFrame(function () { lb.classList.add('is-on'); });
      document.body.classList.add('is-loading');
      if (lenis) lenis.stop();
      if (close) close.focus();
    }
    function fecha() {
      if (!aberto) return;
      aberto = false;
      lb.classList.remove('is-on');
      document.body.classList.remove('is-loading');
      if (lenis) lenis.start();
      setTimeout(function () { if (!aberto) { lb.hidden = true; img.removeAttribute('src'); } }, 280);
      if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
    }

    aberturas.forEach(function (b) {
      b.addEventListener('click', function () {
        var fig = b.closest('.shot');
        var i = pecas.indexOf(fig);
        abre(i < 0 ? 0 : i);
      });
    });
    if (prev) prev.addEventListener('click', function () { mostra(atual - 1); });
    if (next) next.addEventListener('click', function () { mostra(atual + 1); });
    if (close) close.addEventListener('click', fecha);
    /* clicar na foto (ou no fundo) fecha; no fundo, só fora da imagem */
    img.addEventListener('click', fecha);
    lb.addEventListener('click', function (e) { if (e.target === lb || e.target === stage) fecha(); });
    document.addEventListener('keydown', function (e) {
      if (!aberto) return;
      if (e.key === 'Escape') fecha();
      else if (e.key === 'ArrowLeft') mostra(atual - 1);
      else if (e.key === 'ArrowRight') mostra(atual + 1);
      else if (e.key === 'Tab') {   /* foco preso no diálogo */
        var focaveis = $$('.lb__nav, .lb__close, .lb__cta', lb).filter(function (el) { return el.offsetParent !== null; });
        if (!focaveis.length) return;
        var primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
      }
    });
    /* arrastar o trilho não deve abrir o lightbox por acidente */
    var xIni = null, yIni = null;
    document.addEventListener('pointerdown', function (e) {
      if (!(e.target.closest && e.target.closest('.shot__open'))) return;
      xIni = e.clientX; yIni = e.clientY;
    }, true);
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.shot__open');
      if (!b || xIni === null) return;
      var d = Math.abs(e.clientX - xIni) + Math.abs(e.clientY - yIni);
      xIni = null;
      if (d > 12) { e.preventDefault(); e.stopPropagation(); }   /* foi arrasto, não clique */
    }, true);
  })();

  /* ───────────── 9. "Por que a Magic" — palavra por palavra ───────────── */
  (function why() {
    var el = $('#whyText');
    if (!el) return;
    var html = el.innerHTML;
    // quebra em palavras preservando <em>
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var out = '';
    Array.prototype.forEach.call(tmp.childNodes, function (node) {
      var accent = node.nodeType === 1 && node.tagName === 'EM';
      var text = node.textContent || '';
      text.split(/(\s+)/).forEach(function (chunk) {
        if (!chunk) return;
        if (/^\s+$/.test(chunk)) { out += chunk; return; }
        out += '<span class="w' + (accent ? ' is-accent' : '') + '">' + chunk + '</span>';
      });
    });
    el.innerHTML = out;
    var words = $$('.w', el);
    if (hasST && !REDUCED) {
      gsap.fromTo(words, { opacity: 0.42, y: 10 }, {
        opacity: 1, y: 0, duration: 0.5, stagger: 0.035, ease: 'power2.out',
        scrollTrigger: { trigger: '.why', start: 'top 62%', end: 'bottom 78%', scrub: 0.6 }
      });
    }
  })();

  /* ───────────── 10. Cursor customizado ───────────── */
  (function cursor() {
    var c = $('#cursor');
    if (!c || window.matchMedia('(hover: none)').matches) return;
    var xTo, yTo, on = false;
    if (hasGSAP) {
      xTo = gsap.quickTo(c, 'x', { duration: 0.35, ease: 'power3.out' });
      yTo = gsap.quickTo(c, 'y', { duration: 0.35, ease: 'power3.out' });
    }
    window.addEventListener('pointermove', function (e) {
      if (!on) { on = true; c.classList.add('is-on'); }
      if (xTo) { xTo(e.clientX); yTo(e.clientY); }
      else { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }
    }, { passive: true });
    document.addEventListener('pointerover', function (e) {
      var t = e.target.closest && e.target.closest('a, button, [data-cursor], .card, .market');
      c.classList.toggle('is-link', !!t);
    });
  })();

  /* ───────────── 11. Parallax leve nos marketplaces ───────────── */
  if (hasST && !REDUCED) {
    $$('.market').forEach(function (m, i) {
      gsap.fromTo(m, { y: 26 + i * 8 }, {
        y: -10 - i * 6, ease: 'none',
        scrollTrigger: { trigger: '.delivery', start: 'top bottom', end: 'bottom top', scrub: true }
      });
    });
    /* rail lateral do processo */
    var railBar = $('#railBar');
    if (railBar) {
      gsap.to(railBar, {
        height: '100%', ease: 'none',
        scrollTrigger: { trigger: '.process', start: 'top top', end: 'bottom bottom', scrub: true }
      });
    }
  }

  /* expõe utilitários para o módulo 3D */
  window.MAGIC_UI = { scrollToTarget: scrollToTarget, reduced: REDUCED, hasGSAP: hasGSAP };
})();
