// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play, paused and game over. Sounds are synthesised
// with WebAudio, so the game needs no audio files. The M key (or the AUDIO button) mutes and
// unmutes; the N key (or the NEW GAME button) starts a fresh game from any screen.
//
// ?seed=N fixes the random pattern. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, BALLS_PER_GAME, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_BIG,
  EVENT_BUMPER,
  EVENT_COMBO,
  EVENT_DRAIN,
  EVENT_FLIP,
  EVENT_JACKPOT,
  EVENT_LAUNCH,
  EVENT_ORBIT,
  EVENT_OVER,
  EVENT_RAMP,
  EVENT_ROLLOVER,
  EVENT_SAVE,
  EVENT_SLING,
  EVENT_SPINNER,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_NEW_GAME, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

// ---- sound: small WebAudio synth, no audio files ----

let audioContext = null;
let muted = false;
/** When the last spinner tick sounded, so a long pass does not buzz. */
let lastSpinnerTick = 0;

function audio() {
  if (muted) return null;
  if (audioContext === null) {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      audioContext = new Context();
    } catch {
      return null;
    }
  }
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  return audioContext;
}

/** One synthesised note: a frequency, a duration, a wave shape and an optional slide. */
function tone(frequency, duration, type, gain, delay, slideTo) {
  const context = audio();
  if (context === null) return;
  const start = context.currentTime + (delay || 0);
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope);
  envelope.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function playSound(events) {
  if (events & EVENT_BUMPER) {
    tone(880, 0.07, 'sine', 0.22);
    tone(1318, 0.09, 'sine', 0.18, 0.05);
  }
  if (events & EVENT_SLING) tone(220, 0.06, 'square', 0.14);
  if (events & EVENT_ROLLOVER) tone(660, 0.09, 'sine', 0.18);
  if (events & EVENT_RAMP) tone(300, 0.4, 'sawtooth', 0.12, 0, 980);
  if (events & EVENT_ORBIT) tone(990, 0.12, 'sine', 0.18);
  if (events & EVENT_SPINNER) {
    const now = performance.now();
    if (now - lastSpinnerTick > 90) {
      lastSpinnerTick = now;
      tone(1560, 0.03, 'square', 0.07);
    }
  }
  if (events & EVENT_COMBO) {
    tone(523, 0.1, 'sine', 0.2);
    tone(659, 0.1, 'sine', 0.2, 0.08);
    tone(784, 0.14, 'sine', 0.2, 0.16);
  }
  if (events & EVENT_JACKPOT) {
    tone(784, 0.12, 'sine', 0.22);
    tone(988, 0.12, 'sine', 0.22, 0.1);
    tone(1175, 0.12, 'sine', 0.22, 0.2);
    tone(1568, 0.22, 'sine', 0.22, 0.3);
  }
  if (events & EVENT_LAUNCH) tone(180, 0.25, 'sawtooth', 0.1, 0, 720);
  if (events & EVENT_FLIP) tone(190, 0.04, 'triangle', 0.16);
  if (events & EVENT_DRAIN) tone(300, 0.4, 'sine', 0.18, 0, 80);
  if (events & EVENT_SAVE) tone(440, 0.3, 'sine', 0.18, 0, 880);
  if (events & EVENT_BIG) tone(1568, 0.18, 'sine', 0.16, 0.05);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // A handle for verifying the staged scene: the live world state and screen.
  window.__galaxy = {
    state: world.state,
    screen: () => scene.screen,
    best: () => scene.best,
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each drain.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing Galaxy Pinball. ${BALLS_PER_GAME} balls.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    tone(392, 0.2, 'sine', 0.18);
    tone(311, 0.2, 'sine', 0.18, 0.18);
    tone(233, 0.4, 'sine', 0.18, 0.36);
    announce(`Game over. Final score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = !muted;
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_NEW_GAME) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { left: false, right: false, plunger: false }, 'attract');
      return;
    }
    const events = world.step(STEP, input.controls(), 'play');
    playSound(events);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_DRAIN) announce(`Ball lost. ${world.state.ballsLeft} balls left.`);
    else if (events & EVENT_SAVE) announce('Ball saved.');
    else if (events & EVENT_JACKPOT) announce('Jackpot!');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, { audioOn: !muted });
  }

  // Leaving the tab pauses a running game rather than letting the ball drain unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A handle for playtesting: the live world state and screen.
  window.__galaxy = {
    state: world.state,
    screen: () => screen,
    best: () => best,
  };

  announce('Galaxy Pinball. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
