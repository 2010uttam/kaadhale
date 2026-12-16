/* ==========================================================================
   KAADHALE — 3D restaurant walkthrough (Three.js, locally vendored)
   First-person walking tour of the dining halls based on the two reference
   photos: a warm "Window Hall" with exposed ceiling beams & pink neon strips,
   and a bright "Central Hall" with terrazzo floors and cane chairs.
   Controls: WASD / arrows to walk, drag (or pointer-lock) to look around,
   pinch/scroll is disabled in favour of the on-screen buttons so the page
   still scrolls naturally.
   ========================================================================== */
import * as THREE from '../vendor/three.module.min.js';

const WALK_SPEED = 2.6;       // metres / second
const EYE = 1.58;             // eye height
const BOUND = { minX: -7.4, maxX: 7.4, minZ: -10.6, maxZ: 8.6 };

/* Palette (matches the site + reference photos) */
const C = {
  cream: 0xf2e4cf, creamDark: 0xd9c3a5, wall: 0xe9d7bd, wallWarm: 0xdcc09a,
  terrazzo: 0xe7d8c4, wood: 0x6b3f24, woodDark: 0x4a2a16, woodLight: 0xa06a3e,
  chairWood: 0x8a5327, cushion: 0x274134, cushionWarm: 0x3d5a3f,
  ceiling: 0x8a4a3a, beam: 0x6d3626, pink: 0xff4d6d, track: 0x2b1a12,
  tableTop: 0xf5ede0, metal: 0x2f2b28, brass: 0xc9963e, green: 0x2f5a3a,
  leaf: 0x3f7a45, leafLight: 0x5c9a55, pot: 0xb85c2c, glass: 0xbcd9d4,
  lampShade: 0xffe0b0, floorDark: 0xcfb695
};

function makeCanvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function terrazzoTexture() {
  return makeCanvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#e8d9c5'; g.fillRect(0, 0, w, h);
    const cols = ['#c9b299', '#b98a5e', '#8a5a36', '#d8c8b2', '#a67c52', '#f1e6d4', '#7c4a2a', '#caa27a'];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 900; i++) {
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.globalAlpha = 0.55 + rnd() * 0.4;
      const x = rnd() * w, y = rnd() * h, s = 1 + rnd() * 4.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + s * (1 + rnd()), y + s * rnd() * 0.6);
      g.lineTo(x + s * rnd() * 0.5, y + s * (1 + rnd() * 0.2));
      g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }, 6, 6);
}

function palmMuralTexture() {
  return makeCanvasTexture(512, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f2e2c4'); bg.addColorStop(1, '#e4c896');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // sun
    g.fillStyle = 'rgba(214,155,58,.55)'; g.beginPath(); g.arc(w * 0.62, h * 0.3, 95, 0, 7); g.fill();
    // palm trunk
    g.strokeStyle = '#7a4a24'; g.lineWidth = 15; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.34, h * 0.95); g.quadraticCurveTo(w * 0.3, h * 0.55, w * 0.36, h * 0.3); g.stroke();
    // fronds
    const frond = (ang, len, col) => {
      g.strokeStyle = col; g.lineWidth = 9;
      const x0 = w * 0.36, y0 = h * 0.3;
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len * 0.75;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 - 18 + Math.sin(ang) * 26, x1, y1); g.stroke();
      for (let i = 1; i <= 5; i++) {
        const t = i / 6, bx = x0 + (x1 - x0) * t, by = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 14;
        g.lineWidth = 5;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(ang + 1.2) * 26, by + Math.sin(ang + 1.2) * 18); g.stroke();
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(ang - 1.2) * 26, by + Math.sin(ang - 1.2) * 18); g.stroke();
        g.lineWidth = 9;
      }
    };
    frond(-2.6, 90, '#3f7a45'); frond(-0.7, 100, '#4e8a50'); frond(-1.7, 105, '#3a7040'); frond(0.15, 88, '#4e8a50');
    frond(-3.5, 80, '#3a7040');
    // ground shrubs
    g.fillStyle = '#4e8a50';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(40 + i * 70, h * 0.97, 30 + (i % 3) * 8, Math.PI, 0); g.fill(); }
  });
}

function wallArtTexture(label, bg, fg) {
  return makeCanvasTexture(256, 320, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 3; g.globalAlpha = .8;
    g.strokeRect(18, 18, w - 36, h - 36);
    g.globalAlpha = 1; g.fillStyle = fg; g.textAlign = 'center';
    g.font = 'italic 600 34px Georgia, serif'; g.fillText(label, w / 2, h / 2 - 8);
    g.beginPath(); g.arc(w / 2, h / 2 + 34, 26, Math.PI, 0); g.fill();
  });
}

