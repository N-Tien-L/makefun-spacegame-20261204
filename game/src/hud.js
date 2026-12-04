// Diegetic observatory HUD: glass status panel, astrolabe minimap, expedition log, prompts, tooltip.
import { COLORS, FONT, MISSION, MONO, SHIP, TIERS, WORLD_RADIUS, tierAt } from './config.js';
import { estimateRoute } from './physics.js';
import { FOG_N } from './scanner.js';
import { UPGRADES } from './upgrades.js';

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pad3 = (n) => String(Math.floor(n)).padStart(3, '0');

export function glassPanel(ctx, x, y, w, h, accent = COLORS.amber) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,13,28,0.8)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(160,190,230,0.22)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 6); ctx.stroke();
  ctx.strokeStyle = accent; ctx.lineWidth = 2;
  const k = 14;
  ctx.beginPath();
  ctx.moveTo(x, y + k); ctx.lineTo(x, y); ctx.lineTo(x + k, y);
  ctx.moveTo(x + w - k, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - k);
  ctx.stroke();
  ctx.restore();
}

export function drawKindGlyph(ctx, kind, x, y, r, color) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(1.5, r * 0.18);
  ctx.beginPath();
  if (kind === 'gas') { ctx.arc(0, 0, r * 0.5, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, 0, r * 0.95, r * 0.3, -0.35, 0, 6.283); ctx.stroke(); }
  else if (kind === 'ocean') { ctx.arc(0, 0, r * 0.7, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r * 0.5, 0); ctx.quadraticCurveTo(-r * 0.25, -r * 0.3, 0, 0); ctx.quadraticCurveTo(r * 0.25, r * 0.3, r * 0.5, 0); ctx.stroke(); }
  else if (kind === 'volcanic') { ctx.moveTo(-r * 0.7, r * 0.55); ctx.lineTo(-r * 0.15, -r * 0.55); ctx.lineTo(r * 0.15, -r * 0.55); ctx.lineTo(r * 0.7, r * 0.55); ctx.closePath(); ctx.stroke(); }
  else if (kind === 'ice') { for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI / 3); ctx.moveTo(-r * 0.75, 0); ctx.lineTo(r * 0.75, 0); } ctx.stroke(); }
  else if (kind === 'beacon' || kind === 'relic') { ctx.moveTo(0, -r * 0.8); ctx.lineTo(r * 0.6, r * 0.5); ctx.lineTo(-r * 0.6, r * 0.5); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.18, 0, 6.283); ctx.fill(); }
  else if (kind === 'rift') { ctx.arc(0, 0, r * 0.3, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0.3, 4.2); ctx.stroke(); }
  else if (kind === 'vent') { ctx.moveTo(-r * 0.6, r * 0.6); ctx.lineTo(r * 0.6, r * 0.6); ctx.moveTo(0, r * 0.4); ctx.quadraticCurveTo(-r * 0.5, 0, 0, -r * 0.3); ctx.quadraticCurveTo(r * 0.4, -r * 0.6, 0, -r * 0.85); ctx.stroke(); }
  else if (kind === 'comet') { ctx.arc(-r * 0.35, r * 0.35, r * 0.28, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.moveTo(-r * 0.2, r * 0.1); ctx.lineTo(r * 0.75, -r * 0.65); ctx.moveTo(0, r * 0.4); ctx.lineTo(r * 0.8, -r * 0.2); ctx.stroke(); }
  else if (kind === 'station') { ctx.arc(0, 0, r * 0.65, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke(); }
  else { ctx.rect(-r * 0.6, -r * 0.4, r * 1.2, r * 0.8); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r * 0.6, 0); ctx.lineTo(r * 0.6, 0); ctx.stroke(); }
  ctx.restore();
}

function text(ctx, str, x, y, font, color, align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
}

function bar(ctx, x, y, w, h, f, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
  ctx.fillStyle = 'rgba(8,13,28,0.85)';
  for (let i = 1; i < 10; i++) ctx.fillRect(x + (w * i) / 10 - 1, y, 2, h);
}

