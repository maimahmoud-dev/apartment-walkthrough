// Apartment Walkthrough - a small 3D flat you can orbit or walk through.
// Plain ES modules + three.js, no build step.

import * as THREE from './three.module.min.js';

/* ------------------------------------------------------------------ *
 * 1. Layout - one source of truth for geometry, the floor plan and labels
 * ------------------------------------------------------------------ */

const WALL_H = 2.7;          // ceiling height, metres
const T = 0.12;              // wall thickness
const EYE = 1.62;            // eye height in walk mode

const ROOMS = [
  { id: 'living',   name: 'Living room', x0: -5, x1: -1, z0: 0,  z1: 4,  floor: 'wood' },
  { id: 'bedroom',  name: 'Bedroom',     x0: -5, x1: -1, z0: -4, z1: 0,  floor: 'wood' },
  { id: 'kitchen',  name: 'Kitchen',     x0: 1,  x1: 5,  z0: 0,  z1: 4,  floor: 'tile' },
  { id: 'bathroom', name: 'Bathroom',    x0: 1,  x1: 5,  z0: -4, z1: 0,  floor: 'tile' },
  { id: 'hall',     name: 'Hallway',     x0: -1, x1: 1,  z0: -4, z1: 4,  floor: 'wood' },
];

// Wall runs. `openings` are [from, to, sillHeight, headHeight] along the run.
const WALLS = [
  // outer shell
  { dir: 'x', at: 4,  from: -5, to: 5, openings: [[-4.1, -2.1, 0.9, 2.2], [-0.5, 0.5, 0, 2.15], [2.0, 4.0, 0.9, 2.2]] },
  { dir: 'x', at: -4, from: -5, to: 5, openings: [[-4.0, -2.2, 0.9, 2.2], [2.6, 3.6, 1.5, 2.25]] },
  { dir: 'z', at: -5, from: -4, to: 4, openings: [] },
  { dir: 'z', at: 5,  from: -4, to: 4, openings: [] },
  // living / bedroom divider
  { dir: 'x', at: 0, from: -5, to: -1, openings: [] },
  // kitchen / bathroom divider
  { dir: 'x', at: 0, from: 1, to: 5, openings: [] },
  // hallway west side: bedroom door + wide opening to the living room
  { dir: 'z', at: -1, from: -4, to: 4, openings: [[-2.65, -1.75, 0, 2.1], [1.0, 3.2, 0, 2.25]] },
  // hallway east side: bathroom door + wide opening to the kitchen
  { dir: 'z', at: 1, from: -4, to: 4, openings: [[-3.0, -2.1, 0, 2.1], [1.2, 3.0, 0, 2.25]] },
];

// Windows: wall run + span, so the frame and glass match the hole exactly.
const WINDOWS = [
  { dir: 'x', at: 4,  from: -4.1, to: -2.1, y0: 0.9, y1: 2.2 },
  { dir: 'x', at: 4,  from: 2.0,  to: 4.0,  y0: 0.9, y1: 2.2 },
  { dir: 'x', at: -4, from: -4.0, to: -2.2, y0: 0.9, y1: 2.2 },
  { dir: 'x', at: -4, from: 2.6,  to: 3.6,  y0: 1.5, y1: 2.25 },
];

// Hinged doors. `hinge` is the end the handle is away from.
const DOORS = [
  { dir: 'z', at: -1, from: -2.65, to: -1.75, hinge: 'from', swing: -1, open: 1.15, style: 'inner' },
  { dir: 'z', at: 1,  from: -3.0,  to: -2.1,  hinge: 'from', swing: 1,  open: 1.05, style: 'inner' },
  { dir: 'x', at: 4,  from: -0.5,  to: 0.5,   hinge: 'to',   swing: 1,  open: 0,    style: 'entry' },
];

/* ------------------------------------------------------------------ *
 * 2. Procedural textures - no image files, everything is drawn on canvas
 * ------------------------------------------------------------------ */

const maxAniso = 4;

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTexture(canvas, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = maxAniso;
  return t;
}

function rand(a, b) { return a + Math.random() * (b - a); }

// Oak floorboards, drawn at the real size of the room so the planks are
// the right width and there is no obvious tiling.
function woodFloorTexture(wM, dM, tone = [156, 112, 72]) {
  const s = 150;
  const W = Math.max(64, Math.round(wM * s));
  const H = Math.max(64, Math.round(dM * s));
  const c = canvasOf(W, H);
  const g = c.getContext('2d');
  g.fillStyle = `rgb(${tone[0]},${tone[1]},${tone[2]})`;
  g.fillRect(0, 0, W, H);

  const rowH = Math.max(14, Math.round(0.23 * s));
  let row = 0;
  for (let y = 0; y < H; y += rowH, row++) {
    const offset = (row % 3) * (W / 3) + rand(-W * 0.1, W * 0.1);
    for (let x = -W; x < W * 2; x += W / 3) {
      const px = x + offset;
      const shade = rand(-14, 14);
      g.fillStyle = `rgba(${tone[0] + shade},${tone[1] + shade * 0.8},${tone[2] + shade * 0.6},1)`;
      g.fillRect(px, y, W / 3 - 2, rowH - 2);
      // grain
      g.strokeStyle = 'rgba(80,52,30,0.10)';
      g.lineWidth = 1;
      for (let k = 0; k < 7; k++) {
        const gy = y + rand(2, rowH - 3);
        g.beginPath();
        g.moveTo(px + 2, gy);
        g.bezierCurveTo(px + W / 9, gy + rand(-2, 2), px + W / 5, gy + rand(-2, 2), px + W / 3 - 3, gy + rand(-1, 1));
        g.stroke();
      }
      // plank edge
      g.fillStyle = 'rgba(60,38,22,0.20)';
      g.fillRect(px + W / 3 - 2, y, 2, rowH - 2);
      g.fillRect(px, y + rowH - 2, W / 3, 2);
    }
  }
  return toTexture(c);
}

// Large format floor tiles with grout.
function tileFloorTexture(wM, dM, size = 0.45, base = [216, 212, 205]) {
  const s = 190;
  const W = Math.max(64, Math.round(wM * s));
  const H = Math.max(64, Math.round(dM * s));
  const c = canvasOf(W, H);
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(190,186,179)';
  g.fillRect(0, 0, W, H);
  const t = size * s;
  for (let y = 0; y < H; y += t) {
    for (let x = 0; x < W; x += t) {
      const d = rand(-7, 7);
      g.fillStyle = `rgb(${base[0] + d},${base[1] + d},${base[2] + d})`;
      g.fillRect(x + 1.5, y + 1.5, t - 3, t - 3);
      // faint marble streaks
      g.strokeStyle = 'rgba(150,146,140,0.18)';
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(x + rand(4, t - 4), y + 4);
        g.lineTo(x + rand(4, t - 4), y + t - 4);
        g.stroke();
      }
    }
  }
  return toTexture(c);
}

