// KRAKATOA RISING - keyboard and pointer input.
// Held keys drive the flippers and the plunger (hold Space to charge,
// release to launch). The mouse can do everything too: click PLAY or
// PLAY AGAIN (or click the table) to start, hold a table half to flip,
// and - while a ball rests in the plunger lane - press and hold on the
// lane or on the ball itself to charge the plunger, releasing to
// launch. Pointer positions are canvas (screen) coordinates; the
// table's zones come from config's SCREEN map. One-shot presses are
// queued as edge flags and consumed once by main.js.

import { PANEL_BUTTON, SCREEN, VIEW } from './config.js';

export function createInput(canvas, getContext) {
  const held = { left: false, right: false, plunger: false };
  const keys = { left: false, right: false, plunger: false };
  const pointers = new Map(); // pointerId -> 'left' | 'right' | 'plunger'
  const edges = { confirm: false, newGame: false, pause: false, mute: false };

  function sync() {
    let l = keys.left, r = keys.right, p = keys.plunger;
    for (const role of pointers.values()) {
      if (role === 'left') l = true;
      else if (role === 'right') r = true;
      else if (role === 'plunger') p = true;
    }
    held.left = l;
    held.right = r;
    held.plunger = p;
  }

  function toGame(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (VIEW.w / rect.width),
      y: (e.clientY - rect.top) * (VIEW.h / rect.height),
    };
  }

  function inRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  const KEYMAP = {
    ArrowLeft: 'left', KeyZ: 'left',
    ArrowRight: 'right', Slash: 'right',
    Space: 'plunger',
  };

  function onKeyDown(e) {
    const role = KEYMAP[e.code];
    if (role) {
      keys[role] = true;
      sync();
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Enter') edges.confirm = true;
    else if (e.code === 'KeyN') edges.newGame = true;
    else if (e.code === 'KeyP') edges.pause = true;
    else if (e.code === 'KeyM') edges.mute = true;
  }

  function onKeyUp(e) {
    const role = KEYMAP[e.code];
    if (role) {
      keys[role] = false;
      sync();
      e.preventDefault();
    }
  }

  function onPointerDown(e) {
    const pos = toGame(e);
    const ctx = getContext();
    if (ctx.state !== 'playing') {
      // Start-of-game clicks: the panel button, or anywhere on the table.
      if (inRect(pos.x, pos.y, PANEL_BUTTON)) edges.confirm = true;
      else if (pos.x >= SCREEN.tableX - 10 && pos.x <= SCREEN.tableX + SCREEN.tableW + 10) edges.confirm = true;
      return;
    }
    let role = null;
    if (ctx.onPlunger) {
      const onBall = Math.hypot(pos.x - ctx.ballX, pos.y - ctx.ballY) < 44;
      if (pos.x >= SCREEN.plungerX || onBall) role = 'plunger';
    }
    if (!role && pos.x >= SCREEN.tableX - 20 && pos.x <= SCREEN.tableX + SCREEN.tableW + 20) {
      role = pos.x < SCREEN.midX ? 'left' : 'right';
    }
    if (role) {
      pointers.set(e.pointerId, role);
      sync();
      e.preventDefault();
    }
  }

  function onPointerUp(e) {
    if (pointers.delete(e.pointerId)) sync();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  return {
    held,
    take(name) {
      const v = !!edges[name];
      edges[name] = false;
      return v;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