function statusPanel(ctx, state, t) {
  const x = 16, y = 16, w = 316, h = 228, s = state.ship;
  glassPanel(ctx, x, y, w, h, COLORS.amber);
  text(ctx, 'SV-14 ALBATROSS', x + 16, y + 24, `700 13px ${FONT}`, COLORS.amber);
  const tier = tierAt(s.x, s.y);
  text(ctx, tier.name.toUpperCase(), x + w - 16, y + 24, `600 12px ${FONT}`, tier.color, 'right');

  const fuelF = s.fuel / SHIP.fuelMax, hullF = s.hull / SHIP.hullMax;
  const warn = (f) => f < 0.25 && Math.sin(t * 8) > 0;
  const fuelCol = fuelF < 0.25 ? COLORS.danger : COLORS.teal;
  const hullCol = hullF < 0.3 ? COLORS.danger : hullF < 0.6 ? COLORS.amber : COLORS.ok;
  const col = (cx, label, value, unit, f, color, blink) => {
    text(ctx, label, cx, y + 50, `600 12px ${FONT}`, COLORS.dim);
    text(ctx, value, cx, y + 84, `700 34px ${FONT}`, blink ? '#ffffff' : color);
    const vw = ctx.measureText(value).width;
    text(ctx, unit, cx + vw + 4, y + 84, `600 15px ${FONT}`, color);
    bar(ctx, cx, y + 93, 128, 8, f, color);
  };
  col(x + 16, 'FUEL', String(Math.round(s.fuel)), '%', fuelF, fuelCol, warn(fuelF));
  col(x + 172, 'HULL', String(Math.round(s.hull)), '%', hullF, hullCol, warn(hullF));

  text(ctx, 'CYCLE', x + 16, y + 126, `600 12px ${FONT}`, COLORS.dim);
  text(ctx, pad3(state.cycle), x + 16, y + 158, `700 30px ${FONT}`, COLORS.text);
  text(ctx, `/ ${MISSION.cycleLimit}`, x + 76, y + 158, `600 15px ${FONT}`, COLORS.dim);
  text(ctx, 'DATA (CR)', x + 172, y + 126, `600 12px ${FONT}`, COLORS.dim);
  text(ctx, fmt(state.credits), x + 172, y + 158, `700 30px ${FONT}`, COLORS.amber);

  const goalF = state.charted / MISSION.dataGoal;
  text(ctx, `CHARTED ${fmt(state.charted)} / ${fmt(MISSION.dataGoal)}`, x + 16, y + 182, `600 11px ${MONO}`, COLORS.dim);
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 16, y + 188, w - 32, 4);
  ctx.fillStyle = goalF >= 1 ? COLORS.ok : COLORS.amber; ctx.fillRect(x + 16, y + 188, (w - 32) * Math.min(1, goalF), 4);

  UPGRADES.forEach((u, i) => {
    const on = state.loadout[u.id], bx = x + 16 + i * 72, by = y + 200;
    ctx.fillStyle = on ? u.color : 'rgba(255,255,255,0.05)';
    ctx.globalAlpha = on ? 0.2 : 1; ctx.fillRect(bx, by, 66, 18); ctx.globalAlpha = 1;
    ctx.strokeStyle = on ? u.color : 'rgba(150,170,200,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, 65, 17);
    text(ctx, (on ? '◆ ' : '◇ ') + u.short, bx + 33, by + 13, `700 11px ${FONT}`, on ? u.color : 'rgba(150,170,200,0.5)', 'center');
  });
}

function minimap(ctx, state, W, t) {
  const R = 96, cx = W - R - 22, cy = R + 22, k = (R - 8) / WORLD_RADIUS, s = state.ship;
  const m = (x, y) => ({ x: cx + x * k, y: cy + y * k });
  ctx.save();
  ctx.fillStyle = 'rgba(8,13,28,0.82)'; ctx.beginPath(); ctx.arc(cx, cy, R + 12, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.clip();
  const cell = (WORLD_RADIUS * 2) / FOG_N;
  ctx.fillStyle = 'rgba(70,120,180,0.2)';
  for (let j = 0; j < FOG_N; j++) for (let i = 0; i < FOG_N; i++) {
    if (state.fog[j * FOG_N + i]) ctx.fillRect(cx + (i * cell - WORLD_RADIUS) * k, cy + (j * cell - WORLD_RADIUS) * k, cell * k + 0.6, cell * k + 0.6);
  }
  for (const tier of TIERS) {
    ctx.strokeStyle = tier.color; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, tier.r1 * k, 0, 6.283); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const h of state.sector.hazards) { const p = m(h.x, h.y); ctx.fillStyle = 'rgba(180,140,255,0.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2.5, h.r * k), 0, 6.283); ctx.fill(); }
  for (const b of state.sector.bodies) {
    const p = m(b.x, b.y);
    ctx.fillStyle = b.kind === 'star' ? '#ffcf7a' : b.kind === 'station' ? COLORS.teal : '#c8d4ea';
    ctx.beginPath(); ctx.arc(p.x, p.y, b.kind === 'star' ? 4 : 2.6, 0, 6.283); ctx.fill();
  }
  for (const site of state.sector.sites) {
    if (!site.known || site.hidden) continue;
    const p = m(site.x, site.y);
    ctx.strokeStyle = site.surveyed ? COLORS.ok : COLORS.amber; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, 6.283); ctx.stroke();
  }
  const ps = m(s.x, s.y);
  if (state.waypoint) {
    const pw = m(state.waypoint.x, state.waypoint.y);
    ctx.setLineDash([3, 3]); ctx.strokeStyle = COLORS.amber; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(ps.x, ps.y); ctx.lineTo(pw.x, pw.y); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const w of state.scan.waves) { const p = m(w.x, w.y); ctx.strokeStyle = 'rgba(127,246,255,0.7)'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(w.r, w.max) * k, 0, 6.283); ctx.stroke(); }
  ctx.translate(ps.x, ps.y); ctx.rotate(s.a);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -5); ctx.lineTo(-2, 0); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
  ctx.restore();

  ctx.save(); ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(255,190,92,0.75)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, R + 1, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = 'rgba(160,190,230,0.4)'; ctx.lineWidth = 1;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 6.283, l = i % 6 === 0 ? 7 : 3;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * (R + 3), Math.sin(a) * (R + 3)); ctx.lineTo(Math.cos(a) * (R + 3 + l), Math.sin(a) * (R + 3 + l)); ctx.stroke();
  }
  ctx.rotate(s.a); ctx.fillStyle = COLORS.cyan;
  ctx.beginPath(); ctx.moveTo(R + 13, 0); ctx.lineTo(R + 4, -5); ctx.lineTo(R + 4, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, 'N', cx, cy - R - 14, `700 11px ${FONT}`, COLORS.amber, 'center');
  const sp = Math.hypot(s.vx, s.vy), hdg = ((s.a * 180) / Math.PI + 90 + 360) % 360;
  text(ctx, `VEL ${pad3(sp)} u/s  ·  HDG ${pad3(hdg)}°`, cx, cy + R + 32, `700 13px ${FONT}`, COLORS.text, 'center');
  void t;
}