// Small bathroom wall tiles.
function wallTileTexture(wM, hM, size = 0.15) {
  const s = 260;
  const W = Math.max(64, Math.round(wM * s));
  const H = Math.max(64, Math.round(hM * s));
  const c = canvasOf(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#c8c6c1';
  g.fillRect(0, 0, W, H);
  const t = size * s;
  for (let y = 0; y < H; y += t) {
    for (let x = 0; x < W; x += t) {
      const d = rand(-5, 5);
      g.fillStyle = `rgb(${238 + d},${237 + d},${234 + d})`;
      g.fillRect(x + 1, y + 1, t - 2, t - 2);
    }
  }
  return toTexture(c);
}

// Very light plaster noise so big walls are not flat colour.
function plasterTexture() {
  const c = canvasOf(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#f2efe9';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const a = Math.random() * 0.045;
    g.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
  }
  return toTexture(c, 3, 3);
}

// Flat weave rug with a border.
function rugTexture(w = 512, h = 384) {
  const c = canvasOf(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#c2ae95';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = `rgba(${rand(120, 160)},${rand(100, 140)},${rand(80, 110)},0.10)`;
    g.fillRect(Math.random() * w, Math.random() * h, 5, 2);
  }
  g.strokeStyle = 'rgba(120,98,74,0.55)';
  g.lineWidth = 10;
  g.strokeRect(18, 18, w - 36, h - 36);
  g.lineWidth = 3;
  g.strokeRect(34, 34, w - 68, h - 68);
  return toTexture(c);
}

// Abstract print for the picture frames.
function artTexture(hue) {
  const c = canvasOf(256, 320);
  const g = c.getContext('2d');
  g.fillStyle = '#efe9df';
  g.fillRect(0, 0, 256, 320);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `hsla(${hue + rand(-18, 18)}, ${rand(28, 48)}%, ${rand(45, 72)}%, 0.85)`;
    g.beginPath();
    const cx = rand(30, 226), cy = rand(40, 280), r = rand(28, 78);
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(60,52,44,0.5)';
  g.fillRect(0, 268, 256, 3);
  return toTexture(c);
}

/* ------------------------------------------------------------------ *
 * 3. Renderer, scene, camera, light
 * ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.getElementById('nogl').hidden = false;
  document.getElementById('loader').classList.add('gone');
  throw err;
}

const isSmall = Math.min(window.innerWidth, window.innerHeight) < 720;
const DPR_CAP = isSmall ? 1.75 : 2;

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

function envTexture() {
  const c = canvasOf(256, 128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#e3edf9');
  grd.addColorStop(0.46, '#cdd6dd');
  grd.addColorStop(0.5, '#8e8172');
  grd.addColorStop(1, '#37302a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.arc(70, 24, 15, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1115);
scene.fog = new THREE.Fog(0x0e1115, 34, 60);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(envTexture()).texture;

const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 90);

const world = new THREE.Group();
scene.add(world);

const shell = new THREE.Group();
const furniture = new THREE.Group();
const ceilingGroup = new THREE.Group();
world.add(shell, furniture, ceilingGroup);

// Ground plate so the flat reads as a model sitting on a surface.
{
  const g = new THREE.CircleGeometry(26, 48);
  const m = new THREE.MeshStandardMaterial({ color: 0x171a1f, roughness: 0.95 });
  const plate = new THREE.Mesh(g, m);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = -0.06;
  plate.receiveShadow = true;
  scene.add(plate);
}

const sun = new THREE.DirectionalLight(0xfff0da, 3.3);
sun.position.set(8.5, 11, 10.5);
sun.castShadow = true;
sun.shadow.mapSize.set(isSmall ? 1024 : 2048, isSmall ? 1024 : 2048);
sun.shadow.camera.left = -9;
sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9;
sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 42;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.022;
scene.add(sun);
scene.add(sun.target);

scene.add(new THREE.HemisphereLight(0xdbe8f7, 0x50443a, 0.55));
scene.add(new THREE.AmbientLight(0xffffff, 0.12));

/* ------------------------------------------------------------------ *
 * 4. Materials
 * ------------------------------------------------------------------ */

const plasterMap = plasterTexture();

const M = {
  wall: new THREE.MeshStandardMaterial({ color: 0xf0ebe1, map: plasterMap, roughness: 0.95 }),
  ceiling: new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 1 }),
  skirt: new THREE.MeshStandardMaterial({ color: 0xe9e5dd, roughness: 0.7 }),
  frame: new THREE.MeshStandardMaterial({ color: 0xfbfaf7, roughness: 0.5 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0xcfe4ef, transparent: true, opacity: 0.17, roughness: 0.06,
    metalness: 0.1, side: THREE.DoubleSide, depthWrite: false,
  }),
  doorInner: new THREE.MeshStandardMaterial({ color: 0xf0ece4, roughness: 0.6 }),
  doorEntry: new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 0.55 }),
  handle: new THREE.MeshStandardMaterial({ color: 0xb9a883, roughness: 0.35, metalness: 0.75 }),

  woodDark: new THREE.MeshStandardMaterial({ color: 0x5c4331, roughness: 0.62 }),
  woodMid: new THREE.MeshStandardMaterial({ color: 0x8a6544, roughness: 0.6 }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xc7a582, roughness: 0.68 }),
  cabinet: new THREE.MeshStandardMaterial({ color: 0x4d5854, roughness: 0.42, metalness: 0.08 }),
  counter: new THREE.MeshStandardMaterial({ color: 0xd9d3c9, roughness: 0.32 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.4 }),

  fabric: new THREE.MeshStandardMaterial({ color: 0x66756c, roughness: 0.96 }),
  fabricSoft: new THREE.MeshStandardMaterial({ color: 0x7c8a80, roughness: 0.98 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xece7dd, roughness: 0.96 }),
  duvet: new THREE.MeshStandardMaterial({ color: 0x8ea39c, roughness: 0.96 }),
  throw: new THREE.MeshStandardMaterial({ color: 0xb98b63, roughness: 0.95 }),
  curtain: new THREE.MeshStandardMaterial({ color: 0xe7e0d4, roughness: 1, side: THREE.DoubleSide }),

  metal: new THREE.MeshStandardMaterial({ color: 0xbfc4c9, roughness: 0.28, metalness: 0.85 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xdadfe3, roughness: 0.15, metalness: 0.95 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x24282d, roughness: 0.5 }),
  screen: new THREE.MeshStandardMaterial({ color: 0x0a0d11, roughness: 0.18, metalness: 0.3, emissive: 0x17324a, emissiveIntensity: 0.5 }),
  porcelain: new THREE.MeshStandardMaterial({ color: 0xf8f8f6, roughness: 0.22 }),
  plant: new THREE.MeshStandardMaterial({ color: 0x3f6b3c, roughness: 0.92 }),
  plantDark: new THREE.MeshStandardMaterial({ color: 0x2f5330, roughness: 0.92 }),
  pot: new THREE.MeshStandardMaterial({ color: 0xb2715a, roughness: 0.8 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xfff3dd, emissive: 0xffd9a0, emissiveIntensity: 1.4, roughness: 0.6 }),
  bulb: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 2.2 }),
  mirror: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.05, metalness: 0.9 }),
  ceramic: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.45 }),
  book1: new THREE.MeshStandardMaterial({ color: 0x8c4a3c, roughness: 0.8 }),
  book2: new THREE.MeshStandardMaterial({ color: 0x2f4858, roughness: 0.8 }),
  book3: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.8 }),
  towel: new THREE.MeshStandardMaterial({ color: 0xd8dcd8, roughness: 1 }),
};

