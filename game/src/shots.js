// Deterministic showcase scenes for ?shot=explore|discovery|starmap|title&seed=N.
// Each scene drives the real simulation: actual scans, discovery choices, docking and upgrade
// purchases. Long transits are fast-forwarded with the route planner's own fuel/time estimate.
import { estimateRoute } from './physics.js';
import { revealFog } from './scanner.js';

const IDLE = {};

function fastTravel(api, x, y) {
  const st = api.state, s = st.ship;
  const est = estimateRoute(s.x, s.y, x, y, st.loadout);
  for (let f = 0; f <= 1; f += 500 / Math.max(500, est.distance)) revealFog(st, s.x + (x - s.x) * f, s.y + (y - s.y) * f, 700);
  st.time += est.seconds;
  const burn = Math.min(s.fuel - 4, est.fuel);
  s.fuel -= burn; st.stats.fuelBurned += burn; st.stats.distance += est.distance;
  Object.assign(s, { x, y, vx: 0, vy: 0 });
  st.docked = false;
  st.particles.length = 0;
  st.scan.cooldown = 0;
}

function survey(api, site, choice, ox = -300, oy = 170) {
  fastTravel(api, site.x + ox, site.y + oy);
  api.state.scan.cooldown = 0;
  api.scan();
  for (let i = 0; i < 150 && api.state.mode !== 'card'; i++) api.step(IDLE, 1);
  if (api.state.mode === 'card') api.chooseOption(choice);
  api.step(IDLE, 90); // let the wave finish and the toasts settle
}

function dockAndRefit(api, buy) {
  const port = api.state.sector.byId.halcyon;
  fastTravel(api, port.x + 70, port.y + 95);
  api.step(IDLE, 60 * 4);
  for (const id of buy) api.buy(id);
}

/** The first leg of an expedition, shared by the flight scenes: four logged discoveries and a refit. */
function stageEarlyExpedition(api, seed) {
  api.newExpedition(seed);
  api.launch();
  const st = api.state, sites = st.sector.sites, byId = (id) => sites.find((x) => x.id === id);
  const inner = sites.filter((x) => x.tier === 'inner' && !x.bodyId);
  survey(api, inner[0], 0);
  survey(api, inner[1], 0);
  survey(api, byId('cinder'), 1, -260, 160);
  survey(api, byId('vespera'), 1);
  dockAndRefit(api, ['ion']);
  return byId;
}

const SCENES = {
  explore(api, seed) {
    stageEarlyExpedition(api, seed);
    const st = api.state, th = st.sector.byId.thalassa;
    fastTravel(api, th.x - 700, th.y + 420);
    Object.assign(st.ship, { vx: 40, vy: -60, a: -1.1 });
    api.step({ thrust: true }, 30);
    api.scan();
    api.step({ thrust: true }, 28);
    api.step({ thrust: true, overdrive: true, right: true }, 12);
    api.setCamera({ x: th.x - 120 / 0.62, y: th.y + 110 / 0.62, zoom: 0.62 });
  },

  discovery(api, seed) {
    const byId = stageEarlyExpedition(api, seed);
    survey(api, byId('thalassa'), 0, -420, 260);
    const loom = api.state.sector.byId.loom;
    fastTravel(api, loom.x - 400, loom.y + 250);
    api.state.ship.a = -0.6;
    api.step({ thrust: true }, 8);
    api.scan();
    for (let i = 0; i < 200 && api.state.mode !== 'card'; i++) api.step(IDLE, 1);
    api.settleCamera();
  },

  starmap(api, seed) {
    const byId = stageEarlyExpedition(api, seed);
    survey(api, byId('thalassa'), 0, -420, 260);
    const st = api.state, v = st.sector.byId.vespera;
    fastTravel(api, v.x + 900, v.y - 700);
    api.scan();
    api.step(IDLE, 80);
    api.step({ thrust: true }, 20);
    const ship = st.ship;
    const known = st.sector.sites.filter((x) => !x.surveyed && x.known && !x.hidden && x.tier !== 'inner' && x.id !== 'aurelia');
    known.sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y));
    const hop = (x) => ({ id: x.id, name: x.name, x: x.x, y: x.y });
    const port = st.sector.byId.halcyon;
    for (const target of [known[0], byId('aurelia'), { id: 'halcyon', name: port.name, x: port.x, y: port.y }]) if (target) api.addHop(hop(target));
    api.toggleMap();
  },

  title(api, seed) {
    api.newExpedition(seed);
    api.attract(200);
    api.settleCamera();
  },
};

export function runShot(name, seed, api) {
  (SCENES[name] ?? SCENES.title)(api, seed);
}
