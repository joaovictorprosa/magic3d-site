/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — main.js (módulo)
   Liga a cena 3D ao scroll: SKETCH → MODELAGEM → FATIAMENTO →
   IMPRESSÃO → PRODUTO FINAL, além do viewport interativo.
   Se WebGL não estiver disponível, ativa o fallback SVG animado.
   ══════════════════════════════════════════════════════════════ */
import { createProcessScene, createViewer, webglSupported } from './scene.js?v=20261203b';

const CFG = window.MAGIC3D || {};
const SCENE = CFG.scene || {};
const $ = s => document.querySelector(s);
const $$ = s => Array.prototype.slice.call(document.querySelectorAll(s));
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasGSAP = typeof window.gsap !== 'undefined';
const hasST = hasGSAP && typeof window.ScrollTrigger !== 'undefined';

/* textos técnicos do HUD por etapa */
const HUD = [
  { state: 'SKETCH', meta: 'VETOR — TRAÇO 0.8MM' },
  { state: 'MODELAGEM', meta: 'MESH — GRADE 18×18' },
  { state: 'FATIAMENTO', meta: 'SLICER — CAMADA 0.16MM · INFILL 15%' },
  { state: 'IMPRESSÃO', meta: 'BICO 220°C · MESA 65°C · PLA' },
  { state: 'FINAL', meta: 'ACABAMENTO — APROVADO' }
];

