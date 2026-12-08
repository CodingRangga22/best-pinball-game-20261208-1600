// KRAKATOA RISING - drawing only: world state in, pixels out.
// Dark volcanic rock and glowing lava, thick outlines and big shapes, minimal
// text: everything on the table must still read when the frame is shrunk to
// a third of its size. The table fills the frame height on the left; the one
// side panel on the right carries the score and, per scene, the title or the
// buttons. No lists, no rules text, no fine print.

import {
  ARCH, BALL_R, BUMPERS, COL, CRATER, DRAGON_CHEST, DRAGON_HEAD, FIELD,
  FLIPPER, PANEL, PANEL_CX, RAMPS, SCORE, SLING_LEFT, SLING_RIGHT, STONES,
  TABLE, POSTS,
} from './config.js';
import { ACT_CONFIRM } from './input.js';
import { clamp, formatScore, mulberry32, randRange } from './random.js';

export const BTN_PLAY = { x: 986, y: 356, w: 240, h: 74 };
export const BTN_AGAIN = { x: 986, y: 556, w: 240, h: 74 };

export function buttonsFor(screen) {
  if (screen === 'title') return [{ ...BTN_PLAY, act: ACT_CONFIRM }];
  if (screen === 'over') return [{ ...BTN_AGAIN, act: ACT_CONFIRM }];
  return [];
}

