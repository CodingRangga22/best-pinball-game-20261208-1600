// Keyboard and pointer input. Held keys and held touches drive the flippers; holding Space,
// Arrow Down or the launch lane charges the plunger, releasing it launches the ball. One-shot
// presses (start or restart, pause, mute, new game) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice. A pointer
// press on one of the cabinet's two buttons (AUDIO, NEW GAME in the right panel) queues that
// button's action instead of holding a flipper or confirming.

import { FIELD, TABLE, UI } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_NEW_GAME = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyZ']);
const RIGHT = new Set(['ArrowRight', 'KeyD', 'Slash']);
const PLUNGER = new Set(['Space', 'ArrowDown']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const NEW_GAME = new Set(['KeyN']);

/** Convert a pointer's client coordinates into the game's logical coordinates. */
function toLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
  const offsetX = (rect.width - FIELD.width * scale) / 2;
  const offsetY = (rect.height - FIELD.height * scale) / 2;
  return {
    x: (clientX - rect.left - offsetX) / scale,
    y: (clientY - rect.top - offsetY) / scale,
  };
}

function inside(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.width
    && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function createInput(target) {
  let keyLeft = false;
  let keyRight = false;
  let keyPlunger = false;
  let pointerLeft = false;
  let pointerRight = false;
  let pointerPlunger = false;
  let actions = 0;
  // Pointer ids held on each side of the table, so two fingers can hold both flippers.
  const heldPointers = new Map();

  function refreshPointerHolds() {
    pointerLeft = false;
    pointerRight = false;
    pointerPlunger = false;
    for (const point of heldPointers.values()) {
      if (point.x > TABLE.laneDivider && point.y > 500) pointerPlunger = true;
      else if (point.x < FIELD.width / 2) pointerLeft = true;
      else pointerRight = true;
    }
  }

  window.addEventListener('keydown', (event) => {
    let handled = true;
    if (LEFT.has(event.code)) keyLeft = true;
    else if (RIGHT.has(event.code)) keyRight = true;
    else if (PLUNGER.has(event.code)) keyPlunger = true;
    else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (NEW_GAME.has(event.code)) {
      if (!event.repeat) actions |= ACTION_NEW_GAME;
    } else if (!CONFIRM.has(event.code)) handled = false;
    // Confirm is checked separately: Space both charges the plunger and confirms, and
    // Enter confirms on its own without touching any hold.
    if (CONFIRM.has(event.code) && !event.repeat) actions |= ACTION_CONFIRM;
    if (handled) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) keyLeft = false;
    else if (RIGHT.has(event.code)) keyRight = false;
    else if (PLUNGER.has(event.code)) keyPlunger = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    keyLeft = false;
    keyRight = false;
    keyPlunger = false;
    heldPointers.clear();
    refreshPointerHolds();
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toLogical(target, event.clientX, event.clientY);
    // The cabinet buttons answer for themselves: no flipper hold, no confirm.
    if (inside(point, UI.audioButton)) {
      actions |= ACTION_MUTE;
      event.preventDefault();
      return;
    }
    if (inside(point, UI.newGameButton)) {
      actions |= ACTION_NEW_GAME;
      event.preventDefault();
      return;
    }
    heldPointers.set(event.pointerId, point);
    refreshPointerHolds();
    actions |= ACTION_CONFIRM;
    event.preventDefault();
  });
  target.addEventListener('pointerup', (event) => {
    heldPointers.delete(event.pointerId);
    refreshPointerHolds();
  });
  target.addEventListener('pointercancel', (event) => {
    heldPointers.delete(event.pointerId);
    refreshPointerHolds();
  });

  return {
    /** The flipper and plunger holds right now: { left, right, plunger }. */
    controls() {
      return {
        left: keyLeft || pointerLeft,
        right: keyRight || pointerRight,
        plunger: keyPlunger || pointerPlunger,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
