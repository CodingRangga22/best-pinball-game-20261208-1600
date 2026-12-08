// KRAKATOA RISING - the rules of the table, with no drawing and no browser in
// it. Fixed-timestep physics: gravity, rock walls, the top arch, crater
// bumpers, slingshots, the dragon target, MAGMA rollover stones, lava river
// ramps, the plunger and launch lane, ball save, the combo multiplier and the
// ERUPTION jackpot. Sound requests are queued as short event names on
// state.events for main.js to voice.

import {
  ARCH, BALL_HOME, BALL_R, BALL_SAVE_SECONDS, BUMPERS, COMBO_WINDOW, CRATER,
  DRAGON_CHARGE_MAX, DRAGON_CHEST, DRAGON_HEAD, FIELD, FLIPPER, GRAVITY,
  HOUSE_HIGH_SCORE, MAX_SPEED, POSTS, RAMPS, RAMP_RIDE_SECONDS, SCORE,
  SLING_KICK, SLING_LEFT, SLING_RIGHT, STONES, WALLS, BUMPER_KICK, WALL_BOUNCE,
} from './config.js';
import { clamp, dist, mulberry32, randRange } from './random.js';

export const STEP = 1 / 240; // physics substep, seconds

function makeBall() {
  return {
    x: BALL_HOME.x, y: BALL_HOME.y, vx: 0, vy: 0,
    mode: 'lane', // lane | play | ramp | frozen
    ramp: null, rampT: 0,
    trail: [],
  };
}

function makeFlipper(pivot, side) {
  return {
    pivot, side, // side: -1 left, +1 right
    angle: side < 0 ? FLIPPER.rest : Math.PI - FLIPPER.rest,
    prevAngle: 0, omega: 0, pressed: false,
  };
}

export function createState(seed) {
  const rng = mulberry32(seed * 7919 + 13);
  const embers = [];
  for (let i = 0; i < 42; i++) {
    embers.push({
      x: randRange(rng, FIELD.left + 6, FIELD.divider - 6),
      y: randRange(rng, 70, 770),
      r: randRange(rng, 1.2, 3.2),
      speed: randRange(rng, 14, 42),
      sway: randRange(rng, 0, Math.PI * 2),
    });
  }
  return {
    time: 0,
    screen: 'title', // title | play | over
    paused: false,
    score: 0,
    highScore: HOUSE_HIGH_SCORE,
    newRecord: false,
    ballNum: 1,
    ballsLeft: 3,
    ball: makeBall(),
    flippers: [
      makeFlipper(FLIPPER.leftPivot, -1),
      makeFlipper(FLIPPER.rightPivot, 1),
    ],
    plungerCharge: 0,
    charging: false,
    saveTimer: 0,
    comboChain: 0,
    comboTimer: 0,
    multiplier: 1,
    charge: 0,          // dragon eruption charge 0..DRAGON_CHARGE_MAX
    armed: false,       // MAGMA complete: the crater will erupt on entry
    stones: STONES.map(() => ({ lit: false, cool: 0 })),
    bumpers: BUMPERS.map(() => ({ flash: 0 })),
    slingFlash: [0, 0],
    dragonFlash: 0,
    craterFlash: 0,
    rampFlash: [0, 0],
    eruptionT: 0,       // seconds since the eruption fired (for the fire burst)
    flash: null,        // { text, t, ttl } big table-centre announcement
    particles: [],
    embers,
    events: [],
    rng,
  };
}

export function newGame(state) {
  state.screen = 'play';
  state.score = 0;
  state.newRecord = false;
  state.ballNum = 1;
  state.ballsLeft = 3;
  state.charge = 0;
  state.armed = false;
  state.comboChain = 0;
  state.comboTimer = 0;
  state.multiplier = 1;
  state.saveTimer = 0;
  state.flash = null;
  state.particles.length = 0;
  for (const s of state.stones) { s.lit = false; s.cool = 0; }
  serveBall(state);
}

