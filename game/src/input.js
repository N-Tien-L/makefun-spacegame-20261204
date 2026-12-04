// Keyboard and pointer state: held flight controls plus a queue of discrete presses and clicks.

const FLIGHT = {
  thrust: ['KeyW', 'ArrowUp'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  brake: ['KeyS', 'ArrowDown'],
  overdrive: ['ShiftLeft', 'ShiftRight'],
};
const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace']);

export function createInput(target) {
  const held = new Set(), presses = [], clicks = [];
  const mouse = { x: 0, y: 0, inside: false };
  let onGesture = null;

  addEventListener('keydown', (e) => {
    if (SWALLOW.has(e.code)) e.preventDefault();
    if (!e.repeat) presses.push(e.code);
    held.add(e.code);
    onGesture?.();
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  target.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; });
  target.addEventListener('pointerleave', () => { mouse.inside = false; });
  target.addEventListener('pointerdown', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
    clicks.push({ x: e.clientX, y: e.clientY, button: e.button });
    onGesture?.();
  });
  target.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    mouse,
    onGesture(fn) { onGesture = fn; },
    controls() {
      const c = {};
      for (const [k, codes] of Object.entries(FLIGHT)) c[k] = codes.some((code) => held.has(code));
      return c;
    },
    takePresses() { return presses.splice(0); },
    takeClicks() { return clicks.splice(0); },
  };
}
