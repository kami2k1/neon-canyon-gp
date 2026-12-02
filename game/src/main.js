// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, countdown, race, paused and results.
//
// ?seed=N fixes the canyon speckles. ?shot=start|play|finish|results (with
// &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { AI_PROFILES, BEST_KEY, CARS, GRID_SLOTS, LAPS, MAX_FRAME, STEP, TRACK_POINTS } from './config.js';
import { createRandom } from './random.js';
import { buildTrack, racingLine } from './track.js';
import { createCar, collideCars, resetCar, stepCar } from './car.js';
import { createDriver, updateDriver } from './ai.js';
import { createRace, resetRace, updateRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const track = buildTrack(TRACK_POINTS);
const line = racingLine(track);
const cars = CARS.map((spec) => createCar(spec, 0, 0, 0));
const drivers = AI_PROFILES.map((profile, index) => createDriver(cars[index + 1], profile, line, track));
const race = createRace(track, cars);
const renderer = createRenderer(canvas);
const audio = createAudio();

// Canyon rock speckles, seeded so a fixed seed paints the same ground.
const speckles = [];
for (let index = 0; index < 260; index += 1) {
  speckles.push({
    x: random() * 1280,
    y: random() * 720,
    r: 2 + random() * 9,
    light: random() > 0.5,
  });
}
// Keep speckles off the asphalt so the track stays clean.
for (let index = speckles.length - 1; index >= 0; index -= 1) {
  const speckle = speckles[index];
  let onTrack = false;
  for (let sample = 0; sample < track.samples.length; sample += 12) {
    const point = track.samples[sample];
    if (Math.hypot(speckle.x - point.x, speckle.y - point.y) < 70) {
      onTrack = true;
      break;
    }
  }
  if (onTrack) speckles.splice(index, 1);
}

// One particle pool, reused every frame: smoke, sparks and dust.
const particles = [];
for (let index = 0; index < 240; index += 1) {
  particles.push({ active: false, x: 0, y: 0, life: 0, maxLife: 1, size: 4, color: '#ffffff' });
}
function spawnParticle(x, y, color, size, life) {
  for (let index = 0; index < particles.length; index += 1) {
    const particle = particles[index];
    if (particle.active) continue;
    particle.active = true;
    particle.x = x;
    particle.y = y;
    particle.color = color;
    particle.size = size;
    particle.life = life;
    particle.maxLife = life;
    return;
  }
}
function stepParticles(dt) {
  for (let index = 0; index < particles.length; index += 1) {
    const particle = particles[index];
    if (!particle.active) continue;
    particle.life -= dt;
    if (particle.life <= 0) particle.active = false;
  }
}

function placeOnGrid() {
  for (let index = 0; index < cars.length; index += 1) {
    resetCar(cars[index], track, GRID_SLOTS[index].back, GRID_SLOTS[index].lateral);
  }
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

/**
 * One fixed step of the race with the player's drive input. Snapshots each
 * car's position first (the gate test needs before and after), steps the
 * player and the AI, bumps the cars, then advances the gates and the clock.
 */
function stepRace(playerInput, dt) {
  const prev = cars.map((car) => ({ x: car.x, y: car.y }));
  const events = { smoke: 0, sparks: 0, dust: 0, scrape: false };
  const player = cars[0];
  const locked = race.state === 'countdown';
  const input = locked ? { throttle: 0, brake: 0, steer: 0 } : playerInput;
  stepCar(player, input, dt, track, events);
  const playerProgress = player.progress;
  for (let index = 0; index < drivers.length; index += 1) {
    const driver = drivers[index];
    const aiInput = locked ? { throttle: 0, brake: 0, steer: 0 } : updateDriver(driver, playerProgress, race.time, dt, cars);
    stepCar(driver.car, aiInput, dt, track, events);
  }
  collideCars(cars);
  if (race.state === 'race') updateRace(race, prev, dt);
  // Particles from this step's events, at the player's tail.
  if (events.smoke > 0) {
    spawnParticle(player.x - Math.cos(player.angle) * 14, player.y - Math.sin(player.angle) * 14, '#9ca3af', 7, 0.6);
  }
  if (events.sparks > 0) {
    spawnParticle(player.x, player.y, '#fb923c', 4, 0.3);
  }
  if (events.dust > 0) {
    spawnParticle(player.x - Math.cos(player.angle) * 14, player.y - Math.sin(player.angle) * 14, '#d6a86c', 6, 0.5);
  }
  stepParticles(dt);
  return events;
}

function runShot(name) {
  placeOnGrid();
  resetRace(race);
  const scene = stageShot(name, race, stepRace);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, scene.best, particles, speckles);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastBeep = 0;

  placeOnGrid();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    placeOnGrid();
    resetRace(race);
    screen = SCREEN_COUNTDOWN;
    lastBeep = 0;
    audio.unlock();
    announce('Countdown. Three, two, one, go.');
  }

  function endRace() {
    screen = SCREEN_RESULTS;
    if (race.bestLap > 0 && (best === 0 || race.bestLap < best)) {
      best = race.bestLap;
      saveBest(best);
    }
    audio.fanfare();
    announce('Race over. Results on screen.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.setMuted(!audio.muted);
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_RESULTS || screen === SCREEN_PAUSED)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_RESULTS)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (screen === SCREEN_COUNTDOWN) {
      race.countdown += STEP;
      const light = Math.floor(race.countdown / 0.8) + 1;
      if (light !== lastBeep && light <= 3) {
        lastBeep = light;
        audio.beep(false);
      }
      if (race.countdown >= 2.4) {
        race.state = 'race';
        race.time = 0;
        for (const car of cars) car.lapStart = 0;
        screen = SCREEN_PLAY;
        audio.beep(true);
        announce('Go!');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = stepRace(input.readDrive(), STEP);
    const player = cars[0];
    audio.engine(player.speed, player.spec.topSpeed);
    audio.skid(events.smoke > 0 || events.scrape ? 0.12 : 0);
    if (race.state === 'results') endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (screen !== SCREEN_COUNTDOWN && screen !== SCREEN_PLAY) accumulator = 0;
    renderer.draw(race, screen, best, particles, speckles);
  }

  // Leaving the tab pauses a running race rather than letting cars drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Neon Canyon GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