/* ------------------------------------------------------------------ *
 * 5. Geometry helpers
 * ------------------------------------------------------------------ */

const colliders = [];

function addCollider(minX, maxX, minZ, maxZ) {
  colliders.push({ minX, maxX, minZ, maxZ });
}

// Box with softened edges: clamp each vertex to an inner box, then push it
// back out by the radius. Cheap stand-in for bevelled furniture.
function roundedBox(w, h, d, r = 0.03, seg = 2) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const hx = Math.max(0, w / 2 - r);
  const hy = Math.max(0, h / 2 - r);
  const hz = Math.max(0, d / 2 - r);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const cx = Math.min(hx, Math.max(-hx, v.x));
    const cy = Math.min(hy, Math.max(-hy, v.y));
    const cz = Math.min(hz, Math.max(-hz, v.z));
    const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz;
    const len = Math.hypot(dx, dy, dz) || 1;
    v.set(cx + (dx / len) * r, cy + (dy / len) * r, cz + (dz / len) * r);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function mesh(geo, mat, x, y, z, parent = furniture, rotY = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function box(w, h, d, mat, x, y, z, parent, rotY = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent, rotY);
}

function rbox(w, h, d, r, mat, x, y, z, parent, rotY = 0) {
  return mesh(roundedBox(w, h, d, r), mat, x, y, z, parent, rotY);
}

function cyl(rt, rb, h, mat, x, y, z, parent, seg = 14) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent);
}

/* ------------------------------------------------------------------ *
 * 6. The building: floors, walls, windows, doors, ceiling
 * ------------------------------------------------------------------ */

// Floors
for (const r of ROOMS) {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  const map = r.floor === 'wood'
    ? woodFloorTexture(w, d)
    : tileFloorTexture(w, d, r.id === 'bathroom' ? 0.3 : 0.5);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: r.floor === 'wood' ? 0.55 : 0.35, metalness: 0.02 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);
  floor.receiveShadow = true;
  shell.add(floor);
}

// Walls, with skirting on the full height pieces
function buildWall(wall) {
  const { dir, at, from, to } = wall;
  const ops = wall.openings
    .map(([a, b, y0, y1]) => ({ a, b, y0, y1 }))
    .sort((p, q) => p.a - q.a);

  const pieces = [];
  let cur = from;
  for (const op of ops) {
    if (op.a > cur + 1e-4) pieces.push({ a: cur, b: op.a, y0: 0, y1: WALL_H, full: true });
    if (op.y0 > 1e-4) pieces.push({ a: op.a, b: op.b, y0: 0, y1: op.y0, full: false });
    if (op.y1 < WALL_H - 1e-4) pieces.push({ a: op.a, b: op.b, y0: op.y1, y1: WALL_H, full: false });
    cur = op.b;
  }
  if (cur < to - 1e-4) pieces.push({ a: cur, b: to, y0: 0, y1: WALL_H, full: true });

  for (const p of pieces) {
    const len = p.b - p.a;
    const h = p.y1 - p.y0;
    if (len < 0.002 || h < 0.002) continue;
    const geo = dir === 'x'
      ? new THREE.BoxGeometry(len, h, T)
      : new THREE.BoxGeometry(T, h, len);
    const m = new THREE.Mesh(geo, M.wall);
    const mid = (p.a + p.b) / 2;
    m.position.set(dir === 'x' ? mid : at, p.y0 + h / 2, dir === 'x' ? at : mid);
    m.castShadow = true;
    m.receiveShadow = true;
    shell.add(m);

    // anything that reaches down blocks the walker
    if (p.y0 < 1.4) {
      if (dir === 'x') addCollider(p.a, p.b, at - T / 2, at + T / 2);
      else addCollider(at - T / 2, at + T / 2, p.a, p.b);
    }

    // skirting along full height stretches
    if (p.full) {
      for (const side of [-1, 1]) {
        const off = at + side * (T / 2 + 0.011);
        if (dir === 'x') box(len, 0.1, 0.022, M.skirt, mid, 0.05, off, shell);
        else box(0.022, 0.1, len, M.skirt, off, 0.05, mid, shell);
      }
    }
  }
}
WALLS.forEach(buildWall);

// Windows: frame, sill, glass, mullions
for (const w of WINDOWS) {
  const inside = w.at > 0 ? -1 : 1;
  const len = w.to - w.from;
  const mid = (w.from + w.to) / 2;
  const h = w.y1 - w.y0;
  const depth = T + 0.04;

  if (w.dir === 'x') {
    box(len, 0.05, depth, M.frame, mid, w.y0, w.at, shell);
    box(len, 0.05, depth, M.frame, mid, w.y1, w.at, shell);
    box(0.05, h, depth, M.frame, w.from, w.y0 + h / 2, w.at, shell);
    box(0.05, h, depth, M.frame, w.to, w.y0 + h / 2, w.at, shell);
    box(len + 0.14, 0.035, 0.16, M.frame, mid, w.y0 - 0.005, w.at + inside * 0.09, shell);
    const panes = len > 1.6 ? 2 : 1;
    for (let i = 1; i <= panes; i++) {
      const x = w.from + (len * i) / (panes + 1);
      box(0.035, h, 0.05, M.frame, x, w.y0 + h / 2, w.at, shell);
    }
    const glass = box(len - 0.06, h - 0.06, 0.008, M.glass, mid, w.y0 + h / 2, w.at, shell);
    glass.castShadow = false;
  } else {
    box(depth, 0.05, len, M.frame, w.at, w.y0, mid, shell);
    box(depth, 0.05, len, M.frame, w.at, w.y1, mid, shell);
    box(depth, h, 0.05, M.frame, w.at, w.y0 + h / 2, w.from, shell);
    box(depth, h, 0.05, M.frame, w.at, w.y0 + h / 2, w.to, shell);
    const glass = box(0.008, h - 0.06, len - 0.06, M.glass, w.at, w.y0 + h / 2, mid, shell);
    glass.castShadow = false;
  }
}

