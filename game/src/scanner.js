// Active lidar: expanding scan waves reveal hidden sites, lock telemetry targets and trigger
// discoveries; branching discovery choices are resolved here. Also owns the fog-of-war grid.
import { SCAN, SHIP, WORLD_RADIUS } from './config.js';
import { installUpgrade, scanRadiusMultiplier, upgradeName } from './upgrades.js';

export const FOG_N = 72;

export function createScanner() {
  return { waves: [], cooldown: 0, lock: null, pending: null, blips: [] };
}

export function revealFog(state, x, y, r) {
  const cell = (WORLD_RADIUS * 2) / FOG_N;
  const i0 = Math.max(0, Math.floor((x - r + WORLD_RADIUS) / cell)), i1 = Math.min(FOG_N - 1, Math.floor((x + r + WORLD_RADIUS) / cell));
  const j0 = Math.max(0, Math.floor((y - r + WORLD_RADIUS) / cell)), j1 = Math.min(FOG_N - 1, Math.floor((y + r + WORLD_RADIUS) / cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * cell - WORLD_RADIUS, cy = (j + 0.5) * cell - WORLD_RADIUS;
      if (Math.hypot(cx - x, cy - y) < r + cell * 0.5) state.fog[j * FOG_N + i] = 1;
    }
  }
}

export const scanRadius = (state) => SCAN.radius * scanRadiusMultiplier(state.loadout);

export function triggerScan(state) {
  const sc = state.scan, s = state.ship;
  if (sc.cooldown > 0 || s.fuel < SCAN.fuelCost) return false;
  sc.cooldown = SCAN.cooldown;
  s.fuel -= SCAN.fuelCost;
  sc.waves.push({ x: s.x, y: s.y, r: 0, max: scanRadius(state), hit: new Set(), locked: false });
  state.stats.scans += 1;
  return true;
}

function surveyReach(state, site) {
  const body = site.bodyId ? state.sector.byId[site.bodyId] : null;
  return SCAN.surveyRange + (body ? body.r : 0);
}

/** Advance waves; pushes {type:'reveal'|'lock'|'discovery', site} events. */
export function updateScanner(state, dt, events) {
  const sc = state.scan;
  sc.cooldown = Math.max(0, sc.cooldown - dt);
  for (const w of sc.waves) {
    w.r += SCAN.speed * dt;
    for (const site of state.sector.sites) {
      if (w.hit.has(site.id)) continue;
      const d = Math.hypot(site.x - w.x, site.y - w.y);
      if (d > w.r || d > w.max) continue;
      w.hit.add(site.id);
      sc.blips.push({ x: site.x, y: site.y, age: 0, hidden: site.hidden });
      if (site.hidden) {
        site.hidden = false;
        events.push({ type: 'reveal', site });
      }
      site.known = true;
      if (site.surveyed) continue;
      // Lock the richest target per unit distance among the sites this wave has touched.
      const merit = site.value / Math.max(200, Math.hypot(site.x - state.ship.x, site.y - state.ship.y));
      if (!w.locked || merit > w.locked) {
        w.locked = merit;
        if (sc.lock !== site.id) events.push({ type: 'lock', site });
        sc.lock = site.id;
      }
      if (!sc.pending && Math.hypot(site.x - state.ship.x, site.y - state.ship.y) <= surveyReach(state, site)) {
        sc.pending = { siteId: site.id, delay: 0.3 };
      }
    }
    if (w.r >= w.max && !w.fogged) {
      w.fogged = true;
      revealFog(state, w.x, w.y, w.max * 0.85);
    }
  }
  sc.waves = sc.waves.filter((w) => w.r < w.max + 260);
  for (const b of sc.blips) b.age += dt;
  sc.blips = sc.blips.filter((b) => b.age < 2.4);

  if (sc.lock) {
    const site = state.sector.sites.find((s) => s.id === sc.lock);
    if (!site || site.surveyed || Math.hypot(site.x - state.ship.x, site.y - state.ship.y) > scanRadius(state) * 2.4) sc.lock = null;
  }
  if (sc.pending) {
    sc.pending.delay -= dt;
    if (sc.pending.delay <= 0) {
      const site = state.sector.sites.find((s) => s.id === sc.pending.siteId);
      sc.pending = null;
      if (site && !site.surveyed) events.push({ type: 'discovery', site });
    }
  }
}

export function describeEffect(effect, state) {
  const chips = [];
  if (effect.data) chips.push({ text: `+${effect.data} DATA`, tone: 'amber' });
  if (effect.fuel) chips.push({ text: `+${effect.fuel} FUEL`, tone: 'teal' });
  if (effect.hull) chips.push({ text: `${effect.hull > 0 ? '+' : '−'}${Math.abs(effect.hull)} HULL`, tone: effect.hull > 0 ? 'ok' : 'danger' });
  if (effect.install) chips.push({ text: `${state?.loadout[effect.install] ? 'ALREADY FITTED: ' : 'INSTALL '}${upgradeName(effect.install).toUpperCase()}`, tone: 'violet' });
  if (effect.reveal === 'outer') chips.push({ text: 'REVEAL ALL OUTER SITES', tone: 'violet' });
  if (effect.reveal === 'nearby') chips.push({ text: 'REVEAL SITES WITHIN 2600u', tone: 'violet' });
  return chips;
}

/** Resolve one branch of a discovery and file it in the Expedition Log. */
export function applyDiscoveryChoice(state, site, index) {
  const choice = site.choices[index];
  const e = choice.effect, s = state.ship;
  const chips = describeEffect(e, state);
  if (e.data) { state.credits += e.data; state.charted += e.data; }
  if (e.fuel) s.fuel = Math.min(SHIP.fuelMax, s.fuel + e.fuel);
  if (e.hull) s.hull = Math.max(1, Math.min(SHIP.hullMax, s.hull + e.hull));
  if (e.install) installUpgrade(state, e.install);
  if (e.reveal) {
    for (const o of state.sector.sites) {
      const hit = e.reveal === 'outer' ? o.tier === 'outer' : Math.hypot(o.x - site.x, o.y - site.y) < 2600;
      if (hit) { o.hidden = false; o.known = true; revealFog(state, o.x, o.y, 300); }
    }
  }
  site.surveyed = true;
  if (state.scan.lock === site.id) state.scan.lock = null;
  state.discoveries.push(site.id);
  state.log.push({ name: site.name, kind: site.kind, choice: choice.label, effect: chips.map((c) => c.text).join('  '), cycle: state.cycle });
  return chips;
}
