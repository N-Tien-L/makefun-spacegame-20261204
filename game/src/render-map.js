// Sector Starmap & Route Planner with the Upgrade Dock: zones, fog, fuel-range circle,
// plotted multi-hop route with fuel/time estimates, and installable ship modules.
import { COLORS, FONT, MISSION, MONO, TIERS, WORLD_RADIUS } from './config.js';
import { estimateRoute, fuelRange } from './physics.js';
import { FOG_N } from './scanner.js';
import { drawKindGlyph, fmt, glassPanel } from './hud.js';
import { UPGRADES, purchaseBlocker } from './upgrades.js';

const ZONE_FILL = { inner: 'rgba(95,232,210,0.07)', amber: 'rgba(244,184,96,0.07)', outer: 'rgba(179,148,255,0.06)' };

export function mapLayout(W, H) {
  const size = Math.min(H - 96, W - 470);
  return { cx: 24 + size / 2, cy: 70 + size / 2, R: size / 2, panelX: 24 + size + 28 };
}

/** Plan a route: legs from the ship through each hop, with cumulative fuel and cycles. */
export function planRoute(state) {
  let x = state.ship.x, y = state.ship.y, fuel = 0, secs = 0;
  return state.route.map((hop) => {
    const e = estimateRoute(x, y, hop.x, hop.y, state.loadout);
    fuel += e.fuel; secs += e.seconds; x = hop.x; y = hop.y;
    return { hop, leg: e, fuel, cycles: secs / MISSION.cycleSeconds };
  });
}

