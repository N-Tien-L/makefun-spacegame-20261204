// Kepler Drift — game state, fixed-step loop, mode flow (title, flight, discovery, starmap, summary).
import { MISSION, SCAN, SHIP, STEP, TIERS } from './config.js';
import { createRng } from './random.js';
import { generateSector, pickTarget, siteById } from './sector.js';
import { emitParticle, predictTrajectory, stepShip, updateParticles } from './physics.js';
import { FOG_N, applyDiscoveryChoice, createScanner, describeEffect, revealFog, triggerScan, updateScanner } from './scanner.js';
import { UPGRADES, buyUpgrade, createLoadout } from './upgrades.js';
import { createWorldArt, drawBackdrop, drawSectorLayer, drawSpecimenIllustration, drawWorldOverlays, toWorld } from './render-world.js';
import { drawParticles, drawShip, drawTrajectory } from './render-ship.js';
import { drawStarmap, starmapHit } from './render-map.js';
import { drawHud, fmt } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { runShot } from './shots.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const input = createInput(canvas);
const $ = (id) => document.getElementById(id);

let state = null, art = null, artSeed = null, clock = 0, mapHits = [], frozen = false;
const cam = { x: 0, y: 0, zoom: 0.7 };
const view = { W: innerWidth, H: innerHeight, dpr: 1 };

export function createExpedition(seed) {
  const sector = generateSector(seed);
  const port = sector.byId.halcyon;
  const s = {
    seed, sector, mode: 'title', time: 0, cycle: 0,
    ship: { x: port.x + 70, y: port.y + 95, vx: 0, vy: 0, a: 0.05, av: 0, bank: 0, thrust: 0, fuel: SHIP.fuelMax, hull: SHIP.hullMax, hitFlash: 0, ionized: 0, braking: false },
    loadout: createLoadout(), credits: 120, charted: 0, discoveries: [], log: [],
    scan: createScanner(), waypoint: null, route: [], particles: [], fxRng: createRng(seed * 3 + 1),
    fog: new Uint8Array(FOG_N * FOG_N), docked: true, siphoning: null, scooping: 0, fogTimer: 0,
    stats: { fuelBurned: 0, distance: 0, scans: 0, maxSpeed: 0, upgrades: 0 },
    toasts: [], strand: 0, card: null, end: null, lastDamage: null, shipScale: 1,
  };
  revealFog(s, port.x, port.y, 1500);
  return s;
}

function toast(text, color) {
  state.toasts.push({ text, color, life: 3, max: 3 });
  if (state.toasts.length > 3) state.toasts.shift();
}

function setWaypointFromRoute() {
  const hop = state.route[0];
  state.waypoint = hop ? { x: hop.x, y: hop.y, id: hop.id, name: hop.name } : null;
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'reveal') { toast(`HIDDEN SITE REVEALED · ${e.site.name.toUpperCase()}`, '#ffbe5c'); audio.reveal(); }
    else if (e.type === 'discovery' && state.mode === 'play') openCard(e.site);
  }
}

function stepGame(ctl, dt) {
  if (state.mode !== 'play') return;
  state.time += dt;
  state.cycle = Math.floor(state.time / MISSION.cycleSeconds);
  stepShip(state, ctl, dt);
  updateParticles(state, dt);
  const events = [];
  updateScanner(state, dt, events);
  handleEvents(events);
  state.fogTimer -= dt;
  if (state.fogTimer <= 0) { state.fogTimer = 0.25; revealFog(state, state.ship.x, state.ship.y, 700); }
  if (state.waypoint && Math.hypot(state.waypoint.x - state.ship.x, state.waypoint.y - state.ship.y) < 340) {
    toast(`WAYPOINT REACHED · ${state.waypoint.name?.toUpperCase() ?? 'NAV MARK'}`, '#8dff9e');
    if (state.route.length && state.route[0].id === state.waypoint.id) state.route.shift();
    setWaypointFromRoute();
  }
  for (const tt of state.toasts) tt.life -= dt;
  state.toasts = state.toasts.filter((tt) => tt.life > 0);

  const s = state.ship;
  const recovering = state.docked || state.siphoning || state.scooping;
  state.strand = s.fuel <= 0.01 && !recovering ? state.strand + dt : 0;
  if (s.hull <= 0) endExpedition('lost');
  else if (state.charted >= MISSION.dataGoal && state.docked) endExpedition('complete');
  else if (state.cycle >= MISSION.cycleLimit) endExpedition('timeout');
  else if (state.strand > MISSION.strandSeconds) endExpedition('stranded');
}

