// KRAKATOA RISING - boot and the one loop.
// Input is read every frame, the world advances in fixed physics substeps,
// and the renderer paints what is there. Sounds are synthesised with WebAudio
// from the event names the world queues: thocks for rock and rubber, a low
// rumble for the dragon, a roar for the eruption. With ?shot= in the URL the
// staged scene is rendered frozen instead, for the screenshots.

import { VIEW } from './config.js';
import { ACT_CONFIRM, ACT_MUTE, ACT_NEW_GAME, ACT_PAUSE, createInput } from './input.js';
import { buttonsFor, render } from './render.js';
import { parseShotQuery, stageScene } from './shots.js';
import { STEP, createState, newGame, stepWorld } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

canvas.width = VIEW.w;
canvas.height = VIEW.h;

function toLogical(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((clientX - r.left) / r.width) * VIEW.w,
    y: ((clientY - r.top) / r.height) * VIEW.h,
  };
}

const input = createInput(canvas, toLogical);

// ------------------------------------------------------------- audio -----

let audioCtx = null;
let muted = false;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function tone(freq, dur, type, gain, slideTo) {
  if (!audioCtx || muted) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

function noise(dur, gain, filterFreq) {
  if (!audioCtx || muted) return;
  const t = audioCtx.currentTime;
  const len = Math.floor(audioCtx.sampleRate * dur);
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(audioCtx.destination);
  src.start(t);
}

function playEvent(name) {
  switch (name) {
    case 'launch': noise(0.25, 0.12, 900); tone(140, 0.2, 'sawtooth', 0.05, 320); break;
    case 'flip': tone(220, 0.05, 'square', 0.06, 140); break;
    case 'bumper': tone(340, 0.09, 'square', 0.12, 190); noise(0.08, 0.08, 2400); break;
    case 'sling': tone(180, 0.07, 'square', 0.1, 120); break;
    case 'stone': tone(520, 0.12, 'triangle', 0.12, 760); break;
    case 'dragon': tone(96, 0.35, 'sawtooth', 0.14, 55); noise(0.3, 0.1, 500); break;
    case 'ramp': tone(280, 0.3, 'sine', 0.12, 640); break;
    case 'armed': tone(196, 0.4, 'sawtooth', 0.1, 392); break;
    case 'eruption': noise(0.9, 0.3, 700); tone(70, 0.9, 'sawtooth', 0.2, 34); tone(520, 0.5, 'triangle', 0.08, 880); break;
    case 'saved': tone(440, 0.16, 'triangle', 0.12, 660); break;
    case 'drain': tone(300, 0.3, 'sine', 0.1, 70); break;
    default: break;
  }
}

// -------------------------------------------------------------- scenes ---

const shotInfo = parseShotQuery(window.location.search);
let state;
let shotMode = false;
if (shotInfo) {
  state = stageScene(shotInfo.shot, shotInfo.seed);
  shotMode = true;
} else {
  state = createState(1);
}

input.setButtons(buttonsFor(state.screen));

let lastStatus = '';
function announce() {
  const msg = `Score ${state.score}. Ball ${state.ballNum} of 3. ` +
    (state.screen === 'title' ? 'Press Enter or tap Play to start.' :
      state.screen === 'over' ? 'Game over. Press Enter to play again.' : '');
  if (msg !== lastStatus) {
    lastStatus = msg;
    if (status) status.textContent = msg;
  }
}

function handleActions() {
  const acts = input.takeActions();
  if (acts & ACT_MUTE) muted = !muted;
  if (acts & ACT_NEW_GAME) {
    ensureAudio();
    newGame(state);
  }
  if (acts & ACT_PAUSE) {
    if (state.screen === 'play') state.paused = !state.paused;
  }
  if (acts & ACT_CONFIRM) {
    ensureAudio();
    if (state.screen === 'title' || state.screen === 'over') newGame(state);
  }
  input.setButtons(buttonsFor(state.screen));
}

// ---------------------------------------------------------------- loop ---

let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0.25) elapsed = 0.25;

  if (shotMode) {
    render(ctx, state);
    return;
  }

  handleActions();
  if (!state.paused) {
    acc += elapsed;
    let guard = 0;
    while (acc >= STEP && guard < 80) {
      stepWorld(state, input.held, STEP);
      acc -= STEP;
      guard += 1;
    }
    if (guard >= 80) acc = 0;
    for (const ev of state.events) playEvent(ev);
    state.events.length = 0;
  }
  render(ctx, state);
  announce();
}

requestAnimationFrame(frame);