export function drawStarmap(ctx, art, state, W, H, t, mouse) {
  const { cx, cy, R, panelX } = mapLayout(W, H), hits = [];
  // Radially compressed projection: the busy inner zones get more room than the empty rim.
  const pr = (r) => (R - 6) * Math.pow(Math.min(r, WORLD_RADIUS) / WORLD_RADIUS, 0.68);
  const k = (x, y) => { const r = Math.hypot(x, y); return r < 1 ? pr(60) / 60 : pr(r) / r; };
  const m = (x, y) => { const f = k(x, y); return { x: cx + x * f, y: cy + y * f }; };
  ctx.save();
  ctx.fillStyle = 'rgba(3,5,16,0.9)'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  ctx.font = `700 22px ${FONT}`; ctx.fillStyle = COLORS.text; ctx.textAlign = 'left';
  ctx.fillText('SECTOR STARMAP', 24, 42);
  ctx.font = `600 13px ${FONT}`; ctx.fillStyle = COLORS.amber;
  ctx.fillText('THE OAKHAVEN REACH  ·  ROUTE PLANNER & UPGRADE DOCK', 210, 41);
  ctx.textAlign = 'right'; ctx.fillStyle = COLORS.dim; ctx.font = `600 12px ${FONT}`;
  ctx.fillText('M / ESC  RETURN TO FLIGHT', W - 24, 41);

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.clip();
  ctx.globalAlpha = 0.8; ctx.drawImage(art.nebula, cx - R, cy - R, R * 2, R * 2); ctx.globalAlpha = 1;
  for (let i = TIERS.length - 1; i >= 0; i--) {
    ctx.fillStyle = ZONE_FILL[TIERS[i].id]; ctx.beginPath(); ctx.arc(cx, cy, pr(TIERS[i].r1), 0, 6.283); ctx.fill();
  }
  const cell = (WORLD_RADIUS * 2) / FOG_N;
  ctx.fillStyle = 'rgba(3,5,16,0.55)';
  for (let j = 0; j < FOG_N; j++) for (let i = 0; i < FOG_N; i++) {
    if (state.fog[j * FOG_N + i]) continue;
    const x0 = i * cell - WORLD_RADIUS, y0 = j * cell - WORLD_RADIUS, pad = cell * 0.04;
    const a = m(x0 - pad, y0 - pad), b = m(x0 + cell + pad, y0 - pad), c = m(x0 + cell + pad, y0 + cell + pad), d = m(x0 - pad, y0 + cell + pad);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(120,170,220,0.08)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let r = 1000; r < WORLD_RADIUS; r += 1000) { ctx.moveTo(cx + pr(r), cy); ctx.arc(cx, cy, pr(r), 0, 6.283); }
  for (let a = 0; a < 12; a++) { ctx.moveTo(cx + Math.cos(a * 0.5236) * pr(300), cy + Math.sin(a * 0.5236) * pr(300)); ctx.lineTo(cx + Math.cos(a * 0.5236) * R, cy + Math.sin(a * 0.5236) * R); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(200,170,130,0.55)';
  for (const r of state.sector.rocks) { const p = m(r.x, r.y); ctx.fillRect(p.x, p.y, 1.4, 1.4); }
  for (const h of state.sector.hazards) {
    const p = m(h.x, h.y);
    ctx.fillStyle = 'rgba(180,140,255,0.22)'; ctx.strokeStyle = 'rgba(200,170,255,0.6)';
    ctx.beginPath(); ctx.arc(p.x, p.y, h.r * k(h.x, h.y), 0, 6.283); ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  TIERS.forEach((tier, i) => {
    ctx.strokeStyle = tier.color; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.5; ctx.setLineDash(i === 2 ? [] : [6, 5]);
    ctx.beginPath(); ctx.arc(cx, cy, pr(tier.r1), 0, 6.283); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    const ly = cy - pr(tier.r1) + (i === 2 ? 22 : 16);
    ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center';
    const labelText = `${tier.name.toUpperCase()}  ×${tier.mult}`;
    const lw = ctx.measureText(labelText).width + 14;
    ctx.fillStyle = 'rgba(3,5,16,0.75)'; ctx.fillRect(cx - lw / 2, ly - 12, lw, 17);
    ctx.fillStyle = tier.color; ctx.fillText(labelText, cx, ly);
  });

  for (const b of state.sector.bodies) {
    const p = m(b.x, b.y);
    if (b.kind === 'star') {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26); g.addColorStop(0, 'rgba(255,220,150,1)'); g.addColorStop(0.3, 'rgba(255,170,80,0.6)'); g.addColorStop(1, 'rgba(255,150,80,0)');
      ctx.fillStyle = g; ctx.fillRect(p.x - 26, p.y - 26, 52, 52);
    } else if (art.sprites[b.id]) {
      const s = Math.min(b.ring ? 15 : 12, Math.max(8, b.r * k(b.x, b.y) * 1.6));
      if (b.ring) { ctx.strokeStyle = 'rgba(240,210,160,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 1.9, s * 0.6, b.ring.tilt, 0, 6.283); ctx.stroke(); }
      ctx.drawImage(art.sprites[b.id], p.x - s, p.y - s, s * 2, s * 2);
    } else {
      ctx.fillStyle = b.kind === 'station' ? COLORS.teal : b.kind === 'rift' ? COLORS.violet : COLORS.amber;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, 6.283); ctx.fill();
    }
    if (!b.choices) {
      ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = b.kind === 'station' ? COLORS.teal : COLORS.dim;
      ctx.fillText(b.name.toUpperCase(), p.x, p.y + (b.kind === 'star' ? 30 : 18));
      if (b.kind === 'station') hits.push({ type: 'hop', target: { id: b.id, name: b.name, x: b.x, y: b.y }, x: p.x, y: p.y, r: 14 });
    }
  }

  const range = fuelRange(state.ship.fuel, state.loadout), ps = m(state.ship.x, state.ship.y);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.clip();
  ctx.fillStyle = 'rgba(83,242,224,0.06)'; ctx.strokeStyle = 'rgba(83,242,224,0.8)'; ctx.lineWidth = 1.5; ctx.setLineDash([8, 6]);
  const ringAt = (a) => m(state.ship.x + Math.cos(a) * range, state.ship.y + Math.sin(a) * range);
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) { const p = ringAt((i / 96) * 6.283); ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y); }
  ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
  ctx.font = `700 11px ${MONO}`; ctx.fillStyle = COLORS.teal; ctx.textAlign = 'left';
  for (const ra of [-2.2, -1.2, 2.4, 0.6]) {
    const rp = ringAt(ra);
    if (Math.hypot(rp.x - cx, rp.y - cy) < R - 30) { ctx.fillText(`FUEL RANGE ${fmt(range)}u`, rp.x + 6, rp.y - 4); break; }
  }

  const plan = planRoute(state);
  if (plan.length) {
    ctx.strokeStyle = COLORS.amber; ctx.lineWidth = 2.5; ctx.setLineDash([10, 6]); ctx.lineDashOffset = -t * 20;
    ctx.beginPath(); ctx.moveTo(ps.x, ps.y);
    for (const leg of plan) { const p = m(leg.hop.x, leg.hop.y); ctx.lineTo(p.x, p.y); }
    ctx.stroke(); ctx.setLineDash([]);
    let prev = ps;
    plan.forEach((leg, i) => {
      const p = m(leg.hop.x, leg.hop.y), mx = (prev.x + p.x) / 2, my = (prev.y + p.y) / 2;
      const tag = `${leg.leg.fuel.toFixed(0)}F · ${(leg.leg.seconds / MISSION.cycleSeconds).toFixed(1)}CY`;
      ctx.font = `700 11px ${MONO}`; ctx.textAlign = 'center';
      if (Math.hypot(p.x - prev.x, p.y - prev.y) > 90) {
        const tw = ctx.measureText(tag).width + 10;
        ctx.fillStyle = 'rgba(8,13,28,0.88)'; ctx.fillRect(mx - tw / 2, my - 9, tw, 16);
        ctx.fillStyle = COLORS.amber; ctx.fillText(tag, mx, my + 3);
      }
      ctx.fillStyle = COLORS.amber; ctx.beginPath(); ctx.arc(p.x - 15, p.y - 15, 9, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0a0f20'; ctx.font = `800 11px ${FONT}`; ctx.fillText(String(i + 1), p.x - 15, p.y - 11);
      prev = p;
    });
  }

  let hoverHit = null;
  for (const site of state.sector.sites) {
    if (!site.known || site.hidden) continue;
    const p = m(site.x, site.y), col = site.surveyed ? COLORS.ok : COLORS.amber;
    const near = mouse && Math.hypot(mouse.x - p.x, mouse.y - p.y) < 14;
    ctx.fillStyle = 'rgba(8,13,28,0.85)'; ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, 6.283); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = near ? 2.5 : 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, near ? 13 : 10, 0, 6.283); ctx.stroke();
    drawKindGlyph(ctx, site.kind, p.x, p.y, 6.5, col);
    if (site.bodyId || near) {
      ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,16,0.9)';
      const name = site.name.toUpperCase(), ly = p.y + 24;
      ctx.strokeText(name, p.x, ly); ctx.fillStyle = site.surveyed ? COLORS.ok : COLORS.text; ctx.fillText(name, p.x, ly);
    }
    const hit = { type: 'hop', target: { id: site.id, name: site.name, x: site.x, y: site.y }, x: p.x, y: p.y, r: 14 };
    hits.push(hit);
    if (near) hoverHit = hit;
  }
  ctx.save(); ctx.translate(ps.x, ps.y); ctx.rotate(state.ship.a);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-3, 0); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,190,92,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.stroke();

  // Route planner panel.
  const px = panelX, pw = W - px - 24;
  let py = 64;
  const rh = 96 + Math.max(1, plan.length) * 24;
  glassPanel(ctx, px, py, pw, rh, COLORS.amber);
  ctx.textAlign = 'left'; ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLORS.amber; ctx.fillText('ROUTE PLANNER', px + 16, py + 26);
  ctx.font = `600 11px ${MONO}`; ctx.fillStyle = COLORS.dim; ctx.textAlign = 'right';
  ctx.fillText('CLICK SITE: ADD HOP · BKSP UNDO · C CLEAR', px + pw - 16, py + 26);
  ctx.textAlign = 'left';
  if (!plan.length) { ctx.font = `14px ${FONT}`; ctx.fillStyle = COLORS.dim; ctx.fillText('No route plotted.', px + 16, py + 56); }
  plan.forEach((leg, i) => {
    const y = py + 54 + i * 24;
    ctx.font = `700 14px ${FONT}`; ctx.fillStyle = COLORS.amber; ctx.fillText(`${i + 1}`, px + 16, y);
    ctx.fillStyle = COLORS.text; ctx.fillText(leg.hop.name.toUpperCase(), px + 36, y);
    ctx.font = `600 12px ${MONO}`; ctx.fillStyle = COLORS.teal; ctx.textAlign = 'right';
    ctx.fillText(`${leg.leg.fuel.toFixed(0)} FUEL  ${(leg.leg.seconds / MISSION.cycleSeconds).toFixed(1)} CY  ${fmt(leg.leg.distance)}u`, px + pw - 16, y);
    ctx.textAlign = 'left';
  });
  const last = plan[plan.length - 1];
  if (last) {
    const y = py + rh - 18, ok = last.fuel <= state.ship.fuel;
    ctx.fillStyle = 'rgba(160,190,230,0.15)'; ctx.fillRect(px + 16, y - 22, pw - 32, 1);
    ctx.font = `700 14px ${FONT}`; ctx.fillStyle = ok ? COLORS.ok : COLORS.danger;
    ctx.fillText(ok ? '✓ ROUTE WITHIN FUEL' : '⚠ EXCEEDS FUEL — REFUEL OR SIPHON', px + 16, y);
    ctx.textAlign = 'right'; ctx.fillStyle = COLORS.text;
    ctx.fillText(`TOTAL ${last.fuel.toFixed(0)} FUEL · ARRIVE C${String(Math.floor(state.cycle + last.cycles)).padStart(3, '0')}`, px + pw - 16, y);
    ctx.textAlign = 'left';
  }

  // Upgrade dock.
  py += rh + 16;
  const cw = (pw - 12) / 2, ch = 98, dh = 50 + ch * 2 + 12;
  glassPanel(ctx, px, py, pw, dh, COLORS.teal);
  ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLORS.teal; ctx.fillText('UPGRADE DOCK · SHIP MODULES', px + 16, py + 26);
  ctx.textAlign = 'right'; ctx.font = `700 13px ${FONT}`; ctx.fillStyle = COLORS.amber;
  ctx.fillText(`${fmt(state.credits)} CR`, px + pw - 16, py + 26);
  ctx.textAlign = 'left';
  UPGRADES.forEach((u, i) => {
    const x = px + 12 + (i % 2) * (cw - 6), y = py + 40 + Math.floor(i / 2) * (ch + 6), w = cw - 18;
    const blocker = purchaseBlocker(state, u.id), on = state.loadout[u.id];
    const hot = mouse && mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + ch;
    ctx.fillStyle = on ? 'rgba(83,242,224,0.1)' : hot && !blocker ? 'rgba(255,190,92,0.12)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(x, y, w, ch);
    ctx.strokeStyle = on ? u.color : 'rgba(160,190,230,0.22)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, ch - 1);
    ctx.fillStyle = u.color; ctx.fillRect(x, y, 4, ch);
    ctx.font = `700 11px ${MONO}`; ctx.fillStyle = COLORS.dim; ctx.fillText(`MODULE ${u.key}`, x + 14, y + 18);
    ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLORS.text; ctx.fillText(u.name.toUpperCase(), x + 14, y + 38);
    ctx.font = `600 13px ${FONT}`; ctx.fillStyle = u.color; ctx.fillText(u.effect, x + 14, y + 58);
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = on ? COLORS.ok : blocker ? 'rgba(200,210,230,0.55)' : COLORS.amber;
    ctx.fillText(on ? '✓ INSTALLED' : blocker ?? `INSTALL [${u.key}] · ${u.cost} CR`, x + 14, y + 84);
    if (!on) { ctx.textAlign = 'right'; ctx.fillStyle = COLORS.amber; ctx.fillText(`${u.cost} CR`, x + w - 12, y + 18); ctx.textAlign = 'left'; }
    hits.push({ type: 'upgrade', id: u.id, rect: [x, y, w, ch] });
  });
  py += dh + 14;
  ctx.font = `600 12px ${FONT}`; ctx.fillStyle = state.docked ? COLORS.ok : COLORS.dim;
  ctx.fillText(state.docked ? '● DOCKED AT PORT HALCYON — MODULES MAY BE INSTALLED' : '○ MODULES INSTALL ONLY WHILE DOCKED AT PORT HALCYON', px + 4, py + 4);
  py += 18;
  const lh = Math.min(H - py - 20, 150);
  if (lh > 90) {
    glassPanel(ctx, px, py, pw, lh, COLORS.violet);
    ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLORS.violet; ctx.fillText('SURVEY STATUS BY ZONE', px + 16, py + 26);
    TIERS.forEach((tier, i) => {
      const all = state.sector.sites.filter((x) => x.tier === tier.id), done = all.filter((x) => x.surveyed).length;
      const known = all.filter((x) => x.known && !x.hidden).length, y = py + 50 + i * 26, bw = pw - 400;
      ctx.font = `700 13px ${FONT}`; ctx.fillStyle = tier.color; ctx.fillText(tier.name.toUpperCase(), px + 16, y);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(px + 130, y - 9, bw, 8);
      ctx.fillStyle = tier.color; ctx.globalAlpha = 0.35; ctx.fillRect(px + 130, y - 9, (bw * known) / all.length, 8);
      ctx.globalAlpha = 1; ctx.fillRect(px + 130, y - 9, (bw * done) / all.length, 8);
      ctx.font = `600 12px ${MONO}`; ctx.fillStyle = COLORS.text; ctx.textAlign = 'right';
      ctx.fillText(`${done} SURVEYED · ${known - done} CHARTED · ×${tier.mult}`, px + pw - 16, y);
      ctx.textAlign = 'left';
    });
    ctx.font = `600 11px ${MONO}`; ctx.fillStyle = COLORS.dim;
    ctx.fillText('SOLID = SURVEYED · FAINT = CHARTED BY LIDAR · FOG = UNEXPLORED', px + 16, py + lh - 14);
  }
  ctx.restore();
  return { hits, hoverHit };
}

export function starmapHit(hits, x, y) {
  for (const h of hits) {
    if (h.type === 'upgrade') { const [rx, ry, rw, rh] = h.rect; if (x > rx && x < rx + rw && y > ry && y < ry + rh) return h; }
    else if (Math.hypot(x - h.x, y - h.y) < h.r) return h;
  }
  return null;
}
