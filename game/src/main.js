// Aurora Ridge GP — state machine, race logic, camera, main loop and the
// window.AURORA staging hook used to pose screenshots.
import { VIEW, TOTAL_LAPS, CARS, TUNING, toKmh } from './config.js';
import { buildTrack, pointAt, sampleDistance } from './track.js';
import { createInput } from './input.js';
import { createCar, resetCar, updateCar, resolveCollisions } from './physics.js';
import { createAIState, driveAI } from './ai.js';
import { draw } from './render.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

const track = buildTrack();
const input = createInput(canvas);
const audio = createAudio();
window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
window.addEventListener('keydown', () => audio.ensure(), { once: true });

// Grid slots, front to back: AI first, player last (starts P4/4).
const GRID_SLOT = [3, 0, 1, 2];

const game = {
  track,
  cars: [],
  aiStates: [],
  phase: 'title', // title | countdown | racing | paused | finished
  countdown: '3',
  countdownT: 0,
  raceTime: 0,
  position: 4,
  results: [],
  camera: { x: 1300, y: 900, zoom: 0.45 },
  buttons: {},
  frozen: false,
  prevPhase: 'racing',
};

function placeOnTrack(car, along, lateral) {
  const p = pointAt(track, along);
  const tx = Math.cos(p.angle);
  const ty = Math.sin(p.angle);
  const x = p.x - ty * lateral;
  const y = p.y + tx * lateral;
  const wrapped = ((along % track.length) + track.length) % track.length;
  resetCar(car, x, y, p.angle, p.index);
  car.along = wrapped;
  car.prevAlong = wrapped;
  car.totalProgress = along;
  car.lap = Math.max(1, Math.floor(along / track.length) + 1);
}

function resetRace() {
  game.cars = CARS.map((def) => createCar(def, 0, 0, 0));
  game.aiStates = game.cars.map((c, i) => createAIState(i));
  game.cars.forEach((car, i) => {
    const slot = GRID_SLOT[i];
    const row = Math.floor(slot / 2);
    const lateral = slot % 2 === 0 ? -22 : 22;
    placeOnTrack(car, -30 - row * 34, lateral);
  });
  game.raceTime = 0;
  game.position = 4;
  game.results = [];
  game.frozen = false;
  game.buttons = {};
  updateCamera(true);
}

function startCountdown() {
  game.phase = 'countdown';
  game.countdown = '3';
  game.countdownT = 0;
  game.raceTime = 0;
  game.cars.forEach((car) => { car.lapStart = 0; });
  audio.beep(440);
}

function updateCamera(snap) {
  const player = game.cars[0];
  const target = { x: player.x, y: player.y, zoom: 1 };
  if (game.phase === 'title' || game.phase === 'countdown' && game.scene === 'grid') {
    const b = track.bounds;
    const zoom = Math.min(VIEW.width / (b.maxX - b.minX + 220), VIEW.height / (b.maxY - b.minY + 220));
    target.x = (b.minX + b.maxX) / 2;
    target.y = (b.minY + b.maxY) / 2;
    target.zoom = zoom;
  }
  if (snap) {
    game.camera.x = target.x;
    game.camera.y = target.y;
    game.camera.zoom = target.zoom;
  } else {
    const k = 1 - Math.pow(0.001, 1 / 60);
    game.camera.x += (target.x - game.camera.x) * k;
    game.camera.y += (target.y - game.camera.y) * k;
    game.camera.zoom += (target.zoom - game.camera.zoom) * k;
  }
}

function updatePosition() {
  const player = game.cars[0];
  let pos = 1;
  for (const car of game.cars) {
    if (car !== player && car.totalProgress > player.totalProgress) pos++;
  }
  game.position = pos;
}

function recordLap(car) {
  const t = game.raceTime - car.lapStart;
  car.lapTimes.push(t);
  if (car.bestLap == null || t < car.bestLap) car.bestLap = t;
  car.lapStart = game.raceTime;
}

