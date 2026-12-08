// KRAKATOA RISING - shared layout, palette and tuning constants.
// Every module reads its numbers from here so the table geometry, the physics
// and the staged screenshot scenes can never drift apart.

export const VIEW = { w: 1280, h: 800 };

// The table occupies the left of the frame and fills its full height; the one
// side panel sits on the right and carries score, title and buttons only.
export const TABLE = { x: 30, y: 20, w: 910, h: 760 };
export const PANEL = { x: 956, y: 20, w: 300, h: 760 };
export const PANEL_CX = PANEL.x + PANEL.w / 2;

// Playfield bounds inside the rock rails.
export const FIELD = {
  left: 54,          // inner face of the left rail
  divider: 872,      // wall between the main field and the launch lane
  laneRight: 916,    // inner face of the right rail (launch lane right wall)
  bottom: 786,       // a ball whose centre passes this y has drained
  centreX: 463,
};

// The top arch is an ellipse the launched ball follows over the table.
export const ARCH = { cx: 485, cy: 250, rx: 431, ry: 195 };

export const BALL_R = 13;
export const BALL_HOME = { x: 894, y: 726 }; // resting on the plunger

export const GRAVITY = 1050;        // px per second squared, down the table
export const MAX_SPEED = 1750;      // hard clamp so tunnelling stays impossible
export const WALL_BOUNCE = 0.34;    // restitution off plain rock
export const BUMPER_KICK = 640;     // minimum exit speed off a crater bumper
export const SLING_KICK = 560;      // exit speed off a slingshot face
export const BALL_SAVE_SECONDS = 5;
export const COMBO_WINDOW = 5;      // seconds a scoring chain stays alive
export const RAMP_RIDE_SECONDS = 0.65;

// Three crater bumpers in a triangle in the upper table.
export const BUMPERS = [
  { x: 300, y: 218, r: 34 },
  { x: 463, y: 168, r: 34 },
  { x: 626, y: 218, r: 34 },
];

// The dragon coils around the central crater. Head and chest are hit targets.
export const CRATER = { x: 463, y: 400, r: 44 };
export const DRAGON_HEAD = { x: 580, y: 316, r: 30 };
export const DRAGON_CHEST = { x: 524, y: 392, r: 26 };
export const DRAGON_CHARGE_MAX = 5;

// Five magma stones spelling MAGMA below the dragon.
export const STONES = [
  { x: 303, y: 512, r: 22, letter: 'M' },
  { x: 383, y: 512, r: 22, letter: 'A' },
  { x: 463, y: 512, r: 22, letter: 'G' },
  { x: 543, y: 512, r: 22, letter: 'M' },
  { x: 623, y: 512, r: 22, letter: 'A' },
];

// Decorative rock posts that also bounce the ball.
export const POSTS = [
  { x: 208, y: 428, r: 11 },
  { x: 718, y: 428, r: 11 },
];

// Slingshot triangles (point-down) above the flippers.
export const SLING_LEFT = [{ x: 205, y: 575 }, { x: 305, y: 575 }, { x: 255, y: 635 }];
export const SLING_RIGHT = [{ x: 621, y: 575 }, { x: 721, y: 575 }, { x: 671, y: 635 }];

// Flippers: pivots, reach and swing angles (radians, canvas convention).
export const FLIPPER = {
  len: 84,
  r: 12,
  leftPivot: { x: 350, y: 706 },
  rightPivot: { x: 576, y: 706 },
  rest: 0.55,        // pointing down toward the drain
  up: -0.52,         // swung up
  swingTime: 0.07,   // seconds for a full swing
};

// Lava river ramps: entry sensors and the quadratic bezier each ball rides.
export const RAMPS = [
  {
    name: 'left',
    entry: { x: 95, y: 215, r: 24 },
    p0: { x: 95, y: 215 }, c: { x: 58, y: 420 }, p1: { x: 190, y: 585 },
    exitDir: { x: 0.5, y: 0.82 }, exitSpeed: 520,
  },
  {
    name: 'right',
    entry: { x: 838, y: 215, r: 24 },
    p0: { x: 838, y: 215 }, c: { x: 864, y: 420 }, p1: { x: 736, y: 585 },
    exitDir: { x: -0.5, y: 0.82 }, exitSpeed: 520,
  },
];

// Straight wall segments of the main field: [x1, y1, x2, y2].
export const WALLS = [
  [FIELD.left, 250, FIELD.left, 540],            // left rail
  [FIELD.left, 540, 330, 692],                   // left funnel guide to the flipper
  [FIELD.left, 690, 300, 764],                   // left bottom rail toward the drain
  [FIELD.divider, 540, 596, 692],                // right funnel guide to the flipper
  [FIELD.divider, 690, 626, 764],                // right bottom rail toward the drain
  [FIELD.divider, 235, FIELD.divider, 764],      // launch lane divider
  [FIELD.laneRight, 250, FIELD.laneRight, 764],  // launch lane right wall
  [872, 764, 916, 764],                          // launch lane floor under the plunger
];

// Score values before the combo multiplier.
export const SCORE = {
  bumper: 500,
  sling: 200,
  stone: 1000,
  dragon: 2000,
  ramp: 5000,
  eruption: 25000,
};

export const HOUSE_HIGH_SCORE = 64000;

// Palette: dark volcanic rock and glowing lava.
export const COL = {
  bg: '#0d0906',
  rock: '#17110d',
  rockEdge: '#2c2016',
  rockPanel: '#1d140e',
  lava: '#ff7a1a',
  lavaBright: '#ffc21f',
  lavaCore: '#fff3b0',
  lavaDeep: '#e83e0c',
  magmaDim: '#5a2c14',
  ash: '#f3ead9',
  ashDim: '#b8a888',
  dragon: '#8e2323',
  dragonDark: '#5f1616',
  dragonBelly: '#d96b2b',
  gold: '#ffb62e',
};
