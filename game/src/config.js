// KRAKATOA RISING - shared layout, palette and tuning constants for the
// full 3D build. ONE SOURCE OF TRUTH: every gameplay object lives in
// TABLE coordinates - a 600 x 780 design space, x across (0 left wall to
// 600 right wall), y down (0 at the far wall, 780 at the drain end). The
// renderer projects table coordinates to the screen through the single
// perspective projection in render.js; perspective is a drawing
// transform only, never a second layout. If an object is drawn somewhere,
// its collider or sensor sits at the table coordinates that project
// there.
//
// The layout mirrors the approved 3D proof composition: dragon boss at
// the far end, three crater bumpers, blue left and green right ramps
// sweeping behind the dragon, L-A-V drop plates, a spinner, M-A-G
// rollover discs, a LOCK dock, bright red slingshots, straight inlane
// rails ending at wide-spaced flipper pivots over a lava drain.
//
// Shot geometry (measured by the flipper shot sweep, see world.js):
// the two ramp mouths sit in the upper-middle of the flipper area,
// directly in the natural shot fan, crossed in the classic way - the
// blue mouth is shot from the RIGHT flipper, the green mouth from the
// LEFT flipper. The mouths are deliberately narrow and stand wide
// apart, off the cores of their shot streams, so a good shot CAN
// enter either ramp but most shots play through - the sweep measures
// each ramp at a minority of flipper shots. The dragon mouth stays
// shootable from the flippers around the centre crater bumper, which
// stands back on the table's axis below it. The inlanes and outlanes are open from above: no diagonal wall
// crosses the lane area, so a ball travelling down either side can
// drop into its lane or onto its slingshot and is sorted by the lane
// blade; high on the left wall an orbit guide (see SEGMENTS) keeps the
// arch's wall stream from waterfalling past those lanes.

export const VIEW = { w: 1280, h: 800 };

// ---------------------------------------------------------------- panels
// Screen space: the two side panels flank the table. Each panel is
// about 22 percent of the 1280 frame width (280 px), leaving a 704 px
// middle zone that the enlarged table fills; the panel type steps up
// a size so the narrower panels still read easily (see render.js).
export const LEFT_PANEL = { x: 8, y: 10, w: 280, h: 780 };
export const RIGHT_PANEL = { x: 992, y: 10, w: 280, h: 780 };
// The banner slot in the right panel: PLAY on start, PLAY AGAIN on end,
// the MULTIBALL banner during play. Clickable. Lifted from y 478 to
// y 426 so the chrome balls and the CONTROLS guide under it (both are
// anchored to this slot in the renderer) sit higher and the guide
// clears the panel's lower border; input.js reads the same rect, so
// the click zone moves with the drawing.
export const PANEL_BUTTON = { x: 1008, y: 426, w: 248, h: 68 };
// Screen-space pointer zones for input.js (the island table's bounds).
export const SCREEN = { tableX: 292, tableW: 696, plungerX: 902, midX: 640 };

// ---------------------------------------------------------------- table
export const TABLE_W = 600;
export const TABLE_H = 780;
export const BALL_R = 16;           // the ball is 32 table units across
export const DRAIN_Y = 784;         // centre past this line is drained

// Outer wall: a big arch across the top (centre and radii in table
// units), straight walls below it. The orbit guide rail is a one-sided
// arc under the arch: balls in the orbit lane ride above it, balls in
// the playfield bounce off its underside.
export const ARCH = { cx: 300, cy: 296, rIn: 282, guideR: 224 };
export const WALL_L = 18;           // inner face of the left wall
export const WALL_R = 584;          // inner face of the plunger-lane wall
export const DIVIDER_X = 540;       // metal rail between playfield and lane

// Plunger lane: inside the right wall, ball rests on the spring.
export const PLUNGER = {
  cx: 562, restY: 724, laneTop: 250,
  minSpeed: 1150, maxSpeed: 1680, chargeTime: 0.9,
};

// Flippers: long thick bats on pivots pushed FAR apart - 230 units
// between pivots, about 2.4 bat lengths - so the resting tips leave a
// gap of about 1.5 ball diameters centred over the drain. Angles are
// table-space radians for the LEFT bat (0 = pointing at the other
// flipper, positive = tip down); the right bat mirrors.
export const FLIPPERS = {
  len: 94, thick: 16, thickTip: 9,
  rest: 0.32, up: -0.62, swing: 26,
  left: { x: 185, y: 714 },
  right: { x: 415, y: 714 },
};

