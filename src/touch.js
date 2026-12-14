export function bindTouch({ input, settings }) {
  const root = document.getElementById('touch');
  const stickZone = document.getElementById('stick-zone');
  const lookZone = document.getElementById('look-zone');
  const stick = document.getElementById('stick');
  const nub = stick?.querySelector('i');
  const fire = document.getElementById('btn-touch-fire');
  let joyId = null;
  let lookId = null;
  let origin = { x: 0, y: 0 };
  let last = { x: 0, y: 0 };

  function stopJoy() {
    joyId = null;
    input.stick = { x: 0, y: 0, sprint: false };
    if (stick) stick.hidden = true;
    document.body.classList.remove('stick-live');
  }

  stickZone?.addEventListener('pointerdown', (e) => {
    if (!input.touchOn || joyId != null) return;
    joyId = e.pointerId;
    origin = { x: e.clientX, y: e.clientY };
    document.body.classList.add('stick-live');
    stick.hidden = false;
    stick.style.left = `${e.clientX}px`;
    stick.style.top = `${e.clientY}px`;
    stickZone.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stickZone?.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const max = 64;
    const dist = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(max, dist);
    const nx = dx / dist;
    const ny = dy / dist;
    const mag = clamped / max;
    input.stick = { x: nx * mag, y: -ny * mag, sprint: mag > 0.78 };
    if (nub) nub.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
  });
  const endJoy = (e) => {
    if (e.pointerId !== joyId) return;
    stopJoy();
    if (nub) nub.style.transform = '';
  };
  stickZone?.addEventListener('pointerup', endJoy);
  stickZone?.addEventListener('pointercancel', endJoy);

  lookZone?.addEventListener('pointerdown', (e) => {
    if (!input.touchOn || e.target.closest('button')) return;
    lookId = e.pointerId;
    last = { x: e.clientX, y: e.clientY };
    lookZone.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  lookZone?.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const scale = settings.touchLook || 1;
    input.addLook((e.clientX - last.x) * scale * 1.35, (e.clientY - last.y) * scale * 1.35);
    last = { x: e.clientX, y: e.clientY };
  });
  const endLook = (e) => {
    if (e.pointerId === lookId) lookId = null;
  };
  lookZone?.addEventListener('pointerup', endLook);
  lookZone?.addEventListener('pointercancel', endLook);

  fire?.addEventListener('pointerdown', (e) => {
    input.holdFire(true);
    fire.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  const endFire = () => input.holdFire(false);
  fire?.addEventListener('pointerup', endFire);
  fire?.addEventListener('pointercancel', endFire);

  root?.querySelectorAll('[data-tap]').forEach((button) => {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    button.addEventListener('pointerup', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const code = button.dataset.tap;
      if (code === 'wheel') input.wheel += 1;
      else input.tapKey(code);
    });
  });
}
