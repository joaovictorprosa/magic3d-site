/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — analytics.js
   Avisa o Google Tag Manager (dataLayer) quando algo importante
   acontece no site. O GTM transforma cada aviso num evento do GA4.

   Eventos (nome → parâmetros):
   · contato_whatsapp      link_local, contexto, peca_nome
   · clique_instagram      link_local, tipo (perfil | post)
   · clique_rede_social    link_local, rede_social
   · clique_marketplace    link_local, marketplace
   · clique_email          link_local
   · clique_mapa           link_local
   · clique_area_gestor    link_local
   · ver_peca              peca_nome, peca_categoria
   · personalizar_peca     variante
   · secao_visualizada     secao
   · acompanhar_pedido     resultado, status_pedido

   Meta Pixel: contato_whatsapp → Contact · ver_peca → ViewContent
              · pedido encontrado → AcompanharPedido (personalizado)
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  window.dataLayer = window.dataLayer || [];

  var CHAVES = ['link_local', 'link_url', 'link_text', 'contexto', 'tipo', 'rede_social', 'marketplace',
    'peca_nome', 'peca_categoria', 'variante', 'secao', 'resultado', 'status_pedido'];

  /* envia um evento limpo (zera os parâmetros do evento anterior) */
  function track(evento, params) {
    var msg = { event: evento };
    CHAVES.forEach(function (k) { msg[k] = undefined; });
    params = params || {};
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v !== undefined && v !== null && v !== '') msg[k] = String(v).slice(0, 100);
    });
    window.dataLayer.push(msg);
    meta(evento, msg);
  }

  /* eventos padrão do Meta Pixel (para anúncios no Instagram/Facebook) */
  function meta(evento, m) {
    if (typeof window.fbq !== 'function') return;
    if (evento === 'contato_whatsapp') {
      window.fbq('track', 'Contact', { content_name: m.peca_nome || m.contexto || 'whatsapp', content_category: m.link_local });
    } else if (evento === 'ver_peca') {
      window.fbq('track', 'ViewContent', { content_name: m.peca_nome, content_category: m.peca_categoria, content_type: 'product' });
    } else if (evento === 'acompanhar_pedido' && m.resultado === 'encontrado') {
      window.fbq('trackCustom', 'AcompanharPedido', { status_pedido: m.status_pedido });
    }
  }
  window.m3dTrack = track;

  function secaoDe(el) {
    var s = el.closest('section[id], header[id], footer, nav, dialog, [role="dialog"], .lb');
    if (!s) return 'pagina';
    if (s.classList.contains('lb')) return 'lightbox';
    if (s.id) return s.id;
    return s.tagName.toLowerCase();
  }
  function textoDe(a) {
    return (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /* contexto da conversa no WhatsApp: categoria, peça ou assunto */
  function contextoWhats(url) {
    var t = '';
    try { t = decodeURIComponent((url.split('text=')[1] || '').replace(/\+/g, ' ')); } catch (e) { t = ''; }
    var m = t.match(/peça de ([^.?!]+)/i);
    if (m) return { contexto: 'nicho: ' + m[1].trim().toLowerCase() };
    m = t.match(/peça «([^»]+)»/);
    if (m) return { contexto: 'peça da galeria', peca_nome: m[1] };
    m = t.match(/meu pedido (MG-[A-Z0-9]+)/i);
    if (m) return { contexto: 'pedido' };
    if (/entrega/i.test(t)) return { contexto: 'entrega' };
    if (/orçamento/i.test(t)) return { contexto: 'orçamento' };
    return { contexto: 'geral' };
  }

  /* ── cliques em links ── */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.href || '';
    var base = { link_local: secaoDe(a), link_url: href.split('?')[0], link_text: textoDe(a) };
    var host = '';
    try { host = new URL(href, location.href).hostname.replace(/^www\./, ''); } catch (err) { return; }

    if (/(^|\.)wa\.me$|whatsapp\.com$/.test(host)) {
      var c = contextoWhats(href);
      base.contexto = c.contexto;
      if (c.peca_nome) base.peca_nome = c.peca_nome;
      return track('contato_whatsapp', base);
    }
    if (/instagram\.com$/.test(host)) {
      base.tipo = /\/(p|reel|tv)\//.test(href) ? 'post' : 'perfil';
      return track('clique_instagram', base);
    }
    var rede = /tiktok\.com$/.test(host) ? 'tiktok' : /facebook\.com$|fb\.com$/.test(host) ? 'facebook'
      : /youtube\.com$|youtu\.be$/.test(host) ? 'youtube' : /pinterest\./.test(host) ? 'pinterest' : '';
    if (rede) { base.rede_social = rede; return track('clique_rede_social', base); }
    var mkt = /shopee\./.test(host) ? 'shopee' : /mercadoli[vb]re\.|mercadolivre\./.test(host) ? 'mercado livre'
      : /elo7\./.test(host) ? 'elo7' : /amazon\./.test(host) ? 'amazon' : '';
    if (mkt) { base.marketplace = mkt; return track('clique_marketplace', base); }
    if (href.indexOf('mailto:') === 0) return track('clique_email', base);
    if (/google\.[a-z.]+$/.test(host) && /\/maps/.test(href)) return track('clique_mapa', base);
    if (/^app\.magic3dimpressao\.com\.br$/.test(host)) return track('clique_area_gestor', base);
  }, true);

  /* ── galeria: abrir uma peça (lightbox) ── */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.shot__open');
    if (!b) return;
    var fig = b.closest('.shot');
    var n = fig && fig.querySelector('figcaption em');
    var t = fig && fig.querySelector('figcaption .mono');
    track('ver_peca', {
      peca_nome: n ? n.textContent.trim() : '',
      peca_categoria: t ? t.textContent.trim().toLowerCase() : ''
    });
  }, true);

  /* ── personalizados: variantes do visualizador 3D ── */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.custom__variants .variant');
    if (!b) return;
    track('personalizar_peca', { variante: b.dataset.variant || textoDe(b) });
  }, true);

  /* ── seções vistas (uma vez cada): conta quando a seção cruza o meio
     da tela — funciona também para seções muito altas (processo, galeria) ── */
  function observaSecoes() {
    if (!('IntersectionObserver' in window)) return;
    var vistas = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var id = en.target.id;
        if (en.isIntersecting && !vistas[id]) {
          vistas[id] = true;
          track('secao_visualizada', { secao: id });
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0, rootMargin: '-45% 0px -45% 0px' });
    document.querySelectorAll('main section[id], body > section[id]').forEach(function (s) {
      if (/^cli/.test(s.id)) return;   /* estados internos da página de acompanhamento */
      io.observe(s);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observaSecoes);
  else observaSecoes();
})();
