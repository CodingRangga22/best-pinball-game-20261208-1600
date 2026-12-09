// KRAKATOA RISING - boot and the one loop.
// Input is read every frame, the world advances in fixed physics
// substeps, and the 3D renderer paints what is there. Sounds are
// synthesised with WebAudio from the event names the world queues.
// With ?shot= in the URL the page renders one staged frame (a real
// world state from shots.js) instead of playing; every scene renders
// through the same 3D table as live play.

import { VIEW } from './config.js';
import { createInput } from './input.js';
import { drawFrame, toScreen } from './render.js';
import { buildScene } from './shots.js';
import { createWorld, updateWorld } from './world.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.w;
canvas.height = VIEW.h;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ------------------------------------------------------------ tiny synth

let audioCtx = null;
let muted = false;

function audio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freqA, freqB, dur, type = 'sine', gain = 0.12, delay = 0) {
  const ac = audio();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqA, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, freqA, freqB, gain = 0.15, delay = 0) {
  const ac = audio();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freqA, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t0 + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

const SOUNDS = {
  thock: () => { tone(150, 90, 0.06, 'square', 0.05); noiseBurst(0.04, 900, 300, 0.05); },
  flip: () => tone(1150, 700, 0.025, 'square', 0.018),
  bumper: () => { tone(540, 240, 0.1, 'sine', 0.14); tone(1240, 900, 0.06, 'sine', 0.05); },
  sling: () => tone(210, 130, 0.07, 'square', 0.08),
  stone: () => tone(880, 840, 0.08, 'sine', 0.07),
  inlane: () => tone(660, 620, 0.06, 'sine', 0.06),
  target: () => { tone(320, 180, 0.09, 'square', 0.09); noiseBurst(0.06, 1400, 400, 0.06); },
  spinner: () => tone(1500, 1900, 0.05, 'sine', 0.045),
  dragon: () => { tone(84, 55, 0.38, 'sawtooth', 0.16); noiseBurst(0.3, 500, 120, 0.08); },
  rampstart: () => tone(280, 720, 0.2, 'sine', 0.07),
  ramp: () => tone(700, 1180, 0.13, 'sine', 0.09),
  lock: () => { tone(520, 520, 0.08, 'sine', 0.09); tone(780, 780, 0.1, 'sine', 0.09, 0.07); },
  multiball: () => {
    tone(523, 523, 0.1, 'square', 0.07);
    tone(659, 659, 0.1, 'square', 0.07, 0.09);
    tone(784, 784, 0.16, 'square', 0.08, 0.18);
  },
  jackpot: () => {
    tone(784, 784, 0.1, 'sine', 0.11);
    tone(988, 988, 0.1, 'sine', 0.11, 0.09);
    tone(1175, 1175, 0.1, 'sine', 0.11, 0.18);
    tone(1568, 1568, 0.22, 'sine', 0.12, 0.27);
  },
  eruption: () => {
    noiseBurst(0.95, 2600, 90, 0.3);
    tone(96, 30, 0.95, 'sawtooth', 0.24);
    tone(660, 990, 0.3, 'sine', 0.08, 0.1);
  },
  launch: () => { noiseBurst(0.16, 1800, 500, 0.12); tone(220, 540, 0.16, 'sine', 0.06); },
  drain: () => tone(390, 70, 0.32, 'sine', 0.11),
  save: () => { tone(660, 660, 0.09, 'sine', 0.1); tone(990, 990, 0.12, 'sine', 0.1, 0.09); },
  start: () => { tone(440, 440, 0.09, 'sine', 0.09); tone(660, 660, 0.09, 'sine', 0.09, 0.08); tone(880, 880, 0.13, 'sine', 0.09, 0.16); },
  gameover: () => { tone(330, 330, 0.16, 'sine', 0.1); tone(262, 262, 0.16, 'sine', 0.1, 0.15); tone(196, 180, 0.3, 'sine', 0.1, 0.3); },
};

function playEvents(world) {
  for (const name of world.events) {
    const fn = SOUNDS[name];
    if (fn) fn();
  }
  world.events.length = 0;
}

// ------------------------------------------------------------ boot / loop

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1) || 1;

let world;
let input = null;

if (shotName) {
  world = buildScene(shotName, seed);
  drawFrame(ctx, world);
  window.__krakatoa = { world };
  window.__shotReady = true;
} else {
  world = createWorld(seed);
  input = createInput(canvas, () => {
    const pb = world.balls.find((b) => b.onPlunger);
    const sp = pb ? toScreen(pb.x, pb.y) : { x: 0, y: 0 };
    return {
      state: world.state,
      onPlunger: !!pb,
      ballX: sp.x,
      ballY: sp.y,
    };
  });
  window.__krakatoa = { world, input };

  let lastStatus = '';
  function setStatus() {
    const s = world.state === 'playing'
      ? `Score ${world.score}. Ball ${world.ballNum} of 3. High score ${world.highScore}.${world.multiball ? ' Multiball!' : ''}`
      : world.state === 'over'
        ? `Game over. Final score ${world.score}. High score ${world.highScore}.`
        : `Krakatoa Rising. High score ${world.highScore}. Press Enter or click Play to start.`;
    if (s !== lastStatus) {
      lastStatus = s;
      if (statusEl) statusEl.textContent = s;
    }
  }

  let prev = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
    prev = now;
    if (input.take('mute')) muted = !muted;
    const inp = {
      left: input.held.left,
      right: input.held.right,
      plunger: input.held.plunger,
      confirm: input.take('confirm'),
      newGame: input.take('newGame'),
      pause: input.take('pause'),
    };
    updateWorld(world, inp, dt);
    playEvents(world);
    drawFrame(ctx, world);
    setStatus();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
