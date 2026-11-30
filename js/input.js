// Central input state: keyboard + mouse (pointer lock)
export const Input = {
  keys: {},
  mouseDX: 0,
  mouseDY: 0,
  mouseButtons: {},
  locked: false,

  init(canvas) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    document.addEventListener('mousedown', (e) => {
      if (this.locked) this.mouseButtons[e.button] = true;
    });
    document.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false;
    });
    canvas.addEventListener('click', () => {
      if (!this.locked) canvas.requestPointerLock();
    });
  },

  down(code) { return !!this.keys[code]; },

  mouseDown(btn) {
    if (btn === undefined) btn = 0;
    return !!this.mouseButtons[btn];
  },

  consumeMouse() {
    const dx = this.mouseDX, dy = this.mouseDY;
    this.mouseDX = 0; this.mouseDY = 0;
    return { dx, dy };
  },
};
