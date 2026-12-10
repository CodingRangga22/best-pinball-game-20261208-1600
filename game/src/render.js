// KRAKATOA RISING - the 3D renderer. Every gameplay object is defined
// in TABLE coordinates in config.js / world.js; this file projects those
// coordinates through ONE perspective projection and draws the approved
// composition: a volcanic island table in a dark blue sea, a dragon
// boss at the far end, crater bumpers, floating ramps that sweep behind
// the dragon, lettered drop plates, a spinner, rollover discs, a LOCK
// dock, red slingshots, straight inlane rails and wide-spaced flippers
// over a lava drain - flanked by the title/missions panel and the
// score panel. Perspective is a drawing transform only: an object is
// always drawn at the projection of its physics position.
//
// The three scenes (start, play, end) and live play all render through
// this same table.

import {
  ARCH, BALL_R, BUMPERS, BUMPER_R, CENTER_POST, DISCS, DISC_R, DIVIDER_X,
  DRAIN, FLIPPERS, GUIDE_LAMPS, INLANES, LEFT_PANEL, LOCK, MOUTH,
  MULT_INSERTS, PANEL_BUTTON, PLATES, PLUNGER, POSTS, RAMPS, RIGHT_PANEL,
  SEGMENTS, SPINNER, WALL_R,
} from './config.js';
import { TAU, clamp, lerp, mulberry32, formatScore } from './random.js';
import { comboMult, healthFrac, missions } from './world.js';

// ------------------------------------------------------------ projection
// Table (x: 0..600 across, y: 0..780 down) -> (u: -1..1, t: 0 far..1
// near) -> screen. Rows compress toward the far wall; every object
// shrinks with distance. The frame pass widened the panels' middle
// zone and stretched this projection over it: the floor now spans the
// full frame height (y 168..800) and the full 704 px between the
// panels at the near edge. The dragon scenery lifts a few pixels with
// it (DRAGON_LIFT) so its jaw keeps the same clearance over the
// mouth target the taller table would otherwise swallow.

const CX = 640;
const Y_FAR = 168;
const Y_NEAR = 800;

function yAt(t) { return Y_FAR + (Y_NEAR - Y_FAR) * Math.pow(t, 1.45); }
function halfWAt(t) { return 168 + 184 * t; }
function scaleAt(t) { return 0.51 + 0.70 * t; }
function hScale(t) { return halfWAt(t) / 300; }
function vScale(t) {
  const tt = Math.max(t, 0.02);
  // The vertical squash grows by the same factor the horizontal scale
  // grew by in the frame pass, so every ellipse keeps its old aspect
  // ratio - the table is bigger, never distorted.
  return 1.0835 * Math.pow(tt, 0.45) * ((168 + 184 * t) / (150 + 158 * t));
}
function project(u, t) { return { x: CX + u * halfWAt(t), y: yAt(t) }; }

export function toScreen(x, y) {
  return project((x - 300) / 300, clamp(y / 780, 0, 1));
}
function tOf(y) { return clamp(y / 780, 0, 1); }
// A floor point raised h table units into the air at that depth.
function lifted(x, y, h) {
  const p = toScreen(x, y);
  return { x: p.x, y: p.y - h * scaleAt(tOf(y)) * 1.15 };
}

function edgePoints(u, t0, t1, steps = 24) {
  const pts = [];
  for (let i = 0; i <= steps; i++) pts.push(project(u, t0 + (t1 - t0) * (i / steps)));
  return pts;
}

function trace(ctx, pts, close = true) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  if (close) ctx.closePath();
}