// Doors: frame + leaf, most of them left ajar
for (const d of DOORS) {
  const len = d.to - d.from;
  const mid = (d.from + d.to) / 2;
  const leafH = 2.04;
  const frameMat = d.style === 'entry' ? M.doorEntry : M.frame;
  const leafMat = d.style === 'entry' ? M.doorEntry : M.doorInner;
  const leafW = len - 0.08;

  if (d.dir === 'z') {
    box(T + 0.04, 0.06, len, frameMat, d.at, leafH + 0.03, mid, shell);
    box(T + 0.04, leafH, 0.05, frameMat, d.at, leafH / 2, d.from, shell);
    box(T + 0.04, leafH, 0.05, frameMat, d.at, leafH / 2, d.to, shell);
  } else {
    box(len, 0.06, T + 0.04, frameMat, mid, leafH + 0.03, d.at, shell);
    box(0.05, leafH, T + 0.04, frameMat, d.from, leafH / 2, d.at, shell);
    box(0.05, leafH, T + 0.04, frameMat, d.to, leafH / 2, d.at, shell);
  }

  const hingeAt = d.hinge === 'from' ? d.from + 0.04 : d.to - 0.04;
  const dirSign = d.hinge === 'from' ? 1 : -1;
  const pivot = new THREE.Group();
  if (d.dir === 'z') pivot.position.set(d.at, 0, hingeAt);
  else pivot.position.set(hingeAt, 0, d.at);
  shell.add(pivot);

  const leaf = new THREE.Mesh(
    d.dir === 'z' ? new THREE.BoxGeometry(0.042, leafH, leafW) : new THREE.BoxGeometry(leafW, leafH, 0.042),
    leafMat
  );
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  if (d.dir === 'z') leaf.position.set(0, leafH / 2, (dirSign * leafW) / 2);
  else leaf.position.set((dirSign * leafW) / 2, leafH / 2, 0);
  pivot.add(leaf);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 10), M.handle);
  handle.rotation.z = Math.PI / 2;
  if (d.dir === 'z') handle.position.set(0.05, 1.02, dirSign * (leafW - 0.1));
  else handle.position.set(dirSign * (leafW - 0.1), 1.02, 0.05);
  handle.rotation.y = d.dir === 'z' ? 0 : Math.PI / 2;
  pivot.add(handle);

  const angle = d.open * d.swing * (d.dir === 'z' ? 1 : -1);
  pivot.rotation.y = d.dir === 'z' ? angle : angle;
  if (d.open < 0.02) pivot.rotation.y = 0;
}

// Ceiling and ceiling lights (hidden in orbit mode so you can see in)
{
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.08, 8.2), M.ceiling);
  ceiling.position.set(0, WALL_H + 0.04, 0);
  ceilingGroup.add(ceiling);

  const lamps = [
    { x: -3, z: 2, colour: 0xffe2bd, power: 7 },
    { x: 3, z: 2, colour: 0xffe6c6, power: 7 },
    { x: -3, z: -2, colour: 0xffe0b8, power: 6 },
    { x: 3, z: -2, colour: 0xfff0dc, power: 5 },
    { x: 0, z: 0, colour: 0xffe8c8, power: 5 },
  ];
  for (const l of lamps) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20), M.lamp);
    disc.position.set(l.x, WALL_H - 0.02, l.z);
    ceilingGroup.add(disc);
    const light = new THREE.PointLight(l.colour, l.power, 8, 2);
    light.position.set(l.x, WALL_H - 0.15, l.z);
    world.add(light);
  }
}

/* ------------------------------------------------------------------ *
 * 7. Furniture
 * ------------------------------------------------------------------ */

M.rug = new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 });
M.art1 = new THREE.MeshStandardMaterial({ map: artTexture(28), roughness: 0.85 });
M.art2 = new THREE.MeshStandardMaterial({ map: artTexture(198), roughness: 0.85 });
M.wallTile = new THREE.MeshStandardMaterial({ map: wallTileTexture(4, 1.4), roughness: 0.25 });

function plant(x, z, scale = 1, parent = furniture) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  cyl(0.17, 0.13, 0.34, M.pot, 0, 0.17, 0, g, 16);
  cyl(0.02, 0.025, 0.5, M.plantDark, 0, 0.55, 0, g, 8);
  const spots = [[0, 0.95, 0, 0.34], [0.16, 0.82, 0.1, 0.24], [-0.15, 0.86, -0.09, 0.22], [0.06, 1.12, -0.12, 0.2]];
  for (const [sx, sy, sz, r] of spots) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), M.plant);
    leaf.position.set(sx, sy, sz);
    leaf.scale.set(1, 0.72, 1);
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

function framedArt(mat, w, h, x, y, z, rotY = 0, parent = furniture) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(w + 0.06, h + 0.06, 0.035, M.woodDark, 0, 0, 0, g);
  box(w, h, 0.02, mat, 0, 0, 0.025, g);
  return g;
}

function tableLamp(x, y, z, parent) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  cyl(0.07, 0.09, 0.03, M.dark, 0, 0.015, 0, g, 12);
  cyl(0.012, 0.012, 0.26, M.metal, 0, 0.15, 0, g, 8);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 16, 1, true), M.lamp);
  shade.position.y = 0.32;
  g.add(shade);
  return g;
}

function diningChair(x, z, rotY, parent = furniture) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  rbox(0.44, 0.05, 0.44, 0.02, M.woodLight, 0, 0.45, 0, g);
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    cyl(0.016, 0.016, 0.45, M.woodDark, lx, 0.225, lz, g, 8);
  }
  rbox(0.42, 0.42, 0.05, 0.02, M.woodLight, 0, 0.68, -0.19, g);
  return g;
}

function armchair(x, z, rotY, parent = furniture) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  rbox(0.76, 0.28, 0.74, 0.05, M.fabric, 0, 0.34, 0, g);
  rbox(0.7, 0.16, 0.66, 0.06, M.fabricSoft, 0, 0.55, 0.02, g);
  rbox(0.76, 0.56, 0.16, 0.05, M.fabric, 0, 0.62, 0.3, g);
  rbox(0.14, 0.34, 0.66, 0.05, M.fabric, -0.31, 0.58, 0, g);
  rbox(0.14, 0.34, 0.66, 0.05, M.fabric, 0.31, 0.58, 0, g);
  for (const [lx, lz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
    cyl(0.022, 0.022, 0.2, M.woodDark, lx, 0.1, lz, g, 8);
  }
  return g;
}

