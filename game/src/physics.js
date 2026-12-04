// Newtonian flight: thrust, retro-brake, gravity wells, collisions, hazards, docking, siphoning,
// exhaust particles and the predicted drift arc.
import { DOCK, SHIP, WORLD_RADIUS } from './config.js';
import { fuelBurnMultiplier, hazardMultiplier, scoopRate } from './upgrades.js';

export const SHIP_RADIUS = 16;
const MAX_PARTICLES = 700;

export function gravityAt(sector, x, y) {
  let ax = 0, ay = 0;
  for (const b of sector.bodies) {
    if (!b.gm) continue;
    const dx = b.x - x, dy = b.y - y;
    const d2 = dx * dx + dy * dy, d = Math.sqrt(d2) || 1;
    const a = b.gm / (d2 + b.r * b.r);
    ax += (dx / d) * a;
    ay += (dy / d) * a;
  }
  return { ax, ay };
}

export function emitParticle(state, p) {
  if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
  state.particles.push(p);
}

export function updateParticles(state, dt) {
  const list = state.particles;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const k = Math.exp(-(p.drag ?? 1.2) * dt);
    p.vx *= k; p.vy *= k;
    list[w++] = p;
  }
  list.length = w;
}

function damage(state, amount, cause) {
  if (amount <= 0) return;
  const s = state.ship;
  s.hull = Math.max(0, s.hull - amount);
  s.hitFlash = Math.min(1, s.hitFlash + amount * 0.08);
  state.lastDamage = cause;
}

function sparks(state, x, y, nx, ny, n, color) {
  const rng = state.fxRng;
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(ny, nx) + rng.range(-1.2, 1.2), sp = rng.range(60, 260);
    emitParticle(state, { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rng.range(0.25, 0.7), max: 0.7, size: rng.range(1.5, 3), color, add: true, drag: 3 });
  }
}

