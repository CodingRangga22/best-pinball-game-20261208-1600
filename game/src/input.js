// KRAKATOA RISING - keyboard and pointer input.
// Held keys drive the flippers and the plunger (hold Space to charge, release
// to launch). One-shot presses (confirm, pause, mute, new game) are queued as
// bit flags and consumed once by main.js. The side-panel buttons are hit-tested
// here against the rectangles the renderer publishes, so what is drawn is
// exactly what is clickable.

export const ACT_CONFIRM = 1;
export const ACT_PAUSE = 2;
export const ACT_MUTE = 4;
export const ACT_NEW_GAME = 8;

export function createInput(canvas, toLogical) {
  const held = {
    left: false,
    right: false,
    plunger: false,
  };
  let actions = 0;
  let buttons = []; // [{ x, y, w, h, act }] in logical coordinates

  const LEFT_KEYS = new Set(['ArrowLeft', 'KeyZ']);
  const RIGHT_KEYS = new Set(['ArrowRight', 'Slash']);
  const PLUNGER_KEYS = new Set(['Space']);

  function onKeyDown(e) {
    if (e.repeat) {
      if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code) || PLUNGER_KEYS.has(e.code)) e.preventDefault();
      return;
    }
    if (LEFT_KEYS.has(e.code)) { held.left = true; e.preventDefault(); }
    else if (RIGHT_KEYS.has(e.code)) { held.right = true; e.preventDefault(); }
    else if (PLUNGER_KEYS.has(e.code)) { held.plunger = true; e.preventDefault(); }
    else if (e.code === 'Enter') actions |= ACT_CONFIRM;
    else if (e.code === 'KeyP') actions |= ACT_PAUSE;
    else if (e.code === 'KeyM') actions |= ACT_MUTE;
    else if (e.code === 'KeyN') actions |= ACT_NEW_GAME;
  }

  function onKeyUp(e) {
    if (LEFT_KEYS.has(e.code)) { held.left = false; e.preventDefault(); }
    else if (RIGHT_KEYS.has(e.code)) { held.right = false; e.preventDefault(); }
    else if (PLUNGER_KEYS.has(e.code)) { held.plunger = false; e.preventDefault(); }
  }

  function onPointerDown(e) {
    const p = toLogical(e.clientX, e.clientY);
    for (const b of buttons) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        actions |= b.act;
        return;
      }
    }
    // Taps on the table halves work the flippers, like a touchscreen cabinet.
    if (p.x < 463) held.left = true;
    else if (p.x < 940) held.right = true;
  }

  function onPointerUp(e) {
    const p = toLogical(e.clientX, e.clientY);
    if (p.x < 463) held.left = false;
    else if (p.x < 940) held.right = false;
  }

  function onBlur() {
    held.left = false;
    held.right = false;
    held.plunger = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  return {
    held,
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    setButtons(list) {
      buttons = list;
    },
  };
}