/* --- living room ------------------------------------------------- */
function buildLiving() {
  // rug
  rbox(3.6, 0.02, 2.7, 0.008, M.rug, -2.95, 0.011, 2.05);

  // sofa, back to the west wall, facing the TV
  const s = new THREE.Group();
  s.position.set(-4.4, 0, 2.0);
  furniture.add(s);
  rbox(0.92, 0.3, 2.1, 0.05, M.fabric, 0, 0.34, 0, s);
  rbox(0.2, 0.64, 2.1, 0.05, M.fabric, -0.42, 0.68, 0, s);
  rbox(0.92, 0.46, 0.16, 0.05, M.fabric, 0, 0.52, -1.0, s);
  rbox(0.92, 0.46, 0.16, 0.05, M.fabric, 0, 0.52, 1.0, s);
  rbox(0.78, 0.15, 0.94, 0.06, M.fabric, 0.02, 0.55, -0.5, s);
  rbox(0.78, 0.15, 0.94, 0.06, M.fabric, 0.02, 0.55, 0.5, s);
  rbox(0.16, 0.42, 0.9, 0.06, M.fabricSoft, -0.28, 0.78, -0.5, s);
  rbox(0.16, 0.42, 0.9, 0.06, M.fabricSoft, -0.28, 0.78, 0.5, s);
  const pillow = rbox(0.32, 0.32, 0.12, 0.06, M.throw, -0.1, 0.74, -0.72, s);
  pillow.rotation.set(0.18, 0.3, 0.1);
  for (const [lx, lz] of [[-0.36, -0.95], [0.36, -0.95], [-0.36, 0.95], [0.36, 0.95]]) {
    cyl(0.025, 0.025, 0.2, M.woodDark, lx, 0.1, lz, s, 8);
  }

  // coffee table + props
  const t = new THREE.Group();
  t.position.set(-2.95, 0, 2.0);
  furniture.add(t);
  rbox(1.15, 0.055, 0.62, 0.02, M.woodMid, 0, 0.4, 0, t);
  rbox(0.95, 0.03, 0.44, 0.01, M.woodDark, 0, 0.16, 0, t);
  for (const [lx, lz] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) {
    cyl(0.02, 0.02, 0.38, M.woodDark, lx, 0.19, lz, t, 8);
  }
  box(0.24, 0.03, 0.17, M.book1, -0.2, 0.445, 0.02, t);
  box(0.22, 0.025, 0.16, M.book2, -0.19, 0.472, 0.03, t);
  cyl(0.09, 0.06, 0.07, M.ceramic, 0.26, 0.44, -0.02, t, 14);

  // TV wall
  box(1.9, 0.42, 0.4, M.woodDark, -3.0, 0.21, 0.28);
  box(1.86, 0.03, 0.36, M.woodMid, -3.0, 0.43, 0.28);
  box(1.38, 0.8, 0.045, M.screen, -3.0, 1.45, 0.14);
  box(1.46, 0.88, 0.03, M.dark, -3.0, 1.45, 0.11);

  armchair(-1.75, 3.0, -2.35);

  // floor lamp
  const lampG = new THREE.Group();
  lampG.position.set(-4.55, 0, 3.45);
  furniture.add(lampG);
  cyl(0.15, 0.17, 0.03, M.dark, 0, 0.015, 0, lampG, 16);
  cyl(0.014, 0.014, 1.5, M.metal, 0, 0.76, 0, lampG, 8);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.25, 0.26, 18, 1, true), M.lamp);
  shade.position.y = 1.6;
  lampG.add(shade);
  const bulb = new THREE.PointLight(0xffcfa0, 3.2, 4.5, 2);
  bulb.position.set(0, 1.52, 0);
  lampG.add(bulb);

  plant(-4.5, 0.62, 1.05);

  // bookshelf on the stub of wall beside the opening
  const bs = new THREE.Group();
  bs.position.set(-1.24, 0, 0.5);
  furniture.add(bs);
  box(0.26, 1.9, 0.9, M.woodMid, 0, 0.95, 0, bs);
  box(0.24, 1.86, 0.86, M.woodDark, 0, 0.95, 0, bs);
  for (let i = 0; i < 4; i++) {
    box(0.24, 0.02, 0.86, M.woodMid, 0, 0.32 + i * 0.44, 0, bs);
    for (let k = 0; k < 4; k++) {
      const mats = [M.book1, M.book2, M.book3, M.ceramic];
      const hh = 0.2 + Math.random() * 0.08;
      box(0.19, hh, 0.05 + Math.random() * 0.02, mats[k % 4],
        -0.01, 0.33 + i * 0.44 + hh / 2, -0.3 + k * 0.13, bs);
    }
  }

  framedArt(M.art1, 0.62, 0.8, -4.92, 1.75, 3.0, Math.PI / 2);
  framedArt(M.art2, 0.5, 0.64, -1.7, 1.7, 0.09, 0);
}

/* --- kitchen ----------------------------------------------------- */
function buildKitchen() {
  // base run along the east wall
  box(0.62, 0.86, 2.55, M.cabinet, 4.63, 0.43, 2.13);
  box(0.66, 0.045, 2.6, M.counter, 4.62, 0.885, 2.13);
  box(0.36, 0.7, 2.55, M.cabinet, 4.76, 1.98, 2.13);
  box(0.03, 0.52, 2.55, M.wallTile, 4.92, 1.2, 2.13);

  // sink + tap
  box(0.42, 0.02, 0.5, M.metal, 4.62, 0.9, 1.5);
  cyl(0.018, 0.018, 0.3, M.chrome, 4.86, 1.04, 1.5, furniture, 10);
  box(0.16, 0.02, 0.03, M.chrome, 4.79, 1.18, 1.5);

  // hob
  box(0.56, 0.015, 0.6, M.stone, 4.62, 0.905, 2.75);
  for (const [bx, bz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.16], [0.14, 0.16]]) {
    cyl(0.08, 0.08, 0.008, M.dark, 4.62 + bx, 0.915, 2.75 + bz, furniture, 12);
  }
  box(0.02, 0.62, 0.6, M.dark, 4.31, 0.5, 2.75);

  // fridge
  box(0.68, 1.85, 0.72, M.metal, 4.58, 0.925, 0.45);
  box(0.02, 0.5, 0.02, M.chrome, 4.22, 1.35, 0.45);
  box(0.68, 0.02, 0.72, M.dark, 4.58, 1.12, 0.45);

  // dining table + chairs
  const dt = new THREE.Group();
  dt.position.set(2.35, 0, 2.6);
  furniture.add(dt);
  rbox(1.2, 0.05, 0.8, 0.02, M.woodLight, 0, 0.73, 0, dt);
  for (const [lx, lz] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]]) {
    cyl(0.022, 0.022, 0.72, M.woodDark, lx, 0.36, lz, dt, 8);
  }
  diningChair(2.35, 1.85, 0);
  diningChair(2.35, 3.35, Math.PI);

  // pendant over the table
  cyl(0.006, 0.006, 0.55, M.dark, 2.35, 2.42, 2.6, furniture, 6);
  const pshade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.2, 18, 1, true), M.dark);
  pshade.position.set(2.35, 2.12, 2.6);
  furniture.add(pshade);
  const pb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.bulb);
  pb.position.set(2.35, 2.08, 2.6);
  furniture.add(pb);
  const plight = new THREE.PointLight(0xffdcb0, 2.6, 4, 2);
  plight.position.set(2.35, 2.0, 2.6);
  furniture.add(plight);

  // props
  cyl(0.075, 0.09, 0.14, M.chrome, 4.55, 0.98, 3.1, furniture, 12);
  box(0.03, 0.02, 0.34, M.woodLight, 4.55, 0.93, 1.95);
  cyl(0.11, 0.08, 0.09, M.ceramic, 4.6, 0.95, 2.3, furniture, 14);
  plant(1.35, 3.5, 0.85);
}

