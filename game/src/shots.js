// KRAKATOA RISING - the staged screenshot scenes behind ?shot=start|play|end.
// Each scene is composed deterministically from the seed: the table is always
// fully lit, and the scores and states match exactly what the panel shows.
//
//   start: fresh machine. Ball on the plunger, dragon calm, score 0,
//          high score 64,000, title and PLAY in the panel.
//   play:  mid-action. Ball with a fire trail, the top crater caught
//          mid-explosion, right flipper raised, COMBO x3 up, two MAGMA
//          stones lit, score 24,500 on ball 2.
//   end:   game over. Final score 86,400 beats the 64,000 record, so the
//          panel shows NEW HIGH SCORE and the high score becomes 86,400.

import { BALL_HOME, BUMPERS } from './config.js';
import { burst, createState } from './world.js';
import { mulberry32, randRange } from './random.js';

export function parseShotQuery(search) {
  const params = new URLSearchParams(search);
  const shot = params.get('shot');
  if (!shot) return null;
  const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;
  return { shot, seed };
}

function stageStart(state) {
  state.screen = 'title';
  state.score = 0;
  state.highScore = 64000;
  state.newRecord = false;
  state.ballNum = 1;
  state.ball.mode = 'lane';
  state.ball.x = BALL_HOME.x;
  state.ball.y = BALL_HOME.y;
  state.charge = 0;
  state.time = 0.6;
}

function stagePlay(state) {
  state.screen = 'play';
  state.score = 24500;
  state.highScore = 64000;
  state.newRecord = false;
  state.ballNum = 2;
  state.ballsLeft = 2;
  state.charge = 3;
  state.armed = false;
  state.stones[0].lit = true;
  state.stones[1].lit = true;
  state.comboChain = 7;
  state.comboTimer = 4.2;
  state.multiplier = 3;
  state.saveTimer = 0;

  // The ball, mid-table, flying up-left toward the craters, fire trail behind.
  const b = state.ball;
  b.mode = 'play';
  b.x = 612;
  b.y = 452;
  b.vx = -300;
  b.vy = -265;
  b.trail = [];
  const rng = mulberry32(777);
  for (let i = 1; i <= 9; i++) {
    b.trail.push({
      x: b.x - b.vx * 0.028 * i + randRange(rng, -3, 3),
      y: b.y - b.vy * 0.028 * i + randRange(rng, -3, 3),
    });
  }

  // The top crater is caught mid-explosion: flash plus a burst of lava.
  state.bumpers[1].flash = 0.24;
  const top = BUMPERS[1];
  state.rng = mulberry32(31337);
  burst(state, top.x, top.y - 10, 16, 380, ['#ffc21f', '#ff7a1a', '#e83e0c', '#fff3b0']);
  for (const p of state.particles) {
    // Freeze the burst mid-flight at a pleasing spread.
    p.x += p.vx * 0.16;
    p.y += p.vy * 0.16;
    p.life = p.ttl * 0.25;
  }

  // Right flipper raised mid-swing, left at rest.
  state.flippers[1].pressed = true;
  state.flippers[1].angle = Math.PI + 0.52;
  state.flippers[0].angle = 0.55;
  state.time = 2.3;
}

function stageEnd(state) {
  state.screen = 'over';
  state.score = 86400;
  state.highScore = 86400;
  state.newRecord = true;
  state.ballNum = 3;
  state.ballsLeft = 0;
  state.charge = 5; // the dragon still glows with the heat of the last game
  state.armed = false;
  state.stones[0].lit = true;
  state.stones[1].lit = true;
  state.comboChain = 0;
  state.comboTimer = 0;
  state.multiplier = 1;
  state.ball.mode = 'lane';
  state.ball.x = BALL_HOME.x;
  state.ball.y = BALL_HOME.y;
  state.time = 1.4;
}

export function stageScene(shot, seed) {
  const state = createState(seed);
  if (shot === 'play') stagePlay(state);
  else if (shot === 'end') stageEnd(state);
  else stageStart(state);
  return state;
}
