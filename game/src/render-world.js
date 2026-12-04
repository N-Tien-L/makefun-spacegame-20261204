// World rendering: pre-baked nebula, spectral starfield tiles and lit planet sprites, then the
// live sector layer (graticule, zones, bodies, rings, belts, hazards, sites, scan waves, brackets).
import { COLORS, FONT, MONO, TIERS } from './config.js';
import { cellNoise, clamp, createRng, fbm, smoothstep, valueNoise } from './random.js';

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const NEB = 600, NEB_SCALE = 4.4, TILE = 1024;

function bakeNebula(seed) {
  const c = canvasOf(NEB, NEB), g = c.getContext('2d'), img = g.createImageData(NEB, NEB), d = img.data;
  for (let y = 0; y < NEB; y++) {
    for (let x = 0; x < NEB; x++) {
      const u = (x / NEB) * 5.2, v = (y / NEB) * 5.2;
      const q = fbm(u, v, seed + 1, 4);
      const r = fbm(u + 3.2 * q, v + 3.2 * q - 1.3, seed + 2, 5);
      const teal = fbm(u * 1.5 + 9 - q, v * 1.5 + 2 * q, seed + 3, 5);
      const vio = fbm(u * 0.6 + 4, v * 0.6, seed + 4, 3);
      const lane = smoothstep(0.5, 0.78, r), dark = smoothstep(0.52, 0.66, q) * 0.5;
      const wisp = smoothstep(0.56, 0.82, teal);
      const base = 0.6 + vio * 0.8;
      let R = 6 * base + 255 * lane * 0.3 + 30 * vio * vio;
      let G = 8 * base + 165 * lane * 0.27 + 205 * wisp * 0.22;
      let B = 28 * base + 70 * lane * 0.15 + 200 * wisp * 0.24 + 40 * vio * vio;
      const k = 1 - dark * (0.4 + lane * 0.4);
      const i = (y * NEB + x) * 4;
      d[i] = R * k; d[i + 1] = G * k; d[i + 2] = B * k; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function bakeStarLayers(seed) {
  const rng = createRng(seed * 31 + 5);
  const hues = ['#9fbcff', '#cfe0ff', '#ffffff', '#fff3dc', '#ffd9a0', '#ffb08a'];
  return [[1100, 0.5, 1.1, 0.025], [380, 0.8, 1.7, 0.06], [110, 1.1, 2.6, 0.13]].map(([n, s0, s1, parallax], li) => {
    const c = canvasOf(TILE, TILE), g = c.getContext('2d');
    for (let i = 0; i < n; i++) {
      const x = rng.range(0, TILE), y = rng.range(0, TILE), s = rng.range(s0, s1) * (rng.chance(0.04) ? 1.8 : 1);
      g.fillStyle = rng.pick(hues);
      g.globalAlpha = rng.range(0.35, 1);
      if (s > 1.6) {
        const gr = g.createRadialGradient(x, y, 0, x, y, s * 3.5);
        gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - s * 4, y - s * 4, s * 8, s * 8);
        g.fillStyle = rng.pick(hues);
        if (li === 2 && rng.chance(0.3)) { g.fillRect(x - s * 4, y - 0.5, s * 8, 1); g.fillRect(x - 0.5, y - s * 4, 1, s * 8); }
      }
      g.beginPath(); g.arc(x, y, s * 0.6, 0, 6.283); g.fill();
    }
    return { canvas: c, parallax };
  });
}

/** Per-pixel sphere: procedural albedo, star-facing terminator, Fresnel limb, emissive magma. */
function bakePlanet(body, seed) {
  const R = body.r, S = Math.ceil(R * 2) + 4, c = canvasOf(S, S), g = c.getContext('2d');
  const img = g.createImageData(S, S), d = img.data, cx = S / 2;
  let lx = -body.x, ly = -body.y; const ll = Math.hypot(lx, ly) || 1;
  lx = (lx / ll) * 0.88; ly = (ly / ll) * 0.88; const lz = 0.48;
  const atmo = body.atmo, sd = seed + body.r * 3;
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const nx = (px + 0.5 - cx) / R, ny = (py + 0.5 - cx) / R, d2 = nx * nx + ny * ny;
      if (d2 > 1.02) continue;
      const nz = Math.sqrt(Math.max(0, 1 - d2)), lon = Math.atan2(nx, nz), lat = Math.asin(clamp(ny, -1, 1));
      let r = 0, gg = 0, b = 0, er = 0, eg = 0, eb = 0, spec = 0;
      if (body.kind === 'gas') {
        const turb = fbm(lon * 1.6, lat * 9, sd, 5);
        const band = lat * 7.5 + (turb - 0.5) * 1.8 + Math.sin(lon * 3 + lat * 20) * 0.08;
        const t = 0.5 + 0.5 * Math.sin(band * 2.3), t2 = fbm(lon * 3, lat * 14, sd + 5, 4);
        r = 150 + 105 * t; gg = 78 + 135 * t * (0.6 + 0.4 * t2); b = 44 + 120 * t * t * t2;
        const sx = (lon - 0.35) / 0.32, sy = (lat - 0.32) / 0.13, sr = sx * sx + sy * sy;
        if (sr < 1) { const k = (1 - sr) * (0.6 + 0.4 * Math.sin(Math.atan2(sy, sx) * 3 + sr * 9)); r += (230 - r) * k; gg += (110 - gg) * k; b += (60 - b) * k; }
      } else if (body.kind === 'ocean') {
        const h = fbm(lon * 1.9 + 3, lat * 1.9, sd, 6);
        if (h > 0.6) { const k = smoothstep(0.6, 0.75, h); r = 70 + 120 * k; gg = 130 + 40 * k; b = 80 + 30 * k; }
        else { const k = smoothstep(0.25, 0.6, h); r = 6 + 30 * k; gg = 38 + 100 * k; b = 92 + 90 * k; spec = 1; }
        if (Math.abs(lat) > 1.18) { r = 235; gg = 245; b = 255; spec = 0; }
        const cl = smoothstep(0.5, 0.74, fbm(lon * 2.6 + Math.sin(lat * 5) * 0.7, lat * 5.2, sd + 50, 5));
        r += (245 - r) * cl; gg += (250 - gg) * cl; b += (255 - b) * cl; spec *= 1 - cl;
      } else if (body.kind === 'volcanic') {
        const n = fbm(lon * 3, lat * 3, sd, 5);
        r = 46 + 80 * n; gg = 34 + 56 * n; b = 32 + 44 * n;
        const cr = cellNoise(lon * 2.4, lat * 2.4, sd + 3);
        if (cr.d < 0.3 && cr.id > 0.35) { const k = cr.d / 0.3; const m = k < 0.8 ? 0.6 + k * 0.3 : 1.35; r *= m; gg *= m; b *= m; }
        const rn = Math.abs(fbm(lon * 2.6, lat * 2.6, sd + 9, 5) - 0.5);
        const f = smoothstep(0.04, 0.0, rn);
        er = 255 * f; eg = 95 * f + 120 * f * f; eb = 25 * f * f;
      } else if (body.kind === 'ice') {
        const cell = cellNoise(lon * 3.2, lat * 3.2, sd);
        const frost = fbm(lon * 4, lat * 4, sd + 2, 4);
        const k = 0.72 + 0.28 * cell.id;
        r = (175 + 60 * frost) * k; gg = (220 + 30 * frost) * k; b = 250 * k;
        const crack = smoothstep(0.07, 0.0, cell.edge);
        r -= 110 * crack; gg -= 60 * crack; b -= 10 * crack;
        eg = 70 * crack; eb = 110 * crack; spec = 0.6;
      }
      const ndl = nx * lx + ny * ly + nz * lz;
      const term = smoothstep(-0.16, 0.24, ndl), diff = clamp(ndl, 0, 1);
      let shade = 0.035 + term * (0.28 + 0.86 * diff);
      const fres = Math.pow(1 - nz, 2.4);
      const hx = lx, hy = ly, hz = lz + 1, hl = Math.hypot(hx, hy, hz);
      const sp = spec * Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), 48) * term * 180;
      const dq = (ndl - 0.02) / 0.1, dusk = Math.exp(-dq * dq) * 0.5;
      const rim = fres * (0.18 + 1.25 * term);
      const i = (py * S + px) * 4;
      d[i] = clamp(r * shade + er + atmo[0] * rim + 255 * dusk * 0.25 + sp, 0, 255);
      d[i + 1] = clamp(gg * shade + eg + atmo[1] * rim + 120 * dusk * 0.25 + sp, 0, 255);
      d[i + 2] = clamp(b * shade + eb + atmo[2] * rim + 70 * dusk * 0.2 + sp, 0, 255);
      d[i + 3] = 255 * clamp((1 - Math.sqrt(d2)) * R + 0.5, 0, 1);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function bakeRing(body, seed) {
  const R = body.r * body.ring.outer, S = Math.ceil(R * 2), c = canvasOf(S, S), g = c.getContext('2d');
  const img = g.createImageData(S, S), d = img.data, inner = body.ring.inner, outer = body.ring.outer;
  const ct = Math.cos(body.ring.tilt), st = Math.sin(body.ring.tilt), bl = Math.hypot(body.x, body.y), ax = body.x / bl, ay = body.y / bl;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const rr = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / body.r;
      if (rr < inner || rr > outer) continue;
      const t = (rr - inner) / (outer - inner);
      let dens = 0.45 + 0.55 * valueNoise(t * 46, 0.5, seed) * (0.6 + 0.4 * valueNoise(t * 9, 3.5, seed + 1));
      dens *= 1 - smoothstep(0.035, 0, Math.abs(t - 0.63)) * 0.92;
      dens *= smoothstep(0, 0.08, t) * smoothstep(1, 0.9, t);
      const tone = valueNoise(t * 22, 1.5, seed + 2);
      // Planet shadow across the ring plane, projected into screen space.
      const lx = x + 0.5 - S / 2, ly = (y + 0.5 - S / 2) * body.ring.squash;
      const ox = lx * ct - ly * st, oy = lx * st + ly * ct;
      const along = ox * ax + oy * ay, perp = Math.abs(ox * ay - oy * ax);
      const shade = perp < body.r * 0.97 && along > Math.sqrt(Math.max(0, body.r * body.r - perp * perp)) ? 0.16 : 1;
      const i = (y * S + x) * 4;
      d[i] = (215 + 35 * tone) * shade; d[i + 1] = (180 + 45 * tone) * shade; d[i + 2] = (130 + 60 * tone) * shade; d[i + 3] = 235 * dens;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function bakeIon(seed) {
  const S = 256, c = canvasOf(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = x / S - 0.5, ny = y / S - 0.5, r = Math.hypot(nx, ny) * 2;
    const n = fbm(nx * 5, ny * 5, seed + 77, 5), fall = smoothstep(1, 0.25, r + (n - 0.5) * 0.5);
    const i = (y * S + x) * 4;
    d[i] = 150 + 80 * n; d[i + 1] = 90 + 150 * (1 - n); d[i + 2] = 255; d[i + 3] = 150 * fall * (0.4 + 0.6 * n);
  }
  g.putImageData(img, 0, 0);
  return c;
}

function bakeStar(seed) {
  const S = 340, c = canvasOf(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data, R = 150;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = (x - S / 2) / R, ny = (y - S / 2) / R, r = Math.hypot(nx, ny);
    if (r > 1.01) continue;
    const gran = fbm(nx * 9, ny * 9, seed + 9, 4), limb = Math.pow(1 - r * r, 0.35);
    const i = (y * S + x) * 4;
    d[i] = 255; d[i + 1] = clamp(150 + 105 * limb * (0.75 + 0.35 * gran), 0, 255); d[i + 2] = clamp(60 + 190 * limb * limb * gran, 0, 255);
    d[i + 3] = 255 * clamp((1 - r) * R + 0.5, 0, 1);
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function createWorldArt(sector) {
  const seed = sector.seed, sprites = {}, rings = {};
  for (const b of sector.bodies) {
    if (['gas', 'ocean', 'volcanic', 'ice'].includes(b.kind)) sprites[b.id] = bakePlanet(b, seed);
    if (b.ring) rings[b.id] = bakeRing(b, seed);
  }
  return { nebula: bakeNebula(seed), stars: bakeStarLayers(seed), sprites, rings, ion: bakeIon(seed), star: bakeStar(seed) };
}

export const toScreen = (cam, W, H, x, y) => ({ x: (x - cam.x) * cam.zoom + W / 2, y: (y - cam.y) * cam.zoom + H / 2 });
export const toWorld = (cam, W, H, sx, sy) => ({ x: (sx - W / 2) / cam.zoom + cam.x, y: (sy - H / 2) / cam.zoom + cam.y });

export function drawBackdrop(ctx, art, cam, W, H, t) {
  ctx.fillStyle = COLORS.void;
  ctx.fillRect(0, 0, W, H);
  const nw = NEB * NEB_SCALE, ox = W / 2 - nw / 2 - cam.x * 0.07, oy = H / 2 - nw / 2 - cam.y * 0.07;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(art.nebula, ox, oy, nw, nw);
  for (const layer of art.stars) {
    const sx = (((-cam.x * layer.parallax) % TILE) + TILE) % TILE - TILE, sy = (((-cam.y * layer.parallax) % TILE) + TILE) % TILE - TILE;
    for (let x = sx; x < W; x += TILE) for (let y = sy; y < H; y += TILE) ctx.drawImage(layer.canvas, x, y);
  }
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(2,3,12,0)'); v.addColorStop(1, 'rgba(2,3,12,0.55)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

function drawRock(ctx, r, sector) {
  const lx = -r.x, ly = -r.y, l = Math.hypot(lx, ly) || 1, ox = (lx / l) * r.r * 0.22, oy = (ly / l) * r.r * 0.22;
  const path = (dx, dy, k) => {
    ctx.beginPath();
    r.pts.forEach((p, i) => {
      const a = r.rot + (i / r.pts.length) * 6.283, rr = r.r * p * k;
      ctx[i ? 'lineTo' : 'moveTo'](r.x + dx + Math.cos(a) * rr, r.y + dy + Math.sin(a) * rr);
    });
    ctx.closePath(); ctx.fill();
  };
  const tone = r.tone;
  ctx.fillStyle = `rgb(${(196 * tone) | 0},${(160 * tone) | 0},${(122 * tone) | 0})`; path(0, 0, 1);
  ctx.fillStyle = `rgb(${(48 * tone) | 0},${(40 * tone) | 0},${(44 * tone) | 0})`; path(-ox, -oy, 0.92);
}

function drawPlanet(ctx, art, b, t) {
  const halo = ctx.createRadialGradient(b.x, b.y, b.r * 0.92, b.x, b.y, b.r * 1.32);
  halo.addColorStop(0, rgba(b.atmo, 0.42)); halo.addColorStop(0.35, rgba(b.atmo, 0.12)); halo.addColorStop(1, rgba(b.atmo, 0));
  const ring = b.ring && art.rings[b.id];
  const drawRingHalf = (back) => {
    const R = ring.width / 2;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ring.tilt); ctx.scale(1, b.ring.squash);
    ctx.beginPath(); ctx.rect(-R, back ? -R : 0, R * 2, R); ctx.clip();
    ctx.drawImage(ring, -R, -R);
    ctx.restore();
  };
  ctx.fillStyle = halo; ctx.fillRect(b.x - b.r * 1.4, b.y - b.r * 1.4, b.r * 2.8, b.r * 2.8);
  if (ring) drawRingHalf(true);
  const sp = art.sprites[b.id];
  ctx.drawImage(sp, b.x - sp.width / 2, b.y - sp.height / 2);
  if (ring) drawRingHalf(false);
  void t;
}

function drawStar(ctx, art, b, t, zoom) {
  for (const [rad, a] of [[1500, 0.16], [700, 0.28], [330, 0.55]]) {
    const g = ctx.createRadialGradient(b.x, b.y, b.r * 0.8, b.x, b.y, rad);
    g.addColorStop(0, `rgba(255,190,110,${a})`); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.fillRect(b.x - rad, b.y - rad, rad * 2, rad * 2);
  }
  ctx.save(); ctx.translate(b.x, b.y); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6 + Math.sin(t * 0.2 + i) * 0.01);
    ctx.fillStyle = 'rgba(255,200,130,0.05)';
    ctx.beginPath(); ctx.moveTo(0, -b.r * 0.4); ctx.lineTo(b.r * (3.2 + (i % 3)), 0); ctx.lineTo(0, b.r * 0.4); ctx.fill();
  }
  ctx.restore();
  ctx.drawImage(art.star, b.x - art.star.width / 2, b.y - art.star.height / 2);
  void zoom;
}

function drawStation(ctx, b, t) {
  ctx.save(); ctx.translate(b.x, b.y);
  ctx.fillStyle = 'rgba(120,200,255,0.10)'; ctx.beginPath(); ctx.arc(0, 0, 260, 0, 6.283); ctx.fill();
  ctx.setLineDash([10, 14]); ctx.strokeStyle = 'rgba(83,242,224,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 260, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
  ctx.rotate(t * 0.15);
  for (let i = 0; i < 2; i++) {
    ctx.save(); ctx.rotate(i * Math.PI);
    const pg = ctx.createLinearGradient(70, 0, 150, 0); pg.addColorStop(0, '#1d3f7a'); pg.addColorStop(1, '#3d7fd6');
    ctx.fillStyle = pg; ctx.fillRect(74, -16, 78, 32);
    ctx.strokeStyle = 'rgba(180,220,255,0.5)'; ctx.lineWidth = 1;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(74 + k * 16, -16); ctx.lineTo(74 + k * 16, 16); ctx.stroke(); }
    ctx.fillStyle = '#8a95a8'; ctx.fillRect(58, -3, 18, 6);
    ctx.restore();
  }
  ctx.strokeStyle = '#c7d0dd'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = '#5d6a80'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 6.283); ctx.stroke();
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = '#9aa6b8'; ctx.fillRect(14, -3, 38, 6); }
  ctx.fillStyle = '#e4e9f2'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#ffbe5c'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, 6.283); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const on = Math.sin(t * 4 + i * 1.7) > 0.2, a = (i / 8) * 6.283;
    ctx.fillStyle = on ? (i % 2 ? '#7ff6ff' : '#ffbe5c') : 'rgba(80,90,110,0.8)';
    ctx.beginPath(); ctx.arc(Math.cos(a) * 54, Math.sin(a) * 54, 3.2, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

function drawBeacon(ctx, b, t) {
  ctx.save(); ctx.translate(b.x, b.y);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.45 + i / 4) % 1;
    ctx.strokeStyle = `rgba(255,200,110,${0.45 * (1 - p)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 60 + p * 340, 0, 6.283); ctx.stroke();
  }
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 230);
  glow.addColorStop(0, 'rgba(255,220,140,0.55)'); glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow; ctx.fillRect(-230, -230, 460, 460);
  const beam = ctx.createLinearGradient(0, 0, 0, -520);
  beam.addColorStop(0, 'rgba(255,225,150,0.5)'); beam.addColorStop(1, 'rgba(255,225,150,0)');
  ctx.fillStyle = beam; ctx.fillRect(-7, -520, 14, 520);
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineWidth = 4;
  for (let k = 0; k < 3; k++) {
    ctx.save(); ctx.rotate(k * (Math.PI * 2 / 3) + t * 0.08);
    ctx.strokeStyle = k === 1 ? '#ffe2a0' : '#d9a24a';
    ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(56, 34); ctx.lineTo(-56, 34); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(0, 34); ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, 6.283); ctx.stroke();
  ctx.fillStyle = '#fff4d0'; ctx.beginPath(); ctx.arc(0, 0, 13 + Math.sin(t * 3) * 2, 0, 6.283); ctx.fill();
  ctx.restore();
}

function drawRift(ctx, b, t) {
  ctx.save(); ctx.translate(b.x, b.y);
  const halo = ctx.createRadialGradient(0, 0, 20, 0, 0, 520);
  halo.addColorStop(0, 'rgba(140,110,255,0.4)'); halo.addColorStop(0.4, 'rgba(70,200,220,0.12)'); halo.addColorStop(1, 'rgba(40,20,90,0)');
  ctx.fillStyle = halo; ctx.fillRect(-520, -520, 1040, 1040);
  ctx.globalCompositeOperation = 'lighter';
  for (let arm = 0; arm < 5; arm++) {
    ctx.beginPath();
    for (let k = 0; k <= 60; k++) {
      const f = k / 60, a = arm * 1.2566 + t * 0.6 + f * 4.2, r = 60 + f * 330;
      ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r * 0.82);
    }
    ctx.strokeStyle = arm % 2 ? 'rgba(120,240,230,0.28)' : 'rgba(180,150,255,0.34)'; ctx.lineWidth = 9 - arm; ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 50, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,220,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = 'rgba(190,160,255,0.55)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(0, 0, 120, 26, -0.4, 0, 6.283); ctx.stroke();
  ctx.restore();
}

export function drawSiteIcon(ctx, site, t, scale = 1) {
  ctx.save(); ctx.translate(site.x, site.y); ctx.scale(scale, scale);
  const spin = (site.spin ?? 0) + t * 0.3;
  if (site.kind === 'derelict') {
    ctx.rotate(spin * 0.4);
    ctx.fillStyle = '#6f7a8c'; ctx.beginPath(); ctx.moveTo(-34, -10); ctx.lineTo(18, -14); ctx.lineTo(30, -2); ctx.lineTo(10, 6); ctx.lineTo(22, 16); ctx.lineTo(-28, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a4252'; ctx.fillRect(-20, -6, 26, 8);
    ctx.fillStyle = Math.sin(t * 5) > 0 ? '#ff5d6c' : '#5a2630'; ctx.beginPath(); ctx.arc(26, -4, 4, 0, 6.283); ctx.fill();
  } else if (site.kind === 'vent') {
    ctx.fillStyle = '#5b4a3e'; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#2c2420'; ctx.beginPath(); ctx.arc(6, -4, 9, 0, 6.283); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const p = (t * 0.7 + i / 9) % 1, a = spin * 0.2 - 0.6 + Math.sin(i * 3.1) * 0.35;
      ctx.fillStyle = `rgba(120,255,220,${0.32 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(6 + Math.cos(a) * p * 170, -4 + Math.sin(a) * p * 170, 8 + p * 30, 0, 6.283); ctx.fill();
    }
  } else if (site.kind === 'comet') {
    const a = Math.atan2(site.y, site.x);
    ctx.rotate(a);
    const tail = ctx.createLinearGradient(0, 0, 260, 0);
    tail.addColorStop(0, 'rgba(180,240,255,0.6)'); tail.addColorStop(1, 'rgba(180,240,255,0)');
    ctx.fillStyle = tail; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(260, -46); ctx.lineTo(260, 46); ctx.lineTo(0, 14); ctx.fill();
    ctx.fillStyle = '#e8fbff'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 6.283); ctx.fill();
  } else if (site.kind === 'relic') {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 90); g.addColorStop(0, 'rgba(255,200,110,0.45)'); g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g; ctx.fillRect(-90, -90, 180, 180);
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(spin);
    ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(13, 0); ctx.lineTo(0, 30); ctx.lineTo(-13, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.7)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 44, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Everything in world space beneath the ship. Caller has applied the camera transform. */
