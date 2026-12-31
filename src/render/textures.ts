import * as THREE from 'three';
import { rng } from '../core/math';

/** Painted textures, drawn once at load. Greyscale values are tinted by the material colour. */
function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
const grey = (v: number, a = 1) => `rgba(${v | 0},${v | 0},${(v * 0.97) | 0},${a})`;

function strokes(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, w: number, h: number, base: number, n: number, spread: number, slope = 0.5) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const sx = x + r() * w, sy = y + r() * h, len = 10 + r() * 46, a = (r() - 0.5) * slope;
    g.strokeStyle = grey(base + (r() - 0.5) * spread, 0.16 + r() * 0.2);
    g.lineWidth = 2 + r() * 10;
    g.beginPath(); g.moveTo(sx, sy);
    g.quadraticCurveTo(sx + len / 2, sy + a * len + (r() - 0.5) * 8, sx + len, sy + a * len);
    g.stroke();
  }
  g.restore();
}

function finish(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function masonry(seed = 3, rows = 7) {
  const { c, g } = canvas(1024, 1024);
  const r = rng(seed);
  g.fillStyle = grey(52); g.fillRect(0, 0, 1024, 1024);
  const rh = 1024 / rows, wide = 7 / rows;
  for (let j = 0; j < rows; j++) {
    let x = -r() * 120;
    const start = x;
    while (x < 1024 + start) {
      let w = (110 + r() * 170) * wide;
      if (1024 + start - x - w < 90) w = 1024 + start - x;
      const base = 118 + r() * 70;
      for (const ox of [0, 1024]) {
        const px = x + ox + 5, py = j * rh + 5, pw = w - 10, ph = rh - 10;
        g.fillStyle = grey(base);
        g.beginPath(); g.roundRect(px, py, pw, ph, 12 + r() * 12); g.fill();
        strokes(g, r, px, py, pw, ph, base, 34, 95);
        g.fillStyle = grey(225, 0.16); g.fillRect(px + 8, py + 2, pw - 16, 7);
        g.fillStyle = grey(8, 0.32); g.fillRect(px + 8, py + ph - 12, pw - 16, 10);
      }
      x += w;
    }
  }
  return finish(c);
}

/** Rounded field stones, large ones first, with moss in the gaps. */
export function fieldstone(seed = 6) {
  const { c, g } = canvas(1024, 1024), r = rng(seed);
  g.fillStyle = grey(44); g.fillRect(0, 0, 1024, 1024);
  const done: [number, number, number][] = [];
  for (let i = 0; i < 2600; i++) {
    const x = r() * 1024, y = r() * 1024, max = 120 - i * 0.045, near = Math.min(max, ...done.map(([a, b, q]) => Math.hypot(Math.min(Math.abs(a - x), 1024 - Math.abs(a - x)), Math.min(Math.abs(b - y), 1024 - Math.abs(b - y))) - q));
    if (near < 13) continue;
    done.push([x, y, near]);
    const base = 105 + r() * 85, n = 9, wob = Array.from({ length: n }, () => 0.86 + r() * 0.2);
    for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) {
      if (x + ox < -130 || x + ox > 1154 || y + oy < -130 || y + oy > 1154) continue;
      g.save();
      g.translate(x + ox, y + oy);
      g.beginPath();
      for (let k = 0; k <= n; k++) { const a = (k / n) * 6.283, q = (near - 4) * wob[k % n], a0 = ((k - 0.5) / n) * 6.283; if (k) g.quadraticCurveTo(Math.cos(a0) * q * 1.12, Math.sin(a0) * q * 1.12, Math.cos(a) * q, Math.sin(a) * q); else g.moveTo(q, 0); }
      g.fillStyle = grey(base); g.fill(); g.clip();
      const l = g.createLinearGradient(0, -near, 0, near);
      l.addColorStop(0, 'rgba(255,255,255,.2)'); l.addColorStop(0.5, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.45)');
      g.fillStyle = l; g.fillRect(-near, -near, near * 2, near * 2);
      g.restore();
    }
  }
  strokes(g, r, 0, 0, 1024, 1024, 120, 900, 120);
  return finish(c);
}

/** Cut rock: long uneven beds with drill marks. */
export function strata(seed = 8) {
  const { c, g } = canvas(1024, 1024), r = rng(seed);
  let y = 0;
  while (y < 1024) {
    const h = Math.min(1024 - y, 26 + r() * 105), base = 98 + r() * 90;
    g.fillStyle = grey(base); g.fillRect(0, y, 1024, h);
    strokes(g, r, 0, y, 1024, h, base, 70, 90, 0.05);
    g.fillStyle = grey(20, 0.55); g.fillRect(0, y + h - 5, 1024, 5);
    g.fillStyle = grey(240, 0.13); g.fillRect(0, y, 1024, 5);
    if (h > 60) for (let x = r() * 60; x < 1024; x += 46 + r() * 70) { g.fillStyle = grey(18, 0.4); g.fillRect(x, y + 4, 4 + r() * 3, h * (0.4 + r() * 0.5)); }
    y += h;
  }
  return finish(c);
}

