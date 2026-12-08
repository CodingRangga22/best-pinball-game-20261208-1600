// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The frame is drawn as a pinball cabinet: a MISSION MATRIX panel on the left, the
// neon table in the middle, and a score, stats and controls panel on the right, all of it
// live from the world's state. Everything is vector shapes on canvas: the space backdrop,
// the table, the flippers, the silver ball and its light trail, the spinner, and the title
// and game over panels. No image, font or sound is loaded from outside; the game runs
// offline from static files.
import {
  ARCH, BALLS_PER_GAME, FIELD, FLIPPER, FONT, GALAXY, PANELS, PALETTE, POINTS, RAMP,
  SPINNER, TABLE, UI,
} from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const LAMP_COLORS = [PALETTE.neonBlue, PALETTE.neonPurple, PALETTE.neonOrange, PALETTE.neonYellow];

function starPoints(cx, cy, outer, inner, points) {
  const path = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (index / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    path.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return path;
}

function bezierPoint(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function formatScore(value) {
  return value.toLocaleString('en-US');
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  // The starfield is fixed at boot so the backdrop never shimmers between frames.
  const starRandom = createRandom(1337);
  const stars = [];
  for (let index = 0; index < 150; index += 1) {
    stars.push({
      x: starRandom() * FIELD.width,
      y: starRandom() * FIELD.height,
      r: 0.6 + starRandom() * 1.6,
      phase: starRandom() * Math.PI * 2,
    });
  }

  // Asteroid dust scattered over the table's empty mid band: pure decoration, fixed at
  // boot, and the world never collides with it.
  const dustRandom = createRandom(4242);
  const asteroids = [];
  for (let index = 0; index < 26; index += 1) {
    asteroids.push({
      x: 415 + dustRandom() * 420,
      y: 385 + dustRandom() * 175,
      r: 1.5 + dustRandom() * 2.2,
      sparkle: dustRandom() < 0.3,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, weight) {
    const key = `${weight || 'bold'} ${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 'bold'} ${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'center';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function outlineText(value, x, y, size, fill, stroke, lineWidth, align) {
    context.font = font(size, 'bold');
    context.textAlign = align || 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    context.lineWidth = lineWidth;
    context.strokeStyle = stroke;
    context.strokeText(value, x, y);
    context.fillStyle = fill;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function drawStar(cx, cy, outer, inner, fill) {
    const path = starPoints(cx, cy, outer, inner, 5);
    context.beginPath();
    context.moveTo(path[0].x, path[0].y);
    for (let index = 1; index < path.length; index += 1) context.lineTo(path[index].x, path[index].y);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }

  function drawPlanet(cx, cy, radius, base, band, ring) {
    const gradient = context.createRadialGradient(cx - radius * 0.35, cy - radius * 0.4, radius * 0.1, cx, cy, radius);
    gradient.addColorStop(0, band);
    gradient.addColorStop(1, base);
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.fillStyle = gradient;
    context.fill();
    context.save();
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.fillRect(cx - radius, cy - radius * 0.25, radius * 2, radius * 0.16);
    context.fillRect(cx - radius, cy + radius * 0.3, radius * 2, radius * 0.12);
    context.restore();
    if (ring) {
      context.save();
      context.translate(cx, cy);
      context.rotate(-0.35);
      context.beginPath();
      context.ellipse(0, 0, radius * 1.7, radius * 0.42, 0, 0, Math.PI * 2);
      context.strokeStyle = PALETTE.neonOrange;
      context.lineWidth = 5;
      context.stroke();
      context.restore();
    }
  }

  function drawSpace(state) {
    const space = context.createLinearGradient(0, 0, 0, FIELD.height);
    space.addColorStop(0, PALETTE.spaceDeep);
    space.addColorStop(0.6, PALETTE.spaceMid);
    space.addColorStop(1, PALETTE.backdrop);
    context.fillStyle = space;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Soft nebula clouds in the two gaps between the panels and the table.
    const nebula = (x, y, radius, color) => {
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };
    nebula(322, 360, 190, 'rgba(165,92,255,0.16)');
    nebula(958, 330, 180, 'rgba(57,198,255,0.14)');
    // Twinkling stars.
    for (const star of stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(state.time * 2 + star.phase);
      context.globalAlpha = twinkle;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Small worlds in the gaps: a ringed planet top left, companions on the right and low.
    drawPlanet(322, 118, 30, '#b3541e', '#ffb347', true);
    drawPlanet(958, 100, 20, '#9a3412', '#fdba74', false);
    drawPlanet(322, 636, 22, '#0e7490', '#67e8f9', false);
    drawPlanet(958, 624, 32, '#5b2d8e', '#c084fc', false);
  }

  function drawFrame(state) {
    // Metallic purple-blue frame with lamps all the way round.
    const frame = context.createLinearGradient(TABLE.x, TABLE.y, TABLE.x + TABLE.width, TABLE.y + TABLE.height);
    frame.addColorStop(0, PALETTE.frameLight);
    frame.addColorStop(0.5, PALETTE.frame);
    frame.addColorStop(1, PALETTE.frameDark);
    context.fillStyle = frame;
    roundRect(TABLE.x, TABLE.y, TABLE.width, TABLE.height, 18);
    context.fill();
    context.fillStyle = PALETTE.tableFace;
    roundRect(TABLE.x + TABLE.frame, TABLE.y + TABLE.frame, TABLE.width - TABLE.frame * 2, TABLE.height - TABLE.frame * 2, 12);
    context.fill();
    // Lamps around the frame, chasing with time.
    const lamp = (x, y, index) => {
      const glow = 0.55 + 0.45 * Math.sin(state.time * 4 - index * 0.9);
      context.globalAlpha = glow;
      context.fillStyle = LAMP_COLORS[index % LAMP_COLORS.length];
      context.beginPath();
      context.arc(x, y, 4.5, 0, Math.PI * 2);
      context.fill();
    };
    context.globalAlpha = 1;
    let index = 0;
    for (let x = TABLE.x + 26; x <= TABLE.x + TABLE.width - 26; x += 30) {
      lamp(x, TABLE.y + 7, index);
      index += 1;
      lamp(x, TABLE.y + TABLE.height - 7, index);
      index += 1;
    }
    for (let y = TABLE.y + 34; y <= TABLE.y + TABLE.height - 34; y += 30) {
      lamp(TABLE.x + 7, y, index);
      index += 1;
      lamp(TABLE.x + TABLE.width - 7, y, index);
      index += 1;
    }
    context.globalAlpha = 1;
  }

  function panelShell(panel) {
    context.fillStyle = PALETTE.darkPanel;
    roundRect(panel.x, panel.y, panel.width, panel.height, 14);
    context.fill();
    context.strokeStyle = PALETTE.frame;
    context.lineWidth = 2;
    context.stroke();
  }

  function panelLamp(cx, cy, lit, litColor) {
    context.beginPath();
    context.arc(cx, cy, 9, 0, Math.PI * 2);
    if (lit) {
      context.save();
      context.shadowColor = litColor;
      context.shadowBlur = 12;
      context.fillStyle = litColor;
      context.fill();
      context.restore();
    } else {
      context.fillStyle = '#23265e';
      context.fill();
      context.strokeStyle = '#4a4480';
      context.lineWidth = 1.5;
      context.stroke();
    }
  }

  function drawLeftPanel(state) {
    const panel = PANELS.left;
    panelShell(panel);
    const cx = panel.x + panel.width / 2;
    const left = panel.x + 14;
    text('MISSION MATRIX', cx, panel.y + 34, 17, PALETTE.neonYellow, 'center', 'bold');
    context.strokeStyle = '#4a4480';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(left, panel.y + 46);
    context.lineTo(panel.x + panel.width - 14, panel.y + 46);
    context.stroke();

    const litCount = state.galaxy.filter((letter) => letter.lit).length;
    const rows = [
      {
        name: 'GALAXY ROLLOVERS',
        status: state.jackpotLit ? 'JACKPOT LIT' : `${litCount} / 6 LETTERS LIT`,
        active: state.jackpotLit || litCount > 0,
        lit: state.jackpotLit,
        lamp: PALETTE.neonYellow,
      },
      {
        name: 'ORBIT RAMP',
        status: `SHOTS ${state.stats.ramps} · ${formatScore(5000)} PTS`,
        active: state.stats.ramps > 0,
        lit: state.stats.ramps > 0,
        lamp: PALETTE.neonBlue,
      },
      {
        name: 'COMBO x2',
        status: state.comboTimer > 0 ? `ACTIVE · ${Math.ceil(state.comboTimer)}s` : 'READY',
        active: state.comboTimer > 0,
        lit: state.comboTimer > 0,
        lamp: PALETTE.neonOrange,
      },
      {
        name: 'BALL SAVE',
        status: state.ballSave > 0 ? `${Math.ceil(state.ballSave)}s LEFT` : 'OFF',
        active: state.ballSave > 0,
        lit: state.ballSave > 0,
        lamp: PALETTE.neonYellow,
      },
      {
        name: 'JACKPOT',
        status: `${formatScore(POINTS.jackpot)} · ${state.jackpotLit ? 'ARMED' : 'DARK'}`,
        active: state.jackpotLit,
        lit: state.jackpotLit,
        lamp: PALETTE.neonYellow,
      },
    ];
    rows.forEach((row, rowIndex) => {
      const rowY = panel.y + 56 + rowIndex * 88;
      text(row.name, left, rowY + 24, 15, PALETTE.white, 'left', 'bold');
      text(row.status, left, rowY + 48, 13, row.active ? PALETTE.neonYellow : PALETTE.muted, 'left', 'bold');
      panelLamp(panel.x + panel.width - 26, rowY + 18, row.lit, row.lamp);
      if (rowIndex === 0) {
        // The six GALAXY letter lights, filling as the rollovers light.
        for (let index = 0; index < GALAXY.letters.length; index += 1) {
          const circleX = panel.x + 25 + index * 35;
          const circleY = rowY + 68;
          const lit = state.galaxy[index].lit;
          context.beginPath();
          context.arc(circleX, circleY, 11, 0, Math.PI * 2);
          if (lit) {
            context.save();
            context.shadowColor = PALETTE.neonYellow;
            context.shadowBlur = 10;
            context.fillStyle = '#3a2f00';
            context.fill();
            context.restore();
            context.strokeStyle = PALETTE.neonYellow;
            context.lineWidth = 2;
            context.stroke();
          } else {
            context.fillStyle = '#171a3d';
            context.fill();
            context.strokeStyle = '#4a4480';
            context.lineWidth = 1.5;
            context.stroke();
          }
          text(GALAXY.letters[index], circleX, circleY + 4, 11, lit ? PALETTE.neonYellow : PALETTE.muted, 'center', 'bold');
        }
      }
      if (rowIndex < rows.length - 1) {
        context.strokeStyle = 'rgba(74,68,128,0.6)';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(left, rowY + 80);
        context.lineTo(panel.x + panel.width - 14, rowY + 80);
        context.stroke();
      }
    });

    // Bottom boxes: the multiplier and the ball save, big enough to read at a glance.
    const boxY = panel.y + 516;
    const boxes = [
      { x: left, label: 'MULTIPLIER', value: `x${state.multiplier}`, color: state.multiplier > 1 ? PALETTE.neonOrange : PALETTE.white },
      { x: left + 112, label: 'BALL SAVE', value: state.ballSave > 0 ? `${Math.ceil(state.ballSave)}s` : 'OFF', color: state.ballSave > 0 ? PALETTE.neonYellow : PALETTE.white },
    ];
    for (const box of boxes) {
      context.fillStyle = '#171a3d';
      roundRect(box.x, boxY, 104, 80, 10);
      context.fill();
      context.strokeStyle = '#4a4480';
      context.lineWidth = 1.5;
      context.stroke();
      text(box.label, box.x + 52, boxY + 20, 11, PALETTE.muted, 'center', 'bold');
      text(box.value, box.x + 52, boxY + 60, 28, box.color, 'center', 'bold');
    }
    text('LIGHT ALL SIX LETTERS', cx, boxY + 122, 12, PALETTE.muted, 'center', 'bold');
    text('TO ARM THE JACKPOT', cx, boxY + 142, 12, PALETTE.muted, 'center', 'bold');
    text('GALAXY PINBALL', cx, panel.y + panel.height - 16, 13, PALETTE.iceBlue, 'center', 'bold');
  }

  function drawRightPanel(state, best, audioOn) {
    const panel = PANELS.right;
    panelShell(panel);
    const cx = panel.x + panel.width / 2;
    const left = panel.x + 14;
    const right = panel.x + panel.width - 14;

    // Top row: which ball, the combo state and the bonus multiplier.
    const ballNumber = Math.min(BALLS_PER_GAME - state.ballsLeft + 1, BALLS_PER_GAME);
    const minis = [
      { label: 'BALL', value: `${ballNumber}/${BALLS_PER_GAME}`, color: PALETTE.white },
      { label: 'COMBO', value: state.comboLit ? 'x2' : 'OFF', color: state.comboLit ? PALETTE.neonOrange : PALETTE.white },
      { label: 'BONUS', value: `x${state.multiplier}`, color: state.multiplier > 1 ? PALETTE.neonYellow : PALETTE.white },
    ];
    minis.forEach((mini, index) => {
      const boxX = left + index * 76;
      context.fillStyle = '#171a3d';
      roundRect(boxX, panel.y + 14, 70, 48, 8);
      context.fill();
      context.strokeStyle = '#4a4480';
      context.lineWidth = 1.5;
      context.stroke();
      text(mini.label, boxX + 35, panel.y + 30, 10, PALETTE.muted, 'center', 'bold');
      text(mini.value, boxX + 35, panel.y + 54, 17, mini.color, 'center', 'bold');
    });

    // The score itself, the biggest digits on the cabinet.
    text('SCORE', cx, panel.y + 92, 12, PALETTE.muted, 'center', 'bold');
    text(formatScore(state.score), cx, panel.y + 134, 38, PALETTE.neonYellow, 'center', 'bold');

    // The event banner: the most recent big event, in words.
    context.fillStyle = '#1a1030';
    roundRect(left, panel.y + 150, panel.width - 28, 48, 8);
    context.fill();
    context.strokeStyle = PALETTE.neonOrange;
    context.lineWidth = 2;
    context.stroke();
    text(state.lastEvent, cx, panel.y + 180, 14, PALETTE.neonYellow, 'center', 'bold');

    // The running totals.
    const stats = [
      { label: 'HIGH SCORE', value: formatScore(Math.max(best, state.score)) },
      { label: 'JACKPOT VALUE', value: formatScore(POINTS.jackpot) },
      { label: 'RAMPS CLEARED', value: String(state.stats.ramps) },
      { label: 'BUMPER HITS', value: String(state.stats.bumperHits) },
      { label: 'SPINNER TICKS', value: String(state.stats.spinnerTicks) },
    ];
    stats.forEach((stat, index) => {
      const rowY = panel.y + 232 + index * 31;
      text(stat.label, left, rowY, 13, PALETTE.muted, 'left', 'bold');
      text(stat.value, right, rowY, 16, PALETTE.white, 'right', 'bold');
    });
    context.strokeStyle = 'rgba(74,68,128,0.6)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left, panel.y + 378);
    context.lineTo(right, panel.y + 378);
    context.stroke();

    // The cabinet controls, as printed on the machine.
    text('CABINET CONTROLS', left, panel.y + 408, 15, PALETTE.neonYellow, 'left', 'bold');
    const controls = [
      { key: 'ARROWS / Z /', action: 'Flippers' },
      { key: 'HOLD SPACE', action: 'Launch' },
      { key: 'P', action: 'Pause' },
      { key: 'M', action: 'Mute' },
      { key: 'N', action: 'New Game' },
    ];
    controls.forEach((control, index) => {
      const rowY = panel.y + 436 + index * 27;
      text(control.key, left, rowY, 13, PALETTE.white, 'left', 'bold');
      text(control.action, right, rowY, 13, PALETTE.muted, 'right', 'normal');
    });

    // The two cabinet buttons (the input hit-tests these same rectangles).
    const buttons = [
      { rect: UI.audioButton, label: audioOn ? 'AUDIO: ON' : 'AUDIO: OFF', color: PALETTE.neonBlue },
      { rect: UI.newGameButton, label: 'NEW GAME', color: PALETTE.neonOrange },
    ];
    for (const button of buttons) {
      context.fillStyle = '#171a3d';
      roundRect(button.rect.x, button.rect.y, button.rect.width, button.rect.height, 10);
      context.fill();
      context.strokeStyle = button.color;
      context.lineWidth = 2;
      context.stroke();
      text(button.label, button.rect.x + button.rect.width / 2, button.rect.y + 28, 13, PALETTE.white, 'center', 'bold');
    }
  }

  function drawPanels(state, best, audioOn) {
    drawLeftPanel(state);
    drawRightPanel(state, best, audioOn);
  }

  function drawSign(x, y, width, height, label, lit, litColor, dimColor, time) {
    if (lit) {
      context.save();
      context.shadowColor = litColor;
      context.shadowBlur = 14 + 6 * Math.sin(time * 6);
      context.fillStyle = litColor;
      roundRect(x, y, width, height, 8);
      context.fill();
      context.restore();
    }
    context.fillStyle = lit ? '#1a1030' : PALETTE.darkPanel;
    roundRect(x + 2, y + 2, width - 4, height - 4, 6);
    context.fill();
    context.strokeStyle = lit ? litColor : dimColor;
    context.lineWidth = 2;
    context.stroke();
    text(label, x + width / 2, y + height / 2 + 7, 17, lit ? litColor : dimColor, 'center', 'bold');
  }

  /** The table's rails: the arch, the walls, the outlane dividers, the inlane guides and the
   * deflector rails, so the ball's boundaries read as part of the table. */
  function drawRails() {
    context.strokeStyle = 'rgba(124,130,232,0.85)';
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    context.ellipse(ARCH.cx, ARCH.cy, ARCH.rx, ARCH.ry, 0, Math.PI, Math.PI * 2);
    context.stroke();
    const rails = [
      [394, 195, 394, 660],
      [852, 195, 852, 560],
      [888, 195, 888, 660],
      [470, 520, 470, 600],
      [776, 520, 776, 600],
      [470, 600, 536, 638],
      [776, 600, 710, 638],
      [394, 300, 460, 380],
      [852, 300, 786, 380],
    ];
    context.beginPath();
    for (const rail of rails) {
      context.moveTo(rail[0], rail[1]);
      context.lineTo(rail[2], rail[3]);
    }
    context.stroke();
  }

  function drawSpinner(state) {
    const spinner = state.spinner;
    if (spinner.speed > 0.5) {
      context.save();
      context.shadowColor = PALETTE.neonBlue;
      context.shadowBlur = 16;
      context.fillStyle = 'rgba(57,198,255,0.35)';
      context.beginPath();
      context.arc(SPINNER.x, SPINNER.y, SPINNER.radius + 4, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.beginPath();
    context.arc(SPINNER.x, SPINNER.y, SPINNER.radius, 0, Math.PI * 2);
    context.fillStyle = PALETTE.darkPanel;
    context.fill();
    context.strokeStyle = PALETTE.neonBlue;
    context.lineWidth = 2.5;
    context.stroke();
    // Three spokes, turning with the disc.
    context.strokeStyle = PALETTE.iceBlue;
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    for (let spoke = 0; spoke < 3; spoke += 1) {
      const angle = spinner.angle + (spoke * Math.PI * 2) / 3;
      context.moveTo(SPINNER.x, SPINNER.y);
      context.lineTo(SPINNER.x + Math.cos(angle) * (SPINNER.radius - 3), SPINNER.y + Math.sin(angle) * (SPINNER.radius - 3));
    }
    context.stroke();
    context.beginPath();
    context.arc(SPINNER.x, SPINNER.y, 3, 0, Math.PI * 2);
    context.fillStyle = PALETTE.neonYellow;
    context.fill();
  }

  function drawFeatures(state) {
    const laneDivider = TABLE.laneDivider;
    const laneRight = TABLE.laneRight;
    // Asteroid dust over the mid table: decoration only, drawn under everything else here.
    for (const rock of asteroids) {
      context.globalAlpha = 0.5;
      if (rock.sparkle) {
        drawStar(rock.x, rock.y, 4.5, 1.8, PALETTE.iceBlue);
      } else {
        context.beginPath();
        context.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
        context.fillStyle = '#8d94c8';
        context.fill();
      }
    }
    context.globalAlpha = 1;
    // Launch lane: faint rails and the LAUNCH label with its yellow arrow.
    context.strokeStyle = 'rgba(57,198,255,0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(laneDivider + 4, 70);
    context.lineTo(laneDivider + 4, 650);
    context.moveTo(laneRight - 4, 70);
    context.lineTo(laneRight - 4, 650);
    context.stroke();
    context.save();
    context.translate(870, 330);
    context.rotate(-Math.PI / 2);
    text('LAUNCH', 0, 0, 15, PALETTE.neonYellow, 'center', 'bold');
    context.restore();
    context.fillStyle = PALETTE.neonYellow;
    context.beginPath();
    context.moveTo(870, 232);
    context.lineTo(860, 250);
    context.lineTo(880, 250);
    context.closePath();
    context.fill();
    // Orbit arc along the top right, with blue arrows inside it.
    context.strokeStyle = 'rgba(57,198,255,0.30)';
    context.lineWidth = 16;
    context.beginPath();
    context.moveTo(700, 72);
    context.quadraticCurveTo(800, 84, 862, 150);
    context.stroke();
    const orbitPoints = [
      { x: 730, y: 72, angle: 0.35 },
      { x: 800, y: 104, angle: 0.8 },
      { x: 842, y: 148, angle: 1.2 },
    ];
    for (const point of orbitPoints) {
      const pulse = 0.6 + 0.4 * Math.sin(state.time * 5 - point.x / 60);
      context.save();
      context.translate(point.x, point.y);
      context.rotate(point.angle);
      context.globalAlpha = pulse;
      context.fillStyle = PALETTE.neonBlue;
      context.beginPath();
      context.moveTo(10, 0);
      context.lineTo(-7, -7);
      context.lineTo(-7, 7);
      context.closePath();
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
    // The spinner rides in the orbit lane near the top of the arch.
    drawSpinner(state);
    // JACKPOT sign, top centre under the orbit arch.
    drawSign(623 - 90, 68, 180, 26, 'JACKPOT', state.jackpotLit, PALETTE.neonYellow, '#5c548f', state.time);
    // Ramp: a translucent blue band curving up the left side, with arrows along it.
    const rampPath = RAMP.path;
    context.strokeStyle = 'rgba(77,184,255,0.35)';
    context.lineWidth = 26;
    context.beginPath();
    context.moveTo(rampPath.p0.x, rampPath.p0.y);
    context.bezierCurveTo(rampPath.p1.x, rampPath.p1.y, rampPath.p2.x, rampPath.p2.y, rampPath.p3.x, rampPath.p3.y);
    context.stroke();
    context.strokeStyle = 'rgba(57,198,255,0.75)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(rampPath.p0.x, rampPath.p0.y);
    context.bezierCurveTo(rampPath.p1.x, rampPath.p1.y, rampPath.p2.x, rampPath.p2.y, rampPath.p3.x, rampPath.p3.y);
    context.stroke();
    for (let step = 0; step < 4; step += 1) {
      const t = 0.18 + step * 0.2;
      const point = bezierPoint(rampPath.p0, rampPath.p1, rampPath.p2, rampPath.p3, t);
      const ahead = bezierPoint(rampPath.p0, rampPath.p1, rampPath.p2, rampPath.p3, Math.min(1, t + 0.03));
      const angle = Math.atan2(ahead.y - point.y, ahead.x - point.x);
      const pulse = 0.6 + 0.4 * Math.sin(state.time * 5 - step);
      context.save();
      context.translate(point.x, point.y);
      context.rotate(angle);
      context.globalAlpha = pulse;
      context.fillStyle = PALETTE.neonBlue;
      context.beginPath();
      context.moveTo(9, 0);
      context.lineTo(-6, -6);
      context.lineTo(-6, 6);
      context.closePath();
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
    // Pop bumpers: orange-red caps with a yellow star, glowing while they flash.
    for (const bumper of state.bumpers) {
      if (bumper.flash > 0) {
        context.save();
        context.shadowColor = PALETTE.neonOrange;
        context.shadowBlur = 24;
        context.fillStyle = PALETTE.neonOrange;
        context.beginPath();
        context.arc(bumper.x, bumper.y, 30, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      const cap = context.createRadialGradient(bumper.x - 8, bumper.y - 10, 4, bumper.x, bumper.y, 26);
      cap.addColorStop(0, '#ff9a4d');
      cap.addColorStop(0.6, PALETTE.bumper);
      cap.addColorStop(1, PALETTE.bumperDark);
      context.beginPath();
      context.arc(bumper.x, bumper.y, 26, 0, Math.PI * 2);
      context.fillStyle = cap;
      context.fill();
      context.strokeStyle = '#ffd9b0';
      context.lineWidth = 2;
      context.stroke();
      drawStar(bumper.x, bumper.y, 12, 5, PALETTE.neonYellow);
    }
    // Static posts.
    for (const post of [{ x: 470, y: 250 }, { x: 776, y: 250 }]) {
      context.beginPath();
      context.arc(post.x, post.y, 8, 0, Math.PI * 2);
      context.fillStyle = PALETTE.neonPurple;
      context.fill();
      context.strokeStyle = '#e9d5ff';
      context.lineWidth = 2;
      context.stroke();
    }
    // GALAXY rollover: yellow stars over six letter tiles that light one by one.
    for (let index = 0; index < GALAXY.letters.length; index += 1) {
      const x = GALAXY.starX[index];
      const letter = state.galaxy[index];
      if (letter.lit) {
        context.save();
        context.shadowColor = PALETTE.neonYellow;
        context.shadowBlur = 14;
        drawStar(x, GALAXY.starY, 13, 5.5, PALETTE.neonYellow);
        context.restore();
      } else {
        drawStar(x, GALAXY.starY, 11, 4.5, '#8a7a2e');
      }
      context.fillStyle = letter.lit ? '#3a2f00' : PALETTE.darkPanel;
      roundRect(x - GALAXY.tileWidth / 2, GALAXY.tileY, GALAXY.tileWidth, GALAXY.tileHeight, 5);
      context.fill();
      context.strokeStyle = letter.lit ? PALETTE.neonYellow : '#4a4480';
      context.lineWidth = 2;
      context.stroke();
      text(GALAXY.letters[index], x, GALAXY.tileY + 18, 16, letter.lit ? PALETTE.neonYellow : PALETTE.muted, 'center', 'bold');
    }
    // COMBO x2 target on the right: it truly lights while the multiplier is active.
    {
      const lit = state.comboLit;
      const cx = 812;
      const cy = 350;
      if (lit) {
        context.save();
        context.shadowColor = PALETTE.neonOrange;
        context.shadowBlur = 20;
        context.fillStyle = PALETTE.neonOrange;
        context.beginPath();
        context.arc(cx, cy, 30, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      context.fillStyle = lit ? '#2a1500' : PALETTE.darkPanel;
      roundRect(cx - 34, cy - 34, 68, 68, 10);
      context.fill();
      context.strokeStyle = lit ? PALETTE.neonOrange : '#4a4480';
      context.lineWidth = 2;
      context.stroke();
      text('COMBO', cx, cy - 6, 12, lit ? PALETTE.neonOrange : PALETTE.muted, 'center', 'bold');
      text('x2', cx, cy + 20, 22, lit ? PALETTE.neonYellow : PALETTE.muted, 'center', 'bold');
    }
    // Slingshots: triangles over the flippers, flashing when they kick.
    for (const sling of state.slings) {
      const [a, b, c] = sling.points;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.lineTo(c.x, c.y);
      context.closePath();
      context.fillStyle = sling.flash > 0 ? PALETTE.neonYellow : '#2c2f6b';
      context.fill();
      context.strokeStyle = sling.flash > 0 ? PALETTE.neonYellow : PALETTE.neonPurple;
      context.lineWidth = 2;
      context.stroke();
    }
    // Small colourful guide triangles in the lower middle of the table.
    const guides = [
      { x: 560, y: 470, color: PALETTE.neonBlue },
      { x: 623, y: 492, color: PALETTE.neonYellow },
      { x: 686, y: 470, color: PALETTE.neonOrange },
    ];
    for (const guide of guides) {
      context.fillStyle = guide.color;
      context.beginPath();
      context.moveTo(guide.x, guide.y + 12);
      context.lineTo(guide.x - 10, guide.y - 8);
      context.lineTo(guide.x + 10, guide.y - 8);
      context.closePath();
      context.fill();
    }
    // DRAIN label in the middle of the bottom gap.
    text('DRAIN', 623, 700, 11, '#b04040', 'center', 'bold');
  }

  function drawPlunger(state) {
    const charge = state.plungerCharge;
    // Spring coil under the ball.
    context.strokeStyle = '#c9cede';
    context.lineWidth = 3;
    context.beginPath();
    let springY = 672;
    context.moveTo(862, springY);
    for (let coil = 0; coil < 3; coil += 1) {
      context.lineTo(878, springY + 4);
      context.lineTo(862, springY + 8);
      springY += 8;
    }
    context.stroke();
    // Red knob, pressed down as the charge grows.
    const knobY = 700 - charge * 8;
    const knob = context.createRadialGradient(866, knobY - 4, 2, 870, knobY, 13);
    knob.addColorStop(0, '#ff8a80');
    knob.addColorStop(1, '#c62828');
    context.beginPath();
    context.arc(870, knobY, 12, 0, Math.PI * 2);
    context.fillStyle = knob;
    context.fill();
    // Charge meter beside the lane.
    if (charge > 0) {
      context.fillStyle = 'rgba(255,255,255,0.15)';
      context.fillRect(896 - 14, 560, 8, 100);
      const meter = context.createLinearGradient(0, 660, 0, 560);
      meter.addColorStop(0, PALETTE.neonYellow);
      meter.addColorStop(1, PALETTE.neonOrange);
      context.fillStyle = meter;
      context.fillRect(896 - 14, 660 - charge * 100, 8, charge * 100);
    }
  }

  function drawFlippers(state) {
    for (const side of ['left', 'right']) {
      const flipper = state.flippers[side];
      const pivot = side === 'left' ? FLIPPER.leftPivot : FLIPPER.rightPivot;
      const tip = {
        x: pivot.x + FLIPPER.length * Math.cos(flipper.angle),
        y: pivot.y + FLIPPER.length * Math.sin(flipper.angle),
      };
      context.lineCap = 'round';
      context.strokeStyle = PALETTE.flipper;
      context.lineWidth = 17;
      context.beginPath();
      context.moveTo(pivot.x, pivot.y);
      context.lineTo(tip.x, tip.y);
      context.stroke();
      context.strokeStyle = PALETTE.flipperTop;
      context.lineWidth = 7;
      context.beginPath();
      context.moveTo(pivot.x + (tip.x - pivot.x) * 0.15, pivot.y + (tip.y - pivot.y) * 0.15 - 3);
      context.lineTo(tip.x - (tip.x - pivot.x) * 0.08, tip.y - (tip.y - pivot.y) * 0.08 - 3);
      context.stroke();
      context.beginPath();
      context.arc(pivot.x, pivot.y, 9, 0, Math.PI * 2);
      context.fillStyle = '#7f1d1d';
      context.fill();
    }
  }

  function drawBall(state) {
    // The light trail, only while the ball moves fast.
    for (let index = 0; index < state.trail.length; index += 1) {
      const point = state.trail[index];
      const alpha = (index / state.trail.length) * 0.5;
      context.globalAlpha = alpha;
      context.fillStyle = '#9fd8ff';
      context.beginPath();
      context.arc(point.x, point.y, 7 * (index / state.trail.length) + 2, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    const ball = state.ball;
    const shine = context.createRadialGradient(ball.x - 3, ball.y - 4, 1, ball.x, ball.y, ball.radius);
    shine.addColorStop(0, '#ffffff');
    shine.addColorStop(0.55, PALETTE.ball);
    shine.addColorStop(1, PALETTE.ballDark);
    context.beginPath();
    context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    context.fillStyle = shine;
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.6)';
    context.lineWidth = 1;
    context.stroke();
  }

  function drawPopups(state) {
    for (const popup of state.popups) {
      const age = 0.9 - popup.life;
      context.globalAlpha = Math.max(0, popup.life / 0.9);
      text(popup.text, popup.x, popup.y - age * 30, 17, PALETTE.neonYellow, 'center', 'bold');
    }
    context.globalAlpha = 1;
    if (state.ballSave > 0 && state.phase === 'playing') {
      const blink = Math.floor(state.time * 4) % 2 === 0;
      if (blink) text('BALL SAVE', 623, 440, 18, PALETTE.neonYellow, 'center', 'bold');
    }
    if (state.bigFlash > 0) {
      context.fillStyle = `rgba(255,210,63,${(state.bigFlash / 0.5) * 0.22})`;
      roundRect(TABLE.x + TABLE.frame, TABLE.y + TABLE.frame, TABLE.width - TABLE.frame * 2, TABLE.height - TABLE.frame * 2, 12);
      context.fill();
    }
  }

  function drawButton(x, y, width, height, label) {
    const gradient = context.createLinearGradient(x, y, x, y + height);
    gradient.addColorStop(0, '#ff7a1a');
    gradient.addColorStop(1, '#e63900');
    context.fillStyle = gradient;
    roundRect(x, y, width, height, 12);
    context.fill();
    context.strokeStyle = PALETTE.neonYellow;
    context.lineWidth = 3;
    context.stroke();
    text(label, x + width / 2, y + height / 2 + 11, 26, PALETTE.neonYellow, 'center', 'bold');
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(8,10,32,0.88)';
    roundRect(292, 60, 696, 572, 20);
    context.fill();
    context.strokeStyle = PALETTE.neonPurple;
    context.lineWidth = 3;
    context.stroke();
    // A small ringed planet floats above the title; its ring decorates the planet only
    // and stays well clear of every line of text below it.
    drawPlanet(640, 122, 40, '#7c2d12', '#fdba74', true);
    // Two-line title: ice-blue GALAXY, yellow-to-orange PINBALL, both thickly outlined.
    outlineText('GALAXY', 640, 254, 94, PALETTE.iceBlue, '#0b2a4a', 12, 'center');
    const pinballFill = context.createLinearGradient(420, 300, 860, 300);
    pinballFill.addColorStop(0, PALETTE.neonYellow);
    pinballFill.addColorStop(1, PALETTE.neonOrange);
    context.font = font(94, 'bold');
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    context.lineWidth = 12;
    context.strokeStyle = '#4a1e00';
    context.strokeText('PINBALL', 640, 352);
    context.fillStyle = pinballFill;
    context.fillText('PINBALL', 640, 352);
    text('A SPACE PINBALL ADVENTURE', 640, 388, 19, PALETTE.muted, 'center', 'bold');
    drawButton(565, 424, 150, 56, 'PLAY');
    text('Light all six GALAXY letters to arm the JACKPOT.', 640, 528, 17, PALETTE.text, 'center', 'normal');
    text('Ride the ramp for 5,000. Hit COMBO x2 to double your score.', 640, 554, 17, PALETTE.text, 'center', 'normal');
    text('Flippers: Arrow keys or Z and /  -  Launch: hold Space', 640, 580, 17, PALETTE.text, 'center', 'normal');
    text(`HIGH SCORE  ${formatScore(Math.max(best, state.score))}`, 640, 616, 18, PALETTE.neonYellow, 'center', 'bold');
  }

  function drawGameOver(state, best) {
    context.fillStyle = 'rgba(8,10,32,0.88)';
    roundRect(340, 150, 600, 410, 20);
    context.fill();
    context.strokeStyle = PALETTE.neonOrange;
    context.lineWidth = 3;
    context.stroke();
    outlineText('GAME OVER', 640, 248, 64, PALETTE.neonOrange, '#4a1e00', 10, 'center');
    text('FINAL SCORE', 640, 310, 18, PALETTE.muted, 'center', 'bold');
    text(formatScore(state.score), 640, 372, 56, PALETTE.neonYellow, 'center', 'bold');
    text(`HIGH SCORE  ${formatScore(Math.max(best, state.score))}`, 640, 414, 20, PALETTE.text, 'center', 'bold');
    drawButton(540, 446, 200, 56, 'PLAY AGAIN');
  }

  function drawPaused() {
    context.fillStyle = 'rgba(8,10,32,0.85)';
    roundRect(440, 280, 400, 160, 20);
    context.fill();
    context.strokeStyle = PALETTE.neonPurple;
    context.lineWidth = 3;
    context.stroke();
    text('PAUSED', 640, 350, 44, PALETTE.text, 'center', 'bold');
    text('Press P to resume', 640, 396, 18, PALETTE.muted, 'center', 'normal');
  }

  /** Paint one frame: the space backdrop, the cabinet panels, the table, then a panel for
   * the screen. `options.audioOn` drives the AUDIO button's label. */
  function draw(state, screen, best, options) {
    const audioOn = !options || options.audioOn !== false;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSpace(state);
    drawPanels(state, best, audioOn);
    drawFrame(state);
    drawRails();
    drawFeatures(state);
    drawPlunger(state);
    drawFlippers(state);
    if (state.phase !== 'over') drawBall(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawPopups(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawGameOver(state, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
