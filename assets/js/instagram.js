/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — instagram.js
   Seção "No Instagram": lê o feed JSON do Behold (config.instagramFeed)
   e monta a grade com fotos, carrosséis e Reels (tocam sem som quando
   aparecem na tela). Sem feed configurado, fica a grade estática
   com fotos das peças apontando para o perfil.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var CFG = window.MAGIC3D || {};
  var FEED = CFG.instagramFeed;
  var grid = document.getElementById('igGrid');
  if (!grid || !FEED) return;

  var CACHE = 'magic3d_ig_v1';
  var TTL = 5 * 60 * 1000;
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function esc(t) {
    return String(t || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) {
    if (n == null) return '';
    if (n >= 10000) return (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    if (n >= 1000) return (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return String(n);
  }
  function legenda(p) {
    var t = (p.prunedCaption || p.caption || '').replace(/\s+/g, ' ').trim();
    return t.length > 110 ? t.slice(0, 107).replace(/\s+\S*$/, '') + '…' : t;
  }
  function img(p) {
    var s = p.sizes || {};
    return {
      small: (s.small && s.small.mediaUrl) || p.thumbnailUrl || p.mediaUrl,
      medium: (s.medium && s.medium.mediaUrl) || (s.large && s.large.mediaUrl) || p.thumbnailUrl || p.mediaUrl,
      large: (s.large && s.large.mediaUrl) || (s.medium && s.medium.mediaUrl) || p.thumbnailUrl || p.mediaUrl
    };
  }

  var ICON = {
    reel: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 8.5h18M8 3l3 5.5M13.5 3l3 5.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M10 12v5l4.5-2.5z" fill="currentColor"/></svg>',
    carousel: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 16V6a3 3 0 0 1 3-3h10" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-8.6C1.2 8.3 3 4.8 6.4 4.5c2-.2 3.6 1 4.6 2.4 1-1.4 2.6-2.6 4.6-2.4 3.4.3 5.2 3.8 3.6 6.9C19 15.6 12 20 12 20z" fill="currentColor"/></svg>',
    comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="currentColor"/></svg>'
  };

  function render(data) {
    var posts = (data && data.posts) || [];
    if (!posts.length) return;

    /* perfil */
    var av = document.getElementById('igAvatar');
    if (av && data.profilePictureUrl) av.src = data.profilePictureUrl;
    var user = document.getElementById('igUser');
    if (user && data.username) user.textContent = '@' + data.username;
    var stats = document.getElementById('igStats');
    if (stats && data.followersCount != null) {
      stats.textContent = num(data.followersCount) + ' SEGUIDORES · ' + posts.length + ' POSTS RECENTES';
    }

    grid.innerHTML = posts.slice(0, 9).map(function (p, i) {
      var im = img(p);
      var video = p.mediaType === 'VIDEO' && p.mediaUrl;
      var tipo = p.mediaType === 'VIDEO' ? 'reel' : p.mediaType === 'CAROUSEL_ALBUM' ? 'carousel' : '';
      var alt = esc(p.altText || legenda(p) || 'Postagem da Magic 3D no Instagram');
      var data_ = p.timestamp ? new Date(p.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') : '';
      return '<li class="ig__item" style="--i:' + i + '">' +
        '<a class="ig__post' + (video ? ' has-video' : '') + '" href="' + esc(p.permalink) + '" target="_blank" rel="noopener" data-cursor="link">' +
          '<img src="' + esc(im.medium) + '" srcset="' + esc(im.small) + ' 400w, ' + esc(im.medium) + ' 700w, ' + esc(im.large) + ' 1000w" ' +
            'sizes="(max-width: 760px) 50vw, 30vw" alt="' + alt + '" loading="lazy" decoding="async">' +
          (video ? '<video muted loop playsinline preload="none" data-src="' + esc(p.mediaUrl) + '" aria-hidden="true"></video>' : '') +
          '<span class="ig__shade" aria-hidden="true"></span>' +
          (tipo ? '<span class="ig__badge" title="' + (tipo === 'reel' ? 'Reel' : 'Carrossel') + '">' + ICON[tipo] + '</span>' : '') +
          '<span class="ig__meta">' +
            (legenda(p) ? '<span class="ig__cap">' + esc(legenda(p)) + '</span>' : '') +
            '<span class="ig__nums mono">' +
              (p.likeCount != null ? '<span>' + ICON.heart + num(p.likeCount) + '</span>' : '') +
              (p.commentsCount != null ? '<span>' + ICON.comment + num(p.commentsCount) + '</span>' : '') +
              (data_ ? '<span class="ig__date">' + esc(data_) + '</span>' : '') +
            '</span>' +
          '</span>' +
        '</a></li>';
    }).join('');
    grid.classList.add('is-live');
    wireVideos();
  }

  /* Reels: carregam e tocam só quando aparecem; pausam fora da tela */
  function wireVideos() {
    if (REDUCED) return;
    var vids = grid.querySelectorAll('video[data-src]');
    if (!vids.length) return;
    var play = function (v) {
      if (!v.src) v.src = v.dataset.src;
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {});
      v.closest('.ig__post').classList.add('is-playing');
    };
    var pause = function (v) { v.pause(); };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { e.isIntersecting ? play(e.target) : pause(e.target); });
      }, { threshold: 0.6 });
      vids.forEach(function (v) { io.observe(v); });
    }
    vids.forEach(function (v) {
      v.addEventListener('error', function () { v.closest('.ig__post').classList.remove('is-playing'); v.remove(); });
    });
  }

  /* mostra na hora o que está guardado e sempre confere o feed:
     post novo no Instagram aparece sem precisar mexer no site */
  var cached = null;
  try {
    cached = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (cached && cached.url === FEED) render(cached.d); else cached = null;
  } catch (e) { cached = null; }
  if (cached && Date.now() - cached.t < TTL) return;

  fetch(FEED, { mode: 'cors', cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      var novo = JSON.stringify((d.posts || []).map(function (p) { return p.id; }));
      var antigo = cached ? JSON.stringify((cached.d.posts || []).map(function (p) { return p.id; })) : '';
      if (novo !== antigo) render(d);
      try { localStorage.setItem(CACHE, JSON.stringify({ url: FEED, t: Date.now(), d: d })); } catch (e) { /* noop */ }
    })
    .catch(function () { /* mantém o que já está na tela */ });
})();
