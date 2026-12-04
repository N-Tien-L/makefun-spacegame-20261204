// The Oakhaven Reach: hand-placed landmark bodies plus a seeded scatter of minor sites,
// He-3 vents, ion hazard pockets and asteroid fields.
import { TIERS, tierAt } from './config.js';
import { createRng } from './random.js';

const polar = (r, a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

const LANDMARKS = [
  { id: 'oakhaven', name: 'Oakhaven Primary', kind: 'star', cls: 'K-type Primary Star', ...polar(0, 0), r: 150, gm: 2.6e7 },
  { id: 'halcyon', name: 'Port Halcyon', kind: 'station', cls: 'Refuel & Upgrade Waystation', ...polar(1150, 2.35), r: 64, gm: 0 },
  {
    id: 'thalassa', name: 'Thalassa-3', kind: 'ocean', cls: 'Oceanic World', x: 1700, y: -200, r: 122, gm: 2.6e6,
    atmo: [110, 200, 255], value: 170,
    lore: 'A world-ocean nine hundred kilometres deep, its tides keyed to Aurelia’s pull. Bioluminescent shoals pulse in slow prime-number rhythms beneath the cloud decks.',
    choices: [
      { label: 'Map Abyssal Currents', effect: { data: 170 } },
      { label: 'Harvest Deuterium Spray', effect: { data: 70, fuel: 35 } },
    ],
  },
  {
    id: 'aurelia', name: 'Aurelia Prime', kind: 'gas', cls: 'Ringed Gas Giant', x: 2265, y: 300, r: 240, gm: 7e6,
    atmo: [255, 196, 120], value: 230, ring: { inner: 1.38, outer: 2.2, tilt: -0.36, squash: 0.33 },
    lore: 'Banded in amber and rust, Aurelia’s rings are the frozen record of a moon that strayed too close. Storms the size of continents drum along its equator.',
    choices: [
      { label: 'Chart Storm Bands', effect: { data: 230 } },
      { label: 'Skim Ring Ice', effect: { data: 80, fuel: 45, hull: -10 } },
    ],
  },
  {
    id: 'cinder', name: 'Cinder-IX', kind: 'volcanic', cls: 'Volcanic Moon', x: 2265 + 640, y: 300 + 430, r: 66, gm: 1.2e6,
    atmo: [255, 120, 60], value: 260,
    lore: 'Tidally kneaded by Aurelia, Cinder-IX bleeds magma through fissures hundreds of kilometres long. Its night side never fully darkens.',
    choices: [
      { label: 'Forge Hull Plating', effect: { hull: 40, install: 'thermal' } },
      { label: 'Sample Magma Isotopes', effect: { data: 260 } },
    ],
  },
  {
    id: 'vespera', name: 'Vespera', kind: 'ice', cls: 'Crystalline Ice World', ...polar(3700, 2.0), r: 116, gm: 2.4e6,
    atmo: [170, 235, 255], value: 300,
    lore: 'Vespera’s crust is one continuous lattice of resonant ice. Lidar returns ring back for minutes, as if the planet were answering.',
    choices: [
      { label: 'Harvest Resonant Crystal', effect: { data: 300 } },
      { label: 'Grow Scoop Lattice', effect: { data: 90, install: 'scoop' } },
    ],
  },
  {
    id: 'loom', name: 'Relay-07 “Loom”', kind: 'beacon', cls: 'Ancient Derelict Beacon', ...polar(5300, -2.3), r: 70, gm: 0,
    atmo: [255, 210, 120], value: 380,
    lore: 'A kilometre-tall lattice of woven alloy, still broadcasting a carrier tone older than the Reach charter. Its weave encodes coordinates no survey has ever matched.',
    choices: [
      { label: 'Decode Deep-Rim Coordinates', effect: { data: 220, reveal: 'outer' } },
      { label: 'Siphon Fuel Cells', effect: { data: 120, fuel: 40 } },
    ],
  },
  {
    id: 'sable', name: 'Sable Rift', kind: 'rift', cls: 'Gravity Anomaly', ...polar(6100, 0.9), r: 72, gm: 2.2e7,
    atmo: [170, 140, 255], value: 480,
    lore: 'Light bends into a slow spiral around nothing at all. Instruments read the mass of three suns folded into a point that should not hold together.',
    choices: [
      { label: 'Extract Relic Core', effect: { data: 480, hull: -25 } },
      { label: 'Calibrate Deep Lidar', effect: { data: 260, install: 'lidar' } },
    ],
  },
];

const MINOR = {
  derelict: {
    cls: 'Derelict Hulk',
    names: ['Marisol', 'Kestrel Nine', 'Wren’s Lament', 'Ninefold', 'Calder Reach', 'Saint Ilse', 'Lantern Moth'],
    lore: (n) => `The survey tender ${n} drifts dark, her hatches frozen open. Her black-box still hums with an unfinished chart.`,
    choices: (v) => [
      { label: 'Salvage Data Core', effect: { data: v } },
      { label: 'Strip Reactor Cells', effect: { data: Math.round(v * 0.4), fuel: 28 } },
    ],
  },
  vent: {
    cls: 'Helium-3 Vent',
    names: ['Theta', 'Iota', 'Kappa', 'Sigma', 'Omicron', 'Rho'],
    lore: () => 'A fracture in a captured planetesimal plumes helium-3 into the dark. Hold station inside the plume to siphon fuel.',
    choices: (v) => [
      { label: 'Tap Vent Reserve', effect: { fuel: 50 } },
      { label: 'Log Isotope Plume', effect: { data: v } },
    ],
  },
  comet: {
    cls: 'Long-Period Comet',
    names: ['Ashgrove', 'Tamsin', 'Orrel', 'Pellucid', 'Hollis', 'Merrow'],
    lore: (n) => `Comet ${n} tumbles sunward on a forty-thousand-year orbit, shedding a tail of glittering volatiles.`,
    choices: (v) => [
      { label: 'Drill Core Sample', effect: { data: v } },
      { label: 'Patch Hull with Ice', effect: { data: Math.round(v * 0.35), hull: 22 } },
    ],
  },
  relic: {
    cls: 'Relic Shard',
    names: ['I', 'II', 'III', 'IV', 'V', 'VI'],
    lore: () => 'A shard of the same woven alloy as the Loom, etched with glyphs that shift under lidar light.',
    choices: (v) => [
      { label: 'Extract Relic Core', effect: { data: Math.round(v * 1.6), hull: -15 } },
      { label: 'Read Glyph Lattice', effect: { data: Math.round(v * 0.6), reveal: 'nearby' } },
    ],
  },
};

const MINOR_PLAN = [
  ['inner', ['derelict', 'comet', 'derelict']],
  ['amber', ['derelict', 'vent', 'comet', 'relic', 'vent', 'derelict']],
  ['outer', ['vent', 'relic', 'derelict', 'comet', 'relic', 'vent']],
];
const VALUE = { inner: [50, 70], amber: [100, 140], outer: [170, 230] };

export function generateSector(seed) {
  const rng = createRng(seed * 7919 + 13);
  const bodies = LANDMARKS.map((b) => ({ ...b, tier: tierAt(b.x, b.y).id }));
  const sites = [];
  for (const b of bodies) {
    if (!b.choices) continue;
    sites.push({
      id: b.id, name: b.name, kind: b.kind, cls: b.cls, x: b.x, y: b.y, tier: b.tier, bodyId: b.id,
      value: b.value, lore: b.lore, choices: b.choices, hidden: false, known: true, surveyed: false,
    });
  }

  const clear = (x, y, gap) => bodies.every((b) => Math.hypot(b.x - x, b.y - y) > gap + b.r * 2.4)
    && sites.every((s) => Math.hypot(s.x - x, s.y - y) > gap);
  const used = {};
  for (const [tierId, kinds] of MINOR_PLAN) {
    const tier = TIERS.find((t) => t.id === tierId);
    kinds.forEach((kind, i) => {
      let x = 0, y = 0;
      for (let tries = 0; tries < 200; tries++) {
        const p = polar(rng.range(tier.r0 + 350, tier.r1 - 300), rng.range(0, Math.PI * 2));
        x = p.x; y = p.y;
        if (clear(x, y, 650)) break;
      }
      const def = MINOR[kind];
      const pool = def.names;
      used[kind] = (used[kind] ?? rng.int(0, pool.length - 1)) + 1;
      const nm = pool[used[kind] % pool.length];
      const name = kind === 'derelict' ? `Hulk ${nm}` : kind === 'vent' ? `He-3 Vent ${nm}` : kind === 'comet' ? `Comet ${nm}` : `Relic Shard ${nm}`;
      const v = Math.round(rng.range(...VALUE[tierId]) / 5) * 5;
      sites.push({
        id: `${kind}-${tierId}-${i}`, name, kind, cls: def.cls, x, y, tier: tierId, value: v,
        lore: def.lore(nm), choices: def.choices(v), hidden: !(tierId === 'inner' && i === 0),
        known: tierId === 'inner' && i === 0, surveyed: false, reserve: kind === 'vent' ? 140 : 0,
        spin: rng.range(0, Math.PI * 2),
      });
    });
  }

  const hazards = [];
  for (const [tierId, n] of [['amber', 2], ['outer', 3]]) {
    const tier = TIERS.find((t) => t.id === tierId);
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0;
      for (let tries = 0; tries < 200; tries++) {
        const p = polar(rng.range(tier.r0 + 300, tier.r1 - 300), rng.range(0, Math.PI * 2));
        x = p.x; y = p.y;
        if (clear(x, y, 700) && hazards.every((h) => Math.hypot(h.x - x, h.y - y) > 1200)) break;
      }
      hazards.push({ x, y, r: rng.range(280, 420), phase: rng.range(0, 6.28), name: `Ion Pocket ${String.fromCharCode(65 + hazards.length)}` });
    }
  }

  const rocks = [];
  const addRock = (x, y, size) => {
    if (bodies.some((b) => Math.hypot(b.x - x, b.y - y) < b.r * 2.4 + 260)) return;
    if (sites.some((s) => Math.hypot(s.x - x, s.y - y) < 160)) return;
    const n = rng.int(6, 9), pts = [];
    for (let k = 0; k < n; k++) pts.push(rng.range(0.62, 1.0));
    rocks.push({ x, y, r: size, pts, rot: rng.range(0, 6.28), spin: rng.range(-0.5, 0.5), tone: rng.range(0.75, 1.15) });
  };
  for (let i = 0; i < 420; i++) {
    const a = rng.range(0, Math.PI * 2);
    if (Math.sin(a * 3 + 0.7) > 0.82) continue; // three navigable gaps
    const r = 3020 + (rng.next() + rng.next() - 1) * 230;
    addRock(Math.cos(a) * r, Math.sin(a) * r, rng.range(7, 30));
  }
  for (let c = 0; c < 3; c++) {
    const center = polar(rng.range(4800, 6600), rng.range(0, Math.PI * 2));
    for (let i = 0; i < 26; i++) addRock(center.x + rng.range(-380, 380), center.y + rng.range(-380, 380), rng.range(8, 34));
  }

  return { seed, bodies, sites, hazards, rocks, byId: Object.fromEntries(bodies.map((b) => [b.id, b])) };
}

export function siteById(sector, id) {
  return sector.sites.find((s) => s.id === id) ?? null;
}

/** Everything a pointer can hover: bodies (stations included) and visible sites. */
export function pickTarget(sector, x, y, slack = 40) {
  let best = null, bestD = Infinity;
  for (const s of sector.sites) {
    if (s.hidden) continue;
    const body = s.bodyId ? sector.byId[s.bodyId] : null;
    const d = Math.hypot(s.x - x, s.y - y) - (body ? body.r : 30) - slack;
    if (d < 0 && d < bestD) { bestD = d; best = { site: s, body, x: s.x, y: s.y, name: s.name, cls: s.cls, tier: s.tier }; }
  }
  for (const b of sector.bodies) {
    if (b.choices) continue;
    const d = Math.hypot(b.x - x, b.y - y) - b.r - slack;
    if (d < 0 && d < bestD) { bestD = d; best = { site: null, body: b, x: b.x, y: b.y, name: b.name, cls: b.cls, tier: b.tier }; }
  }
  return best;
}
