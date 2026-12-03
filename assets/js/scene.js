/* ══════════════════════════════════════════════════════════════
   MAGIC 3D — scene.js
   Narrativa 3D: da ideia à magia.
   Estados: SKETCH → MODELAGEM → FATIAMENTO → IMPRESSÃO → PRODUTO FINAL
   Geometria gerada em tempo real a partir dos paths do símbolo da marca
   (window.MAGIC_SPARK) — sem .glb externo, sem CDN.
   ══════════════════════════════════════════════════════════════ */
import * as THREE from '../../vendor/three.module.min.js';

const CFG = (window.MAGIC3D && window.MAGIC3D.scene) || {};

export const PALETTE = {
  bg: 0x14111f,
  panel: 0x191627,
  purple: 0x7b5cff,
  purpleLight: 0xb9a7ff,
  purpleDim: 0x5b41c8,
  yellow: 0xffc845,
  white: 0xffffff,
  mist: 0x9a96a8,
  grid: 0x2a2444
};

/* ───────────────────────── suporte ───────────────────────── */
export function webglSupported() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

export function isLowPower() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const coarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  return coarse || cores <= 4 || mem <= 4;
}

/* ───────────────────── geometria do símbolo ───────────────── */
function shapesFromBrand() {
  const src = (window.MAGIC_SPARK && window.MAGIC_SPARK.shapes) || [];
  const sorted = src.slice().sort((a, b) => {
    const area = p => Math.abs(p.reduce((acc, [x, y], i) => {
      const q = p[(i + 1) % p.length];
      return acc + (x * q[1] - q[0] * y);
    }, 0) / 2);
    return area(b) - area(a);
  });
  return sorted.map(pts => {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    return s;
  });
}

