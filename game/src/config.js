// Aurora Ridge GP — constants: track shape, cars, tuning.
// All numbers are world units (pixels at zoom 1) unless noted.
export const WORLD = { width: 2600, height: 1800 };
export const VIEW = { width: 1280, height: 720 };

export const TRACK_WIDTH = 96;
export const TRACK_HALF = TRACK_WIDTH / 2;
export const TOTAL_LAPS = 3;

// Closed-loop control points. Shape: long bottom straight, a hairpin at the
// right end, a top straight, an S-bend on the upper left, left side home.
// Start/finish sits on the bottom straight, cars heading +x.
export const TRACK_POINTS = [
  [320, 1420],
  [900, 1470],
  [1480, 1430],
  [1960, 1310],
  [2260, 1040],
  [2290, 760],
  [2060, 520],
  [1600, 470],
  [1150, 550],
  [860, 400],
  [520, 600],
  [330, 990],
];

// Boost pads, as fractions of total track length (start of pad, end of pad).
export const BOOST_PADS = [
  [0.16, 0.185],
  [0.52, 0.545],
  [0.83, 0.855],
];

// Cars: player first, then three AI rivals. Distinct colour + silhouette.
export const CARS = [
  { name: 'YOU', number: 7, color: '#19c2d8', dark: '#0e7d90', accent: '#e8fbff', body: 'wedge', ai: false },
  { name: 'RUST', number: 12, color: '#e5484d', dark: '#8f1d20', accent: '#ffe9e9', body: 'box', ai: true, skill: 0.965 },
  { name: 'EMBER', number: 23, color: '#f5a524', dark: '#96690a', accent: '#fff3d6', body: 'long', ai: true, skill: 0.94 },
  { name: 'VIOLET', number: 34, color: '#8b5cf6', dark: '#4c1d95', accent: '#ede9fe', body: 'wide', ai: true, skill: 0.915 },
];

// Arcade tuning (speeds in px/s).
export const TUNING = {
  maxSpeed: 470,
  boostMaxSpeed: 590,
  accel: 340,
  brake: 620,
  reverseMax: 130,
  drag: 0.35,
  grip: 7.5,
  driftGrip: 1.6,
  turnRate: 2.7,
  driftTurnBoost: 1.45,
  offTrackDrag: 1.6,
  offTrackMax: 0.55,
  boostAccel: 420,
  carLength: 36,
  carWidth: 19,
};

export const SEED = 20261202;

// km/h shown for a given px/s speed.
export function toKmh(speedPx) {
  return Math.round(Math.abs(speedPx) * 0.55);
}
