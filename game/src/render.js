// KRAKATOA RISING - drawing only: world state in, pixels out.
// Dark volcanic rock and glowing lava, thick outlines and big shapes, minimal
// text: everything on the table must still read when the frame is shrunk to
// a third of its size. The table fills the frame height on the left; the one
// side panel on the right carries the score and, per scene, the title or the
// buttons. No lists, no rules text, no fine print.
//
// The centrepiece is a volcano, not an orb: a broad dark-rock cone with a
// jagged crater mouth of molten lava at its top, and the dragon coiled around
// the cone's base and slope, its neck rising beside the crater.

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

// The crater mouth sits just above the crater's collision heart: the lava
// the player sees is the lava the ball can fall into.
const MOUTH = { x: CRATER.x, y: CRATER.y - 12 };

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

function line(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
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

// A closed rocky blob: points around an ellipse whose radii wobble by the
// given jitter table, so rims and lava pools never read as perfect circles.
function jaggedBlob(ctx, cx, cy, rx, ry, jitters, phase = 0) {
  const n = jitters.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = ((i + phase) / n) * Math.PI * 2;
    const j = jitters[i % n];
    const x = cx + Math.cos(a) * rx * j;
    const y = cy + Math.sin(a) * ry * j;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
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

// Broken rock shards and thin lava cracks scattered over the lower-mid
// floor, between the MAGMA stones and the slingshots. Pure decoration: the
// ball rolls over them, and they keep clear of the announcement slot.
const FLOOR_SHARDS = [
  [{ x: 136, y: 574 }, { x: 150, y: 554 }, { x: 166, y: 568 }, { x: 158, y: 582 }, { x: 142, y: 582 }],
  [{ x: 184, y: 608 }, { x: 198, y: 592 }, { x: 212, y: 604 }, { x: 204, y: 614 }, { x: 190, y: 614 }],
  [{ x: 314, y: 597 }, { x: 325, y: 585 }, { x: 335, y: 594 }, { x: 329, y: 601 }, { x: 320, y: 601 }],
  [{ x: 592, y: 603 }, { x: 603, y: 591 }, { x: 613, y: 600 }, { x: 607, y: 607 }, { x: 598, y: 607 }],
  [{ x: 662, y: 564 }, { x: 678, y: 546 }, { x: 692, y: 560 }, { x: 684, y: 572 }, { x: 668, y: 572 }],
  [{ x: 770, y: 598 }, { x: 784, y: 582 }, { x: 798, y: 594 }, { x: 790, y: 604 }, { x: 776, y: 604 }],
];
const FLOOR_CRACKS = [
  [{ x: 98, y: 548 }, { x: 112, y: 557 }, { x: 106, y: 570 }, { x: 118, y: 580 }],
  [{ x: 298, y: 546 }, { x: 310, y: 553 }, { x: 304, y: 564 }],
  [{ x: 706, y: 546 }, { x: 718, y: 554 }, { x: 712, y: 566 }],
  [{ x: 838, y: 600 }, { x: 826, y: 610 }, { x: 832, y: 622 }],
];

function drawFloorDecor(ctx) {
  for (const shard of FLOOR_SHARDS) {
    poly(ctx, shard);
    ctx.fillStyle = '#241a10';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    // One lava-lit edge per shard.
    ctx.beginPath();
    ctx.moveTo(shard[0].x, shard[0].y);
    ctx.lineTo(shard[1].x, shard[1].y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(232,62,12,0.55)';
    ctx.stroke();
  }
  for (const crack of FLOOR_CRACKS) {
    line(ctx, crack);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(232,62,12,0.6)';
    ctx.stroke();
    line(ctx, crack);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,122,26,0.85)';
    ctx.stroke();
  }
}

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

  // Shards and hairline lava cracks on the lower-mid floor.
  drawFloorDecor(ctx);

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

// ------------------------------------------------------------ centrepiece --
// The volcano and its dragon, drawn back to front: halo, tail and wing
// behind the cone, the cone and its crater mouth, then the dragon's body
// wrapped over the cone's front, its neck and head last.

const RIM_JITTERS = [1.0, 0.85, 1.08, 0.9, 1.05, 0.86, 1.1, 0.88, 1.02, 0.83, 1.06, 0.93];
const POOL_JITTERS = [1.0, 0.86, 1.07, 0.9, 1.04, 0.88, 1.02, 0.92];

// The cone's silhouette: a broad mountain with a rocky, uneven outline.
const CONE_PTS = [
  { x: 410, y: 388 }, { x: 394, y: 412 }, { x: 372, y: 438 },
  { x: 354, y: 460 }, { x: 334, y: 478 }, { x: 344, y: 487 },
  { x: 436, y: 489 }, { x: 524, y: 487 }, { x: 592, y: 483 },
  { x: 574, y: 458 }, { x: 556, y: 434 }, { x: 542, y: 412 },
  { x: 524, y: 390 },
];

// Hairline lava cracks running down the cone's face.
const CONE_CRACKS = [
  [{ x: 438, y: 404 }, { x: 430, y: 428 }, { x: 440, y: 450 }, { x: 434, y: 470 }],
  [{ x: 486, y: 406 }, { x: 494, y: 430 }, { x: 486, y: 454 }, { x: 492, y: 474 }],
  [{ x: 398, y: 420 }, { x: 390, y: 442 }, { x: 396, y: 462 }],
];
// Two thin lava streams that spill from the rim and pool at the base.
const CONE_STREAMS = [
  { pts: [{ x: 452, y: 402 }, { x: 446, y: 426 }, { x: 454, y: 450 }, { x: 448, y: 472 }], pool: { x: 448, y: 480, rx: 9, ry: 4 } },
  { pts: [{ x: 506, y: 400 }, { x: 514, y: 420 }, { x: 508, y: 440 }], pool: { x: 508, y: 448, rx: 7, ry: 3.5 } },
];

function drawCraterHalo(ctx, glow) {
  if (glow <= 0.03) return;
  const g = ctx.createRadialGradient(MOUTH.x, MOUTH.y, 8, MOUTH.x, MOUTH.y, 175);
  g.addColorStop(0, `rgba(255,122,26,${0.30 * glow})`);
  g.addColorStop(1, 'rgba(255,122,26,0)');
  ctx.fillStyle = g;
  circle(ctx, MOUTH.x, MOUTH.y, 175);
  ctx.fill();
}

function drawDragonTail(ctx) {
  // Tail sweeping out to the left, its root tucked behind the cone, ending
  // in a spade tip.
  poly(ctx, [
    { x: 402, y: 452 }, { x: 332, y: 474 }, { x: 284, y: 448 },
    { x: 298, y: 418 }, { x: 350, y: 426 }, { x: 400, y: 430 },
  ]);
  ctx.fillStyle = COL.dragonDark;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.dragonBelly;
  ctx.stroke();
  poly(ctx, [{ x: 284, y: 446 }, { x: 252, y: 428 }, { x: 258, y: 464 }]);
  ctx.fillStyle = COL.dragon;
  ctx.fill();
}

function drawDragonWing(ctx) {
  // A proper bat wing: one pointed tip at the top, a smooth leading edge,
  // and a trailing edge that sags into three soft scallops between the
  // finger tips. The root runs down behind the cone's shoulder.
  const root = { x: 436, y: 362 };
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(430, 332);
    ctx.quadraticCurveTo(352, 258, 348, 238); // leading edge up to the tip
    ctx.quadraticCurveTo(356, 254, 382, 248); // first scallop sag
    ctx.quadraticCurveTo(392, 276, 408, 268); // second finger and sag
    ctx.quadraticCurveTo(414, 296, 426, 300); // third finger and sag
    ctx.lineTo(442, 398); // inner edge, tucked behind the cone
    ctx.closePath();
  };
  path();
  ctx.fillStyle = COL.dragonDark;
  ctx.fill();
  // The membrane: the same shape shrunk toward the root, one tone lighter.
  ctx.save();
  ctx.translate(root.x, root.y);
  ctx.scale(0.8, 0.8);
  ctx.translate(-root.x, -root.y);
  path();
  ctx.fillStyle = COL.dragon;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  // Finger struts radiating from the root.
  ctx.beginPath();
  for (const f of [{ x: 382, y: 248 }, { x: 408, y: 268 }, { x: 426, y: 300 }]) {
    ctx.moveTo(root.x, 352);
    ctx.lineTo(f.x, f.y);
  }
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(217,107,43,0.55)';
  ctx.stroke();
  path();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(217,107,43,0.8)';
  ctx.stroke();
}

function drawVolcanoCone(ctx) {
  poly(ctx, CONE_PTS);
  ctx.fillStyle = '#2f2013';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#0a0603';
  ctx.stroke();
  // A shadow facet down the left slope.
  poly(ctx, [
    { x: 410, y: 388 }, { x: 394, y: 412 }, { x: 372, y: 438 },
    { x: 354, y: 460 }, { x: 334, y: 478 }, { x: 366, y: 484 },
    { x: 396, y: 438 }, { x: 406, y: 404 },
  ]);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();
  // Short rock shading strokes on the right slope.
  ctx.beginPath();
  ctx.moveTo(528, 420);
  ctx.lineTo(548, 448);
  ctx.moveTo(514, 446);
  ctx.lineTo(530, 470);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.stroke();

  // Lava cracks and streams over the cone's face.
  for (const crack of CONE_CRACKS) {
    line(ctx, crack);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(232,62,12,0.75)';
    ctx.stroke();
    line(ctx, crack);
    ctx.lineWidth = 2;
    ctx.strokeStyle = COL.lava;
    ctx.stroke();
  }
  for (const s of CONE_STREAMS) {
    line(ctx, s.pts);
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = COL.lavaDeep;
    ctx.stroke();
    line(ctx, s.pts);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = COL.lava;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(s.pool.x, s.pool.y, s.pool.rx, s.pool.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = COL.lava;
    ctx.fill();
  }
}

function drawCraterMouth(ctx) {
  // The rocky rim: a jagged ring, never a perfect circle.
  jaggedBlob(ctx, MOUTH.x, MOUTH.y, 57, 21, RIM_JITTERS);
  ctx.fillStyle = '#17100b';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0a0603';
  ctx.stroke();
  // The inner crater wall.
  jaggedBlob(ctx, MOUTH.x, MOUTH.y, 48, 17, RIM_JITTERS, 0.5);
  ctx.fillStyle = '#3a2415';
  ctx.fill();
  // The molten lava itself, in its own irregular pool.
  const g = ctx.createRadialGradient(MOUTH.x - 6, MOUTH.y - 3, 2, MOUTH.x, MOUTH.y, 42);
  g.addColorStop(0, COL.lavaCore);
  g.addColorStop(0.45, COL.lavaBright);
  g.addColorStop(0.78, COL.lava);
  g.addColorStop(1, COL.lavaDeep);
  jaggedBlob(ctx, MOUTH.x, MOUTH.y, 41, 13.5, RIM_JITTERS, 4);
  ctx.fillStyle = g;
  ctx.fill();
  // A small hot heart, off-centre, and two rising bubbles.
  jaggedBlob(ctx, MOUTH.x - 7, MOUTH.y - 1, 17, 5.5, POOL_JITTERS, 2);
  ctx.fillStyle = 'rgba(255,243,176,0.9)';
  ctx.fill();
  ctx.fillStyle = 'rgba(255,243,176,0.8)';
  circle(ctx, MOUTH.x + 15, MOUTH.y + 4, 2.6);
  ctx.fill();
  circle(ctx, MOUTH.x + 4, MOUTH.y - 6, 1.9);
  ctx.fill();
}

function drawDragonBody(ctx, state, glow) {
  const flash = state.dragonFlash > 0 ? state.dragonFlash / 0.3 : 0;

  // The body wrapped over the cone's front: two thick elliptical bands,
  // squashed flat so they hug the mountain instead of ringing a sphere.
  // The upper band spirals up toward the neck on the right.
  for (const band of [
    { cy: 419, rx: 99, ry: 22, a0: 0.04, a1: 0.72, wDark: 23, wRed: 14 },
    { cy: 452, rx: 140, ry: 31, a0: 0.06, a1: 0.94, wDark: 26, wRed: 16 },
  ]) {
    ctx.beginPath();
    ctx.ellipse(MOUTH.x, band.cy, band.rx, band.ry, 0, Math.PI * band.a0, Math.PI * band.a1);
    ctx.lineWidth = band.wDark;
    ctx.strokeStyle = COL.dragonDark;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(MOUTH.x, band.cy, band.rx, band.ry, 0, Math.PI * band.a0, Math.PI * band.a1);
    ctx.lineWidth = band.wRed;
    ctx.strokeStyle = COL.dragon;
    ctx.stroke();
  }
  // Belly plates across the main band.
  ctx.beginPath();
  for (let a = Math.PI * 0.24; a <= Math.PI * 0.78; a += Math.PI / 15) {
    const x1 = MOUTH.x + Math.cos(a) * 132;
    const y1 = 452 + Math.sin(a) * 27;
    const x2 = MOUTH.x + Math.cos(a) * 148;
    const y2 = 452 + Math.sin(a) * 35;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = COL.dragonBelly;
  ctx.stroke();

  // Claws gripping the cone's base.
  for (const cx of [424, 502]) {
    poly(ctx, [
      { x: cx - 13, y: 472 }, { x: cx + 13, y: 472 }, { x: cx, y: 496 },
    ]);
    ctx.fillStyle = COL.dragonDark;
    ctx.fill();
  }

  // Shoulder and neck rising beside the crater to the head.
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(548, 418);
  ctx.quadraticCurveTo(566, 352, DRAGON_HEAD.x - 6, DRAGON_HEAD.y + 8);
  ctx.lineWidth = 33;
  ctx.strokeStyle = COL.dragonDark;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(548, 418);
  ctx.quadraticCurveTo(566, 352, DRAGON_HEAD.x - 6, DRAGON_HEAD.y + 8);
  ctx.lineWidth = 21;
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
  // The dragon's magma heart, glowing in its chest at the crater's rim.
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
    const g = ctx.createLinearGradient(606, 338, MOUTH.x, MOUTH.y);
    g.addColorStop(0, `rgba(255,243,176,${a})`);
    g.addColorStop(0.5, `rgba(255,122,26,${a * 0.9})`);
    g.addColorStop(1, 'rgba(232,62,12,0)');
    poly(ctx, [
      { x: 606, y: 330 }, { x: MOUTH.x - 33, y: MOUTH.y - 24 },
      { x: MOUTH.x + 9, y: MOUTH.y + 22 }, { x: 604, y: 346 },
    ]);
    ctx.fillStyle = g;
    ctx.fill();
  }
}

function drawCenterpiece(ctx, state, glow) {
  drawCraterHalo(ctx, glow);
  drawDragonTail(ctx);
  drawDragonWing(ctx);
  drawVolcanoCone(ctx);
  drawCraterMouth(ctx);
  drawDragonBody(ctx, state, glow);
}

// -------------------------------------------------------------- bumpers --

function drawBumpers(ctx, state) {
  BUMPERS.forEach((bp, i) => {
    const flash = state.bumpers[i].flash > 0 ? state.bumpers[i].flash / 0.28 : 0;
    // Soft shadow under the little volcano.
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y + 27, 37, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    // The cone: a wide base and a rocky, uneven silhouette.
    poly(ctx, [
      { x: bp.x - 34, y: bp.y + 26 }, { x: bp.x - 18, y: bp.y + 24 },
      { x: bp.x + 4, y: bp.y + 27 }, { x: bp.x + 34, y: bp.y + 25 },
      { x: bp.x + 24, y: bp.y + 2 }, { x: bp.x + 14, y: bp.y - 16 },
      { x: bp.x - 14, y: bp.y - 16 }, { x: bp.x - 24, y: bp.y },
    ]);
    ctx.fillStyle = '#4a3220';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    // A lava crack down the left slope.
    line(ctx, [
      { x: bp.x - 8, y: bp.y - 10 }, { x: bp.x - 12, y: bp.y + 4 }, { x: bp.x - 9, y: bp.y + 16 },
    ]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = COL.lava;
    ctx.stroke();
    // A lava drip spilling from the rim down the cone's front.
    const drip = [
      { x: bp.x + 4, y: bp.y - 12 }, { x: bp.x + 7, y: bp.y - 1 },
      { x: bp.x + 3, y: bp.y + 9 }, { x: bp.x + 5, y: bp.y + 17 },
    ];
    line(ctx, drip);
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = COL.lavaDeep;
    ctx.stroke();
    line(ctx, drip);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = COL.lava;
    ctx.stroke();
    circle(ctx, bp.x + 5, bp.y + 19, 2.6);
    ctx.fillStyle = COL.lavaBright;
    ctx.fill();
    // The jagged crater rim, with the glowing pool inset.
    jaggedBlob(ctx, bp.x, bp.y - 17, 15.5, 6.5, POOL_JITTERS, i * 3);
    ctx.fillStyle = '#1c110a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a0603';
    ctx.stroke();
    jaggedBlob(ctx, bp.x, bp.y - 17, 10, 4.2, POOL_JITTERS, i * 3 + 2);
    ctx.fillStyle = flash > 0 ? '#ffffff' : COL.lavaBright;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bp.x - 2, bp.y - 18, 4.5, 2, 0, 0, Math.PI * 2);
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
  // The drain label, big and bright enough to survive shrinking.
  label(ctx, 'DRAIN', FIELD.centreX, 770, 19, COL.ash, { stroke: '#1a0b02', strokeW: 4 });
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
  drawCenterpiece(ctx, state, clamp(glow, 0, 1));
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
