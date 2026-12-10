// KRAKATOA RISING - the rules of the 3D table, with no drawing and no
// browser in it. Everything lives in TABLE coordinates (600 x 780, see
// config.js); the renderer projects those coordinates to the screen, so
// what is drawn is always exactly where the physics has it.
//
// Fixed-substep physics for up to three live balls: gravity, the arch
// and orbit guide, rock walls, metal rails, lit slingshots, crater pop
// bumpers, the M-A-G rollover discs, the L-A-V drop plates, the spinner
// gate, the dragon's mouth, two ramp rides, the LOCK dock and
// multiball, the plunger lane, the ball save, the combo multiplier, the
// building JACKPOT and the ERUPTION.
//
// BALL SAVE (the v8 rule): the save lamp lights for 12.5 seconds after
// every launch, but a rescue is earned at most ONCE per ball number -
// world.saveUsed resets ONLY in startGame() and at the moment ballNum
// increments. serveBall() and the plunger launch never touch it, so a
// ball can never be rescued twice and a game with no flipper input
// always ends.
//
// ERUPTION: dragon-mouth hits (tiered 3, then 5, then 8 per game) drain
// the health bar; when the bar is empty AND all three discs are lit,
// ERUPTION fires - discs and hit counter reset, the bar refills, the
// centre post rises for the rest of the ball, and for 15 seconds a
// mouth hit pays the JACKPOT that bumper hits have been building.
//
// LOCK AND MULTIBALL: a ball rolling into the LOCK dock is captured and
// held. Capturing the last live ball serves a fresh one, so play never
// stalls. The second capture starts MULTIBALL: the two held balls are
// released and one more is served and auto-launched - three balls live
// at once. Drained balls during multiball are simply lost; the ball
// number ends only when the last live ball drains (the one-rescue save
// rule still applies to that last ball). During multiball the dock can
// hold at most one ball toward the next multiball. Once a multiball
// has run on a ball number, the dock stays closed for the rest of that
// number (mbThisNumber) - multiball can never chain inside one ball.
//
// FIELD MULTIPLIER: the multiplier shown by the floor inserts. It
// starts at 1x, rises by 1 for each M-A-G disc lit and by 1 more when
// all three L-A-V plates are down, capped at 5x. It applies to bumper
// and plate points, and it resets to 1x when a ball number ends (a
// drain during multiball that leaves balls in play does not reset it).
//
// An anti-stuck safeguard watches every live ball's range box and frees
// a parked ball, so the game can never deadlock on a shelf. Sound
// requests are queued as short event names on world.events for main.js.

import {
  ARCH, BALL_R, BUMPERS, BUMPER_R, CENTER_POST, DISCS, DISC_R, DIVIDER_X,
  DRAIN_Y, ERUPTION_TIERS, ERUPTION_WINDOW, FLIPPERS, INLANES, JACKPOT_BASE,
  JACKPOT_BUILD, LOCK, MOUTH, PHYS, PLATES, PLATE_R, PLATE_RESET, PLUNGER,
  POSTS, RAMPS, SCORES, SEGMENTS, SPINNER, WALL_L, WALL_R,
} from './config.js';
import { clamp, lerp, mulberry32, TAU } from './random.js';

// ---------------------------------------------------------------- helpers

// Sample a ramp's [x, y, h] waypoints into a polyline with cumulative
// lengths, once. The ride follows this path at a fixed pace.
function buildRampPath(ramp) {
  const pts = [];
  for (let i = 0; i < ramp.samples.length - 1; i++) {
    const [x0, y0, h0] = ramp.samples[i];
    const [x1, y1, h1] = ramp.samples[i + 1];
    const n = 30;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      pts.push({ x: lerp(x0, x1, t), y: lerp(y0, y1, t), h: lerp(h0, h1, t), d: 0 });
    }
  }
  const last = ramp.samples[ramp.samples.length - 1];
  pts.push({ x: last[0], y: last[1], h: last[2], d: 0 });
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    pts[i].d = total;
  }
  return { pts, total };
}

function pathPoint(path, d) {
  const pts = path.pts;
  if (d <= 0) return { ...pts[0], tx: 1, ty: 0 };
  if (d >= path.total) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { ...b, tx: (b.x - a.x) / l, ty: (b.y - a.y) / l };
  }
  let lo = 0, hi = pts.length - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (pts[mid].d <= d) lo = mid; else hi = mid; }
  const a = pts[lo], b = pts[hi];
  const t = (d - a.d) / ((b.d - a.d) || 1);
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return {
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), h: lerp(a.h, b.h, t),
    tx: (b.x - a.x) / l, ty: (b.y - a.y) / l,
  };
}

function newBall(auto = false) {
  return {
    x: PLUNGER.cx, y: PLUNGER.restY, vx: 0, vy: 0,
    live: false, onPlunger: true, auto, autoT: 0,
    ramp: null, h: 0, trail: [],
    stuckT: 0, stuckBox: null,
  };
}

// ---------------------------------------------------------------- factory