/** Old plaster over small bricks, fallen away in patches. */
export function plaster(seed = 5) {
  const t = masonry(seed, 13), c = t.image as HTMLCanvasElement, g = c.getContext('2d')!, r = rng(seed + 1);
  const patch = canvas(1024, 1024);
  patch.g.fillStyle = grey(148); patch.g.fillRect(0, 0, 1024, 1024);
  strokes(patch.g, r, 0, 0, 1024, 1024, 148, 1500, 60, 2.5);
  for (let i = 0; i < 26; i++) { const x = r() * 1024; patch.g.fillStyle = grey(70, 0.12); patch.g.fillRect(x, 0, 4 + r() * 20, 1024); }
  patch.g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    const x = r() * 1024, y = r() * 1024, q = 35 + r() * 120;
    for (const ox of [-1024, 0, 1024]) { patch.g.beginPath(); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, d = q * (0.6 + ((Math.sin(k * 12.9 + i) + 1) / 2) * 0.55); patch.g.lineTo(x + ox + Math.cos(a) * d * 1.5, y + Math.sin(a) * d); } patch.g.fill(); }
  }
  g.drawImage(patch.c, 0, 0);
  t.needsUpdate = true;
  return t;
}

/** Roots grown over one another until they are the wall. */
export function roots(seed = 7) {
  const { c, g } = canvas(1024, 1024), r = rng(seed);
  g.fillStyle = grey(30); g.fillRect(0, 0, 1024, 1024);
  g.lineCap = 'round';
  for (let i = 0; i < 130; i++) {
    const x = r() * 1024, w = 60 * Math.pow(1 - i / 130, 0.8) + 7, base = 62 + (i / 130) * 95 + r() * 25, sway = 60 + r() * 150, p1 = r() * 6, n = 1 + Math.floor(r() * 2);
    for (const ox of [-1024, 0, 1024]) for (const [dw, v, dx] of [[8, 14, 0], [0, base, 0], [-w * 0.55, base + 34, -w * 0.16]] as const) {
      if (w + dw <= 1) continue;
      g.strokeStyle = grey(v, dw ? 0.75 : 1); g.lineWidth = w + dw;
      g.beginPath();
      for (let y = -20; y <= 1044; y += 24) { const px = x + ox + dx + Math.sin((y / 1024) * 6.283 * n + p1) * sway * 0.6; if (y < 0) g.moveTo(px, y); else g.lineTo(px, y); }
      g.stroke();
    }
  }
  strokes(g, r, 0, 0, 1024, 1024, 95, 1100, 110, 4);
  return finish(c);
}

/** Cracks that still glow. White on black, used as an emissive map. */
export function cracks(seed = 4) {
  const { c, g } = canvas(1024, 1024), r = rng(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9; i++) {
    let x = 80 + r() * 860, y = 80 + r() * 860, a = r() * 6.3;
    for (let k = 0; k < 12; k++) {
      const nx = x + Math.cos(a) * (12 + r() * 26), ny = y + Math.sin(a) * (12 + r() * 26);
      for (const [w, al] of [[13, 0.1], [2.6, 0.9 - k * 0.06]]) { g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); }
      x = nx; y = ny; a += (r() - 0.5) * 1.3;
    }
  }
  return finish(c);
}