function finishRace() {
  const player = game.cars[0];
  player.finished = true;
  player.finishTime = game.raceTime;
  recordLap(player);
  game.phase = 'finished';
  // Standings by progress; unfinished rivals get a projected time.
  const ordered = [...game.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  game.results = ordered.map((car) => {
    let time;
    if (car.finished) time = fmtTime(car.finishTime);
    else {
      const remaining = TOTAL_LAPS * track.length - car.totalProgress;
      const est = game.raceTime + remaining / Math.max(200, Math.abs(car.speed));
      time = `+${fmtTime(est - game.raceTime)}`;
    }
    return { name: car.def.ai ? `${car.def.name} #${car.def.number}` : `YOU #${car.def.number}`, time, isPlayer: !car.def.ai };
  });
  updatePosition();
  audio.beep(880, 0.3);
}

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function update(dt) {
  // Global keys.
  if (input.wasPressed('restart')) {
    resetRace();
    startCountdown();
    return;
  }
  if (input.wasPressed('pause') && (game.phase === 'racing' || game.phase === 'paused')) {
    if (game.phase === 'racing') { game.prevPhase = 'racing'; game.phase = 'paused'; }
    else game.phase = 'racing';
    return;
  }
  if (game.phase === 'title' && (input.wasPressed('start') || input.takeClicks().length > 0)) {
    audio.ensure();
    startCountdown();
    return;
  }
  if (game.phase === 'finished') {
    const clicks = input.takeClicks();
    const btn = game.buttons.restart;
    const clicked = clicks.some((c) => btn && c.x >= btn.x && c.x <= btn.x + btn.w && c.y >= btn.y && c.y <= btn.y + btn.h);
    if (input.wasPressed('start') || clicked) {
      resetRace();
      startCountdown();
      return;
    }
  }

  if (game.frozen) return;

  if (game.phase === 'countdown') {
    game.countdownT += dt;
    const steps = ['3', '2', '1', 'GO!'];
    const idx = Math.min(3, Math.floor(game.countdownT / 0.8));
    if (steps[idx] !== game.countdown) {
      game.countdown = steps[idx];
      audio.beep(idx === 3 ? 880 : 440, idx === 3 ? 0.3 : 0.12);
    }
    if (game.countdownT >= 3.2) {
      game.phase = 'racing';
      game.cars.forEach((car) => { car.lapStart = 0; });
    }
    return;
  }

  if (game.phase !== 'racing') return;

  game.raceTime += dt;
  const player = game.cars[0];
  const drive = input.drive();
  updateCar(player, drive, track, dt);
  for (let i = 1; i < game.cars.length; i++) {
    const car = game.cars[i];
    if (!car.finished) {
      const aiDrive = driveAI(car, game.aiStates[i], track, dt, player.totalProgress);
      updateCar(car, aiDrive, track, dt);
    }
  }
  resolveCollisions(game.cars);

  // Lap + finish bookkeeping.
  for (const car of game.cars) {
    if (car.finished) continue;
    const prevLap = car.lapTimes.length + 1;
    if (car.lap > prevLap && car.totalProgress < TOTAL_LAPS * track.length) {
      recordLap(car);
    }
    if (car.totalProgress >= TOTAL_LAPS * track.length) {
      if (car === player) { finishRace(); return; }
      car.finished = true;
      car.finishTime = game.raceTime;
      recordLap(car);
    }
  }
  updatePosition();
  updateCamera(false);
  audio.update(
    Math.min(1, Math.abs(player.speed) / TUNING.maxSpeed),
    player.drifting,
    true,
  );
}

// ---- staging hook (screenshots only; never fakes the game) ------------------

function poseCars(alongFn, speed, lap, raceTime, lapTimes, bestLap) {
  game.cars.forEach((car, i) => {
    const along = alongFn(i);
    const lateral = i === 0 ? 0 : [-16, 14, -6][i - 1];
    placeOnTrack(car, along, lateral);
    const p = pointAt(track, along);
    car.vx = Math.cos(p.angle) * speed;
    car.vy = Math.sin(p.angle) * speed;
    car.speed = speed;
    car.lap = lap;
    car.lapTimes = [...lapTimes];
    car.bestLap = bestLap;
    car.lapStart = raceTime - lapTimes.reduce((a, b) => a + b, 0);
  });
  game.raceTime = raceTime;
  game.frozen = true;
  updatePosition();
}

function seedSkidMarks(car, along, metres) {
  for (let d = 4; d < metres; d += 10) {
    const p = pointAt(track, along - d);
    const tx = Math.cos(p.angle);
    const ty = Math.sin(p.angle);
    const q = pointAt(track, along - d - 10);
    for (const side of [-7, 7]) {
      car.skid.push({
        x1: p.x - ty * side, y1: p.y + tx * side,
        x2: q.x - ty * side, y2: q.y + tx * side,
        life: 1,
      });
    }
  }
}

const SCENES = {
  grid() {
    resetRace();
    game.scene = 'grid';
    game.phase = 'countdown';
    game.countdown = '3';
    game.countdownT = 0;
    game.frozen = true;
    updateCamera(true);
  },
  race() {
    resetRace();
    game.scene = 'race';
    game.phase = 'racing';
    const L = track.length;
    poseCars(
      (i) => L + 0.45 * L + [0, 130, -90, -210][i],
      380, 2, 84.3, [41.2], 41.2,
    );
    updateCamera(true);
  },
  corner() {
    resetRace();
    game.scene = 'corner';
    game.phase = 'racing';
    // Hairpin = sharpest bend on the right end of the circuit (max x among
    // high-curvature samples), not the tightest corner overall.
    let hi = 0;
    let hiX = -Infinity;
    for (let i = 0; i < track.count; i++) {
      if (track.curvature[i] > 0.012 && track.samples[i][0] > hiX) {
        hi = i;
        hiX = track.samples[i][0];
      }
    }
    const hairpinAlong = sampleDistance(track, hi);
    const L = track.length;
    poseCars(
      (i) => hairpinAlong + [0, 95, -70, -160][i],
      265, 2, 52.1, [41.2], 41.2,
    );
    const player = game.cars[0];
    player.drifting = true;
    player.steer = 1;
    seedSkidMarks(player, hairpinAlong, 260);
    for (let k = 0; k < 8; k++) {
      player.smoke.push({
        x: player.x - Math.cos(player.angle) * (16 + k * 6),
        y: player.y - Math.sin(player.angle) * (16 + k * 6),
        vx: 0, vy: 0, life: 0.9 - k * 0.06, size: 7 + k * 2,
      });
    }
    updateCamera(true);
  },
  finish() {
    resetRace();
    game.scene = 'finish';
    game.phase = 'finished';
    const L = track.length;
    poseCars(
      (i) => 3 * L + 40 + [0, 130, -90, -210][i],
      0, 3, 131.45, [42.1, 41.85, 47.5], 41.85,
    );
    game.cars[0].finished = true;
    game.cars[0].finishTime = 131.45;
    // Final standings: player P2, one rival ahead.
    const ordered = [...game.cars].sort((a, b) => b.totalProgress - a.totalProgress);
    game.results = ordered.map((car) => ({
      name: car.def.ai ? `${car.def.name} #${car.def.number}` : `YOU #${car.def.number}`,
      // Ahead of the player: faster time; behind: slower. Gap in px / 400 px-per-second.
      time: fmtTime(131.45 - (car.totalProgress - game.cars[0].totalProgress) / 400),
      isPlayer: !car.def.ai,
    }));
    updatePosition();
    updateCamera(true);
  },
};

window.AURORA = {
  setScene(name) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`unknown scene: ${name}`);
    scene();
    return this.snapshot();
  },
  snapshot() {
    return {
      phase: game.phase,
      lap: game.cars[0]?.lap ?? 1,
      speedKmh: toKmh(game.cars[0]?.speed ?? 0),
      position: game.position,
      raceTime: game.raceTime,
      cars: game.cars.map((c) => ({
        name: c.def.name, x: Math.round(c.x), y: Math.round(c.y),
        speed: Math.round(c.speed), lap: c.lap,
        progress: Math.round(c.totalProgress),
      })),
    };
  },
};

// ---- boot + loop ------------------------------------------------------------

resetRace();
game.phase = 'title';
updateCamera(true);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw(ctx, game);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
