// The game's rules and state, with no drawing and no browser in it: the ball and its fixed
// timestep physics, flippers, bumpers, slingshots, the GALAXY rollover, the ramp, the orbit,
// the spinner, the COMBO target, the plunger and launch lane, outlanes and the drain, three
// balls, score, multiplier and ball save. It also keeps the cabinet's bookkeeping: the stats
// the side panels show (ramps cleared, bumper hits, spinner ticks) and the words of the most
// recent big event for the event banner. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react (sound, lights) without the world knowing
// about screens.

import {
  BALL, BALLS_PER_GAME, BALL_SAVE_SECONDS, BANNER_START, BUMPER, COMBO, FLASH_SECONDS,
  FLIPPER, GALAXY, GRAVITY, MULTIPLIER, ORBIT, PLUNGER, POINTS, POSTS, RAMP, SLINGSHOT,
  SPINNER, TABLE, WALLS, BIG_FLASH_SECONDS,
} from './config.js';

export const EVENT_BUMPER = 1;
export const EVENT_SLING = 2;
export const EVENT_ROLLOVER = 4;
export const EVENT_RAMP = 8;
export const EVENT_ORBIT = 16;
export const EVENT_COMBO = 32;
export const EVENT_JACKPOT = 64;
export const EVENT_LAUNCH = 128;
export const EVENT_DRAIN = 256;
export const EVENT_SAVE = 512;
export const EVENT_OVER = 1024;
export const EVENT_BIG = 2048;
export const EVENT_FLIP = 4096;
export const EVENT_SPINNER = 8192;

/** Physics substeps inside one fixed step, so a fast ball never tunnels through a wall. */
const SUBSTEPS = 3;
/** Seconds a slow ball may sit still before the world pops it free. */
const STUCK_SECONDS = 1.0;
/** Trail points kept for the ball's light trail. */
const TRAIL_LENGTH = 12;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function formatScore(value) {
  return value.toLocaleString('en-US');
}

function bezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Closest point on segment (x1,y1)-(x2,y2) to (x,y), and its parameter along the segment. */
function closestOnSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / lengthSq;
  t = clamp(t, 0, 1);
  return { x: x1 + dx * t, y: y1 + dy * t, t };
}

