// The four AI drivers. Each one follows the racing line with a lookahead,
// brakes for corners from the curvature ahead, and rubber-bands to the
// player so the field stays close. Vex brakes late and sometimes runs
// wide at the hairpin — that is personality, not a bug.
import {
  AI_BRAKE_CORNER, AI_BRAKE_HAIRPIN, AI_CORNER_CURVATURE, AI_LAT_ACCEL,
  AI_LOOKAHEAD, AI_MIN_SPEED, AI_RUBBER_AHEAD, AI_RUBBER_BAND,
  AI_RUBBER_BEHIND, AI_WOBBLE,
} from './config.js';
import { nearestOnTrack, sampleAt, sampleIndexAt } from './track.js';

export function createDriver(car, profile, line, track) {
  return { car, profile, line, track, phase: profile.phase, wobble: 0 };
}

/** The fastest speed the racing line allows at this curvature. */
export function cornerTargetSpeed(curvature, targetSpeed) {
  if (curvature <= 0) return targetSpeed;
  return Math.min(targetSpeed, Math.sqrt(AI_LAT_ACCEL / curvature));
}

function angleDifference(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * One fixed step of driving, returning the {throttle, brake, steer} input
 * for stepCar. `playerProgress` is the player's along-track distance, for
 * rubber-banding; `time` is the race clock, for the wobble. `cars`, when
 * given, is the whole field: a driver steers around a slower car just
 * ahead instead of pushing it down the straight.
 */
export function updateDriver(driver, playerProgress, time, dt, cars) {
  const { car, profile, line, track } = driver;
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  const ahead = sampleAt(track, near.dist + AI_LOOKAHEAD);

  // Target point: the racing-line point ahead, with a slow sideways wobble.
  // The line is parallel to the samples, so the point is found by distance,
  // not by index fraction: the spline's samples are not evenly spaced.
  const lineIndex = sampleIndexAt(track, near.dist + AI_LOOKAHEAD);
  const target = line[lineIndex];
  const wobble = Math.sin(time * 0.7 + (driver.phase ?? profile.phase)) * AI_WOBBLE;
  const nx = -Math.sin(ahead.angle);
  const ny = Math.cos(ahead.angle);
  let tx = target.x + nx * wobble;
  let ty = target.y + ny * wobble;

  // Traffic: a slower car just ahead on the line is overtaken, not pushed.
  if (cars) {
    for (const other of cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      if (gap <= 0 || gap >= 90) continue;
      const lateral = (other.x - tx) * nx + (other.y - ty) * ny;
      if (Math.abs(lateral) >= 32) continue;
      const side = lateral >= 0 ? -1 : 1;
      tx += nx * 30 * side;
      ty += ny * 30 * side;
      break;
    }
  }

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDifference(wantAngle, car.angle + car.drift);
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Corner speed: look at the worst curvature in the braking zone ahead.
  let targetSpeed = profile.targetSpeed;
  const brakeZone = (ahead.curvature > 0.02 ? AI_BRAKE_HAIRPIN : AI_BRAKE_CORNER) * profile.brakeFactor;
  let worst = ahead.curvature;
  for (let d = 0; d < brakeZone; d += 20) {
    const point = sampleAt(track, near.dist + AI_LOOKAHEAD + d);
    if (point.curvature > worst) worst = point.curvature;
  }
  if (worst > AI_CORNER_CURVATURE) {
    targetSpeed = Math.min(targetSpeed, cornerTargetSpeed(worst, profile.targetSpeed));
  }

  // Rubber-banding: catch up when far behind, ease off when far ahead.
  const gap = playerProgress - car.progress;
  if (gap > AI_RUBBER_BAND) targetSpeed = Math.min(targetSpeed + AI_RUBBER_BEHIND, profile.targetSpeed + AI_RUBBER_BEHIND);
  else if (gap < -AI_RUBBER_BAND) targetSpeed = Math.max(targetSpeed - AI_RUBBER_AHEAD, AI_MIN_SPEED);

  const input = { throttle: 0, brake: 0, steer };
  if (car.speed < targetSpeed) input.throttle = 1;
  else if (car.speed > targetSpeed + 12) input.brake = 0.8;
  return input;
}
