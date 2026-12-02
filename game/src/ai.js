// AI driver: each rival follows the centreline with a small fixed lateral
// offset, aims at a point ahead, and slows for curvature. A per-car skill
// factor and a gentle rubber band keep the field close for the whole race.
import { pointAt } from './track.js';
import { TUNING } from './config.js';

// Fixed lateral offsets (px from centreline) and look-ahead, per car index.
const LATERAL = [0, -18, 16, -8];

export function createAIState(index) {
  return { index, lateral: LATERAL[index % LATERAL.length] ?? 0 };
}

// Returns a drive input {steer, throttle, brake} for one AI car.
export function driveAI(car, ai, track, dt, playerProgress) {
  const skill = car.def.skill ?? 0.95;
  const L = track.length;
  const speed = Math.abs(car.speed);

  // Look ahead further the faster we go.
  const look = 90 + speed * 0.35;
  const target = pointAt(track, car.along + look);
  // Aim at the centreline point shifted sideways by this car's lane offset.
  const tx = track.tangent[target.index * 2];
  const ty = track.tangent[target.index * 2 + 1];
  const aimX = target.x - ty * ai.lateral;
  const aimY = target.y + tx * ai.lateral;
  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Target speed: slower where the track ahead bends more.
  let bend = 0;
  const ahead = Math.floor(look / 14);
  for (let k = 0; k < ahead; k++) {
    const i = (target.index + k) % track.count;
    bend = Math.max(bend, track.curvature[i]);
  }
  let targetSpeed = TUNING.maxSpeed * skill * (1 - Math.min(0.5, bend * 26));
  // Rubber band: reel a distant leader back in, ease off when far ahead.
  const gap = playerProgress - car.totalProgress;
  if (gap > 700) targetSpeed *= 1.07;
  else if (gap < -700) targetSpeed *= 0.94;
  if (car.offTrack) targetSpeed *= 0.6;

  let throttle = 0;
  let brake = false;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed + 40) { throttle = -1; brake = true; }
  // Hard corner + high speed: lift and drift a touch like the player can.
  if (bend > 0.055 && speed > 300) brake = true;

  return { steer, throttle, brake };
}