/* ── materials (shared) ── */
const M = {};
function initMaterials() {
  if (M.cream) return;
  M.cream = new THREE.MeshStandardMaterial({ color: C.cream, roughness: .92 });
  M.wall = new THREE.MeshStandardMaterial({ color: C.wall, roughness: .95 });
  M.wallWarm = new THREE.MeshStandardMaterial({ color: C.wallWarm, roughness: .95 });
  M.terrazzo = new THREE.MeshStandardMaterial({ map: terrazzoTexture(), roughness: .75, metalness: .02 });
  M.wood = new THREE.MeshStandardMaterial({ color: C.wood, roughness: .8 });
  M.woodDark = new THREE.MeshStandardMaterial({ color: C.woodDark, roughness: .82 });
  M.woodLight = new THREE.MeshStandardMaterial({ color: C.woodLight, roughness: .8 });
  M.chairWood = new THREE.MeshStandardMaterial({ color: C.chairWood, roughness: .78 });
  M.cushion = new THREE.MeshStandardMaterial({ color: C.cushion, roughness: .95 });
  M.cushionWarm = new THREE.MeshStandardMaterial({ color: C.cushionWarm, roughness: .95 });
  M.ceiling = new THREE.MeshStandardMaterial({ color: C.ceiling, roughness: .9 });
  M.beam = new THREE.MeshStandardMaterial({ color: C.beam, roughness: .88 });
  M.tableTop = new THREE.MeshStandardMaterial({ color: C.tableTop, roughness: .5, metalness: .05 });
  M.metal = new THREE.MeshStandardMaterial({ color: C.metal, roughness: .45, metalness: .7 });
  M.brass = new THREE.MeshStandardMaterial({ color: C.brass, roughness: .35, metalness: .8 });
  M.green = new THREE.MeshStandardMaterial({ color: C.green, roughness: .9 });
  M.leaf = new THREE.MeshStandardMaterial({ color: C.leaf, roughness: .9, side: THREE.DoubleSide });
  M.leafLight = new THREE.MeshStandardMaterial({ color: C.leafLight, roughness: .9, side: THREE.DoubleSide });
  M.pot = new THREE.MeshStandardMaterial({ color: C.pot, roughness: .85 });
  M.neon = new THREE.MeshBasicMaterial({ color: C.pink });
  M.track = new THREE.MeshStandardMaterial({ color: C.track, roughness: .7 });
  M.lampShade = new THREE.MeshStandardMaterial({ color: C.lampShade, roughness: .6, emissive: 0xffc47a, emissiveIntensity: .85 });
  M.glass = new THREE.MeshStandardMaterial({ color: C.glass, roughness: .1, metalness: .1, transparent: true, opacity: .35 });
  M.plate = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: .4 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0xcfd4d6, roughness: .3, metalness: .85 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x1f1510, roughness: .6 });
  M.menuBoard = new THREE.MeshStandardMaterial({ color: 0x24382c, roughness: .85 });
  M.sun = new THREE.MeshBasicMaterial({ color: 0xffd88a });
}

const box = (w, h, d, mat, x, y, z, ry = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  return m;
};
const cyl = (rt, rb, h, mat, x, y, z, seg = 16) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  return m;
};

/* ── furniture builders ── */
function makeTable(round = false, w = 1.1, d = 0.9, colorMat = M.tableTop) {
  const g = new THREE.Group();
  if (round) {
    const top = cyl(0.5, 0.5, 0.045, colorMat, 0, 0.76, 0, 24);
    g.add(top);
    g.add(cyl(0.045, 0.045, 0.74, M.metal, 0, 0.38, 0));
    g.add(cyl(0.26, 0.3, 0.035, M.metal, 0, 0.02, 0, 20));
  } else {
    g.add(box(w, 0.045, d, colorMat, 0, 0.76, 0));
    g.add(box(w * 0.96, 0.035, d * 0.96, M.woodDark, 0, 0.72, 0));
    const lx = w / 2 - 0.07, lz = d / 2 - 0.07;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.add(box(0.05, 0.7, 0.05, M.metal, sx * lx, 0.36, sz * lz));
    }
    g.add(box(w - 0.1, 0.03, 0.04, M.metal, 0, 0.16, 0));
  }
  // table setting: plate + tumbler
  const plate = cyl(0.12, 0.12, 0.012, M.plate, 0.18, 0.79, 0.12, 18);
  g.add(plate);
  const tumbler = cyl(0.028, 0.022, 0.09, M.steel, -0.22, 0.83, 0.1, 10);
  g.add(tumbler);
  return g;
}

function makeChair(mat = M.chairWood, cush = M.cushion) {
  // cane/rattan style chair like the reference photos: wooden frame + green cushion
  const g = new THREE.Group();
  g.add(box(0.44, 0.035, 0.43, mat, 0, 0.46, 0));                     // seat frame
  g.add(box(0.4, 0.045, 0.39, cush, 0, 0.49, 0));                     // cushion
  const legX = 0.19, legZ = 0.18;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(box(0.035, 0.46, 0.035, mat, sx * legX, 0.23, sz * legZ));
  }
  // backrest posts + panel
  g.add(box(0.035, 0.48, 0.035, mat, -legX, 0.7, -legZ));
  g.add(box(0.035, 0.48, 0.035, mat, legX, 0.7, -legZ));
  g.add(box(0.42, 0.09, 0.03, mat, 0, 0.9, -legZ));
  g.add(box(0.36, 0.22, 0.022, cush, 0, 0.7, -legZ * 0.93));
  // stretchers
  g.add(box(0.36, 0.025, 0.025, mat, 0, 0.22, -legZ));
  g.add(box(0.025, 0.025, 0.34, mat, -legX, 0.22, 0));
  return g;
}