function expeditionLog(ctx, state, H) {
  const entries = state.log.slice(-4).reverse(), w = 372, rowH = 44, h = 40 + Math.max(1, entries.length) * rowH;
  const x = 16, y = H - h - 16;
  glassPanel(ctx, x, y, w, h, COLORS.teal);
  const total = state.sector.sites.length;
  text(ctx, 'EXPEDITION LOG', x + 16, y + 24, `700 13px ${FONT}`, COLORS.teal);
  text(ctx, `${state.discoveries.length} / ${total} SITES`, x + w - 16, y + 24, `600 12px ${FONT}`, COLORS.dim, 'right');
  if (!entries.length) text(ctx, 'No discoveries yet — pulse-scan near a site.', x + 16, y + 56, `14px ${FONT}`, COLORS.dim);
  entries.forEach((e, i) => {
    const ry = y + 36 + i * rowH;
    if (i) { ctx.fillStyle = 'rgba(160,190,230,0.12)'; ctx.fillRect(x + 14, ry, w - 28, 1); }
    ctx.fillStyle = 'rgba(83,242,224,0.1)'; ctx.beginPath(); ctx.arc(x + 32, ry + 22, 15, 0, 6.283); ctx.fill();
    drawKindGlyph(ctx, e.kind, x + 32, ry + 22, 10, i === 0 ? COLORS.amber : COLORS.teal);
    text(ctx, e.name.toUpperCase(), x + 58, ry + 19, `700 15px ${FONT}`, i === 0 ? '#ffffff' : '#d5deef');
    text(ctx, e.effect, x + 58, ry + 36, `600 12px ${MONO}`, COLORS.amber);
    text(ctx, `C${pad3(e.cycle)}`, x + w - 16, ry + 19, `600 11px ${MONO}`, COLORS.dim, 'right');
  });
}

