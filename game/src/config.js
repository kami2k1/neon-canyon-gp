// Neon Canyon GP — all the numbers that define the race, in one place.
// The track, the cars, the physics and the palette. Nothing here draws or
// listens: the other modules read these constants and do the work.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const MAX_FRAME = 0.25;
export const LAPS = 3;
export const CHECKPOINT_COUNT = 8;
export const SPEED_TO_KMH = 0.7;
export const BEST_KEY = 'neon-canyon-gp.best';
export const MUTE_KEY = 'neon-canyon-gp.muted';
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

// The centreline of the Neon Canyon GP circuit, in travel order. The race
// starts on the bottom straight heading east, climbs the right side, runs
// the top straight through an S-curve, then drops down the left side into
// a tight hairpin before the run back to the line.
export const TRACK_POINTS = [
  { x: 250, y: 610 }, // P0  start / finish, on the bottom straight
  { x: 1050, y: 610 }, // P1  end of the main straight
  { x: 1145, y: 545 }, // P2  Turn 1 entry, right-hander
  { x: 1155, y: 400 }, // P3  right side
  { x: 1120, y: 280 }, // P4  Turn 2 entry
  { x: 1010, y: 205 }, // P5  top-right
  { x: 860, y: 180 }, // P6  top straight
  { x: 700, y: 185 }, // P7  top straight
  { x: 600, y: 135 }, // P8  S-curve, left kink (up)
  { x: 480, y: 205 }, // P9  S-curve, right kink (down)
  { x: 350, y: 175 }, // P10 top-left
  { x: 225, y: 215 }, // P11 Turn 3 entry
  { x: 155, y: 300 }, // P12 left side
  { x: 140, y: 420 }, // P13 hairpin approach
  { x: 150, y: 525 }, // P14 hairpin entry
  { x: 215, y: 585 }, // P15 hairpin apex, the tightest corner on the lap
];

export const TRACK_HALF_WIDTH = 55;
export const TRACK_SAMPLES = 360;
export const LAP_LENGTH_PX = 2700; // informational only; buildTrack measures the real one

// Grid slots behind the start line: distance back along the track and the
// sideways offset from the centreline. The player starts on pole's row.
export const GRID_SLOTS = [
  { back: 30, lateral: -28 }, // player, front row left
  { back: 30, lateral: 28 }, // Vex, front row right
  { back: 80, lateral: -28 }, // Orbit
  { back: 80, lateral: 28 }, // Mira
  { back: 130, lateral: 0 }, // Dusk, back row centre
];

// The five cars. Top speed is in pixels per second; the player is the
// fastest in a straight line, the AI cars make it up in the corners.
export const CARS = [
  { name: 'Nova', number: 7, shape: 'wedge', body: '#22d3ee', accent: '#f8fafc', topSpeed: 400, player: true },
  { name: 'Vex', number: 11, shape: 'coupe', body: '#f472b6', accent: '#831843', topSpeed: 390 },
  { name: 'Orbit', number: 23, shape: 'boxy', body: '#fbbf24', accent: '#78350f', topSpeed: 378 },
  { name: 'Mira', number: 5, shape: 'sleek', body: '#a3e635', accent: '#365314', topSpeed: 366 },
  { name: 'Dusk', number: 88, shape: 'wide', body: '#a78bfa', accent: '#4c1d95', topSpeed: 354 },
];

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;
export const CAR_RADIUS = 15;

// Physics, all in one place. Top speed is where throttle balances drag:
// at 400 px/s the drag eats exactly what the throttle adds.
export const PHYSICS = {
  accel: 320, // px/s^2, full throttle
  brake: 700, // px/s^2, full brake
  reverseMax: 140, // px/s, fastest the car rolls backwards
  drag: 0.12, // per second, rolling drag on the asphalt
  offTrackAccel: 0.45, // throttle multiplier in the dirt
  offTrackTopSpeed: 160, // px/s cap in the dirt
  offTrackDrag: 0.6, // extra drag per second in the dirt
  turnRate: 2.7, // rad/s at speed, scaled down when slow
  turnSpeedScale: 120, // px/s: below this, steering fades with speed
  turnTopSpeedCut: 0.25, // steering lost at top speed (fraction)
  driftSpeed: 300, // px/s: above this, full lock starts a drift
  driftMax: 0.3, // rad, how far the velocity lags the nose
  driftBuild: 1.2, // rad/s, drift angle grows this fast
  driftRecover: 2.0, // rad/s, drift angle shrinks this fast
  wallScrape: 0.985, // speed kept per frame of wall contact
  bumpSpeedLoss: 0.92, // speed kept after a car-car bump
};

// AI pace profiles, one per opponent. brakeFactor below 1 means the driver
// brakes later; Vex is the late braker and sometimes overshoots the hairpin.
export const AI_PROFILES = [
  { targetSpeed: 390, brakeFactor: 0.6, phase: 0.0 }, // Vex
  { targetSpeed: 378, brakeFactor: 1.0, phase: 1.7 }, // Orbit
  { targetSpeed: 366, brakeFactor: 1.0, phase: 3.1 }, // Mira
  { targetSpeed: 354, brakeFactor: 1.0, phase: 4.4 }, // Dusk
];
export const AI_LOOKAHEAD = 90; // px ahead on the racing line the AI aims at
export const AI_LAT_ACCEL = 9000; // px/s^2, corner speed limit source
export const AI_BRAKE_HAIRPIN = 220; // px before the hairpin apex to brake
export const AI_BRAKE_CORNER = 140; // px before other corners to brake
export const AI_CORNER_CURVATURE = 0.008; // per px, what counts as a corner
export const AI_RUBBER_BAND = 400; // px along-track gap before it kicks in
export const AI_RUBBER_BEHIND = 25; // px/s added when that far behind
export const AI_RUBBER_AHEAD = 20; // px/s removed when that far ahead
export const AI_WOBBLE = 6; // px, sideways wobble of the racing line target
export const AI_MIN_SPEED = 300; // px/s, rubber-banding never drops below this

// Canyon dusk with neon edges.
export const PALETTE = {
  backdrop: '#0d0a14',
  ground: '#3a2430',
  rockLight: '#4a2c3a',
  rockDark: '#2a1826',
  asphalt: '#262633',
  edgeOuter: '#22d3ee',
  edgeInner: '#e879f9',
  curbA: '#ef4444',
  curbB: '#f8fafc',
  dash: '#f5f5f5',
  checkDark: '#111111',
  checkLight: '#f8fafc',
  panel: 'rgba(20, 16, 31, 0.85)',
  text: '#f8fafc',
  muted: '#94a3b8',
  accent: '#22d3ee',
  warning: '#fbbf24',
  smoke: 'rgba(156, 163, 175, 0.5)',
  spark: '#fb923c',
  dust: '#d6a86c',
  lightRed: '#ef4444',
  lightGreen: '#22c55e',
};