function fillPoly(ctx, pts, fill) {
  trace(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipsePath(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
}

function tableOutline(uOut) {
  const pts = [];
  pts.push(...edgePoints(-uOut, 0, 1));
  for (let i = 1; i <= 10; i++) pts.push(project(-uOut + (2 * uOut * i) / 10, 1));
  pts.push(...edgePoints(uOut, 1, 0));
  return pts;
}

// ------------------------------------------------------------ sunset sky
// Preview variant: the blue sea behind the table becomes a burnt-orange
// sunset sky with two erupting volcano silhouettes framing the dragon.
// The gradient stays dark low down so the table, ball and lamps keep
// their contrast; the volcanoes sit in the gaps between the panels and
// the table, never under panel text or the title.

function drawVolcano(ctx, rng, cx, peakY, baseY, halfBase) {
  const craterHalf = halfBase * 0.16;
  // Smoke plume: soft stacked puffs drifting up and sideways.
  for (let i = 0; i < 9; i++) {
    const f = i / 8;
    const px = cx + f * halfBase * 0.55;
    const py = peakY - 14 - f * 74;
    const pr = 13 + f * 30;
    const pg = ctx.createRadialGradient(px, py, 1, px, py, pr);
    pg.addColorStop(0, `rgba(70,44,34,${0.34 - f * 0.16})`);
    pg.addColorStop(1, 'rgba(70,44,34,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, TAU);
    ctx.fill();
  }
  // Cone silhouette with a jagged rim.
  const pts = [];
  const steps = 7;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    pts.push({
      x: cx - halfBase + (halfBase - craterHalf) * f,
      y: baseY - (baseY - peakY) * Math.pow(f, 1.35) + (i > 0 && i < steps ? (rng() - 0.5) * 7 : 0),
    });
  }
  for (let i = steps; i >= 0; i--) {
    const f = i / steps;
    pts.push({
      x: cx + halfBase - (halfBase - craterHalf) * f,
      y: baseY - (baseY - peakY) * Math.pow(f, 1.35) + (i > 0 && i < steps ? (rng() - 0.5) * 7 : 0),
    });
  }
  const g = ctx.createLinearGradient(0, peakY, 0, baseY);
  g.addColorStop(0, '#3a1608');
  g.addColorStop(1, '#170a04');
  fillPoly(ctx, pts, g);
  // Glowing crater mouth.
  ctx.save();
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.ellipse(cx, peakY + 2, craterHalf, craterHalf * 0.30, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff0c0';
  ctx.beginPath();
  ctx.ellipse(cx, peakY + 2, craterHalf * 0.55, craterHalf * 0.17, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Thin lava streams down both slopes.
  ctx.save();
  ctx.shadowColor = '#ff5a00';
  ctx.shadowBlur = 7;
  for (const dir of [-1, 1]) {
    for (let s = 0; s < 2; s++) {
      let x = cx + dir * craterHalf * (0.4 + s * 0.45);
      let y = peakY + 6;
      ctx.strokeStyle = s === 0 ? 'rgba(255,150,40,0.9)' : 'rgba(255,110,20,0.55)';
      ctx.lineWidth = s === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 5;
      for (let k = 0; k < segs; k++) {
        x += dir * halfBase * (0.10 + rng() * 0.05);
        y += (baseY - peakY) * (0.13 + rng() * 0.05);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSea(ctx, rng) {
  const g = ctx.createLinearGradient(0, 0, 0, 800);
  g.addColorStop(0, '#2e0f04');
  g.addColorStop(0.30, '#8a3208');
  g.addColorStop(0.52, '#c25a10');
  g.addColorStop(0.72, '#5c2006');
  g.addColorStop(1, '#1c0803');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 800);
  // Low sun glow behind the dragon, kept dim so the head stays readable.
  const sun = ctx.createRadialGradient(CX, 210, 10, CX, 210, 340);
  sun.addColorStop(0, 'rgba(255,170,70,0.30)');
  sun.addColorStop(0.55, 'rgba(255,120,40,0.12)');
  sun.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 1280, 800);
  // Twin erupting volcanoes in the gaps beside the table.
  drawVolcano(ctx, rng, 348, 285, 575, 150);
  drawVolcano(ctx, rng, 932, 285, 575, 150);
  // Drifting embers instead of sea sparkle.
  for (let i = 0; i < 90; i++) {
    const x = rng() * 1280;
    const y = rng() * 800;
    ctx.fillStyle = `rgba(255,${150 + Math.floor(rng() * 70)},70,${0.10 + rng() * 0.25})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + rng() * 1.5, 0, TAU);
    ctx.fill();
  }
}

// ------------------------------------------------------------ island base

function drawIsland(ctx, rng) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,120,40,0.50)';
  ctx.shadowBlur = 22;
  trace(ctx, tableOutline(1.26));
  ctx.strokeStyle = 'rgba(255,160,90,0.22)';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();

  const pts = [];
  pts.push({ x: CX - 1.24 * halfWAt(0), y: Y_FAR - 12 });
  pts.push({ x: CX + 1.24 * halfWAt(0), y: Y_FAR - 12 });
  pts.push(...edgePoints(1.24, 0, 1));
  const nearR = project(1.24, 1);
  const nearL = project(-1.24, 1);
  const n = 11;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    pts.push({
      x: nearR.x + (nearL.x - nearR.x) * f,
      y: nearR.y + 4 + rng() * 15 + Math.sin(f * Math.PI) * 6,
    });
  }
  pts.push(nearL);
  pts.push(...edgePoints(-1.24, 1, 0));
  const g = ctx.createLinearGradient(0, Y_FAR - 12, 0, 800);
  g.addColorStop(0, '#2b1a10');
  g.addColorStop(1, '#0d0605');
  fillPoly(ctx, pts, g);

  ctx.save();
  trace(ctx, tableOutline(1.17));
  ctx.strokeStyle = 'rgba(255,170,90,0.13)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ walls
// The island's rim walls (u = +-1.0 is table x = 0 / 600; the physics
// walls sit just inside, and the rim face between is the rock).

function drawWalls(ctx, rng) {
  const wallH = (t) => 30 * scaleAt(t) + 6;
  const liftedEdge = (u) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const p = project(u, t);
      pts.push({ x: p.x, y: p.y - wallH(t) });
    }
    return pts;
  };
  for (const side of [-1, 1]) {
    const uIn = side * 1.0;
    const uOut = side * 1.14;
    const floorEdge = edgePoints(uIn, 0, 1);
    const topEdge = liftedEdge(uIn);
    const fg = ctx.createLinearGradient(0, Y_FAR, 0, Y_NEAR);
    fg.addColorStop(0, '#170c06');
    fg.addColorStop(1, '#2a170b');
    fillPoly(ctx, [...floorEdge, ...topEdge.slice().reverse()], fg);
    const tg = ctx.createLinearGradient(0, Y_FAR, 0, Y_NEAR);
    tg.addColorStop(0, '#54331a');
    tg.addColorStop(1, '#3c2312');
    fillPoly(ctx, [...topEdge, ...liftedEdge(uOut).slice().reverse()], tg);
    ctx.save();
    ctx.shadowColor = '#ff5a00';
    ctx.shadowBlur = 13;
    trace(ctx, topEdge, false);
    ctx.strokeStyle = '#ff8c1a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
  // Far wall front face under the dragon.
  const fl = { x: CX - 1.14 * halfWAt(0), y: Y_FAR - 36 };
  const fr = { x: CX + 1.14 * halfWAt(0), y: Y_FAR - 36 };
  const bl = project(-1.0, 0);
  const br = project(1.0, 0);
  const facePts = [fl, fr, br, bl];
  const fg = ctx.createLinearGradient(0, fl.y, 0, bl.y);
  fg.addColorStop(0, '#331c0e');
  fg.addColorStop(1, '#1c0f08');
  fillPoly(ctx, facePts, fg);
  ctx.save();
  trace(ctx, facePts);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,110,20,0.75)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 9; i++) {
    let x = fl.x + 20 + rng() * (fr.x - fl.x - 40);
    let y = fl.y + 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 2 + Math.floor(rng() * 3);
    for (let s = 0; s < segs; s++) {
      x += (rng() - 0.5) * 22;
      y += 9 + rng() * 10;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#ff5a00';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#ff8c1a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(fl.x, fl.y);
  ctx.lineTo(fr.x, fr.y);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ the floor

function drawFloor(ctx, rng, flick) {
  const outline = tableOutline(1.0);
  const g = ctx.createLinearGradient(0, Y_FAR, 0, Y_NEAR);
  g.addColorStop(0, '#3a2412');
  g.addColorStop(0.5, '#2e1a0d');
  g.addColorStop(1, '#241407');
  fillPoly(ctx, outline, g);

  ctx.save();
  trace(ctx, outline);
  ctx.clip();
  const rockTones = ['rgba(84,55,30,0.55)', 'rgba(62,40,22,0.6)', 'rgba(96,64,34,0.45)', 'rgba(46,29,16,0.65)'];
  for (let i = 0; i < 30; i++) {
    const u = (rng() * 2 - 1) * 0.96;
    const t = rng();
    const c = project(u, t);
    const s = scaleAt(t);
    const r = (16 + rng() * 30) * s;
    const pts = [];
    const corners = 5 + Math.floor(rng() * 3);
    for (let k = 0; k < corners; k++) {
      const a = (k / corners) * TAU + rng() * 0.5;
      const rr = r * (0.65 + rng() * 0.5);
      pts.push({ x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr * 0.45 });
    }
    fillPoly(ctx, pts, rockTones[Math.floor(rng() * rockTones.length)]);
    ctx.strokeStyle = 'rgba(255,180,100,0.10)';
    ctx.lineWidth = 1.2;
    trace(ctx, pts);
    ctx.stroke();
  }
  const streams = [
    [[0.06, 0.0], [-0.10, 0.24], [0.10, 0.46], [-0.06, 0.68], [0.08, 0.86], [0.02, 1.0]],
    [[-0.55, 0.02], [-0.66, 0.26], [-0.72, 0.50], [-0.71, 0.74], [-0.75, 1.0]],
    [[0.58, 0.04], [0.67, 0.30], [0.73, 0.55], [0.72, 0.80], [0.76, 1.0]],
  ];
  for (const stream of streams) {
    const pts = stream.map(([u, t]) => ({ ...project(u, t), t }));
    const passes = [
      ['rgba(122,21,3,0.85)', 1.0],
      ['rgba(255,90,0,0.80)', 0.62],
      ['rgba(255,176,58,0.85)', 0.30],
    ];
    for (const [color, wf] of passes) {
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        ctx.lineWidth = (7 + 21 * pts[i].t) * wf;
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
        ctx.stroke();
      }
    }
  }
  for (const [u, t, r] of [[-0.30, 0.62, 30], [0.34, 0.72, 36], [0.0, 0.30, 22]]) {
    const p = project(u, t);
    const rr = r * scaleAt(t) * 1.6;
    const pg = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rr);
    pg.addColorStop(0, 'rgba(255,220,120,0.85)');
    pg.addColorStop(0.55, 'rgba(255,110,10,0.65)');
    pg.addColorStop(1, 'rgba(160,40,0,0)');
    ctx.fillStyle = pg;
    ellipsePath(ctx, p.x, p.y, rr, rr * 0.42);
    ctx.fill();
  }
  // Torchlight: soft warm pools breathing over the rim rocks and
  // along the lava streams, flickering with the frame's flicker.
  const torchSpots = [
    [-0.97, 0.16, 120], [0.99, 0.22, 130], [-0.99, 0.52, 110], [1.0, 0.62, 120],
    [-0.55, 0.30, 90], [0.60, 0.38, 95], [0.02, 0.55, 100], [-0.72, 0.80, 105], [0.74, 0.86, 105],
    // The bottom edge burns too: warm pools along the flipper and
    // drain zone, so the near rim glows like the rest of the island.
    [-0.88, 0.94, 115], [0.90, 0.94, 115], [-0.42, 0.985, 95], [0.44, 0.985, 95], [0.0, 0.995, 85],
  ];
  for (const [u, t, r] of torchSpots) {
    const p = project(u, t);
    const rr = r * scaleAt(t);
    const a = 0.09 + 0.11 * flick;
    const pg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, rr);
    pg.addColorStop(0, `rgba(255,170,70,${a})`);
    pg.addColorStop(0.6, `rgba(255,110,25,${a * 0.55})`);
    pg.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = pg;
    ellipsePath(ctx, p.x, p.y, rr, rr * 0.55);
    ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    let u = (rng() * 2 - 1) * 0.92;
    let t = rng() * 0.4;
    ctx.beginPath();
    let p = project(u, t);
    ctx.moveTo(p.x, p.y);
    const segs = 3 + Math.floor(rng() * 3);
    for (let s = 0; s < segs; s++) {
      u += (rng() - 0.5) * 0.15;
      t += 0.06 + rng() * 0.09;
      p = project(u, Math.min(t, 0.99));
      ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(255,120,25,0.55)';
    ctx.lineWidth = 1.7;
    ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const p = project((rng() * 2 - 1) * 0.96, rng());
    ctx.fillStyle = `rgba(255,${140 + Math.floor(rng() * 80)},50,${0.18 + rng() * 0.3})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 0.8 + rng() * 1.8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------ floor lamps
// Big chevron lamps set into the floor at the shot entrances: the two
// ramp mouths (blue left, green right) and the two inlane sensors
// (orange). Their positions are the physics positions, projected.

function drawArrowLamp(ctx, x, y, rgb) {
  const p = toScreen(x, y);
  const s = scaleAt(tOf(y));
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ellipsePath(ctx, p.x, p.y + 3, 64 * s, 36 * s);
  ctx.fill();
  const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 52 * s);
  glow.addColorStop(0, `rgba(${rgb},0.40)`);
  glow.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = glow;
  ellipsePath(ctx, p.x, p.y, 56 * s, 30 * s);
  ctx.fill();
  ctx.fillStyle = `rgba(${rgb},0.95)`;
  ctx.shadowColor = `rgba(${rgb},1)`;
  ctx.shadowBlur = 14;
  for (let k = 0; k < 2; k++) {
    const cy = p.y + (10 - k * 20) * s;
    const hw = 30 * s;
    const hh = 15 * s;
    const th = 8 * s;
    ctx.beginPath();
    ctx.moveTo(p.x - hw, cy);
    ctx.lineTo(p.x, cy - hh);
    ctx.lineTo(p.x + hw, cy);
    ctx.lineTo(p.x + hw, cy + th);
    ctx.lineTo(p.x, cy - hh + th);
    ctx.lineTo(p.x - hw, cy + th);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------ floor lamp inserts
// Lamp inserts set into the playfield floor: rows of small guide
// lamps leading toward the ramp mouths and up the flanks toward the
// dragon, and the multiplier insert row. The inserts are honest:
// the lit insert is the world's live field multiplier (1 + lit
// discs + 1 for the plate set, capped at 5, reset per ball number),
// drawn from world.mult - never staged independently of the rules.
// The one exception is the start scene's attract mode, where the
// machine shows off with every lamp on the table lit - the discs
// and the save lamp already burn there, and the inserts join them.

function drawFloorLamps(ctx, world) {
  for (const [x, y] of GUIDE_LAMPS) {
    const p = toScreen(x, y);
    const s = scaleAt(tOf(y));
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ellipsePath(ctx, p.x, p.y, 8.5 * s, 5 * s);
    ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.shadowColor = '#ff8a1e';
    ctx.shadowBlur = 9;
    ellipsePath(ctx, p.x, p.y - 1, 5 * s, 3.4 * s);
    ctx.fill();
    ctx.restore();
  }
  for (const ins of MULT_INSERTS) {
    const p = toScreen(ins.x, ins.y);
    const t = tOf(ins.y);
    const rx = 21 * hScale(t);
    const ry = 21 * vScale(t);
    const lit = world.attract || world.mult >= ins.level;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ellipsePath(ctx, p.x + 3, p.y + 4, rx * 1.05, ry * 1.05);
    ctx.fill();
    const g = ctx.createRadialGradient(p.x - rx * 0.3, p.y - ry * 0.4, 2, p.x, p.y, rx);
    if (lit) {
      g.addColorStop(0, '#fff3c4');
      g.addColorStop(0.5, '#ffb020');
      g.addColorStop(1, '#c25e00');
      ctx.shadowColor = '#ff9500';
      ctx.shadowBlur = 18;
    } else {
      g.addColorStop(0, '#57432a');
      g.addColorStop(0.55, '#3a2a16');
      g.addColorStop(1, '#241708');
    }
    ctx.fillStyle = g;
    ellipsePath(ctx, p.x, p.y, rx, ry);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = lit ? '#ffe9a8' : 'rgba(190,150,90,0.45)';
    ctx.lineWidth = 2;
    ellipsePath(ctx, p.x, p.y, rx, ry);
    ctx.stroke();
    ctx.fillStyle = lit ? '#3a1502' : 'rgba(230,210,180,0.5)';
    ctx.font = `900 ${Math.round(rx * 0.92)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${ins.level}x`, p.x, p.y + 1);
    ctx.restore();
  }
}

// ------------------------------------------------------------ JACKPOT floor text

function drawJackpotText(ctx, world) {
  const c = toScreen(300, 535);
  const flash = world.jackpotFlash > 0;
  const pulse = flash ? 1 + 0.25 * Math.sin(world.jackpotFlash * 18) : 1;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.transform(pulse, 0, 0, 0.9 * pulse, 0, 0);
  ctx.font = '900 64px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = flash ? 38 : 22;
  ctx.strokeStyle = '#4d0d00';
  ctx.lineWidth = 11;
  ctx.strokeText('JACKPOT', 0, 0);
  const g = ctx.createLinearGradient(0, -32, 0, 32);
  g.addColorStop(0, '#ffe9a8');
  g.addColorStop(0.5, '#ffab2e');
  g.addColorStop(1, '#ff5a00');
  ctx.fillStyle = g;
  ctx.fillText('JACKPOT', 0, 0);
  ctx.restore();
}

// ------------------------------------------------------------ built geometry
// The physics segments and posts, drawn where they are: wall segments
// as low rock ridges, rail segments as bright metal lines, posts as
// metal pegs. The slingshot triangles are drawn separately from the
// same segment endpoints.

function drawSegments(ctx) {
  for (const s of SEGMENTS) {
    if (s.kind === 'slingL' || s.kind === 'slingR') continue;
    const a = toScreen(s.a[0], s.a[1]);
    const b = toScreen(s.b[0], s.b[1]);
    ctx.save();
    ctx.lineCap = 'round';
    if (s.kind === 'rail') {
      ctx.strokeStyle = '#39404c';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = '#dfe6f0';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - 1); ctx.lineTo(b.x, b.y - 1); ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(23,12,6,0.9)';
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,140,26,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - 3); ctx.lineTo(b.x, b.y - 3); ctx.stroke();
    }
    ctx.restore();
  }
  // The orbit guide rail, projected point by point along its arc.
  ctx.save();
  ctx.strokeStyle = 'rgba(215,225,238,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI * (i / 40);
    const x = ARCH.cx + Math.cos(a) * ARCH.guideR;
    const y = ARCH.cy - Math.sin(a) * ARCH.guideR;
    const p = toScreen(x, y);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
  for (const p of POSTS) {
    const c = toScreen(p.x, p.y);
    const s = scaleAt(tOf(p.y));
    ctx.fillStyle = '#39404c';
    ctx.beginPath(); ctx.arc(c.x, c.y, (p.r + 2) * s + 1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d7dbe2';
    ctx.beginPath(); ctx.arc(c.x - 1.5, c.y - 1.5, 2.6 * s, 0, TAU); ctx.fill();
  }
}

// The plunger: the lane channel drawn between the projected divider
// and outer-wall lines, so it sits exactly inside the table; a cap
// seated under the ball; a neat coil spring under the cap that
// bunches as the plunger charges; and the pull rod sliding out below
// the base plate by the charge amount.
function drawPlunger(ctx, world) {
  const topY = 296, botY = 790;
  const L = [], R = [];
  for (let i = 0; i <= 8; i++) {
    const y = topY + (botY - topY) * (i / 8);
    L.push(toScreen(DIVIDER_X + 3, y));
    R.push(toScreen(WALL_R - 3, y));
  }
  fillPoly(ctx, [...L, ...R.reverse()], 'rgba(8,5,3,0.45)');

  const seated = world.balls.some((b) => b.onPlunger);
  const cBall = toScreen(PLUNGER.cx, PLUNGER.restY);
  const sB = scaleAt(tOf(PLUNGER.restY));
  const capY = seated ? cBall.y + 12.5 * sB : toScreen(PLUNGER.cx, PLUNGER.restY + 24).y;
  const baseY = toScreen(PLUNGER.cx, 774).y;
  const halfLane = (toScreen(WALL_R - 5, PLUNGER.restY).x - toScreen(DIVIDER_X + 5, PLUNGER.restY).x) / 2;
  const charge = world.plunger.charge;
  ctx.save();
  // The pull rod, sliding out under the base plate as charge grows.
  ctx.strokeStyle = '#6d7684';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cBall.x, capY);
  ctx.lineTo(cBall.x, baseY + 6 + charge * 22);
  ctx.stroke();
  // The coil: a smooth sine hugging the lane centre, its waves
  // bunching tighter the harder the plunger is pulled.
  const waves = 6 + charge * 2.5;
  const amp = Math.min(5.5, halfLane * 0.42);
  const span = Math.max(10, baseY - capY - 4);
  ctx.strokeStyle = '#c3ccd9';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const f = i / 64;
    const x = cBall.x + Math.sin(f * waves * TAU) * amp * Math.sin(Math.PI * Math.min(1, f * 1.12));
    const y = capY + 3 + span * f;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // The base plate.
  ctx.fillStyle = '#39404c';
  ctx.fillRect(cBall.x - halfLane, baseY, halfLane * 2, 6);
  // The cap the ball sits on.
  ctx.fillStyle = '#8d99ab';
  const capW = halfLane * 1.25;
  ctx.beginPath();
  ctx.roundRect(cBall.x - capW / 2, capY - 3, capW, 6, 3);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------ ramps
// Each ramp floats high: a semi-transparent ribbon at its samples'
// heights, a thick bright metal rail along both edges, support posts,
// a drop shadow on the floor, and a flared entrance mouth at the first
// sample - the physics entry point, projected.

const RAMP_PALETTES = [
  { fill: 'rgba(38,130,255,0.42)', side: 'rgba(13,44,92,0.88)', edge: '#7cc0ff', tie: 'rgba(190,225,255,0.45)', posts: 'L' },
  { fill: 'rgba(30,205,105,0.42)', side: 'rgba(10,74,40,0.88)', edge: '#7dffb0', tie: 'rgba(200,255,220,0.45)', posts: 'R' },
];

function drawRamp(ctx, ramp, palette) {
  const samples = ramp.samples;
  const floor = samples.map(([x, y]) => toScreen(x, y));
  const top = samples.map(([x, y, h]) => lifted(x, y, h));
  const widths = samples.map(([, y]) => ((58 * scaleAt(tOf(y)) + 12) * 0.6) / 2);
  const edges = (pts) => {
    const L = [];
    const R = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      L.push({ x: pts[i].x + dy * widths[i], y: pts[i].y - dx * widths[i] });
      R.push({ x: pts[i].x - dy * widths[i], y: pts[i].y + dx * widths[i] });
    }
    return [L, R];
  };
  const [topL, topR] = edges(top);
  const [flL, flR] = edges(floor);
  const shL = flL.map((p) => ({ x: p.x + 14, y: p.y + 18 }));
  const shR = flR.map((p) => ({ x: p.x + 14, y: p.y + 18 }));
  fillPoly(ctx, [...shL, ...shR.slice().reverse()], 'rgba(0,0,0,0.36)');
  const outerTop = palette.posts === 'L' ? topL : topR;
  const outerFloor = palette.posts === 'L' ? flL : flR;
  for (const i of [1, 2, 3]) {
    if (i >= samples.length) break;
    const tp = outerTop[i];
    const fp = outerFloor[i];
    const s = scaleAt(tOf(samples[i][1]));
    ctx.strokeStyle = '#20242c';
    ctx.lineWidth = 6.5 * s;
    ctx.beginPath(); ctx.moveTo(tp.x, tp.y + 4); ctx.lineTo(fp.x, fp.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(220,228,240,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tp.x - 2, tp.y + 4); ctx.lineTo(fp.x - 2, fp.y); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ellipsePath(ctx, fp.x, fp.y, 9 * s, 4 * s);
    ctx.fill();
  }
  const thick = 9;
  const sideL = topL.map((p) => ({ x: p.x, y: p.y + thick }));
  const sideR = topR.map((p) => ({ x: p.x, y: p.y + thick }));
  fillPoly(ctx, [...sideL, ...sideR.slice().reverse()], palette.side);
  fillPoly(ctx, [...topL, ...topR.slice().reverse()], palette.fill);
  for (const edge of [topL, topR]) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#454e5c';
    ctx.lineWidth = 9;
    trace(ctx, edge, false);
    ctx.stroke();
    ctx.strokeStyle = '#aeb9c8';
    ctx.lineWidth = 5.2;
    trace(ctx, edge.map((p) => ({ x: p.x, y: p.y - 1 })), false);
    ctx.stroke();
    ctx.strokeStyle = '#f4f8ff';
    ctx.lineWidth = 2.2;
    trace(ctx, edge.map((p) => ({ x: p.x, y: p.y - 2.4 })), false);
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = palette.tie;
  ctx.lineWidth = 2;
  for (let i = 1; i < topL.length - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(topL[i].x, topL[i].y);
    ctx.lineTo(topR[i].x, topR[i].y);
    ctx.stroke();
  }
  const m = top[0];
  ctx.save();
  ctx.fillStyle = 'rgba(6,4,10,0.88)';
  ellipsePath(ctx, m.x, m.y, widths[0] * 0.92, widths[0] * 0.4);
  ctx.fill();
  ctx.strokeStyle = palette.edge;
  ctx.shadowColor = palette.edge;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ the dragon
// Scenery behind the far wall: body humps and tail first (the wall
// covers their base), then - after the ramps, so the ribbons dive
// behind it - the head, leaning over the wall.

// The dragon is screen-space scenery behind the far wall; the frame
// pass lifts it a few pixels so the taller table keeps the same
// clearances around its jaw and skull.
const DRAGON_LIFT = 14;

// Scale-up pass: the whole dragon (back, wings, neck, head) grows
// around the fire origin (640, 196 in head-local space), so the
// drawn mouth stays centred exactly on its target while the head,
// horns and wings get about 28 percent bigger.
const DRAGON_SCALE = 1.28;
function dragonTransform(ctx) {
  ctx.translate(CX, 196);
  ctx.scale(DRAGON_SCALE, DRAGON_SCALE);
  ctx.translate(-CX, -196);
}

function drawDragonBack(ctx) {
  ctx.save();
  ctx.translate(0, -DRAGON_LIFT);
  dragonTransform(ctx);

  // Body mass behind the far wall: a low dark mound the wings and
  // neck rise from, mostly hidden by the wall itself.
  const bodyGrad = ctx.createRadialGradient(CX, 208, 30, CX, 252, 235);
  bodyGrad.addColorStop(0, '#6d1408');
  bodyGrad.addColorStop(1, '#380a02');
  ctx.fillStyle = bodyGrad;
  ellipsePath(ctx, CX, 264, 220, 68);
  ctx.fill();

  // The tail, curling up on the left and ending in a rounded,
  // tapered tip - no spade head, so it reads as a tail and not
  // as a spear or arrow.
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#7e2408';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(424, 214);
  ctx.quadraticCurveTo(390, 168, 398, 138);
  ctx.stroke();
  ctx.strokeStyle = '#a82f0c';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(424, 214);
  ctx.quadraticCurveTo(393, 170, 400, 141);
  ctx.stroke();

  // Wings on both sides: an arm bone along the top edge, three
  // finger struts radiating from the wrist, and a membrane
  // stretched between them with scalloped trailing edges. The
  // membrane is a bright reddish orange with a bright edge line;
  // the bones are dark, so the wing reads as a wing, not a fin.
  const wing = (s) => {
    const S = { x: CX + s * 76, y: 222 };
    const W = { x: CX + s * 188, y: 124 };
    const F = [
      { x: CX + s * 230, y: 198 },
      { x: CX + s * 200, y: 234 },
      { x: CX + s * 148, y: 248 },
    ];
    const B = { x: CX + s * 84, y: 254 };
    const scallop = (a, b, pull) => ({
      x: (a.x + b.x) / 2 + (W.x - (a.x + b.x) / 2) * pull,
      y: (a.y + b.y) / 2 + (W.y - (a.y + b.y) / 2) * pull,
    });
    const mem = ctx.createLinearGradient(0, 118, 0, 256);
    mem.addColorStop(0, '#e0521c');
    mem.addColorStop(0.55, '#c93e10');
    mem.addColorStop(1, '#9c2a06');
    ctx.beginPath();
    ctx.moveTo(S.x, S.y);
    ctx.lineTo(W.x, W.y);
    ctx.lineTo(F[0].x, F[0].y);
    for (let i = 1; i < F.length; i++) {
      const c = scallop(F[i - 1], F[i], 0.20);
      ctx.quadraticCurveTo(c.x, c.y, F[i].x, F[i].y);
    }
    const cb = scallop(F[2], B, 0.16);
    ctx.quadraticCurveTo(cb.x, cb.y, B.x, B.y);
    ctx.closePath();
    ctx.fillStyle = mem;
    ctx.fill();
    // The bright edge line that separates wing from sky.
    ctx.strokeStyle = '#ffc46b';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const bone = (x0, y0, x1, y1, w) => {
      ctx.strokeStyle = '#200300';
      ctx.lineWidth = w + 3.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = '#4a0d02';
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    bone(S.x, S.y, W.x, W.y, 7);
    for (const f of F) bone(W.x, W.y, f.x, f.y, 4.5);
    // A small pale claw at the wrist joint.
    ctx.fillStyle = '#e8d9b0';
    ctx.beginPath();
    ctx.moveTo(W.x - 4, W.y - 7);
    ctx.lineTo(W.x + 5, W.y - 8);
    ctx.lineTo(W.x + s * 2, W.y + 4);
    ctx.closePath();
    ctx.fill();
  };
  wing(-1);
  wing(1);

  // The neck descends from the head behind the far wall, textured
  // with scale arcs, the crest's spine row continuing down its
  // back (right) edge.
  const neckGrad = ctx.createLinearGradient(CX - 60, 0, CX + 60, 0);
  neckGrad.addColorStop(0, '#6d1408');
  neckGrad.addColorStop(0.5, '#b23a12');
  neckGrad.addColorStop(1, '#5f1106');
  ctx.fillStyle = neckGrad;
  ctx.beginPath();
  ctx.moveTo(CX - 56, 242);
  ctx.bezierCurveTo(CX - 50, 182, CX - 46, 148, CX - 42, 116);
  ctx.lineTo(CX + 42, 116);
  ctx.bezierCurveTo(CX + 46, 148, CX + 50, 182, CX + 56, 242);
  ctx.closePath();
  ctx.fill();
  for (let row = 0; row < 4; row++) {
    const y = 148 + row * 22;
    const hw = 36 + row * 4;
    ctx.strokeStyle = 'rgba(60,8,2,0.42)';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(CX + i * (hw / 1.6), y, 15, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,170,90,0.30)';
    ctx.beginPath();
    ctx.moveTo(CX - hw, y + 8);
    ctx.quadraticCurveTo(CX, y + 17, CX + hw, y + 8);
    ctx.stroke();
  }
  ctx.fillStyle = '#c33d10';
  ctx.strokeStyle = 'rgba(60,8,2,0.5)';
  ctx.lineWidth = 1.5;
  for (const [bx, by, tx, ty, bx2, by2] of [
    [686, 148, 710, 157, 688, 166],
    [689, 174, 712, 183, 691, 192],
    [691, 200, 713, 209, 693, 218],
  ]) {
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.lineTo(bx2, by2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// The head, in three-quarter view: the skull turned so the near
// (right) cheek is fuller, an elongated muzzle projecting toward
// the viewer over the mouth target, horns swept back from the top
// of the skull, a spine crest over the crown and down the back,
// scales on the cheek and jaw. The open mouth stays centred on
// the fire cone's origin, exactly where it has always been.
function drawDragonHead(ctx, asleep, time) {
  const cx = CX;
  ctx.save();
  ctx.translate(0, -DRAGON_LIFT);
  dragonTransform(ctx);
  // Torchlight: a warm glow pooled behind the head.
  const headGlow = ctx.createRadialGradient(cx + 8, 100, 10, cx + 8, 100, 200);
  headGlow.addColorStop(0, 'rgba(255,150,50,0.30)');
  headGlow.addColorStop(1, 'rgba(255,90,0,0)');
  ctx.fillStyle = headGlow;
  ctx.fillRect(cx - 215, -25, 430, 275);

  // Horns, swept back and down from the top of the skull: long
  // crescents whose arcs stay below the lowered crown line, so the
  // whole horn shape stands clear of the health bar against the
  // sky. Drawn first so the skull covers their bases.
  const quadPt = (p0, p1, p2, t) => ({
    x: (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x,
    y: (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y,
  });
  const horn = (A, B, co, T, ci) => {
    const g = ctx.createLinearGradient(A.x, A.y, T.x, T.y);
    g.addColorStop(0, '#6e4a22');
    g.addColorStop(0.5, '#a37c3e');
    g.addColorStop(1, '#e8d9b0');
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.quadraticCurveTo(co.x, co.y, T.x, T.y);
    ctx.quadraticCurveTo(ci.x, ci.y, B.x, B.y);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(90,60,25,0.45)';
    ctx.lineWidth = 3;
    for (const f of [0.3, 0.55, 0.8]) {
      const po = quadPt(A, co, T, f);
      const pi = quadPt(T, ci, B, 1 - f);
      ctx.beginPath();
      ctx.moveTo(po.x, po.y);
      ctx.quadraticCurveTo((po.x + pi.x) / 2, (po.y + pi.y) / 2 + 3, pi.x, pi.y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(60,35,5,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.quadraticCurveTo(co.x, co.y, T.x, T.y);
    ctx.quadraticCurveTo(ci.x, ci.y, B.x, B.y);
    ctx.closePath();
    ctx.stroke();
  };
  horn({ x: cx - 66, y: 92 }, { x: cx - 40, y: 114 }, { x: cx - 150, y: 64 }, { x: cx - 236, y: 146 }, { x: cx - 165, y: 108 });
  horn({ x: cx + 66, y: 92 }, { x: cx + 40, y: 114 }, { x: cx + 150, y: 64 }, { x: cx + 236, y: 146 }, { x: cx + 165, y: 108 });

  // The spine crest: small serrations over the crown, growing as
  // they sweep down the back of the skull toward the neck.
  ctx.fillStyle = '#d9481a';
  ctx.strokeStyle = 'rgba(60,8,2,0.55)';
  ctx.lineWidth = 1.5;
  for (const [x0, y0, x1, y1, tx, ty] of [
    [cx - 42, 84, cx - 24, 77, cx - 40, 64],
    [cx - 18, 73, cx + 2, 70, cx - 6, 56],
    [cx + 8, 69, cx + 30, 70, cx + 24, 57],
    [cx + 36, 72, cx + 56, 78, cx + 56, 59],
    [cx + 60, 82, cx + 76, 94, cx + 88, 70],
    [cx + 80, 100, cx + 90, 116, cx + 106, 94],
    [cx + 88, 122, cx + 94, 136, cx + 108, 118],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(tx, ty);
    ctx.lineTo(x1, y1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // The skull: asymmetric, the right cheek fuller than the left.
  // The crown sits lower than the first redraw - a wide, forward-
  // leaning skull - so the scaled-up head stays in frame and its
  // crown clears the health bar.
  const skull = ctx.createLinearGradient(0, 44, 0, 172);
  skull.addColorStop(0, '#c8451a');
  skull.addColorStop(0.55, '#a52f10');
  skull.addColorStop(1, '#7c1d08');
  ctx.fillStyle = skull;
  ctx.beginPath();
  ctx.moveTo(cx, 74);
  ctx.bezierCurveTo(cx + 58, 72, cx + 96, 88, cx + 102, 116);
  ctx.bezierCurveTo(cx + 104, 140, cx + 90, 158, cx + 66, 162);
  ctx.lineTo(cx + 56, 168);
  ctx.lineTo(cx - 56, 168);
  ctx.bezierCurveTo(cx - 64, 160, cx - 90, 156, cx - 96, 114);
  ctx.bezierCurveTo(cx - 94, 92, cx - 52, 76, cx, 74);
  ctx.closePath();
  ctx.fill();
  // Firelight rim along the crown.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,180,90,0.65)';
  ctx.shadowColor = '#ff8a1e';
  ctx.shadowBlur = 12;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 90, 104);
  ctx.bezierCurveTo(cx - 82, 80, cx - 42, 71, cx, 71);
  ctx.bezierCurveTo(cx + 42, 70, cx + 86, 78, cx + 102, 102);
  ctx.stroke();
  ctx.restore();
  // Scale arcs across the forehead.
  ctx.strokeStyle = 'rgba(70,10,3,0.4)';
  ctx.lineWidth = 2;
  for (const [sx, sy] of [[cx - 44, 86], [cx - 18, 82], [cx + 8, 82], [cx + 34, 86], [cx - 30, 102], [cx + 20, 102]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // Cheek spikes jutting back from both jaw hinges, the near
  // (right) side bolder.
  ctx.fillStyle = '#c33d10';
  ctx.strokeStyle = 'rgba(60,8,2,0.5)';
  ctx.lineWidth = 1.5;
  for (const [x0, y0, x1, y1, tx, ty] of [
    [cx + 96, 116, cx + 102, 132, cx + 116, 124],
    [cx + 98, 140, cx + 102, 154, cx + 114, 148],
    [cx + 86, 162, cx + 88, 174, cx + 100, 168],
    [cx - 88, 120, cx - 92, 134, cx - 106, 126],
    [cx - 86, 144, cx - 88, 156, cx - 102, 150],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(tx, ty);
    ctx.lineTo(x1, y1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Scales on the near cheek.
  ctx.strokeStyle = 'rgba(60,8,2,0.42)';
  ctx.lineWidth = 2;
  for (const [sx, sy, r] of [[cx + 66, 124, 11], [cx + 76, 142, 12], [cx + 58, 146, 10], [cx - 70, 128, 10], [cx - 64, 146, 9]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // The muzzle: an elongated snout projecting toward the viewer
  // and down, its own shading, a lit bridge ridge down its centre.
  const muzzle = ctx.createLinearGradient(0, 86, 0, 172);
  muzzle.addColorStop(0, '#e05a1e');
  muzzle.addColorStop(0.55, '#bc3f13');
  muzzle.addColorStop(1, '#93300f');
  ctx.fillStyle = muzzle;
  ctx.beginPath();
  ctx.moveTo(cx, 88);
  ctx.bezierCurveTo(cx + 30, 90, cx + 46, 108, cx + 45, 130);
  ctx.bezierCurveTo(cx + 44, 150, cx + 34, 164, cx + 19, 168);
  ctx.quadraticCurveTo(cx, 172, cx - 19, 168);
  ctx.bezierCurveTo(cx - 34, 164, cx - 44, 150, cx - 45, 130);
  ctx.bezierCurveTo(cx - 46, 108, cx - 30, 90, cx, 88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(50,5,0,0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(60,8,2,0.35)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx - 29, 100);
  ctx.bezierCurveTo(cx - 40, 118, cx - 40, 138, cx - 32, 156);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 29, 100);
  ctx.bezierCurveTo(cx + 40, 118, cx + 40, 138, cx + 32, 156);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,180,90,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, 94);
  ctx.quadraticCurveTo(cx + 2, 124, cx, 152);
  ctx.stroke();
  // The nose front: a darker band across the snout tip carrying
  // the nostrils.
  ctx.fillStyle = 'rgba(90,20,5,0.35)';
  ellipsePath(ctx, cx, 158, 27, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,8,2,0.4)';
  ctx.lineWidth = 2;
  for (const [sx, sy] of [[cx - 24, 118], [cx - 26, 134], [cx + 24, 118], [cx + 26, 134]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // Nostrils at the snout tip, with smoke curling up and outward.
  for (const side of [-1, 1]) {
    const nx = cx + side * 19;
    const ny = 152;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(side * 0.45);
    ctx.fillStyle = '#2a0700';
    ellipsePath(ctx, 0, 0, 7.5, 4);
    ctx.fill();
    ctx.restore();
    if (!asleep) {
      ctx.fillStyle = 'rgba(255,120,30,0.85)';
      ctx.beginPath();
      ctx.arc(nx, ny, 1.8, 0, TAU);
      ctx.fill();
    }
  }
  const smoke = (nx, dir, phase, len) => {
    const sway = Math.sin(time * (asleep ? 0.6 : 1.3) + phase) * 3;
    const pts = [
      { x: nx, y: 146 },
      { x: nx + dir * 7 + sway, y: 146 - len * 0.36 },
      { x: nx - dir * 3 - sway, y: 146 - len * 0.68 },
      { x: nx + dir * 9 + sway * 1.4, y: 146 - len },
    ];
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y);
    ctx.quadraticCurveTo(pts[3].x, pts[3].y, pts[3].x + dir * 4, pts[3].y - 6);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  for (const [nx, dir, phase, len, w, a] of [
    [cx - 19, -1, 0.0, 58, 6, 0.24],
    [cx - 19, -1, 2.1, 40, 4, 0.32],
    [cx + 19, 1, 1.2, 62, 6, 0.24],
    [cx + 19, 1, 3.4, 44, 4, 0.32],
  ]) {
    ctx.strokeStyle = `rgba(205,216,232,${a})`;
    ctx.lineWidth = w;
    smoke(nx, dir, phase, len);
  }

  // Brow ridges slanting down toward the snout: angry, dragonish.
  ctx.fillStyle = '#7c1d08';
  ctx.beginPath();
  ctx.moveTo(cx - 84, 86);
  ctx.lineTo(cx - 22, 94);
  ctx.lineTo(cx - 24, 106);
  ctx.lineTo(cx - 78, 100);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 84, 84);
  ctx.lineTo(cx + 20, 92);
  ctx.lineTo(cx + 22, 104);
  ctx.lineTo(cx + 78, 98);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,90,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 84, 86);
  ctx.lineTo(cx - 22, 94);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 84, 84);
  ctx.lineTo(cx + 20, 92);
  ctx.stroke();

  // Eyes on a diagonal line: the near (right) eye larger.
  const eye = (ex, ey, rx, ry) => {
    if (asleep) {
      ctx.strokeStyle = '#2a0700';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ex - rx, ey);
      ctx.quadraticCurveTo(ex, ey + ry * 0.7, ex + rx, ey);
      ctx.stroke();
    } else {
      const eg = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx + 2);
      eg.addColorStop(0, '#fff3b0');
      eg.addColorStop(0.55, '#ffb020');
      eg.addColorStop(1, 'rgba(255,90,0,0.15)');
      ctx.save();
      ctx.shadowColor = '#ff9500';
      ctx.shadowBlur = 14;
      ctx.fillStyle = eg;
      ellipsePath(ctx, ex, ey, rx, ry);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#1a0500';
      ellipsePath(ctx, ex, ey, 2.4, ry * 0.8);
      ctx.fill();
    }
  };
  // Brow shadow over each eye.
  ctx.fillStyle = '#57160a';
  ellipsePath(ctx, cx - 52, 100, 26, 10);
  ctx.fill();
  ellipsePath(ctx, cx + 54, 102, 30, 11);
  ctx.fill();
  eye(cx - 52, 108, 10.5, 7.5);
  eye(cx + 54, 112, 13.5, 8.5);

  // The open mouth, centred where it has always been: the fire
  // cone's origin sits inside it.
  const mouthGrad = ctx.createLinearGradient(0, 156, 0, 210);
  mouthGrad.addColorStop(0, '#200400');
  mouthGrad.addColorStop(0.6, '#4d0d00');
  mouthGrad.addColorStop(1, '#8a2400');
  ctx.fillStyle = mouthGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 60, 162);
  ctx.quadraticCurveTo(cx, 176, cx + 60, 162);
  ctx.quadraticCurveTo(cx + 52, 198, cx, 208);
  ctx.quadraticCurveTo(cx - 52, 198, cx - 60, 162);
  ctx.closePath();
  ctx.fill();
  // Upper teeth: two long canines under the muzzle, smaller teeth
  // between, and long fangs at the jaw corners.
  ctx.fillStyle = '#f5ecd7';
  ctx.strokeStyle = 'rgba(60,8,2,0.35)';
  ctx.lineWidth = 1;
  const tooth = (x, y, w, len) => {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x, y + len);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  tooth(cx - 71, 158, 14, 27);
  tooth(cx + 71, 158, 14, 27);
  tooth(cx - 38, 164, 13, 24);
  tooth(cx + 38, 164, 13, 24);
  tooth(cx - 18, 167, 9, 12);
  tooth(cx, 168, 9, 13);
  tooth(cx + 18, 167, 9, 12);
  // Jaw hinge lines separating jaw from cheek.
  ctx.strokeStyle = 'rgba(40,5,0,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 62, 166);
  ctx.quadraticCurveTo(cx - 56, 188, cx - 44, 198);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 62, 166);
  ctx.quadraticCurveTo(cx + 56, 188, cx + 44, 198);
  ctx.stroke();
  // The lower jaw, dropped open, with its own scales and teeth.
  const jawGrad = ctx.createLinearGradient(0, 192, 0, 224);
  jawGrad.addColorStop(0, '#8a2408');
  jawGrad.addColorStop(1, '#5f1106');
  ctx.fillStyle = jawGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 48, 196);
  ctx.quadraticCurveTo(cx, 222, cx + 48, 196);
  ctx.quadraticCurveTo(cx, 208, cx - 48, 196);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,5,0,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 48, 196);
  ctx.quadraticCurveTo(cx, 208, cx + 48, 196);
  ctx.stroke();
  ctx.fillStyle = '#f5ecd7';
  tooth(cx - 26, 200, 8, -10);
  tooth(cx, 202, 8, -10);
  tooth(cx + 26, 200, 8, -10);
  ctx.strokeStyle = 'rgba(255,170,90,0.30)';
  ctx.lineWidth = 2;
  for (const sx of [cx - 22, cx, cx + 22]) {
    ctx.beginPath();
    ctx.arc(sx, 208, 9, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  if (asleep) {
    const bob = Math.sin(time * 1.4) * 4;
    ctx.fillStyle = 'rgba(200,220,255,0.8)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 26px Arial, sans-serif';
    ctx.fillText('Z', cx + 126, 90 + bob);
    ctx.font = '900 19px Arial, sans-serif';
    ctx.fillText('Z', cx + 148, 68 + bob);
  }
  ctx.restore();
}

function drawFireCone(ctx, rng, strength) {
  const cx = CX;
  const top = 196 - DRAGON_LIFT;
  const bottom = 355;
  const cone = (halfTop, halfBottom, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx - halfTop, top);
    ctx.quadraticCurveTo(cx - halfBottom * 0.8, (top + bottom) / 2, cx - halfBottom, bottom);
    ctx.quadraticCurveTo(cx, bottom + 16, cx + halfBottom, bottom);
    ctx.quadraticCurveTo(cx + halfBottom * 0.8, (top + bottom) / 2, cx + halfTop, top);
    ctx.quadraticCurveTo(cx, top - 8, cx - halfTop, top);
    ctx.closePath();
    ctx.fill();
  };
  ctx.save();
  ctx.globalAlpha = clamp(strength, 0, 1);
  cone(30, 92, 'rgba(255,64,4,0.30)');
  cone(22, 64, 'rgba(255,130,16,0.45)');
  cone(13, 36, 'rgba(255,214,110,0.65)');
  for (let i = 0; i < 26; i++) {
    const f = rng();
    const y = top + f * (bottom - top);
    const spread = lerp(16, 74, f) * (rng() * 2 - 1);
    ctx.fillStyle = `rgba(255,${170 + Math.floor(rng() * 70)},60,${0.35 + rng() * 0.4})`;
    ellipsePath(ctx, cx + spread, y, 2 + rng() * 3.4, 4 + rng() * 7);
    ctx.fill();
  }
  ctx.restore();
}

function drawHealthBar(ctx, world) {
  // Tucked up against the top edge and narrowed in the scale-up
  // pass: the bigger dragon's crown and horn arcs pass below the
  // bar with clear sky between, never behind it.
  const x = 483;
  const y = 2;
  const w = 314;
  const h = 20;
  const frac = healthFrac(world);
  ctx.save();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '900 19px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(10,4,0,0.85)';
  ctx.lineWidth = 5;
  ctx.strokeText('KRAKATOA', x - 14, y + h / 2 + 1);
  ctx.fillText('KRAKATOA', x - 14, y + h / 2 + 1);
  ctx.fillStyle = '#160b04';
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3d0a04';
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#ffc46b');
  g.addColorStop(0.45, '#ff8a1e');
  g.addColorStop(1, '#e83a00');
  ctx.fillStyle = g;
  if (frac > 0) ctx.fillRect(x + 4, y + 4, (w - 8) * frac, h - 8);
  ctx.strokeStyle = 'rgba(30,8,0,0.55)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 10; i++) {
    const tx = x + 4 + ((w - 8) / 10) * i;
    ctx.beginPath();
    ctx.moveTo(tx, y + 4);
    ctx.lineTo(tx, y + h - 4);
    ctx.stroke();
  }
  ctx.restore();
  if (world.eruptionTimer > 0) {
    ctx.save();
    ctx.fillStyle = '#ffb020';
    ctx.font = '900 17px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#ff6a00';
    ctx.shadowBlur = 12;
    ctx.fillText(`ERUPTION ${Math.ceil(world.eruptionTimer)}s - MOUTH PAYS JACKPOT`, CX, y + h + 18);
    ctx.restore();
  }
}

// The mouth target: a glowing ring on the playfield where the dragon's
// fire lands - exactly the MOUTH collider, projected.
function drawMouthTarget(ctx, world) {
  const p = toScreen(MOUTH.x, MOUTH.y);
  const t = tOf(MOUTH.y);
  const rx = MOUTH.r * hScale(t);
  const ry = MOUTH.r * vScale(t);
  const flash = world.dragon.mouthFlash > 0;
  ctx.save();
  const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rx * 1.7);
  glow.addColorStop(0, `rgba(255,150,40,${flash ? 0.75 : 0.45})`);
  glow.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = glow;
  ellipsePath(ctx, p.x, p.y, rx * 1.7, ry * 1.7);
  ctx.fill();
  ctx.strokeStyle = flash ? '#ffe9a8' : '#ff8a1e';
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = flash ? 22 : 12;
  ctx.lineWidth = 3;
  ellipsePath(ctx, p.x, p.y, rx, ry);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,220,150,0.9)';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------ chrome balls

function drawChromeBall(ctx, x, y, rx, ry) {
  const r = Math.max(rx, ry);
  ctx.save();
  const g = ctx.createRadialGradient(x - rx * 0.38, y - ry * 0.42, r * 0.15, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#dfe7f2');
  g.addColorStop(0.75, '#8d99ab');
  g.addColorStop(1, '#454f5e');
  ctx.fillStyle = g;
  ellipsePath(ctx, x, y, rx, ry);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ellipsePath(ctx, x - rx * 0.36, y - ry * 0.44, rx * 0.26, ry * 0.16);
  ctx.fill();
  ctx.restore();
}

function drawBall(ctx, ball) {
  const p = toScreen(ball.x, ball.y);
  const t = tOf(ball.y);
  const rx = BALL_R * hScale(t);
  const ry = BALL_R * vScale(t);
  ctx.save();
  for (let i = ball.trail.length - 1; i >= 2; i -= 2) {
    const tp = ball.trail[i];
    const sp = toScreen(tp.x, tp.y);
    const f = i / ball.trail.length;
    const rr = rx * (1 - f * 0.7);
    const tg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, rr);
    tg.addColorStop(0, `rgba(214,234,255,${0.30 * (1 - f)})`);
    tg.addColorStop(1, 'rgba(120,180,255,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, rr, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipsePath(ctx, p.x + 4, p.y + ry * 0.8, rx * 0.95, ry * 0.36);
  ctx.fill();
  drawChromeBall(ctx, p.x, p.y, rx, ry);
  ctx.restore();
}

// A ball riding a ramp is drawn ON the ribbon, lifted by its height.
function drawRidingBall(ctx, ball) {
  const p = lifted(ball.x, ball.y, ball.h);
  const t = tOf(ball.y);
  drawChromeBall(ctx, p.x, p.y, BALL_R * hScale(t), BALL_R * vScale(t));
}

// ------------------------------------------------------------ rollover discs

function drawDisc(ctx, disc, lit) {
  const p = toScreen(disc.x, disc.y);
  const t = tOf(disc.y);
  const rx = DISC_R * hScale(t);
  const ry = DISC_R * vScale(t);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipsePath(ctx, p.x + 4, p.y + 6, rx * 1.02, ry * 1.02);
  ctx.fill();
  const g = ctx.createRadialGradient(p.x - rx * 0.3, p.y - ry * 0.4, 2, p.x, p.y, rx);
  if (lit) {
    g.addColorStop(0, '#c9ffd9');
    g.addColorStop(0.5, '#2fe07a');
    g.addColorStop(1, '#0a7a3c');
    ctx.shadowColor = '#2fe07a';
    ctx.shadowBlur = 16;
  } else {
    g.addColorStop(0, '#5d7263');
    g.addColorStop(0.5, '#33523f');
    g.addColorStop(1, '#16281c');
  }
  ctx.fillStyle = g;
  ellipsePath(ctx, p.x, p.y, rx, ry);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = lit ? '#d8ffe4' : 'rgba(190,220,200,0.4)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = lit ? '#eafff1' : 'rgba(220,240,228,0.55)';
  ctx.font = `900 ${Math.round(rx * 1.05)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(disc.letter, p.x, p.y + 1);
  ctx.restore();
}

// ------------------------------------------------------------ spinner

function drawSpinner(ctx, world) {
  const p = toScreen(SPINNER.x, SPINNER.y);
  const t = tOf(SPINNER.y);
  const s = scaleAt(t);
  const blade = SPINNER.gateR * hScale(t) * 1.87;
  const angle = world.spinner.angle;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipsePath(ctx, p.x + 4, p.y + 4, 16 * s, 7 * s);
  ctx.fill();
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 11 * s;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + blade * 0.3);
  ctx.lineTo(p.x, p.y - blade * 0.9);
  ctx.stroke();
  const vx = p.x;
  const vy = p.y - blade * 0.95;
  if (Math.abs(world.spinner.vel) > 2) {
    for (let i = 1; i <= 4; i++) {
      const a = angle - i * 0.35 * Math.sign(world.spinner.vel);
      ctx.strokeStyle = 'rgba(220,228,240,0.13)';
      ctx.lineWidth = 17 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(vx - Math.cos(a) * blade, vy - Math.sin(a) * blade * 0.45);
      ctx.lineTo(vx + Math.cos(a) * blade, vy + Math.sin(a) * blade * 0.45);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#eef2f8';
  ctx.lineWidth = 20 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(vx - Math.cos(angle) * blade, vy - Math.sin(angle) * blade * 0.45);
  ctx.lineTo(vx + Math.cos(angle) * blade, vy + Math.sin(angle) * blade * 0.45);
  ctx.stroke();
  ctx.fillStyle = '#ff8a1e';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(vx + sgn * Math.cos(angle) * blade, vy + sgn * Math.sin(angle) * blade * 0.45, 9 * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#39404c';
  ctx.beginPath(); ctx.arc(vx, vy, 12.5 * s, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ff8a1e';
  ctx.beginPath(); ctx.arc(vx, vy, 6.5 * s, 0, TAU); ctx.fill();
  // The feature's name, lettered large on the floor under the vane,
  // nudged left so the L plate never clips it.
  ctx.font = `900 ${Math.round(31 * s)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ff8a1e';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = 'rgba(8,3,0,0.8)';
  ctx.lineWidth = 5;
  const ly = p.y + blade * 1.3 + 14 * s;
  ctx.strokeText('SPIN', p.x - 30 * s, ly);
  ctx.fillStyle = '#ffe9c9';
  ctx.fillText('SPIN', p.x - 30 * s, ly);
  ctx.restore();
}

// ------------------------------------------------------------ ball lock

function drawBallLock(ctx, world) {
  const p = toScreen(LOCK.x, LOCK.y);
  const t = tOf(LOCK.y);
  const s = scaleAt(t);
  const rx = (LOCK.r + 12) * hScale(t);
  const ry = (LOCK.r + 12) * vScale(t);
  ctx.save();
  ctx.fillStyle = '#0d0805';
  ellipsePath(ctx, p.x, p.y, rx, ry);
  ctx.fill();
  ctx.strokeStyle = '#8a5a28';
  ctx.lineWidth = 4.4 * s;
  ctx.stroke();
  ctx.fillStyle = '#241207';
  ellipsePath(ctx, p.x, p.y - 1, rx * 0.75, ry * 0.72);
  ctx.fill();
  if (world.locksHeld === 1) {
    drawChromeBall(ctx, p.x, p.y - 9 * s, 15 * s, 13 * s);
  } else if (world.locksHeld >= 2) {
    drawChromeBall(ctx, p.x - 13 * s, p.y - 8 * s, 12 * s, 10.5 * s);
    drawChromeBall(ctx, p.x + 13 * s, p.y - 8 * s, 12 * s, 10.5 * s);
  }
  // A light ring around the crater, breathing slowly, so the dock
  // reads at a glance from anywhere on the table.
  const pulse = 0.72 + 0.28 * Math.sin(world.time * 3.1);
  ctx.save();
  ctx.strokeStyle = `rgba(255,176,32,${0.85 * pulse})`;
  ctx.shadowColor = '#ff9500';
  ctx.shadowBlur = 18;
  ctx.lineWidth = 3.5 * s + 1;
  ellipsePath(ctx, p.x, p.y, rx * 1.22, ry * 1.22);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,233,168,${0.9 * pulse})`;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 1.4;
  ellipsePath(ctx, p.x, p.y, rx * 1.13, ry * 1.13);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffe9c9';
  ctx.font = `900 ${Math.round(25 * s)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(8,3,0,0.8)';
  ctx.lineWidth = 5;
  const ly = p.y + ry + 17 * s;
  ctx.strokeText('LOCK', p.x, ly);
  ctx.fillText('LOCK', p.x, ly);
  ctx.restore();
}

// ------------------------------------------------------------ bumpers

function drawBumper(ctx, bp, flash, ring) {
  const p = toScreen(bp.x, bp.y);
  const t = tOf(bp.y);
  const rx = BUMPER_R * hScale(t);
  const ry = BUMPER_R * vScale(t);
  const s = scaleAt(t);
  const hgt = 30 * s;
  const topY = p.y - hgt;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ellipsePath(ctx, p.x + 9, p.y + 9, rx * 1.06, ry * 1.1);
  ctx.fill();
  const wall = ctx.createLinearGradient(0, topY, 0, p.y + ry);
  wall.addColorStop(0, '#8a3a14');
  wall.addColorStop(0.5, '#5f2408');
  wall.addColorStop(1, '#331304');
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.moveTo(p.x - rx, topY);
  ctx.lineTo(p.x - rx, p.y);
  ctx.ellipse(p.x, p.y, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(p.x + rx, topY);
  ctx.ellipse(p.x, topY, rx, ry, 0, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (const [fx, alpha] of [[-0.62, 0.20], [-0.2, 0.10], [0.35, 0.16], [0.72, 0.08]]) {
    ctx.fillStyle = `rgba(255,190,120,${alpha})`;
    ctx.fillRect(p.x + fx * rx - 5, topY, 10, hgt + ry);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(p.x - rx, p.y - 2, rx * 2, ry + 4);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = flash > 0 ? 30 : 15;
  ctx.fillStyle = flash > 0 ? '#ffab3e' : '#ff8a1e';
  ellipsePath(ctx, p.x, topY, rx, ry);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#4a2410';
  ellipsePath(ctx, p.x, topY, rx * 0.82, ry * 0.82);
  ctx.fill();
  const pool = ctx.createRadialGradient(p.x - rx * 0.15, topY - ry * 0.2, 2, p.x, topY, rx * 0.66);
  pool.addColorStop(0, '#fff0a0');
  pool.addColorStop(0.45, '#ffc21a');
  pool.addColorStop(0.8, '#ff7a00');
  pool.addColorStop(1, '#e83a00');
  ctx.fillStyle = pool;
  ellipsePath(ctx, p.x, topY, rx * 0.66, ry * 0.66);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,170,0.85)';
  for (const [bx, by, br] of [[-0.3, -0.1, 4.5], [0.22, 0.18, 3.4], [0.05, -0.3, 2.6]]) {
    ctx.beginPath();
    ctx.arc(p.x + bx * rx, topY + by * ry, br * s + 1, 0, TAU);
    ctx.fill();
  }
  if (ring > 0) {
    const f = 1 - ring / 0.28;
    ctx.strokeStyle = `rgba(255,190,90,${0.7 * (1 - f)})`;
    ctx.lineWidth = 3;
    ellipsePath(ctx, p.x, topY, rx * (1 + f * 0.45), ry * (1 + f * 0.45));
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------ drop targets

function drawDropTarget(ctx, plate, down) {
  const p = toScreen(plate.x, plate.y);
  const t = tOf(plate.y);
  const s = scaleAt(t);
  ctx.save();
  if (down) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ellipsePath(ctx, p.x + 4, p.y + 6, 36 * s, 11 * s);
    ctx.fill();
    const slab = [
      { x: p.x - 34 * s, y: p.y + 8 * s },
      { x: p.x - 24 * s, y: p.y - 12 * s },
      { x: p.x + 34 * s, y: p.y - 12 * s },
      { x: p.x + 24 * s, y: p.y + 8 * s },
    ];
    fillPoly(ctx, slab, '#0d7e9e');
    ctx.strokeStyle = '#a5f2ff';
    ctx.lineWidth = 2;
    trace(ctx, slab);
    ctx.stroke();
    ctx.save();
    ctx.translate(p.x, p.y - 2 * s);
    ctx.transform(1, 0, 0, 0.45, 0, 0);
    ctx.fillStyle = '#eafcff';
    ctx.font = `900 ${Math.round(30 * s)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(plate.letter, 0, 0);
    ctx.restore();
    fillPoly(ctx, [
      { x: p.x - 12 * s, y: p.y + 10 * s },
      { x: p.x - 12 * s, y: p.y + 2 * s },
      { x: p.x + 12 * s, y: p.y + 2 * s },
      { x: p.x + 12 * s, y: p.y + 10 * s },
    ], '#083c4e');
    ctx.restore();
    return;
  }
  const hw = 30 * hScale(t);
  const hgt = 60 * s;
  const lean = 6 * s;
  const side = 8 * s;
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ellipsePath(ctx, p.x + 4, p.y + 5, hw + 8 * s, 8 * s);
  ctx.fill();
  fillPoly(ctx, [
    { x: p.x + hw, y: p.y },
    { x: p.x + hw + side, y: p.y - lean },
    { x: p.x + hw + side, y: p.y - hgt - lean },
    { x: p.x + hw, y: p.y - hgt },
  ], '#083c4e');
  fillPoly(ctx, [
    { x: p.x - hw, y: p.y - hgt },
    { x: p.x - hw + side, y: p.y - hgt - lean },
    { x: p.x + hw + side, y: p.y - hgt - lean },
    { x: p.x + hw, y: p.y - hgt },
  ], '#a5f2ff');
  const g = ctx.createLinearGradient(p.x, p.y - hgt, p.x, p.y);
  g.addColorStop(0, '#3fe3f5');
  g.addColorStop(1, '#0d7e9e');
  const face = [
    { x: p.x - hw, y: p.y - hgt },
    { x: p.x + hw, y: p.y - hgt },
    { x: p.x + hw, y: p.y },
    { x: p.x - hw, y: p.y },
  ];
  fillPoly(ctx, face, g);
  ctx.strokeStyle = 'rgba(234,252,255,0.8)';
  ctx.lineWidth = 1.6;
  trace(ctx, face);
  ctx.stroke();
  ctx.fillStyle = '#eafcff';
  ctx.font = `900 ${Math.round(34 * s)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(4,40,54,0.65)';
  ctx.lineWidth = 4;
  const ly = p.y - hgt / 2;
  ctx.strokeText(plate.letter, p.x, ly);
  ctx.fillText(plate.letter, p.x, ly);
  ctx.restore();
}

// ------------------------------------------------------------ slingshots
// Solid bright-red triangles with a glowing white rubber band along
// the striking edge - drawn from the physics segments' own endpoints.

function slingCorners(kind) {
  const face = SEGMENTS.find((s) => s.kind === kind);
  const A = face.a;
  const C = face.b;
  const outer = SEGMENTS.find((s) => s.kind === 'wall' && s.b[0] === C[0] && s.b[1] === C[1]);
  return { A, B: outer.a, C };
}

function drawSlingshot(ctx, kind, flash) {
  const { A, B, C } = slingCorners(kind);
  const a = toScreen(A[0], A[1]);
  const b = toScreen(B[0], B[1]);
  const c = toScreen(C[0], C[1]);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipsePath(ctx, (a.x + b.x + c.x) / 3 + 5, (a.y + b.y + c.y) / 3 + 8, 52, 13);
  ctx.fill();
  const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
  g.addColorStop(0, flash > 0 ? '#ff6a3a' : '#f24824');
  g.addColorStop(1, '#c22408');
  fillPoly(ctx, [a, b, c], g);
  ctx.strokeStyle = '#6d0f02';
  ctx.lineWidth = 2.6;
  trace(ctx, [a, b, c]);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(110,14,0,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
  ctx.lineTo((a.x + c.x) / 2 + 6, (a.y + c.y) / 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.40)';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = flash > 0 ? 26 : 15;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffe9d6';
  ctx.lineWidth = 6.5;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  for (const p of [a, b, c]) {
    ctx.fillStyle = '#39404c';
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d7dbe2';
    ctx.beginPath(); ctx.arc(p.x - 1.5, p.y - 1.5, 2.6, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------ the drain

function drawDrain(ctx, rng) {
  const c = toScreen(DRAIN.x, DRAIN.y);
  const t = tOf(DRAIN.y);
  const rx = 58 * hScale(t);
  const ry = 20 * vScale(t);
  ctx.save();
  const halo = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, rx * 1.5);
  halo.addColorStop(0, 'rgba(255,90,0,0.30)');
  halo.addColorStop(1, 'rgba(255,90,0,0)');
  ctx.fillStyle = halo;
  ellipsePath(ctx, c.x, c.y, rx * 1.5, ry * 2.0);
  ctx.fill();
  const pts = [];
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const jitter = 0.82 + rng() * 0.3;
    pts.push({ x: c.x + Math.cos(a) * rx * jitter, y: c.y + Math.sin(a) * ry * jitter });
  }
  fillPoly(ctx, pts, '#070201');
  const heart = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, rx * 0.55);
  heart.addColorStop(0, '#ffe98a');
  heart.addColorStop(0.5, '#ff8a1e');
  heart.addColorStop(1, 'rgba(200,50,0,0)');
  ctx.fillStyle = heart;
  ellipsePath(ctx, c.x, c.y, rx * 0.55, ry * 0.55);
  ctx.fill();
  ctx.strokeStyle = '#ff8c1a';
  ctx.shadowColor = '#ff5a00';
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx * 0.94, ry * 0.94, 0, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ centre post + save lamp

function drawCenterPost(ctx) {
  const p = toScreen(CENTER_POST.x, CENTER_POST.y);
  const s = scaleAt(tOf(CENTER_POST.y));
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ellipsePath(ctx, p.x + 3, p.y + 4, 10 * s, 4 * s);
  ctx.fill();
  ctx.fillStyle = '#39404c';
  ellipsePath(ctx, p.x, p.y - 6 * s, 8 * s, 10 * s);
  ctx.fill();
  ctx.fillStyle = '#d7dbe2';
  ellipsePath(ctx, p.x - 2 * s, p.y - 9 * s, 3 * s, 4 * s);
  ctx.fill();
  ctx.restore();
}

function drawSaveLamp(ctx, world) {
  // A compact lamp label on the floor between the multiplier insert
  // row (table y 648) and the flipper pivots (table y 714) - small,
  // so it reads as one lamp among the floor inserts, not a banner.
  const p = toScreen(300, 688);
  const open = world.saveTimer > 0;
  const available = open && !world.saveUsed;
  const blink = available && Math.sin(world.time * 9) > -0.2;
  ctx.save();
  ctx.translate(p.x, p.y);
  const w = 98;
  const h = 20;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 8);
  if (blink) {
    ctx.fillStyle = '#ffb020';
    ctx.shadowColor = '#ff9500';
    ctx.shadowBlur = 18;
  } else if (open) {
    ctx.fillStyle = '#7a4d16';
  } else {
    ctx.fillStyle = '#241708';
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#6b4a26';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = blink ? '#2a0e02' : open ? '#ffd9a0' : '#7d6a52';
  ctx.font = '900 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHOOT AGAIN', 0, 1);
  ctx.restore();
}

// ------------------------------------------------------------ flippers
// Drawn from the physics: the pivot and the tip are both projected, and
// the tapered bat is drawn along the screen direction between them.

function drawFlipper(ctx, world, side) {
  const f = world.flippers[side];
  const p = side === 'left' ? FLIPPERS.left : FLIPPERS.right;
  const sign = side === 'left' ? 1 : -1;
  const tip = {
    x: p.x + Math.cos(f.angle) * FLIPPERS.len * sign,
    y: p.y + Math.sin(f.angle) * FLIPPERS.len,
  };
  const P0 = toScreen(p.x, p.y);
  const P1 = toScreen(tip.x, tip.y);
  const dx = P1.x - P0.x;
  const dy = P1.y - P0.y;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const s = scaleAt(tOf(p.y));
  const baseHalf = 12.5 * s * 1.35;
  const tipHalf = 7.5 * s * 1.35;
  ctx.save();
  ctx.translate(P0.x, P0.y);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipsePath(ctx, len / 2 + 5, 10, len * 0.52, 9);
  ctx.fill();
  const body = [
    { x: 0, y: -baseHalf },
    { x: len - 12, y: -tipHalf },
    { x: len, y: 0 },
    { x: len - 12, y: tipHalf },
    { x: 0, y: baseHalf },
  ];
  const g = ctx.createLinearGradient(0, -baseHalf, 0, baseHalf);
  g.addColorStop(0, '#fffaf0');
  g.addColorStop(1, '#d9cdb2');
  fillPoly(ctx, body, g);
  ctx.strokeStyle = '#7a6a4d';
  ctx.lineWidth = 1.6;
  trace(ctx, body);
  ctx.stroke();
  ctx.save();
  trace(ctx, body);
  ctx.clip();
  ctx.fillStyle = '#d21f14';
  ctx.fillRect(2, -baseHalf, len - 6, baseHalf * 0.6);
  ctx.restore();
  ctx.fillStyle = '#3a3f47';
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------ particles / floats / message

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    const sp = toScreen(p.x, p.y);
    const f = 1 - p.t / p.life;
    const s = scaleAt(tOf(p.y));
    ctx.save();
    if (p.kind === 'spark') ctx.fillStyle = `rgba(255,230,160,${0.9 * f})`;
    else if (p.kind === 'ember') ctx.fillStyle = `rgba(255,150,60,${0.55 * f})`;
    else ctx.fillStyle = `rgba(255,${120 + Math.floor(100 * f)},40,${0.85 * f})`;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, p.size * s * (0.5 + f * 0.5), 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawFloats(ctx, world) {
  for (const f of world.floats) {
    const p = toScreen(f.x, f.y);
    const a = f.t < 0.15 ? f.t / 0.15 : 1 - Math.max(0, (f.t - f.life * 0.55) / (f.life * 0.45));
    ctx.save();
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.font = `900 ${f.size}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(20,5,0,0.85)';
    ctx.lineWidth = 6;
    const y = p.y - f.t * 34;
    ctx.strokeText(f.text, p.x, y);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(f.text, p.x, y);
    ctx.restore();
  }
}

function drawMessage(ctx, world) {
  if (!world.message) return;
  const m = world.message;
  const a = m.t < 0.12 ? m.t / 0.12 : 1 - Math.max(0, (m.t - m.life * 0.6) / (m.life * 0.4));
  ctx.save();
  ctx.globalAlpha = clamp(a, 0, 1);
  ctx.font = '900 54px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(20,5,0,0.9)';
  ctx.lineWidth = 10;
  ctx.strokeText(m.text, CX, 430);
  const g = ctx.createLinearGradient(0, 403, 0, 457);
  g.addColorStop(0, '#ffe9a8');
  g.addColorStop(0.5, '#ffab2e');
  g.addColorStop(1, '#ff5a00');
  ctx.fillStyle = g;
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = 24;
  ctx.fillText(m.text, CX, 430);
  ctx.restore();
}

// ------------------------------------------------------------ panels

function panelBox(ctx, rect) {
  ctx.save();
  ctx.fillStyle = '#150d08';
  ctx.strokeStyle = '#6b4a26';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 14);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,170,80,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(rect.x + 5, rect.y + 5, rect.w - 10, rect.h - 10, 10);
  ctx.stroke();
  ctx.restore();
}

const TONE_COLORS = {
  done: ['#37e08b', '#2fe07a'],
  armed: ['#ff6a3a', '#ff4a12'],
  progress: ['#ffb347', '#ffb347'],
  idle: ['#8d7a5f', '#5d4c36'],
};

// One key-cap for the CONTROLS guide: a small rounded box with an
// orange border, a darker base plate peeking out at the bottom for
// depth, a lit top edge, and the key's legend centred on the face.
function drawKeyCap(ctx, x, cy, w, legend) {
  const h = 26;
  const y = cy - h / 2;
  ctx.save();
  ctx.fillStyle = '#150a03';
  ctx.beginPath();
  ctx.roundRect(x, y + 2.5, w, h, 5);
  ctx.fill();
  const face = ctx.createLinearGradient(0, y, 0, y + h);
  face.addColorStop(0, '#40260f');
  face.addColorStop(1, '#241304');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();
  ctx.strokeStyle = '#ff7a1e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,150,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 3.5);
  ctx.lineTo(x + w - 5, y + 3.5);
  ctx.stroke();
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(legend, x + w / 2, cy + 1);
  ctx.restore();
}

function drawLeftPanel(ctx, world) {
  const r = LEFT_PANEL;
  panelBox(ctx, r);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#efe3cc';
  ctx.font = '900 42px "Arial Black", Arial, sans-serif';
  ctx.fillText('KRAKATOA', r.x + 24, r.y + 48);
  const tg = ctx.createLinearGradient(0, r.y + 66, 0, r.y + 112);
  tg.addColorStop(0, '#ffc46b');
  tg.addColorStop(1, '#ff5a00');
  ctx.fillStyle = tg;
  ctx.font = '900 53px "Arial Black", Arial, sans-serif';
  ctx.fillText('RISING', r.x + 24, r.y + 94);
  ctx.fillStyle = '#ff7a1e';
  ctx.fillRect(r.x + 24, r.y + 122, 200, 3);

  ctx.fillStyle = '#ffd9a0';
  ctx.font = '900 31px "Arial Black", Arial, sans-serif';
  ctx.fillText('MISSIONS', r.x + 24, r.y + 158);

  missions(world).forEach((m, i) => {
    const top = r.y + 190 + i * 104;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255,170,80,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x + 22, top - 12);
      ctx.lineTo(r.x + r.w - 22, top - 12);
      ctx.stroke();
    }
    // Attract mode lights every mission lamp at full colour.
    const tone = world.attract && m.tone === 'idle' ? 'progress' : m.tone;
    const [color, lamp] = TONE_COLORS[tone];
    ctx.fillStyle = lamp;
    ctx.shadowColor = lamp;
    ctx.shadowBlur = tone === 'idle' ? 0 : 15;
    ctx.beginPath();
    ctx.arc(r.x + 36, top + 24, 13, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(r.x + 32, top + 20, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f5ead2';
    ctx.font = '900 23px Arial, sans-serif';
    ctx.fillText(m.name, r.x + 58, top + 12);
    ctx.fillStyle = color;
    ctx.font = '900 30px Arial, sans-serif';
    ctx.fillText(m.status, r.x + 58, top + 46);
  });

  // A small erupting cone under the missions.
  const vx = r.x + r.w / 2;
  const vy = r.y + 652;
  ctx.fillStyle = '#3a2312';
  ctx.beginPath();
  ctx.moveTo(vx - 74, vy + 62);
  ctx.lineTo(vx - 16, vy - 30);
  ctx.lineTo(vx + 16, vy - 30);
  ctx.lineTo(vx + 74, vy + 62);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ff7a1e';
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = 9;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(vx - 15, vy - 28);
  ctx.quadraticCurveTo(vx - 4, vy + 8, vx - 10, vy + 58);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(vx + 13, vy - 28);
  ctx.quadraticCurveTo(vx + 8, vy + 14, vx + 18, vy + 58);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffb020';
  ellipsePath(ctx, vx, vy - 30, 15, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(96,92,98,0.55)';
  ellipsePath(ctx, vx, vy - 52, 30, 10);
  ctx.fill();
  ellipsePath(ctx, vx - 22, vy - 45, 20, 8);
  ctx.fill();
  ellipsePath(ctx, vx + 24, vy - 46, 22, 8);
  ctx.fill();
  ctx.restore();
}

function drawRightPanel(ctx, world) {
  const r = RIGHT_PANEL;
  panelBox(ctx, r);
  ctx.save();
  const cxr = r.x + r.w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = (text, y) => {
    ctx.fillStyle = '#c8a06a';
    ctx.font = '700 23px Arial, sans-serif';
    ctx.fillText(text, cxr, y);
  };
  if (world.state === 'ready') {
    // Attract mode: the score stack gives way to the TOP SCORES
    // board, with the standing jackpot teased underneath it.
    label('TOP SCORES', r.y + 52);
    const rows = [
      ['1', '2,500,000', '#ffd23e'],
      ['2', '1,750,000', '#dfe7f2'],
      ['3', '900,000', '#e09a5a'],
    ];
    rows.forEach(([rank, score, color], i) => {
      const ry = r.y + 118 + i * 68;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = i === 0 ? 12 : 0;
      ctx.beginPath();
      ctx.arc(r.x + 52, ry, 19, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#2a0e02';
      ctx.font = '900 24px Arial, sans-serif';
      ctx.fillText(rank, r.x + 52, ry + 1);
      ctx.fillStyle = color;
      ctx.font = `900 ${i === 0 ? 40 : 35}px "Arial Black", Arial, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(score, r.x + 84, ry + 1);
      ctx.textAlign = 'center';
    });
    label('JACKPOT', r.y + 322);
    ctx.fillStyle = '#ff8a1e';
    ctx.shadowColor = '#ff6a00';
    ctx.shadowBlur = 16;
    ctx.font = '900 50px "Arial Black", Arial, sans-serif';
    ctx.fillText(formatScore(world.jackpot), cxr, r.y + 368);
    ctx.shadowBlur = 0;
  } else if (world.state === 'over') {
    // Game over: the final score lives in the panel now.
    label('FINAL SCORE', r.y + 52);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '900 52px "Arial Black", Arial, sans-serif';
    ctx.shadowColor = '#ff6a00';
    ctx.shadowBlur = 20;
    ctx.fillText(formatScore(world.score), cxr, r.y + 104);
    ctx.shadowBlur = 0;
    if (world.newHigh) {
      ctx.fillStyle = '#ffb020';
      ctx.font = '900 27px "Arial Black", Arial, sans-serif';
      ctx.shadowColor = '#ff9500';
      ctx.shadowBlur = 14;
      ctx.fillText('NEW HIGH SCORE!', cxr, r.y + 156);
      ctx.shadowBlur = 0;
    }
    label('HIGH SCORE', r.y + 200);
    ctx.fillStyle = '#f5ead2';
    ctx.font = '900 36px Arial, sans-serif';
    ctx.fillText(formatScore(world.highScore), cxr, r.y + 238);
    label('BALL', r.y + 292);
    ctx.fillStyle = '#f5ead2';
    ctx.font = '900 38px Arial, sans-serif';
    ctx.fillText(`${world.ballNum} / 3`, cxr, r.y + 330);
  } else {
  label('SCORE', r.y + 52);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '900 59px "Arial Black", Arial, sans-serif';
  ctx.fillText(formatScore(world.score), cxr, r.y + 102);

  const mult = comboMult(world);
  if (mult > 1 && world.state === 'playing') {
    ctx.fillStyle = '#ffab2e';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.fillText(`COMBO x${mult}`, cxr, r.y + 144);
  }

  label('JACKPOT', r.y + 166);
  ctx.fillStyle = '#ff8a1e';
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = world.jackpotFlash > 0 ? 30 : 16;
  ctx.font = '900 50px "Arial Black", Arial, sans-serif';
  ctx.fillText(formatScore(world.jackpot), cxr, r.y + 212);
  ctx.shadowBlur = 0;

  label('HIGH SCORE', r.y + 260);
  ctx.fillStyle = '#f5ead2';
  ctx.font = '900 36px Arial, sans-serif';
  ctx.fillText(formatScore(world.highScore), cxr, r.y + 298);

  label('BALL', r.y + 348);
  ctx.fillStyle = '#f5ead2';
  ctx.font = '900 38px Arial, sans-serif';
  ctx.fillText(`${world.ballNum} / 3`, cxr, r.y + 386);
  }

  // The banner slot: PLAY / PLAY AGAIN / MULTIBALL.
  const bx = PANEL_BUTTON.x;
  const by = PANEL_BUTTON.y;
  const bw = PANEL_BUTTON.w;
  const bh = PANEL_BUTTON.h;
  let bannerText = 'MULTIBALL';
  let bannerLit = false;
  if (world.state === 'ready') { bannerText = 'PLAY'; bannerLit = true; }
  else if (world.state === 'over') { bannerText = 'PLAY AGAIN'; bannerLit = true; }
  else if (world.multiball) { bannerText = 'MULTIBALL'; bannerLit = true; }
  const pulse = bannerLit && world.state !== 'playing'
    ? 0.85 + 0.15 * Math.sin(world.time * 4)
    : 1;
  ctx.save();
  ctx.globalAlpha = bannerLit ? pulse : 0.45;
  const bg = ctx.createLinearGradient(0, by, 0, by + bh);
  bg.addColorStop(0, '#ffc46b');
  bg.addColorStop(0.5, '#ff8a1e');
  bg.addColorStop(1, '#f25c00');
  ctx.fillStyle = bg;
  ctx.shadowColor = '#ff8a1e';
  ctx.shadowBlur = bannerLit ? 22 : 0;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#2a0e02';
  ctx.font = '900 35px "Arial Black", Arial, sans-serif';
  ctx.fillText(bannerText, cxr, by + bh / 2 + 1);
  ctx.restore();

  for (let i = 0; i < 3; i++) {
    drawChromeBall(ctx, cxr + (i - 1) * 54, by + bh + 44, 14, 14);
  }

  // The controls guide lives in this panel now, under the banner
  // and its three chrome balls, in every scene (the start scene's
  // old one-line "Hold SPACE to launch" hint is gone - this block
  // covers it). Every key the game actually answers to (see
  // input.js - Z and the left arrow swing the left flipper, slash
  // and the right arrow the right one, holding Space charges the
  // plunger and releasing launches, P pauses, M mutes; holding a
  // table half flips on pointer/touch). Same key-cap style as
  // before, labels at the mission-name size of 23 px, everything
  // left-aligned on the panels' usual x + 24 edge, the heading
  // styled exactly like MISSIONS. Five rows: Mute has its own row
  // (sharing one with Pause pushed its label to the panel's right
  // edge). The SPACE cap is exactly the key column's width
  // (two small caps plus their gap), never wider. The block is
  // anchored to the banner slot (by), so it rides with the banner
  // and the chrome balls as one group; the slot was lifted (see
  // PANEL_BUTTON in config.js) and each scene's score stack above
  // it tightened, so the block now ends well clear of the panel's
  // lower border instead of crowding it.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '900 31px "Arial Black", Arial, sans-serif';
  ctx.fillText('CONTROLS', r.x + 24, by + 156);
  const KEY_W = 28;
  const KEY_GAP = 5;
  const COL_W = KEY_W * 2 + KEY_GAP;
  const LABEL_X = r.x + 24 + COL_W + 13;
  const CONTROL_ROWS = [
    { keys: ['Z', '←'], label: 'Left flipper' },
    { keys: ['/', '→'], label: 'Right flipper' },
    { keys: ['SPACE'], label: 'Launch (hold)' },
    { keys: ['P'], label: 'Pause' },
    { keys: ['M'], label: 'Mute' },
  ];
  ctx.fillStyle = '#f5ead2';
  ctx.font = '900 23px Arial, sans-serif';
  CONTROL_ROWS.forEach((row, i) => {
    const cy = by + 192 + i * 32;
    let kx = r.x + 24;
    row.keys.forEach((legend) => {
      const w = legend === 'SPACE' ? COL_W : KEY_W;
      drawKeyCap(ctx, kx, cy, w, legend);
      kx += w + KEY_GAP;
    });
    ctx.fillText(row.label, LABEL_X, cy);
  });
  ctx.restore();
}

// ------------------------------------------------------------ overlays

function drawEndOverlay(ctx, world) {
  // The end scene lays only a thin veil over the table: the table
  // stays at near-full brightness under it, and the final score and
  // the NEW HIGH SCORE live in the right panel (see drawRightPanel).
  ctx.save();
  trace(ctx, tableOutline(1.17));
  ctx.fillStyle = 'rgba(5,2,10,0.15)';
  ctx.fill();
  ctx.restore();
}

// While a player-served ball waits on the plunger, a pulsing hint in
// the right panel at the ball's own height points back at the lane:
// hold Space to charge, release to launch. It lives in the panel, so
// it never touches the table, and it vanishes the moment the ball
// leaves the lane. Auto-served multiball balls launch themselves, so
// they never show it.
function drawPlungerHint(ctx, world) {
  if (world.state !== 'playing') return;
  const pb = world.balls.find((b) => b.onPlunger && !b.auto);
  if (!pb) return;
  const y = toScreen(PLUNGER.cx, PLUNGER.restY).y;
  ctx.save();
  ctx.globalAlpha = 0.72 + 0.28 * Math.sin(world.time * 5);
  ctx.fillStyle = '#ffd9a0';
  ctx.shadowColor = '#ff6a00';
  ctx.shadowBlur = 12;
  ctx.font = '900 20px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('← HOLD SPACE', RIGHT_PANEL.x + 16, y);
  ctx.restore();
}

// ------------------------------------------------------------ the frame

export function drawFrame(ctx, world) {
  const rngSea = mulberry32(world.seed * 7919 + 13);
  const rngIsle = mulberry32(world.seed * 104729 + 7);
  const rngWall = mulberry32(world.seed * 31337 + 3);
  const rngFloor = mulberry32(world.seed * 65599 + 29);
  const rngFire = mulberry32(world.seed * 1299709 + 5 + Math.floor(world.time * 9) * 131);
  const rngDrain = mulberry32(world.seed * 4099 + 17);
  const asleep = world.state === 'over' || world.dragon.asleep;
  const flick = 0.5 + 0.28 * Math.sin(world.time * 6.7) + 0.22 * Math.sin(world.time * 11.3 + 1.7);

  drawSea(ctx, rngSea);
  drawIsland(ctx, rngIsle);
  drawDragonBack(ctx);
  drawWalls(ctx, rngWall);
  drawFloor(ctx, rngFloor, flick);
  drawFloorLamps(ctx, world);

  drawArrowLamp(ctx, RAMPS[0].entry.x, RAMPS[0].entry.y, '84,185,255');
  drawArrowLamp(ctx, RAMPS[1].entry.x, RAMPS[1].entry.y, '58,255,138');
  for (const s of INLANES) drawArrowLamp(ctx, s.x, s.y, '255,150,50');

  // The big JACKPOT floor lettering belongs to the play scene only.
  if (world.state === 'playing') drawJackpotText(ctx, world);
  drawSegments(ctx);
  drawPlunger(ctx, world);

  // Ramps, then the balls riding them, then the dragon head over both.
  RAMPS.forEach((ramp, i) => drawRamp(ctx, ramp, RAMP_PALETTES[i]));
  for (const ball of world.balls) {
    if (ball.live && ball.ramp) drawRidingBall(ctx, ball);
  }
  drawDragonHead(ctx, asleep, world.time);
  if (!asleep && world.dragon.breath > 0) {
    drawFireCone(ctx, rngFire, Math.min(1, world.dragon.breath));
  }
  drawHealthBar(ctx, world);
  drawMouthTarget(ctx, world);

  DISCS.forEach((d, i) => drawDisc(ctx, d, world.discs[i] || world.attract));
  drawSpinner(ctx, world);
  BUMPERS.forEach((bp, i) => drawBumper(ctx, bp, world.bumperFlash[i], world.bumperRing[i]));
  // The LOCK dock is drawn after the bumpers and ramps: up in the
  // right edge lane it must stay fully visible as the feature it is.
  drawBallLock(ctx, world);
  PLATES.forEach((p, i) => drawDropTarget(ctx, p, world.plates[i].down));

  drawSlingshot(ctx, 'slingL', world.slingFlash.left);
  drawSlingshot(ctx, 'slingR', world.slingFlash.right);
  if (world.postUp || (world.saveTimer > 0 && !world.saveUsed)) drawCenterPost(ctx);
  drawDrain(ctx, rngDrain);
  drawSaveLamp(ctx, world);

  for (const ball of world.balls) {
    if (ball.ramp) continue;
    drawBall(ctx, ball);
  }
  drawFlipper(ctx, world, 'left');
  drawFlipper(ctx, world, 'right');

  drawParticles(ctx, world);
  drawFloats(ctx, world);
  drawMessage(ctx, world);

  if (world.state === 'over') drawEndOverlay(ctx, world);
  if (world.paused) {
    ctx.save();
    ctx.fillStyle = 'rgba(5,2,10,0.45)';
    ctx.fillRect(0, 0, 1280, 800);
    ctx.fillStyle = '#ffe9c9';
    ctx.font = '900 44px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', CX, 400);
    ctx.restore();
  }

  drawLeftPanel(ctx, world);
  drawRightPanel(ctx, world);
  drawPlungerHint(ctx, world);
}