export function createWorld(seed = 1) {
  const world = {
    seed,
    rng: mulberry32(seed * 7919 + 13),
    time: 0,
    state: 'ready',           // ready | playing | over
    paused: false,
    attract: false,           // staged start scene only: full attract lighting
    score: 0,
    highScore: 2500000,
    newHigh: false,
    ballNum: 1,
    chain: 0,                 // combo chain of quick scoring hits
    comboTimer: 0,
    mult: 1,                  // field multiplier (floor inserts show it)
    discs: DISCS.map(() => false),
    discCool: DISCS.map(() => 0),
    plates: PLATES.map(() => ({ down: false, timer: 0 })),
    spinner: { angle: 0.6, vel: 0, cool: 0, revAcc: 0 },
    mouthHits: 0,             // dragon-mouth hits since the last ERUPTION
    mouthCool: 0,
    eruptions: 0,             // ERUPTIONS fired this game (drives the tiers)
    eruptionTimer: 0,         // seconds of ERUPTION window left (jackpot live)
    postUp: false,            // centre post raised (rest of the current ball)
    jackpot: JACKPOT_BASE,
    jackpotFlash: 0,
    fireCount: 0,             // BREATHE FIRE events this game (ramps + mouth)
    locksHeld: 0,             // balls currently held in the LOCK dock
    mbThisNumber: false,      // a multiball already ran on this ball number
    multiball: false,
    multiballDone: false,     // mission latch: multiball reached this game
    balls: [newBall()],
    serveQueue: [],
    plunger: { held: false, charge: 0 },
    flippers: {
      left: { angle: FLIPPERS.rest, omega: 0, pressed: false },
      right: { angle: FLIPPERS.rest, omega: 0, pressed: false },
    },
    dragon: { breath: 0, mouthFlash: 0, asleep: false },
    bumperFlash: BUMPERS.map(() => 0),
    bumperRing: BUMPERS.map(() => 0),
    slingFlash: { left: 0, right: 0 },
    inlaneCool: INLANES.map(() => 0),
    saveTimer: 0,
    saveUsed: false,
    message: null,            // { text, t, life } centre-table flash text
    floats: [],               // { x, y, text, t, life, size }
    particles: [],            // { x, y, vx, vy, t, life, size, kind }
    events: [],               // sound event names for main.js
    rampPaths: RAMPS.map(buildRampPath),
    trailClock: 0,
  };
  return world;
}

// Dragon-mouth hits the NEXT eruption demands: 3, then 5, then 8 forever.
export function eruptionRequirement(world) {
  return ERUPTION_TIERS[Math.min(world.eruptions, ERUPTION_TIERS.length - 1)];
}

// The health bar is the tier made visible: each mouth hit drains one
// tier's worth, so the bar empties exactly when the tier is met.
export function healthFrac(world) {
  return clamp(1 - world.mouthHits / eruptionRequirement(world), 0, 1);
}

export function comboMult(world) {
  if (world.chain >= 5) return 3;
  if (world.chain >= 2) return 2;
  return 1;
}

// Raise the field multiplier one step (a disc lit, or the plate set
// completed), never past the 5x insert.
function raiseMult(world) {
  world.mult = Math.min(5, world.mult + 1);
}

// The four missions, live and honest, for the left panel.
export function missions(world) {
  const tier = eruptionRequirement(world);
  const lit = world.discs.filter(Boolean).length;
  const armed = lit >= 3 || world.mouthHits >= tier;
  return [
    {
      name: 'LIGHT ALL MAGMA',
      status: lit >= 3 ? 'DONE' : `${lit} / 3`,
      tone: lit >= 3 ? 'done' : lit > 0 ? 'progress' : 'idle',
    },
    {
      name: 'LOCK 2 BALLS',
      // Held balls are progress toward the NEXT multiball; with none
      // held, a multiball already reached this game reads DONE.
      status: world.locksHeld > 0 ? `${world.locksHeld} / 2` : world.multiballDone ? 'DONE' : '0 / 2',
      tone: world.locksHeld > 0 ? 'progress' : world.multiballDone ? 'done' : 'idle',
    },
    {
      name: 'BREATHE FIRE x3',
      status: world.fireCount >= 3 ? 'DONE' : `${Math.min(world.fireCount, 3)} / 3`,
      tone: world.fireCount >= 3 ? 'done' : world.fireCount > 0 ? 'progress' : 'idle',
    },
    {
      name: 'ERUPTION',
      status: armed ? 'ARMED' : `${world.mouthHits} / ${tier}`,
      tone: armed ? 'armed' : world.mouthHits > 0 ? 'progress' : 'idle',
    },
  ];
}

export function addFloat(world, x, y, text, size = 30, life = 1.3) {
  world.floats.push({ x, y, text, t: 0, life, size });
  if (world.floats.length > 8) world.floats.shift();
}

export function spawnBurst(world, x, y, n, kind = 'lava', power = 260) {
  for (let i = 0; i < n; i++) {
    if (world.particles.length > 420) return;
    const a = world.rng() * TAU;
    const sp = power * (0.3 + world.rng() * 0.9);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      t: 0, life: 0.5 + world.rng() * 0.7,
      size: 2.5 + world.rng() * 4.5, kind,
    });
  }
}

function setMessage(world, text, life = 1.4) {
  world.message = { text, t: 0, life };
}

function addScore(world, base, x, y, floatSize) {
  const mult = comboMult(world);
  const pts = base * mult;
  world.score += pts;
  world.chain += 1;
  world.comboTimer = PHYS.comboWindow;
  if (floatSize) addFloat(world, x, y, `+${pts.toLocaleString('en-US')}`, floatSize);
  return pts;
}

function liveBalls(world) {
  return world.balls.filter((b) => b.live);
}

function plungerBall(world) {
  return world.balls.find((b) => b.onPlunger) || null;
}

// ---------------------------------------------------------------- game flow

// Put a fresh ball on the plunger. NEVER touches saveUsed: the save is
// reset only in startGame() and when ballNum increments (see drainBall).
export function serveBall(world, opts = {}) {
  if (plungerBall(world)) {
    world.serveQueue.push(opts);
    return;
  }
  world.balls.push(newBall(!!opts.auto));
  world.plunger.charge = 0;
}