/** Advance the ship one fixed step under the given control state. */
export function stepShip(state, ctl, dt) {
  const s = state.ship, L = state.loadout, sector = state.sector, rng = state.fxRng;
  state.scooping = 0;
  const turn = (ctl.right ? 1 : 0) - (ctl.left ? 1 : 0);
  s.av += (turn * SHIP.turnRate - s.av) * Math.min(1, dt * 9);
  s.a += s.av * dt;
  s.bank += (turn - s.bank) * Math.min(1, dt * 4);
  const ca = Math.cos(s.a), sa = Math.sin(s.a);
  const mult = fuelBurnMultiplier(L);
  let burn = 0, thrustLevel = 0;

  if (ctl.thrust && s.fuel > 0) {
    const od = !!ctl.overdrive;
    const acc = SHIP.thrust * (od ? SHIP.overdrive : 1);
    s.vx += ca * acc * dt; s.vy += sa * acc * dt;
    burn += SHIP.burn * (od ? SHIP.overdriveBurn : 1) * mult * dt;
    thrustLevel = od ? 2 : 1;
    state.docked = false;
  }
  let braking = false;
  if (ctl.brake && s.fuel > 0) {
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > 2) {
      const dec = Math.min(sp, SHIP.retro * dt);
      s.vx -= (s.vx / sp) * dec; s.vy -= (s.vy / sp) * dec;
      burn += SHIP.burn * SHIP.retroBurn * mult * dt;
      braking = true;
    }
  }
  burn = Math.min(burn, s.fuel);
  s.fuel -= burn;
  state.stats.fuelBurned += burn;
  s.thrust += (thrustLevel - s.thrust) * Math.min(1, dt * 10);
  s.braking = braking;

  // Docking clamp at Port Halcyon.
  const port = sector.byId.halcyon;
  const toPort = Math.hypot(port.x - s.x, port.y - s.y);
  if (!state.docked && toPort < DOCK.range && Math.hypot(s.vx, s.vy) < DOCK.maxSpeed && !ctl.thrust) state.docked = true;
  if (state.docked) {
    const k = Math.min(1, dt * 2.2);
    const hx = port.x + 70, hy = port.y + 95;
    s.vx += ((hx - s.x) * 1.2 - s.vx) * k;
    s.vy += ((hy - s.y) * 1.2 - s.vy) * k;
    s.fuel = Math.min(SHIP.fuelMax, s.fuel + DOCK.refuel * dt);
    s.hull = Math.min(SHIP.hullMax, s.hull + DOCK.repair * dt);
  } else {
    const g = gravityAt(sector, s.x, s.y);
    s.vx += g.ax * dt; s.vy += g.ay * dt;
  }

  const px = s.x, py = s.y;
  s.x += s.vx * dt; s.y += s.vy * dt;
  state.stats.distance += Math.hypot(s.x - px, s.y - py);
  state.stats.maxSpeed = Math.max(state.stats.maxSpeed, Math.hypot(s.vx, s.vy));

  const haz = hazardMultiplier(L);
  for (const b of sector.bodies) {
    const dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy) || 1;
    if (b.kind === 'station') continue;
    if (b.kind === 'rift') {
      if (d < b.r * 1.6) damage(state, 26 * haz * dt, 'Sable Rift shear');
      continue;
    }
    const solid = b.kind === 'beacon' ? 38 : b.r;
    if (d < solid + SHIP_RADIUS) {
      const nx = dx / d, ny = dy / d;
      s.x = b.x + nx * (solid + SHIP_RADIUS); s.y = b.y + ny * (solid + SHIP_RADIUS);
      const vn = s.vx * nx + s.vy * ny;
      if (vn < 0) {
        s.vx -= 1.4 * vn * nx; s.vy -= 1.4 * vn * ny;
        damage(state, Math.max(0, -vn - 50) * 0.11 * (b.kind === 'star' ? 2 : 1), `impact with ${b.name}`);
        if (-vn > 40) sparks(state, s.x - nx * SHIP_RADIUS, s.y - ny * SHIP_RADIUS, nx, ny, 14, '#ffd38a');
      }
    }
    if (b.kind === 'star') {
      if (d < 560) damage(state, 11 * (1 - (d - b.r) / (560 - b.r)) * haz * dt, 'stellar heat');
      const rate = scoopRate(L);
      if (rate && d < 2000) {
        s.fuel = Math.min(SHIP.fuelMax, s.fuel + rate * (1 - d / 2000) * dt);
        state.scooping = 1;
      }
    }
  }

  for (const r of sector.rocks) {
    const dx = s.x - r.x, dy = s.y - r.y;
    if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue;
    const d = Math.hypot(dx, dy) || 1, min = r.r * 0.85 + SHIP_RADIUS;
    if (d < min) {
      const nx = dx / d, ny = dy / d;
      s.x = r.x + nx * min; s.y = r.y + ny * min;
      const vn = s.vx * nx + s.vy * ny;
      if (vn < 0) {
        s.vx -= 1.5 * vn * nx; s.vy -= 1.5 * vn * ny;
        damage(state, Math.max(0, -vn - 35) * 0.09 * (0.5 + haz * 0.5), 'asteroid strike');
        sparks(state, s.x - nx * SHIP_RADIUS, s.y - ny * SHIP_RADIUS, nx, ny, 10, '#ffc77a');
      }
    }
  }

  s.ionized = Math.max(0, s.ionized - dt * 2);
  for (const h of sector.hazards) {
    if (Math.hypot(s.x - h.x, s.y - h.y) < h.r) {
      damage(state, 7 * haz * dt, `${h.name} discharge`);
      s.ionized = 1;
      if (rng.chance(0.25)) sparks(state, s.x + rng.range(-20, 20), s.y + rng.range(-20, 20), rng.range(-1, 1), rng.range(-1, 1), 1, '#c9a8ff');
    }
  }

  state.siphoning = null;
  for (const site of sector.sites) {
    if (site.kind !== 'vent' || site.hidden || site.reserve <= 0) continue;
    if (Math.hypot(s.x - site.x, s.y - site.y) < 190 && Math.hypot(s.vx, s.vy) < 150) {
      const take = Math.min(site.reserve, 14 * dt, SHIP.fuelMax - s.fuel);
      s.fuel += take; site.reserve -= take;
      state.siphoning = site;
    }
  }

  const r = Math.hypot(s.x, s.y);
  if (r > WORLD_RADIUS) {
    const pull = (r - WORLD_RADIUS) * 0.6 * dt;
    s.vx -= (s.x / r) * pull; s.vy -= (s.y / r) * pull;
  }
  s.hitFlash = Math.max(0, s.hitFlash - dt * 1.8);

  // Exhaust and attitude jets (cosmetic, seeded so screenshots are reproducible).
  const scale = state.shipScale ?? 1;
  if (thrustLevel) {
    const n = thrustLevel === 2 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const spread = rng.range(-0.18, 0.18), sp = rng.range(220, 360) * (thrustLevel === 2 ? 1.35 : 1);
      const ex = s.x - ca * 30 * scale + rng.range(-3, 3), ey = s.y - sa * 30 * scale + rng.range(-3, 3);
      emitParticle(state, {
        x: ex, y: ey, vx: s.vx - Math.cos(s.a + spread) * sp, vy: s.vy - Math.sin(s.a + spread) * sp,
        life: rng.range(0.35, 0.8), max: 0.8, size: rng.range(2, 4.5) * scale, color: thrustLevel === 2 ? '#ffd27a' : '#8ff7ff', add: true, drag: 2.2,
      });
    }
  }
  if (Math.abs(turn) > 0 || braking) {
    const side = braking ? 0 : turn;
    for (const k of braking ? [-1, 1] : [side]) {
      const ox = s.x + ca * 24 * scale - sa * 13 * k * scale, oy = s.y + sa * 24 * scale + ca * 13 * k * scale;
      const dirx = braking ? ca : sa * k, diry = braking ? sa : -ca * k;
      emitParticle(state, { x: ox, y: oy, vx: s.vx + dirx * 140 + rng.range(-20, 20), vy: s.vy + diry * 140 + rng.range(-20, 20), life: 0.28, max: 0.28, size: 3 * scale, color: '#e8f4ff', add: false, drag: 6 });
    }
  }
}

