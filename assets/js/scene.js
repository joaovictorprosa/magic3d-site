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

/* material PBR com camadas de impressão, revelação por altura e linha quente */
function createPrintMaterial(opts = {}) {
  const uniforms = {
    uReveal: { value: opts.revealStart === undefined ? 999 : opts.revealStart },
    uLayer: { value: opts.layerHeight || 0.018 },
    uBand: { value: opts.bandAmount === undefined ? 0.55 : opts.bandAmount },
    uHot: { value: 0 },
    uYRange: { value: opts.yRange || new THREE.Vector2(-1.05, 1.05) }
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
      .replace('#include <common>', '#include <common>\nuniform vec2 uYRange;\nvarying float vLocalY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = (position.y - uYRange.x) / max(uYRange.y - uYRange.x, 0.0001);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLocalY;
        uniform float uReveal;
        uniform float uLayer;
        uniform float uBand;
        uniform float uHot;
        uniform vec2 uYRange;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uReveal < 900.0 && vLocalY > uReveal) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bandRaw = fract(vLocalY / uLayer);
        float bandLine = smoothstep(0.62, 1.0, bandRaw);
        float bandShade = mix(1.0, 0.62, bandLine * uBand);
        diffuseColor.rgb *= bandShade;
        float edge = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0))), 2.4);
        diffuseColor.rgb += vec3(0.09, 0.06, 0.20) * edge * uBand;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hot = (uReveal < 900.0) ? (1.0 - smoothstep(0.0, uLayer * 2.6, uReveal - vLocalY)) : 0.0;
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.28) * hot * uHot * 2.6;`);
  };
  mat.customProgramCacheKey = () => 'magic-print-material-v2';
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

/* ══════════════════════════════════════════════════════════════
   CENA DO PROCESSO — sticky, dirigida por scroll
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
  scene.fog = new THREE.FogExp2(PALETTE.bg, 0.04);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.1, 6.2);

  /* tudo da narrativa vive no mesmo "stage" (objeto + grade + fatias + bico) */
  const stage = new THREE.Group();
  scene.add(stage);

  const geoMain = buildGeometry('main');
  const geoWire = buildGeometry('wire');
  if (!geoMain) return null;

  geoMain.computeBoundingBox();
  const Y_MIN = geoMain.boundingBox.min.y;
  const Y_MAX = geoMain.boundingBox.max.y;
  const H = Y_MAX - Y_MIN;
  const GROUND_Y = Y_MIN - 0.02;

  /* ── sólido ── */
  const matSolid = createPrintMaterial({
    color: PALETTE.purple, roughness: 0.34, metalness: 0.18,
    opacity: 1, revealStart: 999, bandAmount: 0.5, emissiveIntensity: 0.55,
    layerHeight: 1 / 58, yRange: new THREE.Vector2(Y_MIN, Y_MAX)
  });
  const solid = new THREE.Mesh(geoMain, matSolid);
  stage.add(solid);

  /* ── wireframe (view de modelagem) ── */
  const wireMat = new THREE.LineBasicMaterial({
    color: PALETTE.purpleLight, transparent: true, opacity: 0, depthWrite: false
  });
  const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geoWire), wireMat);
  stage.add(wire);

  /* ── sketch: contorno + halo + ponta luminosa ── */
  const sketchGroup = new THREE.Group();
  const sketchSet = [];
  const shapePoints = shapesFromBrand().map(s => s.getPoints(1));
  shapePoints.forEach(pts => {
    const v = [];
    pts.forEach(p => v.push(p.x, p.y, 0));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const core = new THREE.LineBasicMaterial({
      color: 0xF2ECFF, transparent: true, opacity: 1, depthWrite: false
    });
    const glow = new THREE.LineBasicMaterial({
      color: PALETTE.purple, transparent: true, opacity: 0.5, depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const line = new THREE.Line(g, core);
    const halo = new THREE.Line(g, glow);
    halo.scale.set(1.014, 1.014, 1);
    line.userData.maxCount = pts.length;
    halo.userData.maxCount = pts.length;
    g.setDrawRange(0, 0);
    line.userData.glow = halo;
    sketchSet.push(line);
    sketchGroup.add(line, halo);
  });
  sketchGroup.position.z = 0.34;
  stage.add(sketchGroup);

  const pen = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
  );
  pen.add(new THREE.PointLight(0xc9b7ff, 3.4, 2.4, 2));
  stage.add(pen);

  /* ── grade + eixos ── */
  const gridHelper = new THREE.GridHelper(9, 18, PALETTE.purpleDim, PALETTE.grid);
  gridHelper.position.y = GROUND_Y;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0;
  stage.add(gridHelper);

  const axesGroup = new THREE.Group();
  axesGroup.position.y = GROUND_Y;
  const axis = (dir, color) => {
    const g = new THREE.BufferGeometry();
    const d = dir.clone().multiplyScalar(1.5);
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, d.x, d.y, d.z], 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0 }));
    axesGroup.add(l);
    return l;
  };
  const axX = axis(new THREE.Vector3(1, 0, 0), PALETTE.purple);
  const axY = axis(new THREE.Vector3(0, 1, 0), PALETTE.yellow);
  const axZ = axis(new THREE.Vector3(0, 0, 1), PALETTE.mist);
  stage.add(axesGroup);

  /* ── fatiamento: contornos empilhados ── */
  const SLICES = lowPower ? 10 : 18;
  const sliceSet = [];
  shapePoints.forEach(pts => {
    for (let i = 0; i < SLICES; i++) {
      const v = [];
      pts.forEach(p => v.push(p.x, p.y, 0));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      const m = new THREE.LineBasicMaterial({
        color: i % 6 === 0 ? PALETTE.yellow : PALETTE.purple,
        transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending
      });
      const l = new THREE.Line(g, m);
      l.userData.k = i / (SLICES - 1);
      l.rotation.x = Math.PI / 2;
      stage.add(l);
      sliceSet.push(l);
    }
  });

  /* ── fatiamento: placas (camadas) que se separam no ar ── */
  const PLATES = lowPower ? 7 : 11;
  const plateSet = [];
  {
    const plateGeo = new THREE.ExtrudeGeometry(shapesFromBrand(), {
      depth: 0.018, bevelEnabled: false, curveSegments: 2
    });
    plateGeo.center();
    plateGeo.computeBoundingBox();
    for (let i = 0; i < PLATES; i++) {
      const k = i / (PLATES - 1);
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(PALETTE.purple),
        emissive: new THREE.Color(0x3b2a8c), emissiveIntensity: 1.1,
        roughness: 0.45, metalness: 0.1,
        transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(plateGeo, m);
      mesh.userData.k = k;
      mesh.visible = false;
      stage.add(mesh);
      plateSet.push(mesh);
    }
  }

  /* ── alças de vetor (pontos de ancoragem no estado sketch) ── */
  const handlePts = [];
  shapePoints.forEach(pts => {
    const step = Math.max(1, Math.floor(pts.length / 6));   // só alguns pontos viram "âncora"
    for (let i = 0; i < pts.length; i += step) handlePts.push(pts[i].x, pts[i].y, 0.36);
  });
  const handleGeo = new THREE.BufferGeometry();
  handleGeo.setAttribute('position', new THREE.Float32BufferAttribute(handlePts, 3));
  const handles = new THREE.Points(handleGeo, new THREE.PointsMaterial({
    color: PALETTE.yellow, size: 0.032, transparent: true, opacity: 0,
    depthWrite: false
  }));
  stage.add(handles);

  /* ── impressão: contorno da camada atual ── */
  const layerSet = [];
  shapePoints.forEach(pts => {
    const v = [];
    pts.forEach(p => v.push(p.x, p.y, 0));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({
      color: 0xffeec2, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    l.rotation.x = Math.PI / 2;
    stage.add(l);
    layerSet.push(l);
  });

  const hotCanvas = document.createElement('canvas');
  hotCanvas.width = hotCanvas.height = 128;
  const hc = hotCanvas.getContext('2d');
  const hg = hc.createRadialGradient(64, 64, 0, 64, 64, 64);
  hg.addColorStop(0, 'rgba(255,196,110,.9)');
  hg.addColorStop(0.4, 'rgba(255,150,60,.28)');
  hg.addColorStop(1, 'rgba(255,120,0,0)');
  hc.fillStyle = hg; hc.fillRect(0, 0, 128, 128);
  const hotGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(hotCanvas), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  hotGlow.rotation.x = -Math.PI / 2;
  stage.add(hotGlow);

  /* ── bico da impressora ── */
  const nozzle = new THREE.Group();
  nozzle.add(new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.08, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8d5e8, metalness: 0.9, roughness: 0.26 })
  ));
  const nozzleTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.042, 0.1, 12),
    new THREE.MeshStandardMaterial({
      color: 0xffc845, emissive: 0xff8a12, emissiveIntensity: 2.4, metalness: 0.6, roughness: 0.28
    })
  );
  nozzleTip.position.y = -0.15;
  nozzle.add(nozzleTip);
  nozzle.add(new THREE.PointLight(0xffb347, 5, 3, 2));
  nozzle.visible = false;
  stage.add(nozzle);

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
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(glowCanvas), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = GROUND_Y + 0.008;
  stage.add(floorGlow);

  /* ── partículas (no mundo, dão profundidade) ── */
  const pCount = Math.round((CFG.particles || 620) * (lowPower ? 0.45 : 1));
  const dustPurple = makeParticles(Math.round(pCount * 0.84), [11, 7.5, 7], PALETTE.purple, lowPower ? 0.05 : 0.036, 0.42);
  const dustYellow = makeParticles(Math.max(10, Math.round(pCount * 0.16)), [11, 7.5, 7], PALETTE.yellow, lowPower ? 0.06 : 0.044, 0.5);
  scene.add(dustPurple, dustYellow);

  /* ── luzes ── */
  scene.add(new THREE.AmbientLight(0x9d8cff, 0.34));
  const key = new THREE.DirectionalLight(0xc9b9ff, 2.7); key.position.set(-3.4, 3.2, 4.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc845, 1.8); rim.position.set(3.6, -1.1, -2.6); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x6d5bff, 1.15); fill.position.set(4.2, 2.4, 2.4); scene.add(fill);
  const front = new THREE.PointLight(0xffffff, 16, 16, 2); front.position.set(0.6, 1.0, 3.4); scene.add(front);

  /* ── enquadramento ── */
  let vw = 1, vh = 1, portrait = false;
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
    camera.position.z = Math.max(dH, dW) * 0.9;
    stage.userData.baseY = portrait ? (H * 0.42) : 0.02;
    camera.updateProjectionMatrix();
  }
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(canvas.parentElement || canvas);
  window.addEventListener('orientationchange', () => setTimeout(fit, 220));

  /* ── narrativa ── */
  const STATE = ['SKETCH', 'MODELAGEM', 'FATIAMENTO', 'IMPRESSÃO', 'FINAL'];
  let progress = 0;
  let pointer = { x: 0, y: 0 }, pointerSmooth = { x: 0, y: 0 };
  let visible = true, running = true, frame = 0;
  let stageX = 0, stageXTarget = 0, solidRotBase = 0;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const phaseRange = p => {
    const seg = clamp(p, 0, 0.9999) * 5;
    const i = Math.floor(seg);
    return [i, seg - i];
  };

  function applyState(idx) {
    const local = phaseRange(progress)[1];
    const u = matSolid.userData.uniforms;

    let sketch = 0, wireO = 0, solidO = 0, gridO = 0, sliceO = 0;
    let reveal = 999, hot = 0, band = 0.5, rot = 0, penO = 0, plates = 0, handlesO = 0;

    switch (idx) {
      case 0: /* SKETCH — o traço nasce */
        sketch = 0.68 + 0.32 * smoothstep(0, 0.92, local);
        penO = 1;
        handlesO = 0.85;
        gridO = smoothstep(0.85, 1, local) * 0.2;
        stageXTarget = portrait ? 0 : 0.85;
        break;
      case 1: /* MODELAGEM — wireframe, grade e eixos */
        sketch = 1; penO = 0;
        wireO = smoothstep(0, 0.4, local);
        solidO = smoothstep(0.2, 0.9, local) * 0.18;
        gridO = 0.95;
        handlesO = 0.5 * (1 - smoothstep(0.5, 1, local));
        rot = 0.06 + smoothstep(0, 1, local) * 0.26;
        stageXTarget = portrait ? 0 : -0.85;
        break;
      case 2: /* FATIAMENTO — camadas se empilhando */
        sketch = 1 - smoothstep(0, 0.28, local);
        wireO = 0.5 - smoothstep(0.1, 0.7, local) * 0.34;
        solidO = mix(0.16, 0.26, smoothstep(0, 0.6, local));
        plates = smoothstep(0, 0.85, local);
        band = mix(0.6, 1.25, smoothstep(0, 0.6, local));
        gridO = 0.95 - smoothstep(0.55, 1, local) * 0.5;
        sliceO = Math.sin(clamp(local, 0, 1) * Math.PI) * 1.05;
        rot = 0.32 + smoothstep(0, 1, local) * 0.22;
        stageXTarget = portrait ? 0 : 0.85;
        break;
      case 3: /* IMPRESSÃO — camada por camada */
        sketch = 0; wireO = smoothstep(0, 0.25, local) * 0.1; solidO = 1;
        band = mix(1.1, 0.42, smoothstep(0.6, 1, local));
        gridO = 0.5 - smoothstep(0.4, 1, local) * 0.42;
        reveal = mix(0.008, 1, smoothstep(0.02, 0.97, local));
        hot = smoothstep(0.02, 0.1, local) * (1 - smoothstep(0.9, 1, local));
        rot = 0.54 + smoothstep(0, 1, local) * 0.2;
        stageXTarget = portrait ? 0 : -0.85;
        break;
      default: /* PRODUTO FINAL */
        sketch = 0; wireO = 0; solidO = 1;
        band = mix(0.42, 0.1, smoothstep(0, 0.6, local));
        gridO = 0.45 - smoothstep(0, 0.8, local) * 0.45;
        reveal = 999;
        rot = 0.74 + smoothstep(0, 1, local) * 0.18;
        stageXTarget = 0;
        break;
    }

    /* traço progressivo + ponta */
    let penPt = null;
    sketchSet.forEach((l, i) => {
      const stagger = (i / Math.max(1, sketchSet.length)) * 0.12;
      const t = clamp((sketch - stagger) / (1 - stagger || 1), 0, 1);
      const count = Math.max(2, Math.floor(l.userData.maxCount * t));
      l.geometry.setDrawRange(0, count);
      if (l.userData.glow) l.userData.glow.geometry.setDrawRange(0, count);
      const vis = clamp(t * 2, 0, 1);
      l.material.opacity = 0.95 * vis;
      if (l.userData.glow) l.userData.glow.material.opacity = 0.5 * vis;
      if (penO > 0 && t > 0.001 && t < 0.999) {
        const arr = l.geometry.attributes.position.array;
        const k = Math.max(0, (count - 1) * 3);
        penPt = new THREE.Vector3(arr[k], arr[k + 1], sketchGroup.position.z);
      }
    });
    if (penPt) {
      penPt.applyAxisAngle(new THREE.Vector3(0, 1, 0), sketchGroup.rotation.y);
      pen.position.copy(penPt);
      pen.material.opacity = 0.95;
      pen.scale.setScalar(1 + Math.sin(frame * 0.35) * 0.15);
    } else {
      pen.material.opacity = 0;
    }

    wireMat.opacity = wireO;
    matSolid.opacity = solidO;
    matSolid.transparent = solidO < 0.99;
    matSolid.depthWrite = solidO > 0.9;
    u.uReveal.value = reveal;
    u.uHot.value = hot;
    u.uBand.value = band;
    gridHelper.material.opacity = gridO;
    [axX, axY, axZ].forEach(a => { a.material.opacity = gridO * 0.8; });

    /* fatias: ondas de camadas subindo */
    const sweep = (local * 1.9) % 1.35;
    sliceSet.forEach(l => {
      const k = l.userData.k;
      const wave = clamp(sliceO * 1.9 - Math.abs(k - sweep) * 2.6, 0, 1);
      l.material.opacity = wave * (0.5 + 0.5 * k);
      l.position.y = mix(Y_MIN, Y_MAX, k);
    });

    /* placas do fatiamento: empilham no lugar e depois se abrem no ar */
    const sep = smoothstep(0.35, 1, local);
    plateSet.forEach(mesh => {
      const k = mesh.userData.k;
      const appear = clamp((plates * 1.5) - k * 0.9, 0, 1);
      mesh.visible = appear > 0.01;
      const spread = (k - 0.5) * H * 1.45 * sep;
      mesh.position.y = mix(Y_MIN + 0.02, Y_MAX - 0.02, 0.5) + spread;
      mesh.rotation.y = rot;
      mesh.material.opacity = appear * 0.5;
      mesh.material.emissiveIntensity = 0.5 + appear * 1.4;
    });
    handles.material.opacity = handlesO * 0.9;

    /* contorno quente da camada atual */
    const revealY = reveal < 900 ? mix(Y_MIN, Y_MAX, reveal) : Y_MAX;
    layerSet.forEach(l => {
      l.material.opacity = hot > 0.01 ? 0.9 : 0;
      l.position.y = revealY;
    });
    hotGlow.material.opacity = hot * 0.5;
    hotGlow.position.y = revealY + 0.01;
    nozzle.visible = idx === 3 && local > 0.03 && local < 0.96;
    nozzle.position.set(0, revealY + 0.17, 0);

    floorGlow.material.opacity = (idx === 0 ? 0.22 : idx >= 3 ? 0.5 : 0.34) * (idx === 4 ? 0.85 : 1);
    solidRotBase = rot;
    if (idx < 3) {
      solid.rotation.y = rot;
      wire.rotation.y = rot;
      sketchGroup.rotation.y = rot * 0.55;
    }
    sliceSet.forEach(l => { l.rotation.y = rot; });
    layerSet.forEach(l => { l.rotation.y = rot; });
  }

  function setProgress(p, stateIndex) {
    progress = clamp(p, 0, 1);
    const idx = stateIndex === undefined ? phaseRange(progress)[0] : stateIndex;
    applyState(idx);
    return STATE[idx];
  }

  /* ── loop ── */
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    frame++;
    if (!visible || document.hidden) return;

    pointerSmooth.x += (pointer.x - pointerSmooth.x) * 0.055;
    pointerSmooth.y += (pointer.y - pointerSmooth.y) * 0.055;

    const idx = phaseRange(progress)[0];
    if (idx >= 3) {
      /* vai-e-vem lento: mostra a espessura sem nunca perder a leitura do símbolo */
      const swayAmp = (CFG.sway || 0.5) * (idx === 4 ? 1 : 0.6);
      const sway = Math.sin(clock.elapsedTime * 0.32) * swayAmp;
      const target = solidRotBase + sway;
      solid.rotation.y += (target - solid.rotation.y) * 0.06;
      wire.rotation.y = solid.rotation.y;
      sketchGroup.rotation.y = solid.rotation.y * 0.55;
      sliceSet.forEach(l => { l.rotation.y = solid.rotation.y; });
      layerSet.forEach(l => { l.rotation.y = solid.rotation.y; });
    }

    stageX += (stageXTarget - stageX) * 0.045;
    stage.position.x = stageX;
    stage.position.y = (stage.userData.baseY || 0) + Math.sin(clock.elapsedTime * 0.75) * 0.035 + (idx >= 4 ? 0.05 : 0);
    stage.rotation.x = pointerSmooth.y * 0.07;
    stage.rotation.z = -pointerSmooth.x * 0.025;

    camera.position.x = pointerSmooth.x * 0.3;
    camera.position.y = 0.1 - pointerSmooth.y * 0.2;
    camera.lookAt(stageX * 0.45, (stage.userData.baseY || 0) * 0.35, 0);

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
    nozzle.rotation.y += dt * 1.6;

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
    setState: applyState,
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