export function startGame(world) {
  world.score = 0;
  world.ballNum = 1;
  world.chain = 0;
  world.comboTimer = 0;
  world.mult = 1;
  world.discs = DISCS.map(() => false);
  world.plates = PLATES.map(() => ({ down: false, timer: 0 }));
  world.spinner.vel = 0;
  world.mouthHits = 0;
  world.eruptions = 0;
  world.eruptionTimer = 0;
  world.postUp = false;
  world.jackpot = JACKPOT_BASE;
  world.jackpotFlash = 0;
  world.fireCount = 0;
  world.locksHeld = 0;
  world.multiball = false;
  world.mbThisNumber = false;
  world.multiballDone = false;
  world.newHigh = false;
  world.saveTimer = 0;
  world.saveUsed = false;    // reset point 1 of 2: a new game
  world.dragon.asleep = false;
  world.dragon.breath = 0;
  world.state = 'playing';
  world.paused = false;
  world.floats.length = 0;
  world.particles.length = 0;
  world.message = null;
  world.balls = [];
  world.serveQueue = [];
  serveBall(world);
  world.events.push('start');
}

function gameOver(world) {
  world.state = 'over';
  world.multiball = false;
  world.dragon.asleep = true;
  world.dragon.breath = 0;
  if (world.score > world.highScore) {
    world.highScore = world.score;
    world.newHigh = true;
  }
  // A ball rests on the plunger behind the PLAY AGAIN panel.
  world.balls = [newBall()];
  world.events.push('gameover');
}

// A ball has drained. During multiball the ball is simply lost; the
// ball number ends only when the LAST live ball drains, and that last
// ball still gets the one-per-number save rescue.
function drainBall(world, ball) {
  world.balls = world.balls.filter((b) => b !== ball);
  const live = liveBalls(world);
  if (live.length > 0) {
    if (world.multiball && live.length === 1) world.multiball = false;
    world.events.push('drain');
    return;
  }
  if (plungerBall(world) || world.serveQueue.length > 0) {
    // More balls are already coming (a multiball serve is waiting).
    if (world.multiball) world.multiball = false;
    world.events.push('drain');
    return;
  }
  // The last live ball is gone: the save gets its one say.
  if (world.saveTimer > 0 && !world.saveUsed) {
    world.saveUsed = true;
    world.saveTimer = 0;
    setMessage(world, 'BALL SAVED', 1.3);
    world.events.push('save');
    serveBall(world);
    return;
  }
  world.events.push('drain');
  if (world.multiball) world.multiball = false;
  if (world.ballNum >= 3) {
    gameOver(world);
  } else {
    world.ballNum += 1;
    world.saveUsed = false;  // reset point 2 of 2: a new ball number
    world.mbThisNumber = false; // the dock reopens on a new ball number
    world.saveTimer = 0;
    world.mult = 1;          // the field multiplier dies with the ball
    world.postUp = false;    // the centre post drops with each new ball
    for (const p of world.plates) { p.down = false; p.timer = 0; }
    serveBall(world);
  }
}

// A ball rolled into the LOCK dock: captured and held.
function captureBall(world, ball) {
  world.balls = world.balls.filter((b) => b !== ball);
  world.locksHeld += 1;
  addScore(world, SCORES.lock, LOCK.x - 40, LOCK.y - 40, 30);
  spawnBurst(world, LOCK.x, LOCK.y, 12, 'spark', 240);
  world.events.push('lock');
  if (world.locksHeld >= 2 && !world.multiball) {
    startMultiball(world);
    return;
  }
  const live = liveBalls(world);
  if (live.length === 0 && !plungerBall(world)) {
    // The lock stole the last live ball: serve a fresh one so play
    // continues on the same ball number. A finished multiball is over.
    if (world.multiball) world.multiball = false;
    serveBall(world);
  } else if (world.multiball && live.length === 1 && !plungerBall(world)) {
    // The capture left one live ball and no ball waiting on the
    // plunger: the multiball is over. (While a served ball still
    // waits to launch, the multiball is NOT over - ending it here
    // would re-open the dock at one held ball, and a second capture
    // would then start a phantom second multiball on top of the
    // balls still in play.)
    world.multiball = false;
  }
}

function startMultiball(world) {
  world.multiball = true;
  world.mbThisNumber = true; // one multiball per ball number, never chained
  world.multiballDone = true;
  world.locksHeld = 0;
  world.score += SCORES.multiball;
  setMessage(world, 'MULTIBALL!', 1.6);
  addFloat(world, LOCK.x - 60, LOCK.y - 70, `+${SCORES.multiball.toLocaleString('en-US')}`, 34);
  world.events.push('multiball');
  // The two held balls spill out of the dock back onto the playfield,
  // down-left of it and WELL clear of its own capture circle, poured
  // into the upper-right field: they fall past the crown crater's
  // right flank, which scatters them into open play.
  const a = newBall();
  a.onPlunger = false; a.live = true;
  a.x = LOCK.x - 54; a.y = LOCK.y + 34; a.vx = -170; a.vy = 50;
  const b = newBall();
  b.onPlunger = false; b.live = true;
  b.x = LOCK.x - 24; b.y = LOCK.y + 62; b.vx = -70; b.vy = 90;
  world.balls.push(a, b);
  // And one more is served, auto-launched so the player can keep
  // flipping: three balls live at once.
  serveBall(world, { auto: true });
}

function erupt(world) {
  world.score += SCORES.eruption;
  world.mouthHits = 0;
  world.eruptions += 1;
  world.discs = DISCS.map(() => false);
  world.postUp = true;       // the centre post rises for the rest of the ball
  world.eruptionTimer = ERUPTION_WINDOW;
  world.dragon.breath = 1.7;
  world.dragon.mouthFlash = 1;
  spawnBurst(world, MOUTH.x, MOUTH.y + 10, 70, 'lava', 380);
  spawnBurst(world, MOUTH.x, MOUTH.y + 10, 26, 'spark', 520);
  addFloat(world, MOUTH.x, MOUTH.y + 120, `+${SCORES.eruption.toLocaleString('en-US')}`, 40, 1.7);
  setMessage(world, 'ERUPTION!', 1.7);
  world.events.push('eruption');
}