function serveBall(state) {
  state.ball = makeBall();
  state.plungerCharge = 0;
  state.charging = false;
  state.saveTimer = 0;
}

export function launchBall(state, power) {
  const b = state.ball;
  if (b.mode !== 'lane') return;
  b.mode = 'play';
  b.vy = -(760 + 640 * clamp(power, 0, 1));
  b.vx = 0;
  state.saveTimer = BALL_SAVE_SECONDS;
  state.events.push('launch');
}

function addScore(state, base, x, y) {
  const pts = base * state.multiplier;
  state.score += pts;
  if (state.score > state.highScore) {
    state.highScore = state.score;
    state.newRecord = true;
  }
  state.comboChain += 1;
  state.comboTimer = COMBO_WINDOW;
  state.multiplier = state.comboChain >= 6 ? 3 : state.comboChain >= 3 ? 2 : 1;
  return pts;
}

function setFlash(state, text, ttl) {
  state.flash = { text, t: 0, ttl };
}

export function burst(state, x, y, count, speed, colours) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2;
    const v = randRange(state.rng, speed * 0.3, speed);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      life: 0, ttl: randRange(state.rng, 0.35, 0.8),
      r: randRange(state.rng, 2, 5.5),
      colour: colours[Math.floor(state.rng() * colours.length)],
    });
  }
}

const LAVA_COLOURS = ['#ffc21f', '#ff7a1a', '#e83e0c', '#fff3b0'];

// ---------------------------------------------------------------- physics --

function collideSegment(b, x1, y1, x2, y2, bounce) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = ((b.x - x1) * dx + (b.y - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  const cx = x1 + dx * t;
  const cy = y1 + dy * t;
  const d = dist(b.x, b.y, cx, cy);
  if (d >= BALL_R || d === 0) return false;
  const nx = (b.x - cx) / d;
  const ny = (b.y - cy) / d;
  b.x = cx + nx * BALL_R;
  b.y = cy + ny * BALL_R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + bounce) * vn * nx;
    b.vy -= (1 + bounce) * vn * ny;
  }
  return true;
}

function collideCircle(b, c, bounce, minSpeed) {
  const d = dist(b.x, b.y, c.x, c.y);
  const minD = BALL_R + c.r;
  if (d >= minD || d === 0) return false;
  const nx = (b.x - c.x) / d;
  const ny = (b.y - c.y) / d;
  b.x = c.x + nx * minD;
  b.y = c.y + ny * minD;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + bounce) * vn * nx;
    b.vy -= (1 + bounce) * vn * ny;
  }
  if (minSpeed > 0) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < minSpeed) {
      b.vx = nx * minSpeed;
      b.vy = ny * minSpeed;
    }
  }
  return true;
}

function archSegments() {
  // Sampled once: the underside of the top ellipse as short wall segments.
  if (archSegments.cache) return archSegments.cache;
  const pts = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const a = Math.PI - (i / N) * Math.PI;
    pts.push({
      x: ARCH.cx + ARCH.rx * Math.cos(a),
      y: ARCH.cy - ARCH.ry * Math.sin(a),
    });
  }
  const segs = [];
  for (let i = 0; i < N; i++) segs.push([pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y]);
  archSegments.cache = segs;
  return segs;
}

function flipperTip(f) {
  return {
    x: f.pivot.x + Math.cos(f.angle) * FLIPPER.len,
    y: f.pivot.y + Math.sin(f.angle) * FLIPPER.len,
  };
}

function updateFlipper(state, f, dt) {
  const target = f.side < 0
    ? (f.pressed ? FLIPPER.up : FLIPPER.rest)
    : (f.pressed ? Math.PI - FLIPPER.up : Math.PI - FLIPPER.rest);
  f.prevAngle = f.angle;
  const maxStep = (Math.abs(FLIPPER.rest - FLIPPER.up) / FLIPPER.swingTime) * dt;
  const diff = target - f.angle;
  const step = clamp(diff, -maxStep, maxStep);
  f.angle += step;
  f.omega = dt > 0 ? step / dt : 0;
}

