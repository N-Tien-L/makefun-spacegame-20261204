// SV-14 Albatross: twin-nacelle survey vessel, plasma plume, exhaust particles and the dotted drift arc.

/** Dotted, fading arc of the ship's unpowered drift (world space, camera applied). */
export function drawTrajectory(ctx, points, ship, zoom) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(83,242,224,0.16)'; ctx.lineWidth = 9 / zoom;
  ctx.beginPath(); ctx.moveTo(ship.x, ship.y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  const n = points.length;
  for (let i = 1; i < n; i += 1) {
    const p = points[i], f = 1 - i / n;
    const major = i % 10 === 0;
    ctx.fillStyle = major ? `rgba(255,214,140,${0.35 + 0.65 * f})` : `rgba(140,255,240,${0.25 + 0.75 * f})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, ((major ? 4.4 : 2.6) * (0.5 + 0.5 * f)) / zoom, 0, 6.283); ctx.fill();
  }
  const a = points[n - 1], b = points[n - 2], ang = Math.atan2(a.y - b.y, a.x - b.x);
  ctx.translate(a.x, a.y); ctx.rotate(ang); ctx.scale(1 / zoom, 1 / zoom);
  ctx.strokeStyle = 'rgba(140,255,240,0.6)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(0, 0); ctx.lineTo(-9, 8); ctx.stroke();
  ctx.restore();
}

export function drawParticles(ctx, particles, additive) {
  ctx.save();
  if (additive) ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    if (!!p.add !== additive) continue;
    const f = p.life / p.max;
    ctx.globalAlpha = Math.max(0, f * (additive ? 0.85 : 0.45));
    ctx.fillStyle = p.color;
    const s = p.size * (additive ? 0.6 + f * 0.6 : 1.8 - f);
    ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

function plume(ctx, x, y, len, width, overdrive, flick) {
  if (len < 2) return;
  const g = ctx.createLinearGradient(x, y, x - len, y);
  if (overdrive) {
    g.addColorStop(0, 'rgba(255,250,225,0.95)'); g.addColorStop(0.25, 'rgba(255,200,90,0.75)');
    g.addColorStop(0.6, 'rgba(255,120,60,0.32)'); g.addColorStop(1, 'rgba(255,90,60,0)');
  } else {
    g.addColorStop(0, 'rgba(235,255,255,0.95)'); g.addColorStop(0.22, 'rgba(110,240,255,0.75)');
    g.addColorStop(0.6, 'rgba(90,140,255,0.3)'); g.addColorStop(1, 'rgba(120,90,255,0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y - width);
  ctx.quadraticCurveTo(x - len * 0.35, y - width * (1.5 + flick * 0.3), x - len, y);
  ctx.quadraticCurveTo(x - len * 0.35, y + width * (1.5 + flick * 0.3), x, y + width);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.ellipse(x - len * 0.1, y, len * 0.16, width * 0.45, 0, 0, 6.283); ctx.fill();
}

/** The hull, drawn at the ship's world position; `scale` keeps it legible when zoomed out. */
export function drawShip(ctx, ship, t, scale = 1) {
  const bank = ship.bank, flick = Math.sin(t * 47) * 0.5 + Math.sin(t * 31) * 0.5;
  const thrust = ship.thrust, od = thrust > 1.2;
  ctx.save();
  ctx.translate(ship.x, ship.y); ctx.rotate(ship.a); ctx.scale(scale, scale);

  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(-30, 0, 0, -30, 0, 70 + thrust * 30);
  halo.addColorStop(0, od ? `rgba(255,190,90,${0.25 * thrust})` : `rgba(90,230,255,${0.3 * thrust})`); halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo; ctx.fillRect(-130, -100, 200, 200);
  const len = thrust * (52 + flick * 9) * (od ? 1.25 : 1);
  plume(ctx, -29, 0, len, 7.5, od, flick);
  const ny = 15 * (1 - 0.22 * Math.abs(bank));
  plume(ctx, -31, -ny + bank * 1.5, len * 0.42, 3.6, od, -flick);
  plume(ctx, -31, ny + bank * 1.5, len * 0.42, 3.6, od, flick);
  if (ship.braking) {
    for (const k of [-1, 1]) plume(ctx, 30, k * 9, -18 - flick * 4, 3, false, 0);
  }
  ctx.globalCompositeOperation = 'source-over';

  // Pylons.
  ctx.fillStyle = '#56627a';
  for (const k of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-6, k * ny); ctx.lineTo(10, k * ny); ctx.lineTo(8, 0); ctx.closePath(); ctx.fill();
  }
  // Nacelles: the outer one in a bank catches more light.
  for (const k of [-1, 1]) {
    const y = k * ny + bank * 1.5, lit = 0.8 + 0.25 * k * bank;
    const g = ctx.createLinearGradient(0, y - 5, 0, y + 5);
    g.addColorStop(0, `rgb(${232 * lit | 0},${238 * lit | 0},${246 * lit | 0})`); g.addColorStop(1, `rgb(${92 * lit | 0},${104 * lit | 0},${126 * lit | 0})`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-32, y - 4); ctx.lineTo(14, y - 5); ctx.quadraticCurveTo(24, y, 14, y + 5); ctx.lineTo(-32, y + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffbe5c'; ctx.fillRect(-6, y - 5, 4, 10);
    ctx.fillStyle = '#7ff6ff'; ctx.fillRect(-33, y - 3.5, 3, 7);
  }
  // Fuselage.
  const fg = ctx.createLinearGradient(0, -8, 0, 8);
  fg.addColorStop(0, '#f4f7fb'); fg.addColorStop(0.55, '#aeb9cb'); fg.addColorStop(1, '#5d6880');
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.moveTo(-28, -6); ctx.lineTo(10, -8); ctx.quadraticCurveTo(34, -5, 40, 0); ctx.quadraticCurveTo(34, 5, 10, 8); ctx.lineTo(-28, 6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,40,60,0.6)'; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.fillStyle = '#ffbe5c'; ctx.fillRect(-20, -1.2, 26, 2.4);
  ctx.fillStyle = '#3c465a';
  ctx.beginPath(); ctx.moveTo(-28, -5); ctx.lineTo(-33, -7); ctx.lineTo(-33, 7); ctx.lineTo(-28, 5); ctx.closePath(); ctx.fill();
  // Cockpit canopy with highlight.
  const cg = ctx.createRadialGradient(25, -2, 0.5, 23, 0, 9);
  cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.25, '#9ff8ff'); cg.addColorStop(1, '#10364a');
  ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(23, 0, 9, 4.6, 0, 0, 6.283); ctx.fill();
  // Dorsal scanner dish.
  ctx.save(); ctx.translate(-8, bank * 2);
  ctx.fillStyle = '#d7dee9'; ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 7.5, 0, 0, 6.283); ctx.fill();
  ctx.strokeStyle = '#59657c'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.rotate(t * 1.6); ctx.strokeStyle = '#2bd6c6'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6.5, 0); ctx.stroke();
  ctx.fillStyle = '#2bd6c6'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, 6.283); ctx.fill();
  ctx.restore();
  // Navigation strobes: port red, starboard green, tail white.
  const blink = (t * 1.25) % 1;
  const strobe = (x, y, col, on) => {
    if (!on) return;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, 12); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 12, y - 12, 24, 24);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 6.283); ctx.fill();
  };
  strobe(16, -ny - 4 + bank * 1.5, 'rgba(255,70,90,0.95)', blink < 0.5);
  strobe(16, ny + 4 + bank * 1.5, 'rgba(90,255,150,0.95)', blink < 0.5);
  strobe(-34, 0, 'rgba(255,255,255,0.9)', blink > 0.85);

  if (ship.hitFlash > 0 || ship.ionized > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = ship.ionized > 0 ? `rgba(170,140,255,${0.35 * ship.ionized})` : `rgba(255,80,80,${0.5 * ship.hitFlash})`;
    ctx.beginPath(); ctx.ellipse(2, 0, 42, 26, 0, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}