// An ERUPTION fires only when BOTH halves of the bargain are met: the
// health bar empty (the tier's mouth hits banked) and every disc lit.
function maybeErupt(world) {
  if (world.discs.every(Boolean) && world.mouthHits >= eruptionRequirement(world)) {
    erupt(world);
  }
}

function awardJackpot(world, x, y) {
  const pts = world.jackpot;
  world.score += pts;
  world.jackpot = JACKPOT_BASE;
  world.jackpotFlash = 1.6;
  addFloat(world, x, y + 90, `JACKPOT +${pts.toLocaleString('en-US')}`, 42, 1.8);
  setMessage(world, 'JACKPOT!', 1.6);
  world.events.push('jackpot');
}

// ------------------------------------------------------- anti-stuck rescue

// Free a parked ball by lifting it clear of wherever it was caught and
// dropping it just above one of the flipper bats, alternating sides.
// The drop line touches nothing that scores on the way down - no
// plate, bumper, ramp mouth or dragon mouth - so a rescue can never
// farm points: the ball lands on its bat and is either played away or
// rolls off the tip and drains, exactly as a live ball should.
function rescueBall(world, ball) {
  // The drop point matters twice over. It must score nothing on its
  // own line - no ramp mouth, no dragon mouth, no bumper or plate
  // within reach - so a plunger-only game cannot farm through
  // rescues (a high drop into the bumper cluster paid out thousands
  // per rescue). And it must not dribble: the first tuning drop sat
  // just above a flipper and rolled the ball dead-centre into the
  // drain gap at walking pace. From here - below the centre crater,
  // between the plates, above a ramp mouth the falling ball cannot
  // enter - the ball drops the length of the lower field and
  // reaches the flippers at honest speed on one side or the other.
  const dir = world.rng() < 0.5 ? -1 : 1;
  ball.x = 300 + dir * 47;
  ball.y = 430;
  ball.vx = -dir * 40;
  ball.vy = 60;
  ball.trail.length = 0;
  ball.stuckT = 0;
  ball.stuckBox = null;
}

// Watch one ball for parking. A ball counts as parked when the RANGE of
// its positions stays within 120 units on both axes for
// PHYS.stuckSeconds while in play and off the plunger and off a ramp.
// A held flipper only PAUSES the watch: a ball trapped beside a flipper
// base must not have the evidence wiped by every flipper tap.
function freeStuckBall(world, ball, inp, dt) {
  if (!ball.live || ball.onPlunger || ball.ramp) {
    ball.stuckT = 0;
    ball.stuckBox = null;
    return;
  }
  if (inp.left || inp.right) return;
  const box = ball.stuckBox;
  if (!box) {
    ball.stuckBox = { minX: ball.x, maxX: ball.x, minY: ball.y, maxY: ball.y };
    ball.stuckT = 0;
    return;
  }
  box.minX = Math.min(box.minX, ball.x);
  box.maxX = Math.max(box.maxX, ball.x);
  box.minY = Math.min(box.minY, ball.y);
  box.maxY = Math.max(box.maxY, ball.y);
  if (box.maxX - box.minX > 120 || box.maxY - box.minY > 120) {
    ball.stuckBox = { minX: ball.x, maxX: ball.x, minY: ball.y, maxY: ball.y };
    ball.stuckT = 0;
    return;
  }
  ball.stuckT += dt;
  if (ball.stuckT < PHYS.stuckSeconds) return;
  rescueBall(world, ball);
}

// ---------------------------------------------------------------- physics

function collideSegment(ball, s) {
  const ax = s.a[0], ay = s.a[1];
  const dx = s.b[0] - ax, dy = s.b[1] - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((ball.x - ax) * dx + (ball.y - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  const px = ax + dx * t, py = ay + dy * t;
  let nx = ball.x - px, ny = ball.y - py;
  const dist = Math.hypot(nx, ny);
  const minDist = BALL_R + s.r;
  if (dist >= minDist || dist === 0) return null;
  nx /= dist; ny /= dist;
  ball.x = px + nx * minDist;
  ball.y = py + ny * minDist;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const rest = s.kind === 'rail' ? PHYS.railRest : PHYS.wallRest;
    ball.vx -= (1 + rest) * vn * nx;
    ball.vy -= (1 + rest) * vn * ny;
  }
  return { nx, ny, kind: s.kind };
}

function collideCircle(ball, cx, cy, r, kick, rest = 0.35) {
  let nx = ball.x - cx, ny = ball.y - cy;
  const dist = Math.hypot(nx, ny);
  const minDist = BALL_R + r;
  if (dist >= minDist || dist === 0) return false;
  nx /= dist; ny /= dist;
  ball.x = cx + nx * minDist;
  ball.y = cy + ny * minDist;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + rest) * vn * nx;
    ball.vy -= (1 + rest) * vn * ny;
  }
  if (kick) {
    ball.vx += nx * kick;
    ball.vy += ny * kick;
  }
  return true;
}

function collideFlipper(world, ball, side) {
  const f = world.flippers[side];
  const p = side === 'left' ? FLIPPERS.left : FLIPPERS.right;
  const sign = side === 'left' ? 1 : -1;
  const cos = Math.cos(f.angle), sin = Math.sin(f.angle);
  const tipX = p.x + cos * FLIPPERS.len * sign;
  const tipY = p.y + sin * FLIPPERS.len;
  const midX = p.x + cos * FLIPPERS.len * 0.55 * sign;
  const midY = p.y + sin * FLIPPERS.len * 0.55;
  // The bat tapers, like the drawing: a thick base segment and a thin
  // tip segment. The thin tip is what saves the drain gap - a ball
  // dropping dead-centre cannot bridge both tips and saddle there,
  // because the two tip caps are too small to hold it; it falls through
  // into the drain as it should.
  const base = { a: [p.x, p.y], b: [midX, midY], r: FLIPPERS.thick, kind: 'flipper' };
  const tip = { a: [midX, midY], b: [tipX, tipY], r: FLIPPERS.thickTip, kind: 'flipper' };
  const hit = collideSegment(ball, base) || collideSegment(ball, tip);
  if (!hit) return;
  const omega = f.omega * sign; // world-space angular velocity
  if (Math.abs(omega) > 0.6) {
    const rx = ball.x - p.x, ry = ball.y - p.y;
    const svx = -omega * ry, svy = omega * rx;
    const vn = ball.vx * hit.nx + ball.vy * hit.ny;
    if (vn < svx * hit.nx + svy * hit.ny + 40) {
      ball.vx += hit.nx * 60 + svx * 0.85;
      ball.vy += hit.ny * 60 + svy * 0.85;
      const sp = Math.hypot(ball.vx, ball.vy);
      const minSp = 620;
      if (sp < minSp) {
        const push = Math.atan2(hit.ny, hit.nx);
        ball.vx = Math.cos(push) * minSp;
        ball.vy = Math.sin(push) * minSp - 120;
      }
      world.events.push('flip');
    }
  }
}

