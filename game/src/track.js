// The circuit: a closed Catmull-Rom spline through the control points, the
// racing line cut inside the corners, the checkpoint gates, and everything
// that paints the track itself. Pure geometry plus canvas calls; no game
// state lives here.
import { FIELD, PALETTE, TRACK_HALF_WIDTH, TRACK_POINTS, TRACK_SAMPLES } from './config.js';

/** One Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours. */
export function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Sample the closed spline into TRACK_SAMPLES evenly spaced points, each
 * with its heading, its curvature (angle change per pixel) and its distance
 * along the lap from the start line.
 */
export function buildTrack(points) {
  const count = points.length;
  const raw = [];
  for (let index = 0; index < TRACK_SAMPLES; index += 1) {
    const u = (index / TRACK_SAMPLES) * count;
    const seg = Math.floor(u) % count;
    const t = u - Math.floor(u);
    raw.push(catmullRom(points[(seg - 1 + count) % count], points[seg], points[(seg + 1) % count], points[(seg + 2) % count], t));
  }
  const samples = raw.map((point, index) => {
    const prev = raw[(index - 1 + TRACK_SAMPLES) % TRACK_SAMPLES];
    const next = raw[(index + 1) % TRACK_SAMPLES];
    const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const ahead = raw[(index + 6) % TRACK_SAMPLES];
    const behind = raw[(index - 6 + TRACK_SAMPLES) % TRACK_SAMPLES];
    const angleAhead = Math.atan2(ahead.y - point.y, ahead.x - point.x);
    const angleBehind = Math.atan2(point.y - behind.y, point.x - behind.x);
    let turn = angleAhead - angleBehind;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const chord = Math.hypot(next.x - prev.x, next.y - prev.y);
    return { x: point.x, y: point.y, angle, curvature: Math.abs(turn) / Math.max(chord, 1), dist: 0 };
  });
  // Distance along the lap, measured sample to sample.
  let length = 0;
  for (let index = 0; index < TRACK_SAMPLES; index += 1) {
    const next = samples[(index + 1) % TRACK_SAMPLES];
    length += Math.hypot(next.x - samples[index].x, next.y - samples[index].y);
    samples[(index + 1) % TRACK_SAMPLES].dist = length;
  }
  samples[0].dist = 0;
  return { samples, length };
}

/** The index of the sample at a distance along the lap (wraps past the line). */
export function sampleIndexAt(track, distance) {
  const total = track.length;
  const d = ((distance % total) + total) % total;
  const samples = track.samples;
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (samples[mid].dist <= d) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** The spline point at a distance along the lap (wraps past the line). */
export function sampleAt(track, distance) {
  const total = track.length;
  let d = ((distance % total) + total) % total;
  const samples = track.samples;
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (samples[mid].dist <= d) low = mid;
    else high = mid - 1;
  }
  const a = samples[low];
  const b = samples[(low + 1) % samples.length];
  const span = (b.dist - a.dist + total) % total || total;
  const t = span === 0 ? 0 : ((d - a.dist + total) % total) / span;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    curvature: a.curvature,
    dist: d,
  };
}

/**
 * Where a point sits against the track: the nearest sample, how far along
 * the lap that is, and how far sideways from the centreline (positive is
 * to the left of travel). onTrack is true inside the asphalt. With a hint
 * (the car's last nearest index) only samples near the hint are searched:
 * the hairpin's legs run close together, so a global search can snap a
 * car onto the wrong leg; a car moves about one sample per step, so a
 * window of 60 either side is plenty and keeps it on its own leg.
 */
export function nearestOnTrack(track, x, y, hint) {
  const samples = track.samples;
  let best = 0;
  let bestDist = Infinity;
  const check = (index) => {
    const dx = x - samples[index].x;
    const dy = y - samples[index].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      best = index;
    }
  };
  if (hint === undefined || hint === null) {
    for (let index = 0; index < samples.length; index += 1) check(index);
  } else {
    for (let k = -60; k <= 60; k += 1) check((hint + k + samples.length) % samples.length);
  }
  const point = samples[best];
  const dx = x - point.x;
  const dy = y - point.y;
  const nx = -Math.sin(point.angle);
  const ny = Math.cos(point.angle);
  const lateral = dx * nx + dy * ny;
  const along = dx * Math.cos(point.angle) + dy * Math.sin(point.angle);
  return {
    index: best,
    dist: point.dist + along,
    lateral,
    distance: Math.sqrt(bestDist),
    onTrack: Math.abs(lateral) <= TRACK_HALF_WIDTH,
  };
}

/**
 * The racing line: the centreline pulled toward the inside of each corner,
 * by up to 18 px, in proportion to the local curvature. On a straight it
 * is the centreline; through the hairpin it cuts well inside.
 */