/** The ship's unpowered drift under gravity alone: the dotted arc on screen. */
export function predictTrajectory(state, seconds = 5, samples = 70) {
  const s = state.ship, sector = state.sector;
  let x = s.x, y = s.y, vx = s.vx, vy = s.vy;
  const pts = [];
  const sub = 3, dt = seconds / samples / sub;
  for (let i = 0; i < samples; i++) {
    for (let k = 0; k < sub; k++) {
      const g = gravityAt(sector, x, y);
      vx += g.ax * dt; vy += g.ay * dt;
      x += vx * dt; y += vy * dt;
    }
    let hit = false;
    for (const b of sector.bodies) if (b.kind !== 'station' && b.kind !== 'rift' && Math.hypot(x - b.x, y - b.y) < b.r) hit = true;
    pts.push({ x, y });
    if (hit) break;
  }
  return pts;
}

/** A planning estimate for a powered hop: accelerate, coast, brake, plus course corrections. */
export function estimateRoute(x0, y0, x1, y1, loadout) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const v = Math.min(320, Math.sqrt(SHIP.thrust * d));
  const burnTime = (2 * v) / SHIP.thrust;
  const mult = fuelBurnMultiplier(loadout);
  const fuel = (burnTime * SHIP.burn + d * 0.009) * mult;
  const seconds = burnTime + Math.max(0, d - (v * v) / SHIP.thrust) / Math.max(v, 1);
  return { distance: d, fuel, seconds };
}

/** How far the remaining fuel reaches by the same estimate (the starmap's range circle). */
export function fuelRange(fuel, loadout) {
  const mult = fuelBurnMultiplier(loadout);
  const fixed = ((2 * 320) / SHIP.thrust) * SHIP.burn;
  return Math.max(0, (fuel / mult - fixed) / 0.009);
}
