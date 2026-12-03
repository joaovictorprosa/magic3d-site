/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — config.js
   ⚠️  PONTO ÚNICO DE CONFIGURAÇÃO DO SITE
   Troque os dados abaixo e o site inteiro se atualiza
   (todos os botões, links e CTAs leem daqui).
   ══════════════════════════════════════════════════════════════ */
window.MAGIC3D = {
  /* WhatsApp — SOMENTE NÚMEROS, com código do país e DDD.
     Ex.: "5562999999999" (55 = Brasil, 62 = Goiás).
     ⚠️ SUBSTITUIR pelo número real antes de publicar. */
  whatsapp: '5562984215576',

  /* Mensagem que já vem escrita quando o cliente abre o WhatsApp */
  whatsappMessage: 'Olá, Magic 3D! Vim pelo site e gostaria de um orçamento de uma peça impressa em 3D. '
    + 'Posso te contar o que eu preciso? 😊',


  /* ───────────────────────────────────────────────────────────
     Aplicativo de gestão (Magic 3D Studio) — Next.js + Supabase
     O rastreio do cliente usa a MESMA base do app: RPC
     `pedido_por_codigo`. A chave abaixo é publishable (pública,
     protegida por RLS no Supabase) — a mesma que já vai no app.
     ─────────────────────────────────────────────────────────── */
  app: {
    url: 'https://app.magic3dimpressao.com.br',   /* app no subdomínio do domínio próprio */
    login: '/login',
    rastreio: '/acompanhar',
    supabaseUrl: 'https://oqiebvrvvxuenbvulfyy.supabase.co',
    supabaseKey: 'sb_publishable_Ds2KkDmuBlAkuF5uyOG29Q_b3q1ZXtn',
    /* função segura (só campos públicos) — criada por sql/pedido_publico.sql */
    rpc: 'pedido_publico_por_codigo',
    /* reserva: se a nova ainda não existir na base, usa a antiga do app */
    rpcFallback: 'pedido_por_codigo',
    /* etapas exatamente como o app usa (ordem importa) */
    statuses: ['Orçamento', 'Aguardando pagamento', 'Moldagem', 'Produção', 'Acabamento', 'Pagamento', 'Finalizado']
  },

  /* Mensagens específicas por seção (o CTA certo abre a conversa certa) */
  whatsappMessages: {
    geral: 'Olá, Magic 3D! Vim pelo site e gostaria de um orçamento de uma peça impressa em 3D. Posso te contar o que eu preciso? 😊',
    personalizado: 'Olá, Magic 3D! Tenho uma ideia de peça personalizada e queria conversar sobre o projeto. '
      + 'Posso te mandar a referência? 🪄',
    galeria: 'Olá, Magic 3D! Vi as peças no site e me interessei. Vocês conseguem fazer algo parecido pra mim?',
    nicho: 'Olá, Magic 3D! Quero um orçamento para uma peça de '
  },

  instagram: 'https://www.instagram.com/magic3dimp',
  instagramHandle: '@magic3dimp',
  /* Feed automático do Instagram (Behold.so → "JSON feed").
     Cole aqui a URL do feed, ex.: 'https://feeds.behold.so/AbCdEf123'.
     Vazio = a seção mostra fotos das peças com link para o perfil. */
  instagramFeed: 'https://feeds.behold.so/R6eYkbXEFBa0wCq5bht3',
  email: 'magic3dimpressao@gmail.com',
  cidade: 'Anápolis · GO',

  /* Cena 3D: ligar/desligar e calibrar */
  scene: {
    enabled: true,        // false = usa o fallback SVG/CSS
    maxPixelRatio: 2,     // teto de densidade de pixels (performance em mobile)
    particles: 620,       // partículas flutuantes na cena do processo
    autoRotate: 0.10      // velocidade da rotação final (rad/s)
  }
};

/* ───────────────────────────────────────────────────────────────
   Checagem: o WhatsApp precisa estar no formato 55 + DDD + número.
   ─────────────────────────────────────────────────────────────── */
(function () {
  var n = String(window.MAGIC3D.whatsapp || '').replace(/\D/g, '');
  if (n.length < 12 || n.indexOf('99999999') !== -1) {
    console.warn('%cMagic 3D%c → revise o WhatsApp em assets/js/config.js (atual: ' + n + ')',
      'background:#7B5CFF;color:#fff;padding:2px 6px;border-radius:2px', 'color:#9A96A8');
  }
})();

/* ───────────────────────────────────────────────────────────────
   Links do painel de gestão: qualquer elemento com [data-app]
   aponta para o app definido acima (trocar o endereço num só lugar).
   ─────────────────────────────────────────────────────────────── */
(function () {
  var app = (window.MAGIC3D || {}).app || {};
  var destino = String(app.url || '').replace(/\/$/, '') + (app.login || '/login');
  var aplica = function () {
    Array.prototype.forEach.call(document.querySelectorAll('[data-app]'), function (a) {
      a.href = destino;
      a.target = '_blank';
      a.rel = 'noopener';
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aplica);
  else aplica();
})();