/* --- bedroom ----------------------------------------------------- */
function buildBedroom() {
  const bed = new THREE.Group();
  bed.position.set(-3.9, 0, -2.0);
  furniture.add(bed);
  box(0.09, 0.92, 1.78, M.woodDark, -0.98, 0.78, 0, bed);
  rbox(1.95, 0.26, 1.66, 0.04, M.woodDark, 0, 0.23, 0, bed);
  rbox(1.86, 0.22, 1.58, 0.06, M.linen, 0.02, 0.47, 0, bed);
  rbox(1.5, 0.13, 1.66, 0.06, M.duvet, 0.18, 0.6, 0, bed);
  rbox(0.42, 0.06, 1.7, 0.03, M.throw, 0.42, 0.65, 0, bed);
  rbox(0.5, 0.15, 0.64, 0.07, M.linen, -0.66, 0.6, -0.4, bed);
  rbox(0.5, 0.15, 0.64, 0.07, M.linen, -0.66, 0.6, 0.4, bed);

  for (const z of [-3.15, -0.85]) {
    box(0.44, 0.42, 0.44, M.woodMid, -4.68, 0.21, z);
    box(0.03, 0.03, 0.06, M.metal, -4.45, 0.28, z);
    tableLamp(-4.68, 0.42, z, furniture);
  }

  const wd = new THREE.Group();
  wd.position.set(-2.45, 0, -0.36);
  furniture.add(wd);
  box(1.5, 2.15, 0.58, M.woodMid, 0, 1.075, 0, wd);
  box(0.72, 2.08, 0.02, M.woodLight, -0.37, 1.07, 0.3, wd);
  box(0.72, 2.08, 0.02, M.woodLight, 0.37, 1.07, 0.3, wd);
  box(0.03, 0.18, 0.03, M.metal, -0.05, 1.1, 0.32, wd);
  box(0.03, 0.18, 0.03, M.metal, 0.05, 1.1, 0.32, wd);

  rbox(1.15, 0.02, 2.2, 0.008, M.rug, -2.35, 0.011, -2.0);

  cyl(0.014, 0.014, 2.6, M.metal, 0, 2.34, -3.78, furniture, 8).rotation.z = Math.PI / 2;
  const curtainL = box(0.55, 2.15, 0.06, M.curtain, -4.3, 1.28, -3.8);
  const curtainR = box(0.55, 2.15, 0.06, M.curtain, -1.9, 1.28, -3.8);
  curtainL.castShadow = false;
  curtainR.castShadow = false;

  framedArt(M.art2, 0.7, 0.52, -4.93, 1.72, -2.0, Math.PI / 2);
  plant(-1.35, -0.55, 0.8);
}

/* --- bathroom ---------------------------------------------------- */
function buildBathroom() {
  box(0.02, 1.4, 3.86, M.wallTile, 4.93, 0.7, -2.0);
  box(3.86, 1.4, 0.02, M.wallTile, 3.0, 0.7, -3.93);
  box(3.86, 1.4, 0.02, M.wallTile, 3.0, 0.7, -0.07);
  box(0.02, 1.4, 0.9, M.wallTile, 1.07, 0.7, -3.49);
  box(0.02, 1.4, 2.0, M.wallTile, 1.07, 0.7, -1.08);

  box(1.72, 0.08, 1.52, M.porcelain, 4.06, 0.04, -3.16);
  box(0.014, 1.95, 1.46, M.glass, 3.2, 1.0, -3.16, furniture).castShadow = false;
  box(1.62, 1.95, 0.014, M.glass, 4.06, 1.0, -2.4, furniture).castShadow = false;
  cyl(0.014, 0.014, 0.9, M.chrome, 4.88, 1.75, -3.4, furniture, 8);
  box(0.2, 0.02, 0.2, M.chrome, 4.76, 2.18, -3.4);
  cyl(0.02, 0.02, 0.3, M.chrome, 4.9, 1.35, -3.6, furniture, 8);

  box(0.18, 0.46, 0.44, M.porcelain, 1.18, 0.73, -3.45);
  const bowl = cyl(0.2, 0.17, 0.4, M.porcelain, 1.46, 0.2, -3.45, furniture, 18);
  bowl.scale.z = 1.15;
  const seat = cyl(0.22, 0.22, 0.045, M.porcelain, 1.46, 0.42, -3.45, furniture, 18);
  seat.scale.z = 1.15;

  box(1.1, 0.78, 0.48, M.woodMid, 2.15, 0.39, -0.32);
  box(1.14, 0.05, 0.52, M.counter, 2.15, 0.8, -0.32);
  cyl(0.19, 0.15, 0.13, M.porcelain, 2.15, 0.88, -0.32, furniture, 18);
  cyl(0.016, 0.016, 0.22, M.chrome, 2.15, 0.98, -0.14, furniture, 8);
  box(0.9, 0.66, 0.03, M.mirror, 2.15, 1.6, -0.07);
  box(0.86, 0.05, 0.05, M.lamp, 2.15, 2.0, -0.1);

  cyl(0.012, 0.012, 0.7, M.chrome, 4.86, 1.32, -1.6, furniture, 8).rotation.x = Math.PI / 2;
  box(0.04, 0.52, 0.52, M.towel, 4.83, 1.06, -1.6);
  rbox(0.9, 0.02, 0.6, 0.008, M.towel, 2.5, 0.011, -1.3);
}

/* --- hallway ----------------------------------------------------- */
function buildHall() {
  rbox(0.95, 0.015, 3.0, 0.006, M.rug, 0, 0.009, 0.4);

  const c = new THREE.Group();
  c.position.set(-0.76, 0, 0.4);
  furniture.add(c);
  box(0.3, 0.04, 1.05, M.woodMid, 0, 0.8, 0, c);
  for (const [lx, lz] of [[-0.11, -0.45], [0.11, -0.45], [-0.11, 0.45], [0.11, 0.45]]) {
    cyl(0.014, 0.014, 0.78, M.woodDark, lx, 0.39, lz, c, 8);
  }
  cyl(0.08, 0.06, 0.1, M.ceramic, 0, 0.87, -0.3, c, 14);
  box(0.03, 0.9, 0.62, M.mirror, -0.9, 1.55, 0.4);

  box(0.4, 0.42, 0.9, M.woodMid, 0.68, 0.21, 3.35);
  box(0.42, 0.03, 0.92, M.woodLight, 0.68, 0.44, 3.35);
  box(0.14, 0.07, 0.26, M.dark, 0.6, 0.035, 3.15);
  box(0.14, 0.07, 0.26, M.dark, 0.62, 0.035, 3.5);

  for (let i = 0; i < 3; i++) {
    cyl(0.014, 0.014, 0.09, M.metal, 0.92, 1.7, 2.55 + i * 0.3, furniture, 8).rotation.z = Math.PI / 2;
  }
  box(0.08, 0.85, 0.5, M.throw, 0.87, 1.25, 2.85);

  rbox(0.78, 0.014, 0.5, 0.005, M.rug, 0, 0.008, 3.6);
  plant(-0.7, -3.4, 0.75);
}

