/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — consent.js · aviso de cookies (LGPD)
   · Até o visitante escolher, Google (Modo de consentimento v2) e
     Meta Pixel ficam em modo restrito: sem cookies de medição/anúncio.
   · "Aceitar" libera; "Só o essencial" mantém restrito.
   · A escolha fica guardada 6 meses; qualquer link [data-cookies]
     reabre o aviso ("Privacidade e cookies" no rodapé).
   O padrão "negado" é definido no <head>, antes das tags carregarem.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY = 'm3d_consent';
  var VALIDADE = 182 * 24 * 60 * 60 * 1000;

  function ler() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && v.t && Date.now() - v.t < VALIDADE) return v.c;
    } catch (e) { /* sem storage: pergunta de novo */ }
    return null;
  }
  function gravar(c) {
    try { localStorage.setItem(KEY, JSON.stringify({ c: c, t: Date.now() })); } catch (e) { /* noop */ }
  }

  function aplicar(c) {
    var ok = c === 'granted' ? 'granted' : 'denied';
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'update', {
      ad_storage: ok, ad_user_data: ok, ad_personalization: ok, analytics_storage: ok
    });
    if (typeof window.fbq === 'function') window.fbq('consent', ok === 'granted' ? 'grant' : 'revoke');
    window.dataLayer.push({ event: 'consentimento_atualizado', consentimento: ok });
  }

  var CSS = '' +
    '.ck{position:fixed;left:16px;bottom:16px;z-index:9999;max-width:420px;width:calc(100% - 32px);' +
    'background:rgba(31,27,51,.97);color:#fff;border:1px solid rgba(123,92,255,.38);border-radius:18px;' +
    'padding:18px 18px 16px;box-shadow:0 18px 60px rgba(0,0,0,.45);font:400 14px/1.5 Poppins,system-ui,sans-serif;' +
    'backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transform:translateY(16px);opacity:0;' +
    'transition:transform .45s cubic-bezier(.2,.7,.2,1),opacity .45s}' +
    '.ck.is-on{transform:none;opacity:1}' +
    '.ck__t{display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;margin:0 0 6px}' +
    '.ck__t svg{width:18px;height:18px;color:#FFC845;flex:none}' +
    '.ck p{margin:0 0 14px;color:#C9C5D6}' +
    '.ck a{color:#B9A7FF;text-decoration:underline;text-underline-offset:2px}' +
    '.ck__b{display:flex;gap:8px;flex-wrap:wrap}' +
    '.ck button{flex:1 1 auto;min-height:42px;border-radius:999px;padding:10px 16px;font:600 13px/1 Poppins,system-ui,sans-serif;' +
    'letter-spacing:.02em;cursor:pointer;transition:background .25s,border-color .25s,color .25s}' +
    '.ck__ok{background:#6C4CF0;border:1px solid #6C4CF0;color:#fff}.ck__ok:hover{background:#5E3FE8}' +
    '.ck__no{background:transparent;border:1px solid rgba(255,255,255,.2);color:#fff}.ck__no:hover{border-color:rgba(255,255,255,.45)}' +
    '.ck button:focus-visible{outline:2px solid #FFC845;outline-offset:2px}' +
    '@media (max-width:520px){.ck{left:12px;right:12px;bottom:12px;width:auto;max-width:none}}' +
    '@media (prefers-reduced-motion:reduce){.ck{transition:none}}';

  var box = null;
  function abrir() {
    if (box) { box.classList.add('is-on'); return; }
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    box = document.createElement('div');
    box.className = 'ck';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', 'Aviso de cookies');
    box.innerHTML =
      '<p class="ck__t"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/></svg>Cookies, só com a sua permissão</p>' +
      '<p>Usamos cookies para entender como o site é usado e melhorar os nossos anúncios. ' +
      'Nada de vender seus dados. <a href="/privacidade">Saiba mais</a>.</p>' +
      '<div class="ck__b"><button type="button" class="ck__no">Só o essencial</button>' +
      '<button type="button" class="ck__ok">Aceitar</button></div>';
    document.body.appendChild(box);
    box.querySelector('.ck__ok').addEventListener('click', function () { escolher('granted'); });
    box.querySelector('.ck__no').addEventListener('click', function () { escolher('denied'); });
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add('is-on'); }); });
  }
  function fechar() {
    if (!box) return;
    box.classList.remove('is-on');
    var b = box;
    setTimeout(function () { if (b && !b.classList.contains('is-on')) b.remove(); if (box === b) box = null; }, 450);
  }
  function escolher(c) { gravar(c); aplicar(c); fechar(); }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-cookies]');
    if (!a) return;
    e.preventDefault();
    abrir();
  });

  var atual = ler();
  if (atual) return;          /* já escolheu: o <head> aplicou a escolha */
  var start = function () { setTimeout(abrir, 900); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