// Step one ball. Returns 'gone' when the ball left play this step
// (drained or captured) so the caller stops stepping it.
function stepBall(world, ball, dt) {
  // Riding a ramp: follow the sampled path, no gravity or collisions.
  // The ride is timed, so the ball is always released at the exit.
  if (ball.ramp) {
    const r = ball.ramp;
    r.d += r.speed * dt;
    const path = world.rampPaths[r.index];
    if (r.d >= path.total) {
      const ramp = RAMPS[r.index];
      ball.x = ramp.exit.x; ball.y = ramp.exit.y;
      ball.vx = ramp.exit.vx; ball.vy = ramp.exit.vy;
      ball.ramp = null;
      ball.h = 0;
      addScore(world, SCORES.ramp, ramp.exit.x - 40, ramp.exit.y + 60, 34);
      world.fireCount += 1;   // a completed ride is a BREATHE FIRE event
      world.dragon.breath = Math.max(world.dragon.breath, 1.1);
      world.events.push('ramp');
    } else {
      const pt = pathPoint(path, r.d);
      ball.x = pt.x; ball.y = pt.y; ball.h = pt.h;
      ball.vx = pt.tx * r.speed; ball.vy = pt.ty * r.speed;
    }
    return '';
  }

  // Where the ball started this step: the divider crossing clamp at
  // the end of the step compares against this (see below).
  const px = ball.x, py = ball.y;

  ball.vy += PHYS.gravity * dt;
  if (PHYS.drag) {
    const k = Math.max(0, 1 - PHYS.drag * dt);
    ball.vx *= k;
    ball.vy *= k;
  }
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > PHYS.maxSpeed) {
    ball.vx *= PHYS.maxSpeed / sp;
    ball.vy *= PHYS.maxSpeed / sp;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // The arch: a circular constraint while the ball is in the top region.
  if (ball.y < ARCH.cy) {
    const dx = ball.x - ARCH.cx, dy = ball.y - ARCH.cy;
    const dist = Math.hypot(dx, dy);
    const maxD = ARCH.rIn - BALL_R;
    if (dist > maxD) {
      const nx = dx / dist, ny = dy / dist;
      ball.x = ARCH.cx + nx * maxD;
      ball.y = ARCH.cy + ny * maxD;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn > 0) {
        ball.vx -= (1 + PHYS.wallRest) * vn * nx;
        ball.vy -= (1 + PHYS.wallRest) * vn * ny;
      }
    }
    // The orbit guide rail: a one-sided arc under the orbit lane.
    const gd = Math.hypot(dx, dy);
    const ang = Math.atan2(-dy, dx); // math convention, y up
    if (ang > 0.26 && ang < Math.PI - 0.26) {
      const band = ARCH.guideR;
      if (Math.abs(gd - band) < BALL_R + 3 && gd > 120) {
        const nx = dx / gd, ny = dy / gd;
        const side = gd > band ? 1 : -1;
        const target = band + side * (BALL_R + 3);
        ball.x = ARCH.cx + nx * target;
        ball.y = ARCH.cy + ny * target;
        const vn = ball.vx * nx + ball.vy * ny;
        if ((side > 0 && vn < 0) || (side < 0 && vn > 0)) {
          ball.vx -= (1 + PHYS.railRest) * vn * nx;
          ball.vy -= (1 + PHYS.railRest) * vn * ny;
        }
        // The rail is frictionless by design. A crown friction
        // bleed was tried during the tuning pass (slowing orbit
        // balls where the spinner's gate posts used to knock them
        // off the crown): it starved the whole upper field - orbit
        // returns hugged the far wall into the outlane and the
        // shot sweep's feature rates collapsed - so the orbit runs
        // clean and the posts' old braking job is left undone.
      }
    }
  }

  // Straight side walls below the arch.
  if (ball.x < WALL_L + BALL_R && ball.y >= ARCH.cy - 4) {
    ball.x = WALL_L + BALL_R;
    if (ball.vx < 0) ball.vx = -ball.vx * PHYS.wallRest;
  }
  if (ball.x > WALL_R - BALL_R) {
    ball.x = WALL_R - BALL_R;
    if (ball.vx > 0) ball.vx = -ball.vx * PHYS.wallRest;
  }

  // Segments (walls, rails, slingshot bodies and faces).
  for (const s of SEGMENTS) {
    const hit = collideSegment(ball, s);
    if (hit && (s.kind === 'slingL' || s.kind === 'slingR')) {
      const side = s.kind === 'slingL' ? 'left' : 'right';
      // One kick per contact, gated by the flash timer, and only for a
      // ball on the face's striking side: a ball sliding down the
      // slingshot's outer edge must drop onto the sorting blade, not be
      // blasted back into play.
      if (world.slingFlash[side] <= 0 && hit.ny > 0.15) {
        const dir = side === 'left' ? 1 : -1;
        ball.vx += dir * 120 + (world.rng() - 0.5) * 60;
        ball.vy += 60 + (world.rng() - 0.5) * 40;
        addScore(world, SCORES.sling, ball.x, ball.y - 26, 0);
        world.events.push('sling');
        world.slingFlash[side] = 0.22;
      }
    }
  }

  // Posts.
  for (const p of POSTS) collideCircle(ball, p.x, p.y, p.r, 0);

  // The centre post. An ERUPTION latches it up for the rest of the
  // ball (world.postUp); it also stands guard while the ball-save
  // lamp is lit, so a fresh ball's first seconds are not lost straight
  // down the middle before the save would even be spent.
  if (world.postUp || (world.saveTimer > 0 && !world.saveUsed)) {
    collideCircle(ball, CENTER_POST.x, CENTER_POST.y, CENTER_POST.r, 55);
  }

  // Pop bumpers: a wide, scattering kick whose downward part is damped,
  // never amplified toward the drain. Each hit also builds the jackpot
  // during normal play.
  for (let i = 0; i < BUMPERS.length; i++) {
    const bp = BUMPERS[i];
    if (collideCircle(ball, bp.x, bp.y, BUMPER_R, bp.kick ?? 300, bp.rest ?? 0.35)) {
      const ny = (ball.y - bp.y) / (BALL_R + BUMPER_R);
      if (ball.vy > 0) ball.vy *= 0.62;
      if (ny > 0.25) ball.vy -= 25;
      // The calmed centre crater also sheds most of a low hit's
      // sideways speed: balls leaving its underside drop toward one
      // flipper instead of knifing across both flipper zones at
      // slingshot height, which was this table's biggest drain
      // pattern once the crater took the middle of the field.
      if (bp.calm && ny > 0.25) ball.vx *= 0.55;
      ball.vx += (world.rng() - 0.5) * 70;
      if (world.bumperFlash[i] <= 0.05) {
        addScore(world, SCORES.bumper * world.mult, bp.x, bp.y - BUMPER_R - 14, 0);
        if (world.eruptionTimer <= 0) world.jackpot += JACKPOT_BUILD;
        spawnBurst(world, ball.x, ball.y, 10, 'lava', 240);
        world.events.push('bumper');
      }
      world.bumperFlash[i] = 0.28;
      world.bumperRing[i] = 0.28;
    }
  }

  // The dragon's mouth: the boss target.
  if (world.mouthCool <= 0 &&
      collideCircle(ball, MOUTH.x, MOUTH.y, MOUTH.r, 300)) {
    world.mouthCool = 0.35;
    // A small lateral shove away from the centre column. It used to
    // be a hard 150 to stop a dead-centre ball settling into a
    // mouth-and-centre-bumper trampoline, but the calmed centre
    // crater (kick 230, restitution 0.12) cannot trampoline a ball
    // back up to the mouth at all. At 70 the rebound stays near the
    // axis and drops back into the middle of the field.
    ball.vx += (ball.x < MOUTH.x ? -1 : 1) * 70 + (world.rng() - 0.5) * 80;
    addScore(world, SCORES.mouth, MOUTH.x, MOUTH.y + 66, 30);
    world.dragon.mouthFlash = 0.5;
    world.dragon.breath = Math.max(world.dragon.breath, 0.8);
    world.mouthHits += 1;
    world.fireCount += 1;     // a mouth hit is a BREATHE FIRE event
    spawnBurst(world, MOUTH.x, MOUTH.y + 16, 16, 'spark', 320);
    world.events.push('dragon');
    if (world.eruptionTimer > 0) awardJackpot(world, MOUTH.x, MOUTH.y);
    maybeErupt(world);
  }

  // Rollover discs: a ball passing over an unlit disc lights it.
  for (let i = 0; i < DISCS.length; i++) {
    const d = DISCS[i];
    const dist = Math.hypot(ball.x - d.x, ball.y - d.y);
    if (dist < DISC_R + BALL_R - 2 && world.discCool[i] <= 0) {
      world.discCool[i] = 0.6;
      if (!world.discs[i]) {
        world.discs[i] = true;
        raiseMult(world);   // each lit disc feeds the field multiplier
        addScore(world, SCORES.disc, d.x, d.y - 34, 0);
        world.events.push('stone');
        maybeErupt(world);
      }
    }
  }

  // Ramp entries: capture a fast, upward-moving ball at a mouth. The
  // test runs BEFORE the drop plates on purpose: each mouth is a hole
  // in the floor standing in the lower crescent of its plate's
  // collision shell, and a ball rising from the flippers reaches the
  // hole before the plate behind it - so the capture is tested first,
  // exactly as the ball meets the two. (A ball arriving from any
  // other direction is inside the plate's shell only after crossing
  // the capture circle's lower approach, and a ball resting in the
  // shell is the plate's business, not the ramp's.)
  if (ball.vy < -60) {
    for (let i = 0; i < RAMPS.length; i++) {
      const e = RAMPS[i].entry;
      const d = Math.hypot(ball.x - e.x, ball.y - e.y);
      if (d < e.r) {
        // The ride glides the ribbon at a clamped pace, slower than
        // the ball's entry speed: the sweep of the ramp is the
        // table's showcase moment, and the ride's duration is part
        // of the table's rhythm (a ride is time the ball is safely
        // in hand, which the ball-life balance leans on now that
        // the mouths are small and rides are earned, not vacuumed).
        const speed = clamp(Math.hypot(ball.vx, ball.vy), 380, 560);
        ball.ramp = { index: i, d: 0, speed };
        ball.h = RAMPS[i].samples[0][2];
        world.events.push('rampstart');
        return '';
      }
    }
  }

  // Drop plates: a solid hit knocks the plate flat.
  for (let i = 0; i < PLATES.length; i++) {
    const p = PLATES[i];
    const st = world.plates[i];
    if (st.down) continue;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (collideCircle(ball, p.x, p.y, PLATE_R, 60)) {
      if (speed > 240) {
        st.down = true;
        st.timer = PLATE_RESET;
        addScore(world, SCORES.plate * world.mult, p.x, p.y - 40, 28);
        spawnBurst(world, p.x, p.y, 10, 'spark', 220);
        world.events.push('target');
        if (world.plates.every((q) => q.down)) {
          raiseMult(world);   // the completed set feeds the multiplier
          world.score += SCORES.plateBonus;
          addFloat(world, 300, 420, `BONUS +${SCORES.plateBonus.toLocaleString('en-US')}`, 34, 1.5);
          setMessage(world, 'TARGET BONUS!', 1.4);
        }
      }
    }
  }

  // The spinner gate: passing through spins the vane; the score comes
  // from the revolutions it makes while it spins (see updateWorld).
  {
    const dist = Math.hypot(ball.x - SPINNER.x, ball.y - SPINNER.y);
    if (dist < SPINNER.gateR + 10 && world.spinner.cool <= 0) {
      world.spinner.cool = 0.4;
      world.spinner.vel += clamp(sp * 0.022, 5, 17);
      world.events.push('spinner');
    }
  }

  // Inlane rollovers.
  for (let i = 0; i < INLANES.length; i++) {
    const s = INLANES[i];
    const d = Math.hypot(ball.x - s.x, ball.y - s.y);
    if (d < s.r + BALL_R - 4 && world.inlaneCool[i] <= 0) {
      world.inlaneCool[i] = 0.8;
      addScore(world, SCORES.inlane, s.x, s.y - 30, 0);
      world.events.push('inlane');
    }
  }

  // The LOCK dock: a ball rolling into the crater is captured. The
  // dock is open only in single-ball play, and only until a multiball
  // has run on the current ball number: while a multiball runs it
  // holds nothing toward the next one, and once one has run the dock
  // stays closed for the rest of that number. (Banking a lock during
  // multiball made the next multiball cost a single capture, and a
  // strong player looped multiball into multiball without the ball
  // count ever advancing - the owner's rate target is about one to
  // two multiballs per game.) The capture reach (LOCK.r + 24) is
  // wider than the drawn crater's rim (LOCK.r + 12): a ball is
  // captured while its edge is still visibly inside the crater, never
  // from outside the drawing.
  {
    const dist = Math.hypot(ball.x - LOCK.x, ball.y - LOCK.y);
    const dockOpen = !world.multiball && world.locksHeld < 2 && !world.mbThisNumber;
    if (dist < LOCK.r + 24 && dockOpen) {
      captureBall(world, ball);
      return 'gone';
    }
  }

  // Flippers.
  collideFlipper(world, ball, 'left');
  collideFlipper(world, ball, 'right');

  // The divider crossing clamp. Colliders near the plunger divider
  // (the LOCK dock's rim, the right slingshot's kicks, the divider
  // post) can shove a field ball across the divider line - and a
  // two-sided segment cannot tell which side a ball belongs on, so
  // the ball would end up trapped in the lane. The clamp compares
  // where the ball STARTED this step with where the collisions left
  // it: below the divider's top end (the one place a ball may
  // legitimately cross), a ball that began the step on the field
  // side is held on the field side, and a ball that began in the
  // lane is held in the lane.
  if (!ball.onPlunger && !ball.ramp && py >= 300) {
    const fieldMax = DIVIDER_X - BALL_R - 3;
    const laneMin = DIVIDER_X + BALL_R + 3;
    if (px <= fieldMax && ball.x > fieldMax) {
      ball.x = fieldMax;
      if (ball.vx > 0) ball.vx = -ball.vx * PHYS.wallRest;
    } else if (px >= laneMin && ball.x < laneMin) {
      ball.x = laneMin;
      if (ball.vx < 0) ball.vx = -ball.vx * PHYS.wallRest;
    }
  }

  // The plunger lane catch: a weak launch falls back and re-seats.
  if (!ball.onPlunger && ball.x > DIVIDER_X + 6 && ball.y > 690) {
    if (ball.y >= PLUNGER.restY - 2 && ball.vy > 0) {
      ball.y = PLUNGER.restY;
      if (Math.hypot(ball.vx, ball.vy) < 340) {
        ball.live = false;
        ball.onPlunger = true;
        ball.auto = false;
        ball.x = PLUNGER.cx;
        ball.vx = 0; ball.vy = 0;
        return '';
      }
      ball.vy = -Math.abs(ball.vy) * 0.3;
    }
  }

  // Drain (the plunger lane is excluded; its catch above handles it).
  if ((ball.y - BALL_R > DRAIN_Y || ball.y > 830 || ball.x < -20 || ball.x > 620) &&
      ball.x < DIVIDER_X) {
    drainBall(world, ball);
    return 'gone';
  }
  return '';
}