// The centre post: a small metal peg between the flippers that rises
// after an ERUPTION and stays up for the rest of that ball.
export const CENTER_POST = { x: 300, y: 752, r: 7 };

// The drain: a lava hole at the bottom centre, fully visible between
// the flipper tips. Balls whose centre passes DRAIN_Y are lost; this is
// where the renderer draws the pit.
export const DRAIN = { x: 300, y: 766 };

// The dragon: scenery rears behind the far wall; its MOUTH is the one
// part on the table - a target zone at the top centre of the playfield,
// right where the head's fire lands. Mouth hits score, count toward the
// ERUPTION tier and drain the health bar. Flipper shots reach it up
// the middle, around the centre crater bumper that stands on the axis
// below it: a shot a touch off the axis slips past the bumper's flank,
// and a shot onto the bumper's crown is scattered back into play.
export const MOUTH = { x: 300, y: 120, r: 38 };
// Dragon-mouth hits required for the 1st, 2nd, and 3rd-and-later
// ERUPTION of a game (all three M-A-G discs must also be lit).
export const ERUPTION_TIERS = [3, 5, 8];
// Seconds ERUPTION stays active after firing; a mouth hit inside the
// window awards the JACKPOT.
export const ERUPTION_WINDOW = 15;

// Three large crater pop bumpers in the classic symmetric triangle:
// two crown the upper field and the third stands on the table's axis
// at (300,340), between the crown pair and the plate row. Its crown
// scatters centre shots back into play, and the gaps at its flanks
// are the lanes a flipper shot threads to reach the dragon's mouth.
// The crown pair kick at the standard bumper strength (kick 300,
// restitution 0.35, the collideCircle defaults). The centre crater
// is deliberately CALMER (kick 260, restitution 0.2): it stands in
// the middle of the through-traffic, and at full strength it turned
// into a trampoline - balls rocketed off it into the mouth on one
// bounce and past the flippers on the next, farming the jackpot
// loop while halving ball life. Calmed, it scatters balls back into
// play at speeds a player can react to, and the mouth is fed by
// shots and crown falls instead.
export const BUMPERS = [
  { x: 180, y: 218 },
  { x: 420, y: 218 },
  { x: 300, y: 340, kick: 260, rest: 0.2, calm: true },
];
export const BUMPER_R = 64;

// Rollover discs M, A, G across the top: a ball passing over an unlit
// disc lights it. All three lit is the LIGHT ALL MAGMA mission and one
// half of the ERUPTION requirement. M and G stand RAISED (y 58, not
// level with A): in the projection the crown bumpers' drawn cylinders
// are tall enough to swallow the lower half of a disc sitting at
// y 113 directly above them - only a green sliver and no letter
// showed. Raised to y 58 the whole disc face and letter clear the
// bumper silhouette with margin, and the sensor moves with the
// drawing because both read this one table.
export const DISCS = [
  { x: 174, y: 58, letter: 'M' },
  { x: 300, y: 101, letter: 'A' },
  { x: 426, y: 58, letter: 'G' },
];
export const DISC_R = 34;

// Drop targets L, A, V: standing plates in a row. A solid hit knocks a
// plate flat; all three flat pays a bonus, then the plates reset (after
// PLATE_RESET seconds, or at the next ball).
export const PLATES = [
  { x: 207, y: 462, letter: 'L' },
  { x: 300, y: 462, letter: 'A' },
  { x: 393, y: 462, letter: 'V' },
];
export const PLATE_R = 22;
export const PLATE_RESET = 6;

// The spinner: a vane on a post in the open lane at mid-left. A ball
// passing through the gate spins it; every revolution while it spins
// scores. The lane it guards is the left-mid fall line: balls coming
// off the arch on the left and shots sent up the left side by the
// right flipper both stream past the post.
export const SPINNER = { x: 150, y: 350, gateR: 36 };

// The ball lock: a crater dock in the UPPER RIGHT EDGE LANE, just
// below where the arch's right descent straightens into the wall,
// beside the top of the plunger divider. The old corridor spot sat
// in the middle of the bumper field, and the dock read as a fourth
// crater instead of its own feature. Up here its full circle and
// label stand clear of every bumper (the crown crater is a full
// dock-width away), the G disc, the mouth target and the green
// ramp's ribbon. It also stands INSIDE the orbit's line, not on it:
// balls coming around the arch stream past above it, and the feed
// is what leaves that stream - falls off the arch's right side,
// crown-crater scatter, and hard right-side shots. A ball rolling
// into it is captured and held (drawn in the dock). The second
// capture starts MULTIBALL.
export const LOCK = { x: 495, y: 290, r: 28 };