export function drawSectorLayer(ctx, art, state, cam, W, H, t) {
  const sector = state.sector, z = cam.zoom;
  const vw = W / z / 2 + 600, vh = H / z / 2 + 600;
  const onScreen = (x, y, r) => Math.abs(x - cam.x) < vw + r && Math.abs(y - cam.y) < vh + r;

  ctx.lineWidth = 1 / z;
  ctx.strokeStyle = 'rgba(110,170,220,0.07)';
  ctx.beginPath();
  const g0x = Math.floor((cam.x - vw) / 1000) * 1000, g0y = Math.floor((cam.y - vh) / 1000) * 1000;
  for (let x = g0x; x < cam.x + vw; x += 1000) { ctx.moveTo(x, cam.y - vh); ctx.lineTo(x, cam.y + vh); }
  for (let y = g0y; y < cam.y + vh; y += 1000) { ctx.moveTo(cam.x - vw, y); ctx.lineTo(cam.x + vw, y); }
  ctx.stroke();

  for (const b of sector.bodies) {
    if (b.kind === 'star') continue;
    ctx.strokeStyle = 'rgba(160,190,255,0.08)'; ctx.lineWidth = 1.5 / z;
    ctx.beginPath(); ctx.arc(0, 0, Math.hypot(b.x, b.y), 0, 6.283); ctx.stroke();
  }
  ctx.setLineDash([24 / z, 18 / z]);
  for (const tier of TIERS.slice(0, 2)) {
    ctx.strokeStyle = tier.id === 'inner' ? 'rgba(244,184,96,0.28)' : 'rgba(179,148,255,0.3)';
    ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.arc(0, 0, tier.r1, 0, 6.283); ctx.stroke();
  }
  ctx.setLineDash([]);

  for (const h of sector.hazards) {
    if (!onScreen(h.x, h.y, h.r)) continue;
    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(t * 0.05 + h.phase);
    ctx.globalAlpha = 0.85; ctx.drawImage(art.ion, -h.r * 1.15, -h.r * 1.15, h.r * 2.3, h.r * 2.3); ctx.globalAlpha = 1;
    const rng = createRng(Math.floor(t * 9) + h.phase * 1000);
    ctx.strokeStyle = 'rgba(220,200,255,0.8)'; ctx.lineWidth = 2 / z;
    for (let k = 0; k < 2; k++) {
      let a = rng.range(0, 6.28), r = rng.range(0, h.r * 0.3);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      for (let s = 0; s < 6; s++) { a += rng.range(-0.5, 0.5); r += h.r * 0.11; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const r of sector.rocks) if (onScreen(r.x, r.y, r.r)) drawRock(ctx, r, sector);

  for (const b of sector.bodies) {
    if (!onScreen(b.x, b.y, b.r * 3 + 1500 * (b.kind === 'star'))) continue;
    if (b.kind === 'star') drawStar(ctx, art, b, t, z);
    else if (b.kind === 'station') drawStation(ctx, b, t);
    else if (b.kind === 'beacon') drawBeacon(ctx, b, t);
    else if (b.kind === 'rift') drawRift(ctx, b, t);
    else drawPlanet(ctx, art, b, t);
  }
  for (const s of sector.sites) if (!s.bodyId && !s.hidden && onScreen(s.x, s.y, 200)) drawSiteIcon(ctx, s, t);

  ctx.globalCompositeOperation = 'lighter';
  for (const w of state.scan.waves) {
    const f = Math.min(1, w.r / w.max), fade = w.r > w.max ? Math.max(0, 1 - (w.r - w.max) / 260) : 1;
    const a = (1 - f * 0.55) * fade, r = Math.min(w.r, w.max);
    const fill = ctx.createRadialGradient(w.x, w.y, r * 0.5, w.x, w.y, r);
    fill.addColorStop(0, 'rgba(60,220,230,0)'); fill.addColorStop(1, `rgba(60,220,230,${0.13 * a})`);
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(w.x, w.y, r, 0, 6.283); ctx.fill();
    for (const [k, width, col] of [[1, 22, `rgba(80,240,240,${0.12 * a})`], [1, 7, `rgba(110,250,255,${0.4 * a})`], [1, 2.6, `rgba(225,255,255,${0.95 * a})`], [0.86, 2.4, `rgba(255,196,96,${0.6 * a})`], [0.7, 1.6, `rgba(255,196,96,${0.3 * a})`]]) {
      ctx.strokeStyle = col; ctx.lineWidth = width / z; ctx.beginPath(); ctx.arc(w.x, w.y, r * k, 0, 6.283); ctx.stroke();
    }
    ctx.strokeStyle = `rgba(200,255,255,${0.6 * a})`; ctx.lineWidth = 2 / z; ctx.beginPath();
    for (let i = 0; i < 72; i++) {
      const ang = (i / 72) * 6.283 + w.r * 0.0004, len = (i % 6 === 0 ? 26 : 10) / z;
      ctx.moveTo(w.x + Math.cos(ang) * r, w.y + Math.sin(ang) * r); ctx.lineTo(w.x + Math.cos(ang) * (r - len), w.y + Math.sin(ang) * (r - len));
    }
    ctx.stroke();
  }
  for (const b of state.scan.blips) {
    const p = b.age / 2.4;
    ctx.strokeStyle = b.hidden ? `rgba(255,200,100,${1 - p})` : `rgba(120,250,255,${1 - p})`;
    ctx.lineWidth = 3 / z; ctx.beginPath(); ctx.arc(b.x, b.y, (30 + p * 160) / Math.max(z, 0.4), 0, 6.283); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  if (state.waypoint) {
    const wp = state.waypoint, s = state.ship;
    ctx.setLineDash([14 / z, 12 / z]); ctx.strokeStyle = 'rgba(255,190,92,0.55)'; ctx.lineWidth = 2 / z;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(wp.x, wp.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(wp.x, wp.y); ctx.rotate(t * 0.8);
    ctx.strokeStyle = COLORS.amber; ctx.lineWidth = 3 / z; const q = 22 / z;
    ctx.beginPath(); ctx.moveTo(0, -q); ctx.lineTo(q, 0); ctx.lineTo(0, q); ctx.lineTo(-q, 0); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
}

function label(ctx, x, y, title, sub, color) {
  ctx.textAlign = 'center';
  ctx.font = `600 15px ${FONT}`;
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(3,5,16,0.85)'; ctx.strokeText(title, x, y);
  ctx.fillStyle = color; ctx.fillText(title, x, y);
  if (sub) { ctx.font = `11px ${MONO}`; ctx.strokeText(sub, x, y + 15); ctx.fillStyle = 'rgba(200,215,240,0.8)'; ctx.fillText(sub, x, y + 15); }
}

/** Screen-space world annotations: names, telemetry lock bracket and hover reticle. */
export function drawWorldOverlays(ctx, state, cam, W, H, t, hover) {
  const showLockLabel = state.mode !== 'card';
  const sector = state.sector;
  for (const b of sector.bodies) {
    if (b.kind === 'star') continue;
    const p = toScreen(cam, W, H, b.x, b.y);
    if (p.x < -100 || p.x > W + 100 || p.y < -100 || p.y > H + 100) continue;
    const site = sector.sites.find((s) => s.bodyId === b.id);
    const sub = site ? (site.surveyed ? 'SURVEYED' : `${b.cls.toUpperCase()} · +${site.value}`) : b.cls.toUpperCase();
    label(ctx, p.x, p.y + b.r * cam.zoom * (b.ring ? 1.25 : 1) + 22, b.name.toUpperCase(), sub, site?.surveyed ? COLORS.ok : COLORS.text);
  }
  for (const s of sector.sites) {
    if (s.bodyId || s.hidden) continue;
    const p = toScreen(cam, W, H, s.x, s.y);
    if (p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) continue;
    label(ctx, p.x, p.y + 34 * cam.zoom + 18, s.name.toUpperCase(), s.surveyed ? 'SURVEYED' : `${s.cls.toUpperCase()} · +${s.value}`, s.surveyed ? COLORS.ok : COLORS.amber);
  }

  const lock = state.scan.lock && sector.sites.find((s) => s.id === state.scan.lock);
  if (lock) {
    const body = lock.bodyId ? sector.byId[lock.bodyId] : null;
    const p = toScreen(cam, W, H, lock.x, lock.y), rad = (body ? body.r : 40) * cam.zoom + 18, k = rad * 0.38;
    const pulse = 1 + Math.sin(t * 5) * 0.03;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(pulse, pulse);
    ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-rad, -rad + k); ctx.lineTo(-rad, -rad); ctx.lineTo(-rad + k, -rad); ctx.stroke();
    }
    ctx.restore();
    const dist = Math.hypot(lock.x - state.ship.x, lock.y - state.ship.y);
    if (!showLockLabel) return;
    const bx = Math.min(W - 300, p.x + rad + 24), by = Math.max(150, p.y - rad - 10);
    ctx.strokeStyle = 'rgba(127,246,255,0.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(p.x + rad * 0.72, p.y - rad * 0.72); ctx.lineTo(bx, by + 30); ctx.stroke();
    ctx.fillStyle = 'rgba(6,14,28,0.86)'; ctx.fillRect(bx, by, 250, 62);
    ctx.strokeStyle = 'rgba(127,246,255,0.75)'; ctx.strokeRect(bx + 0.5, by + 0.5, 249, 61);
    ctx.fillStyle = COLORS.cyan; ctx.fillRect(bx, by, 4, 62);
    ctx.textAlign = 'left';
    ctx.font = `600 11px ${MONO}`; ctx.fillStyle = COLORS.cyan; ctx.fillText('◉ TELEMETRY LOCK', bx + 14, by + 16);
    ctx.font = `700 18px ${FONT}`; ctx.fillStyle = COLORS.text; ctx.fillText(lock.name.toUpperCase(), bx + 14, by + 37);
    ctx.font = `12px ${MONO}`; ctx.fillStyle = COLORS.amber; ctx.fillText(`${Math.round(dist)}u · ${lock.cls.toUpperCase()} · +${lock.value}`, bx + 14, by + 54);
  }

  if (hover) {
    const p = toScreen(cam, W, H, hover.x, hover.y), rad = (hover.body ? hover.body.r : 40) * cam.zoom + 10;
    ctx.strokeStyle = 'rgba(255,190,92,0.7)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(p.x, p.y, rad, t, t + 6.283); ctx.stroke(); ctx.setLineDash([]);
  }
}

/** The miniature illustration on a Discovery Specimen Card. */
export function drawSpecimenIllustration(canvas, art, state, site, t) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.fillStyle = '#050818'; g.fillRect(0, 0, W, H);
  g.drawImage(art.nebula, 120, 160, 160, 160, 0, 0, W, H);
  g.drawImage(art.stars[1].canvas, 0, 0, W, H, 0, 0, W, H);
  const body = site.bodyId ? state.sector.byId[site.bodyId] : null;
  const fit = body ? (W * 0.34) / (body.r * (body.ring ? body.ring.outer * 0.95 : 1.15)) : 2.6;
  g.save(); g.translate(W / 2, H / 2); g.scale(fit, fit);
  const src = body ?? site;
  g.translate(-src.x, -src.y);
  if (body?.kind === 'beacon') drawBeacon(g, body, t);
  else if (body?.kind === 'rift') drawRift(g, body, t);
  else if (body) drawPlanet(g, art, body, t);
  else drawSiteIcon(g, site, t, 1);
  g.restore();
  g.strokeStyle = 'rgba(127,246,255,0.25)'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.arc(W / 2, H / 2, (W / 2) * (i / 3.2), 0, 6.283); g.stroke(); }
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
}