/** Title-screen attract loop: the Albatross drifts past Aurelia under a gentle burn. */
function stepAttract(dt) {
  const s = state.ship, rng = state.fxRng;
  s.thrust = 0.9; s.bank = Math.sin(state.time * 0.6) * 0.5;
  s.x += s.vx * dt; s.y += s.vy * dt; state.time += dt;
  for (let i = 0; i < 2; i++) {
    const ca = Math.cos(s.a), sa = Math.sin(s.a), sp = rng.range(160, 260), spread = rng.range(-0.16, 0.16);
    emitParticle(state, { x: s.x - ca * 30 * state.shipScale, y: s.y - sa * 30 * state.shipScale, vx: s.vx - Math.cos(s.a + spread) * sp, vy: s.vy - Math.sin(s.a + spread) * sp, life: rng.range(0.4, 0.9), max: 0.9, size: rng.range(2, 4) * state.shipScale, color: '#8ff7ff', add: true, drag: 2 });
  }
  updateParticles(state, dt);
  const a = state.sector.byId.aurelia;
  if (s.x > a.x + 700) Object.assign(s, { x: a.x - 900, y: a.y + 560 });
}

function placeAttract() {
  const a = state.sector.byId.aurelia, s = state.ship;
  Object.assign(s, { x: a.x - 210, y: a.y + 330, vx: 46, vy: -16, a: -0.33, thrust: 0.9 });
}

// ---------------------------------------------------------------- discovery card

function openCard(site) {
  state.mode = 'card';
  state.card = { siteId: site.id, t: 0 };
  audio.discovery();
  const tier = TIERS.find((tt) => tt.id === site.tier);
  $('card-kicker').textContent = `SPECIMEN ${String(state.discoveries.length + 1).padStart(2, '0')} · ${tier.name.toUpperCase()} · ${site.cls.toUpperCase()}`;
  $('card-kicker').style.color = tier.color;
  $('card-title').textContent = site.name;
  $('card-lore').textContent = site.lore;
  const dist = Math.hypot(site.x - state.sector.byId.halcyon.x, site.y - state.sector.byId.halcyon.y);
  $('card-stats').innerHTML = `<div><span>BASE YIELD</span><b>+${site.value}</b></div><div><span>TIER</span><b style="color:${tier.color}">×${tier.mult}</b></div><div><span>FROM HALCYON</span><b>${fmt(dist)}u</b></div>`;
  site.choices.forEach((c, i) => {
    const btn = $(`choice-${i}`);
    btn.querySelector('.choice-label').textContent = c.label;
    btn.querySelector('.choice-chips').innerHTML = describeEffect(c.effect, state).map((ch) => `<i class="chip ${ch.tone}">${ch.text}</i>`).join('');
  });
  drawSpecimenIllustration($('specimen'), art, state, site, clock);
  $('card').classList.remove('hidden');
}

function chooseOption(index) {
  if (state.mode !== 'card') return;
  const site = siteById(state.sector, state.card.siteId);
  const chips = applyDiscoveryChoice(state, site, index);
  audio.click();
  toast(`${site.name.toUpperCase()} · ${chips.map((c) => c.text).join(' · ')}`, '#ffbe5c');
  state.card = null;
  state.mode = 'play';
  $('card').classList.add('hidden');
  if (state.route.length && state.route[0].id === site.id) { state.route.shift(); setWaypointFromRoute(); }
}

// ---------------------------------------------------------------- summary

const RANKS = [[2300, 'Cartographer Laureate'], [1700, 'Deep-Rim Surveyor'], [1100, 'Reach Pathfinder'], [550, 'Drift Cadet'], [-Infinity, 'Lost Signal']];

function endExpedition(kind) {
  state.mode = 'end';
  const s = state, score = s.charted + s.discoveries.length * 25 + (kind === 'complete' ? 400 : 0) - (kind === 'lost' ? 200 : 0);
  const rank = RANKS.find(([min]) => score >= min)[1];
  const titles = { complete: 'MISSION COMPLETE', stranded: 'STRANDED IN THE DRIFT', lost: 'HULL BREACH — SIGNAL LOST', timeout: 'SURVEY WINDOW CLOSED' };
  const notes = {
    complete: 'Survey filed at Port Halcyon. The Reach is a little less dark tonight.',
    stranded: 'Tanks dry, the Albatross drifts on. A rescue tender logs your final coordinates.',
    lost: `The hull gave way to ${s.lastDamage ?? 'the dark'}. Your charts were relayed home.`,
    timeout: 'The charter window has closed. The Reach will wait for another season.',
  };
  $('end-title').textContent = titles[kind];
  $('end-title').className = kind === 'complete' ? 'good' : 'bad';
  $('end-note').textContent = notes[kind];
  $('end-rank').textContent = rank;
  const rows = [
    ['DATA CHARTED', fmt(s.charted)], ['SITES SURVEYED', `${s.discoveries.length} / ${s.sector.sites.length}`],
    ['CYCLES ELAPSED', `${s.cycle} / ${MISSION.cycleLimit}`], ['FUEL BURNED', fmt(s.stats.fuelBurned)],
    ['DISTANCE', `${(s.stats.distance / 1000).toFixed(1)} ku`], ['TOP SPEED', `${fmt(s.stats.maxSpeed)} u/s`],
    ['SCANS FIRED', fmt(s.stats.scans)], ['MODULES FITTED', `${s.stats.upgrades} / ${UPGRADES.length}`], ['SCORE', fmt(score)],
  ];
  $('end-stats').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  $('end').classList.remove('hidden');
}