type Carving = 'light' | 'climb' | 'two' | 'stone' | 'lamp' | 'night' | 'lost' | 'ring';
/** Pictures the keepers cut into the walls: how things work, and what happened. */
export function carving(kind: Carving) {
  const { c, g } = canvas(512, 384);
  g.lineCap = g.lineJoin = 'round';
  const line = (pts: number[][], w = 9) => { for (const [o, col, lw] of [[4, 'rgba(6,5,4,.85)', w + 3], [0, 'rgba(236,220,190,.82)', w * 0.8]] as const) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + o, y + o) : g.moveTo(x + o, y + o))); g.stroke(); } };
  const ring = (x: number, y: number, q: number, w = 9, from = 0, to = 6.3) => line(Array.from({ length: 25 }, (_, i) => { const a = from + ((to - from) * i) / 24; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }), w);
  const person = (x: number, y: number, s = 1, arms = 0) => {
    line([[x - 21 * s, y], [x - 13 * s, y - 48 * s], [x, y - 88 * s], [x + 13 * s, y - 48 * s], [x + 21 * s, y], [x - 21 * s, y]], 7);
    ring(x, y - 62 * s, 7 * s, 5);
    if (arms) line([[x + 8 * s, y - 42 * s], [x + 34 * s * arms, y - (arms > 1 ? 92 : 52) * s]], 7);
  };
  const lantern = (x: number, y: number) => { line([[x - 9, y], [x - 9, y - 22], [x, y - 32], [x + 9, y - 22], [x + 9, y], [x - 9, y]], 6); for (let i = 0; i < 5; i++) { const a = -0.3 - i * 0.65; line([[x + Math.cos(a) * 28, y - 14 + Math.sin(a) * 28], [x + Math.cos(a) * 41, y - 14 + Math.sin(a) * 41]], 5); } };
  const box = (x: number, y: number, s: number) => line([[x, y], [x, y - s], [x + s, y - s], [x + s, y], [x, y]]);
  const ground = () => line([[30, 330], [482, 330]], 7);
  const dash = (x0: number, y0: number, x1: number, y1: number) => { for (let i = 0; i < 6; i++) line([[x0 + (x1 - x0) * (i / 6), y0 + (y1 - y0) * (i / 6)], [x0 + (x1 - x0) * ((i + 0.5) / 6), y0 + (y1 - y0) * ((i + 0.5) / 6)]], 5); };
  if (kind === 'light') { ground(); lantern(92, 330); box(170, 330, 62); dash(100, 300, 330, 178); line([[312, 178], [468, 178]], 15); person(400, 170, 0.9); }
  if (kind === 'climb') { ground(); line([[300, 330], [300, 120], [480, 120]]); person(262, 214, 0.95, 1.35); person(400, 112, 0.8); line([[196, 300], [214, 238]], 6); line([[204, 246], [214, 236], [222, 250]], 6); }
  if (kind === 'stone') { ground(); person(150, 330, 1, 1.1); box(188, 330, 84); line([[312, 288], [392, 288]], 7); line([[370, 270], [394, 288], [370, 306]], 7); }
  if (kind === 'two') { line([[30, 330], [230, 330]], 7); lantern(60, 330); box(112, 330, 46); box(180, 330, 46); line([[258, 196], [342, 196]], 14); line([[384, 196], [474, 196]], 14); person(300, 188, 0.75); }
  if (kind === 'lamp') { ground(); line([[256, 330], [256, 170]], 8); lantern(256, 168); for (const x of [120, 392]) person(x, 330, 0.95); lantern(168, 330); lantern(346, 330); }
  if (kind === 'night') { ground(); for (let i = 0; i < 7; i++) ring(120 + i * 6, 208, 40 + i * 21, 6, 1.9 + i * 0.05, 4.4); for (let i = 0; i < 5; i++) { ring(74 + (i % 2) * 32, 128 + i * 38, 4, 6); ring(90 + (i % 2) * 32, 128 + i * 38, 4, 6); } person(392, 330, 1, 1.1); lantern(432, 280); }
  if (kind === 'lost') { ground(); for (let i = 0; i < 4; i++) { person(86 + i * 104, 330, 0.92); line([[92 + i * 104, 334], [140 + i * 104, 372]], 13); } g.clearRect(396, 0, 116, 326); dash(398, 330, 398, 236); }
  if (kind === 'ring') { ground(); ring(256, 206, 122, 17, 2.7, 9.9); lantern(256, 326); person(140, 330, 0.8); person(94, 330, 1); person(388, 330, 1); person(436, 330, 0.9); }
  return finish(c);
}

/** A keeper's outline: long cloak, deep hood, one arm that used to hold a lantern. */
export function keeper(variant = 0) {
  const { c, g } = canvas(256, 512);
  g.fillStyle = '#fff';
  const lean = (variant % 3) * 5 - 5, w = 60 + (variant % 2) * 12;
  g.beginPath();
  g.moveTo(128 - w, 508);
  for (let i = 0; i <= 8; i++) g.lineTo(128 - w + (w * 2 * i) / 8, 508 - (i % 2) * 16);
  g.quadraticCurveTo(128 + w * 0.82, 300, 128 + 38 + lean, 178);
  g.quadraticCurveTo(128 + 58 + lean, 118, 128 + 26 + lean, 62);
  g.quadraticCurveTo(128 + lean, 20, 128 - 30 + lean, 66);
  g.quadraticCurveTo(128 - 56 + lean, 120, 128 - 40 + lean, 180);
  g.quadraticCurveTo(128 - w * 0.86, 300, 128 - w, 508);
  g.fill();
  if (variant % 2 === 0) { g.lineWidth = 20; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(158, 220); g.quadraticCurveTo(200, 262, 206, 312); g.stroke(); }
  return finish(c, false);
}

export function painted(seed: number, base: number, spread: number, slope = 0.5) {
  const { c, g } = canvas(512, 512);
  const r = rng(seed);
  g.fillStyle = grey(base); g.fillRect(0, 0, 512, 512);
  strokes(g, r, -40, -40, 600, 600, base, 900, spread, slope);
  return finish(c);
}

/** Tileable soft cloud, used for mist. */
export function cloud(seed = 9) {
  const { c, g } = canvas(512, 256);
  const r = rng(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const x = r() * 512, y = 60 + r() * 136, rad = 24 + r() * 62;
    for (const ox of [-512, 0, 512]) {
      const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,.17)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
    }
  }
  return finish(c, false);
}

export function glow() {
  const { c, g } = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return finish(c, false);
}