function makeChairSet(table, seats = 4, round = false) {
  // returns array of chair groups placed around a table group at origin
  const chairs = [];
  const add = (x, z, ry) => { const c = makeChair(); c.position.set(x, 0, z); c.rotation.y = ry; chairs.push(c); };
  if (round) {
    for (let i = 0; i < seats; i++) {
      const a = (i / seats) * Math.PI * 2 + 0.4;
      add(Math.sin(a) * 0.82, Math.cos(a) * 0.82, a + Math.PI);
    }
  } else if (seats === 2) { add(0, 0.62, Math.PI); add(0, -0.62, 0); }
  else if (seats === 4) { add(0, 0.66, Math.PI); add(0, -0.66, 0); add(0.76, 0, -Math.PI / 2); add(-0.76, 0, Math.PI / 2); }
  else if (seats === 6) { add(-0.35, 0.66, Math.PI); add(0.35, 0.66, Math.PI); add(-0.35, -0.66, 0); add(0.35, -0.66, 0); add(0.98, 0, -Math.PI / 2); add(-0.98, 0, Math.PI / 2); }
  return chairs;
}

function makePalm(scale = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.19 * scale, 0.24 * scale, 0.46 * scale, M.pot, 0, 0.23 * scale, 0, 14));
  const trunk = cyl(0.045, 0.06, 1.5 * scale, M.woodLight, 0, 1.1 * scale, 0, 8);
  trunk.rotation.z = 0.06; g.add(trunk);
  const top = 1.85 * scale;
  const leafGeo = new THREE.PlaneGeometry(0.24 * scale, 1.25 * scale, 1, 5);
  const pos = leafGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); const t = (y + 1.25 * scale / 2) / (1.25 * scale);
    pos.setZ(i, Math.sin(t * Math.PI) * 0.18 * scale);
    pos.setX(i, pos.getX(i) * (1 - t * 0.72));
  }
  leafGeo.computeVertexNormals();
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leafLight);
    const a = (i / 9) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.16, top - 0.5 * scale, Math.sin(a) * 0.16);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = -a + Math.PI / 2; leaf.rotation.x = Math.PI / 2 - 0.55 - (i % 3) * 0.14;
    leaf.translateY(0.58 * scale);
    g.add(leaf);
  }
  return g;
}

function makePendant(x, y, z, drop = 0.7) {
  const g = new THREE.Group();
  g.add(cyl(0.006, 0.006, drop, M.dark, 0, drop / 2 + 0.16, 0, 6));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.17, 18, 1, true), M.lampShade);
  shade.position.y = 0.1; g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }));
  bulb.position.y = 0.03; g.add(bulb);
  g.position.set(x, y - drop, z);
  return g;
}

function makeBanquette(len) {
  // green-cushioned wall banquette like the left photo's far wall
  const g = new THREE.Group();
  g.add(box(len, 0.42, 0.55, M.woodDark, 0, 0.21, 0));
  g.add(box(len, 0.1, 0.55, M.cushionWarm, 0, 0.47, 0));
  g.add(box(len, 0.62, 0.1, M.cushionWarm, 0, 0.82, -0.24));
  g.add(box(len, 0.8, 0.06, M.woodDark, 0, 0.55, -0.3));
  return g;
}

/* ── main class ── */
export class RestaurantTour {
  constructor(container, { onReady, onPosition } = {}) {
    this.container = container;
    this.onReady = onReady;
    this.onPosition = onPosition;
    this.running = false;
    this.started = false;
    this.keys = new Set();
    this.yaw = 0;              // yaw 0 looks toward -Z (into the dining hall)
    this.pitch = -0.02;
    this.pos = new THREE.Vector3(0, EYE, 7.4);
    this.vel = new THREE.Vector3();
    this.bobT = 0;
    this.dragging = false;
    this.pointers = new Map();
    this.pinchDist = 0;
    this.autoWalk = false;
    this.clock = new THREE.Clock();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    initMaterials();
    this._initRenderer();
    this._buildScene();
    this._bind();
    this._loop();
  }

  _initRenderer() {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D walkthrough of the Kaadhale restaurant');
    this.renderer.domElement.setAttribute('role', 'img');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x120b06);
    this.scene.fog = new THREE.Fog(0x1c120a, 22, 46);

