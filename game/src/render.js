// Drawing only: the race state and the current screen in, pixels out. The
// 1280x720 field is scaled to fit the window and centred, the margin
// filled with the backdrop colour. Text that holds a number is rebuilt
// only when the number changes, so a frame allocates nothing.
import { CAR_LENGTH, CAR_WIDTH, FIELD, FONT, LAPS, PALETTE } from './config.js';
import { drawMinimap, drawStartLine, drawTrack } from './track.js';
import { carSpeedKmh } from './car.js';
import { formatTime, ordinal, playerPosition, positions } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const PANEL = { width: 640, top: 150, line: 34, bottom: 70 };
const MINIMAP = { x: 1056, y: 588, width: 200, height: 112 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const posLabel = cachedLabel('');
  const speedLabel = cachedLabel('');
  const timerLabel = cachedLabel('');
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawParticles(particles) {
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      if (particle.life <= 0) continue;
      const alpha = particle.life / particle.maxLife;
      context.globalAlpha = alpha * 0.8;
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.size * (1 + (1 - alpha) * 1.5), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car) {
    const shape = car.spec.shape;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Body silhouette, one per shape: wedge, coupe, boxy, sleek, wide.
    context.fillStyle = car.spec.body;
    context.beginPath();
    if (shape === 'wedge') {
      context.moveTo(CAR_LENGTH / 2, 0);
      context.lineTo(CAR_LENGTH / 2 - 10, -CAR_WIDTH / 2);
      context.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 2);
      context.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 2);
      context.lineTo(CAR_LENGTH / 2 - 10, CAR_WIDTH / 2);
    } else if (shape === 'coupe') {
      context.moveTo(CAR_LENGTH / 2 - 4, 0);
      context.quadraticCurveTo(CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH / 2 - 12, -CAR_WIDTH / 2);
      context.lineTo(-CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2);
      context.quadraticCurveTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2, -CAR_LENGTH / 2, -CAR_WIDTH / 2 + 4);
      context.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 4);
      context.quadraticCurveTo(-CAR_LENGTH / 2, CAR_WIDTH / 2, -CAR_LENGTH / 2 + 4, CAR_WIDTH / 2);
      context.lineTo(CAR_LENGTH / 2 - 12, CAR_WIDTH / 2);
      context.quadraticCurveTo(CAR_LENGTH / 2, CAR_WIDTH / 2, CAR_LENGTH / 2 - 4, 0);
    } else if (shape === 'boxy') {
      context.rect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH);
    } else if (shape === 'sleek') {
      context.moveTo(CAR_LENGTH / 2, 0);
      context.quadraticCurveTo(CAR_LENGTH / 4, -CAR_WIDTH / 2 - 2, -CAR_LENGTH / 4, -CAR_WIDTH / 2);
      context.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 4);
      context.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 4);
      context.lineTo(-CAR_LENGTH / 4, CAR_WIDTH / 2);
      context.quadraticCurveTo(CAR_LENGTH / 4, CAR_WIDTH / 2 + 2, CAR_LENGTH / 2, 0);
    } else {
      // wide
      context.moveTo(CAR_LENGTH / 2 - 6, -CAR_WIDTH / 2 - 2);
      context.lineTo(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 - 2);
      context.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 5);
      context.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 5);
      context.lineTo(-CAR_LENGTH / 2 + 2, CAR_WIDTH / 2 + 2);
      context.lineTo(CAR_LENGTH / 2 - 6, CAR_WIDTH / 2 + 2);
      context.lineTo(CAR_LENGTH / 2, 0);
    }
    context.closePath();
    context.fill();
    // Roof stripe and number.
    context.fillStyle = car.spec.accent;
    context.fillRect(-CAR_LENGTH / 2 + 4, -2, CAR_LENGTH - 12, 4);
    context.fillStyle = PALETTE.text;
    context.font = `bold 11px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.spec.number), -2, 0);
    context.restore();
  }

  function drawHud(race, best) {
    const player = race.cars.find((car) => car.spec.player);
    const pos = playerPosition(race);
    context.textBaseline = 'top';
    text(lapLabel(`${Math.min(player.lap, LAPS)}/${LAPS}`), 24, 20, 28, PALETTE.text, 'left');
    text(posLabel(`${ordinal(pos)} / 5`), 24, 54, 22, pos === 1 ? PALETTE.accent : PALETTE.text, 'left');
    text(timerLabel(formatTime(race.time * 1000)), FIELD.width / 2, 20, 28, PALETTE.text, 'center');
    text(bestLabel(best > 0 ? formatTime(best) : '--:--.---'), FIELD.width / 2, 54, 18, PALETTE.muted, 'center');
    text(speedLabel(String(carSpeedKmh(player))), FIELD.width - 24, 20, 36, PALETTE.text, 'right');
    text('km/h', FIELD.width - 24, 62, 16, PALETTE.muted, 'right');
    text('↑ accelerate · ↓ brake · ← → steer · P pause · R restart · M mute', 24, 692, 14, PALETTE.muted, 'left');
    drawMinimap(context, race.track, race.cars, MINIMAP);
  }

  function drawCountdownLights(t, centreY) {
    const y = centreY ?? 300;
    const centres = [556, 640, 724];
    const lit = t < 0.8 ? 0 : t < 1.6 ? 1 : t < 2.4 ? 2 : 3;
    for (let index = 0; index < 3; index += 1) {
      context.fillStyle = '#1f2937';
      context.beginPath();
      context.arc(centres[index], y, 26, 0, Math.PI * 2);
      context.fill();
      if (index < lit) {
        context.fillStyle = PALETTE.lightRed;
        context.beginPath();
        context.arc(centres[index], y, 22, 0, Math.PI * 2);
        context.fill();
      }
    }
    if (lit === 3) {
      for (let index = 0; index < 3; index += 1) {
        context.fillStyle = PALETTE.lightGreen;
        context.beginPath();
        context.arc(centres[index], y, 22, 0, Math.PI * 2);
        context.fill();
      }
      context.textBaseline = 'alphabetic';
      text('GO!', FIELD.width / 2, y + 80, 48, PALETTE.lightGreen, 'center');
    }
  }

  function drawPanel(title, lines, prompt, topY) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = topY ?? (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.warning, 'center');
  }

  /** Paint one frame: the track, the cars, the particles, then the HUD or a panel. */
  function draw(race, screen, best, particles, speckles) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawTrack(context, race.track, speckles);
    drawStartLine(context, race.track);
    drawParticles(particles);
    for (let index = 0; index < race.cars.length; index += 1) drawCar(race.cars[index]);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Top-down canyon racing — 3 laps, 5 cars',
        'Brake early for the hairpin. Drift the S-curves.',
        best > 0 ? bestLabel(formatTime(best)) : '',
      ];
      // Panel high, lights below it in the clear infield: the two must
      // not sit on top of each other.
      drawPanel('NEON CANYON GP', lines, 'Press Space or click to start', 120);
      drawCountdownLights(0, 510);
      return;
    }
    drawHud(race, best);
    if (screen === SCREEN_COUNTDOWN) drawCountdownLights(race.countdown);
    else if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The canyon will wait for you.'], 'Press P to resume');
    else if (screen === SCREEN_RESULTS) {
      const order = positions(race);
      const winnerTime = order[0].finishTime;
      const lines = order.map((car, index) => {
        const time = car.estimated ? `+${formatTime(car.finishTime - winnerTime)}` : formatTime(car.finishTime);
        return `${ordinal(index + 1)}  ${car.spec.name.padEnd(7, ' ')}  ${time}`;
      });
      lines.push('');
      lines.push(`Best lap ${race.bestLap > 0 ? formatTime(race.bestLap) : '--:--.---'} — ${order[0].spec.name}`);
      drawPanel('RESULTS', lines, 'Press R to race again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