function buildGeometry(quality = 'main') {
  const shapes = shapesFromBrand();
  if (!shapes.length) return null;
  const bevel = quality === 'main';
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: 0.62,
    bevelEnabled: bevel,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 2
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/* material PBR de impressão FDM:
   · linhas de camada ao longo do eixo de impressão (Z local da peça)
   · revelação camada a camada (descarta o que ainda não foi impresso)
   · "tampa" da camada atual com o preenchimento (infill) cruzado a 45°
   · borda quente logo abaixo da camada que está saindo do bico */
function createPrintMaterial(opts = {}) {
  const range = opts.range || opts.yRange || new THREE.Vector2(-0.34, 0.34);
  const uniforms = {
    uReveal: { value: opts.revealStart === undefined ? 999 : opts.revealStart },
    uLayer: { value: opts.layerHeight || 1 / 40 },
    uBand: { value: opts.bandAmount === undefined ? 0.55 : opts.bandAmount },
    uHot: { value: 0 },
    uRange: { value: range },
    uLayerIdx: { value: 0 },
    uCap: { value: new THREE.Color(opts.capColor || 0x9d84ff) },
    uCamL: { value: new THREE.Vector3(0, 0, 10) },
    uCutZ: { value: 0 }
  };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.color || PALETTE.purple),
    roughness: opts.roughness === undefined ? 0.36 : opts.roughness,
    metalness: opts.metalness === undefined ? 0.16 : opts.metalness,
    transparent: opts.transparent !== false,
    opacity: opts.opacity === undefined ? 1 : opts.opacity,
    emissive: new THREE.Color(0x241a55),
    emissiveIntensity: opts.emissiveIntensity === undefined ? 0.5 : opts.emissiveIntensity,
    side: THREE.DoubleSide
  });
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uRange;\nvarying float vAxis;\nvarying vec3 vPL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAxis = (position.z - uRange.x) / max(uRange.y - uRange.x, 0.0001);\nvPL = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vAxis;
        varying vec3 vPL;
        uniform vec3 uCamL;
        uniform float uCutZ;
        uniform float uReveal;
        uniform float uLayer;
        uniform float uBand;
        uniform float uHot;
        uniform float uLayerIdx;
        uniform vec3 uCap;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uReveal < 900.0 && vAxis > uReveal) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bandRaw = fract(vAxis / uLayer);
        float bandLine = smoothstep(0.55, 1.0, bandRaw);
        diffuseColor.rgb *= mix(1.0, 0.64, bandLine * uBand);
        float rimEdge = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0))), 2.4);
        diffuseColor.rgb += vec3(0.09, 0.06, 0.20) * rimEdge * uBand;
        float capK = 0.0;
        float hatch = 0.0;
        if (uReveal < 900.0 && !gl_FrontFacing) {
          capK = 1.0;
          float dir = mod(uLayerIdx, 2.0) < 0.5 ? 1.0 : -1.0;
          /* projeta o pixel no plano de corte: a tampa fica plana e o infill coerente */
          vec3 rd = vPL - uCamL;
          float tt = (uCutZ - uCamL.z) / (abs(rd.z) > 1e-4 ? rd.z : 1e-4);
          vec2 q = (uCamL + rd * tt).xy;
          float s = fract((q.x + dir * q.y) * 13.0);
          hatch = 1.0 - smoothstep(0.07, 0.16, min(s, 1.0 - s));
          diffuseColor.rgb = uCap * (0.16 + 0.34 * hatch);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hot = (uReveal < 900.0) ? (1.0 - smoothstep(0.0, uLayer * 2.4, uReveal - vAxis)) : 0.0;
        totalEmissiveRadiance += vec3(1.0, 0.66, 0.26) * hot * uHot * 2.0 * (1.0 - capK);
        totalEmissiveRadiance += uCap * capK * (0.18 + 0.55 * hatch) + vec3(1.0, 0.62, 0.25) * capK * hatch * uHot * 0.35;`);
  };
  mat.customProgramCacheKey = () => 'magic-print-material-v4';
  return mat;
}

/* ambiente procedural (equirect gradient → PMREM) para reflexos premium */
function makeEnvironment(renderer) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.00, '#4A3E8C');
  g.addColorStop(0.40, '#262046');
  g.addColorStop(0.62, '#161327');
  g.addColorStop(1.00, '#0B0912');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  const blob = (x, y, r, color, a) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = a; ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };
  blob(120, 92, 160, '#B9A5FF', 0.95);
  blob(392, 118, 140, '#FFD27A', 0.55);
  blob(256, 34, 120, '#FFFFFF', 0.32);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return env;
}

/* ─────────────── partículas flutuantes ─────────────── */
function makeParticles(count, spread, color, size, opacity = 0.5) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread[0];
    pos[i * 3 + 1] = (Math.random() - 0.5) * spread[1];
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread[2];
    seed[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.userData.seed = seed;
  const mat = new THREE.PointsMaterial({
    color, size, sizeAttenuation: true, transparent: true,
    opacity, depthWrite: false, blending: THREE.AdditiveBlending
  });
  return new THREE.Points(geo, mat);
}

/* ─────────── fita (ribbon) ao longo de um contorno: o filamento depositado ─────────── */
function ribbonGeometry(pts, width) {
  const P = pts.concat([pts[0]]);
  const n = P.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i < n; i++) {
    const a = P[i === 0 ? n - 2 : i - 1];
    const c = P[i === n - 1 ? 1 : i + 1];
    const dx = c.x - a.x, dy = c.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * width / 2, ny = (dx / l) * width / 2;
    pos.push(P[i].x + nx, P[i].y + ny, 0, P[i].x - nx, P[i].y - ny, 0);
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.userData.segs = n - 1;
  return g;
}

/* textura da mesa PEI texturizada (preto grafite com pontilhado dourado) */
function bedTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(512, 470, 60, 512, 512, 720);
  g.addColorStop(0, '#2c2638');
  g.addColorStop(1, '#16131f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024;
    const a = Math.random() * 0.16;
    ctx.fillStyle = Math.random() < 0.55 ? `rgba(214,182,120,${a})` : `rgba(255,255,255,${a * 0.5})`;
    ctx.fillRect(x, y, 1.3, 1.3);
  }
  ctx.strokeStyle = 'rgba(185,167,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, 956, 956);
  ctx.setLineDash([6, 10]);
  ctx.strokeStyle = 'rgba(185,167,255,0.09)';
  for (let k = 1; k < 4; k++) {
    ctx.beginPath(); ctx.moveTo(34 + k * 239, 34); ctx.lineTo(34 + k * 239, 990); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, 34 + k * 239); ctx.lineTo(990, 34 + k * 239); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.font = '500 26px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(214,190,140,0.55)';
  ctx.fillText('MAGIC 3D · TEXTURED PEI', 60, 975);
  ctx.textAlign = 'right';
  ctx.fillText('256 × 256', 964, 975);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* cabeçote estilo Bambu A1: carenagem escura, faixa roxa, bloco aquecedor e bico de latão */
function makeToolhead() {
  const head = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xcfcadf, metalness: 0.85, roughness: 0.3 });
  const shell = new THREE.MeshStandardMaterial({ color: 0x221e33, metalness: 0.25, roughness: 0.55 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x7b5cff, emissive: 0x7b5cff, emissiveIntensity: 1.4, roughness: 0.4 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xe0ab4a, metalness: 0.9, roughness: 0.25, emissive: 0xff7a1a, emissiveIntensity: 0 });

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 18), brass);
  tip.rotation.x = Math.PI; tip.position.y = 0.035;
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 6), brass);
  hex.position.y = 0.09;
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.14), metal);
  block.position.y = 0.16;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.26), shell);
  body.position.y = 0.39;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.03, 0.265), accent);
  strip.position.y = 0.26;
  const fan = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 8, 24), metal);
  fan.position.set(0, 0.41, 0.132);
  const fanHub = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), accent);
  fanHub.position.set(0, 0.41, 0.133);
  head.add(tip, hex, block, body, strip, fan, fanHub);
  head.scale.setScalar(0.72);

  const light = new THREE.PointLight(0xffa24a, 0, 1.6, 2);
  light.position.y = 0.02;
  head.add(light);
  head.userData = { brass, light, fanHub };
  return head;
}

/* ══════════════════════════════════════════════════════════════
   CENA DO PROCESSO — sticky, dirigida por scroll
   SKETCH → MODELAGEM → FATIAMENTO → IMPRESSÃO → PRODUTO FINAL
   Na impressão a peça fica deitada na mesa, como de verdade:
   o bico percorre o contorno de cada camada e o preenchimento
   aparece por dentro, até a peça sair da mesa pronta.
   ══════════════════════════════════════════════════════════════ */
export function createProcessScene(canvas, opts = {}) {
  if (!canvas || !webglSupported()) return null;
  const lowPower = isLowPower();
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: !lowPower, alpha: true,
    powerPreference: 'high-performance', stencil: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.6 : (CFG.maxPixelRatio || 2)));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  scene.fog = new THREE.FogExp2(PALETTE.bg, 0.035);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.1, 6.2);

  /* stage (desloca para o lado do texto) → spin (giro em torno do eixo vertical)
     → tilt (deita a peça na mesa) → geometria */
  const stage = new THREE.Group();
  const spin = new THREE.Group();
  const tilt = new THREE.Group();
  scene.add(stage); stage.add(spin); spin.add(tilt);

  const geoMain = buildGeometry('main');
  const geoWire = buildGeometry('wire');
  if (!geoMain) return null;
  geoMain.computeBoundingBox();
  const bb = geoMain.boundingBox;
  const Y_MIN = bb.min.y, Y_MAX = bb.max.y, H = Y_MAX - Y_MIN;
  const Z_MIN = bb.min.z, Z_MAX = bb.max.z, D = Z_MAX - Z_MIN;
  const GROUND_Y = Y_MIN - 0.02;
  const BED_Y = -0.62;
  const N_LAYERS = lowPower ? 28 : 40;
  const LAYER = D / N_LAYERS;

  /* ── sólido ── */
  const matSolid = createPrintMaterial({
    color: PALETTE.purple, roughness: 0.34, metalness: 0.18,
    opacity: 1, revealStart: 999, bandAmount: 0.5, emissiveIntensity: 0.55,
    layerHeight: 1 / N_LAYERS, range: new THREE.Vector2(Z_MIN, Z_MAX), capColor: 0xa58cff
  });
  const solid = new THREE.Mesh(geoMain, matSolid);
  tilt.add(solid);

  /* ── modelagem: arestas limpas + malha leve ── */
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xe4dcff, transparent: true, opacity: 0, depthWrite: false });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geoWire, 18), edgeMat);
  const meshMat = new THREE.LineBasicMaterial({ color: PALETTE.purpleLight, transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.LineSegments(new THREE.WireframeGeometry(geoWire), meshMat);
  const vtxMat = new THREE.PointsMaterial({ color: PALETTE.yellow, size: 0.026, transparent: true, opacity: 0, depthWrite: false });
  const vtx = new THREE.Points(new THREE.EdgesGeometry(geoWire, 18), vtxMat);
  tilt.add(edges, mesh, vtx);

  /* ── sketch: contorno + halo + ponta luminosa ── */
  const shapePoints = shapesFromBrand().map(s => s.getPoints(1));
  const sketchGroup = new THREE.Group();
  const sketchSet = [];
  shapePoints.forEach(pts => {
    const v = [];
    pts.forEach(p => v.push(p.x, p.y, 0));
    v.push(pts[0].x, pts[0].y, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const core = new THREE.LineBasicMaterial({ color: 0xF2ECFF, transparent: true, opacity: 1, depthWrite: false });
    const glow = new THREE.LineBasicMaterial({ color: PALETTE.purple, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(g, core);
    const halo = new THREE.Line(g, glow);
    halo.scale.set(1.014, 1.014, 1);
    line.userData.maxCount = pts.length + 1;
    g.setDrawRange(0, 0);
    line.userData.glow = halo;
    sketchSet.push(line);
    sketchGroup.add(line, halo);
  });
  sketchGroup.position.z = Z_MAX + 0.01;
  tilt.add(sketchGroup);

  const pen = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
  );
  pen.add(new THREE.PointLight(0xc9b7ff, 3.4, 2.4, 2));
  tilt.add(pen);

  const handlePts = [];
  shapePoints.forEach(pts => {
    const step = Math.max(1, Math.floor(pts.length / 6));
    for (let i = 0; i < pts.length; i += step) handlePts.push(pts[i].x, pts[i].y, Z_MAX + 0.02);
  });
  const handleGeo = new THREE.BufferGeometry();
  handleGeo.setAttribute('position', new THREE.Float32BufferAttribute(handlePts, 3));
  const handles = new THREE.Points(handleGeo, new THREE.PointsMaterial({
    color: PALETTE.yellow, size: 0.034, transparent: true, opacity: 0, depthWrite: false
  }));
  tilt.add(handles);

  /* ── grade de modelagem (peça em pé) ── */
  const gridHelper = new THREE.GridHelper(9, 18, PALETTE.purpleDim, PALETTE.grid);
  gridHelper.position.y = GROUND_Y;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0;
  stage.add(gridHelper);

  /* ── mesa de impressão (gira junto com a peça) ── */
  const bed = new THREE.Group();
  const bedTop = new THREE.MeshStandardMaterial({ map: bedTexture(), roughness: 0.72, metalness: 0.32, transparent: true, opacity: 0 });
  const bedSide = new THREE.MeshStandardMaterial({ color: 0x1a1726, roughness: 0.5, metalness: 0.5, transparent: true, opacity: 0 });
  const BED_S = 2.75;
  const bedMesh = new THREE.Mesh(new THREE.BoxGeometry(BED_S, 0.07, BED_S), [bedSide, bedSide, bedTop, bedSide, bedSide, bedSide]);
  bedMesh.position.y = -0.035;
  const bedEdgeMat = new THREE.LineBasicMaterial({ color: PALETTE.purpleLight, transparent: true, opacity: 0, depthWrite: false });
  const bedEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BED_S, 0.07, BED_S)), bedEdgeMat);
  bedEdge.position.y = -0.035;
  bed.add(bedMesh, bedEdge);
  spin.add(bed);

  /* ── fatiamento: contornos por camada (cores do preview do fatiador) ── */
  const SLICES = lowPower ? 12 : 20;
  const sliceSet = [];
  const cLow = new THREE.Color(PALETTE.purpleDim), cHigh = new THREE.Color(PALETTE.yellow);
  for (let i = 0; i < SLICES; i++) {
    const k = i / (SLICES - 1);
    const v = [];
    shapePoints.forEach(pts => {
      for (let j = 0; j < pts.length; j++) {
        const a = pts[j], b = pts[(j + 1) % pts.length];
        v.push(a.x, a.y, 0, b.x, b.y, 0);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      color: cLow.clone().lerp(cHigh, k), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    l.userData.k = k;
    l.position.z = Z_MIN + k * D;
    tilt.add(l);
    sliceSet.push(l);
  }
  const scanMat = new THREE.MeshBasicMaterial({
    color: PALETTE.purpleLight, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(BED_S * 0.92, BED_S * 0.92), scanMat);
  tilt.add(scan);

  /* ── impressão: trilha de filamento recém depositado + bico ── */
  const paths = shapePoints.map(pts => {
    const P = pts.concat([pts[0]]);
    const cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    return { P, cum, len: cum[cum.length - 1] };
  });
  const TOTAL = paths.reduce((s, p) => s + p.len, 0);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const trails = shapePoints.map(pts => {
    const m = new THREE.Mesh(ribbonGeometry(pts, 0.03), trailMat);
    m.geometry.setDrawRange(0, 0);
    tilt.add(m);
    return m;
  });

  const hotCanvas = document.createElement('canvas');
  hotCanvas.width = hotCanvas.height = 128;
  const hc = hotCanvas.getContext('2d');
  const hg = hc.createRadialGradient(64, 64, 0, 64, 64, 64);
  hg.addColorStop(0, 'rgba(255,196,110,.95)');
  hg.addColorStop(0.35, 'rgba(255,150,60,.3)');
  hg.addColorStop(1, 'rgba(255,120,0,0)');
  hc.fillStyle = hg; hc.fillRect(0, 0, 128, 128);
  const spark = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.42),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hotCanvas), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  tilt.add(spark);

  const head = makeToolhead();
  head.visible = false;
  stage.add(head);
  const railMat = new THREE.MeshStandardMaterial({ color: 0x2a2540, metalness: 0.7, roughness: 0.35, transparent: true, opacity: 0 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.05, 0.07), railMat);
  const railLine = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.008, 0.072), new THREE.MeshBasicMaterial({ color: PALETTE.purple, transparent: true, opacity: 0 }));
  railLine.position.y = -0.026;
  rail.add(railLine);
  stage.add(rail);

  /* ── brilho do chão ── */
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 256;
  const gc = glowCanvas.getContext('2d');
  const rg = gc.createRadialGradient(128, 128, 0, 128, 128, 128);
  rg.addColorStop(0, 'rgba(123,92,255,.62)');
  rg.addColorStop(0.45, 'rgba(123,92,255,.2)');
  rg.addColorStop(1, 'rgba(123,92,255,0)');
  gc.fillStyle = rg; gc.fillRect(0, 0, 256, 256);
  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 7.5),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  stage.add(floorGlow);

  /* ── partículas ── */
  const pCount = Math.round((CFG.particles || 620) * (lowPower ? 0.45 : 1));
  const dustPurple = makeParticles(Math.round(pCount * 0.84), [11, 7.5, 7], PALETTE.purple, lowPower ? 0.05 : 0.036, 0.42);
  const dustYellow = makeParticles(Math.max(10, Math.round(pCount * 0.16)), [11, 7.5, 7], PALETTE.yellow, lowPower ? 0.06 : 0.044, 0.5);
  scene.add(dustPurple, dustYellow);

  /* ── luzes ── */
  scene.add(new THREE.AmbientLight(0x9d8cff, 0.34));
  const key = new THREE.DirectionalLight(0xc9b9ff, 2.7); key.position.set(-3.4, 3.2, 4.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc845, 1.8); rim.position.set(3.6, -1.1, -2.6); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x6d5bff, 1.15); fill.position.set(4.2, 2.4, 2.4); scene.add(fill);
  const top = new THREE.DirectionalLight(0xffffff, 1.2); top.position.set(0.5, 5, 1.5); scene.add(top);
  const front = new THREE.PointLight(0xffffff, 16, 16, 2); front.position.set(0.6, 1.0, 3.4); scene.add(front);

  /* ── enquadramento ── */
  let vw = 1, vh = 1, portrait = false, dist0 = 6;
  function fit() {
    const rect = canvas.getBoundingClientRect();
    vw = Math.max(1, rect.width); vh = Math.max(1, rect.height);
    renderer.setSize(vw, vh, false);
    const aspect = vw / vh;
    portrait = aspect < 0.95;
    camera.aspect = aspect;
    const targetH = portrait ? 3.4 : 3.0;
    const targetW = portrait ? 3.0 : 3.7;
    const dH = (targetH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dW = (targetW / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect);
    dist0 = Math.max(dH, dW) * 0.9;
    stage.userData.baseY = portrait ? (H * 0.42) : 0.02;
    camera.updateProjectionMatrix();
  }
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(canvas.parentElement || canvas);
  window.addEventListener('orientationchange', () => setTimeout(fit, 220));

  /* ── narrativa ── */
  const STATE = ['SKETCH', 'MODELAGEM', 'FATIAMENTO', 'IMPRESSÃO', 'FINAL'];
  let progress = 0, shown = 0;
  let pointer = { x: 0, y: 0 }, pointerSmooth = { x: 0, y: 0 };
  let visible = true, running = true, frame = 0;
  let stageX = 0, stageXTarget = 0, spinBase = 0, camFlat = 0, camFlatTarget = 0;
  let layerNow = 0, printing = false, curIdx = 0;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const phaseRange = p => {
    const seg = clamp(p, 0, 0.9999) * 5;
    const i = Math.floor(seg);
    return [i, seg - i];
  };
  const tmp = new THREE.Vector3();

  /* ponto do contorno a uma fração f (0..1) do caminho total do bico */
  function pathAt(f) {
    let d = clamp(f, 0, 1) * TOTAL;
    for (let s = 0; s < paths.length; s++) {
      const p = paths[s];
      if (d <= p.len || s === paths.length - 1) {
        let i = 1;
        while (i < p.cum.length - 1 && p.cum[i] < d) i++;
        const seg = p.cum[i] - p.cum[i - 1] || 1;
        const t = clamp((d - p.cum[i - 1]) / seg, 0, 1);
        return { s, i, x: mix(p.P[i - 1].x, p.P[i].x, t), y: mix(p.P[i - 1].y, p.P[i].y, t) };
      }
      d -= p.len;
    }
    return { s: 0, i: 0, x: 0, y: 0 };
  }

  function applyState(p) {
    const [idx, local] = phaseRange(p);
    curIdx = idx;
    const u = matSolid.userData.uniforms;

    let sketch = 0, edgeO = 0, meshO = 0, solidO = 0, gridO = 0, sliceO = 0, scanK = -1;
    let reveal = 999, hot = 0, band = 0.5, rot = 0, penO = 0, handlesO = 0;
    let flat = 0, bedO = 0, headO = 0, printP = -1, lift = 0;

    switch (idx) {
      case 0: /* SKETCH */
        sketch = 0.68 + 0.32 * smoothstep(0, 0.92, local);
        penO = 1; handlesO = 0.85;
        gridO = smoothstep(0.85, 1, local) * 0.2;
        stageXTarget = portrait ? 0 : 0.85;
        break;
      case 1: /* MODELAGEM — arestas, vértices e malha */
        sketch = 1 - smoothstep(0.5, 1, local);
        edgeO = smoothstep(0, 0.4, local);
        meshO = smoothstep(0.1, 0.5, local) * 0.16;
        solidO = smoothstep(0.25, 0.9, local) * 0.2;
        gridO = 0.95;
        handlesO = 0.55 * (1 - smoothstep(0.4, 0.9, local));
        rot = 0.06 + smoothstep(0, 1, local) * 0.32;
        stageXTarget = portrait ? 0 : -0.85;
        break;
      case 2: /* FATIAMENTO — deita na mesa e corta em camadas */
        flat = smoothstep(0.02, 0.45, local);
        bedO = smoothstep(0.08, 0.45, local);
        edgeO = 0.7 * (1 - smoothstep(0.25, 0.7, local));
        meshO = 0.12 * (1 - smoothstep(0.1, 0.5, local));
        solidO = mix(0.2, 0.14, smoothstep(0.3, 0.7, local));
        gridO = 0.95 * (1 - bedO);
        scanK = smoothstep(0.42, 0.97, local);
        sliceO = smoothstep(0.38, 0.55, local);
        band = 1.1;
        headO = smoothstep(0.9, 1, local);
        rot = mix(0.38, -0.5, flat);
        stageXTarget = portrait ? 0 : 0.85;
        break;
      case 3: /* IMPRESSÃO — camada por camada */
        flat = 1; bedO = 1; solidO = 1;
        printP = smoothstep(0.02, 0.95, local);
        sliceO = 0.45 * (1 - smoothstep(0, 0.12, local));
        scanK = 1.01;
        band = mix(1.1, 0.6, smoothstep(0.7, 1, local));
        hot = 1 - smoothstep(0.93, 1, local);
        headO = 1;
        rot = -0.5 + local * 0.45;
        stageXTarget = portrait ? 0 : -0.85;
        break;
      default: /* PRODUTO FINAL — sai da mesa e mostra o resultado */
        flat = 1 - smoothstep(0.08, 0.6, local);
        lift = Math.sin(smoothstep(0, 0.6, local) * Math.PI) * 0.45;
        bedO = 1 - smoothstep(0.05, 0.45, local);
        headO = 1 - smoothstep(0, 0.2, local);
        solidO = 1;
        band = mix(0.6, 0.22, smoothstep(0, 0.6, local));
        rot = mix(-0.05, 0.85, smoothstep(0, 1, local));
        stageXTarget = 0;
        break;
    }
    camFlatTarget = Math.max(flat, idx === 4 ? flat * 0.6 : 0);

    /* traço progressivo + ponta (sketch) */
    let penPt = null;
    sketchSet.forEach((l, i) => {
      const stagger = (i / Math.max(1, sketchSet.length)) * 0.12;
      const t = clamp((sketch - stagger) / (1 - stagger || 1), 0, 1);
      const count = Math.max(2, Math.floor(l.userData.maxCount * t));
      l.geometry.setDrawRange(0, count);
      const vis = clamp(t * 2, 0, 1) * (idx <= 1 ? 1 : 0);
      l.material.opacity = 0.95 * vis;
      if (l.userData.glow) l.userData.glow.material.opacity = 0.5 * vis;
      if (penO > 0 && t > 0.001 && t < 0.999) {
        const arr = l.geometry.attributes.position.array;
        const k = Math.max(0, (count - 1) * 3);
        penPt = new THREE.Vector3(arr[k], arr[k + 1], sketchGroup.position.z);
      }
    });
    if (penPt) { pen.position.copy(penPt); pen.material.opacity = 0.95; }
    else pen.material.opacity = 0;

    edgeMat.opacity = edgeO;
    meshMat.opacity = meshO;
    vtxMat.opacity = edgeO * (idx === 1 ? 0.9 : 0.4);
    handles.material.opacity = handlesO * 0.9;
    gridHelper.material.opacity = gridO;

    /* transformações: deitar na mesa / levantar no final */
    tilt.rotation.x = -flat * Math.PI / 2;
    tilt.position.y = mix(0, BED_Y - Z_MIN, flat) + lift;
    bed.position.y = BED_Y - (1 - bedO) * 0.5;
    bedTop.opacity = bedO; bedSide.opacity = bedO; bedEdgeMat.opacity = bedO * 0.35;
    bedMesh.visible = bedO > 0.01;
    floorGlow.position.y = mix(GROUND_Y, BED_Y - 0.08, bedO);
    floorGlow.material.opacity = (idx === 0 ? 0.22 : idx >= 3 ? 0.5 : 0.34) * (idx === 4 ? 0.85 : 1);
    spinBase = rot;

    /* fatias: preview do fatiador subindo com o plano de corte */
    sliceSet.forEach(l => {
      const k = l.userData.k;
      const on = scanK < 0 ? 0 : clamp((scanK - k) * 8, 0, 1);
      l.material.opacity = sliceO * on * (0.35 + 0.65 * k);
    });
    scan.position.z = Z_MIN + clamp(scanK, 0, 1) * D + 0.004;
    scanMat.opacity = idx === 2 && scanK > 0 && scanK < 1 ? 0.035 : 0;

    /* impressão camada a camada */
    printing = printP >= 0;
    if (printing) {
      const lf = printP * N_LAYERS;
      const layer = Math.min(N_LAYERS - 1, Math.floor(lf));
      const f = printP >= 1 ? 1 : lf - layer;
      layerNow = printP >= 1 ? N_LAYERS : layer + 1;
      reveal = printP >= 1 ? 999 : layer / N_LAYERS;
      u.uLayerIdx.value = layer;
      const at = pathAt(f);
      const zTrail = Z_MIN + (layer + 0.5) * LAYER;
      trails.forEach((m, s) => {
        const segs = m.geometry.userData.segs;
        const n = s < at.s ? segs : s === at.s ? at.i : 0;
        m.geometry.setDrawRange(0, n * 6);
        m.position.z = zTrail;
      });
      trailMat.opacity = printP >= 1 ? 0 : 0.95;
      spark.position.set(at.x, at.y, zTrail + 0.003);
      spark.material.opacity = hot * 0.9;
      head.userData.nozzle = { x: at.x, y: at.y, z: Z_MIN + (layer + 1) * LAYER };
    } else {
      layerNow = idx === 4 ? N_LAYERS : 0;
      trails.forEach(m => m.geometry.setDrawRange(0, 0));
      trailMat.opacity = 0;
      spark.material.opacity = 0;
      /* bico estacionado acima do canto da mesa */
      head.userData.nozzle = { x: 1.05, y: -1.05, z: Z_MAX + 0.9 };
    }
    head.userData.o = headO;
    head.userData.hot = hot;

    solid.visible = solidO > 0.005;
    matSolid.opacity = solidO;
    matSolid.transparent = solidO < 0.99;
    matSolid.depthWrite = solidO > 0.9;
    u.uReveal.value = reveal;
    u.uCutZ.value = Z_MIN + (reveal < 900 ? reveal : 1) * D;
    u.uHot.value = hot;
    u.uBand.value = band;
  }

  function placeHead() {
    const n = head.userData.nozzle;
    const o = head.userData.o || 0;
    head.visible = o > 0.01;
    rail.visible = head.visible;
    if (!head.visible || !n) return;
    stage.updateMatrixWorld(true);
    tmp.set(n.x, n.y, n.z);
    tilt.localToWorld(tmp);
    stage.worldToLocal(tmp);
    tmp.y += (1 - o) * 0.8;
    if (head.position.lengthSq() === 0) head.position.copy(tmp);
    head.position.lerp(tmp, printing ? 0.5 : 0.12);
    rail.position.set(0, head.position.y + 0.36, head.position.z);
    railMat.opacity = o * 0.95;
    rail.children[0].material.opacity = o * 0.8;
    head.traverse(c => { if (c.material && c.material !== head.userData.brass) { c.material.transparent = true; c.material.opacity = o; } });
    const hot = head.userData.hot || 0;
    head.userData.brass.emissiveIntensity = 0.2 + hot * 1.6;
    head.userData.light.intensity = hot * 4.5;
    head.userData.fanHub.rotation.z += 0.3;
  }

  function setProgress(p) {
    progress = clamp(p, 0, 1);
    return STATE[phaseRange(progress)[0]];
  }

  /* ── loop ── */
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    if (!running) return;
    frame++;
    if (!visible || document.hidden) return;

    /* suaviza o scroll: o bico desliza em vez de saltar */
    shown += (progress - shown) * 0.12;
    if (Math.abs(progress - shown) < 0.00005) shown = progress;
    applyState(shown);

    pointerSmooth.x += (pointer.x - pointerSmooth.x) * 0.055;
    pointerSmooth.y += (pointer.y - pointerSmooth.y) * 0.055;

    const idx = curIdx;
    const swayAmp = idx === 4 ? (CFG.sway || 0.5) : idx === 3 ? 0.08 : 0;
    const target = spinBase + Math.sin(clock.elapsedTime * 0.32) * swayAmp;
    spin.rotation.y += (target - spin.rotation.y) * 0.08;

    stageX += (stageXTarget - stageX) * 0.045;
    camFlat += (camFlatTarget - camFlat) * 0.07;
    stage.position.x = stageX;
    const baseY = stage.userData.baseY || 0;
    stage.position.y = baseY * (1 - camFlat * 0.5) + Math.sin(clock.elapsedTime * 0.75) * 0.03 * (1 - camFlat) + (idx >= 4 ? 0.05 : 0);
    stage.rotation.x = pointerSmooth.y * 0.05;
    stage.rotation.z = -pointerSmooth.x * 0.02;

    placeHead();

    /* câmera: frontal nas etapas digitais, de cima (3/4) na mesa de impressão */
    camera.position.x = pointerSmooth.x * 0.3;
    camera.position.y = mix(0.1, portrait ? 4.6 : 3.7, camFlat) - pointerSmooth.y * 0.2;
    camera.position.z = dist0 * mix(1, portrait ? 1.02 : 0.74, camFlat);
    camera.lookAt(stageX * 0.45, mix(baseY * 0.35, BED_Y + 0.05 + baseY * 0.4, camFlat), 0);
    camera.updateMatrixWorld();
    solid.updateMatrixWorld();
    matSolid.userData.uniforms.uCamL.value.copy(camera.position);
    solid.worldToLocal(matSolid.userData.uniforms.uCamL.value);

    [dustPurple, dustYellow].forEach((pts, k) => {
      const pos = pts.geometry.attributes.position;
      const seed = pts.geometry.userData.seed;
      const arr = pos.array;
      if (frame % 2 === 0 || k === 1) {
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] += Math.sin(clock.elapsedTime * 0.35 + seed[i / 3]) * 0.0018;
          arr[i] += Math.cos(clock.elapsedTime * 0.22 + seed[i / 3]) * 0.0014;
        }
        pos.needsUpdate = true;
      }
      pts.material.opacity = mix(0.2, 0.48, idx >= 3 ? 1 : 0.35);
      pts.rotation.y = clock.elapsedTime * 0.012;
    });

    renderer.render(scene, camera);
  });

  window.addEventListener('pointermove', e => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => { visible = entries[0].isIntersecting; }, { threshold: 0 })
      .observe(canvas.parentElement || canvas);
  }

  applyState(0);

  return {
    stateName: i => STATE[i],
    setProgress,
    layerInfo: () => ({ layer: layerNow, total: N_LAYERS }),
    resize: fit,
    setRunning: v => { running = v; },
    dispose() { ro.disconnect(); renderer.dispose(); }
  };
}

/* ══════════════════════════════════════════════════════════════
   VIEWPORT INTERATIVO (seção personalizados) — arraste para girar
   ══════════════════════════════════════════════════════════════ */
export function createViewer(canvas) {
  if (!canvas || !webglSupported()) return null;
  const lowPower = isLowPower();
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: !lowPower, alpha: true, powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.set(0, 0.15, 5.4);

  const group = new THREE.Group();
  scene.add(group);

  const geo = buildGeometry('main');
  const geoWire = buildGeometry('wire');
  if (!geo) return null;

  const body = new THREE.Mesh(geo, createPrintMaterial({
    color: PALETTE.purple, roughness: 0.3, metalness: 0.22,
    opacity: 1, transparent: false, bandAmount: 0.3, emissiveIntensity: 0.45
  }));
  group.add(body);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geoWire, 22),
    new THREE.LineBasicMaterial({ color: 0xcfc0ff, transparent: true, opacity: 0.22 })
  );
  edges.position.copy(body.position);
  group.add(edges);

  scene.add(new THREE.AmbientLight(0x9d8cff, 0.34));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-2.6, 2.6, 3.4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc845, 2.0); rim.position.set(3.2, -1.2, -2.2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x7b5cff, 1.2); fill.position.set(2.6, 2.2, 2.0); scene.add(fill);

  const grid = new THREE.GridHelper(8, 16, PALETTE.purpleDim, PALETTE.grid);
  grid.position.y = -1.5; grid.material.transparent = true; grid.material.opacity = 0.3;
  scene.add(grid);

  const dust = makeParticles(lowPower ? 90 : 220, [7, 5, 5], PALETTE.purple, 0.034, 0.4);
  scene.add(dust);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  let dragging = false, lastX = 0, lastY = 0, velX = 0, velY = 0;
  const rot = { x: -0.12, y: 0.5 };
  const cv = canvas;

  cv.addEventListener('pointerdown', e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    cv.setPointerCapture(e.pointerId);
    cv.parentElement.classList.add('is-drag');
  });
  cv.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    velX = dx * 0.006; velY = dy * 0.004;
    rot.y += velX; rot.x = clamp(rot.x + velY, -0.9, 0.9);
  });
  const stop = e => {
    dragging = false;
    try { cv.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    cv.parentElement.classList.remove('is-drag');
  };
  cv.addEventListener('pointerup', stop);
  cv.addEventListener('pointercancel', stop);
  cv.addEventListener('pointerleave', e => { if (dragging) stop(e); });

  function fit() {
    const r = cv.getBoundingClientRect();
    renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height);
    const dH = (3.2 / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dW = (3.2 / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    camera.position.z = Math.max(dH, dW) * 0.94;
    camera.updateProjectionMatrix();
  }
  fit();
  const ro = new ResizeObserver(fit); ro.observe(cv.parentElement || cv);

  let visible = false;
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    if (!visible || document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!dragging) {
      velX *= 0.94; velY *= 0.9;
      rot.y += velX + dt * 0.18;
      rot.x = clamp(rot.x + velY, -0.9, 0.9);
    }
    group.rotation.y += (rot.y - group.rotation.y) * 0.12;
    group.rotation.x += (rot.x - group.rotation.x) * 0.12;
    group.position.y = Math.sin(clock.elapsedTime * 0.9) * 0.05;
    dust.rotation.y = clock.elapsedTime * 0.03;
    renderer.render(scene, camera);
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.01 })
      .observe(cv.parentElement || cv);
  }

  /* ── variantes de acabamento (roxo · amarelo · peça fina) ── */
  const FLAT_GEO = buildGeometry('flat');
  const matYellow = createPrintMaterial({
    color: PALETTE.yellow, roughness: 0.36, metalness: 0.14,
    opacity: 1, transparent: false, bandAmount: 0.3, emissiveIntensity: 0.34
  });
  const matPurple = body.material;
  const matFlat = createPrintMaterial({
    color: PALETTE.purple, roughness: 0.26, metalness: 0.26,
    opacity: 1, transparent: false, bandAmount: 0.18, emissiveIntensity: 0.4
  });

  function setVariant(kind) {
    if (kind === 'reset') {
      rot.x = -0.12; rot.y = 0.5; velX = velY = 0;
      return 'reset';
    }
    if (kind === 'yellow') { body.material = matYellow; }
    else if (kind === 'purple') { body.material = matPurple; }
    else if (kind === 'flat') {
      body.material = matFlat;
      body.geometry = FLAT_GEO || body.geometry;
      edges.geometry = new THREE.EdgesGeometry(FLAT_GEO || geo, 22);
    }
    if (kind !== 'flat') {
      body.geometry = geo;
      edges.geometry = new THREE.EdgesGeometry(geoWire, 22);
    }
    return kind;
  }

  return { resize: fit, setVariant, dispose() { ro.disconnect(); renderer.dispose(); } };
}