// Equal-mass elastic collisions between live balls: multiball balls
// bounce off each other instead of ghosting through.
function collideBallPairs(world) {
  const live = liveBalls(world).filter((b) => !b.ramp);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      let nx = b.x - a.x, ny = b.y - a.y;
      const dist = Math.hypot(nx, ny);
      const minDist = BALL_R * 2;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist; ny /= dist;
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rvn < 0) {
        a.vx += rvn * nx; a.vy += rvn * ny;
        b.vx -= rvn * nx; b.vy -= rvn * ny;
      }
    }
  }
}

function launchBall(world, ball, charge) {
  const speed = lerp(PLUNGER.minSpeed, PLUNGER.maxSpeed, charge);
  ball.live = true;
  ball.onPlunger = false;
  ball.auto = false;
  ball.x = PLUNGER.cx;
  ball.y = PLUNGER.restY - 6;
  ball.vx = 0;
  ball.vy = -speed;
  ball.trail.length = 0;
  world.plunger.charge = 0;
  // Every launch lights the save lamp for its window. It NEVER resets
  // saveUsed - that is the whole of the v8 ball-save rule.
  world.saveTimer = PHYS.saveSeconds;
  world.events.push('launch');
}

// ---------------------------------------------------------------- update

export function updateWorld(world, inp, dt) {
  world.time += dt;

  // One-shot commands.
  if (inp.newGame) startGame(world);
  if (inp.confirm && world.state !== 'playing') startGame(world);
  if (inp.pause && world.state === 'playing') world.paused = !world.paused;
  if (world.paused) return;

  // Decay timers.
  const decay = (v) => Math.max(0, v - dt);
  world.comboTimer = decay(world.comboTimer);
  if (world.comboTimer <= 0) world.chain = 0;
  world.saveTimer = decay(world.saveTimer);
  world.mouthCool = decay(world.mouthCool);
  world.eruptionTimer = decay(world.eruptionTimer);
  world.jackpotFlash = decay(world.jackpotFlash);
  world.dragon.breath = decay(world.dragon.breath);
  world.dragon.mouthFlash = decay(world.dragon.mouthFlash);
  world.slingFlash.left = decay(world.slingFlash.left);
  world.slingFlash.right = decay(world.slingFlash.right);
  for (let i = 0; i < BUMPERS.length; i++) {
    world.bumperFlash[i] = decay(world.bumperFlash[i]);
    world.bumperRing[i] = decay(world.bumperRing[i]);
  }
  for (let i = 0; i < DISCS.length; i++) world.discCool[i] = decay(world.discCool[i]);
  for (let i = 0; i < INLANES.length; i++) world.inlaneCool[i] = decay(world.inlaneCool[i]);
  for (const p of world.plates) {
    if (p.down) {
      p.timer -= dt;
      if (p.timer <= 0) { p.down = false; p.timer = 0; }
    }
  }
  // The spinner: it spins down over a few seconds, and every full
  // revolution it makes while spinning pays its score.
  {
    const s = world.spinner;
    s.cool = decay(s.cool);
    if (Math.abs(s.vel) > 0.01) {
      s.angle += s.vel * dt;
      s.revAcc += Math.abs(s.vel) * dt;
      while (s.revAcc >= TAU) {
        s.revAcc -= TAU;
        world.score += SCORES.spinnerRev;
        world.chain += 1;
        world.comboTimer = PHYS.comboWindow;
      }
      s.vel *= Math.exp(-1.1 * dt);
      if (Math.abs(s.vel) < 0.05) s.vel = 0;
    }
  }
  if (world.message) {
    world.message.t += dt;
    if (world.message.t > world.message.life) world.message = null;
  }
  for (let i = world.floats.length - 1; i >= 0; i--) {
    const f = world.floats[i];
    f.t += dt;
    if (f.t > f.life) world.floats.splice(i, 1);
  }
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.t += dt;
    if (p.t > p.life) { world.particles.splice(i, 1); continue; }
    p.vy += (p.kind === 'ember' ? -46 : 300) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  if (world.state !== 'playing') return;

  // Queued serves (a multiball serve that found the plunger busy).
  if (!plungerBall(world) && world.serveQueue.length > 0) {
    serveBall(world, world.serveQueue.shift());
  }

  // Flippers chase their targets.
  for (const side of ['left', 'right']) {
    const f = world.flippers[side];
    f.pressed = side === 'left' ? !!inp.left : !!inp.right;
    const target = f.pressed ? FLIPPERS.up : FLIPPERS.rest;
    const prev = f.angle;
    const maxStep = FLIPPERS.swing * dt;
    f.angle += clamp(target - f.angle, -maxStep, maxStep);
    f.omega = dt > 0 ? (f.angle - prev) / dt : 0;
  }

  // Plunger: hold to charge, release to launch. A ball served for
  // multiball charges and launches itself.
  const pb = plungerBall(world);
  if (pb) {
    if (pb.auto) {
      pb.autoT += dt;
      world.plunger.charge = Math.min(1, pb.autoT / 0.45);
      if (pb.autoT >= 0.6) launchBall(world, pb, 0.85);
    } else if (inp.plunger) {
      world.plunger.charge = Math.min(1, world.plunger.charge + dt / PLUNGER.chargeTime);
    } else if (world.plunger.held) {
      launchBall(world, pb, world.plunger.charge);
    }
    if (pb.onPlunger) {
      pb.x = PLUNGER.cx;
      pb.y = PLUNGER.restY + world.plunger.charge * 15;
    }
  }
  world.plunger.held = !!inp.plunger && !!pb && !pb.auto;

  // Ambient embers drifting up off the lava.
  if (world.rng() < dt * 7) {
    world.particles.push({
      x: 40 + world.rng() * 520, y: 660 + world.rng() * 90,
      vx: (world.rng() - 0.5) * 16, vy: -24 - world.rng() * 30,
      t: 0, life: 2.2 + world.rng() * 2, size: 1.6 + world.rng() * 2.2, kind: 'ember',
    });
  }

  // Physics in fixed substeps.
  let remaining = dt;
  while (remaining > 0) {
    const step = Math.min(PHYS.substep, remaining);
    for (const ball of [...world.balls]) {
      if (ball.live) stepBall(world, ball, step);
    }
    collideBallPairs(world);
    remaining -= step;
    if (world.state !== 'playing') break;
  }

  // Trails and the anti-stuck safeguard, once per frame.
  world.trailClock += dt;
  if (world.trailClock >= 1 / 90) {
    world.trailClock = 0;
    for (const ball of world.balls) {
      if (!ball.live) continue;
      ball.trail.unshift({ x: ball.x, y: ball.y });
      if (ball.trail.length > 26) ball.trail.pop();
    }
  }
  if (world.state === 'playing') {
    for (const ball of [...world.balls]) freeStuckBall(world, ball, inp, dt);
  }
}
