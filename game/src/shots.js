// The screenshot scenes behind ?shot=start|play|finish|results. Each one
// plays the real rules forward from a fresh race for a fixed amount of
// time, steered by an autopilot that drives the player car like an AI
// driver, so the frame is what a real race looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { racingLine, sampleAt } from './track.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { updateDriver } from './ai.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 14;
const FINISH_LIMIT_SECONDS = 240;
const AUTOPILOT_LOOKAHEAD = 100;

/** Drive the player car: steer at the racing line ahead, brake for corners. */
function autopilotDrive(race, line, dt) {
  const player = race.cars.find((car) => car.spec.player);
  const driver = { car: player, profile: { targetSpeed: 372, brakeFactor: 1.0, phase: 2.3 }, phase: 2.3, line, track: race.track };
  // Reuse the AI's corner-speed logic with a player-ish profile.
  const input = updateDriver(driver, player.progress, race.time, dt, race.cars);
  return input;
}

/**
 * Run the race forward for `seconds` of sim time, with the autopilot
 * driving the player and the AI driving themselves. `stepRace` is the
 * loop's own step function, so the shots play by exactly the same rules.
 */
function playForward(race, line, seconds, stepRace) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    stepRace(autopilotDrive(race, line, STEP), STEP);
    if (race.state === 'results') break;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it and
 * the best lap to show. start: the grid, lights dark, title panel.
 * play: 26 s of racing. finish: until the player crosses the line on lap
 * 3. results: the same, then the results panel.
 */
export function stageShot(name, race, stepRace) {
  const line = racingLine(race.track);
  race.state = 'countdown';
  race.countdown = 0;
  race.time = 0;
  if (name === 'play') {
    race.state = 'race';
    playForward(race, line, PLAY_SECONDS, stepRace);
    return { screen: SCREEN_PLAY, best: race.bestLap };
  }
  if (name === 'finish' || name === 'results') {
    race.state = 'race';
    playForward(race, line, FINISH_LIMIT_SECONDS, stepRace);
    if (name === 'results') return { screen: SCREEN_RESULTS, best: race.bestLap };
    return { screen: SCREEN_PLAY, best: race.bestLap };
  }
  // start (and any unknown name): a few seconds of the title backdrop.
  race.state = 'title';
  race.time = START_SECONDS;
  return { screen: SCREEN_TITLE, best: 0 };
}

export { sampleAt };
