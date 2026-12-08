// Every tuning number, colour and table coordinate in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. The frame is a pinball cabinet: a mission panel on the left, the vertical
// table slab in the middle, and a score and controls panel on the right.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity pulling the ball down the table, in pixels per second squared. */
export const GRAVITY = 1500;

export const BALL = {
  radius: 9,
  maxSpeed: 1550,
  restFriction: 0.4,
};

/** Three balls per game. */
export const BALLS_PER_GAME = 3;

/** Seconds of ball save after a launch: a drain inside this window relaunches the ball. */
export const BALL_SAVE_SECONDS = 8;

/** The cabinet's two side panels. The table slab sits between them, unchanged from v1. */
export const PANELS = {
  left: { x: 16, y: 8, width: 250, height: 704 },
  right: { x: 1014, y: 8, width: 250, height: 704 },
};

/** The two clickable cabinet buttons in the right panel, shared by the renderer (which
 * draws them) and the input (which hit-tests pointer presses against them). */
export const UI = {
  audioButton: { x: 1030, y: 648, width: 106, height: 44 },
  newGameButton: { x: 1144, y: 648, width: 106, height: 44 },
};

/** The table slab and its inner walls, in logical coordinates. */
export const TABLE = {
  x: 380,
  y: 8,
  width: 520,
  height: 704,
  frame: 14,
  /** Left wall of the main play area. */
  leftWall: 394,
  /** Divider between the main area and the launch lane. */
  laneDivider: 852,
  /** Right wall of the launch lane. */
  laneRight: 888,
  /** The plunger plate the ball rests on in the lane. */
  plungerY: 668,
  /** Below this y the ball is in the drain. */
  drainY: 700,
};

/** The top arch: an ellipse over the main area and the launch lane, in small segments so the
 * ball rolls along it instead of bouncing off a chord. Its ends meet the side walls. */
export const ARCH = { cx: 641, cy: 200, rx: 247, ry: 136, segments: 24 };
function archSegments() {
  const list = [];
  let prev = null;
  for (let index = 0; index <= ARCH.segments; index += 1) {
    const angle = Math.PI + (index / ARCH.segments) * Math.PI;
    const point = { x: ARCH.cx + ARCH.rx * Math.cos(angle), y: ARCH.cy + ARCH.ry * Math.sin(angle) };
    if (prev !== null) list.push({ x1: prev.x, y1: prev.y, x2: point.x, y2: point.y, rest: 0.3 });
    prev = point;
  }
  return list;
}

/** The top arch and side walls, as line segments the ball bounces off. */
export const WALLS = [
  ...archSegments(),
  // Left wall.
  { x1: 394, y1: 195, x2: 394, y2: 660, rest: 0.5 },
  // Launch lane divider (main area side) and outer wall.
  { x1: 852, y1: 195, x2: 852, y2: 560, rest: 0.5 },
  { x1: 888, y1: 195, x2: 888, y2: 660, rest: 0.5 },
  // Plunger plate at the bottom of the lane.
  { x1: 852, y1: 668, x2: 888, y2: 668, rest: 0.4 },
  // No wall under the flippers: a ball that misses them, or falls down an outlane, drains.
  // Outlane dividers.
  { x1: 470, y1: 520, x2: 470, y2: 600, rest: 0.5 },
  { x1: 776, y1: 520, x2: 776, y2: 600, rest: 0.5 },
  // Inlane guides sloping down onto the flipper pivots, so no ball slips past a flipper.
  { x1: 470, y1: 600, x2: 536, y2: 638, rest: 0.5 },
  { x1: 776, y1: 600, x2: 710, y2: 638, rest: 0.5 },
  // Deflector rails high on each side: a ball falling along a wall is sent back toward the
  // middle instead of dropping straight down the outlane.
  { x1: 394, y1: 300, x2: 460, y2: 380, rest: 0.5 },
  { x1: 852, y1: 300, x2: 786, y2: 380, rest: 0.5 },
];

export const FLIPPER = {
  length: 78,
  leftPivot: { x: 540, y: 640 },
  rightPivot: { x: 706, y: 640 },
  /** Rest angle below horizontal, in radians; the flipper swings up to the negative of it. */
  restAngle: 0.56,
  /** How fast the flipper snaps up, in radians per second. */
  snapSpeed: 24,
  /** How fast it falls back to rest. */
  returnSpeed: 13,
};

export const BUMPER = {
  radius: 26,
  points: 250,
  /** The kick speed a bumper gives the ball. */
  kick: 640,
  centres: [
    { x: 540, y: 158 },
    { x: 623, y: 130 },
    { x: 706, y: 158 },
  ],
};

