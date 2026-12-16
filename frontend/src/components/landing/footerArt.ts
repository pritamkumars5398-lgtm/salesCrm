/**
 * The footer's grainy brand-green particle "mountain", plus its hover effect.
 *
 * The whole mountain is painted once into a static bitmap (per size / theme).
 * On hover only a small square around the cursor is repainted each frame:
 * particles in it are pushed out and swirled around the cursor, brighten, and
 * a few turn yellow. The push falls to zero inside the square, so the edges of
 * the repaint match the static picture exactly. When the cursor leaves, the
 * effect eases out and the loop stops, so an idle footer costs nothing.
 */

type RGB = [number, number, number];

const HOVER_RADIUS = 100; // css px
const PUSH = 18; // css px at the cursor
const SWIRL = 9; // css px of sideways drift

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reads a globals.css colour token (hex) off an element, with a fallback. */
function token(el: Element, name: string, fallback: RGB): RGB {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

type Field = {
  w: number;
  h: number;
  dpr: number;
  n: number;
  x: Float32Array;
  y: Float32Array;
  size: Float32Array;
  rgb: Uint8Array; // 3 per particle
  alpha: Float32Array;
  spark: Uint8Array; // 1 = may turn yellow on hover
  accent: RGB;
  cell: number;
  cols: number;
  rows: number;
  cellStart: Int32Array; // cols*rows+1 offsets into `order`
  order: Int32Array;
};

function buildField(canvas: HTMLCanvasElement, w: number, h: number, dpr: number): Field {
  const mid = token(canvas, "--sos-primary", [31, 122, 58]);
  const light = token(canvas, "--sos-primary-light", [47, 155, 74]);
  const accent = token(canvas, "--sos-accent", [245, 213, 71]);
  const base = mix(light, [255, 255, 255], 0.22); // lifts the darker light-theme tokens

  const rand = mulberry32(7);
  const cx = w / 2;
  const spread = w < 700 ? w * 0.34 : Math.min(w * 0.3, 380);
  const cols = 90;
  const jag: number[] = [];
  for (let i = 0; i <= cols; i++) jag.push(rand());
  const ridge = (px: number) => {
    const u = px / w;
    const d = (px - cx) / spread;
    const hump = Math.exp(-d * d);
    const peaks = 0.16 * Math.sin(u * 31 + 1.3) + 0.1 * Math.sin(u * 71 + 0.4) + 0.06 * Math.sin(u * 149 + 2.1);
    const f = Math.min(cols, Math.max(0, u * cols));
    const i0 = Math.floor(f);
    const i1 = Math.min(cols, i0 + 1);
    const noise = (jag[i0] + (jag[i1] - jag[i0]) * (f - i0) - 0.5) * 0.1;
    return h - Math.max(0, hump * (0.78 + peaks + noise)) * h * 0.92;
  };
  // Soft fade towards the sides and the very bottom, so nothing ends in a hard edge.
  const edge = Math.min(spread * 1.6, w * 0.28);
  const fade = (px: number, py: number) =>
    smooth(0, edge, Math.min(px, w - px)) * (1 - 0.55 * smooth(h * 0.82, h, py));

  const area = w * h;
  const bodyCount = Math.round(area / 2.2);
  const speckCount = Math.round(area / 500);
  const max = bodyCount + speckCount;
  const x = new Float32Array(max);
  const y = new Float32Array(max);
  const size = new Float32Array(max);
  const rgb = new Uint8Array(max * 3);
  const alpha = new Float32Array(max);
  const spark = new Uint8Array(max);
  let n = 0;
  const push = (px: number, py: number, c: RGB, a: number, s: number, sp: boolean) => {
    if (a <= 0.01) return;
    x[n] = px;
    y[n] = py;
    size[n] = s;
    rgb[n * 3] = c[0];
    rgb[n * 3 + 1] = c[1];
    rgb[n * 3 + 2] = c[2];
    alpha[n] = Math.min(1, a);
    spark[n] = sp ? 1 : 0;
    n++;
  };

  // Body: brand green at the grainy ridge, lighter towards the base.
  for (let i = 0; i < bodyCount; i++) {
    const px = rand() * w;
    const top = ridge(px);
    if (top >= h - 1) continue;
    const py = top + (h - top) * Math.pow(rand(), 0.9);
    const depth = (py - top) / Math.max(1, h - top);
    if (rand() > 0.45 + depth * 0.55) continue;
    const tone = depth < 0.5 ? mix(mid, light, depth * 2) : mix(light, base, (depth - 0.5) * 2);
    const a = (0.4 + rand() * 0.55 * (0.5 + depth * 0.5)) * fade(px, py);
    const s = rand() < 0.08 ? 1.6 : rand() < 0.5 ? 1.1 : 0.7;
    push(px, py, tone, a, s, rand() < 0.1);
  }

  // Speckles off the ridge, a few in the yellow accent near the peaks.
  for (let i = 0; i < speckCount; i++) {
    const px = rand() * w;
    const top = ridge(px);
    const nearRidge = rand() < 0.7;
    const py = nearRidge ? top - Math.pow(rand(), 2) * h * 0.25 : rand() * h;
    if (py < 0) continue;
    const peak = nearRidge && top < h * 0.45 && rand() < 0.22;
    const a = (peak ? 0.55 + rand() * 0.4 : 0.15 + rand() * 0.45) * fade(px, Math.min(py, h));
    push(px, py, peak ? accent : light, a, peak ? 1.7 : rand() < 0.15 ? 1.8 : 1, true);
  }

  // Bin particles into a grid so a hover repaint only visits nearby ones.
  const cell = 32;
  const gc = Math.ceil(w / cell) + 1;
  const gr = Math.ceil(h / cell) + 1;
  const counts = new Int32Array(gc * gr + 1);
  const cellOf = (i: number) =>
    Math.min(gr - 1, Math.max(0, Math.floor(y[i] / cell))) * gc + Math.min(gc - 1, Math.max(0, Math.floor(x[i] / cell)));
  for (let i = 0; i < n; i++) counts[cellOf(i) + 1]++;
  for (let c = 1; c <= gc * gr; c++) counts[c] += counts[c - 1];
  const cellStart = counts.slice();
  const fill = counts.slice();
  const order = new Int32Array(n);
  for (let i = 0; i < n; i++) order[fill[cellOf(i)]++] = i;

  return { w, h, dpr, n, x, y, size, rgb, alpha, spark, accent, cell, cols: gc, rows: gr, cellStart, order };
}

/** Paints one square particle into an RGBA buffer with normal "over" blending. */
function blit(
  buf: Uint8ClampedArray, bw: number, bh: number, ox: number, oy: number,
  px: number, py: number, sz: number, r: number, g: number, b: number, a: number,
) {
  const x0 = Math.floor(px) - ox;
  const y0 = Math.floor(py) - oy;
  // Whole pixels only, so scale alpha by the covered area to keep the same
  // brightness the old anti-aliased drawing had.
  const s = Math.max(1, Math.ceil(sz));
  a = Math.min(1, a * ((sz * sz) / (s * s)));
  for (let yy = y0; yy < y0 + s; yy++) {
    if (yy < 0 || yy >= bh) continue;
    for (let xx = x0; xx < x0 + s; xx++) {
      if (xx < 0 || xx >= bw) continue;
      const i = (yy * bw + xx) * 4;
      const da = buf[i + 3] / 255;
      const keep = da * (1 - a);
      const oa = a + keep;
      buf[i] = (r * a + buf[i] * keep) / oa;
      buf[i + 1] = (g * a + buf[i + 1] * keep) / oa;
      buf[i + 2] = (b * a + buf[i + 2] * keep) / oa;
      buf[i + 3] = oa * 255;
    }
  }
}

export type MountainArt = {
  /** Cursor position in canvas css px, or null when it leaves. */
  setPointer: (p: { x: number; y: number } | null) => void;
  redraw: () => void;
  destroy: () => void;
};

export function createMountainArt(canvas: HTMLCanvasElement): MountainArt {
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let field: Field | null = null;
  let still: ImageData | null = null;
  let target: { x: number; y: number } | null = null;
  let cur = { x: 0, y: 0 };
  let strength = 0; // 0..1, eases in on hover and out on leave
  let raf = 0;
  let prev: [number, number, number, number] | null = null; // last repainted square, device px
  let patch: ImageData | null = null;
  let t0 = 0;

  function redraw() {
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    field = buildField(canvas, w, h, dpr);
    still = ctx.createImageData(canvas.width, canvas.height);
    const f = field;
    const buf = still.data;
    for (let i = 0; i < f.n; i++) {
      blit(buf, canvas.width, canvas.height, 0, 0, f.x[i] * dpr, f.y[i] * dpr, f.size[i] * dpr,
        f.rgb[i * 3], f.rgb[i * 3 + 1], f.rgb[i * 3 + 2], f.alpha[i]);
    }
    ctx.putImageData(still, 0, 0);
    prev = null;
    patch = null;
  }

  function frame(now: number) {
    raf = 0;
    if (!ctx || !field || !still) return;
    const f = field;
    const dpr = f.dpr;

    if (target) {
      cur.x += (target.x - cur.x) * 0.22;
      cur.y += (target.y - cur.y) * 0.22;
    }
    strength += ((target ? 1 : 0) - strength) * 0.1;

    // Put back the square painted last frame.
    if (prev) ctx.putImageData(still, 0, 0, prev[0], prev[1], prev[2], prev[3]);
    prev = null;

    if (strength < 0.004 && !target) {
      strength = 0;
      return; // settled: the static picture is back, stop the loop
    }

    const R = HOVER_RADIUS;
    const pad = 4;
    const W = canvas.width;
    const H = canvas.height;
    const rx = Math.max(0, Math.floor((cur.x - R - pad) * dpr));
    const ry = Math.max(0, Math.floor((cur.y - R - pad) * dpr));
    const rw = Math.min(W, Math.ceil((cur.x + R + pad) * dpr)) - rx;
    const rh = Math.min(H, Math.ceil((cur.y + R + pad) * dpr)) - ry;
    if (rw > 0 && rh > 0) {
      if (!patch || patch.width !== rw || patch.height !== rh) patch = ctx.createImageData(rw, rh);
      const buf = patch.data;
      buf.fill(0);
      const move = reduceMotion.matches ? 0 : 1;
      const spin = ((now - t0) / 1000) * 0.6;
      const c0 = Math.max(0, Math.floor(rx / dpr / f.cell) - 1);
      const c1 = Math.min(f.cols - 1, Math.floor((rx + rw) / dpr / f.cell) + 1);
      const r0 = Math.max(0, Math.floor(ry / dpr / f.cell) - 1);
      const r1 = Math.min(f.rows - 1, Math.floor((ry + rh) / dpr / f.cell) + 1);
      const [ar, ag, ab] = f.accent;
      for (let gy = r0; gy <= r1; gy++) {
        for (let gx = c0; gx <= c1; gx++) {
          const c = gy * f.cols + gx;
          for (let k = f.cellStart[c]; k < f.cellStart[c + 1]; k++) {
            const i = f.order[k];
            let px = f.x[i];
            let py = f.y[i];
            let r = f.rgb[i * 3];
            let g = f.rgb[i * 3 + 1];
            let b = f.rgb[i * 3 + 2];
            let a = f.alpha[i];
            const dx = px - cur.x;
            const dy = py - cur.y;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < R) {
              const k1 = 1 - d / R;
              const fall = k1 * k1 * strength;
              if (move && d > 0.01) {
                const ux = dx / d;
                const uy = dy / d;
                const wob = Math.sin(spin + i * 0.7) * 0.35 + 1;
                px += (ux * PUSH - uy * SWIRL * wob) * fall;
                py += (uy * PUSH + ux * SWIRL * wob) * fall;
              }
              // Glow: brighter and lighter near the cursor.
              a = Math.min(1, a * (1 + 1.4 * fall) + 0.2 * fall);
              const lift = Math.min(1, fall * 0.75);
              r += (230 - r) * lift;
              g += (255 - g) * lift;
              b += (225 - b) * lift;
              if (f.spark[i] && k1 > 0.2) {
                const y2 = Math.min(1, fall * 2.4);
                r += (ar - r) * y2;
                g += (ag - g) * y2;
                b += (ab - b) * y2;
              }
            }
            blit(buf, rw, rh, rx, ry, px * dpr, py * dpr, f.size[i] * dpr, r, g, b, a);
          }
        }
      }
      ctx.putImageData(patch, rx, ry);
      prev = [rx, ry, rw, rh];
    }
    // Cursor resting and the effect fully in: keep this frame and sleep until
    // the next pointer move, so a still mouse costs nothing.
    const resting =
      target && Math.abs(target.x - cur.x) < 0.3 && Math.abs(target.y - cur.y) < 0.3 && strength > 0.995;
    if (!resting) raf = requestAnimationFrame(frame);
  }

  function setPointer(p: { x: number; y: number } | null) {
    if (p && !target && strength === 0) {
      cur = { ...p };
      t0 = performance.now();
    }
    target = p;
    if (!raf && field) raf = requestAnimationFrame(frame);
  }

  return {
    setPointer,
    redraw: () => {
      cancelAnimationFrame(raf);
      raf = 0;
      redraw();
      if (target || strength > 0) raf = requestAnimationFrame(frame);
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}
