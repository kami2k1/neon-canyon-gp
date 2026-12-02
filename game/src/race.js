// The race itself: gates and laps, the clock, positions and results.
// A lap only counts when the car passes gates 1-7 in order and then the
// start line, so cutting a corner cannot steal a lap.
import { CHECKPOINT_COUNT, LAPS } from './config.js';
import { gateAt, nearestOnTrack } from './track.js';

export function createRace(track, cars) {
  const gates = [];
  for (let index = 0; index < CHECKPOINT_COUNT; index += 1) gates.push(gateAt(track, index / CHECKPOINT_COUNT));
  return {
    track,
    cars,
    gates,
    time: 0,
    state: 'title', // title | countdown | race | results
    countdown: 0,
    bestLap: 0,
    results: [],
    finishedCount: 0,
  };
}

/** Has the car crossed the gate line this step? (segment crossing test). */
function crossedGate(car, prev, gate) {
  // Signed side of the gate line, before and after the step.
  const side = (x, y) => (x - gate.x1) * (gate.y2 - gate.y1) - (y - gate.y1) * (gate.x2 - gate.x1);
  const before = side(prev.x, prev.y);
  const after = side(car.x, car.y);
  if (before === 0 || after === 0 || Math.sign(before) === Math.sign(after)) return false;
  // And within the gate's span, not past its ends.
  const gx = gate.x2 - gate.x1;
  const gy = gate.y2 - gate.y1;
  const len2 = gx * gx + gy * gy;
  const t = ((car.x - gate.x1) * gx + (car.y - gate.y1) * gy) / len2;
  return t >= -0.1 && t <= 1.1;
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function formatTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Ranking key: laps banked, gates passed, then distance to the next gate. */
export function carProgress(car) {
  return { lap: car.lap, gate: car.nextGate, progress: car.progress };
}

export function positions(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (a.lap !== b.lap) return b.lap - a.lap;
    if (a.nextGate !== b.nextGate) return b.nextGate - a.nextGate;
    return b.progress - a.progress;
  });
}

export function playerPosition(race) {
  const order = positions(race);
  const player = race.cars.find((car) => car.spec.player);
  return order.indexOf(player) + 1;
}

/**
 * Advance the race one step. `prevPositions` holds each car's position
 * before this step, for the gate-crossing test. Returns 'finished' when
 * the player completes the race, else null.
 */
export function updateRace(race, prevPositions, dt) {
  race.time += dt;
  for (let index = 0; index < race.cars.length; index += 1) {
    const car = race.cars[index];
    if (car.finished) continue;
    const prev = prevPositions[index];
    const gate = race.gates[car.nextGate % CHECKPOINT_COUNT];
    if (crossedGate(car, prev, gate)) {
      if (car.nextGate === 0) {
        // Crossed the start line: a lap is banked.
        const lapMs = (race.time - car.lapStart) * 1000;
        car.lapTimes.push(lapMs);
        if (race.bestLap === 0 || lapMs < race.bestLap) race.bestLap = lapMs;
        car.lap += 1;
        car.lapStart = race.time;
        if (car.lap > LAPS) {
          car.finished = true;
          car.finishTime = race.time * 1000;
          race.finishedCount += 1;
          race.results.push(car);
        }
      }
      car.nextGate = (car.nextGate + 1) % CHECKPOINT_COUNT;
    }
  }
  // The race ends when the player finishes; the others keep racing on
  // paper: each unfinished car gets an estimated finish from the distance
  // it still has to cover at its current pace, shown as a gap.
  const player = race.cars.find((car) => car.spec.player);
  if (player.finished) {
    for (const car of race.cars) {
      if (!car.finished) {
        const remaining = LAPS * race.track.length - car.progress;
        const pace = Math.max(car.speed, 100);
        car.finishTime = race.time * 1000 + (remaining / pace) * 1000;
        car.estimated = true;
        race.results.push(car);
      }
    }
    // The estimates must read in standings order: no car behind another
    // may show a smaller gap than the car ahead of it.
    let prevTime = player.finishTime;
    for (const car of positions(race)) {
      if (car === player) continue;
      if (car.estimated && car.finishTime < prevTime + 100) car.finishTime = prevTime + 100;
      prevTime = car.finishTime;
    }
    race.state = 'results';
    return 'finished';
  }
  return null;
}

/** Start a fresh race: cars back on the grid, clock at zero, lights counting. */
export function resetRace(race) {
  race.time = 0;
  race.state = 'countdown';
  race.countdown = 0;
  race.bestLap = 0;
  race.results = [];
  race.finishedCount = 0;
  for (const car of race.cars) {
    car.lapStart = 0;
  }
}

export { ordinal };
