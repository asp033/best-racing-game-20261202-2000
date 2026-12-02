// Renderer: draws the world (grass, lake, decor, track, cars, skid, smoke),
// the HUD (lap, speed, position, time, minimap), and the screens
// (title, countdown, pause, finish). Pure canvas, no assets.
import { VIEW, TRACK_WIDTH, TRACK_HALF, TOTAL_LAPS, BOOST_PADS, toKmh } from './config.js';
import { pointAt } from './track.js';

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// ---- cars -----------------------------------------------------------------

function carPath(ctx, body, L, W) {
  ctx.beginPath();
  if (body === 'wedge') {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L / 2 - 8, -W / 2);
    ctx.lineTo(-L / 2 + 4, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 4);
    ctx.lineTo(-L / 2, W / 2 - 4);
    ctx.lineTo(-L / 2 + 4, W / 2);
    ctx.lineTo(L / 2 - 8, W / 2);
  } else if (body === 'box') {
    ctx.roundRect(-L / 2, -W / 2, L, W, 4);
  } else if (body === 'long') {
    ctx.moveTo(L / 2 + 4, 0);
    ctx.lineTo(L / 2 - 10, -W / 2 + 1);
    ctx.lineTo(-L / 2, -W / 2 + 2);
    ctx.lineTo(-L / 2, W / 2 - 2);
    ctx.lineTo(L / 2 - 10, W / 2 - 1);
  } else { // wide: spoiler at the rear
    ctx.moveTo(L / 2 - 2, -W / 2);
    ctx.lineTo(L / 2 - 10, -W / 2 - 3);
    ctx.lineTo(-L / 2 + 2, -W / 2 - 3);
    ctx.lineTo(-L / 2 - 4, -W / 2 + 2);
    ctx.lineTo(-L / 2 - 4, W / 2 - 2);
    ctx.lineTo(-L / 2 + 2, W / 2 + 3);
    ctx.lineTo(L / 2 - 10, W / 2 + 3);
    ctx.lineTo(L / 2 - 2, W / 2);
  }
  ctx.closePath();
}

function drawCar(ctx, car) {
  const L = 38;
  const W = car.def.body === 'wide' ? 22 : 19;
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 3, L / 2, W / 2 + 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  // Body.
  carPath(ctx, car.def.body, L, W);
  ctx.fillStyle = car.def.color;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = car.def.dark;
  ctx.stroke();
  // Nose stripe.
  ctx.fillStyle = car.def.accent;
  ctx.fillRect(L / 2 - 12, -2.5, 10, 5);
  // Cockpit + windshield.
  ctx.fillStyle = '#10151d';
  ctx.beginPath();
  ctx.ellipse(2, 0, 8, W / 2 - 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,220,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(8, 0, 3.5, W / 2 - 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rear wing for the wide body.
  if (car.def.body === 'wide') {
    ctx.fillStyle = car.def.dark;
    ctx.fillRect(-L / 2 - 5, -W / 2 - 2, 4, W + 4);
  }
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(L / 2 - 2, -W / 2 + 2, 2.5, 3);
  ctx.fillRect(L / 2 - 2, W / 2 - 5, 2.5, 3);
  // Number on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.def.number), 0, 0.5);
  ctx.restore();

  // Player marker: small triangle above the car so it is easy to find.
  if (!car.def.ai) {
    ctx.save();
    ctx.translate(car.x, car.y - 30);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0e7d90';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

// ---- track ----------------------------------------------------------------

function strokeSamples(ctx, track, width, style) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  const s = track.samples;
  ctx.moveTo(s[0][0], s[0][1]);
  for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
  ctx.closePath();
  ctx.stroke();
}

function drawStartLine(ctx, track) {
  const p = pointAt(track, 0);
  const tx = Math.cos(p.angle);
  const ty = Math.sin(p.angle);
  const nx = -ty;
  const ny = tx;
  const cols = 8;
  const rows = 2;
  const cellW = TRACK_WIDTH / cols;
  const cellH = 12;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-TRACK_HALF + c * cellW, -cellH + r * cellH, cellW, cellH);
    }
  }
  ctx.restore();
}

