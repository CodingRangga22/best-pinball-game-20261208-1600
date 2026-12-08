// The screenshot scenes behind ?shot=start|play|end. The start scene runs the real rules
// forward in attract mode (the table plays itself behind the title), then clears the
// mission state so the cabinet panels read as a fresh machine: score zero, every mission
// dark. The play and end scenes are composed directly onto a fresh world, because the
// cabinet panels must show exact, coherent states: the same session at two moments, the
// play scene mid-game on ball two with the combo lit, the end scene the finished game with
// the final score and the totals that go with it. The same high score shows in all three.
import { BANNER_START, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** The high score every scene shows, so the three frames read as one session. */
export const SHOT_BEST = 96400;

const START_SECONDS = 5;
/** How high the ball must be falling before the autopilot flips. */
const FLIP_Y = 500;
/** The plunger charge the autopilot launches at. */
const LAUNCH_CHARGE = 0.95;

/** The autopilot's controls for one step, from the world as it stands now. */
function autopilot(state) {
  const ball = state.ball;
  const controls = { left: false, right: false, plunger: false };
  const inLane = ball.x > 852 && ball.y > 600;
  if (state.phase === 'ready' || (state.phase === 'playing' && inLane && Math.abs(ball.vy) < 80)) {
    controls.plunger = state.plungerCharge < LAUNCH_CHARGE;
    return controls;
  }
  if (state.phase !== 'playing' || state.ramp.active) return controls;
  // Flip the flipper on the side the ball is falling toward, once it is low enough.
  if (ball.vy > 0 && ball.y > FLIP_Y) {
    if (ball.x < 623) controls.left = true;
    else controls.right = true;
  } else if (ball.vy > -40 && ball.y > 600) {
    // A ball resting on a flipper gets flipped rather than left to roll off.
    if (ball.x < 623) controls.left = true;
    else controls.right = true;
  }
  return controls;
}

/** Wipe the mission-facing state back to a fresh machine, leaving the ball where it is. */
function clearMissions(state) {
  for (const letter of state.galaxy) {
    letter.lit = false;
    letter.inside = false;
  }
  state.jackpotLit = false;
  state.comboTimer = 0;
  state.galaxyTimer = 0;
  state.comboLit = false;
  state.multiplier = 1;
  state.ballSave = 0;
  state.bigFlash = 0;
  state.spinner.speed = 0;
  state.popups.length = 0;
  state.lastEvent = BANNER_START;
}

/** The play scene: ball two, 19,000 on the board, one GALAXY letter lit, one ramp cleared,
 * the combo multiplier running and the ball save still up from the launch. */
function stagePlay(world) {
  const state = world.state;
  state.score = 19000;
  state.ballsLeft = 2;
  state.phase = 'playing';
  state.galaxy[1].lit = true;
  state.stats.ramps = 1;
  state.stats.bumperHits = 9;
  state.stats.spinnerTicks = 12;
  state.comboTimer = 8;
  state.comboLit = true;
  state.multiplier = 2;
  state.ballSave = 6;
  state.saveAvailable = false;
  state.lastEvent = 'COMBO x2 ACTIVE';
  state.bumpers[1].flash = 0.3;
  state.spinner.angle = 1.1;
  // The ball, dropping toward the right flipper with its light trail behind it, and the
  // ramp's score popup still fading by the ramp mouth.
  state.ball.x = 700;
  state.ball.y = 430;
  state.ball.vx = 140;
  state.ball.vy = 320;
  state.trail.length = 0;
  state.trail.push(
    { x: 664, y: 356 },
    { x: 676, y: 378 },
    { x: 688, y: 402 },
    { x: 700, y: 430 },
  );
  state.popups.push({ x: 445, y: 380, text: '+5,000', life: 0.7 });
  // The right flipper is just starting to rise for the falling ball.
  state.flippers.right.angle = 2.95;
  state.flippers.right.prevAngle = 2.95;
}

/** The end scene: the same session finished. Three balls played, 53,350 scored, four
 * GALAXY letters lit along the way, and the last big event was a ramp shot. */
function stageEnd(world) {
  const state = world.state;
  state.score = 53350;
  state.ballsLeft = 0;
  state.phase = 'over';
  for (let index = 0; index < 4; index += 1) state.galaxy[index].lit = true;
  state.stats.ramps = 3;
  state.stats.bumperHits = 27;
  state.stats.spinnerTicks = 34;
  state.lastEvent = 'RAMP SHOT +5,000';
  state.spinner.angle = 2.3;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    stagePlay(world);
    return { screen: SCREEN_PLAY, best: SHOT_BEST };
  }
  if (name === 'end') {
    stageEnd(world);
    return { screen: SCREEN_OVER, best: SHOT_BEST };
  }
  // The title's backdrop: the table plays itself, nothing scores.
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    world.step(STEP, autopilot(world.state), 'attract');
  }
  clearMissions(world.state);
  return { screen: SCREEN_TITLE, best: SHOT_BEST };
}