export function racingLine(track) {
  return track.samples.map((point, index) => {
    const ahead = track.samples[(index + 6) % TRACK_SAMPLES];
    const behind = track.samples[(index - 6 + TRACK_SAMPLES) % TRACK_SAMPLES];
    const angleAhead = Math.atan2(ahead.y - point.y, ahead.x - point.x);
    const angleBehind = Math.atan2(point.y - behind.y, point.x - behind.x);
    let turn = angleAhead - angleBehind;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const offset = Math.max(-18, Math.min(18, turn * 900));
    // Positive turn is a left-hander; the inside is to the left of travel,
    // and the offset already carries the turn's sign.
    const nx = -Math.sin(point.angle);
    const ny = Math.cos(point.angle);
    return { x: point.x + nx * offset, y: point.y + ny * offset };
  });
}

/** A checkpoint gate across the track at a fraction of the lap. */
export function gateAt(track, fraction) {
  const point = sampleAt(track, fraction * track.length);
  const nx = -Math.sin(point.angle);
  const ny = Math.cos(point.angle);
  return {
    x1: point.x - nx * TRACK_HALF_WIDTH,
    y1: point.y - ny * TRACK_HALF_WIDTH,
    x2: point.x + nx * TRACK_HALF_WIDTH,
    y2: point.y + ny * TRACK_HALF_WIDTH,
  };
}

/** Paint the canyon ground, the asphalt, curbs, neon edges and centre dashes. */
export function drawTrack(ctx, track, speckles) {
  ctx.fillStyle = PALETTE.ground;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  for (let index = 0; index < speckles.length; index += 1) {
    const speckle = speckles[index];
    ctx.fillStyle = speckle.light ? PALETTE.rockLight : PALETTE.rockDark;
    ctx.beginPath();
    ctx.arc(speckle.x, speckle.y, speckle.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const samples = track.samples;
  // Asphalt: one fat stroke along the spline.
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let index = 1; index < samples.length; index += 1) ctx.lineTo(samples[index].x, samples[index].y);
  ctx.closePath();
  ctx.stroke();

  // Curbs: short red/white bands on both edges, 26 px apart.
  const step = 26;
  const count = Math.floor(track.length / step);
  for (let index = 0; index < count; index += 1) {
    const point = sampleAt(track, index * step);
    const nx = -Math.sin(point.angle);
    const ny = Math.cos(point.angle);
    ctx.fillStyle = index % 2 === 0 ? PALETTE.curbA : PALETTE.curbB;
    for (const side of [-1, 1]) {
      const cx = point.x + nx * (TRACK_HALF_WIDTH - 7) * side;
      const cy = point.y + ny * (TRACK_HALF_WIDTH - 7) * side;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(point.angle);
      ctx.fillRect(-13, -7, 26, 14);
      ctx.restore();
    }
  }

  // Neon edges, outer cyan and inner magenta.
  for (const [offset, color] of [[TRACK_HALF_WIDTH, PALETTE.edgeOuter], [-TRACK_HALF_WIDTH, PALETTE.edgeInner]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let index = 0; index <= samples.length; index += 1) {
      const point = samples[index % samples.length];
      const nx = -Math.sin(point.angle);
      const ny = Math.cos(point.angle);
      const x = point.x + nx * offset;
      const y = point.y + ny * offset;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Centre dashes.
  ctx.strokeStyle = PALETTE.dash;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 3;
  ctx.setLineDash([24, 30]);
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let index = 1; index < samples.length; index += 1) ctx.lineTo(samples[index].x, samples[index].y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** The checkered start/finish band, two rows of eight 12 px squares. */
export function drawStartLine(ctx, track) {
  const point = track.samples[0];
  const dx = Math.cos(point.angle);
  const dy = Math.sin(point.angle);
  const nx = -Math.sin(point.angle);
  const ny = Math.cos(point.angle);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const cx = point.x + dx * (row - 0.5) * 12 + nx * (col - 3.5) * 12;
      const cy = point.y + dy * (row - 0.5) * 12 + ny * (col - 3.5) * 12;
      ctx.fillStyle = (row + col) % 2 === 0 ? PALETTE.checkLight : PALETTE.checkDark;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(point.angle);
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
    }
  }
}

/** The minimap: the track outline scaled into the given rect, plus the cars. */
export function drawMinimap(ctx, track, cars, rect) {
  const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
  const ox = rect.x + (rect.width - FIELD.width * scale) / 2;
  const oy = rect.y + (rect.height - FIELD.height * scale) / 2;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = PALETTE.muted;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let index = 0; index <= track.samples.length; index += 1) {
    const point = track.samples[index % track.samples.length];
    const x = ox + point.x * scale;
    const y = oy + point.y * scale;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const start = track.samples[0];
  ctx.strokeStyle = PALETTE.checkLight;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox + (start.x - 12) * scale, oy + start.y * scale);
  ctx.lineTo(ox + (start.x + 12) * scale, oy + start.y * scale);
  ctx.stroke();
  for (let index = 0; index < cars.length; index += 1) {
    const car = cars[index];
    ctx.fillStyle = car.spec.body;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.spec.player ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.spec.player) {
      ctx.strokeStyle = PALETTE.text;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export { TRACK_POINTS };
