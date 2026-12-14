export function createUI() {
  const $ = (id) => document.getElementById(id);
  const screens = $('screens');
  let mapOn = false;
  let toastT = 0;

  function show(name) {
    for (const el of screens.querySelectorAll('.screen')) {
      el.classList.toggle('active', el.dataset.screen === name);
    }
    screens.classList.toggle('open', !!name);
    $('hud').hidden = name !== '' && name !== 'pause' && name !== 'map';
    if (name === 'pause') $('hud').hidden = false;
    if (!name) $('hud').hidden = false;
  }

  function hideScreens() {
    show('');
    screens.classList.remove('open');
    $('hud').hidden = false;
  }

  return {
    show,
    hideScreens,
    setLoad(p, label) {
      $('load-fill').style.width = `${Math.round(p * 100)}%`;
      if (label) $('load-label').textContent = label;
    },
    hideLoader() {
      $('loader').classList.add('gone');
    },
    toast(text) {
      const el = $('toast');
      el.textContent = text;
      el.classList.add('show');
      clearTimeout(toastT);
      toastT = setTimeout(() => el.classList.remove('show'), 2400);
    },
    setHint(text) {
      const el = $('hint');
      el.classList.remove('out');
      el.textContent = text;
    },
    fadeHint() {
      $('hint').classList.add('out');
    },
    showClass(klass) {
      const el = $('class-card');
      if (!el) return;
      if (!klass) {
        el.classList.remove('show');
        return;
      }
      $('card-role').textContent = klass.role || '';
      $('card-name').textContent = klass.name;
      $('card-ability').textContent = klass.ability;
      $('card-cd').textContent = `Q · ${klass.cooldown}s`;
      $('card-passive').textContent = klass.passive || '';
      $('card-gear').textContent = klass.gear || '';
      const ask = $('card-prompt');
      if (ask) ask.textContent = document.body.classList.contains('touch') ? 'Tap Interact to choose' : 'Press E to choose';
      el.classList.add('show');
    },
    setPrompt(text) {
      const el = $('prompt');
      el.textContent = text || '';
      el.classList.toggle('show', !!text);
    },
    setFace(data) {
      const el = $('face');
      if (!el || !data?.faceUrl) return;
      const scale = window.innerHeight < 500 ? 2 : 3;
      const col = (data.faceIndex || 0) % (data.faceCols || 19);
      const row = Math.floor((data.faceIndex || 0) / (data.faceCols || 19));
      el.style.backgroundImage = `url("${data.faceUrl}")`;
      el.style.backgroundSize = `${(data.faceCols || 19) * data.faceW * scale}px ${data.faceH * scale}px`;
      el.style.backgroundPosition = `-${col * data.faceW * scale}px -${row * data.faceH * scale}px`;
    },
    setSlots(slots) {
      const el = $('slots');
      if (!el) return;
      el.innerHTML = slots.map((s) => `<i class="${s.on ? 'on' : ''} ${s.have ? '' : 'locked'}">${s.label}</i>`).join('');
    },
    setDamage(v) {
      $('damage').style.opacity = String(Math.max(0, Math.min(1, v)));
    },
    setLow(health, sanity) {
      document.body.classList.toggle('critical', health < 35 || sanity < 28);
      document.body.classList.toggle('fragile', sanity < 45);
    },
    hud(data) {
      $('level-name').textContent = data.level;
      $('objective').textContent = data.objective;
      $('timer').textContent = data.time;
      $('health').textContent = String(Math.max(0, Math.ceil(data.health)));
      $('armor').textContent = String(Math.max(0, Math.ceil(data.armor)));
      $('sanity-fill').style.width = `${data.sanity}%`;
      $('ammo').textContent = data.ammo;
      $('reserve').textContent = data.reserve;
      $('weapon-name').textContent = data.weapon;
      $('battery-fill').style.width = `${data.battery}%`;
      $('stamina-fill').style.width = `${data.stamina ?? 100}%`;
      $('class-name').textContent = data.className || 'WANDERER';
      const role = $('class-role');
      if (role) role.textContent = data.role || '';
      $('ability-name').textContent = data.ability || '';
      const touchQ = $('btn-touch-ability');
      if (touchQ) touchQ.textContent = data.abilityLeft > 0 ? String(data.abilityLeft) : 'Q';
      $('ability-fill').style.width = `${Math.max(0, Math.min(1, data.abilityRatio ?? 1)) * 100}%`;
      this.setFace(data);
      this.setSlots(data.slots || []);
      const cards = $('cards');
      cards.innerHTML = '';
      for (let i = 0; i < data.cardSlots; i++) {
        const pip = document.createElement('i');
        pip.className = data.cardHave[i] ? 'got' : '';
        pip.style.setProperty('--c', data.cardColors[i]);
        cards.appendChild(pip);
      }
      $('crosshair').style.setProperty('--s', String(data.spread || 1));
      $('crosshair').classList.toggle('hit', data.hit);
      $('crosshair').hidden = !!data.hideCross;
    },
    stats(data) {
      $('end-title').textContent = data.title;
      $('end-copy').textContent = data.copy;
      $('end-stats').innerHTML = data.lines.map((l) => `<div>${l}</div>`).join('');
      $('btn-again').hidden = !data.again;
      $('btn-descend').hidden = !data.descend;
      $('btn-surface').hidden = !data.surface;
      $('btn-title').hidden = !data.titleBtn;
    },
    setBest(n) {
      $('best').textContent = n > 0 ? `BEST ${String(n).padStart(5, '0')}` : '';
    },
    mapOpen() {
      return mapOn;
    },
    setMap(on) {
      mapOn = on;
      $('automap').hidden = !on;
    },
    drawMap(level, player, visited, cards, showExit) {
      const canvas = $('automap');
      const w = canvas.width;
      const h = canvas.height;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(6,5,3,0.78)';
      ctx.fillRect(0, 0, w, h);
      const pad = 36;
      const s = Math.min((w - pad * 2) / level.W, (h - pad * 2) / level.H);
      const ox = (w - level.W * s) / 2;
      const oy = (h - level.H * s) / 2;
      for (let y = 0; y < level.H; y++) {
        for (let x = 0; x < level.W; x++) {
          if (!visited[y * level.W + x]) continue;
          ctx.fillStyle = 'rgba(120, 104, 58, 0.28)';
          ctx.fillRect(ox + x * s, oy + y * s, s, s);
          ctx.strokeStyle = 'rgba(228, 208, 137, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (level.hWall[y][x]) {
            ctx.moveTo(ox + x * s, oy + y * s);
            ctx.lineTo(ox + (x + 1) * s, oy + y * s);
          }
          if (level.hWall[y + 1][x]) {
            ctx.moveTo(ox + x * s, oy + (y + 1) * s);
            ctx.lineTo(ox + (x + 1) * s, oy + (y + 1) * s);
          }
          if (level.vWall[y][x]) {
            ctx.moveTo(ox + x * s, oy + y * s);
            ctx.lineTo(ox + x * s, oy + (y + 1) * s);
          }
          if (level.vWall[y][x + 1]) {
            ctx.moveTo(ox + (x + 1) * s, oy + y * s);
            ctx.lineTo(ox + (x + 1) * s, oy + (y + 1) * s);
          }
          ctx.stroke();
        }
      }
      for (const c of cards) {
        if (!visited[c.y * level.W + c.x]) continue;
        ctx.fillStyle = c.got ? '#6d8a48' : '#e2c56a';
        ctx.fillRect(ox + c.x * s + s * 0.35, oy + c.y * s + s * 0.35, s * 0.3, s * 0.3);
      }
      if (showExit) {
        ctx.fillStyle = '#d24a4a';
        ctx.fillRect(ox + level.exit.x * s + 4, oy + level.exit.y * s + 4, s - 8, s - 8);
      }
      const pc = player.cell;
      if (pc) {
        const px = ox + (pc.x + 0.5) * s;
        const py = oy + (pc.y + 0.5) * s;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(player.yaw);
        ctx.fillStyle = '#fff6d4';
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(5, 6);
        ctx.lineTo(-5, 6);
        ctx.fill();
        ctx.restore();
      }
    },
    on(id, fn) {
      $(id).addEventListener('click', (e) => {
        e.preventDefault();
        fn(e);
      });
    },
  };
}