for (const k in M) if (M[k].isMeshStandardMaterial) M[k].envMapIntensity = 0.45;

buildLiving();
buildKitchen();
buildBedroom();
buildBathroom();
buildHall();

ceilingGroup.visible = false;

// a few solid pieces of furniture the walker cannot pass through
addCollider(-4.95, -3.9, 0.85, 3.15);     // sofa
addCollider(-3.6, -2.3, 1.65, 2.35);      // coffee table
addCollider(-4.95, -2.85, -2.9, -1.1);    // bed
addCollider(-3.25, -1.65, -0.68, -0.06);  // wardrobe
addCollider(-4.0, -2.0, 0.06, 0.5);       // tv unit
addCollider(4.3, 4.95, 0.85, 3.45);       // kitchen run
addCollider(4.2, 4.95, 0.05, 0.85);       // fridge
addCollider(1.75, 2.95, 2.2, 3.0);        // dining table
addCollider(3.2, 4.95, -3.95, -2.35);     // shower
addCollider(-2.2, -1.35, 2.55, 3.45);     // armchair

/* ------------------------------------------------------------------ *
 * 8. Camera rigs
 * ------------------------------------------------------------------ */

const orbit = {
  theta: 0.62,
  phi: 0.78,
  radius: 16.0,
  target: new THREE.Vector3(0, 0.55, 0),
};

const walk = {
  pos: new THREE.Vector3(0, EYE, 2.3),
  yaw: 0,
  pitch: -0.04,
};

let mode = 'orbit';
let tween = null;
let idle = true;

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();

const UP = new THREE.Vector3(0, 1, 0);

function poseAt(radius) {
  const sp = Math.sin(orbit.phi);
  tmpV.set(
    orbit.target.x + radius * sp * Math.sin(orbit.theta),
    orbit.target.y + radius * Math.cos(orbit.phi),
    orbit.target.z + radius * sp * Math.cos(orbit.theta)
  );
  tmpM.lookAt(tmpV, orbit.target, UP);
  tmpQ.setFromRotationMatrix(tmpM);
  return { pos: tmpV.clone(), quat: tmpQ.clone() };
}

function orbitPose() { return poseAt(orbit.radius); }

const FIT_CORNERS = [];
for (const x of [-5, 5]) for (const z of [-4, 4]) for (const y of [0, WALL_H]) FIT_CORNERS.push(new THREE.Vector3(x, y, z));

function fitOrbit() {
  const keepPos = camera.position.clone();
  const keepQuat = camera.quaternion.clone();
  let r = 7;
  for (; r <= 34; r += 0.5) {
    const p = poseAt(r);
    camera.position.copy(p.pos);
    camera.quaternion.copy(p.quat);
    camera.updateMatrixWorld();
    let ok = true;
    for (const c of FIT_CORNERS) {
      const v = c.clone().project(camera);
      if (v.z > 1 || Math.abs(v.x) > 0.97 || Math.abs(v.y) > 0.97) { ok = false; break; }
    }
    if (ok) break;
  }
  camera.position.copy(keepPos);
  camera.quaternion.copy(keepQuat);
  camera.updateMatrixWorld();
  return Math.min(r, 32);
}

function walkPose() {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(walk.pitch, walk.yaw, 0, 'YXZ'));
  return { pos: walk.pos.clone(), quat: q };
}

function setMode(next) {
  if (next === mode) return;
  const from = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  mode = next;
  ceilingGroup.visible = mode === 'walk';
  canvas.classList.toggle('is-walking', mode === 'walk');
  stickEl.hidden = mode !== 'walk';

  if (mode === 'walk') {
    // step inside from the front door
    walk.pos.set(0, EYE, 2.3);
    walk.yaw = 0;
    walk.pitch = -0.04;
  } else {
    orbit.target.set(walk.pos.x, 0.55, walk.pos.z);
    orbit.radius = Math.max(orbit.radius, 11);
  }
  const to = mode === 'walk' ? walkPose() : orbitPose();
  tween = { from, to, start: performance.now(), dur: 850 };

  for (const b of modeBtns) {
    const on = b.dataset.mode === mode;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  hint.textContent = mode === 'walk'
    ? 'Drag to look around, use the stick or WASD to walk'
    : 'Drag to orbit, pinch or scroll to zoom';
  hint.classList.remove('fade');
  showHint = true;
  hintTimer = 0;
}

/* ------------------------------------------------------------------ *
 * 9. Input
 * ------------------------------------------------------------------ */

const pointers = new Map();
let pinchDist = 0;

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [p, q] = [...pointers.values()];
    pinchDist = Math.hypot(p.x - q.x, p.y - q.y);
  }
  idle = false;
  if (showHint) { hint.classList.add('fade'); showHint = false; }
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;

  if (pointers.size >= 2) {
    if (mode === 'orbit') {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) orbit.radius = clamp(orbit.radius * (pinchDist / Math.max(1, d)), 5.5, 30);
      pinchDist = d;
    }
    return;
  }

  if (mode === 'orbit') {
    orbit.theta -= dx * 0.005;
    orbit.phi = clamp(orbit.phi - dy * 0.005, 0.12, 1.42);
  } else {
    walk.yaw -= dx * 0.0034;
    walk.pitch = clamp(walk.pitch - dy * 0.0034, -1.15, 1.15);
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', endPointer);

canvas.addEventListener('wheel', (e) => {
  if (mode !== 'orbit') return;
  e.preventDefault();
  orbit.radius = clamp(orbit.radius * (1 + e.deltaY * 0.0011), 5.5, 30);
}, { passive: false });

// double tap / double click to switch modes
let lastTap = 0;
canvas.addEventListener('pointerup', () => {
  const now = performance.now();
  if (now - lastTap < 300) setMode(mode === 'orbit' ? 'walk' : 'orbit');
  lastTap = now;
});

const keys = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyV') setMode(mode === 'orbit' ? 'walk' : 'orbit');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// on-screen stick
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('knob');
const stick = { x: 0, y: 0, id: null };

function stickMove(e) {
  const r = stickEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width * 0.42);
  let dy = (e.clientY - cy) / (r.height * 0.42);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  stick.x = dx;
  stick.y = dy;
  knobEl.style.transform = `translate(${dx * r.width * 0.3}px, ${dy * r.height * 0.3}px)`;
}

stickEl.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  stickEl.setPointerCapture(e.pointerId);
  stick.id = e.pointerId;
  stickMove(e);
});
stickEl.addEventListener('pointermove', (e) => {
  if (stick.id === e.pointerId) stickMove(e);
});
function stickEnd(e) {
  if (stick.id !== e.pointerId) return;
  stick.id = null;
  stick.x = 0;
  stick.y = 0;
  knobEl.style.transform = 'translate(0px, 0px)';
}
stickEl.addEventListener('pointerup', stickEnd);
stickEl.addEventListener('pointercancel', stickEnd);