    this.camera = new THREE.PerspectiveCamera(66, w / h, 0.05, 80);
    this.camera.rotation.order = 'YXZ';
  }

  _buildScene() {
    const S = this.scene;
    const root = new THREE.Group();
    S.add(root);
    this.colliders = [];
    this.tables = [];

    /* ── room shell: 15m wide × 20m deep, 3.2m high ── */
    const W = 15, D = 20, H = 3.2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.terrazzo);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; root.add(floor);

    // subtle darker floor border strips
    root.add(box(W, 0.012, 0.5, new THREE.MeshStandardMaterial({ color: 0xc9ad8a, roughness: .8 }), 0, 0.006, D / 2 - 0.3));
    root.add(box(W, 0.012, 0.5, new THREE.MeshStandardMaterial({ color: 0xc9ad8a, roughness: .8 }), 0, 0.006, -D / 2 + 0.3));

    // ceiling slab (deep terracotta in the window hall; cream in central hall)
    const ceilCentral = new THREE.Mesh(new THREE.PlaneGeometry(9.4, D), M.wall);
    ceilCentral.rotation.x = Math.PI / 2; ceilCentral.position.set(2.8, H, 0); root.add(ceilCentral);
    const ceilWindow = new THREE.Mesh(new THREE.PlaneGeometry(5.6, D), M.ceiling);
    ceilWindow.rotation.x = Math.PI / 2; ceilWindow.position.set(-4.7, H - 0.02, 0); root.add(ceilWindow);

    // walls
    const wallMatFront = M.wallWarm;
    const mkWall = (w, h, mat, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; root.add(m); return m; };
    // back wall (behind start, z = +10)
    mkWall(W, H, M.wallWarm, 0, H / 2, D / 2, Math.PI);
    // front wall (z = -10) with palm mural
    const frontWall = mkWall(W, H, M.wallWarm, 0, H / 2, -D / 2, 0);
    const mural = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.55), new THREE.MeshStandardMaterial({ map: palmMuralTexture(), roughness: .92 }));
    mural.position.set(-2.9, 1.36, -D / 2 + 0.02); root.add(mural);
    // right wall (x = +7.5) — central hall with windows & wall art
    mkWall(D, H, M.wall, W / 2, H / 2, 0, -Math.PI / 2);
    // left wall (x = -7.5) — window hall with big glass windows
    mkWall(D, H, M.wall, -W / 2, H / 2, 0, Math.PI / 2);

    // wainscot dado on right + front walls (grey-green band seen in photo 2)
    const dadoMat = new THREE.MeshStandardMaterial({ color: 0x8d968c, roughness: .9 });
    root.add(box(0.04, 1.05, D, dadoMat, W / 2 - 0.03, 0.53, 0));
    root.add(box(W, 1.05, 0.04, dadoMat, 0, 0.53, -D / 2 + 0.03));

    /* skirting along walls */
    const skirt = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: .8 });
    root.add(box(0.06, 0.14, D, skirt, W / 2 - 0.05, 0.07, 0));
    root.add(box(0.06, 0.14, D, skirt, -W / 2 + 0.05, 0.07, 0));
    root.add(box(W, 0.14, 0.06, skirt, 0, 0.07, -D / 2 + 0.05));
    root.add(box(W, 0.14, 0.06, skirt, 0, 0.07, D / 2 - 0.05));

    /* ── LEFT (Window Hall) side: big windows with daylight ── */
    const winW = 2.4, winH = 1.9, winY = 1.55;
    for (let i = 0; i < 6; i++) {
      const z = -8.2 + i * 3.15;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), new THREE.MeshBasicMaterial({ color: 0xf7ecd8 }));
      glass.position.set(-W / 2 + 0.02, winY, z); glass.rotation.y = Math.PI / 2; root.add(glass);
      // frame + mullions
      const fmat = M.woodDark;
      root.add(box(0.07, 0.07, winW + 0.1, fmat, -W / 2 + 0.06, winY + winH / 2 + 0.03, z));
      root.add(box(0.07, 0.07, winW + 0.1, fmat, -W / 2 + 0.06, winY - winH / 2 - 0.03, z));
      root.add(box(0.07, winH, 0.07, fmat, -W / 2 + 0.06, winY, z - winW / 2));
      root.add(box(0.07, winH, 0.07, fmat, -W / 2 + 0.06, winY, z + winW / 2));
      root.add(box(0.05, winH, 0.04, fmat, -W / 2 + 0.05, winY, z));
      root.add(box(0.05, 0.04, winW, fmat, -W / 2 + 0.05, winY, z));
      // low sill ledge
      root.add(box(0.22, 0.05, winW + 0.16, M.woodLight, -W / 2 + 0.12, winY - winH / 2 - 0.07, z));
    }

    /* ── ceiling beams + neon strips over the window hall ── */
    for (let i = 0; i < 7; i++) {
      const z = -8.4 + i * 2.8;
      const beam = box(5.4, 0.16, 0.14, M.beam, -4.7, H - 0.1, z);
      root.add(beam);
      const neon = box(5.2, 0.028, 0.03, M.neon, -4.7, H - 0.2, z + 0.12);
      root.add(neon);
    }
    // purple structural columns between halls (as in photo 1)
    for (const z of [-5.6, 0.2, 6.0]) {
      root.add(box(0.42, H, 0.42, new THREE.MeshStandardMaterial({ color: 0x6a4a63, roughness: .85 }), -2.02, H / 2, z));
    }
    // dark ceiling duct along the divide
    root.add(box(0.34, 0.3, D * 0.98, M.dark, -1.75, H - 0.18, 0));

    /* ── central hall ceiling: grid of cream coffers + track lights + red pipes ── */
    const cofferB = M.cream;
    for (let i = 0; i < 6; i++) {
      const z = -8.6 + i * 3.3;
      root.add(box(9.4, 0.09, 0.16, cofferB, 2.8, H - 0.05, z));
      root.add(box(0.16, 0.09, D, cofferB, -1.55 + (i % 2) * 0, H - 0.05, 0, 0));
    }
    for (const xx of [0.6, 5.2]) root.add(box(0.16, 0.09, D, cofferB, xx, H - 0.05, 0));
    // red sprinkler pipes (the thin red lines on the ceiling in photo 2)
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: .6 });
    root.add(cyl(0.028, 0.028, D * 0.8, pipeMat, 3.4, H - 0.16, 0, 8).rotateX(Math.PI / 2));
    root.add(cyl(0.028, 0.028, D * 0.8, pipeMat, 0.2, H - 0.16, 0, 8).rotateX(Math.PI / 2));
    // black track lights
    for (const [tx, tz0, tz1] of [[1.4, -8.5, 8], [6.4, -8, 8]]) {
      root.add(box(0.06, 0.05, tz1 - tz0, M.track, tx, H - 0.14, (tz0 + tz1) / 2));
      for (let i = 0; i < 6; i++) {
        const spot = cyl(0.045, 0.055, 0.14, M.track, tx, H - 0.24, tz0 + 1.2 + i * 2.6, 10);
        spot.rotation.x = 0.5; spot.rotation.z = tx > 3 ? -0.3 : 0.3;
        root.add(spot);
      }
    }

    /* ── columns in the central hall (grey box columns from photo 2) ── */
    const colMat = new THREE.MeshStandardMaterial({ color: 0x9a9d97, roughness: .7, metalness: .15 });
    this.columns = [];
    for (const [cx, cz] of [[1.15, -5.4], [1.15, 1.6], [1.15, 8.2], [5.6, -5.4], [5.6, 1.6]]) {
      root.add(box(0.66, H, 0.5, colMat, cx, H / 2, cz));
      root.add(box(0.72, 0.08, 0.56, M.dark, cx, H - 0.04, cz));
      this.columns.push([cx, cz]);
    }
    // glowing wall niche (the orange lit niche in photo 2)
    const niche = box(0.9, 1.5, 0.16, new THREE.MeshStandardMaterial({ color: 0xf5c66a, emissive: 0xd98a2b, emissiveIntensity: 1.1, roughness: .6 }), 1.15, 1.5, 3.3);
    root.add(niche);
    root.add(box(1.06, 1.66, 0.06, M.woodDark, 1.15, 1.5, 3.39));

    /* ── wall art (right wall) ── */
    const arts = [
      ['Madras', '#f3e2c4', '#a54a22'], ['Mysore', '#e8d8bd', '#3d5c34'], ['Chettinad', '#f0d9c0', '#7c4a2a'], ['Andhra', '#efe0c8', '#b3541e']
    ];
    arts.forEach(([t, bg, fg], i) => {
      const art = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshStandardMaterial({ map: wallArtTexture(t, bg, fg), roughness: .9 }));
      art.position.set(W / 2 - 0.05, 1.9, -6 + i * 3.4); art.rotation.y = -Math.PI / 2; root.add(art);
    });

    /* ── entrance (back wall, z=+10): double door + menu board + arch sign ── */
    root.add(box(1.9, 2.5, 0.1, M.woodDark, 0, 1.25, D / 2 - 0.08));
    root.add(box(0.86, 2.3, 0.06, M.wood, -0.47, 1.2, D / 2 - 0.12));
    root.add(box(0.86, 2.3, 0.06, M.wood, 0.47, 1.2, D / 2 - 0.12));
    root.add(box(0.05, 0.3, 0.05, M.brass, -0.12, 1.2, D / 2 - 0.16));
    root.add(box(0.05, 0.3, 0.05, M.brass, 0.12, 1.2, D / 2 - 0.16));
    // KAADHALE sign above the door
    const signTex = makeCanvasTexture(1024, 170, (g, w, h) => {
      g.fillStyle = '#1c130c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2c477'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '600 92px Georgia, serif';
      g.fillText('K A A D H A L E', w / 2, h / 2 - 12);
      g.font = '500 26px Helvetica, Arial, sans-serif'; g.fillStyle = '#d9a55e';
      g.fillText('P U R E   V E G E T A R I A N   ·   S E C U N D E R A B A D', w / 2, h - 28);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.56), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 2.82, D / 2 - 0.06); sign.rotation.y = Math.PI; root.add(sign);

    /* ── the counter + kitchen pass along the right-front corner ── */
    const counterG = new THREE.Group();
    counterG.add(box(3.4, 1.02, 0.8, M.woodDark, 0, 0.51, 0));
    counterG.add(box(3.5, 0.07, 0.9, M.tableTop, 0, 1.06, 0));
    counterG.add(box(3.4, 0.12, 0.7, M.wood, 0, 0.28, 0.03));
    // brass rail + glass display
    counterG.add(box(1.1, 0.5, 0.55, M.glass, -0.9, 1.36, 0));
    counterG.add(box(1.12, 0.04, 0.57, M.brass, -0.9, 1.62, 0));
    counterG.position.set(5.4, 0, -8.9);
    root.add(counterG);
    // menu board on the wall behind the counter
    const menuTex = makeCanvasTexture(640, 420, (g, w, h) => {
      g.fillStyle = '#20301f'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#c9963e'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#f2d9a6'; g.textAlign = 'center'; g.font = '600 40px Georgia, serif';
      g.fillText('TODAY’S TIFFINS', w / 2, 66);
      g.font = '400 27px Helvetica, Arial, sans-serif'; g.fillStyle = '#e9dcc3'; g.textAlign = 'left';
      const lines = ['Ghee Podi Idli  ·  ₹140', 'Ghee Roast Dosa  ·  ₹160', 'Venna Cotton Dosa  ·  ₹170', 'MLA Pesarattu  ·  ₹190', 'Ghee Pongal  ·  ₹140', 'Filter Coffee  ·  ₹80'];
      lines.forEach((l, i) => g.fillText(l, 62, 130 + i * 47));
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.65), new THREE.MeshStandardMaterial({ map: menuTex, roughness: .9 }));
    board.position.set(5.4, 2.28, -D / 2 + 0.06); root.add(board);

    /* buffets / side stations */
    for (const [bx, bz] of [[-0.6, -8.8], [2.2, -8.8]]) {
      root.add(box(1.7, 0.92, 0.7, M.woodDark, bx, 0.46, bz));
      root.add(box(1.8, 0.05, 0.8, M.tableTop, bx, 0.95, bz));
      root.add(cyl(0.17, 0.14, 0.14, M.steel, bx - 0.4, 1.05, bz, 12));
      root.add(cyl(0.17, 0.14, 0.14, M.steel, bx + 0.1, 1.05, bz, 12));
      this.colliders.push({ x: bx, z: bz, r: 0.95 });
    }
    // counter collider
    this.colliders.push({ x: 5.4, z: -8.9, r: 1.6 });

    /* ── dining furniture ── */
    const addSet = (x, z, { round = false, seats = 4, ry = 0 } = {}) => {
      const t = makeTable(round);
      t.position.set(x, 0, z); t.rotation.y = ry;
      root.add(t);
      for (const c of makeChairSet(t, seats, round)) { c.position.x += x; c.position.z += z; root.add(c); }
      // mesh collider (simple circle)
      this.colliders.push({ x, z, r: round ? 0.74 : 0.86 });
      this.tables.push({ x, z, round, seats });
    };

    // Central Hall — long rows of 2-tops down the middle (like photo 2)
    for (const x of [2.55, 3.7]) {
      for (const z of [-3.6, -1.2, 1.2, 3.6, 6.0]) addSet(x, z + (x > 3 ? 0.45 : 0), { seats: 2, ry: Math.PI / 2 });
    }
    // right side 2-tops & 4-tops beside the wall
    for (const z of [-5.9, -3.3, -0.6, 2.1, 4.8, 7.0]) addSet(6.55, z, { round: z === 2.1, seats: z === 2.1 ? 3 : 2, ry: 0 });
    // Window Hall — banquettes along the windows + 4-tops in the aisle
    for (const z of [-6.4, -2.6, 1.4, 5.4]) {
      const b = makeBanquette(2.1); b.position.set(-6.95, 0, z); root.add(b);
      addSet(-5.95, z, { seats: 2, ry: 0 });
    }
    for (const z of [-7.6, -4.5, -0.6, 3.4, 6.6]) addSet(-3.95, z, { seats: 4 });
    // round family table near the mural
    addSet(-2.9, -8.3, { round: true, seats: 4 });
    // private room corner (front-right): big 6-top
    addSet(6.3, -7.4, { seats: 4 });
    addSet(-0.3, 3.4, { seats: 4 });
    addSet(-0.3, 6.8, { seats: 4 });

    // high chairs (kids) near the entrance
    for (const hx of [-1.2, 1.25]) {
      const hc = new THREE.Group();
      hc.add(box(0.42, 0.05, 0.42, M.woodLight, 0, 0.7, 0));
      hc.add(box(0.42, 0.5, 0.05, M.woodLight, 0, 0.98, -0.2));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) hc.add(box(0.04, 0.7, 0.04, M.woodLight, sx * 0.17, 0.35, sz * 0.17));
      hc.position.set(hx, 0, 8.9); root.add(hc);
    }

    /* ── plants ── */
    for (const [px, pz, sc] of [[-6.9, 8.9, 1.15], [1.7, 9.1, 1.05], [6.9, 8.9, 1.2], [-6.8, -8.9, 1.1], [0.4, -9.4, 0.95]]) {
      const p = makePalm(sc); p.position.set(px, 0, pz); root.add(p);
      this.colliders.push({ x: px, z: pz, r: 0.42 });
    }

    /* ── pendant lights over tables ── */
    for (const [px, pz] of [[2.55, -1.2], [3.7, 1.2], [2.55, 3.6], [3.7, 6.0], [-3.95, -4.5], [-3.95, 3.4], [6.55, -0.6], [6.55, 4.8]]) {
      root.add(makePendant(px, H - 0.1, pz, 0.78));
    }
    root.add(makePendant(0, H - 0.1, 2.2, 0.9));
    root.add(makePendant(0, H - 0.1, 7.0, 0.9));

    /* ── warm floor lamps in the window hall corners ── */
    for (const [lx, lz] of [[-6.6, -0.8], [-6.6, 3.4]]) {
      const lg = new THREE.Group();
      lg.add(cyl(0.16, 0.2, 0.04, M.dark, 0, 0.02, 0, 12));
      lg.add(cyl(0.02, 0.02, 1.5, M.brass, 0, 0.78, 0, 8));
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.3, 16, 1, true), M.lampShade);
      shade.position.y = 1.62; lg.add(shade);
      lg.position.set(lx, 0, lz); root.add(lg);
      this.colliders.push({ x: lx, z: lz, r: 0.3 });
    }

    /* ── lights ── */
    const hemi = new THREE.HemisphereLight(0xfff2dc, 0x4a2c18, 0.85);
    S.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
    sun.position.set(-11, 6.5, -2);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.camera.far = 40; sun.shadow.bias = -0.0006;
    S.add(sun); S.add(sun.target);

    // warm point lights in the halls
    const pts = [[2.6, 2.6, -3.4, 0xffc98a, 26], [2.6, 2.6, 3.6, 0xffc98a, 26], [5.4, 2.2, -8.6, 0xffb469, 18], [-4.6, 2.4, -1, 0xffd9a8, 22], [-4.6, 2.4, 5.4, 0xffd9a8, 22], [0, 2.4, 8.4, 0xffc98a, 14]];
    for (const [px, py, pz, col, inten] of pts) {
      const pl = new THREE.PointLight(col, inten, 14, 1.8);
      pl.position.set(px, py, pz); S.add(pl);
    }
    // pink neon glow
    const pinkL = new THREE.PointLight(0xff5d7a, 8, 8, 1.8); pinkL.position.set(-4.6, 2.8, 0); S.add(pinkL);

    /* soft dust motes in sunbeams (cheap particles) */
    const paneCount = 140;
    const paneGeo = new THREE.BufferGeometry();
    const pp = new Float32Array(paneCount * 3);
    for (let i = 0; i < paneCount; i++) {
      pp[i * 3] = -6.8 + Math.random() * 6.4;
      pp[i * 3 + 1] = 0.3 + Math.random() * 2.6;
      pp[i * 3 + 2] = -9 + Math.random() * 18;
    }
    paneGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    this.motes = new THREE.Points(paneGeo, new THREE.PointsMaterial({ color: 0xffe6bd, size: 0.035, transparent: true, opacity: .55, sizeAttenuation: true }));
    root.add(this.motes);

    /* viewpoints */
    this.viewpoints = [
      { id: 'entrance', name: 'Entrance', desc: 'The door & KAADHALE board', x: 0, z: 8.0, yaw: 0, pitch: -0.02 },
      { id: 'central', name: 'Central Hall', desc: 'Long rows of 2-tops & columns', x: 3.1, z: 5.9, yaw: 0.06, pitch: -0.01 },
      { id: 'window', name: 'Window Hall', desc: 'Banquettes, glass & pink neon', x: -2.35, z: 3.9, yaw: 0.55, pitch: 0.02 },
      { id: 'pass', name: 'Kitchen Pass', desc: 'Counter, menu board & tiffin board', x: 3.3, z: -3.2, yaw: -0.32, pitch: 0.03 },
      { id: 'mural', name: 'Palm Mural', desc: 'The sunlit palm wall', x: -4.7, z: -5.9, yaw: -0.34, pitch: 0.1 }
    ];
  }

  _bind() {
    this._onKey = (e) => {
      if (!this.running) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && this._pointerLocked()) return;
      this.keys.add(k);
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && this._pointerLocked()) e.preventDefault();
    };
    this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKeyUp);

    const cv = this.renderer.domElement;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', (e) => {
      this.dragging = true; this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.setPointerCapture(e.pointerId);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const prev = this.pointers.get(e.pointerId);
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDist) this._dolly((this.pinchDist - d) * 0.01);
        this.pinchDist = d;
        return;
      }
      if (this.dragging && this.pointers.size === 1) {
        this.yaw -= dx * 0.0042;
        this.pitch = Math.max(-1.15, Math.min(1.15, this.pitch - dy * 0.0034));
      }
    });
    const up = (e) => { this.dragging = false; this.pointers.delete(e.pointerId); this.pinchDist = 0; };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    // wheel: dolly forward/back only while hovering canvas and tour active — but allow page scroll otherwise.
    cv.addEventListener('wheel', (e) => {
      if (!this.running) return;
      e.preventDefault();
      this._dolly(-e.deltaY * 0.0022);
    }, { passive: false });

    // double-click to lock pointer for mouse-look (desktop)
    cv.addEventListener('dblclick', () => {
      if (!this.running) return;
      if (document.pointerLockElement === cv) document.exitPointerLock();
      else if (cv.requestPointerLock) cv.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      this._locked = document.pointerLockElement === cv;
    });
    document.addEventListener('mousemove', (e) => {
      if (this._locked && this.running) {
        this.yaw -= e.movementX * 0.0022;
        this.pitch = Math.max(-1.15, Math.min(1.15, this.pitch - e.movementY * 0.002));
      }
    });

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);
    this._onVis = () => { if (!document.hidden) this.clock.getDelta(); };
    document.addEventListener('visibilitychange', this._onVis);
  }

  _pointerLocked() { return this._locked; }
  _dolly(amount) {
    // move forward along view direction (ignoring pitch)
    const dir = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._tryMove(dir.x * amount, dir.z * amount);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  start() {
    if (this.started) { this.running = true; return; }
    this.started = true; this.running = true;
    this.clock.getDelta();
    if (this.onReady) this.onReady();
  }
  stop() { this.running = false; this.keys.clear(); if (this._locked) document.exitPointerLock(); }

  /** Draw one frame at the current pose (also used for the static welcome view
   *  and for the still frame captured by the CTA glass-shatter snapshot). */
  syncPose() {
    this.camera.position.set(this.pos.x, EYE, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.renderer.render(this.scene, this.camera);
  }
  renderOnce() { this.syncPose(); }

  goTo(id) {
    const vp = this.viewpoints.find((v) => v.id === id);
    if (!vp) return;
    this.anim = { from: this.pos.clone(), fromYaw: this.yaw, fromPitch: this.pitch, to: new THREE.Vector3(vp.x, EYE, vp.z), toYaw: vp.yaw, toPitch: vp.pitch, t: 0 };
  }

  _tryMove(dx, dz) {
    let nx = this.pos.x + dx, nz = this.pos.z + dz;
    nx = Math.max(BOUND.minX, Math.min(BOUND.maxX, nx));
    nz = Math.max(BOUND.minZ, Math.min(BOUND.maxZ, nz));
    // collide with tables (slide around) and columns
    const hit = (x, z) => {
      for (const c of this.colliders) {
        const ddx = x - c.x, ddz = z - c.z;
        if (ddx * ddx + ddz * ddz < (c.r + 0.28) ** 2) return true;
      }
      for (const [cx, cz] of this.columns) {
        if (Math.abs(x - cx) < 0.62 && Math.abs(z - cz) < 0.56) return true;
      }
      return false;
    };
    if (!hit(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (!hit(nx, this.pos.z)) { this.pos.x = nx; }
    else if (!hit(this.pos.x, nz)) { this.pos.z = nz; }
  }

  _loop = () => {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (!this.running) return;

    if (this.anim) {
      this.anim.t = Math.min(1, this.anim.t + dt / 1.1);
      const e = this.anim.t < .5 ? 4 * this.anim.t ** 3 : 1 - (-2 * this.anim.t + 2) ** 3 / 2;
      this.pos.lerpVectors(this.anim.from, this.anim.to, e);
      this.yaw = this.anim.fromYaw + (this.anim.toYaw - this.anim.fromYaw) * e;
      this.pitch = this.anim.fromPitch + (this.anim.toPitch - this.anim.fromPitch) * e;
      if (this.anim.t >= 1) this.anim = null;
    } else {
      // keyboard walking
      let mx = 0, mz = 0;
      const k = this.keys;
      if (k.has('w') || k.has('arrowup')) mz -= 1;
      if (k.has('s') || k.has('arrowdown')) mz += 1;
      if (k.has('a') || k.has('arrowleft')) mx -= 1;
      if (k.has('d') || k.has('arrowright')) mx += 1;
      if (mx || mz) {
        const len = Math.hypot(mx, mz) || 1;
        const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        const speed = (k.has('shift') ? WALK_SPEED * 1.7 : WALK_SPEED) * dt / len;
        this._tryMove((fwd.x * -mz + right.x * mx) * speed, (fwd.z * -mz + right.z * mx) * speed);
        this.bobT += dt * 9;
      }
    }

    // head bob
    const bob = this.reduced ? 0 : Math.sin(this.bobT) * 0.018 * (this.keys.size ? 1 : 0);
    this.camera.position.set(this.pos.x, EYE + bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    // drifting motes
    if (this.motes && !this.reduced) {
      this.motes.position.y = Math.sin(performance.now() * 0.0004) * 0.08;
      this.motes.rotation.y += dt * 0.01;
    }

    this.renderer.render(this.scene, this.camera);
  };
}
