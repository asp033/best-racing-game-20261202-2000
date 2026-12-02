// Car physics: arcade velocity-vector model with drift.
// A car has position, heading and a velocity vector. Engine force acts
// along the heading; lateral velocity is scrubbed by grip, except while
// drifting, when the tail steps out, skid marks appear and smoke puffs.
import { TUNING, TRACK_HALF, BOOST_PADS } from './config.js';
import { nearestSample, nearestSampleFull, boostPadAt } from './track.js';

export function createCar(def, x, y, angle) {
  return {
    def,
    x, y, angle,
    vx: 0, vy: 0,
    speed: 0, // forward speed along heading
    steer: 0,
    drifting: false,
    offTrack: false,
    boosting: false,
    boostTimer: 0,
    sampleIndex: 0,
    along: 0,
    lap: 1,
    totalProgress: 0,
    prevAlong: 0,
    finished: false,
    finishTime: null,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    skid: [], // {x1,y1,x2,y2,life} rear-tyre marks, world coords
    smoke: [], // {x,y,vx,vy,life,size}
  };
}

export function resetCar(car, x, y, angle, sampleIndex) {
  car.x = x; car.y = y; car.angle = angle;
  car.vx = 0; car.vy = 0; car.speed = 0;
  car.steer = 0; car.drifting = false; car.offTrack = false;
  car.boosting = false; car.boostTimer = 0;
  car.sampleIndex = sampleIndex;
  car.along = 0; car.lap = 1; car.totalProgress = 0; car.prevAlong = 0;
  car.finished = false; car.finishTime = null;
  car.lapStart = 0; car.lapTimes = []; car.bestLap = null;
  car.skid.length = 0; car.smoke.length = 0;
}

// One physics step. `drive` is {steer:-1..1, throttle:-1..1, brake:bool}.
// `marks` is a shared array the renderer draws (skid + smoke live here per car).
export function updateCar(car, drive, track, dt) {
  const t = TUNING;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  const near = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.along = near.along;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF - 6;

  // Drove far off into the void: put the car back on the centreline at its
  // current progress, scrubbing most of its speed. (A full scan, because the
  // windowed search cannot be trusted this far from the track.)
  if (near.dist > 450) {
    const full = nearestSampleFull(track, car.x, car.y);
    const s = track.samples[full.index];
    car.x = s[0];
    car.y = s[1];
    car.vx *= 0.2;
    car.vy *= 0.2;
    car.angle = Math.atan2(track.tangent[full.index * 2 + 1], track.tangent[full.index * 2]);
    car.sampleIndex = full.index;
    car.along = track.cum[full.index];
  }

  // Boost pads: driving over one raises the speed cap for a short while.
  if (boostPadAt(track, car.along) >= 0 && !car.boosting) {
    car.boosting = true;
    car.boostTimer = 0.9;
  }
  if (car.boostTimer > 0) {
    car.boostTimer -= dt;
    if (car.boostTimer <= 0) car.boosting = false;
  }

  // Drift: hard steering + brake at speed steps the tail out.
  const speedAbs = Math.abs(vf);
  car.drifting = drive.brake && speedAbs > 240 && Math.abs(drive.steer) > 0.5;
  car.steer = drive.steer;

  // Engine / brake.
  if (drive.throttle > 0) {
    vf += t.accel * drive.throttle * dt;
    if (car.boosting) vf += t.boostAccel * dt;
  } else if (drive.throttle < 0) {
    if (vf > 12) vf -= t.brake * dt; // braking
    else vf -= t.accel * 0.55 * dt; // reverse
  }
  // Drag + rolling resistance.
  const drag = t.drag + (car.offTrack ? t.offTrackDrag : 0);
  vf -= vf * drag * dt;
  if (vf < 0 && drive.throttle >= 0) vf = Math.min(0, vf + t.brake * dt * 0.5);

  // Speed caps.
  let cap = car.boosting ? t.boostMaxSpeed : t.maxSpeed;
  if (car.offTrack) cap *= t.offTrackMax;
  if (vf > cap) vf = Math.max(cap, vf - t.brake * 2 * dt);
  if (vf < -t.reverseMax) vf = -t.reverseMax;

  // Steering: turn rate grows with speed, reverses when reversing.
  const speedFactor = Math.max(-1, Math.min(1, vf / 200));
  const turnBoost = car.drifting ? t.driftTurnBoost : 1;
  car.angle += drive.steer * t.turnRate * turnBoost * speedFactor * dt;

  // Lateral grip: high normally, loose while drifting.
  const grip = car.drifting ? t.driftGrip : t.grip;
  vr -= vr * Math.min(1, grip * dt);

  // Recompose velocity in the (possibly new) heading frame.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  const px = car.x;
  const py = car.y;
  car.vx = nfx * vf + nrx * vr;
  car.vy = nfy * vf + nry * vr;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = vf;

  // Skid marks + smoke while drifting or locking up off-track.
  const slipping = car.drifting || (car.offTrack && speedAbs > 200);
  if (slipping && speedAbs > 60) {
    const bx = car.x - nfx * 14;
    const by = car.y - nfy * 14;
    for (const side of [-1, 1]) {
      const sx = bx + nrx * side * 7;
      const sy = by + nry * side * 7;
      car.skid.push({ x1: sx, y1: sy, x2: sx - car.vx * dt * 2, y2: sy - car.vy * dt * 2, life: 1 });
    }
    if (car.skid.length > 420) car.skid.splice(0, car.skid.length - 420);
    if (car.smoke.length < 60) {
      // Deterministic puff offset (no Math.random: renders must be stable).
      const wob = Math.sin(car.totalProgress * 0.11) * 6;
      car.smoke.push({
        x: bx + wob, y: by,
        vx: -car.vx * 0.08, vy: -car.vy * 0.08 - 12,
        life: 0.9, size: 7,
      });
    }
  }
  for (const p of car.smoke) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += 14 * dt;
  }
  car.smoke = car.smoke.filter((p) => p.life > 0);
  for (const m of car.skid) m.life -= dt * 0.06;
  car.skid = car.skid.filter((m) => m.life > 0);

  // Progress along the track, wrapped so laps accumulate.
  let delta = car.along - car.prevAlong;
  const L = track.length;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  car.totalProgress += delta;
  car.prevAlong = car.along;
  const lap = Math.max(1, Math.floor(car.totalProgress / L) + 1);
  car.lap = Math.min(lap, 99);
}

// Simple circle push-apart so cars cannot pass through each other.
export function resolveCollisions(cars) {
  const minD = 30;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < minD) {
        const push = (minD - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const av = a.vx * nx + a.vy * ny;
        const bv = b.vx * nx + b.vy * ny;
        const swap = (av + bv) / 2;
        a.vx += (swap - av) * nx * 0.6; a.vy += (swap - av) * ny * 0.6;
        b.vx += (swap - bv) * nx * 0.6; b.vy += (swap - bv) * ny * 0.6;
      }
    }
  }
}