// ------------------------------------------------------------- primitives --

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function label(ctx, str, x, y, size, fill, opts = {}) {
  ctx.font = `${opts.weight || 900} ${size}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = 'middle';
  if (opts.stroke) {
    ctx.lineWidth = opts.strokeW || Math.max(3, size / 7);
    ctx.strokeStyle = opts.stroke;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

function lavaGradient(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, COL.lavaBright);
  g.addColorStop(0.55, COL.lava);
  g.addColorStop(1, COL.lavaDeep);
  return g;
}

// Static rock texture, generated once from a fixed seed.
let rockDots = null;
function getRockDots() {
  if (rockDots) return rockDots;
  const rng = mulberry32(4242);
  rockDots = [];
  for (let i = 0; i < 170; i++) {
    rockDots.push({
      x: randRange(rng, TABLE.x + 14, TABLE.x + TABLE.w - 14),
      y: randRange(rng, TABLE.y + 14, TABLE.y + TABLE.h - 14),
      r: randRange(rng, 1, 3.4),
      a: randRange(rng, 0.05, 0.16),
    });
  }
  return rockDots;
}

// ----------------------------------------------------------------- table --

function drawTableBase(ctx, state) {
  // Rock slab with a glowing lava rim.
  rr(ctx, TABLE.x, TABLE.y, TABLE.w, TABLE.h, 26);
  ctx.fillStyle = COL.rockEdge;
  ctx.fill();
  rr(ctx, TABLE.x + 7, TABLE.y + 7, TABLE.w - 14, TABLE.h - 14, 21);
  ctx.fillStyle = COL.rock;
  ctx.fill();
  rr(ctx, TABLE.x + 7, TABLE.y + 7, TABLE.w - 14, TABLE.h - 14, 21);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = COL.lavaDeep;
  ctx.stroke();
  rr(ctx, TABLE.x + 12, TABLE.y + 12, TABLE.w - 24, TABLE.h - 24, 17);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,194,31,0.5)';
  ctx.stroke();

  // Rock texture speckle.
  ctx.fillStyle = '#e8dcc4';
  for (const d of getRockDots()) {
    ctx.globalAlpha = d.a;
    circle(ctx, d.x, d.y, d.r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Drifting embers behind everything on the table.
  for (const e of state.embers) {
    const flicker = 0.45 + 0.3 * Math.sin(state.time * 3 + e.sway * 3);
    ctx.globalAlpha = flicker;
    ctx.fillStyle = COL.lava;
    circle(ctx, e.x, e.y, e.r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The top arch, drawn as a lava-lit rock rim.
  ctx.beginPath();
  ctx.ellipse(ARCH.cx, ARCH.cy, ARCH.rx, ARCH.ry, 0, Math.PI, Math.PI * 2);
  ctx.lineWidth = 15;
  ctx.strokeStyle = '#241a12';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(ARCH.cx, ARCH.cy, ARCH.rx, ARCH.ry, 0, Math.PI, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,122,26,0.65)';
  ctx.stroke();

  // Launch lane divider highlight.
  ctx.beginPath();
  ctx.moveTo(FIELD.divider, 250);
  ctx.lineTo(FIELD.divider, 758);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#33241a';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(FIELD.laneRight, 258);
  ctx.lineTo(FIELD.laneRight, 758);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#33241a';
  ctx.stroke();
}

function bezierPoint(p0, c, p1, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

function drawRamps(ctx, state) {
  RAMPS.forEach((ramp, i) => {
    const pts = [];
    for (let k = 0; k <= 20; k++) pts.push(bezierPoint(ramp.p0, ramp.c, ramp.p1, k / 20));
    const flash = state.rampFlash[i] > 0 ? state.rampFlash[i] / 0.7 : 0;
    // Rock banks of the river.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f0a06';
    ctx.stroke();
    // The lava itself.
    ctx.lineWidth = 31;
    ctx.strokeStyle = flash > 0 ? COL.lavaBright : COL.lava;
    ctx.stroke();
    // Bright core.
    ctx.lineWidth = 11;
    ctx.strokeStyle = flash > 0 ? '#ffffff' : COL.lavaBright;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Chevron arrows pointing down the flow.
    ctx.fillStyle = 'rgba(42,14,2,0.85)';
    for (const t of [0.32, 0.55, 0.78]) {
      const p = bezierPoint(ramp.p0, ramp.c, ramp.p1, t);
      const q = bezierPoint(ramp.p0, ramp.c, ramp.p1, t + 0.03);
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-7, -8);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Entry mouth glow.
    const pulse = 0.6 + 0.4 * Math.sin(state.time * 2.4 + i * 2);
    ctx.globalAlpha = 0.5 * pulse + flash * 0.5;
    circle(ctx, ramp.entry.x, ramp.entry.y, 15);
    ctx.fillStyle = COL.lavaBright;
    ctx.fill();
    ctx.globalAlpha = 1;
  });
}

function drawStones(ctx, state) {
  STONES.forEach((s, i) => {
    const lit = state.stones[i].lit;
    circle(ctx, s.x, s.y, s.r + 4);
    ctx.fillStyle = '#0f0a06';
    ctx.fill();
    circle(ctx, s.x, s.y, s.r);
    if (lit) {
      const g = ctx.createRadialGradient(s.x, s.y - 5, 3, s.x, s.y, s.r);
      g.addColorStop(0, COL.lavaCore);
      g.addColorStop(0.5, COL.lavaBright);
      g.addColorStop(1, COL.lavaDeep);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = '#3a2a1a';
    }
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = lit ? COL.lavaBright : COL.magmaDim;
    ctx.stroke();
    label(ctx, s.letter, s.x, s.y + 1, 24, lit ? '#2a0e02' : COL.ashDim);
  });
  if (state.armed) {
    label(ctx, 'ERUPTION ARMED', FIELD.centreX, 552, 21, COL.lavaBright, { stroke: '#1a0b02' });
  }
}

function drawCraterPool(ctx, glow) {
  // Outer glow when the dragon's charge runs high.
  if (glow > 0.03) {
    const g = ctx.createRadialGradient(CRATER.x, CRATER.y, 10, CRATER.x, CRATER.y, 150);
    g.addColorStop(0, `rgba(255,122,26,${0.34 * glow})`);
    g.addColorStop(1, 'rgba(255,122,26,0)');
    ctx.fillStyle = g;
    circle(ctx, CRATER.x, CRATER.y, 150);
    ctx.fill();
  }
  circle(ctx, CRATER.x, CRATER.y, CRATER.r + 7);
  ctx.fillStyle = '#0f0a06';
  ctx.fill();
  circle(ctx, CRATER.x, CRATER.y, CRATER.r);
  ctx.fillStyle = '#2c1c10';
  ctx.fill();
  const g = ctx.createRadialGradient(CRATER.x, CRATER.y, 2, CRATER.x, CRATER.y, CRATER.r - 8);
  g.addColorStop(0, COL.lavaCore);
  g.addColorStop(0.45, COL.lavaBright);
  g.addColorStop(0.8, COL.lava);
  g.addColorStop(1, COL.lavaDeep);
  ctx.fillStyle = g;
  circle(ctx, CRATER.x, CRATER.y, CRATER.r - 9);
  ctx.fill();
  // Bubbling highlights.
  ctx.fillStyle = 'rgba(255,243,176,0.8)';
  circle(ctx, CRATER.x - 13, CRATER.y - 8, 4.5);
  ctx.fill();
  circle(ctx, CRATER.x + 11, CRATER.y + 10, 3.4);
  ctx.fill();
}

function drawDragon(ctx, state, glow) {
  const flash = state.dragonFlash > 0 ? state.dragonFlash / 0.3 : 0;

  // Tail sweeping out to the left of the coil, with a spade tip.
  poly(ctx, [
    { x: 392, y: 452 }, { x: 330, y: 472 }, { x: 282, y: 446 },
    { x: 296, y: 416 }, { x: 348, y: 424 }, { x: 398, y: 428 },
  ]);
  ctx.fillStyle = COL.dragonDark;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.dragonBelly;
  ctx.stroke();
  poly(ctx, [{ x: 284, y: 446 }, { x: 252, y: 428 }, { x: 258, y: 464 }]);
  ctx.fillStyle = COL.dragon;
  ctx.fill();

  // Wing fanning up-left of the coil.
  const wing = [
    { x: 428, y: 344 }, { x: 332, y: 232 }, { x: 356, y: 298 },
    { x: 380, y: 258 }, { x: 396, y: 320 }, { x: 412, y: 288 },
  ];
  poly(ctx, wing);
  ctx.fillStyle = COL.dragonDark;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.dragon;
  ctx.stroke();
  ctx.beginPath();
  for (const p of [wing[1], wing[3], wing[5]]) {
    ctx.moveTo(428, 344);
    ctx.lineTo(p.x, p.y);
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(217,107,43,0.6)';
  ctx.stroke();

  // Coiled body: two thick arcs wrapped around the crater.
  for (const [radius, w, col] of [[86, 24, COL.dragonDark], [86, 15, COL.dragon], [64, 20, COL.dragonDark], [64, 12, COL.dragon]]) {
    ctx.beginPath();
    ctx.arc(CRATER.x, CRATER.y, radius, Math.PI * 0.25, Math.PI * 1.92);
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.stroke();
  }
  // Belly plates along the outer coil.
  ctx.beginPath();
  for (let a = Math.PI * 0.45; a <= Math.PI * 1.8; a += Math.PI / 7) {
    const x1 = CRATER.x + Math.cos(a) * 79;
    const y1 = CRATER.y + Math.sin(a) * 79;
    const x2 = CRATER.x + Math.cos(a) * 93;
    const y2 = CRATER.y + Math.sin(a) * 93;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.dragonBelly;
  ctx.stroke();

  // Claws at the bottom of the coil.
  for (const cx of [424, 502]) {
    poly(ctx, [
      { x: cx - 13, y: 470 }, { x: cx + 13, y: 470 }, { x: cx, y: 492 },
    ]);
    ctx.fillStyle = COL.dragonDark;
    ctx.fill();
  }

  // Neck rising to the head.
  ctx.beginPath();
  ctx.moveTo(516, 372);
  ctx.quadraticCurveTo(552, 344, DRAGON_HEAD.x - 8, DRAGON_HEAD.y + 8);
  ctx.lineWidth = 30;
  ctx.lineCap = 'round';
  ctx.strokeStyle = COL.dragonDark;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(516, 372);
  ctx.quadraticCurveTo(552, 344, DRAGON_HEAD.x - 8, DRAGON_HEAD.y + 8);
  ctx.lineWidth = 19;
  ctx.strokeStyle = COL.dragon;
  ctx.stroke();

  // Head: a bold polygon skull facing right, horns swept back.
  poly(ctx, [
    { x: 556, y: 298 }, { x: 588, y: 288 }, { x: 614, y: 306 },
    { x: 620, y: 320 }, { x: 600, y: 330 }, { x: 607, y: 343 },
    { x: 578, y: 345 }, { x: 555, y: 331 }, { x: 547, y: 312 },
  ]);
  ctx.fillStyle = COL.dragon;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#2a0808';
  ctx.stroke();
  poly(ctx, [{ x: 562, y: 295 }, { x: 538, y: 266 }, { x: 574, y: 283 }]);
  ctx.fillStyle = COL.ash;
  ctx.fill();
  poly(ctx, [{ x: 586, y: 289 }, { x: 580, y: 260 }, { x: 600, y: 281 }]);
  ctx.fillStyle = COL.ash;
  ctx.fill();
  // Jaw line and teeth.
  ctx.beginPath();
  ctx.moveTo(566, 332);
  ctx.lineTo(604, 338);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2a0808';
  ctx.stroke();
  ctx.fillStyle = COL.ash;
  for (const tx of [578, 590, 601]) {
    poly(ctx, [{ x: tx, y: 336 }, { x: tx + 6, y: 336 }, { x: tx + 3, y: 345 }]);
    ctx.fill();
  }
  // The eye: always ember-lit, blazing as the charge builds.
  const eyeR = 4.5 + 2.5 * glow;
  ctx.save();
  ctx.shadowColor = COL.lava;
  ctx.shadowBlur = 6 + 20 * glow;
  circle(ctx, 590, 307, eyeR);
  ctx.fillStyle = glow > 0.6 ? '#ffffff' : COL.lavaBright;
  ctx.fill();
  ctx.restore();
  // The dragon's magma heart, glowing in its chest where the neck meets the coil.
  const hg = ctx.createRadialGradient(DRAGON_CHEST.x - 3, DRAGON_CHEST.y - 4, 2, DRAGON_CHEST.x, DRAGON_CHEST.y, 15);
  hg.addColorStop(0, COL.lavaCore);
  hg.addColorStop(0.55, COL.lavaBright);
  hg.addColorStop(1, COL.lavaDeep);
  circle(ctx, DRAGON_CHEST.x, DRAGON_CHEST.y, 13);
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#2a0808';
  ctx.stroke();

  if (flash > 0) {
    ctx.globalAlpha = flash * 0.55;
    circle(ctx, DRAGON_HEAD.x, DRAGON_HEAD.y, DRAGON_HEAD.r + 6);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    circle(ctx, DRAGON_CHEST.x, DRAGON_CHEST.y, DRAGON_CHEST.r + 5);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Fire breath during an eruption: a cone of flame from jaw to crater.
  if (state.eruptionT > 0) {
    const t = state.eruptionT;
    const a = Math.max(0, 1 - t / 1.1) * 0.8;
    const g = ctx.createLinearGradient(606, 338, CRATER.x, CRATER.y);
    g.addColorStop(0, `rgba(255,243,176,${a})`);
    g.addColorStop(0.5, `rgba(255,122,26,${a * 0.9})`);
    g.addColorStop(1, 'rgba(232,62,12,0)');
    poly(ctx, [
      { x: 606, y: 330 }, { x: CRATER.x - 26, y: CRATER.y - 30 },
      { x: CRATER.x + 10, y: CRATER.y + 26 }, { x: 604, y: 346 },
    ]);
    ctx.fillStyle = g;
    ctx.fill();
  }
}

function drawBumpers(ctx, state) {
  BUMPERS.forEach((bp, i) => {
    const flash = state.bumpers[i].flash > 0 ? state.bumpers[i].flash / 0.28 : 0;
    // Rock base.
    circle(ctx, bp.x, bp.y, bp.r + 4);
    ctx.fillStyle = '#0f0a06';
    ctx.fill();
    circle(ctx, bp.x, bp.y, bp.r);
    ctx.fillStyle = '#33241a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    // Volcano cone.
    poly(ctx, [
      { x: bp.x - 28, y: bp.y + 24 }, { x: bp.x + 28, y: bp.y + 24 },
      { x: bp.x + 13, y: bp.y - 17 }, { x: bp.x - 13, y: bp.y - 17 },
    ]);
    ctx.fillStyle = '#4a3220';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    // Lava cracks down the cone.
    ctx.beginPath();
    ctx.moveTo(bp.x - 4, bp.y - 12);
    ctx.lineTo(bp.x - 8, bp.y + 16);
    ctx.moveTo(bp.x + 7, bp.y - 12);
    ctx.lineTo(bp.x + 11, bp.y + 14);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = COL.lava;
    ctx.stroke();
    // The glowing pool on top.
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y - 18, 15, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0 ? '#ffffff' : COL.lavaBright;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y - 18, 8, 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0 ? '#ffffff' : COL.lava;
    ctx.fill();
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.75;
      circle(ctx, bp.x, bp.y, bp.r);
      ctx.fillStyle = COL.lavaCore;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, bp.r + 6 + (1 - flash) * 24, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = `rgba(255,194,31,${flash})`;
      ctx.stroke();
    }
  });
}

function drawSlingsAndPosts(ctx, state) {
  const slings = [SLING_LEFT, SLING_RIGHT];
  slings.forEach((tri, i) => {
    const flash = state.slingFlash[i] > 0 ? state.slingFlash[i] / 0.2 : 0;
    poly(ctx, tri);
    ctx.fillStyle = flash > 0 ? COL.lava : '#3a2a1a';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    poly(ctx, tri);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,122,26,0.55)';
    ctx.stroke();
  });
  for (const p of POSTS) {
    circle(ctx, p.x, p.y, p.r + 3);
    ctx.fillStyle = '#0f0a06';
    ctx.fill();
    circle(ctx, p.x, p.y, p.r);
    ctx.fillStyle = '#4a3220';
    ctx.fill();
    circle(ctx, p.x, p.y - 2, 3.5);
    ctx.fillStyle = COL.lava;
    ctx.fill();
  }
}

function drawFlippers(ctx, state) {
  for (const f of state.flippers) {
    const tipX = f.pivot.x + Math.cos(f.angle) * FLIPPER.len;
    const tipY = f.pivot.y + Math.sin(f.angle) * FLIPPER.len;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y);
    ctx.lineTo(tipX, tipY);
    ctx.lineWidth = FLIPPER.r * 2 + 7;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y);
    ctx.lineTo(tipX, tipY);
    ctx.lineWidth = FLIPPER.r * 2;
    ctx.strokeStyle = lavaGradient(ctx, f.pivot.y - 14, f.pivot.y + 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(f.pivot.x, f.pivot.y - 4);
    ctx.lineTo(tipX, tipY - 4);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,243,176,0.75)';
    ctx.stroke();
    circle(ctx, f.pivot.x, f.pivot.y, 7);
    ctx.fillStyle = '#1a0f08';
    ctx.fill();
  }
  label(ctx, 'DRAIN', FIELD.centreX, 772, 15, COL.ashDim);
}

function drawPlunger(ctx, state) {
  const charge = state.screen === 'play' && state.ball.mode === 'lane' ? state.plungerCharge : 0;
  const top = 744 + charge * 12;
  // Spring coils under the ball.
  ctx.beginPath();
  const coils = 5;
  for (let i = 0; i <= coils * 2; i++) {
    const y = top + ((764 - top) / (coils * 2)) * i;
    const x = 894 + (i % 2 === 0 ? -9 : 9);
    if (i === 0) ctx.moveTo(894, top);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = COL.ashDim;
  ctx.stroke();
  // Plunger plate the ball rests on.
  rr(ctx, 878, top - 6, 32, 7, 3);
  ctx.fillStyle = COL.lavaDeep;
  ctx.fill();
}

function drawBall(ctx, state) {
  const b = state.ball;
  // Fire trail: tapering flame circles along the ball's recent path.
  const trailCols = ['#e83e0c', '#ff7a1a', '#ffc21f'];
  b.trail.forEach((p, i) => {
    const f = 1 - i / (b.trail.length + 1);
    ctx.globalAlpha = 0.55 * f;
    ctx.fillStyle = trailCols[Math.min(2, Math.floor(i / 3))];
    circle(ctx, p.x, p.y, BALL_R * (0.35 + 0.6 * f));
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  // The molten ball itself.
  const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, BALL_R + 1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, COL.lavaCore);
  g.addColorStop(0.7, COL.lava);
  g.addColorStop(1, '#a32a04');
  circle(ctx, b.x, b.y, BALL_R);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2a0e02';
  ctx.stroke();
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    const f = 1 - p.life / p.ttl;
    ctx.globalAlpha = f;
    ctx.fillStyle = p.colour;
    circle(ctx, p.x, p.y, p.r * (0.5 + 0.5 * f));
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTableText(ctx, state) {
  if (state.screen !== 'play') return;
  // Flash announcements take the announcement slot; otherwise a live combo
  // multiplier shows there, big, clear of flippers and the dragon.
  if (state.flash) {
    const f = state.flash;
    const env = Math.min(1, f.t / 0.08, (f.ttl - f.t) / 0.25);
    ctx.globalAlpha = clamp(env, 0, 1);
    label(ctx, f.text, FIELD.centreX, 628, 46, COL.lavaBright, { stroke: '#1a0b02', strokeW: 9 });
    ctx.globalAlpha = 1;
  } else if (state.multiplier >= 2) {
    const a = clamp(state.comboTimer / 1.2, 0.25, 1);
    ctx.globalAlpha = a;
    label(ctx, `COMBO x${state.multiplier}`, FIELD.centreX, 628, 46, COL.lavaBright, { stroke: '#1a0b02', strokeW: 9 });
    ctx.globalAlpha = 1;
  }
  if (state.saveTimer > 0 && state.ball.mode === 'play') {
    label(ctx, 'BALL SAVE', FIELD.centreX, 120, 22, COL.lavaCore, { stroke: '#1a0b02', strokeW: 6 });
  }
}

// ----------------------------------------------------------------- panel --

function drawPanelBase(ctx) {
  rr(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 22);
  ctx.fillStyle = COL.rockPanel;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.magmaDim;
  ctx.stroke();
}

function drawButton(ctx, rect, text, size) {
  rr(ctx, rect.x, rect.y, rect.w, rect.h, 16);
  ctx.fillStyle = lavaGradient(ctx, rect.y, rect.y + rect.h);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#2a0e02';
  ctx.stroke();
  label(ctx, text, rect.x + rect.w / 2, rect.y + rect.h / 2 + 2, size, '#2a0e02');
}

function drawScoreBlock(ctx, state, y) {
  label(ctx, 'SCORE', PANEL_CX, y, 21, COL.ashDim);
  label(ctx, formatScore(state.score), PANEL_CX, y + 58, 66, COL.gold, { stroke: '#1a0b02', strokeW: 8 });
}

function drawHighScore(ctx, state, y, size) {
  label(ctx, 'HIGH SCORE', PANEL_CX, y, 19, COL.ashDim);
  label(ctx, formatScore(state.highScore), PANEL_CX, y + 40, size || 38, COL.ash);
}

function drawPanel(ctx, state) {
  drawPanelBase(ctx);
  if (state.screen === 'title') {
    label(ctx, 'KRAKATOA', PANEL_CX, 108, 42, COL.ash, { stroke: '#0a0603', strokeW: 7 });
    const g = lavaGradient(ctx, 130, 205);
    label(ctx, 'RISING', PANEL_CX, 168, 60, g, { stroke: '#0a0603', strokeW: 8 });
    ctx.beginPath();
    ctx.moveTo(PANEL.x + 34, 224);
    ctx.lineTo(PANEL.x + PANEL.w - 34, 224);
    ctx.lineWidth = 3;
    ctx.strokeStyle = COL.lavaDeep;
    ctx.stroke();
    drawScoreBlock(ctx, state, 262);
    drawButton(ctx, BTN_PLAY, 'PLAY', 36);
    drawHighScore(ctx, state, 500, 40);
    label(ctx, 'HOLD SPACE TO LAUNCH', PANEL_CX, 668, 16, COL.ashDim, { weight: 700 });
    label(ctx, 'ARROWS TO FLIP', PANEL_CX, 696, 16, COL.ashDim, { weight: 700 });
    return;
  }
  if (state.screen === 'over') {
    label(ctx, 'GAME OVER', PANEL_CX, 96, 38, COL.ash, { stroke: '#0a0603', strokeW: 7 });
    label(ctx, 'FINAL SCORE', PANEL_CX, 168, 20, COL.ashDim);
    label(ctx, formatScore(state.score), PANEL_CX, 228, 70, COL.gold, { stroke: '#1a0b02', strokeW: 8 });
    if (state.newRecord) {
      rr(ctx, PANEL.x + 22, 292, PANEL.w - 44, 54, 12);
      ctx.fillStyle = lavaGradient(ctx, 292, 346);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#2a0e02';
      ctx.stroke();
      label(ctx, 'NEW HIGH SCORE', PANEL_CX, 320, 25, '#2a0e02');
    }
    drawHighScore(ctx, state, 396, 40);
    label(ctx, `BALL ${state.ballNum} / 3`, PANEL_CX, 500, 24, COL.ashDim);
    drawButton(ctx, BTN_AGAIN, 'PLAY AGAIN', 31);
    return;
  }
  // In play.
  drawScoreBlock(ctx, state, 78);
  if (state.multiplier >= 2) {
    label(ctx, `COMBO x${state.multiplier}`, PANEL_CX, 226, 30, COL.lavaBright, { stroke: '#1a0b02', strokeW: 6 });
  }
  drawHighScore(ctx, state, 300, 38);
  label(ctx, `BALL ${state.ballNum} / 3`, PANEL_CX, 428, 30, COL.ash);
  // Dragon charge pips: five stones that fill as the dragon heats up.
  for (let i = 0; i < 5; i++) {
    const x = PANEL_CX + (i - 2) * 40;
    circle(ctx, x, 486, 11);
    ctx.fillStyle = i < state.charge ? COL.lava : '#3a2a1a';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = i < state.charge ? COL.lavaBright : COL.magmaDim;
    ctx.stroke();
  }
  if (state.armed) {
    rr(ctx, PANEL.x + 22, 540, PANEL.w - 44, 50, 12);
    ctx.fillStyle = lavaGradient(ctx, 540, 590);
    ctx.fill();
    label(ctx, 'ERUPTION ARMED', PANEL_CX, 566, 23, '#2a0e02');
  } else if (state.saveTimer > 0 && state.ball.mode === 'play') {
    label(ctx, 'BALL SAVE ACTIVE', PANEL_CX, 566, 20, COL.lavaCore);
  }
  label(ctx, 'KRAKATOA RISING', PANEL_CX, 724, 17, COL.ashDim, { weight: 700 });
}

// ------------------------------------------------------------------ main --

export function render(ctx, state) {
  ctx.fillStyle = COL.bg;
  ctx.fillRect(0, 0, 1280, 800);

  const glow = clamp(state.charge / 5, 0, 1) * 0.85 + (state.armed ? 0.15 : 0) + state.craterFlash * 0.4;

  drawTableBase(ctx, state);
  drawRamps(ctx, state);
  drawCraterPool(ctx, clamp(glow, 0, 1));
  drawDragon(ctx, state, clamp(glow, 0, 1));
  drawStones(ctx, state);
  drawBumpers(ctx, state);
  drawSlingsAndPosts(ctx, state);
  drawPlunger(ctx, state);
  drawFlippers(ctx, state);
  drawBall(ctx, state);
  drawParticles(ctx, state);
  drawTableText(ctx, state);
  drawPanel(ctx, state);

  if (state.paused) {
    ctx.fillStyle = 'rgba(9,5,3,0.55)';
    rr(ctx, TABLE.x, TABLE.y, TABLE.w, TABLE.h, 26);
    ctx.fill();
    label(ctx, 'PAUSED', FIELD.centreX, 400, 56, COL.ash, { stroke: '#0a0603', strokeW: 9 });
  }
}

// Referenced for the score table in the dossier outline.
export const TABLE_SCORE_VALUES = SCORE;