function collideFlipper(state, f) {
  const b = state.ball;
  const tip = flipperTip(f);
  const dx = tip.x - f.pivot.x;
  const dy = tip.y - f.pivot.y;
  const len2 = dx * dx + dy * dy;
  let t = ((b.x - f.pivot.x) * dx + (b.y - f.pivot.y) * dy) / len2;
  t = clamp(t, 0, 1);
  const cx = f.pivot.x + dx * t;
  const cy = f.pivot.y + dy * t;
  const d = dist(b.x, b.y, cx, cy);
  const minD = BALL_R + FLIPPER.r;
  if (d >= minD || d === 0) return;
  const nx = (b.x - cx) / d;
  const ny = (b.y - cy) / d;
  b.x = cx + nx * minD;
  b.y = cy + ny * minD;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + 0.35) * vn * nx;
    b.vy -= (1 + 0.35) * vn * ny;
  }
  // A swinging flipper throws the ball: add the contact point's own velocity.
  const swinging = (f.side < 0 && f.omega < -0.5) || (f.side > 0 && f.omega > 0.5);
  if (swinging && ny < 0.4) {
    const rx = cx - f.pivot.x;
    const ry = cy - f.pivot.y;
    const pvx = -f.omega * ry;
    const pvy = f.omega * rx;
    b.vx += pvx * 0.9;
    b.vy += pvy * 0.9;
    if (b.vy > -240) b.vy = -240 - Math.abs(pvy) * 0.25;
    state.events.push('flip');
  }
}

