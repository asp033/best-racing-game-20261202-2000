// Keyboard + mouse input. Arrow keys / WASD drive, P pauses, R restarts,
// Enter starts. Mouse clicks are queued with canvas coordinates so the
// title and finish screens can offer clickable buttons.
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyP: 'pause', KeyR: 'restart', Enter: 'start', Space: 'start',
};

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  const clicks = [];

  function onKey(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      if (!e.repeat) pressed.add(action);
      down.add(action);
    } else {
      down.delete(action);
    }
  }

  function onClick(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    clicks.push({ x, y });
  }

  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  canvas.addEventListener('click', onClick);

  return {
    isDown(action) { return down.has(action); },
    // True once per physical press; consumed by the caller each frame.
    wasPressed(action) { return pressed.has(action); },
    // Steering: -1 left .. +1 right. Throttle: -1 brake/reverse .. +1 accel.
    drive() {
      const steer = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0);
      const throttle = (down.has('up') ? 1 : 0) - (down.has('down') ? 1 : 0);
      const brake = down.has('down');
      return { steer, throttle, brake };
    },
    takeClicks() { return clicks.splice(0, clicks.length); },
    endFrame() { pressed.clear(); },
  };
}