// Floor lamp inserts (drawing furniture, set into the playfield):
// a row of multiplier inserts across the lower-mid floor, and rows
// of small guide lamps leading up to the two ramp mouths and up the
// flanks toward the dragon. The multiplier inserts are NOT
// decoration: the lit one shows the world's live field multiplier
// (see world.js) - 1 + lit M-A-G discs + 1 when all L-A-V plates
// are down, capped at 5, reset when a ball number ends.
export const MULT_INSERTS = [
  { x: 234, y: 648, level: 2 },
  { x: 278, y: 648, level: 3 },
  { x: 322, y: 648, level: 4 },
  { x: 366, y: 648, level: 5 },
];
export const GUIDE_LAMPS = [
  // up the flanks toward the dragon
  [240, 270], [240, 306], [360, 270], [360, 306],
  // up to the ramp mouths
  [262, 600], [262, 628], [352, 600], [352, 628],
];

// Inlane rollover sensors, sitting on each inlane rail's roll path.
export const INLANES = [
  { x: 152, y: 690, r: 16 },
  { x: 448, y: 690, r: 16 },
];

// Solid posts: the rounded top of the plunger divider. (The lane
// sorting at the inlane rail heads is done by short blade segments,
// not posts - see SEGMENTS.)
export const POSTS = [
  { x: 540, y: 300, r: 5 },    // rounded top of the plunger divider
];

// Wall and rail segments. kind: wall (rock), rail (metal), slingL /
// slingR (the lit kicker faces of the slingshot triangles). a/b are
// endpoints in table units, r is the segment's half-thickness.
//
// The lower table is a real inlane/outlane pair on each side, OPEN
// FROM ABOVE: no diagonal wall crosses the lane area - a ball in the
// lower field can drop straight into either lane, and a ball sliding
// off a slingshot's top edge is sorted by the blade at the head of the
// straight inlane rail (outboard of the drop line, so the sort favours
// the inlane): outside the peg is the outlane (a straight fall to the
// drain), inside it the ball rides the rail down to its flipper.
//
// High on the left wall, well above the lane area, the ORBIT GUIDE
// catches balls that come around the arch hugging the wall - without
// it every orbit ball would waterfall down the outlane - and slides
// them onto the left slingshot's top edge, into the same blade sort.
// The right side needs no guide: its wall stream is the plunger
// divider stream, which the LOCK dock and the right-flank bumper
// already intercept. Every channel is wider than the ball, and every
// floor slopes, so no ball can rest anywhere.
export const SEGMENTS = [
  // side walls
  { a: [WALL_L, 296], b: [WALL_L, 800], r: 4, kind: 'wall' },
  { a: [WALL_R, 296], b: [WALL_R, 800], r: 4, kind: 'wall' },
  // the orbit guide: wall stream in, slingshot top edge out
  { a: [WALL_L, 368], b: [135, 490], r: 4, kind: 'wall' },
  // plunger lane divider (its top is a round post)
  { a: [DIVIDER_X, 300], b: [DIVIDER_X, 742], r: 3, kind: 'rail' },
  // left slingshot: top edge, outer edge, striking face. The outer
  // corner stands HIGHER than the face top, so the top edge slopes
  // down toward the face: a ball landing on it slides into the face
  // and gets kicked at the flippers, instead of being converted by a
  // down-left slope into a flight straight at the outlane. The face's
  // bottom corner stops well above the flipper bat, so a ball sliding
  // down the face drops onto the bat and no pocket forms between them.
  { a: [210, 589], b: [130, 575], r: 4, kind: 'wall' },
  { a: [130, 575], b: [202, 686], r: 4, kind: 'wall' },
  { a: [210, 589], b: [202, 686], r: 5, kind: 'slingL' },
  // right slingshot, mirrored
  { a: [390, 589], b: [470, 575], r: 4, kind: 'wall' },
  { a: [470, 575], b: [398, 686], r: 4, kind: 'wall' },
  { a: [390, 589], b: [398, 686], r: 5, kind: 'slingR' },
  // straight inlane rails, each ending exactly at its flipper pivot,
  // headed by a short sorting blade under the slingshot's outer
  // corner: a ball dropping off the corner lands on the blade's field
  // side and is sorted into the inlane, deterministically - a round
  // peg there let centred balls roll off either way
  { a: [108, 640], b: [100, 667], r: 3, kind: 'rail' },
  { a: [100, 667], b: [185, 714], r: 3, kind: 'rail' },
  { a: [492, 640], b: [500, 667], r: 3, kind: 'rail' },
  { a: [500, 667], b: [415, 714], r: 3, kind: 'rail' },
];