export const SLINGSHOT = {
  points: 100,
  kick: 420,
  /** The slingshots sit over the outlane entrances and kick the ball down onto the flippers. */
  left: [
    { x: 440, y: 540 },
    { x: 510, y: 540 },
    { x: 475, y: 592 },
  ],
  right: [
    { x: 736, y: 540 },
    { x: 806, y: 540 },
    { x: 771, y: 592 },
  ],
  /** Kick direction, down and toward the flipper on the same side. */
  leftKick: { x: 0.6, y: 0.8 },
  rightKick: { x: -0.6, y: 0.8 },
};

/** Small static posts the ball bounces off. */
export const POSTS = [
  { x: 470, y: 250, radius: 8 },
  { x: 776, y: 250, radius: 8 },
];

/** The GALAXY rollover: six star sensors, one letter each. */
export const GALAXY = {
  letters: ['G', 'A', 'L', 'A', 'X', 'Y'],
  starY: 300,
  starX: [470, 523, 576, 629, 682, 735],
  sensorRadius: 15,
  tileY: 322,
  tileWidth: 44,
  tileHeight: 24,
  /** Bonus for lighting every letter. */
  completeBonus: 10000,
};

/** The COMBO x2 target on the right of the table. */
export const COMBO = {
  x: 812,
  y: 350,
  radius: 22,
  /** Seconds the x2 multiplier stays lit after a hit. */
  seconds: 12,
};

/** The orbit sensor at the top right of the arch. */
export const ORBIT = {
  x: 800,
  y: 120,
  radius: 24,
  points: 1000,
};

/** The spinner in the orbit lane near the top of the arch: a ball sweeping past it sets it
 * spinning, and every tick of contact scores a little and counts toward SPINNER TICKS. */
export const SPINNER = {
  x: 770,
  y: 80,
  radius: 13,
  /** How close the ball's centre must come before the spinner feels it. */
  triggerRadius: 34,
  points: 100,
  /** Seconds of contact per tick. */
  tickSeconds: 0.05,
  /** Spin speed, in radians per second, while the ball is in the trigger zone. */
  spinSpeed: 16,
};

/** The ramp on the left: its mouth sensor, its bezier path and its reward. */
export const RAMP = {
  mouth: { x: 445, y: 410, radius: 40 },
  points: 5000,
  /** Seconds the ball rides the ramp. */
  rideSeconds: 1.1,
  path: {
    p0: { x: 445, y: 410 },
    p1: { x: 415, y: 250 },
    p2: { x: 470, y: 130 },
    p3: { x: 700, y: 130 },
  },
  exitVelocity: { x: 420, y: 200 },
};

/** The plunger: hold to charge, release to launch. */
export const PLUNGER = {
  /** Seconds of holding to reach full charge. */
  chargeSeconds: 1.2,
  minLaunch: 520,
  maxLaunch: 1580,
};

/** Points for each scoring event, before the multiplier. */
export const POINTS = {
  bumper: 250,
  slingshot: 100,
  rollover: 500,
  orbit: 1000,
  ramp: 5000,
  galaxyComplete: 10000,
  jackpot: 25000,
};

/** Multiplier rules. */
export const MULTIPLIER = {
  galaxySeconds: 15,
  comboSeconds: 12,
};

/** The event banner's words before anything has happened. */
export const BANNER_START = 'LIGHT ALL SIX GALAXY LETTERS';

/** How long a bumper, slingshot or sign stays lit after a hit, in seconds. */
export const FLASH_SECONDS = 0.35;

/** How long the whole table flashes after a big score. */
export const BIG_FLASH_SECONDS = 0.5;

export const PALETTE = {
  backdrop: '#070818',
  spaceDeep: '#0b0d2a',
  spaceMid: '#141744',
  tableFace: '#171a3d',
  tableFaceLight: '#1e2247',
  frame: '#3b3f8f',
  frameLight: '#7c82e8',
  frameDark: '#23265e',
  neonBlue: '#39c6ff',
  neonPurple: '#a55cff',
  neonOrange: '#ff8c1a',
  neonYellow: '#ffd23f',
  neonRed: '#ff4d4d',
  iceBlue: '#7fd4ff',
  white: '#f4f6ff',
  muted: '#9aa3d1',
  darkPanel: '#10122b',
  bumper: '#ff6a2a',
  bumperDark: '#c73e12',
  flipper: '#ff3b30',
  flipperTop: '#ffffff',
  ball: '#e8ecf5',
  ballDark: '#8a93ad',
  ramp: '#4db8ff',
  text: '#eef1f5',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'galaxy-pinball.best';