const modeBtns = [...document.querySelectorAll('.seg-btn')];
for (const b of modeBtns) b.addEventListener('click', () => setMode(b.dataset.mode));

const hint = document.getElementById('hint');
let showHint = true;
let hintTimer = 0;

/* ------------------------------------------------------------------ *
 * 10. Floor plan overlay
 * ------------------------------------------------------------------ */

const planSvg = document.getElementById('plan-svg');
const planRoom = document.getElementById('plan-room');
const NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs) {
  const el = document.createElementNS(NS, name);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

for (const r of ROOMS) {
  planSvg.appendChild(svgEl('rect', {
    x: r.x0, y: r.z0, width: r.x1 - r.x0, height: r.z1 - r.z0,
    fill: 'rgba(255,255,255,0.13)',
  }));
}

for (const w of WALLS) {
  const ops = w.openings.map((o) => ({ a: o[0], b: o[1] })).sort((p, q) => p.a - q.a);
  let cur = w.from;
  const parts = [];
  for (const op of ops) {
    if (op.a > cur) parts.push([cur, op.a]);
    cur = op.b;
  }
  if (cur < w.to) parts.push([cur, w.to]);
  for (const [a, b] of parts) {
    planSvg.appendChild(svgEl('line', {
      x1: w.dir === 'x' ? a : w.at,
      y1: w.dir === 'x' ? w.at : a,
      x2: w.dir === 'x' ? b : w.at,
      y2: w.dir === 'x' ? w.at : b,
      stroke: '#e9e3d9',
      'stroke-width': 0.11,
      'stroke-linecap': 'butt',
      opacity: 0.85,
    }));
  }
}

const marker = svgEl('g', {});
const cone = svgEl('path', {
  d: 'M0 0 L-0.34 -0.78 A0.85 0.85 0 0 1 0.34 -0.78 Z',
  fill: 'rgba(216,162,95,0.30)',
});
const dot = svgEl('circle', {
  r: 0.2, fill: '#d8a25f', stroke: 'rgba(20,16,12,0.75)', 'stroke-width': 0.05,
});
marker.appendChild(cone);
marker.appendChild(dot);
planSvg.appendChild(marker);

/* ------------------------------------------------------------------ *
 * 11. Room labels
 * ------------------------------------------------------------------ */

const labelHost = document.getElementById('labels');
const labels = ROOMS.map((r) => {
  const el = document.createElement('div');
  el.className = 'label';
  el.textContent = r.name;
  labelHost.appendChild(el);
  return { el, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
});

const proj = new THREE.Vector3();

function roomAt(x, z) {
  for (const r of ROOMS) {
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.name;
  }
  return 'Outside';
}

/* ------------------------------------------------------------------ *
 * 12. Loop
 * ------------------------------------------------------------------ */

let lastInput = -1e9;
let planTimer = 0;
let hintTimer2 = 0;
let firstFrame = true;

function blocked(x, z) {
  const R = 0.3;
  for (const c of colliders) {
    if (x + R > c.minX && x - R < c.maxX && z + R > c.minZ && z - R < c.maxZ) return true;
  }
  return false;
}

function moveWalker(dt) {
  let fwd = 0;
  let str = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) str += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) str -= 1;
  fwd -= stick.y;
  str += stick.x;

  const len = Math.hypot(fwd, str);
  if (len < 0.03) return;
  if (len > 1) { fwd /= len; str /= len; }

  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4.0 : 2.35;
  const s = Math.sin(walk.yaw);
  const c = Math.cos(walk.yaw);
  const dx = (-s * fwd + c * str) * speed * dt;
  const dz = (-c * fwd - s * str) * speed * dt;

  if (!blocked(walk.pos.x + dx, walk.pos.z)) walk.pos.x += dx;
  if (!blocked(walk.pos.x, walk.pos.z + dz)) walk.pos.z += dz;
}

function updatePlan(now) {
  let mx, mz, deg;
  if (mode === 'walk') {
    mx = walk.pos.x;
    mz = walk.pos.z;
    deg = (-walk.yaw * 180) / Math.PI;
  } else {
    mx = orbit.target.x;
    mz = orbit.target.z;
    const fx = orbit.target.x - camera.position.x;
    const fz = orbit.target.z - camera.position.z;
    deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  }
  marker.setAttribute('transform', `translate(${mx.toFixed(2)} ${mz.toFixed(2)}) rotate(${deg.toFixed(1)})`);
  planRoom.textContent = mode === 'walk' ? roomAt(walk.pos.x, walk.pos.z) : '';
}

function updateLabels(w, h) {
  const show = mode === 'orbit';
  for (const l of labels) {
    if (!show) { l.el.classList.remove('on'); continue; }
    proj.set(l.x, 2.0, l.z).project(camera);
    const behind = proj.z > 1;
    const sx = (proj.x * 0.5 + 0.5) * w;
    const sy = (-proj.y * 0.5 + 0.5) * h;
    const inView = !behind && sx > 40 && sx < w - 40 && sy > 60 && sy < h - 60;
    l.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%,-50%)`;
    l.el.classList.toggle('on', inView);
  }
}

let prev = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;

  if (tween) {
    const k = Math.min(1, (now - tween.start) / tween.dur);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    camera.position.lerpVectors(tween.from.pos, tween.to.pos, e);
    camera.quaternion.slerpQuaternions(tween.from.quat, tween.to.quat, e);
    if (k >= 1) tween = null;
  } else if (mode === 'orbit') {
    if (now - lastInput > 9000) orbit.theta += dt * 0.07;
    const p = orbitPose();
    camera.position.copy(p.pos);
    camera.quaternion.copy(p.quat);
  } else {
    moveWalker(dt);
    const p = walkPose();
    camera.position.copy(p.pos);
    camera.quaternion.copy(p.quat);
  }

  const w = canvas.clientWidth;
  const h = canvas.clientHeight;

  planTimer += dt;
  if (planTimer > 0.06) { updatePlan(now); planTimer = 0; }
  updateLabels(w, h);

  hintTimer2 += dt;
  if (showHint && hintTimer2 > 8) { hint.classList.add('fade'); showHint = false; }

  renderer.render(scene, camera);
  if (!window.__info || window.__info.n > 40) window.__info = { n: 0, calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  window.__info.n++;

  if (firstFrame) {
    firstFrame = false;
    document.getElementById('loader').classList.add('gone');
    lastInput = performance.now();
  }
  requestAnimationFrame(frame);
}

let fitted = false;

function resize() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (!fitted) {
    const portrait = w / h < 0.85;
    orbit.theta = portrait ? 1.22 : 0.7;
    orbit.phi = portrait ? 0.52 : 0.72;
    orbit.radius = fitOrbit();
    fitted = true;
  }
}

addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));
canvas.addEventListener('pointerdown', () => { lastInput = performance.now(); });

resize();
const startPose = orbitPose();
camera.position.copy(startPose.pos);
camera.quaternion.copy(startPose.quat);
requestAnimationFrame(frame);