// ---------------------------------------------------------------- flow

function ensureArt() {
  if (artSeed !== state.seed) { art = createWorldArt(state.sector); artSeed = state.seed; }
}

function newExpedition(seed) {
  state = createExpedition(seed);
  ensureArt();
  placeAttract();
  for (const id of ['card', 'end']) $(id).classList.add('hidden');
  $('title').classList.remove('hidden');
  $('seed-label').textContent = `SECTOR SEED ${seed}`;
  return state;
}

function launch() {
  const port = state.sector.byId.halcyon;
  state.particles.length = 0;
  Object.assign(state.ship, { x: port.x + 70, y: port.y + 95, vx: 0, vy: 0, a: 0.05, thrust: 0, bank: 0 });
  state.mode = 'play'; state.docked = true; state.time = 0;
  $('title').classList.add('hidden');
  toast('UNDOCKED FROM PORT HALCYON · GOOD HUNTING', '#8dff9e');
  cam.x = state.ship.x; cam.y = state.ship.y;
}

function toggleMap() {
  if (state.mode === 'play') state.mode = 'map';
  else if (state.mode === 'map') state.mode = 'play';
  audio.click();
}

function addHop(target) {
  const last = state.route[state.route.length - 1];
  if (last && last.id === target.id) state.route.pop();
  else if (state.route.length < 6) state.route.push(target);
  setWaypointFromRoute();
  audio.click();
}

function tryBuy(id) {
  if (buyUpgrade(state, id)) { audio.install(); toast(`MODULE INSTALLED · ${UPGRADES.find((u) => u.id === id).name.toUpperCase()}`, '#8dff9e'); }
  else audio.alarm();
}

function handleInput() {
  for (const code of input.takePresses()) {
    if (state.mode === 'title' && (code === 'Enter' || code === 'Space')) { audio.unlock(); launch(); continue; }
    if (state.mode === 'play') {
      if (code === 'Space' || code === 'KeyE') { if (triggerScan(state)) audio.ping(); }
      else if (code === 'KeyM') toggleMap();
      else if (code === 'KeyN') audio.toggleMute();
      else if (code === 'Escape') { state.waypoint = null; state.route = []; }
    } else if (state.mode === 'map') {
      if (code === 'KeyM' || code === 'Escape') toggleMap();
      else if (code === 'Backspace') { state.route.pop(); setWaypointFromRoute(); }
      else if (code === 'KeyC') { state.route = []; setWaypointFromRoute(); }
      else { const u = UPGRADES.find((x) => `Digit${x.key}` === code); if (u) tryBuy(u.id); }
    } else if (state.mode === 'card') {
      if (code === 'Digit1') chooseOption(0);
      else if (code === 'Digit2') chooseOption(1);
    } else if (state.mode === 'end' && code === 'Enter') newExpedition(randomSeed());
  }
  for (const c of input.takeClicks()) {
    if (state.mode === 'play' && c.button === 0) {
      const w = toWorld(cam, view.W, view.H, c.x, c.y), hit = pickTarget(state.sector, w.x, w.y, 30 / cam.zoom);
      state.route = [];
      state.waypoint = hit ? { x: hit.x, y: hit.y, id: hit.site?.id ?? hit.body.id, name: hit.name } : { x: w.x, y: w.y, id: null, name: 'Nav Mark' };
      audio.click();
    } else if (state.mode === 'play' && c.button === 2) state.waypoint = null;
    else if (state.mode === 'map') {
      const hit = starmapHit(mapHits, c.x, c.y);
      if (hit?.type === 'hop') addHop(hit.target);
      else if (hit?.type === 'upgrade') tryBuy(hit.id);
    }
  }
}

const randomSeed = () => 1 + Math.floor(Math.random() * 99999);