function centerPrompts(ctx, state, W, H, t) {
  const done = state.charted >= MISSION.dataGoal;
  const obj = done ? 'SURVEY QUOTA MET — RETURN TO PORT HALCYON TO FILE' : `OBJECTIVE · CHART ${fmt(MISSION.dataGoal)} DATA BEFORE CYCLE ${MISSION.cycleLimit}`;
  ctx.font = `700 13px ${FONT}`;
  const ow = ctx.measureText(obj).width + 36;
  ctx.fillStyle = 'rgba(8,13,28,0.75)'; ctx.beginPath(); ctx.roundRect(W / 2 - ow / 2, 16, ow, 28, 14); ctx.fill();
  ctx.strokeStyle = done ? COLORS.ok : 'rgba(255,190,92,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  text(ctx, obj, W / 2, 35, `700 13px ${FONT}`, done ? COLORS.ok : COLORS.amber, 'center');

  state.toasts.forEach((tt, i) => {
    const a = Math.min(1, tt.life, (tt.max - tt.life) * 4);
    ctx.globalAlpha = a;
    text(ctx, tt.text, W / 2, 74 + i * 24, `700 16px ${FONT}`, tt.color ?? COLORS.cyan, 'center');
    ctx.globalAlpha = 1;
  });

  const s = state.ship;
  let msg = null, col = COLORS.teal;
  if (state.docked) msg = 'DOCKED AT PORT HALCYON · REFUEL & REPAIR · PRESS M FOR UPGRADE DOCK';
  else if (state.siphoning) msg = `SIPHONING HELIUM-3 · VENT RESERVE ${Math.round(state.siphoning.reserve)}`;
  else if (s.fuel <= 0) { msg = 'FUEL EXHAUSTED — DRIFTING · SEEK A VENT OR STELLAR SCOOP'; col = COLORS.danger; }
  else if (s.fuel < 20) { msg = 'LOW FUEL · COAST TO CONSERVE · REFUEL AT PORT HALCYON'; col = COLORS.danger; }
  else if (state.scooping) msg = 'SOLAR SCOOP CHARGING';
  else if (s.ionized > 0) { msg = 'ION DISCHARGE — HULL STRESS'; col = COLORS.violet; }
  if (msg && (col !== COLORS.danger || Math.sin(t * 6) > -0.4)) {
    ctx.font = `700 14px ${FONT}`;
    const mw = ctx.measureText(msg).width + 40;
    ctx.fillStyle = 'rgba(8,13,28,0.8)'; ctx.beginPath(); ctx.roundRect(W / 2 - mw / 2, H - 92, mw, 30, 15); ctx.fill();
    ctx.strokeStyle = col; ctx.stroke();
    text(ctx, msg, W / 2, H - 72, `700 14px ${FONT}`, col, 'center');
  }
  text(ctx, 'W THRUST  ·  A/D ROTATE  ·  S BRAKE  ·  SHIFT OVERDRIVE  ·  SPACE SCAN  ·  M STARMAP  ·  CLICK WAYPOINT', W / 2 + 90, H - 22, `600 11px ${FONT}`, 'rgba(190,205,230,0.6)', 'center');
}

function scanGauge(ctx, state, W, H, cooldownMax) {
  const cx = W - 70, cy = H - 70, r = 40, ready = state.scan.cooldown <= 0;
  ctx.fillStyle = 'rgba(8,13,28,0.82)'; ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.stroke();
  const f = 1 - state.scan.cooldown / cooldownMax;
  ctx.strokeStyle = ready ? COLORS.cyan : COLORS.amber; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + 6.283 * f); ctx.stroke();
  text(ctx, ready ? 'SCAN' : `${state.scan.cooldown.toFixed(1)}s`, cx, cy + 2, `700 15px ${FONT}`, ready ? COLORS.cyan : COLORS.amber, 'center');
  text(ctx, 'SPACE', cx, cy + 17, `600 10px ${MONO}`, COLORS.dim, 'center');
}

function tooltip(ctx, state, hover, mouse, W) {
  const s = state.ship, dist = Math.hypot(hover.x - s.x, hover.y - s.y);
  const est = estimateRoute(s.x, s.y, hover.x, hover.y, state.loadout);
  const lines = [
    [hover.cls.toUpperCase(), COLORS.dim, `600 11px ${MONO}`],
    [`${TIERS.find((tt) => tt.id === hover.tier).name.toUpperCase()} · ${fmt(dist)}u`, COLORS.text, `600 13px ${FONT}`],
    [hover.site ? (hover.site.surveyed ? 'SURVEYED' : `YIELD +${hover.site.value} DATA`) : hover.body.kind === 'station' ? 'REFUEL · REPAIR · UPGRADES' : 'GRAVITY WELL · SLINGSHOT', COLORS.amber, `700 13px ${FONT}`],
    [`EST ${est.fuel.toFixed(0)} FUEL · ${(est.seconds / MISSION.cycleSeconds).toFixed(1)} CY`, COLORS.teal, `700 13px ${FONT}`],
    ['CLICK TO SET WAYPOINT', COLORS.dim, `600 10px ${MONO}`],
  ];
  const w = 250, h = 40 + lines.length * 18;
  const x = Math.min(mouse.x + 18, W - w - 10), y = mouse.y + 18;
  glassPanel(ctx, x, y, w, h, COLORS.cyan);
  text(ctx, hover.name.toUpperCase(), x + 14, y + 24, `700 16px ${FONT}`, '#ffffff');
  lines.forEach(([str, col, font], i) => text(ctx, str, x + 14, y + 46 + i * 18, font, col));
}

export function drawHud(ctx, state, view, t, opts) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  statusPanel(ctx, state, t);
  expeditionLog(ctx, state, view.H);
  if (!opts.compact) {
    minimap(ctx, state, view.W, t);
    centerPrompts(ctx, state, view.W, view.H, t);
    scanGauge(ctx, state, view.W, view.H, opts.cooldownMax);
  }
  if (opts.hover && opts.mouse) tooltip(ctx, state, opts.hover, opts.mouse, view.W);
  ctx.restore();
}