function drawBoostPads(ctx, track) {
  for (const [a, b] of BOOST_PADS) {
    const mid = pointAt(track, ((a + b) / 2) * track.length);
    const tx = Math.cos(mid.angle);
    const ty = Math.sin(mid.angle);
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(mid.angle);
    ctx.fillStyle = 'rgba(0,229,255,0.55)';
    ctx.fillRect(-14, -TRACK_HALF + 4, 28, TRACK_WIDTH - 8);
    ctx.fillStyle = '#e8feff';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(-8 + k * 0, -18 + k * 14);
      ctx.lineTo(2, -12 + k * 14);
      ctx.lineTo(-8, -6 + k * 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawKerbs(ctx, track) {
  // Red/white kerbs on the outside of sharp bends.
  for (let i = 0; i < track.count; i += 3) {
    if (track.curvature[i] < 0.016) continue;
    const s = track.samples[i];
    const tx = track.tangent[i * 2];
    const ty = track.tangent[i * 2 + 1];
    const side = track.curvature[i] > 0 ? 1 : -1;
    const on = Math.floor(i / 3) % 2 === 0;
    ctx.fillStyle = on ? '#d33' : '#f5f5f5';
    ctx.save();
    ctx.translate(s[0] + -ty * side * (TRACK_HALF + 4), s[1] + tx * side * (TRACK_HALF + 4));
    ctx.rotate(Math.atan2(ty, tx));
    ctx.fillRect(-7, -5, 14, 10);
    ctx.restore();
  }
}

function drawDecor(ctx, track) {
  const d = track.decor;
  // Lake.
  ctx.fillStyle = '#3f8fd2';
  ctx.beginPath();
  ctx.ellipse(d.lake.x, d.lake.y, d.lake.rx, d.lake.ry, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(d.lake.x - 40, d.lake.y - 30, 90, 34, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Grass tufts.
  ctx.strokeStyle = 'rgba(30,110,40,0.55)';
  ctx.lineWidth = 2;
  for (const g of d.grassTufts) {
    ctx.beginPath();
    ctx.moveTo(g.x - g.s / 2, g.y);
    ctx.lineTo(g.x, g.y - g.s);
    ctx.lineTo(g.x + g.s / 2, g.y);
    ctx.stroke();
  }
  // Rocks.
  for (const r of d.rocks) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.rot);
    ctx.fillStyle = '#8d9299';
    ctx.beginPath();
    ctx.moveTo(-r.s, r.s * 0.4);
    ctx.lineTo(-r.s * 0.3, -r.s * 0.7);
    ctx.lineTo(r.s * 0.8, -r.s * 0.3);
    ctx.lineTo(r.s * 0.6, r.s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Trees: dark outline, two-tone canopy, trunk.
  for (const t of d.trees) {
    ctx.fillStyle = '#5d3a1a';
    ctx.fillRect(t.x - 2, t.y - 2, 4, 6);
    ctx.fillStyle = `hsl(${118 + t.hue} 55% 26%)`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - 4, t.s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsl(${118 + t.hue} 60% 36%)`;
    ctx.beginPath();
    ctx.arc(t.x - t.s * 0.25, t.y - 7, t.s * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWorld(ctx, game) {
  const { track, camera } = game;
  const z = camera.zoom;
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(z, z);
  ctx.translate(-camera.x, -camera.y);

  // Grass base (world-sized, so it covers any camera view).
  const g = ctx.createLinearGradient(0, 0, 0, 1800);
  g.addColorStop(0, '#4c9a3f');
  g.addColorStop(0.5, '#57a844');
  g.addColorStop(1, '#478f3a');
  ctx.fillStyle = g;
  ctx.fillRect(-400, -400, 3400, 2600);

  drawDecor(ctx, track);

  // Track: white edge, asphalt, centre dashes.
  strokeSamples(ctx, track, TRACK_WIDTH + 10, '#e8e8e8');
  strokeSamples(ctx, track, TRACK_WIDTH, '#3a3f47');
  ctx.setLineDash([26, 30]);
  strokeSamples(ctx, track, 3, 'rgba(255,255,255,0.5)');
  ctx.setLineDash([]);
  drawKerbs(ctx, track);
  drawBoostPads(ctx, track);
  drawStartLine(ctx, track);

  // Skid marks.
  ctx.lineWidth = 4;
  for (const car of game.cars) {
    for (const m of car.skid) {
      ctx.strokeStyle = `rgba(15,15,15,${0.5 * m.life})`;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
  }
  // Smoke.
  for (const car of game.cars) {
    for (const p of car.smoke) {
      ctx.fillStyle = `rgba(230,230,230,${0.4 * p.life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Cars, slowest first so the player draws on top.
  const ordered = [...game.cars].sort((a, b) => a.totalProgress - b.totalProgress);
  for (const car of ordered) drawCar(ctx, car);

  ctx.restore();
}

// ---- HUD ------------------------------------------------------------------

function drawTopBar(ctx, game) {
  const player = game.cars[0];
  ctx.fillStyle = 'rgba(10,16,24,0.82)';
  ctx.fillRect(0, 0, VIEW.width, 64);
  ctx.fillStyle = '#19c2d8';
  ctx.fillRect(0, 64, VIEW.width, 3);

  // Left: lap + event name.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 20, 36);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '13px sans-serif';
  ctx.fillText('AURORA RIDGE GP', 20, 56);

  // Centre: speed.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(String(toKmh(player.speed)), VIEW.width / 2, 44);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '13px sans-serif';
  ctx.fillText('km/h', VIEW.width / 2 + 78, 44);
  if (player.boosting) {
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('BOOST!', VIEW.width / 2, 60);
  }

  // Right: position, time, best lap.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`P${game.position}/4`, VIEW.width - 20, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '15px sans-serif';
  ctx.fillText(fmtTime(game.raceTime), VIEW.width - 20, 56);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '13px sans-serif';
  ctx.fillText(`BEST ${fmtTime(player.bestLap)}`, VIEW.width - 150, 56);
}

function drawMinimap(ctx, game) {
  const { track } = game;
  const b = track.bounds;
  const W = 216;
  const H = 138;
  const x0 = VIEW.width - W - 16;
  const y0 = VIEW.height - H - 16;
  const s = Math.min(W / (b.maxX - b.minX), H / (b.maxY - b.minY)) * 0.92;
  const ox = x0 + (W - (b.maxX - b.minX) * s) / 2;
  const oy = y0 + (H - (b.maxY - b.minY) * s) / 2;
  const px = (wx) => ox + (wx - b.minX) * s;
  const py = (wy) => oy + (wy - b.minY) * s;

  ctx.fillStyle = 'rgba(10,16,24,0.78)';
  ctx.beginPath();
  ctx.roundRect(x0, y0, W, H, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = '#cfd6dd';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const sm = track.samples;
  ctx.moveTo(px(sm[0][0]), py(sm[0][1]));
  for (let i = 4; i < sm.length; i += 4) ctx.lineTo(px(sm[i][0]), py(sm[i][1]));
  ctx.closePath();
  ctx.stroke();

  for (const car of game.cars) {
    ctx.fillStyle = car.def.ai ? car.def.color : '#ffffff';
    ctx.strokeStyle = car.def.ai ? '#ffffff' : '#19c2d8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.def.ai ? 4.5 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawCountdown(ctx, game) {
  const n = game.countdown;
  ctx.fillStyle = 'rgba(8,12,18,0.35)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 150px sans-serif';
  ctx.fillStyle = n === 'GO!' ? '#2ee66b' : '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 10;
  ctx.strokeText(n, VIEW.width / 2, VIEW.height / 2 - 20);
  ctx.fillText(n, VIEW.width / 2, VIEW.height / 2 - 20);
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('AURORA RIDGE GP — 3 LAPS', VIEW.width / 2, VIEW.height / 2 + 90);
}

function drawTitle(ctx, game) {
  ctx.fillStyle = 'rgba(8,14,22,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('AURORA RIDGE GP', VIEW.width / 2, 200);
  ctx.fillStyle = '#19c2d8';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('A 3-LAP TOP-DOWN RACE · 4 CARS · DRIFT THE HAIRPIN', VIEW.width / 2, 246);
  ctx.fillStyle = '#c8d6e2';
  ctx.font = '17px sans-serif';
  ctx.fillText('↑ / W accelerate · ↓ / S brake & drift · ← → steer · P pause · R restart', VIEW.width / 2, 300);
  ctx.fillText('Boost pads glow cyan — hit them for a burst of speed.', VIEW.width / 2, 328);

  // Start button (also clickable).
  const btn = { x: VIEW.width / 2 - 130, y: 380, w: 260, h: 64 };
  game.buttons.start = btn;
  ctx.fillStyle = '#19c2d8';
  ctx.beginPath();
  ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 12);
  ctx.fill();
  ctx.fillStyle = '#062a30';
  ctx.font = 'bold 26px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('START RACE  ▶', VIEW.width / 2, btn.y + btn.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '14px sans-serif';
  ctx.fillText('or press Enter', VIEW.width / 2, 470);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,12,18,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#c8d6e2';
  ctx.fillText('Press P to resume · R to restart', VIEW.width / 2, VIEW.height / 2 + 34);
}

function drawFinish(ctx, game) {
  ctx.fillStyle = 'rgba(8,12,18,0.68)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const panel = { x: 60, y: 96, w: 520, h: 480 };
  const cx = panel.x + panel.w / 2;
  ctx.fillStyle = '#0e1620';
  ctx.beginPath();
  ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 16);
  ctx.fill();
  ctx.strokeStyle = '#19c2d8';
  ctx.lineWidth = 2;
  ctx.stroke();

  const player = game.cars[0];
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`FINISH — P${game.position}/4`, cx, panel.y + 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(`TOTAL  ${fmtTime(game.raceTime)}`, cx, panel.y + 108);

  ctx.font = '18px sans-serif';
  ctx.textAlign = 'left';
  let y = panel.y + 158;
  game.results.forEach((r, i) => {
    ctx.fillStyle = r.isPlayer ? '#19c2d8' : '#c8d6e2';
    ctx.fillText(`P${i + 1}`, panel.x + 40, y);
    ctx.fillText(r.name, panel.x + 110, y);
    ctx.textAlign = 'right';
    ctx.fillText(r.time, panel.x + panel.w - 40, y);
    ctx.textAlign = 'left';
    y += 30;
  });

  y += 14;
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '16px sans-serif';
  player.lapTimes.forEach((t, i) => {
    ctx.fillText(`Lap ${i + 1}`, panel.x + 40, y);
    ctx.textAlign = 'right';
    ctx.fillText(fmtTime(t), panel.x + panel.w - 40, y);
    ctx.textAlign = 'left';
    y += 26;
  });
  ctx.fillStyle = '#ffd166';
  ctx.fillText('Best lap', panel.x + 40, y);
  ctx.textAlign = 'right';
  ctx.fillText(fmtTime(player.bestLap), panel.x + panel.w - 40, y);

  const btn = { x: cx - 130, y: panel.y + panel.h - 66, w: 260, h: 48 };
  game.buttons.restart = btn;
  ctx.fillStyle = '#19c2d8';
  ctx.beginPath();
  ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 10);
  ctx.fill();
  ctx.fillStyle = '#062a30';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RACE AGAIN  (R)', cx, btn.y + btn.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawOffTrackWarning(ctx, game) {
  if (!game.cars[0].offTrack || game.phase !== 'racing') return;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffcf3d';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('OFF TRACK — SLOWING DOWN', VIEW.width / 2, 96);
}

export function draw(ctx, game) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawWorld(ctx, game);
  if (game.phase !== 'title') {
    drawTopBar(ctx, game);
    drawMinimap(ctx, game);
    drawOffTrackWarning(ctx, game);
  }
  if (game.phase === 'title') drawTitle(ctx, game);
  else if (game.phase === 'countdown') drawCountdown(ctx, game);
  else if (game.phase === 'paused') drawPaused(ctx);
  else if (game.phase === 'finished') drawFinish(ctx, game);
}
