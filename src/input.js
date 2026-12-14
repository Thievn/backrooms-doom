export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.prev = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.buttons = new Set();
    this.prevButtons = new Set();
    this.locked = false;
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (['Tab', 'Space', 'KeyR', 'KeyF', 'KeyV', 'KeyC', 'KeyE', 'KeyQ', 'Backslash'].includes(e.code) || e.code.startsWith('Digit') || (e.code === 'Enter' && e.altKey)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.buttons.clear();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.onLockChange?.(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX || 0;
      this.dy += e.movementY || 0;
    });
    window.addEventListener('mousedown', (e) => {
      if (this.locked) this.buttons.add(e.button);
    });
    window.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    canvas.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  lock() {
    if (this.canvas.requestPointerLock) this.canvas.requestPointerLock();
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  down(code) {
    return this.keys.has(code);
  }

  pressed(code) {
    return this.keys.has(code) && !this.prev.has(code);
  }

  fire() {
    const held = this.buttons.has(0);
    const edge = held && !this.prevButtons.has(0);
    return { held, edge };
  }

  aim() {
    return this.buttons.has(2);
  }

  endFrame() {
    this.prev = new Set(this.keys);
    this.prevButtons = new Set(this.buttons);
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
  }
}