// Two ramps. Each is a ribbon in table space: samples are [x, y, h]
// (h = height above the floor, a drawing lift only). The FIRST sample
// is the entrance mouth on the playfield - exactly the physics capture
// point in RAMPS[i].entry: a ball arriving there moving up fast is
// captured onto the ribbon, rides it at a fixed pace, passes behind
// the dragon at the top end, and is released at `exit` back onto the
// upper playfield. The ride is timed and kinematic - a riding ball is
// always released, it can never be stuck on a ramp.
//
// The mouths sit in the upper-middle of the flipper area, in the shot
// fan: the blue mouth (left) is entered by shots from the RIGHT
// flipper, the green mouth (right) by shots from the LEFT flipper.
// They stand WIDE apart and NARROW (capture radius 24), planted in
// the fans the flippers actually throw: the fan probe's crossing
// data shows a flipper's fan is still on its own half at mouth
// height (the left fan crosses y = 492 at x ~ 259-295, the right at
// x ~ 316-341), so the blue mouth feeds from the LEFT flipper's fan
// and the green from the RIGHT's - the classic crossed feed only
// emerges higher up the table. Each mouth sits off its fan's core
// (blue on the core's inner edge, green pushed out past its tight
// fan), so only a slice of each fan falls inside a capture circle:
// that is what holds each ramp's entry rate to a minority of
// flipper shots instead of half of them. The mouths also stand one
// row above the JACKPOT floor lettering, so neither a mouth nor its
// lamp touches the letters. From each mouth
// the ribbon sweeps outward and up its side of the table and curves
// in behind the dragon, and the ride lets the ball out over the
// OUTER upper field - not over the dragon's mouth, so a ramp ride
// never feeds the mouth target directly.
export const RAMPS = [
  {
    name: 'A', color: 'blue',
    entry: { x: 262, y: 492, r: 24 },
    exit: { x: 170, y: 120, vx: -30, vy: 100 },
    samples: [
      [262, 492, 10], [130, 460, 30], [42, 320, 46],
      [50, 180, 56], [95, 120, 64], [210, 66, 88],
    ],
  },
  {
    name: 'B', color: 'green',
    entry: { x: 352, y: 492, r: 24 },
    exit: { x: 430, y: 120, vx: 30, vy: 100 },
    samples: [
      [352, 492, 10], [470, 460, 30], [558, 320, 46],
      [550, 180, 56], [505, 120, 64], [390, 66, 88],
    ],
  },
];

// ---------------------------------------------------------------- scores
export const SCORES = {
  bumper: 500, sling: 200, inlane: 300, disc: 1000,
  plate: 1500, plateBonus: 10000, spinnerRev: 100,
  mouth: 2000, ramp: 5000, lock: 2500, multiball: 10000,
  eruption: 25000,
};
// The jackpot starts here, grows by JACKPOT_BUILD on every bumper hit
// during normal play, and is paid by a dragon-mouth hit while ERUPTION
// is active; paying it resets it to the base.
export const JACKPOT_BASE = 100000;
export const JACKPOT_BUILD = 5000;

// ---------------------------------------------------------------- physics
export const PHYS = {
  gravity: 1530,
  drag: 0.15,          // a whisper of air resistance: circulation runs
                       // a touch slower and flipper arrivals land softer
  substep: 1 / 360,
  wallRest: 0.32,
  railRest: 0.28,
  maxSpeed: 2500,
  saveSeconds: 12.5,
  comboWindow: 2.5,
  stuckSpeed: 26,      // (kept for reference; the watch uses the range box)
  stuckSeconds: 1.0,   // parked this long and the table frees the ball
};

// ---------------------------------------------------------------- palette
export const COLORS = {
  room: '#0b0705',
  panelBg: '#181009',
  panelEdge: '#3d2513',
  ash: '#f3e9d8',
  muted: '#b49b78',
  lavaCore: '#ffd23e',
  lava: '#ff8a1e',
  lavaDeep: '#f95d1a',
  ember: '#ff5a00',
  metal: '#d4dbe2',
  ivory: '#fff6e6',
  flipperRed: '#d92b12',
};

export const TITLE_FONT = (s) => `900 ${s}px "Arial Black", Arial, sans-serif`;
export const BODY_FONT = (s) => `700 ${s}px Arial, sans-serif`;