function pointInTriangle(px, py, a, b, c) {
  const sign = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign({ x: px, y: py }, a, b);
  const d2 = sign({ x: px, y: py }, b, c);
  const d3 = sign({ x: px, y: py }, c, a);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

export function createWorld(random) {
  const ball = { x: 870, y: TABLE.plungerY - BALL.radius, vx: 0, vy: 0, radius: BALL.radius };
  // The left flipper rests pointing right-down (angle +rest) and snaps up to -rest; the right
  // flipper is its mirror, resting pointing left-down (angle PI-rest) and snapping up to PI+rest.
  const RIGHT_REST = Math.PI - FLIPPER.restAngle;
  const RIGHT_ACTIVE = Math.PI + FLIPPER.restAngle;
  const flippers = {
    left: { angle: FLIPPER.restAngle, prevAngle: FLIPPER.restAngle, pressed: false },
    right: { angle: RIGHT_REST, prevAngle: RIGHT_REST, pressed: false },
  };
  const bumpers = BUMPER.centres.map((c) => ({ x: c.x, y: c.y, flash: 0 }));
  const slings = [
    { points: SLINGSHOT.left, flash: 0, inside: false },
    { points: SLINGSHOT.right, flash: 0, inside: false },
  ];
  const galaxy = GALAXY.letters.map(() => ({ lit: false, inside: false }));
  const trail = [];
  const popups = [];

  const state = {
    ball,
    flippers,
    bumpers,
    slings,
    galaxy,
    trail,
    popups,
    score: 0,
    ballsLeft: BALLS_PER_GAME,
    multiplier: 1,
    comboTimer: 0,
    galaxyTimer: 0,
    ballSave: 0,
    /** The ball save is one use per ball served: once spent, a relaunch gets no new save. */
    saveAvailable: true,
    phase: 'ready',
    plungerCharge: 0,
    plungerHeld: false,
    jackpotLit: false,
    comboLit: false,
    bigFlash: 0,
    orbitCooldown: 0,
    comboCooldown: 0,
    ramp: { active: false, t: 0 },
    /** The spinner in the orbit lane: its drawing angle, current spin speed and how long
     * the ball has been in its trigger zone on this pass. */
    spinner: { angle: 0, speed: 0, contact: 0 },
    /** The cabinet's running totals, shown in the side panels. */
    stats: { ramps: 0, bumperHits: 0, spinnerTicks: 0 },
    /** The words of the most recent big event, for the right panel's event banner. */
    lastEvent: BANNER_START,
    time: 0,
    stuckTimer: 0,
  };

  function reset() {
    serveBall();
    state.saveAvailable = true;
    for (const bumper of bumpers) bumper.flash = 0;
    for (const sling of slings) {
      sling.flash = 0;
      sling.inside = false;
    }
    for (const letter of galaxy) {
      letter.lit = false;
      letter.inside = false;
    }
    trail.length = 0;
    popups.length = 0;
    state.score = 0;
    state.ballsLeft = BALLS_PER_GAME;
    state.multiplier = 1;
    state.comboTimer = 0;
    state.galaxyTimer = 0;
    state.ballSave = 0;
    state.jackpotLit = false;
    state.comboLit = false;
    state.bigFlash = 0;
    state.orbitCooldown = 0;
    state.comboCooldown = 0;
    state.spinner.angle = 0;
    state.spinner.speed = 0;
    state.spinner.contact = 0;
    state.stats.ramps = 0;
    state.stats.bumperHits = 0;
    state.stats.spinnerTicks = 0;
    state.lastEvent = BANNER_START;
    state.time = 0;
    state.stuckTimer = 0;
  }

  function addScore(base, x, y, label) {
    const gained = base * state.multiplier;
    state.score += gained;
    popups.push({ x, y, text: `+${formatScore(gained)}`, life: 0.9 });
    if (popups.length > 8) popups.shift();
    if (gained >= 5000) state.bigFlash = BIG_FLASH_SECONDS;
    return gained;
  }

  function refreshMultiplier() {
    state.multiplier = state.galaxyTimer > 0 ? 3 : state.comboTimer > 0 ? 2 : 1;
  }

  function completeGalaxy() {
    state.jackpotLit = true;
    state.galaxyTimer = MULTIPLIER.galaxySeconds;
    refreshMultiplier();
    state.lastEvent = 'JACKPOT LIT';
    addScore(POINTS.galaxyComplete, 623, 300, 'GALAXY');
    popups.push({ x: 623, y: 270, text: 'GALAXY COMPLETE!', life: 1.4 });
  }

  function launchBall() {
    const charge = Math.max(0.05, state.plungerCharge);
    ball.vy = -(PLUNGER.minLaunch + (PLUNGER.maxLaunch - PLUNGER.minLaunch) * charge);
    ball.vx = 0;
    state.plungerCharge = 0;
    state.phase = 'playing';
    state.ballSave = state.saveAvailable ? BALL_SAVE_SECONDS : 0;
    return EVENT_LAUNCH;
  }

  function serveBall() {
    ball.x = 870;
    ball.y = TABLE.plungerY - BALL.radius;
    ball.vx = 0;
    ball.vy = 0;
    flippers.left.angle = FLIPPER.restAngle;
    flippers.left.prevAngle = FLIPPER.restAngle;
    flippers.right.angle = RIGHT_REST;
    flippers.right.prevAngle = RIGHT_REST;
    state.phase = 'ready';
    state.plungerCharge = 0;
    state.plungerHeld = false;
    state.ramp.active = false;
    state.ramp.t = 0;
    state.saveAvailable = true;
  }

  function loseBall() {
    state.ballsLeft -= 1;
    if (state.ballsLeft > 0) {
      serveBall();
      return EVENT_DRAIN;
    }
    state.phase = 'over';
    state.plungerCharge = 0;
    return EVENT_DRAIN | EVENT_OVER;
  }

  function collideSegment(x1, y1, x2, y2, rest) {
    const closest = closestOnSegment(ball.x, ball.y, x1, y1, x2, y2);
    let nx = ball.x - closest.x;
    let ny = ball.y - closest.y;
    const dist = Math.hypot(nx, ny);
    if (dist >= ball.radius || dist === 0) return;
    nx /= dist;
    ny /= dist;
    ball.x = closest.x + nx * ball.radius;
    ball.y = closest.y + ny * ball.radius;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + rest) * vn * nx;
      ball.vy -= (1 + rest) * vn * ny;
    }
  }

  function collideCircle(cx, cy, radius, rest, kick) {
    let nx = ball.x - cx;
    let ny = ball.y - cy;
    const dist = Math.hypot(nx, ny);
    const minDist = ball.radius + radius;
    if (dist >= minDist || dist === 0) return false;
    nx /= dist;
    ny /= dist;
    ball.x = cx + nx * minDist;
    ball.y = cy + ny * minDist;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + rest) * vn * nx;
      ball.vy -= (1 + rest) * vn * ny;
    }
    if (kick > 0) {
      ball.vx += nx * kick;
      ball.vy += ny * kick;
    }
    return true;
  }

  function flipperTip(flipper, pivot) {
    return {
      x: pivot.x + FLIPPER.length * Math.cos(flipper.angle),
      y: pivot.y + FLIPPER.length * Math.sin(flipper.angle),
    };
  }

  function updateFlipper(flipper, pivot, restAngle, activeAngle, pressed, dt) {
    const target = pressed ? activeAngle : restAngle;
    const speed = pressed ? FLIPPER.snapSpeed : FLIPPER.returnSpeed;
    flipper.prevAngle = flipper.angle;
    if (flipper.angle < target) flipper.angle = Math.min(target, flipper.angle + speed * dt);
    else if (flipper.angle > target) flipper.angle = Math.max(target, flipper.angle - speed * dt);
    return flipper;
  }

  function collideFlipper(flipper, pivot) {
    const tip = flipperTip(flipper, pivot);
    const closest = closestOnSegment(ball.x, ball.y, pivot.x, pivot.y, tip.x, tip.y);
    let nx = ball.x - closest.x;
    let ny = ball.y - closest.y;
    const dist = Math.hypot(nx, ny);
    if (dist >= ball.radius + 7 || dist === 0) return;
    nx /= dist;
    ny /= dist;
    ball.x = closest.x + nx * (ball.radius + 7);
    ball.y = closest.y + ny * (ball.radius + 7);
    // The contact point's own velocity, from the flipper's swing, is what snaps the ball up.
    const omega = (flipper.angle - flipper.prevAngle) / (1 / 60 / SUBSTEPS);
    const rx = closest.x - pivot.x;
    const ry = closest.y - pivot.y;
    const pvx = -omega * ry;
    const pvy = omega * rx;
    const rvx = ball.vx - pvx;
    const rvy = ball.vy - pvy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      ball.vx -= 1.35 * vn * nx;
      ball.vy -= 1.35 * vn * ny;
    }
    // A rising flipper adds a little extra lift so a timed hit really launches the ball.
    if (Math.abs(omega) > 6 && ny < 0) ball.vy -= 140;
  }

  function updateTimers(dt) {
    for (const bumper of bumpers) bumper.flash = Math.max(0, bumper.flash - dt);
    for (const sling of slings) sling.flash = Math.max(0, sling.flash - dt);
    if (state.comboTimer > 0) state.comboTimer = Math.max(0, state.comboTimer - dt);
    if (state.galaxyTimer > 0) state.galaxyTimer = Math.max(0, state.galaxyTimer - dt);
    if (state.ballSave > 0) state.ballSave = Math.max(0, state.ballSave - dt);
    if (state.bigFlash > 0) state.bigFlash = Math.max(0, state.bigFlash - dt);
    if (state.orbitCooldown > 0) state.orbitCooldown = Math.max(0, state.orbitCooldown - dt);
    if (state.comboCooldown > 0) state.comboCooldown = Math.max(0, state.comboCooldown - dt);
    for (let index = popups.length - 1; index >= 0; index -= 1) {
      popups[index].life -= dt;
      if (popups[index].life <= 0) popups.splice(index, 1);
    }
    refreshMultiplier();
    state.comboLit = state.comboTimer > 0;
  }

  /** The spinner: while the ball is inside its trigger zone the disc spins at full speed
   * and every tick of contact scores quietly (no popup: it would spam the table). Away
   * from the ball the disc spins down and the contact clock resets for the next pass. */
  function updateSpinner(events, dt, attract) {
    const spinner = state.spinner;
    const dx = ball.x - SPINNER.x;
    const dy = ball.y - SPINNER.y;
    const inZone = Math.hypot(dx, dy) < SPINNER.triggerRadius && state.phase !== 'over';
    if (inZone) {
      spinner.speed = SPINNER.spinSpeed;
      spinner.contact += dt;
      while (spinner.contact >= SPINNER.tickSeconds) {
        spinner.contact -= SPINNER.tickSeconds;
        if (!attract) {
          state.stats.spinnerTicks += 1;
          state.score += SPINNER.points * state.multiplier;
          events |= EVENT_SPINNER;
        }
      }
    } else {
      spinner.contact = 0;
      spinner.speed = Math.max(0, spinner.speed - 26 * dt);
    }
    spinner.angle += spinner.speed * dt;
    return events;
  }

  function updateSensors(events, attract) {
    // Pop bumpers: score, flash and kick the ball away.
    for (const bumper of bumpers) {
      const dx = ball.x - bumper.x;
      const dy = ball.y - bumper.y;
      const dist = Math.hypot(dx, dy);
      if (dist < ball.radius + BUMPER.radius && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        // A little random spread keeps the bounce from ever repeating exactly.
        const jitter = (random() - 0.5) * 0.6;
        const kx = nx * Math.cos(jitter) - ny * Math.sin(jitter);
        const ky = nx * Math.sin(jitter) + ny * Math.cos(jitter);
        ball.x = bumper.x + kx * (ball.radius + BUMPER.radius);
        ball.y = bumper.y + ky * (ball.radius + BUMPER.radius);
        const vn = ball.vx * kx + ball.vy * ky;
        if (vn < 0) {
          ball.vx -= 1.9 * vn * kx;
          ball.vy -= 1.9 * vn * ky;
        }
        ball.vx += kx * 240;
        ball.vy += ky * 240;
        bumper.flash = FLASH_SECONDS;
        if (!attract) {
          state.stats.bumperHits += 1;
          if (state.jackpotLit) {
            state.jackpotLit = false;
            for (const letter of galaxy) letter.lit = false;
            const gained = addScore(POINTS.jackpot, bumper.x, bumper.y - 34, 'JACKPOT');
            state.lastEvent = `JACKPOT +${formatScore(gained)}`;
            popups.push({ x: 623, y: 110, text: 'JACKPOT!', life: 1.4 });
            events |= EVENT_JACKPOT | EVENT_BIG;
          } else {
            addScore(POINTS.bumper, bumper.x, bumper.y - 34, 'BUMPER');
            events |= EVENT_BUMPER;
          }
        } else {
          events |= EVENT_BUMPER;
        }
      }
    }
    // Static posts.
    for (const post of POSTS) collideCircle(post.x, post.y, post.radius, 0.7, 0);
    // Slingshots: entering the triangle kicks the ball down onto the flipper and scores.
    for (let slingIndex = 0; slingIndex < slings.length; slingIndex += 1) {
      const sling = slings[slingIndex];
      const [a, b, c] = sling.points;
      const inside = pointInTriangle(ball.x, ball.y, a, b, c);
      if (inside && !sling.inside) {
        const cx = (a.x + b.x + c.x) / 3;
        const cy = (a.y + b.y + c.y) / 3;
        const kick = slingIndex === 0 ? SLINGSHOT.leftKick : SLINGSHOT.rightKick;
        ball.vx = kick.x * SLINGSHOT.kick;
        ball.vy = kick.y * SLINGSHOT.kick;
        sling.flash = FLASH_SECONDS;
        if (!attract) {
          addScore(POINTS.slingshot, cx, cy - 20, 'SLING');
          events |= EVENT_SLING;
        } else {
          events |= EVENT_SLING;
        }
      }
      sling.inside = inside;
    }
    // GALAXY rollover stars: lighting every letter arms the JACKPOT.
    for (let index = 0; index < galaxy.length; index += 1) {
      const letter = galaxy[index];
      const dx = ball.x - GALAXY.starX[index];
      const dy = ball.y - GALAXY.starY;
      const inside = Math.hypot(dx, dy) < ball.radius + GALAXY.sensorRadius;
      if (inside && !letter.inside && !letter.lit) {
        letter.lit = true;
        if (!attract) {
          addScore(POINTS.rollover, GALAXY.starX[index], GALAXY.starY - 24, 'ROLLOVER');
          events |= EVENT_ROLLOVER;
          if (galaxy.every((entry) => entry.lit)) {
            completeGalaxy();
            events |= EVENT_BIG;
          }
        } else {
          events |= EVENT_ROLLOVER;
        }
      }
      letter.inside = inside;
    }
    // COMBO x2 target on the right.
    {
      const dx = ball.x - COMBO.x;
      const dy = ball.y - COMBO.y;
      const inside = Math.hypot(dx, dy) < ball.radius + COMBO.radius;
      if (inside && state.comboCooldown === 0) {
        state.comboCooldown = 1;
        state.comboTimer = MULTIPLIER.comboSeconds;
        refreshMultiplier();
        if (!attract) {
          state.lastEvent = 'COMBO x2 ACTIVE';
          addScore(500, COMBO.x, COMBO.y - 30, 'COMBO x2');
          events |= EVENT_COMBO;
        } else {
          events |= EVENT_COMBO;
        }
      }
    }
    // Orbit sensor at the top right: only a ball sweeping right around the arch counts.
    {
      const dx = ball.x - ORBIT.x;
      const dy = ball.y - ORBIT.y;
      if (Math.hypot(dx, dy) < ball.radius + ORBIT.radius && ball.vx > 50 && state.orbitCooldown === 0) {
        state.orbitCooldown = 1;
        if (!attract) {
          addScore(POINTS.orbit, ORBIT.x, ORBIT.y - 30, 'ORBIT');
          events |= EVENT_ORBIT;
        } else {
          events |= EVENT_ORBIT;
        }
      }
    }
    // Ramp mouth: a ball climbing the left side rides the ramp for a big score.
    if (!state.ramp.active) {
      const dx = ball.x - RAMP.mouth.x;
      const dy = ball.y - RAMP.mouth.y;
      if (Math.hypot(dx, dy) < ball.radius + RAMP.mouth.radius && ball.vy < -80) {
        state.ramp.active = true;
        state.ramp.t = 0;
        if (!attract) {
          state.stats.ramps += 1;
          const gained = addScore(POINTS.ramp, RAMP.mouth.x, RAMP.mouth.y - 30, 'RAMP');
          state.lastEvent = `RAMP SHOT +${formatScore(gained)}`;
          events |= EVENT_RAMP | EVENT_BIG;
        } else {
          events |= EVENT_RAMP;
        }
      }
    }
    return events;
  }

  function integrate(dt, attract) {
    if (state.ramp.active) {
      state.ramp.t += dt / RAMP.rideSeconds;
      if (state.ramp.t >= 1) {
        state.ramp.active = false;
        ball.x = RAMP.path.p3.x;
        ball.y = RAMP.path.p3.y;
        ball.vx = RAMP.exitVelocity.x;
        ball.vy = RAMP.exitVelocity.y;
      } else {
        const point = bezier(RAMP.path.p0, RAMP.path.p1, RAMP.path.p2, RAMP.path.p3, state.ramp.t);
        ball.x = point.x;
        ball.y = point.y;
        ball.vx = 0;
        ball.vy = 0;
      }
      return;
    }
    ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (ball.vx / speed) * BALL.maxSpeed;
      ball.vy = (ball.vy / speed) * BALL.maxSpeed;
    }
    for (const wall of WALLS) collideSegment(wall.x1, wall.y1, wall.x2, wall.y2, wall.rest);
    collideFlipper(flippers.left, FLIPPER.leftPivot);
    collideFlipper(flippers.right, FLIPPER.rightPivot);
    // The ball's light trail only shows while it moves fast.
    if (speed > 450) {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > TRAIL_LENGTH) trail.shift();
    } else if (trail.length > 0) {
      trail.shift();
    }
  }

  /**
   * One fixed step. `controls` is { left, right, plunger } (each held or not). `mode` is
   * 'play' for a real game or 'attract' for the title screen's backdrop, where nothing scores
   * and a drained ball is served again.
   */
  function step(dt, controls, mode) {
    const attract = mode === 'attract';
    let events = 0;
    state.time += dt;
    updateTimers(dt);

    const leftPressed = state.phase === 'over' ? false : Boolean(controls.left);
    const rightPressed = state.phase === 'over' ? false : Boolean(controls.right);
    if (leftPressed !== flippers.left.pressed || rightPressed !== flippers.right.pressed) {
      if (leftPressed || rightPressed) events |= EVENT_FLIP;
    }
    flippers.left.pressed = leftPressed;
    flippers.right.pressed = rightPressed;

    // The plunger: hold to charge, release to launch. In attract mode it charges itself.
    const inLane = ball.x > TABLE.laneDivider && ball.y > TABLE.plungerY - 60;
    const restingInLane = inLane && Math.abs(ball.vy) < 60 && state.phase !== 'over';
    if (restingInLane) {
      const holding = attract || Boolean(controls.plunger);
      if (holding) {
        state.plungerCharge = Math.min(1, state.plungerCharge + dt / PLUNGER.chargeSeconds);
        state.plungerHeld = true;
      } else if (state.plungerHeld) {
        state.plungerHeld = false;
        if (attract) {
          // Attract mode relaunches at a fixed strong charge so the backdrop keeps moving.
          state.plungerCharge = 0.72;
        }
        events |= launchBall();
      }
    } else {
      state.plungerHeld = false;
    }

    const subDt = dt / SUBSTEPS;
    for (let sub = 0; sub < SUBSTEPS; sub += 1) {
      updateFlipper(flippers.left, FLIPPER.leftPivot, FLIPPER.restAngle, -FLIPPER.restAngle, leftPressed, subDt);
      updateFlipper(flippers.right, FLIPPER.rightPivot, RIGHT_REST, RIGHT_ACTIVE, rightPressed, subDt);
      if (state.phase !== 'over') integrate(subDt, attract);
    }
    if (state.phase !== 'over') {
      events = updateSensors(events, attract);
      events = updateSpinner(events, dt, attract);
    }

    // A ball that sits still on a guide or balanced on a flipper pivot gets a firm pop, so
    // play never stalls on a point the flipper's swing cannot reach.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (state.phase === 'playing' && !state.ramp.active && speed < 30 && !restingInLane) {
      state.stuckTimer += dt;
      if (state.stuckTimer > STUCK_SECONDS) {
        ball.vx = (random() - 0.5) * 500;
        ball.vy = -420;
        state.stuckTimer = 0;
      }
    } else {
      state.stuckTimer = 0;
    }

    // Drain: below the table, between the flippers.
    if (state.phase === 'playing' && ball.y - ball.radius > TABLE.drainY) {
      if (attract) {
        serveBall();
        events |= EVENT_DRAIN;
      } else if (state.ballSave > 0) {
        serveBall();
        state.saveAvailable = false;
        state.ballSave = 0;
        state.lastEvent = 'BALL SAVED';
        popups.push({ x: 623, y: 560, text: 'BALL SAVED!', life: 1.2 });
        events |= EVENT_SAVE;
      } else {
        events |= loseBall();
      }
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
