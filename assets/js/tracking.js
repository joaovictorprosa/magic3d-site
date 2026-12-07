/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — tracking.js
   Área do cliente: consulta o pedido na MESMA base do app
   (Supabase · RPC pedido_por_codigo) e desenha a linha do tempo
   com os 7 estágios usados pelo Magic 3D Studio.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var CFG = window.MAGIC3D || {};
  var APP = CFG.app || {};
  var $ = function (s, c) { return (c || document).querySelector(s); };

  var form = $('#cliForm'), input = $('#codigo'), res = $('#cliResult');
  var loading = $('#cliLoading'), erro = $('#cliErro'), search = $('#cliSearch');
  if (!form || !input) return;

  var STATUSES = APP.statuses || ['Orçamento', 'Moldagem', 'Produção', 'Acabamento', 'Para entrega', 'Pagamento', 'Finalizado'];
  var appURL = (APP.url || '').replace(/\/$/, '');
  var rastreioURL = appURL + (APP.rastreio || '/acompanhar');

  /* ── links de WhatsApp desta página ── */
  var waLink = function (msg) {
    var num = String(CFG.whatsapp || '').replace(/\D/g, '');
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg || CFG.whatsappMessage || 'Olá, Magic 3D!');
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-whatsapp]'), function (a) {
    a.href = waLink(a.dataset.msg);
    a.target = '_blank';
    a.rel = 'noopener';
  });

  /* ── máscara do código: MG-XXXX ── */
  var limpa = function (v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14); };
  var formata = function (v) {
    v = limpa(v);
    if (v.indexOf('MG') !== 0 && /^[A-Z0-9]/.test(v)) v = 'MG-' + v.replace(/^-/, '');
    else if (v.indexOf('MG') === 0 && v.charAt(2) !== '-') v = 'MG-' + v.slice(2);
    return v.replace(/-+/g, '-');
  };
  input.addEventListener('input', function () {
    var p = input.selectionStart === input.value.length ? 'fim' : '';
    input.value = formata(input.value);
    input.classList.remove('is-erro');
    if (p === 'fim') input.setSelectionRange(input.value.length, input.value.length);
  });

  /* ── estados ── */
  var mostra = function (alvo) {
    [search, res, loading, erro].forEach(function (el) { if (el) el.hidden = (el !== alvo); });
  };
  var mostraErro = function (titulo, texto) {
    $('#cliErroTitulo').textContent = titulo;
    $('#cliErroTexto').textContent = texto;
    mostra(erro);
  };

  /* ── consulta no Supabase (mesma base do app) ──
     Tenta a função segura; se ela ainda não existir na base, usa a antiga. */
  var chamaRPC = function (nome, codigo) {
    var url = (APP.supabaseUrl || '') + '/rest/v1/rpc/' + nome;
    return fetch(url, {
      method: 'POST',
      headers: {
        'apikey': APP.supabaseKey,
        'Authorization': 'Bearer ' + APP.supabaseKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_codigo: codigo })
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (corpo) {
        if (r.ok) {
          var p = Array.isArray(corpo) ? corpo[0] : corpo;
          return p || null;
        }
        var falta = r.status === 404 || (corpo && /PGRST202|not find|does not exist|não existe/i.test(JSON.stringify(corpo)));
        var erro = new Error((corpo && (corpo.message || corpo.hint)) || ('HTTP ' + r.status));
        erro.status = r.status;
        erro.funcaoAusente = falta;
        throw erro;
      });
    });
  };

  /* Qual função respondeu — guardado na sessão para não repetir o teste
     (sem isso, cada consulta faria um 404 desnecessário na função nova). */
  var RPC_KEY = 'magic3d.rpc';
  var rpcBom = (function () {
    try { return sessionStorage.getItem(RPC_KEY) || null; } catch (e) { return null; }
  })();
  var marcaBom = function (nome) {
    rpcBom = nome;
    try { sessionStorage.setItem(RPC_KEY, nome); } catch (e) {}
  };

  var consulta = function (codigo) {
    /* já sabemos qual funciona: vai direto nela */
    if (rpcBom) return chamaRPC(rpcBom, codigo);

    var fila = [APP.rpc, APP.rpcFallback].filter(Boolean);
    var tenta = function () {
      if (!fila.length) throw new Error('nenhuma função de consulta disponível');
      var nome = fila.shift();
      return chamaRPC(nome, codigo).then(function (r) {
        marcaBom(nome);
        return r;
      }).catch(function (e) {
        if (e && e.funcaoAusente && fila.length) {
          if (window.console) console.info('[Magic 3D] função "' + nome + '" ainda não existe na base — usando a reserva.');
          return tenta();
        }
        throw e;
      });
    };
    return tenta();
  };

  /* ── formatação de valores ── */
  var brl = function (n) {
    return (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };
  var dataBR = function (v) {
    if (!v) return '—';
    var s = String(v);
    var d = new Date(s.length <= 10 ? s + 'T00:00:00' : s);
    return isNaN(d) ? '—' : d.toLocaleDateString('pt-BR');
  };

  /* ── desenha o pedido ── */
  var desenha = function (p) {
    var tpl = $('#tplPedido');
    var node = tpl.content.cloneNode(true);
    var q = function (sel) { return node.querySelector(sel); };

    /* controle interno da equipe: o cliente vê só "Pagamento" */
    if (p.status === 'Pagamento em atraso') p.status = 'Pagamento';
    if (p.status === 'Aguardando pagamento') p.status = 'Moldagem';
    var codigo = p.codigo || input.value;
    var idx = STATUSES.indexOf(p.status);
    var primeiro = (p.cliente || '').trim().split(/\s+/)[0];

    q('[data-codigo]').textContent = 'PEDIDO ' + codigo;
    q('[data-cliente]').textContent = primeiro ? 'Olá, ' + primeiro + '!' : 'Seu pedido';

    var desc = q('[data-descricao]');
    if (p.descricao) { desc.textContent = p.descricao; desc.hidden = false; }

    var badge = q('[data-statusBadge]');
    badge.textContent = (p.status || 'EM ANDAMENTO').toUpperCase();
    if (idx <= 0) badge.classList.add('is-iniciando');
    if (idx === -1 && p.status) {
      /* etapa fora da lista conhecida: mostra como observação, sem quebrar a linha do tempo */
      q('[data-descricao]').textContent = (p.descricao ? p.descricao + ' · ' : '') + 'Situação atual: ' + p.status;
      q('[data-descricao]').hidden = false;
    }

    /* linha do tempo com as etapas */
    var ol = q('[data-timeline]');
    STATUSES.forEach(function (nome, i) {
      var li = document.createElement('li');
      var done = idx > -1 && i < idx, now = i === idx;
      li.className = done ? 'is-done' : (now ? 'is-now' : '');
      li.innerHTML =
        '<span class="timeline__rail">' +
          '<span class="timeline__dot">' + (done ? '✓' : String(i + 1)) + '</span>' +
          (i < STATUSES.length - 1 ? '<span class="timeline__line"></span>' : '') +
        '</span>' +
        '<span class="timeline__body"><h3>' + nome + '</h3>' +
          (now ? '<p class="timeline__now">EM ANDAMENTO</p>' : '') +
        '</span>';
      ol.appendChild(li);
    });
    /* se o banco não tiver data de atualização, a linha some em vez de ficar vazia */
    var atual = q('[data-atualizado]');
    if (p.atualizado_em) {
      atual.textContent = 'ÚLTIMA ATUALIZAÇÃO · ' + new Date(p.atualizado_em).toLocaleString('pt-BR');
      atual.hidden = false;
    } else {
      atual.textContent = '';
      atual.hidden = true;
    }

    /* entrega */
    /* o app pode ter data (2026-10-02) ou texto livre ("2 semanas", "entrega") */
    var prazo = (p.prazo === null || p.prazo === undefined) ? '' : String(p.prazo).trim();
    var prazoTxt = 'A combinar no WhatsApp';
    if (prazo) {
      var comoData = dataBR(prazo);
      prazoTxt = (comoData === '—') ? prazo : 'Previsão: ' + comoData;
    }
    q('[data-prazo]').textContent = prazoTxt;
    var obs = q('[data-obs]');
    if (p.obs) { obs.textContent = p.obs; obs.hidden = false; }

    /* pagamento — mesma conta do app: total × (1 − desconto) + frete */
    var total = (Number(p.valor_total) || 0) * (1 - (Number(p.desconto) || 0)) + (Number(p.frete) || 0);
    var pago = Number(p.valor_pago) || 0;
    var falta = Math.max(0, total - pago);
    var st = pago <= 0 ? ['Aguardando pagamento', ''] : (total > 0 && pago >= total - 0.005 ? ['Pago', 'is-pago'] : ['Parcial', 'is-parcial']);
    var el = q('[data-pagamentoStatus]');
    el.textContent = st[0];
    if (st[1]) el.classList.add(st[1]);
    q('[data-total]').textContent = brl(total);
    q('[data-pago]').textContent = brl(pago);
    q('[data-restante]').textContent = brl(falta);
    if (falta <= 0.005) q('[data-restanteRow]').hidden = true;

    /* ações */
    var wa = q('[data-whatsapp]');
    wa.href = waLink('Olá, Magic 3D! Quero falar sobre o meu pedido ' + codigo + '.');
    wa.target = '_blank';
    wa.rel = 'noopener';
    q('[data-appAbrir]').href = rastreioURL + '/' + encodeURIComponent(codigo);

    res.innerHTML = '';
    res.appendChild(node);
    mostra(res);
    document.title = 'Pedido ' + codigo + ' · Magic 3D';
    res.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ── pedidos consultados neste aparelho (memória local, nada sai daqui) ── */
  var REC_KEY = 'magic3d.pedidos';
  var recentes = (function () {
    try { return JSON.parse(localStorage.getItem(REC_KEY) || '[]').slice(0, 5); } catch (e) { return []; }
  })();
  var guardaRecente = function (codigo) {
    recentes = [codigo].concat(recentes.filter(function (c) { return c !== codigo; })).slice(0, 5);
    try { localStorage.setItem(REC_KEY, JSON.stringify(recentes)); } catch (e) {}
    desenhaRecentes();
  };
  var desenhaRecentes = function () {
    var box = $('#cliRecentes'), lista = $('#cliRecentesLista');
    if (!box || !lista || !recentes.length) return;
    lista.innerHTML = '';
    recentes.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cliRecente';
      b.textContent = c;
      b.setAttribute('aria-label', 'Consultar o pedido ' + c);
      b.addEventListener('click', function () { input.value = c; buscar(c); });
      lista.appendChild(b);
    });
    box.hidden = false;
  };

  /* ── busca ── */
  var buscar = function (codigo) {
    codigo = limpa(codigo);
    if (codigo.replace(/-/g, '').length < 4) {
      input.classList.add('is-erro');
      input.focus();
      if (window.m3dTrack) window.m3dTrack('acompanhar_pedido', { resultado: 'codigo_invalido' });
      mostraErro('Código incompleto', 'O código tem o formato MG-XXXXX. Confere o que veio no WhatsApp?');
      return;
    }
    mostra(loading);
    if (history.replaceState) history.replaceState(null, '', '?codigo=' + encodeURIComponent(codigo));

    consulta(codigo).then(function (p) {
      if (!p) {
        if (window.m3dTrack) window.m3dTrack('acompanhar_pedido', { resultado: 'nao_encontrado' });
        mostraErro('Pedido não encontrado',
          'Não achamos nenhum pedido com o código ' + codigo + '. Confere se digitou certinho ou fala com a gente no WhatsApp — resolvemos rapidinho.');
        return;
      }
      guardaRecente(p.codigo || codigo);
      if (window.m3dTrack) window.m3dTrack('acompanhar_pedido', { resultado: 'encontrado', status_pedido: p.status === 'Pagamento em atraso' ? 'Pagamento' : p.status });
      desenha(p);
    }).catch(function (e) {
      if (window.m3dTrack) window.m3dTrack('acompanhar_pedido', { resultado: 'erro' });
      mostraErro('Não foi possível consultar agora',
        'Tivemos um problema de conexão. Tenta de novo em alguns instantes ou fala com a gente no WhatsApp.');
      if (window.console) console.warn('[Magic 3D] rastreio:', e.message);
    });
  };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (input.value.trim()) buscar(input.value);
  });
  $('#cliTentar').addEventListener('click', function () { if (input.value.trim()) buscar(input.value); else { mostra(search); input.focus(); } });

  /* ── link direto: acompanhar.html?codigo=MG-XXXX (ou #MG-XXXX) ── */
  var h = location.hash.replace(/^#/, '');
  var par = new URLSearchParams(location.search).get('codigo');
  var inicial = par || h;
  if (inicial) { input.value = formata(inicial); buscar(input.value); }
  else { input.focus(); }
  desenhaRecentes();
})();
