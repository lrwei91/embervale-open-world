/**
 * Keyboard & mouse input manager for Embervale.
 */

export function createInput(canvas, audio) {
  const keysDown = new Set();
  const keysJustPressed = new Set();
  const mouse = {
    x: 0,
    y: 0,
    clicked: false,
    clickX: 0,
    clickY: 0,
    down: false,
  };

  function normalizeKey(e) {
    if (e.key === ' ') return 'Space';
    if (e.key.length === 1) return e.key.toLowerCase();
    return e.key;
  }

  window.addEventListener('keydown', (e) => {
    audio.unlock();
    const k = normalizeKey(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
      e.preventDefault();
    }
    if (!keysDown.has(k)) {
      keysJustPressed.add(k);
    }
    keysDown.add(k);
  });

  window.addEventListener('keyup', (e) => {
    const k = normalizeKey(e);
    keysDown.delete(k);
  });

  window.addEventListener('blur', () => {
    keysDown.clear();
    mouse.down = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    audio.unlock();
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.clicked = true;
    mouse.clickX = mouse.x;
    mouse.clickY = mouse.y;
    mouse.down = true;
  });

  window.addEventListener('mouseup', () => {
    mouse.down = false;
  });

  function isDown(key) {
    return keysDown.has(key);
  }

  function consumePress(key) {
    if (keysJustPressed.has(key)) {
      keysJustPressed.delete(key);
      return true;
    }
    return false;
  }

  function consumeClick() {
    if (!mouse.clicked) return null;
    mouse.clicked = false;
    return { x: mouse.clickX, y: mouse.clickY };
  }

  function endFrame() {
    keysJustPressed.clear();
    mouse.clicked = false;
  }

  function getMoveAxes() {
    let mx = 0;
    let my = 0;
    if (isDown('w') || isDown('ArrowUp')) my -= 1;
    if (isDown('s') || isDown('ArrowDown')) my += 1;
    if (isDown('a') || isDown('ArrowLeft')) mx -= 1;
    if (isDown('d') || isDown('ArrowRight')) mx += 1;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    return { mx, my };
  }

  return {
    mouse,
    isDown,
    consumePress,
    consumeClick,
    endFrame,
    getMoveAxes,
  };
}