// ---------------------------------------------------------------- camera & render

function updateCamera(dt) {
  const s = state.ship, W = view.W;
  let tx, ty, tz;
  if (state.mode === 'title') {
    const a = state.sector.byId.aurelia;
    tx = a.x - 330; ty = a.y + 40; tz = 0.92;
  } else if (state.mode === 'card') {
    const site = siteById(state.sector, state.card.siteId);
    tz = 0.72; tx = site.x + (W * 0.2) / tz; ty = site.y;
  } else {
    const sp = Math.hypot(s.vx, s.vy);
    tz = Math.max(0.5, Math.min(0.8, 0.8 - sp / 1500));
    tx = s.x + s.vx * 0.55; ty = s.y + s.vy * 0.55;
  }
  const k = Math.min(1, dt * 2.5);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.zoom += (tz - cam.zoom) * k;
}

function hoverTarget() {
  if (state.mode !== 'play' || !input.mouse.inside) return null;
  const w = toWorld(cam, view.W, view.H, input.mouse.x, input.mouse.y);
  return pickTarget(state.sector, w.x, w.y, 30 / cam.zoom);
}

function render() {
  const { W, H, dpr } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.shipScale = state.mode === 'title' ? 1.9 : Math.max(1, 0.95 / cam.zoom);
  drawBackdrop(ctx, art, cam, W, H, clock);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  drawSectorLayer(ctx, art, state, cam, W, H, clock);
  if (state.mode !== 'title' && !state.docked) drawTrajectory(ctx, predictTrajectory(state, 5.5, 72), state.ship, cam.zoom);
  drawParticles(ctx, state.particles, false);
  drawShip(ctx, state.ship, clock, state.shipScale);
  drawParticles(ctx, state.particles, true);
  ctx.restore();
  const hover = hoverTarget();
  if (state.mode !== 'title') drawWorldOverlays(ctx, state, cam, W, H, clock, hover);
  if (state.mode === 'play' || state.mode === 'card') drawHud(ctx, state, view, clock, { hover, mouse: input.mouse, cooldownMax: SCAN.cooldown, compact: state.mode === 'card' });
  if (state.mode === 'map') mapHits = drawStarmap(ctx, art, state, W, H, clock, input.mouse.inside ? input.mouse : null).hits;
}

function resize() {
  view.W = innerWidth; view.H = innerHeight;
  view.dpr = SHOT ? 1 : Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(view.W * view.dpr); canvas.height = Math.round(view.H * view.dpr);
  if (frozen) render();
}

let last = 0, acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || STEP);
  last = now;
  clock += dt;
  handleInput();
  if (state.mode === 'title') stepAttract(dt);
  else {
    acc += dt;
    const ctl = input.controls();
    while (acc >= STEP) { stepGame(ctl, STEP); acc -= STEP; }
  }
  audio.setThrust(state.mode === 'play' ? state.ship.thrust : 0, state.ship.thrust > 1.2);
  updateCamera(dt);
  render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot

$('launch').addEventListener('click', () => { audio.unlock(); launch(); });
$('restart').addEventListener('click', () => { audio.unlock(); newExpedition(randomSeed()); });
for (const i of [0, 1]) $(`choice-${i}`).addEventListener('click', () => chooseOption(i));
input.onGesture(() => audio.unlock());
addEventListener('resize', resize);
resize();

const seedParam = parseInt(params.get('seed') ?? '', 10);
if (SHOT) {
  // Deterministic showcase: step the real simulation into a scene, render once, freeze.
  document.body.classList.add('shot');
  const api = {
    newExpedition, launch, chooseOption, toggleMap, addHop,
    get state() { return state; },
    step(ctl, n) { for (let i = 0; i < n; i++) { stepGame(ctl, STEP); clock += STEP; } },
    attract(n) { for (let i = 0; i < n; i++) { stepAttract(STEP); clock += STEP; } },
    scan: () => triggerScan(state),
    buy: (id) => buyUpgrade(state, id),
    settleCamera() { for (let i = 0; i < 240; i++) updateCamera(STEP); },
    setCamera(c) { Object.assign(cam, c); },
    view,
  };
  window.__kepler = api;
  runShot(SHOT, Number.isFinite(seedParam) ? seedParam : 42, api);
  frozen = true;
  if (state.mode === 'card') drawSpecimenIllustration($('specimen'), art, state, siteById(state.sector, state.card.siteId), clock);
  render();
} else {
  newExpedition(Number.isFinite(seedParam) ? seedParam : randomSeed());
  requestAnimationFrame((now) => { last = now; frame(now); });
}