/* ───────────────────────── PROCESSO ───────────────────────── */
function initProcess() {
  const canvas = $('#gl');
  const section = $('.process');
  if (!canvas || !section) return;

  const hudState = $('#hudState'), hudPct = $('#hudPct'), hudBar = $('#hudBar'), hudIcon = $('#hudIcon');
  /* ícone 3D de cada etapa do processo */
  const STAGE_ICONS = ['ideia', 'design', 'modelagem', 'bico', 'produto'];
  const hudMeta = $('#hudMeta'), hudLayer = $('#hudLayer');
  const steps = $$('.step');
  const canRender = SCENE.enabled !== false && !REDUCED && webglSupported();
  let scene = null;

  if (canRender) {
    try {
      scene = createProcessScene(canvas, {});
      const fb = $('#glFallback');
      if (fb) fb.hidden = true;                    // WebGL assumiu: esconde o fallback
      section.classList.remove('is-fallback');
      document.dispatchEvent(new Event('magic:scene-ready'));
    } catch (e) {
      scene = null;   // cai no fallback SVG se algo falhar no WebGL
    }
  }

  if (!scene) {
    /* ── fallback: SVG animado dirigido por scroll ── */
    section.classList.add('is-fallback');
    canvas.style.display = 'none';
    const holder = $('#glFallback');
    if (holder) {
      holder.hidden = false;
      const svg = holder.querySelector('svg');
      const shapes = (window.MAGIC_SPARK && window.MAGIC_SPARK.shapes) || [];
      if (svg && shapes.length) {
        const NS = 'http://www.w3.org/2000/svg';
        svg.innerHTML = '';
        shapes.forEach((pts, i) => {
          const p = document.createElementNS(NS, 'path');
          let d = 'M ' + pts[0][0] + ' ' + (-pts[0][1]);
          for (let k = 1; k < pts.length; k++) d += ' L ' + pts[k][0] + ' ' + (-pts[k][1]);
          p.setAttribute('d', d + ' Z');
          p.setAttribute('fill', 'currentColor');
          p.setAttribute('fill-rule', 'evenodd');
          p.setAttribute('class', 'fb-petal');
          p.dataset.i = i;
          svg.appendChild(p);
        });
      }
    }
  }

  if (scene && scene.layerInfo && hudLayer) {
    let lastTxt = '';
    const tick = () => {
      const li = scene.layerInfo();
      const txt = 'CAMADA ' + ('000' + li.layer).slice(-4) + ' / ' + ('000' + li.total).slice(-4);
      if (txt !== lastTxt) { hudLayer.textContent = txt; lastTxt = txt; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  let lastState = -1;
  function update(progress) {
    const p = Math.min(1, Math.max(0, progress));
    const idx = Math.min(4, Math.floor(p * 5));
    const local = p * 5 - idx;

    if (scene) {
      scene.setProgress(p);
    } else {
      const petals = $$('.fb-petal');
      petals.forEach(el => {
        const i = Number(el.dataset.i);
        const stagger = i * 0.12;
        const t = Math.min(1, Math.max(0, (p - 0.55 - stagger) / 0.3));
        el.style.opacity = String(idx === 0 ? 0.08 : 0.15 + t * 0.85);
      });
      const holder = $('#glFallback svg');
      if (holder) holder.style.transform = 'rotate(' + (p * 26) + 'deg) scale(' + (0.94 + idx * 0.02) + ')';
    }

    /* HUD */
    const h = HUD[idx];
    if (hudState) hudState.textContent = h.state;
    if (hudIcon && hudIcon.dataset.stage !== String(idx)) {
      hudIcon.dataset.stage = String(idx);
      hudIcon.src = 'assets/img/icons3d/' + STAGE_ICONS[idx] + '.svg';
    }
    if (hudMeta) hudMeta.textContent = h.meta;
    if (hudPct) hudPct.textContent = ('00' + (idx + 1)).slice(-3) + ' / 005';
    if (hudBar) hudBar.style.width = ((idx + local) / 5 * 100).toFixed(1) + '%';
    if (hudLayer) {
      if (scene && scene.layerInfo) {
        /* contador atualizado no loop abaixo (acompanha o bico suavizado) */
      } else {
        const layers = Math.round(Math.max(0, Math.min(1, (p - 0.6) / 0.2)) * 118);
        hudLayer.textContent = 'CAMADA ' + ('000' + layers).slice(-4);
      }
    }
    /* destaque da etapa ativa */
    if (idx !== lastState) {
      steps.forEach((s, i) => s.classList.toggle('is-active', i === idx));
      lastState = idx;
    }
  }

  if (hasST) {
    ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      scrub: true,
      onUpdate: self => update(self.progress),
      onRefresh: self => update(self.progress)
    });
    update(0);
  } else {
    /* sem GSAP: acompanha pelo scroll manual */
    const onScroll = () => {
      const r = section.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      update(total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
}

/* ─────────────────── VIEWPORT INTERATIVO ─────────────────── */
function initViewer() {
  const canvas = $('#glCustom');
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const canRender = SCENE.enabled !== false && webglSupported();

  if (!canRender) {
    wrap.classList.add('is-fallback');
    const img = document.createElement('img');
    img.src = 'assets/img/spark-violet.svg';
    img.alt = 'Símbolo Magic 3D';
    img.className = 'viewerFallback';
    wrap.appendChild(img);
    const hint = $('#customHint');
    if (hint) hint.textContent = 'SÍMBOLO DA MARCA';
    return;
  }

  /* cria só quando a seção se aproxima (economia de GPU) */
  let viewer = null;
  const make = () => {
    if (viewer) return;
    viewer = createViewer(canvas);
    const buttons = $$('.custom__variants .variant');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        if (!viewer) return;
        const kind = btn.dataset.variant;
        viewer.setVariant(kind);
        if (kind !== 'reset') {
          buttons.forEach(b => { if (b.dataset.variant !== 'reset') b.classList.toggle('is-on', b === btn); });
        }
      });
    });
    if (!viewer) {
      const hint = $('#customHint');
      if (hint) hint.textContent = 'ARRASTE PARA GIRAR';
    }
    if (REDUCED && viewer) viewer.dispose && null;
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) { make(); io.disconnect(); }
    }, { rootMargin: '300px' });
    io.observe(wrap);
  } else { make(); }

  const hint = $('#customHint');
  if (hint && window.matchMedia('(hover: none)').matches) hint.textContent = 'TOQUE E ARRASTE PARA GIRAR';
}

/* ─────────────────────────── boot ─────────────────────────── */
function boot() {
  initProcess();
  initViewer();
  if (hasST) {
    setTimeout(() => ScrollTrigger.refresh(), 400);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
