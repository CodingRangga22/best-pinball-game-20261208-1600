// KRAKATOA RISING - the staged screenshot scenes behind ?shot=start|play|end.
// Each scene is a real world state, rendered by the same 3D renderer as
// live play, composed deterministically from the seed:
//
//   start: attract mode on the 3D table. Ball on the plunger, every
//          lamp lit, the dragon breathing fire, bumpers glowing, the
//          missions in full colour, a TOP SCORES board in the right
//          panel and the PLAY banner lit.
//   play:  the approved proof composition as a live state: MULTIBALL
//          with three balls at three depths, one more ball held in the
//          LOCK dock, score 1,250,000, jackpot 500,000, high score
//          2,500,000, ball 2 of 3. All three discs lit (LIGHT ALL MAGMA
//          done), two BREATHE FIRE events banked, one dragon hit drained
//          from the health bar, the ERUPTION mission ARMED, the V plate
//          knocked flat, the top-left bumper caught mid-burst, the
//          dragon breathing fire, the right flipper mid-swing.
//   end:   game over at 2,812,500 - a new high score over the 2,500,000
//          the machine started with. The table stays bright under a thin
//          overlay, the dragon sleeps, FINAL SCORE and NEW HIGH SCORE
//          sit in the right panel, PLAY AGAIN waiting under them.

import { BUMPERS, FLIPPERS, PLUNGER } from './config.js';
import { mulberry32 } from './random.js';
import { createWorld, spawnBurst } from './world.js';

// Age freshly spawned particles so a burst reads as already exploding.
function ageParticles(world, seed) {
  const rng = mulberry32(seed);
  for (const p of world.particles) {
    const age = rng() * 0.32;
    p.t = age;
    p.x += p.vx * age;
    p.y += p.vy * age + 150 * age * age;
  }
}

function ambientEmbers(world, seed, n) {
  const rng = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    world.particles.push({
      x: 50 + rng() * 500, y: 150 + rng() * 560,
      vx: (rng() - 0.5) * 12, vy: -18 - rng() * 22,
      t: rng() * 1.5, life: 2.6 + rng() * 2,
      size: 1.6 + rng() * 2.2, kind: 'ember',
    });
  }
}

function liveBall(x, y, vx, vy, trail) {
  return {
    x, y, vx, vy,
    live: true, onPlunger: false, auto: false, autoT: 0,
    ramp: null, h: 0, trail: trail || [],
    stuckT: 0, stuckBox: null,
  };
}

// A trail curving back from (x, y) toward (fx, fy), newest first.
function makeTrail(x, y, fx, fy) {
  const pts = [];
  const cxp = (fx + x) / 2 + (y - fy) * 0.22;
  const cyp = (fy + y) / 2 - Math.abs(x - fx) * 0.18;
  for (let i = 1; i <= 12; i++) {
    const f = i / 12;
    pts.push({
      x: (1 - f) * (1 - f) * x + 2 * (1 - f) * f * cxp + f * f * fx,
      y: (1 - f) * (1 - f) * y + 2 * (1 - f) * f * cyp + f * f * fy,
    });
  }
  return pts;
}

export function buildScene(name, seed = 1) {
  const world = createWorld(seed);

  if (name === 'play') {
    world.state = 'playing';
    world.score = 1250000;
    world.jackpot = 500000;
    world.highScore = 2500000;
    world.ballNum = 2;
    world.multiball = true;
    world.multiballDone = false;   // the panel counts the held ball: 1 / 2
    world.locksHeld = 1;           // one ball held in the dock
    world.discs = [true, true, true];
    world.fireCount = 2;
    world.mouthHits = 1;           // health bar at two thirds
    world.plates[2].down = true;   // V knocked flat
    world.plates[2].timer = 6;
    world.spinner.vel = 9;
    world.mult = 3;                // floor inserts lit up to the 3x
    world.saveTimer = 6.5;         // SHOOT AGAIN lit
    world.time = 2.35;

    // Three balls in play, far to near, each with its trail.
    world.balls = [
      liveBall(456, 265, 120, 60, makeTrail(456, 265, 512, 227)),
      liveBall(246, 468, -90, -140, makeTrail(246, 468, 188, 406)),
      liveBall(348, 667, 140, -180, makeTrail(348, 667, 422, 587)),
    ];

    // Top-left crater caught mid-explosion.
    world.bumperFlash[0] = 0.28;
    world.bumperRing[0] = 0.2;
    spawnBurst(world, BUMPERS[0].x, BUMPERS[0].y, 30, 'lava', 320);
    spawnBurst(world, BUMPERS[0].x, BUMPERS[0].y, 10, 'spark', 420);

    // The dragon is mid-breath, with flame flecks in the cone.
    world.dragon.breath = 1.45;
    const rng = mulberry32(seed * 31 + 7);
    for (let i = 0; i < 16; i++) {
      const depth = rng();
      world.particles.push({
        x: 300 + (rng() - 0.5) * (30 + depth * 130),
        y: 170 + depth * 165,
        vx: (rng() - 0.5) * 30, vy: 60 + rng() * 80,
        t: rng() * 0.3, life: 0.6 + rng() * 0.5,
        size: 3 + rng() * 4, kind: 'lava',
      });
    }

    // The ramp it just rode still shows its points by the exit.
    world.floats.push({ x: 372, y: 168, text: '+5,000', t: 0.3, life: 1.4, size: 36 });

    // Right flipper caught mid-swing, left at rest.
    world.flippers.right.pressed = true;
    world.flippers.right.angle = FLIPPERS.up;

    ageParticles(world, seed * 17 + 3);
    ambientEmbers(world, seed * 41 + 5, 10);
    return world;
  }

  if (name === 'end') {
    world.state = 'over';
    world.score = 2812500;
    world.highScore = 2812500;
    world.newHigh = true;
    world.ballNum = 3;
    world.discs = [true, true, false];
    world.dragon.asleep = true;
    world.time = 3.1;
    const b = world.balls[0];
    b.live = false;
    b.onPlunger = true;
    b.x = PLUNGER.cx;
    b.y = PLUNGER.restY;
    ambientEmbers(world, seed * 43 + 9, 7);
    return world;
  }

  // start (and any unknown name): attract mode. The machine shows
  // off: every lamp lit, the dragon breathing fire over glowing
  // craters, the missions in full colour, the SHOOT AGAIN lamp on,
  // and the TOP SCORES board in the right panel under the PLAY
  // banner. The staged high score matches the board's top row.
  world.state = 'ready';
  world.attract = true;
  world.highScore = 2500000;
  world.dragon.breath = 1.4;
  world.bumperFlash = [0.2, 0.2, 0.2];
  world.saveTimer = 8;
  world.time = 0.35;
  ambientEmbers(world, seed * 37 + 1, 9);
  return world;
}