function bezier(p0, c, p1, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

// ------------------------------------------------------------------ rules --

function onBumper(state, i) {
  const c = BUMPERS[i];
  state.bumpers[i].flash = 0.28;
  addScore(state, SCORE.bumper, c.x, c.y);
  burst(state, c.x, c.y - c.r, 10, 320, LAVA_COLOURS);
  state.events.push('bumper');
}

function onSling(state, which) {
  state.slingFlash[which] = 0.2;
  addScore(state, SCORE.sling, state.ball.x, state.ball.y);
  state.events.push('sling');
}

function onDragon(state) {
  state.dragonFlash = 0.3;
  state.charge = Math.min(DRAGON_CHARGE_MAX, state.charge + 1);
  addScore(state, SCORE.dragon, DRAGON_HEAD.x, DRAGON_HEAD.y);
  burst(state, DRAGON_CHEST.x, DRAGON_CHEST.y, 12, 300, LAVA_COLOURS);
  state.events.push('dragon');
  if (state.charge >= DRAGON_CHARGE_MAX) setFlash(state, 'DRAGON ENRAGED', 0.9);
}

function onStone(state, i) {
  const s = state.stones[i];
  if (s.lit || s.cool > 0) return;
  s.lit = true;
  s.cool = 0.5;
  addScore(state, SCORE.stone, STONES[i].x, STONES[i].y);
  state.events.push('stone');
  if (state.stones.every((k) => k.lit) && !state.armed) {
    state.armed = true;
    setFlash(state, 'ERUPTION ARMED', 1.1);
    state.events.push('armed');
  }
}

function onEruption(state) {
  const b = state.ball;
  state.armed = false;
  state.charge = 0;
  state.eruptionT = 0.0001;
  state.craterFlash = 0.6;
  state.score += SCORE.eruption; // the jackpot itself is never multiplied
  if (state.score > state.highScore) {
    state.highScore = state.score;
    state.newRecord = true;
  }
  state.comboChain += 1;
  state.comboTimer = COMBO_WINDOW;
  for (const s of state.stones) { s.lit = false; s.cool = 0; }
  burst(state, CRATER.x, CRATER.y, 46, 560, LAVA_COLOURS);
  burst(state, DRAGON_HEAD.x, DRAGON_HEAD.y, 22, 420, LAVA_COLOURS);
  setFlash(state, 'ERUPTION! +25,000', 1.4);
  state.events.push('eruption');
  // The crater throws the ball back up the table.
  b.mode = 'play';
  b.x = CRATER.x;
  b.y = CRATER.y - CRATER.r - BALL_R - 2;
  b.vx = randRange(state.rng, -90, 90);
  b.vy = -690;
}

function onDrain(state) {
  const b = state.ball;
  if (state.saveTimer > 0) {
    setFlash(state, 'BALL SAVED', 1.0);
    state.events.push('saved');
    serveBall(state);
    return;
  }
  state.events.push('drain');
  state.ballsLeft -= 1;
  state.comboChain = 0;
  state.comboTimer = 0;
  state.multiplier = 1;
  state.saveTimer = 0;
  if (state.ballsLeft <= 0) {
    state.screen = 'over';
    b.mode = 'lane';
    b.x = BALL_HOME.x; b.y = BALL_HOME.y; b.vx = 0; b.vy = 0;
  } else {
    state.ballNum += 1;
    serveBall(state);
  }
}

// ------------------------------------------------------------------- step --

export function stepWorld(state, input, dt) {
  state.time += dt;
  const b = state.ball;

  // Flippers follow input in every screen so staged scenes can pose them.
  state.flippers[0].pressed = !!input.left;
  state.flippers[1].pressed = !!input.right;
  for (const f of state.flippers) updateFlipper(state, f, dt);

  // Plunger charging while the ball waits in the lane.
  if (state.screen === 'play' && b.mode === 'lane') {
    if (input.plunger) {
      state.charging = true;
      state.plungerCharge = clamp(state.plungerCharge + dt / 0.9, 0, 1);
    } else if (state.charging) {
      launchBall(state, 0.25 + 0.75 * state.plungerCharge);
      state.charging = false;
      state.plungerCharge = 0;
    }
  }

  // Timers and decay.
  if (state.saveTimer > 0) state.saveTimer = Math.max(0, state.saveTimer - dt);
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.comboChain = 0;
      state.multiplier = 1;
    }
  }
  for (const bf of state.bumpers) bf.flash = Math.max(0, bf.flash - dt);
  state.slingFlash[0] = Math.max(0, state.slingFlash[0] - dt);
  state.slingFlash[1] = Math.max(0, state.slingFlash[1] - dt);
  state.dragonFlash = Math.max(0, state.dragonFlash - dt);
  state.craterFlash = Math.max(0, state.craterFlash - dt);
  state.rampFlash[0] = Math.max(0, state.rampFlash[0] - dt);
  state.rampFlash[1] = Math.max(0, state.rampFlash[1] - dt);
  for (const s of state.stones) s.cool = Math.max(0, s.cool - dt);
  if (state.flash) {
    state.flash.t += dt;
    if (state.flash.t >= state.flash.ttl) state.flash = null;
  }
  if (state.eruptionT > 0) {
    state.eruptionT += dt;
    if (state.eruptionT > 1.2) state.eruptionT = 0;
  }

  // Particles and ambient embers.
  const ps = state.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.life += dt;
    if (p.life >= p.ttl) { ps.splice(i, 1); continue; }
    p.vy += 300 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (const e of state.embers) {
    e.y -= e.speed * dt;
    e.x += Math.sin(state.time * 0.9 + e.sway) * 6 * dt;
    if (e.y < 66) {
      e.y = 770;
      e.x = randRange(state.rng, FIELD.left + 6, FIELD.divider - 6);
    }
  }

  if (state.screen !== 'play' || state.paused) return;

  // Fire trail: remember where the ball has just been.
  if (b.mode === 'play') {
    b.trail.unshift({ x: b.x, y: b.y });
    if (b.trail.length > 9) b.trail.length = 9;
  } else {
    b.trail.length = 0;
  }

  // Riding a lava river: kinematic along the bezier, then released.
  if (b.mode === 'ramp' && b.ramp) {
    b.rampT += dt / RAMP_RIDE_SECONDS;
    const ramp = b.ramp;
    if (b.rampT >= 1) {
      b.mode = 'play';
      b.ramp = null;
      b.x = ramp.p1.x;
      b.y = ramp.p1.y;
      b.vx = ramp.exitDir.x * ramp.exitSpeed;
      b.vy = ramp.exitDir.y * ramp.exitSpeed;
    } else {
      const t = b.rampT * b.rampT * (3 - 2 * b.rampT);
      const pos = bezier(ramp.p0, ramp.c, ramp.p1, t);
      b.x = pos.x;
      b.y = pos.y;
      return;
    }
  }

  if (b.mode === 'play') {
    b.vy += GRAVITY * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      b.vx = (b.vx / sp) * MAX_SPEED;
      b.vy = (b.vy / sp) * MAX_SPEED;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Rock walls and the top arch.
    for (const w of WALLS) collideSegment(b, w[0], w[1], w[2], w[3], WALL_BOUNCE);
    for (const s of archSegments()) collideSegment(b, s[0], s[1], s[2], s[3], WALL_BOUNCE);

    // Crater bumpers kick hard and throw lava.
    for (let i = 0; i < BUMPERS.length; i++) {
      if (collideCircle(b, BUMPERS[i], 0.9, BUMPER_KICK)) onBumper(state, i);
    }
    // Rock posts just bounce.
    for (const p of POSTS) collideCircle(b, p, 0.5, 0);
    // Dragon head and chest are the main target.
    if (collideCircle(b, DRAGON_HEAD, 0.7, 340)) onDragon(state);
    else if (collideCircle(b, DRAGON_CHEST, 0.7, 340)) onDragon(state);
    // The central crater: an armed crater swallows the ball and erupts.
    if (state.armed && dist(b.x, b.y, CRATER.x, CRATER.y) < 30) {
      onEruption(state);
    } else {
      collideCircle(b, CRATER, 0.45, 0);
    }
    // Slingshots: any edge contact kicks the ball away from the centroid.
    const slings = [SLING_LEFT, SLING_RIGHT];
    for (let s = 0; s < 2; s++) {
      const tri = slings[s];
      const cx = (tri[0].x + tri[1].x + tri[2].x) / 3;
      const cy = (tri[0].y + tri[1].y + tri[2].y) / 3;
      for (let e = 0; e < 3; e++) {
        const a = tri[e];
        const c = tri[(e + 1) % 3];
        if (collideSegment(b, a.x, a.y, c.x, c.y, 0.4)) {
          const d = Math.max(1, dist(b.x, b.y, cx, cy));
          b.vx = ((b.x - cx) / d) * SLING_KICK;
          b.vy = Math.abs((b.y - cy) / d) * SLING_KICK * 0.7 + 120;
          onSling(state, s);
          break;
        }
      }
    }
    // Flippers.
    for (const f of state.flippers) collideFlipper(state, f);

    // MAGMA rollover stones (flat sensors, the ball rolls over them).
    for (let i = 0; i < STONES.length; i++) {
      const st = STONES[i];
      if (dist(b.x, b.y, st.x, st.y) < st.r + BALL_R - 4) onStone(state, i);
    }
    // Lava ramp entries: a slow, downward ball near a mouth is captured.
    if (b.mode === 'play') {
      for (let i = 0; i < RAMPS.length; i++) {
        const r = RAMPS[i];
        if (b.vy > 40 && b.vx > -190 && b.vx < 190 &&
            dist(b.x, b.y, r.entry.x, r.entry.y) < r.entry.r + BALL_R) {
          b.mode = 'ramp';
          b.ramp = r;
          b.rampT = 0;
          state.rampFlash[i] = 0.7;
          addScore(state, SCORE.ramp, r.entry.x, r.entry.y);
          state.events.push('ramp');
          break;
        }
      }
    }

    if (b.y - BALL_R > FIELD.bottom) onDrain(state);
  }
}
