// One car and how it moves: throttle, brake, steering, drift, dirt and
// walls, plus the bumps between cars. Pure simulation: no canvas, no
// input reading — stepCar takes a plain {throttle, brake, steer} and the
// track, and moves the car one fixed step.
import { CAR_LENGTH, CAR_RADIUS, CAR_WIDTH, PHYSICS, TRACK_HALF_WIDTH } from './config.js';
import { nearestOnTrack, sampleAt } from './track.js';

export function createCar(spec, x, y, angle) {
  return {
    spec,
    x, y, angle,
    speed: 0,
    drift: 0,
    offTrack: false,
    lap: 1,
    nextGate: 1,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    progress: 0,
    trackIndex: 0,
  };
}

/** Place a car on a grid slot: a distance back from the line, sideways offset. */
export function resetCar(car, track, back, lateral) {
  // Arc-length placement: the spline's samples are not evenly spaced, so
  // the slot is found by distance along the lap, not by sample number.
  const point = sampleAt(track, track.length - back);
  const nx = -Math.sin(point.angle);
  const ny = Math.cos(point.angle);
  car.x = point.x + nx * lateral;
  car.y = point.y + ny * lateral;
  car.angle = point.angle;
  car.speed = 0;
  car.drift = 0;
  car.offTrack = false;
  car.lap = 1;
  car.nextGate = 1;
  car.finished = false;
  car.finishTime = 0;
  car.lapTimes = [];
  car.lapStart = 0;
  car.progress = 0;
  car.trackIndex = nearestOnTrack(track, car.x, car.y).index;
}

/**
 * One fixed step. `input` is {throttle: 0..1, brake: 0..1, steer: -1..1}
 * and `events` collects what the renderer should show: smoke, sparks,
 * dust and a wall scrape this step.
 */
export function stepCar(car, input, dt, track, events) {
  const p = PHYSICS;
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.offTrack = !near.onTrack;

  // Lengthwise: throttle, brake, drag, and the dirt's extra drag and cap.
  let topSpeed = car.spec.topSpeed;
  let drag = p.drag;
  let accel = p.accel;
  if (car.offTrack) {
    accel *= p.offTrackAccel;
    drag += p.offTrackDrag;
    topSpeed = Math.min(topSpeed, p.offTrackTopSpeed);
  }
  if (input.throttle > 0) car.speed += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (car.speed > 0) car.speed -= p.brake * input.brake * dt;
    else car.speed -= accel * 0.5 * input.brake * dt; // reversing
  }
  car.speed -= car.speed * drag * dt;
  if (car.speed > topSpeed) car.speed = topSpeed;
  if (car.speed < -p.reverseMax) car.speed = -p.reverseMax;
  if (Math.abs(car.speed) < 1 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // Steering: full lock at speed, fading when slow, weaker at top speed.
  const speedFactor = Math.min(1, Math.abs(car.speed) / p.turnSpeedScale);
  const topCut = 1 - p.turnTopSpeedCut * (Math.abs(car.speed) / car.spec.topSpeed);
  const turn = p.turnRate * speedFactor * topCut * input.steer * dt;
  car.angle += (car.speed >= 0 ? turn : -turn);
  // Keep the heading in [-PI, PI] so it does not grow lap after lap.
  if (car.angle > Math.PI || car.angle < -Math.PI) car.angle = Math.atan2(Math.sin(car.angle), Math.cos(car.angle));

  // Drift: at speed with full lock, the velocity heading lags the nose.
  const drifting = Math.abs(car.speed) > p.driftSpeed && input.steer !== 0;
  if (drifting) {
    const target = p.driftMax * Math.sign(input.steer) * Math.sign(car.speed);
    car.drift += Math.max(-p.driftBuild * dt, Math.min(p.driftBuild * dt, target - car.drift));
    if (events) events.smoke += 1;
  } else {
    const recover = p.driftRecover * dt;
    car.drift += Math.max(-recover, Math.min(recover, -car.drift));
  }

  // Move along the velocity heading (nose plus drift), not the nose.
  const heading = car.angle + car.drift;
  car.x += Math.cos(heading) * car.speed * dt;
  car.y += Math.sin(heading) * car.speed * dt;

  // Walls: clamp back inside the asphalt, lose speed, throw sparks.
  const after = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = after.index;
  if (Math.abs(after.lateral) > TRACK_HALF_WIDTH - 9) {
    const clamp = (TRACK_HALF_WIDTH - 9) * Math.sign(after.lateral);
    const point = track.samples[after.index];
    const nx = -Math.sin(point.angle);
    const ny = Math.cos(point.angle);
    car.x = point.x + nx * clamp;
    car.y = point.y + ny * clamp;
    if (Math.abs(car.speed) > 60) {
      car.speed *= p.wallScrape;
      if (events) {
        events.sparks += 1;
        events.scrape = true;
      }
    }
  }
  if (car.offTrack && Math.abs(car.speed) > 80 && events) events.dust += 1;

  // Progress along the lap, for ranking: the nearest sample's distance,
  // plus a lap's length for each lap already banked.
  car.progress = (car.lap - 1) * track.length + near.dist;
  return car;
}

/** Car-car bumps: push overlapping cars apart and swap some along-line speed. */
export function collideCars(cars) {
  for (let a = 0; a < cars.length; a += 1) {
    for (let b = a + 1; b < cars.length; b += 1) {
      const ca = cars[a];
      const cb = cars[b];
      const dx = cb.x - ca.x;
      const dy = cb.y - ca.y;
      const dist = Math.hypot(dx, dy);
      const min = CAR_RADIUS * 2;
      if (dist >= min || dist === 0) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (min - dist) / 2;
      ca.x -= nx * overlap;
      ca.y -= ny * overlap;
      cb.x += nx * overlap;
      cb.y += ny * overlap;
      // Exchange half the along-line velocity difference, lose a little.
      const va = ca.speed * Math.cos(ca.angle) * nx + ca.speed * Math.sin(ca.angle) * ny;
      const vb = cb.speed * Math.cos(cb.angle) * nx + cb.speed * Math.sin(cb.angle) * ny;
      const exchange = (vb - va) * 0.5;
      ca.speed += exchange * Math.cos(ca.angle - Math.atan2(ny, nx));
      cb.speed -= exchange * Math.cos(cb.angle - Math.atan2(ny, nx));
      ca.speed *= PHYSICS.bumpSpeedLoss;
      cb.speed *= PHYSICS.bumpSpeedLoss;
    }
  }
}

/** Speed in km/h for the HUD: 400 px/s is about 280 km/h. */
export function carSpeedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.7);
}

export { CAR_LENGTH, CAR_WIDTH };
