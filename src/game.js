import * as THREE from 'three';
import { LEVELS, PLAYER, WEAPONS, GUN_ORDER, CARD_COLORS } from './balance.js';
import { CLASSES, classOf } from './classes.js';
import { buildLobby } from './lobby.js';
import { assetUrl } from './assets.js';
import { generateLevel, cellCenter, worldToCell, castWall, randomSeed } from './maze.js';
import { buildWorld } from './world.js';
import { createEnemies, updateEnemies, damageEnemy } from './enemies.js';
import { createPickups } from './pickups.js';
import { FramePlayer } from './sprites.js';
import { createViewRig } from './viewmodel.js';
import { loadBest, saveBest, pixelRatioFor, touchEnabled } from './settings.js';

const GUNS = GUN_ORDER;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function fmtTime(t) {
  const s = Math.max(0, Math.floor(t));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function rayCylinder(ox, oy, oz, dir, enemy) {
  const rx = ox - enemy.x;
  const rz = oz - enemy.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-5) return null;
  const b = 2 * (rx * dir.x + rz * dir.z);
  const c = rx * rx + rz * rz - enemy.stats.radius * enemy.stats.radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0.15) return null;
  const y = oy + dir.y * t;
  if (y < 0.08 || y > enemy.stats.height + 0.25) return null;
  return t;
}

export class Game {
  constructor({ renderer, scene, camera, post, audio, input, ui, manifest, textures, rigs }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.post = post;
    this.audio = audio;
    this.input = input;
    this.ui = ui;
    this.manifest = manifest;
    this.textures = textures;
    this.settings = null;
    this.state = 'boot';
    this.levelIndex = 0;
    this.seed = 1;
    this.level = null;
    this.world = null;
    this.player = null;
    this.enemies = [];
    this.enemyRoot = new THREE.Group();
    this.scene.add(this.enemyRoot);
    this.pickups = null;
    this.time = 0;
    this.kills = 0;
    this.elapsed = 0;
    this.damage = 0;
    this.hitMark = 0;
    this.heard = false;
    this.lockMsg = 0;
    this.step = 0;
    this.stepN = 0;
    this.heart = 1;
    this.deathT = 0;
    this.winT = 0;
    this.hintT = 16;
    this.toldLight = false;
    this.lastGun = 'pistol';
    this.god = false;
    this.gun = { cooldown: 0, reloading: false, reloadT: 0, recoil: 0, swayX: 0, swayY: 0, bob: 0, flash: 0 };
    this.visited = null;
    this._tmp = new THREE.Vector3();

    this.hemi = new THREE.HemisphereLight(0x8d8158, 0x1a140c, 0.22);
    this.scene.add(this.hemi);
    this.points = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xfff1cc, 0, 14, 2);
      this.scene.add(l);
      this.points.push(l);
    }
    this.exitLight = new THREE.PointLight(0xff4428, 0, 10, 2);
    this.scene.add(this.exitLight);
    this.spot = new THREE.SpotLight(0xfff6e2, 0, 18, 0.58, 0.48, 1.35);
    this.camera.add(this.spot);
    this.spot.target.position.set(0, 0, -1);
    this.camera.add(this.spot.target);

    this.rig = createViewRig(this.camera, manifest, textures, (def, tex) => new FramePlayer(def, tex, { soft: true }), rigs);
    this.view = this.rig.view;
    this.models = this.rig.models;
    this.muzzle = this.rig.muzzle;
    this.scene.add(this.camera);
    this.muzzleLight = new THREE.PointLight(0xffe2a8, 0, 9, 2);
    this.muzzleLight.position.set(0.05, -0.08, -0.45);
    this.camera.add(this.muzzleLight);
    this.impacts = [];

    this.camera.rotation.order = 'YXZ';
    this.camera.fov = 82;
    this.camera.near = 0.04;
    this.camera.far = 90;

    input.onLockChange = (locked) => {
      if (!locked && (this.state === 'playing' || this.state === 'lobby')) this.pause();
    };
    this.classId = 'wanderer';
    this.gases = [];
    this.flares = [];
    this.kits = [];
    this.pingT = 0;
    this.pingMarks = [];
    this.flareLight = new THREE.PointLight(0xffaa55, 0, 11, 2);
    this.scene.add(this.flareLight);
  }

  applySettings(settings) {
    this.settings = settings;
    this.audio.setVolumes(settings.volume, settings.sfx, settings.ambience ?? 0.75, settings.music ?? 0.7);
    const u = this.post.uniforms;
    if (settings.quality === 'low') {
      u.grain.value = 0.02;
      u.vignette.value = 0.45;
    } else if (settings.quality === 'high') {
      u.grain.value = 0.055;
      u.vignette.value = 0.66;
    } else {
      u.grain.value = 0.04;
      u.vignette.value = 0.6;
    }
    this.baseGrain = u.grain.value;
    this.resize();
  }

  resize() {
    const pr = pixelRatioFor(this.settings?.quality || 'medium', touchEnabled(this.settings));
    this.renderer.setPixelRatio(pr);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(buf.x, buf.y);
    const map = document.getElementById('automap');
    if (map) {
      map.width = Math.min(920, Math.floor(w * 0.86));
      map.height = Math.min(680, Math.floor(h * 0.78));
    }
  }

  bootTitle() {
    this.openLevel(7, 0, null, 'title');
    this.ui.show('title');
    this.ui.setBest(loadBest());
    this.view.visible = false;
  }

  openLevel(seed, index, carry, mode) {
    this.clearFx();
    this.levelIndex = index;
    this.seed = seed;
    this.level = generateLevel(seed, LEVELS[index]);
    if (this.world) this.world.dispose();
    if (this.pickups) {
      this.scene.remove(this.pickups.root);
      this.pickups.root.traverse((o) => o.geometry?.dispose());
    }
    this.enemyRoot.clear();
    const spec = this.level.spec;
    this.world = buildWorld(this.scene, this.level, {
      glow: this.textures[this.manifest.fx.glow],
    }, {
      wall: this.manifest.materials.wall && this.maps(this.manifest.materials.wall),
      carpet: this.maps(this.manifest.materials.carpet),
      ceiling: this.maps(this.manifest.materials.ceiling),
      metal: this.maps(this.manifest.materials.metal),
      cardboard: this.maps(this.manifest.materials.cardboard),
      concrete: this.maps(this.manifest.materials.concrete),
    });
    this.textures.glow = this.textures[this.manifest.fx.glow];
    this.hemi.color.setHex(spec.hemiSky);
    this.hemi.groundColor.setHex(spec.hemiGround);
    this.hemi.intensity = spec.red ? 0.18 : 0.28;
    this.scene.fog = new THREE.FogExp2(spec.fog, spec.fogDensity);
    this.scene.background = new THREE.Color(spec.fog);
    this.post.uniforms.grade.value.set(spec.red ? 1.15 : 1.05, spec.red ? 0.78 : 1.01, spec.red ? 0.72 : 0.9);
    this.enemies = createEnemies(this.level, this.manifest, this.textures);
    for (const e of this.enemies) this.enemyRoot.add(e.mesh);
    this.pickups = createPickups(this.level, this.textures, this.manifest);
    this.scene.add(this.pickups.root);
    this.visited = new Uint8Array(this.level.W * this.level.H);
    const start = cellCenter(this.level, this.level.start.x, this.level.start.y);
    this.player = {
      x: start.x,
      z: start.z,
      yaw: this.level.yaw,
      pitch: 0,
      health: carry?.health ?? PLAYER.health,
      armor: carry?.armor ?? 0,
      sanity: carry?.sanity ?? PLAYER.sanity,
      battery: carry?.battery ?? 76,
      lightOn: false,
      bullets: carry?.bullets ?? 48,
      shells: carry?.shells ?? 0,
      mag: { ...Object.fromEntries(Object.keys(WEAPONS).map((id) => [id, id === 'pistol' ? WEAPONS.pistol.mag : 0])), ...(carry?.mag || {}) },
      unlocked: { ...Object.fromEntries(Object.keys(WEAPONS).map((id) => [id, id === 'fist' || id === 'pistol'])), ...(carry?.unlocked || {}) },
      weapon: 'pistol',
      cards: 0,
      cardHave: [false, false, false],
      invuln: 0,
      classId: this.classId || 'wanderer',
      stamina: 100,
      burst: 0,
      abilityT: carry?.abilityT ?? 0,
      face: { ouch: 0, grin: 0, look: 0, side: 0 },
    };
    if (carry?.weapon && this.player.unlocked[carry.weapon]) this.player.weapon = carry.weapon;
    this.applyClassStart(!!carry);
    this.time = 0;
    this.kills = 0;
    this.secretsFound = 0;
    this.breathT = 2.2;
    this.damage = 0;
    this.ui.showClass?.(null);
    if (mode === 'title') this.audio.stopBed();
    else this.audio.setBed(spec.red ? 'ambience_level1_warehouse' : 'ambience_level0_fluorescent_hum');
    this.toldLight = false;
    this.hintT = 14;
    this.gun = { cooldown: 0, reloading: false, reloadT: 0, recoil: 0, swayX: 0, swayY: 0, bob: 0, flash: 0 };
    this.exitLight.position.set(this.world.exit.x, 0.85, this.world.exit.z);
    this.state = mode === 'title' ? 'title' : 'playing';
    this.view.visible = this.state === 'playing';
    this.ui.setMap(false);
    if (this.state === 'playing') {
      this.ui.hideScreens();
      this.ui.setHint(this.input.touchOn
        ? 'Left stick moves · drag right to look'
        : 'WASD move · Shift sprint · click fire · R reload · F light · Tab map');
      if (this.input.touchOn) this.hintT = 4.2;
    }
  }

  maps(def) {
    return {
      map: this.textures[def.map],
      normalMap: def.normalMap ? this.textures[def.normalMap] : null,
      roughnessMap: def.roughnessMap ? this.textures[def.roughnessMap] : null,
      aoMap: def.aoMap ? this.textures[def.aoMap] : null,
    };
  }

  enterLobby() {
    this.audio.resume();
    this.audio.setBed('breakroom_ambience');
    this.clearRun();
    const maps = {
      wall: this.maps(this.manifest.materials.wall),
      carpet: this.maps(this.manifest.materials.carpet),
      ceiling: this.maps(this.manifest.materials.ceiling),
      metal: this.maps(this.manifest.materials.metal),
      cardboard: this.maps(this.manifest.materials.cardboard),
      concrete: this.maps(this.manifest.materials.concrete),
    };
    this.world = buildLobby(this.scene, this.textures, maps, this.manifest);
    const spec = {
      ...LEVELS[0],
      name: 'BREAK ROOM',
      cards: 0,
    };
    this.level = { ceiling: this.world.ceiling, spec, W: 1, H: 1, exit: { x: 0, y: 0 } };
    this.levelIndex = 0;
    this.hemi.color.setHex(spec.hemiSky);
    this.hemi.groundColor.setHex(spec.hemiGround);
    this.hemi.intensity = 0.32;
    this.scene.fog = new THREE.FogExp2(spec.fog, 0.032);
    this.scene.background = new THREE.Color(spec.fog);
    this.post.uniforms.grade.value.set(1.05, 1.01, 0.9);
    const spawn = this.world.spawn;
    this.player = {
      x: spawn.x,
      z: spawn.z,
      yaw: spawn.yaw,
      pitch: 0,
      health: 100,
      armor: 0,
      sanity: 100,
      battery: 80,
      lightOn: false,
      bullets: 48,
      shells: 0,
      mag: { pistol: 12, shotgun: 0, rifle: 0 },
      unlocked: { fist: true, pistol: true, shotgun: false, rifle: false },
      weapon: 'pistol',
      cards: 0,
      cardHave: [false, false, false],
      invuln: 0,
      classId: this.classId || 'wanderer',
      stamina: 100,
      burst: 0,
      abilityT: 0,
      face: { ouch: 0, grin: 0, look: 0, side: 0 },
    };
    this.time = 0;
    this.kills = 0;
    this.state = 'lobby';
    this.view.visible = true;
    this.ui.hideScreens();
    this.ui.setMap(false);
    this.ui.setHint(this.input.touchOn
      ? 'Tap Use on a mannequin'
      : 'Walk up to a mannequin to see its class. Press E to choose.');
    this.ui.showClass(null);
    this.hintT = this.input.touchOn ? 5 : 16;
    this.world.lampMat.color.set(classOf(this.classId).color);
    this.world.screenMat.color.set(classOf(this.classId).color);
    this.input.lock();
  }

  clearRun() {
    this.clearFx();
    if (this.world) this.world.dispose();
    this.world = null;
    if (this.pickups) {
      this.scene.remove(this.pickups.root);
      this.pickups = null;
    }
    this.enemyRoot.traverse((obj) => obj.geometry?.dispose());
    this.enemyRoot.clear();
    this.enemies = [];
    for (const hit of this.impacts || []) {
      hit.sprite.removeFromParent();
      hit.sprite.material.dispose();
    }
    this.impacts = [];
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
  }

  clearFx() {
    for (const g of this.gases) g.mesh?.removeFromParent();
    for (const f of this.flares) f.mesh?.removeFromParent();
    for (const k of this.kits) k.mesh?.removeFromParent();
    for (const m of this.pingMarks) m.removeFromParent();
    this.gases = [];
    this.flares = [];
    this.kits = [];
    this.pingMarks = [];
    this.pingT = 0;
    if (this.flareLight) this.flareLight.intensity = 0;
  }

  applyClassStart(carried) {
    const klass = classOf(this.classId);
    this.player.classId = this.classId;
    if (!carried && klass.armor) this.player.armor = Math.max(this.player.armor, klass.armor);
    const cap = klass.batteryMax || 100;
    if (!carried) this.player.battery = Math.min(cap, Math.max(this.player.battery, 80));
    this.player.battery = Math.min(cap, this.player.battery);
  }

  start(seed = randomSeed(), index = 0, carry = null) {
    this.audio.resume();
    this.openLevel(seed, index, carry, 'play');
    this.input.lock();
  }

  showTitle() {
    this.input.unlock();
    this.ui.setMap(false);
    this.openLevel(randomSeed(), 0, null, 'title');
    this.ui.show('title');
    this.ui.setBest(loadBest());
    this.view.visible = false;
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'lobby') return;
    this.pausedFrom = this.state;
    this.state = 'paused';
    this.audio.musicPlayer?.hold();
    this.input.unlock();
    this.ui.show('pause');
    const el = document.getElementById('seed-label');
    if (el) el.textContent = `SEED ${this.seed}`;
    const klass = classOf(this.classId);
    const pauseClass = document.getElementById('pause-class');
    if (pauseClass) pauseClass.textContent = `${klass.name} · ${klass.role} · Q ${klass.ability} (${klass.cooldown}s)`;
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = this.pausedFrom || 'playing';
    this.audio.resume();
    this.audio.musicPlayer?.releaseHold();
    this.ui.hideScreens();
    this.input.lock();
  }

  syncMusic(dt) {
    const music = this.audio.musicPlayer;
    if (!music) return;
    if (this.state === 'paused' || document.hidden) {
      music.hold();
      return;
    }
    music.releaseHold();
    const scene = this.state === 'title' ? 'title' : 'play';
    const threat = this.state === 'playing' && this.enemies.some((e) => (
      !e.dead && (e.state === 'chase' || e.state === 'attack' || e.state === 'pain')
    ));
    music.update(dt, { scene, threat });
  }

  frame(t) {
    const dt = Math.min(0.05, this._last ? (t - this._last) / 1000 : 0);
    this._last = t;
    if (this.state === 'boot') return;
    this.syncMusic(dt);
    document.body.classList.toggle('ingame', this.state === 'playing' || this.state === 'lobby' || this.state === 'dying' || this.state === 'winning' || this.state === 'paused');
    this.elapsed += dt;
    if (this.input.pressed('Escape') && (this.state === 'playing' || this.state === 'lobby')) this.pause();
    if (this.state === 'title') {
      this.driftTitle(dt);
      this.renderFrame();
      this.input.endFrame();
      return;
    }
    if (this.state === 'playing') this.update(dt);
    else if (this.state === 'lobby') this.updateLobby(dt);
    else if (this.state === 'dying') this.updateDeath(dt);
    else if (this.state === 'winning') this.updateWin(dt);
    this.renderFrame();
    this.input.endFrame();
  }

  driftTitle() {
    const p = this.player;
    this.world.update.focus.x = p.x;
    this.world.update.focus.z = p.z;
    this.placeLights();
    this.camera.position.set(p.x, 1.58 + Math.sin(this.elapsed * 0.6) * 0.03, p.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.yaw + Math.sin(this.elapsed * 0.22) * 0.62;
    this.camera.rotation.x = Math.sin(this.elapsed * 0.16) * 0.05;
    this.camera.rotation.z = 0;
    this.view.visible = false;
    const fwd = this._tmp;
    this.camera.getWorldDirection(fwd);
    this.audio.setListener(p.x, 1.58, p.z, fwd.x, fwd.y, fwd.z);
    this.audio.setDraft(0, 0, 0, 0);
  }

  update(dt) {
    this._dt = dt;
    const p = this.player;
    const spec = this.level.spec;
    const input = this.input;
    const [dx, dy, wheel] = [input.dx, input.dy, input.wheel];
    const sens = 0.00215 * (this.settings?.sensitivity || 1);
    const invert = this.settings?.invertY ? -1 : 1;
    p.yaw -= dx * sens;
    p.pitch = clamp(p.pitch - dy * sens * invert, -1.2, 1.2);
    this.gun.swayX = THREE.MathUtils.damp(this.gun.swayX, clamp(-dx * 0.00045, -0.06, 0.06), 7, dt);
    this.gun.swayY = THREE.MathUtils.damp(this.gun.swayY, clamp(dy * 0.0003, -0.04, 0.04), 7, dt);

    if (input.pressed('Tab')) this.ui.setMap(!this.ui.mapOpen());
    if (input.pressed('KeyF')) {
      p.lightOn = !p.lightOn;
      if (p.battery <= 0) p.lightOn = false;
      this.audio.play('flashlight_click', { volume: 0.6 });
    }
    GUNS.forEach((id, i) => {
      if (input.pressed(`Digit${i + 1}`)) this.select(id);
    });
    if (input.pressed('KeyV')) {
      if (p.weapon === 'fist') this.select(this.lastGun || 'pistol');
      else {
        this.lastGun = p.weapon;
        this.select('fist');
      }
    }
    if (wheel) {
      const have = GUNS.filter((id) => p.unlocked[id]);
      let i = have.indexOf(p.weapon);
      if (i < 0) i = 0;
      const n = (i + (wheel > 0 ? 1 : have.length - 1)) % have.length;
      this.select(have[n]);
    }
    if (input.pressed('KeyR')) this.tryReload();

    if (input.pressed('Escape')) this.pause();
    if (input.pressed('KeyQ')) this.useAbility();
    const klass = classOf(p.classId);
    const crouch = input.down('KeyC') || input.down('ControlLeft');
    const aim = input.aim();
    let sprintHeld = input.down('ShiftLeft') || input.down('ShiftRight') || !!input.stick?.sprint;
    if (p.burst > 0) sprintHeld = true;
    if (sprintHeld && p.stamina <= 0 && p.burst <= 0) sprintHeld = false;
    let speed = crouch ? PLAYER.crouch : sprintHeld ? PLAYER.sprint * (p.burst > 0 ? (klass.burstMul || 1) : 1) : PLAYER.walk;
    if (aim) speed *= 0.62;
    if (!crouch && sprintHeld) {
      p.stamina = Math.max(0, p.stamina - (p.burst > 0 ? 32 : 24) * dt);
    } else if (!crouch) {
      p.stamina = Math.min(100, p.stamina + 22 * (klass.staminaRegen || 1) * dt);
    }
    p.burst = Math.max(0, (p.burst || 0) - dt);
    const sprint = sprintHeld;
    const forwardX = -Math.sin(p.yaw);
    const forwardZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    let mx = 0;
    let mz = 0;
    if (input.down('KeyW')) { mx += forwardX; mz += forwardZ; }
    if (input.down('KeyS')) { mx -= forwardX; mz -= forwardZ; }
    if (input.down('KeyD')) { mx += rightX; mz += rightZ; }
    if (input.down('KeyA')) { mx -= rightX; mz -= rightZ; }
    if (input.stick?.x || input.stick?.y) {
      mx += rightX * input.stick.x + forwardX * input.stick.y;
      mz += rightZ * input.stick.x + forwardZ * input.stick.y;
      if (input.stick.sprint) sprintHeld = true;
    }
    const moving = mx !== 0 || mz !== 0;
    this.world.setCrouch?.(crouch);
    if (moving) {
      const len = Math.hypot(mx, mz) || 1;
      const step = this.world.move(p.x, p.z, (mx / len) * speed * dt, (mz / len) * speed * dt, PLAYER.radius);
      p.x = step.x;
      p.z = step.z;
      this.gun.bob += dt * (sprint ? 13 : 9);
      this.step -= dt;
      if (this.step <= 0) {
        this.step = sprint ? 0.3 : crouch ? 0.62 : 0.46;
        this.audio.play(`footstep_carpet_${1 + (this.stepN++ % 3)}`, { volume: crouch ? 0.16 : 0.34, rate: 0.94 + Math.random() * 0.12 });
        if (sprint) {
          this.breathT -= 1;
          if (this.breathT <= 0) {
            this.breathT = 4;
            this.audio.play('sprint_breath', { volume: 0.28, rate: 0.96 + Math.random() * 0.08 });
          }
        }
      }
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = p.x - e.x;
      const ez = p.z - e.z;
      const min = PLAYER.radius + e.stats.radius * 0.8;
      const d = Math.hypot(ex, ez);
      if (d > 0.001 && d < min) {
        const push = (min - d) * 0.7;
        const slid = this.world.move(p.x, p.z, (ex / d) * push, (ez / d) * push, PLAYER.radius);
        p.x = slid.x;
        p.z = slid.z;
      }
    }

    p.invuln = Math.max(0, p.invuln - dt);
    const flash = this.flashAt(p.x, p.z);
    const light = this.world.lightLevelAt(p.x, p.z, flash);
    const sanityMul = classOf(p.classId).sanityMul ?? 1;
    if (light < 0.2) p.sanity -= (0.2 - light) * 16 * dt * sanityMul;
    else p.sanity = Math.min(100, p.sanity + 5 * dt);
    if (p.sanity <= 0) {
      p.sanity = 0;
      this.hurt(7 * dt, 0, true);
    }
    if (p.lightOn) {
      p.battery -= 8 * dt * (classOf(p.classId).batteryMul ?? 1);
      if (p.battery <= 0) {
        p.battery = 0;
        if (p.lightOn) this.audio.play('flashlight_burn_sizzle', { volume: 0.55 });
        p.lightOn = false;
      }
    }
    this.spot.intensity = p.lightOn && p.battery > 0 ? 34 : 0;
    this.spot.color.setHex(spec.red ? 0xffd0c0 : 0xfff6e2);

    if (light < 0.18 && !this.toldLight) {
      this.toldLight = true;
      this.ui.toast('F — flashlight. The dark spends it.');
    }

    this.handleWeapon(dt, moving, aim, sprint);
    this.heardShot = this.heard;
    updateEnemies(this.enemies, dt, {
      player: p,
      level: this.level,
      world: this.world,
      camera: this.camera,
      audio: this.audio,
      heard: this.heard,
      flashAt: (x, z) => this.flashAt(x, z),
      onHurt: (dmg, san, from) => this.hurt(dmg, san, false, from),
      slowZones: this.gases.filter((g) => g.t > 0),
      onKill: (e) => {
        this.kills += 1;
        this.hitMark = 0.12;
        this.dropFromEnemy(e);
      },
    });
    this.heard = false;

    this.pickups.update(this.elapsed, this.camera);
    for (const item of this.pickups.items) {
      if (item.taken) continue;
      const dd = (item.x - p.x) ** 2 + (item.z - p.z) ** 2;
      if (dd < 1.35 * 1.35) this.collect(item);
    }

    const cell = worldToCell(this.level, p.x, p.z);
    if (cell) {
      const stamp = (x, y) => {
        if (x < 0 || y < 0 || x >= this.level.W || y >= this.level.H) return;
        this.visited[y * this.level.W + x] = 1;
      };
      stamp(cell.x, cell.y);
      stamp(cell.x + 1, cell.y);
      stamp(cell.x - 1, cell.y);
      stamp(cell.x, cell.y + 1);
      stamp(cell.x, cell.y - 1);
    }
    this.lockMsg = Math.max(0, this.lockMsg - dt);
    const ex = p.x - this.world.exit.x;
    const ez = p.z - this.world.exit.z;
    if (ex * ex + ez * ez < 1.55 * 1.55) {
      if (p.cards >= spec.cards) this.beginWin();
      else if (this.lockMsg <= 0) {
        this.ui.toast(`Stairwell locked — ${p.cards}/${spec.cards} keycards`);
        this.audio.play('dry_fire', { volume: 0.4, rate: 0.7 });
        this.lockMsg = 2.4;
      }
    }
    if (p.cards >= spec.cards) {
      this.world.readerMat.emissive.setHex(0x3ecf6e);
      this.world.readerMat.emissiveIntensity = 1.1;
    }

    this.time += dt;
    this.tickHint(dt);
    this.audio.setHeartbeat(p.sanity < 32, 1 - p.sanity / 32);
    this.damage = Math.max(0, this.damage - dt * 1.5);
    this.hitMark = Math.max(0, this.hitMark - dt);
    this.tickClass(dt);
    this.tickImpacts(dt);
    this.syncCamera(moving, sprint, crouch, aim);
    this.placeLights();
    this.syncView(dt, moving, sprint, aim);
    this.syncHud(cell);
    this.touchSecrets(p, cell);
    if (this.ui.mapOpen() && cell) {
      this.ui.drawMap(this.level, { cell, yaw: p.yaw }, this.visited, this.level.cards.map((c, i) => ({
        ...c,
        got: !!p.cardHave[i],
      })), p.cards >= spec.cards || !!this.visited[this.level.exit.y * this.level.W + this.level.exit.x]);
    }
    const fwd = this._tmp;
    this.camera.getWorldDirection(fwd);
    this.audio.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, fwd.x, fwd.y, fwd.z);
    const mad = 1 - p.sanity / 100;
    const u = this.post.uniforms;
    u.time.value = this.elapsed;
    u.damage.value = this.damage;
    u.warp.value = mad * mad * 0.014;
    u.aberration.value = (this.settings?.quality === 'low' ? 0 : 0.0011) + mad * 0.009;
    u.grain.value = (this.baseGrain || 0.04) + mad * 0.14;
    u.sanity.value = mad;
    this.ui.setDamage(Math.max(this.damage, p.health < 30 ? 0.28 + Math.sin(this.elapsed * 6) * 0.08 : 0));
    this.ui.setLow(p.health, p.sanity);
  }

  select(id) {
    const p = this.player;
    if (!p.unlocked[id]) {
      this.ui.toast('Not in your hands yet.');
      this.audio.play('dry_fire', { volume: 0.35, rate: 1.4 });
      return;
    }
    if (p.weapon !== id) {
      p.weapon = id;
      this.gun.reloading = false;
      this.rig.idle(id);
      this.rig.raise(id);
      this.audio.play('weapon_switch', { volume: 0.45, rate: 1 });
    }
  }

  tryReload() {
    const id = this.player.weapon;
    const w = WEAPONS[id];
    if (!w?.ammo || this.gun.reloading) return;
    if (this.player.mag[id] >= w.mag) return;
    if (this.player[w.ammo] <= 0) {
      this.audio.play('dry_fire', { volume: 0.45 });
      return;
    }
    this.gun.reloading = true;
    this.gun.reloadT = 0;
    this.rig.reload(id);
    if (!this.rig.hasRig?.(id)) this.audio.play(w.reloadSound || 'pistol_reload', { volume: 0.55, rate: w.perShell ? 1.15 : 1 });
  }

  onViewEvent(name) {
    if (!name || name === 'shot') return;
    const w = WEAPONS[this.player?.weapon] || {};
    const cue = {
      magOut: [w.reloadSound || 'pistol_reload', 0.45, 1.2],
      magIn: [w.reloadSound || 'pistol_reload', 0.5, 0.92],
      rack: ['pistol_reload', 0.42, 1.35],
      chargingHandle: [w.reloadSound || 'rifle_reload', 0.48, 1.22],
      pumpBack: ['shotgun_pump', 0.55, 1.02],
      pumpForward: ['shotgun_pump', 0.38, 1.18],
      shellIn: ['shotgun_pump', 0.34, 1.35],
      reloadSound: [w.reloadSound || 'shotgun_pump', 0.5, 1],
    }[name];
    if (cue) this.audio.play(cue[0], { volume: cue[1], rate: cue[2] });
  }

  handleWeapon(dt, moving, aim) {
    const id = this.player.weapon;
    const w = WEAPONS[id];
    this.gun.cooldown = Math.max(0, this.gun.cooldown - dt);
    this.gun.recoil *= Math.exp(-dt * 9);
    this.gun.flash = Math.max(0, this.gun.flash - dt);
    if (this.gun.reloading) {
      this.gun.reloadT += dt;
      if (w.perShell) {
        if (this.gun.reloadT >= w.reload) {
          if (this.player.mag[id] < w.mag && this.player.shells > 0) {
            this.player.mag[id] += 1;
            this.player.shells -= 1;
            if (!this.rig.hasRig?.(id)) this.audio.play(w.reloadSound || 'shotgun_pump', { volume: 0.4, rate: 1.15 });
          }
          this.gun.reloadT = 0;
          if (this.player.mag[id] >= w.mag || this.player.shells <= 0) {
            this.gun.reloading = false;
            if (this.rig.hasAnim?.(id, 'pump')) this.rig.pump(id);
            else this.rig.idle(id);
          } else this.rig.reload(id);
        }
      } else if (this.gun.reloadT >= w.reload) {
        const need = w.mag - this.player.mag[id];
        const take = Math.min(need, this.player[w.ammo]);
        this.player[w.ammo] -= take;
        this.player.mag[id] += take;
        this.gun.reloading = false;
        this.rig.idle(id);
      }
    }
    const fire = this.input.fire();
    const trigger = w.auto ? fire.held : fire.edge;
    if (trigger && this.gun.cooldown <= 0 && !this.gun.reloading && this.state === 'playing') {
      if (w.melee) {
        this.melee(w);
        this.gun.cooldown = w.cooldown;
        this.rig.fire(id);
        if (!this.rig.hasRig?.(id)) this.gun.recoil = w.kick;
      } else if ((this.player.mag[id] || 0) > 0) {
        this.player.mag[id] -= 1;
        this.shoot(w, aim);
        this.gun.cooldown = w.cooldown;
        this.heard = true;
        this.rig.fire(id);
        if (!this.rig.hasRig?.(id)) this.gun.recoil = w.kick;
        this.gun.flash = 0.045;
        this.muzzleLight.intensity = w.pellets > 1 ? 14 : 9;
        this.audio.play(w.fireSound || 'pistol_fire', { volume: w.pellets > 1 ? 0.85 : 0.62, rate: 0.96 + Math.random() * 0.07 });
        if (!this.rig.hasRig?.(id) && (id === 'shotgun' || id === 'sawedoff')) this.audio.play('shotgun_pump', { volume: 0.45, rate: 1 });
      } else if (w.ammo && this.player[w.ammo] > 0) this.tryReload();
      else {
        this.audio.play('dry_fire', { volume: 0.5 });
        this.gun.cooldown = 0.22;
      }
    }
  }

  spawnImpact(origin, dir, dist, color) {
    const tex = this.textures[this.manifest.fx.muzzle];
    const puffTex = this.textures[this.manifest.fx.glow];
    const x = origin.x + dir.x * dist;
    const y = origin.y + dir.y * dist;
    const z = origin.z + dir.z * dist;
    const back = 0.06;
    const make = (map, tint, scale, life, additive) => {
      const mat = new THREE.SpriteMaterial({
        map,
        color: tint,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        opacity: additive ? 0.9 : 0.75,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x - dir.x * back, y - dir.y * back, z - dir.z * back);
      sprite.scale.set(scale, scale, 1);
      this.scene.add(sprite);
      this.impacts.push({ sprite, life, max: life });
    };
    make(tex, color, 0.28, 0.12, true);
    make(puffTex, 0xc8b090, 0.42, 0.28, false);
    for (let i = 0; i < 4; i++) {
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex,
        color: 0xfff1c0,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      spark.position.set(x, y, z);
      spark.scale.set(0.08, 0.08, 1);
      spark.userData.vel = new THREE.Vector3(
        (Math.random() - 0.5) * 1.4 - dir.x * 0.4,
        Math.random() * 1.2,
        (Math.random() - 0.5) * 1.4 - dir.z * 0.4,
      );
      this.scene.add(spark);
      this.impacts.push({ sprite: spark, life: 0.2, max: 0.2, spark: true });
    }
  }

  tickImpacts(dt) {
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 70);
    this.impacts = this.impacts.filter((hit) => {
      hit.life -= dt;
      if (hit.spark && hit.sprite.userData.vel) {
        const v = hit.sprite.userData.vel;
        hit.sprite.position.addScaledVector(v, dt);
        v.y -= dt * 3;
      }
      const k = Math.max(0, hit.life / hit.max);
      hit.sprite.material.opacity = k;
      if (!hit.spark) hit.sprite.scale.multiplyScalar(1 + dt * 1.5);
      if (hit.life <= 0) {
        hit.sprite.removeFromParent();
        hit.sprite.material.dispose();
        return false;
      }
      return true;
    });
  }

  shoot(w, aim) {
    const origin = this.camera.position;
    const base = new THREE.Vector3();
    this.camera.getWorldDirection(base);
    let spread = aim && w.aimSpread ? w.aimSpread : w.spread;
    if (this.input.down('ShiftLeft') && (this.input.down('KeyW') || this.input.down('KeyA') || this.input.down('KeyS') || this.input.down('KeyD'))) {
      spread *= 1.65;
    }
    const pellets = w.pellets || 1;
    for (let i = 0; i < pellets; i++) {
      const dir = base.clone();
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread * 0.65;
      dir.z += (Math.random() - 0.5) * spread;
      dir.normalize();
      const wall = castWall(this.level, origin.x, origin.z, dir.x, dir.z, 48);
      let best = null;
      let bestT = wall;
      const panel = this.world.raySecret?.(origin.x, origin.z, dir.x, dir.z);
      if (panel && panel.t < bestT) {
        bestT = panel.t;
        this.tryOpenSecret(panel.secret, 'shot');
      }
      for (const e of this.enemies) {
        if (e.dead) continue;
        const t = rayCylinder(origin.x, origin.y, origin.z, dir, e);
        if (t != null && t < bestT) {
          best = e;
          bestT = t;
        }
      }
      if (best) {
        damageEnemy(best, w.damage, this.audio, () => {
          this.kills += 1;
          this.hitMark = 0.14;
          this.dropFromEnemy(best);
        });
        this.hitMark = 0.08;
        this.spawnImpact(origin, dir, bestT, 0xff3030);
      } else {
        if (wall < 46) this.spawnImpact(origin, dir, wall, 0xffe2a0);
        if (!w.burn) continue;
      }
      if (!best && w.burn) {
        const hx = origin.x + dir.x * bestT;
        const hz = origin.z + dir.z * bestT;
        for (const e of this.enemies) {
          if (e.dead || e.type !== 'smiler') continue;
          if (Math.hypot(e.x - hx, e.z - hz) < 2.4) {
            damageEnemy(e, 40, this.audio, () => {
              this.kills += 1;
              this.hitMark = 0.14;
              this.dropFromEnemy(e);
            });
          }
        }
      }
    }
  }

  melee(w) {
    const fx = -Math.sin(this.player.yaw);
    const fz = -Math.cos(this.player.yaw);
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - this.player.x;
      const dz = e.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > w.range || dist < 0.001) continue;
      const dot = (dx / dist) * fx + (dz / dist) * fz;
      if (dot > 0.25) {
        damageEnemy(e, w.damage, this.audio, () => { this.kills += 1; });
        hit = true;
      }
    }
    this.audio.play('melee', { volume: hit ? 0.7 : 0.4, rate: 0.95 + Math.random() * 0.1 });
  }

  hurt(amount, sanity = 0, tick = false, from = null) {
    if (this.god) return;
    if (!tick && this.player.invuln > 0) return;
    const absorb = Math.min(this.player.armor, amount * 0.5);
    this.player.armor -= absorb;
    this.player.health -= amount - absorb;
    this.player.sanity = Math.max(0, this.player.sanity - sanity);
    if (!tick) {
      this.player.invuln = 0.38;
      this.damage = Math.min(1, this.damage + 0.55);
      this.audio.play('player_hurt', { volume: 0.75, rate: 0.94 + Math.random() * 0.12 });
      this.gun.recoil = Math.max(this.gun.recoil, 0.02);
      this.noteDamage(from);
    } else this.damage = Math.max(this.damage, 0.25);
    if (this.player.health <= 0 && this.state === 'playing') {
      this.player.health = 0;
      this.state = 'dying';
      this.deathT = 0;
      this.audio.play('player_death', { volume: 0.8 });
      this.ui.setMap(false);
    }
  }

  collect(item) {
    item.taken = true;
    item.mesh.visible = false;
    const p = this.player;
    if (item.kind === 'health') {
      const med = 28 * (item.amount || 1);
      p.health = Math.min(100, p.health + med);
      this.ui.toast(`Medkit +${med}`);
      this.audio.play('pickup_health_almond_water', { volume: 0.6 });
    } else if (item.kind === 'armor') {
      const add = 50 * (item.amount || 1);
      p.armor = Math.min(100, p.armor + add);
      this.ui.toast(`Armor +${add}`);
      this.audio.play('pickup_armor', { volume: 0.55 });
    } else if (item.kind === 'almond') {
      const mul = (classOf(p.classId).almondMul ?? 1) * (item.amount || 1);
      p.sanity = Math.min(100, p.sanity + Math.round(42 * mul));
      p.health = Math.min(100, p.health + Math.round(8 * (mul > 1 ? 1.4 : 1)));
      this.ui.toast('Almond water');
      this.audio.play('pickup_health_almond_water', { volume: 0.7 });
    } else if (item.kind === 'battery') {
      p.battery = Math.min(classOf(p.classId).batteryMax || 100, p.battery + 46);
      this.ui.toast('Cells +46');
      this.audio.play('pickup_ammo', { volume: 0.45, rate: 1.15 });
    } else if (item.kind === 'bullets') {
      const add = Math.round(20 * (item.amount || 1) * (classOf(p.classId).ammoMul ?? 1));
      p.bullets += add;
      this.ui.toast(`Rounds +${add}`);
      this.audio.play('pickup_ammo', { volume: 0.5 });
    } else if (item.kind === 'shells') {
      const add = Math.round(6 * (item.amount || 1) * (classOf(p.classId).ammoMul ?? 1));
      p.shells += add;
      this.ui.toast(`Shells +${add}`);
      this.audio.play('pickup_ammo', { volume: 0.55, rate: 0.9 });
    } else if (item.kind === 'card') {
      p.cardHave[item.color] = true;
      p.cards = p.cardHave.filter(Boolean).length;
      this.ui.toast(`Keycard ${p.cards}/${this.level.spec.cards}`);
      this.audio.play('pickup_keycard', { volume: 0.7 });
    } else if (item.kind === 'weapon') {
      const wpn = WEAPONS[item.weapon];
      p.unlocked[item.weapon] = true;
      if (wpn && !wpn.melee) {
        p.mag[item.weapon] = Math.max(p.mag[item.weapon] || 0, wpn.mag);
        if (wpn.ammo) p[wpn.ammo] += wpn.mag;
      }
      this.select(item.weapon);
      if (p.face) p.face.grin = 1.1;
      this.ui.toast(wpn?.name || item.weapon);
      this.audio.play('weapon_switch', { volume: 0.7 });
    }
  }

  dropFromEnemy(e) {
    if (!e || !this.pickups?.spawnAt) return;
    const roll = Math.random();
    if (roll < 0.12) this.pickups.spawnAt(Math.random() < 0.65 ? 'bullets' : 'shells', e.x, e.z);
    else if (roll < 0.17) this.pickups.spawnAt(Math.random() < 0.5 ? 'health' : 'almond', e.x, e.z);
  }

  markSecret(secret) {
    if (!secret || secret.found) return;
    secret.found = true;
    this.secretsFound = (this.secretsFound || 0) + 1;
    const total = this.level?.secrets?.length || this.secretsFound;
    this.ui.toast(`Secret found  ${this.secretsFound}/${total}`);
  }

  tryOpenSecret(secret, how) {
    if (!secret || secret.open) return;
    if (secret.type !== 'panel' && secret.type !== 'closet') return;
    if (how === 'shot' && secret.type !== 'panel') return;
    if (secret.type === 'closet' && this.player.cards < 1) {
      this.ui.toast('The closet is locked.');
      this.audio.play('dry_fire', { volume: 0.45 });
      return;
    }
    if (secret.door) {
      if (secret.door.axis === 'h') this.level.hWall[secret.door.y][secret.door.x] = false;
      else this.level.vWall[secret.door.y][secret.door.x] = false;
    }
    secret.open = true;
    this.world.openSecret?.(secret.id);
    this.audio.play('door_unlock', { volume: 0.65 });
    this.markSecret(secret);
  }

  touchSecrets(p, cell) {
    if (!this.level?.secrets || !this.world?.nearestSecret) return;
    let draft = 0;
    let draftAt = null;
    for (const s of this.level.secrets) {
      if ((s.type === 'vent' || s.type === 'passage') && cell && s.x === cell.x && s.y === cell.y) this.markSecret(s);
      if (s.hint === 'draft' && !s.found) {
        const c = cellCenter(this.level, s.x, s.y);
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < 7 && 1 - d / 7 > draft) {
          draft = 1 - d / 7;
          draftAt = c;
        }
      }
      if (s.type === 'vent' && s.door && cell) {
        const nx = s.door.axis === 'v' ? (s.door.x === s.x ? s.x - 1 : s.door.x) : s.x;
        const ny = s.door.axis === 'h' ? (s.door.y === s.y ? s.y - 1 : s.door.y) : s.y;
        const atMouth = (cell.x === nx && cell.y === ny) || (cell.x === s.x && cell.y === s.y);
        const crouching = this.input.down('KeyC') || this.input.down('ControlLeft');
        if (atMouth && !crouching && !s.found) this.ui.setPrompt('CROUCH — VENT');
      }
    }
    if (draftAt) this.audio.setDraft(draftAt.x, 0.35, draftAt.z, draft * 0.55);
    const near = this.world.nearestSecret(p.x, p.z, p.yaw);
    if (near && !near.open) {
      if (near.type === 'closet' && p.cards < 1) this.ui.setPrompt('LOCKED CLOSET');
      else this.ui.setPrompt(near.type === 'closet' ? 'E  OPEN CLOSET' : 'E  LOOSE PANEL');
      if (this.input.pressed('KeyE')) this.tryOpenSecret(near, 'use');
    } else if (this.input.pressed('KeyE') && near) this.tryOpenSecret(near, 'use');
  }

  flashAt(x, z) {
    const p = this.player;
    if (!p?.lightOn || p.battery <= 0) return 0;
    const dx = x - p.x;
    const dz = z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 17) return 0;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const dot = dist < 0.08 ? 1 : (dx / dist) * fx + (dz / dist) * fz;
    if (dot < Math.cos(0.55)) return 0;
    return (1 - dist / 17) * dot;
  }

  placeLights() {
    const ranked = this.world.update(this.elapsed, this.settings?.quality || 'medium');
    const spec = this.level.spec;
    const ceiling = this.world.ceiling || this.level.ceiling;
    if (this.world.kind === 'lobby') this.exitLight.intensity = 0;
    for (let i = 0; i < this.points.length; i++) {
      const L = ranked[i];
      const light = this.points[i];
      if (!L) {
        light.intensity = 0;
        continue;
      }
      light.position.set(L.wx, ceiling - 0.25, L.wz);
      light.color.setHex(spec.light);
      light.intensity = 26 * L.lit;
      light.distance = 15;
    }
    this.exitLight.intensity = spec.red ? 14 : 9;
    this.exitLight.color.setHex(spec.red ? 0xff241c : 0xff4a32);
  }

  syncCamera(moving, sprint, crouch, aim) {
    const p = this.player;
    const bob = moving ? Math.sin(this.gun.bob) * (sprint ? 0.045 : 0.03) : 0;
    const eye = (crouch ? PLAYER.crouchEye : PLAYER.eye) + bob;
    this.camera.position.set(p.x, eye, p.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.yaw;
    const rigged = this.rig.hasRig?.(p.weapon);
    this.camera.rotation.x = p.pitch - (rigged ? 0 : this.gun.recoil * 0.85);
    this.camera.rotation.z = moving ? Math.cos(this.gun.bob * 0.5) * 0.008 : 0;
    const base = this.settings?.fov || 82;
    const target = base + (sprint && moving ? 5 : 0) - (aim ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, target, 8, this._dt || 0.016);
    this.camera.updateProjectionMatrix();
  }

  syncView(dt, moving, sprint = false, aim = false) {
    const id = this.player.weapon;
    const w = WEAPONS[id];
    const bar = document.getElementById('doombar');
    const rect = bar?.getBoundingClientRect();
    const fromBottom = rect ? Math.max(0, window.innerHeight - rect.top) : 118;
    if (bar) document.documentElement.style.setProperty('--bar-h', `${Math.ceil(fromBottom)}px`);
    const phone = document.body.classList.contains('touch') && window.innerHeight <= 520;
    const barPx = phone ? fromBottom : (bar ? bar.offsetHeight : 108) + 10;
    this.rig.update(dt, {
      id,
      weapon: w,
      fov: this.camera.fov,
      aspect: this.camera.aspect,
      screenH: window.innerHeight,
      barPx,
      moving,
      sprint,
      aim,
      bob: this.gun.bob,
      swayX: this.gun.swayX,
      swayY: this.gun.swayY,
      recoil: this.gun.recoil,
      reloading: this.gun.reloading,
      reloadT: this.gun.reloadT,
      reloadDur: w.reload || 1,
      mag: this.player.mag[id] || 0,
      flash: this.gun.flash,
      visible: true,
      onEvent: (name) => this.onViewEvent(name),
    });
  }

  syncHud(cell) {
    const p = this.player;
    const spec = this.level?.spec || LEVELS[0];
    const id = p.weapon;
    const w = WEAPONS[id];
    const klass = classOf(p.classId);
    const faceDef = this.manifest.faces?.[p.classId] || this.manifest.faces?.wanderer;
    let objective = 'KEYCARDS';
    let levelName = spec.name;
    if (this.state === 'lobby' || this.world?.kind === 'lobby') {
      levelName = 'BREAK ROOM';
      objective = `${klass.name} · DOOR TO THE HALLS`;
    } else if (this.world?.exit) {
      const dist = Math.hypot(p.x - this.world.exit.x, p.z - this.world.exit.z);
      objective = p.cards >= spec.cards ? `STAIRWELL ${Math.max(1, Math.ceil(dist))}m` : `KEYCARDS ${p.cards}/${spec.cards}`;
    }
    const word = p.sanity > 75 ? 'STABLE' : p.sanity > 50 ? 'UNEASY' : p.sanity > 25 ? 'FRAGILE' : 'BREAKING';
    const ready = (p.abilityT || 0) <= 0;
    if (this.state !== 'lobby') this.ui.setPrompt('');
    this.ui.hud({
      level: levelName,
      objective,
      className: klass.name,
      role: klass.role,
      ability: klass.ability,
      abilityRatio: ready ? 1 : 1 - (p.abilityT / klass.cooldown),
      abilityLeft: Math.ceil(p.abilityT || 0),
      stamina: p.stamina ?? 100,
      faceUrl: faceDef ? assetUrl(`assets/${faceDef.sheet}`) : '',
      faceIndex: this.faceIndex(),
      faceW: faceDef?.frameWidth || 32,
      faceH: faceDef?.frameHeight || 32,
      faceCols: faceDef?.columns || 19,
      slots: [
        { id: 'fist', label: 'V', on: id === 'fist', have: true },
        ...GUNS.filter((gun) => gun === 'pistol' || gun === 'shotgun' || gun === 'rifle' || p.unlocked[gun]).map((gun) => ({
          id: gun,
          label: WEAPONS[gun].slot,
          on: id === gun,
          have: !!p.unlocked[gun],
        })),
      ],
      time: fmtTime(this.time),
      health: p.health,
      armor: p.armor,
      sanity: p.sanity,
      sanityWord: word,
      ammo: w.melee ? '—' : String(p.mag[id] || 0),
      reserve: w.melee ? '' : `/ ${p[w.ammo] || 0}`,
      weapon: w.name,
      battery: p.battery,
      light: p.lightOn,
      cardSlots: spec.cards,
      cardHave: p.cardHave,
      cardColors: CARD_COLORS,
      spread: 1 + (this.gun.recoil * 8) + (this.input.down('ShiftLeft') ? 0.25 : 0),
      hit: this.hitMark > 0,
      hideCross: this.ui.mapOpen(),
    });
  }

  updateDeath(dt) {
    this.deathT += dt;
    this.player.pitch = Math.min(1.2, this.deathT);
    this.syncCamera(false, false, false, false);
    this.syncHud(null);
    this.camera.position.y = Math.max(0.38, PLAYER.eye - this.deathT * 1.1);
    this.damage = Math.min(1, 0.4 + this.deathT);
    this.post.uniforms.damage.value = this.damage;
    this.ui.setDamage(Math.min(1, this.deathT));
    if (this.deathT > 1.25) {
      this.state = 'dead';
      this.input.unlock();
      this.finishScreen(false);
    }
  }

  beginWin() {
    if (this.state !== 'playing') return;
    this.state = 'winning';
    this.winT = 0;
    this.audio.play('door_unlock', { volume: 0.7 });
    this.audio.play('stairwell_exit', { volume: 0.85 });
    this.ui.setMap(false);
  }

  updateWin(dt) {
    this.winT += dt;
    this.player.pitch = Math.max(this.player.pitch, -0.4) - dt * 0.15;
    this.syncCamera(false, false, false, false);
    this.camera.position.y = Math.max(0.2, this.camera.position.y - dt * 0.45);
    this.post.uniforms.damage.value = Math.min(1, this.winT * 0.5);
    if (this.winT > 1.35) {
      this.state = 'won';
      this.input.unlock();
      this.finishScreen(true);
    }
  }

  tally() {
    const timeBonus = Math.max(0, 480 - Math.floor(this.time)) * 2;
    return this.kills * 100 + this.player.cards * 250 + (this.levelIndex + 1) * 800
      + timeBonus + Math.ceil(Math.max(0, this.player.health)) + Math.ceil(this.player.sanity);
  }

  finishScreen(won) {
    const score = this.tally();
    const best = saveBest(score);
    const lines = [
      `TIME ${fmtTime(this.time)}`,
      `KILLS ${this.kills}`,
      `SANITY ${Math.ceil(this.player.sanity)}`,
      `SCORE ${score}`,
      `SECRETS ${this.secretsFound || 0}/${this.level?.secrets?.length || 0}`,
      best === score ? 'NEW BEST' : `BEST ${best}`,
    ];
    if (won && this.levelIndex === 0) {
      this.ui.stats({
        title: 'THE STAIRWELL OPENS',
        copy: 'Level 0 lets you go. The next floor does not hum the same way.',
        lines,
        again: false,
        descend: true,
        surface: true,
        titleBtn: false,
      });
    } else if (won) {
      this.ui.stats({
        title: 'OUT',
        copy: 'Air. Or something pretending.',
        lines,
        again: true,
        descend: false,
        surface: false,
        titleBtn: true,
      });
    } else {
      this.ui.stats({
        title: 'YOU ARE STILL HERE',
        copy: 'The hum does not notice.',
        lines,
        again: true,
        descend: false,
        surface: false,
        titleBtn: true,
      });
    }
    this.ui.show('end');
    this.ui.setBest(best);
  }

  descend() {
    const p = this.player;
    this.start(randomSeed(), 1, {
      health: clamp(Math.max(p.health, 55), 55, 100),
      sanity: 64,
      armor: Math.floor(p.armor * 0.35),
      bullets: p.bullets,
      shells: p.shells,
      mag: { ...p.mag },
      unlocked: { ...p.unlocked },
      weapon: p.weapon === 'fist' ? 'pistol' : p.weapon,
      battery: Math.max(45, p.battery),
    });
  }

  updateLobby(dt) {
    const p = this.player;
    const input = this.input;
    const sens = 0.00215 * (this.settings?.sensitivity || 1);
    const invert = this.settings?.invertY ? -1 : 1;
    p.yaw -= input.dx * sens;
    p.pitch = clamp(p.pitch - input.dy * sens * invert, -1.2, 1.2);
    const crouch = input.down('KeyC') || input.down('ControlLeft');
    let sprintHeld = input.down('ShiftLeft') || input.down('ShiftRight') || !!input.stick?.sprint;
    if (sprintHeld && p.stamina <= 0) sprintHeld = false;
    const speed = crouch ? PLAYER.crouch : sprintHeld ? PLAYER.sprint : PLAYER.walk;
    const klass = classOf(p.classId);
    if (sprintHeld) p.stamina = Math.max(0, p.stamina - 24 * dt);
    else p.stamina = Math.min(100, p.stamina + 22 * (klass.staminaRegen || 1) * dt);
    const forwardX = -Math.sin(p.yaw);
    const forwardZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    let mx = 0;
    let mz = 0;
    if (input.down('KeyW')) { mx += forwardX; mz += forwardZ; }
    if (input.down('KeyS')) { mx -= forwardX; mz -= forwardZ; }
    if (input.down('KeyD')) { mx += rightX; mz += rightZ; }
    if (input.down('KeyA')) { mx -= rightX; mz -= rightZ; }
    if (input.stick?.x || input.stick?.y) {
      mx += rightX * input.stick.x + forwardX * input.stick.y;
      mz += rightZ * input.stick.x + forwardZ * input.stick.y;
      if (input.stick.sprint) sprintHeld = true;
    }
    const moving = mx !== 0 || mz !== 0;
    this.world.setCrouch?.(crouch);
    if (moving) {
      const len = Math.hypot(mx, mz) || 1;
      const step = this.world.move(p.x, p.z, (mx / len) * speed * dt, (mz / len) * speed * dt, PLAYER.radius);
      p.x = step.x;
      p.z = step.z;
      this.gun.bob += dt * (sprintHeld ? 13 : 9);
    }
    let prompt = '';
    let best = null;
    let bestD = 2.35;
    for (const man of this.world.mannequins) {
      const d = Math.hypot(p.x - man.x, p.z - man.z);
      if (d < bestD) {
        bestD = d;
        best = man;
      }
    }
    const doorD = Math.hypot(p.x - this.world.door.x, p.z - this.world.door.z);
    const boardD = Math.hypot(p.x - this.world.board.x, p.z - this.world.board.z);
    if (best) {
      prompt = this.input.touchOn ? 'Tap Interact to choose' : 'Press E to choose';
      this.ui.showClass(CLASSES[best.id]);
    } else {
      this.ui.showClass(null);
      if (doorD < 1.8) prompt = `E  ENTER THE HALLS  ·  ${classOf(this.classId).name}`;
      else if (boardD < 1.8) prompt = `${classOf(this.classId).name}  ·  ${classOf(this.classId).ability}`;
    }
    if (input.pressed('KeyE')) {
      if (best) this.chooseClass(best.id);
      else if (doorD < 1.8) this.start(randomSeed(), 0, null);
    }
    if (input.pressed('KeyQ')) this.ui.toast('That works once you are in the halls.');
    this.ui.setPrompt(prompt);
    this.tickFace(dt);
    this.syncCamera(moving, sprintHeld, crouch, false);
    this.placeLights();
    this.syncView(0, moving);
    this.syncHud(null);
    const fwd = this._tmp;
    this.camera.getWorldDirection(fwd);
    this.audio.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, fwd.x, fwd.y, fwd.z);
    this.audio.setDraft(0, 0, 0, 0);
    this.tickHint(dt);
  }

  tickHint(dt) {
    this.hintT -= dt;
    if (this.input.touchOn && this.hintT < 0.9 && this.hintT > 0) this.ui.fadeHint();
    if (this.hintT <= 0) this.ui.setHint('');
  }

  chooseClass(id) {
    this.classId = id;
    this.player.classId = id;
    const klass = classOf(id);
    this.world.lampMat?.color.set(klass.color);
    this.world.screenMat?.color.set(klass.color);
    this.ui.toast(`${klass.name} — ${klass.ability}. ${klass.blurb}`);
    this.audio.play('class_select', { volume: 0.7 });
  }

  useAbility() {
    const p = this.player;
    const klass = classOf(p.classId);
    if ((p.abilityT || 0) > 0) {
      this.audio.play('dry_fire', { volume: 0.35, rate: 1.5 });
      return;
    }
    p.abilityT = klass.cooldown;
    if (klass.burst) {
      p.burst = klass.burst;
      this.ui.toast('Sprint burst');
      this.audio.play('ability_sprint_burst', { volume: 0.7 });
    } else if (klass.gasTime) {
      this.dropGas(klass);
    } else if (klass.stun) {
      this.baton(klass);
    } else if (klass.pingTime) {
      this.ping(klass);
    } else if (klass.kitHeal) {
      this.dropKit(klass);
    } else if (klass.flareTime) {
      this.dropFlare(klass);
    }
  }

  dropGas(klass) {
    const tex = this.textures[this.manifest.fx.glow].clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex, color: 0xc6d24a, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Sprite(mat);
    mesh.position.set(this.player.x, 0.7, this.player.z);
    mesh.scale.set(klass.gasRadius * 1.6, 1.2, 1);
    this.scene.add(mesh);
    this.gases.push({ x: this.player.x, z: this.player.z, r: klass.gasRadius, t: klass.gasTime, mul: 0.45, mesh, life: klass.gasTime });
    this.ui.toast('Gas cloud');
    this.audio.play('ability_gas_cloud', { volume: 0.7 });
  }

  baton(klass) {
    const p = this.player;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.1 || dist < 0.001) continue;
      if ((dx / dist) * fx + (dz / dist) * fz < 0.2) continue;
      damageEnemy(e, 8, this.audio, () => { this.kills += 1; });
      if (!e.dead) {
        e.state = 'pain';
        e.timer = klass.stun;
        e.frames.set('pain', true);
      }
      hit = true;
    }
    this.ui.toast(hit ? 'Baton connects' : 'Baton swing');
    this.audio.play('ability_stun_baton', { volume: 0.75 });
  }

  ping(klass) {
    this.pingT = klass.pingTime;
    for (const m of this.pingMarks) m.removeFromParent();
    this.pingMarks = [];
    const tex = this.textures[this.manifest.fx.glow];
    let n = 0;
    for (const item of this.pickups?.items || []) {
      if (item.taken) continue;
      const d = Math.hypot(item.x - this.player.x, item.z - this.player.z);
      if (d > klass.pingRadius) continue;
      const mat = new THREE.SpriteMaterial({
        map: tex, color: item.kind === 'card' ? 0xe2c56a : 0x9ad0ff, transparent: true, opacity: 0.85,
        depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const s = new THREE.Sprite(mat);
      s.position.set(item.x, 1.3, item.z);
      s.scale.set(0.45, 1.4, 1);
      this.scene.add(s);
      this.pingMarks.push(s);
      const cell = worldToCell(this.level, item.x, item.z);
      if (cell && this.visited) this.visited[cell.y * this.level.W + cell.x] = 1;
      n += 1;
    }
    this.ui.toast(n ? `Ping — ${n} nearby` : 'Ping — nothing close');
    this.audio.play('ability_scavenger_ping', { volume: 0.7 });
  }

  dropKit(klass) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf2f2ea, emissive: 0xff3030, emissiveIntensity: 0.45, roughness: 0.45 }),
    );
    mesh.position.set(this.player.x, 0.2, this.player.z);
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.04, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xffe8e8, emissive: 0xff2020, emissiveIntensity: 0.8 }),
    );
    cross.position.y = 0.1;
    mesh.add(cross);
    this.scene.add(mesh);
    this.kits.push({ x: this.player.x, z: this.player.z, mesh, heal: klass.kitHeal });
    this.ui.toast('Heal kit down');
    this.audio.play('ability_heal_kit', { volume: 0.7 });
  }

  dropFlare(klass) {
    const tex = this.textures[this.manifest.fx.glow].clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex, color: 0xff8830, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Sprite(mat);
    mesh.position.set(this.player.x, 0.45, this.player.z);
    mesh.scale.set(1.4, 1.4, 1);
    this.scene.add(mesh);
    this.flares.push({ x: this.player.x, z: this.player.z, t: klass.flareTime, mesh });
    this.ui.toast('Flare');
    this.audio.play('ability_flare', { volume: 0.75 });
  }

  tickClass(dt) {
    const p = this.player;
    if (p.abilityT > 0) p.abilityT = Math.max(0, p.abilityT - dt);
    this.tickFace(dt);
    this.gases = this.gases.filter((g) => {
      g.t -= dt;
      if (g.mesh?.material) g.mesh.material.opacity = Math.max(0, 0.45 * (g.t / g.life));
      if (g.t <= 0) {
        g.mesh?.removeFromParent();
        return false;
      }
      return true;
    });
    this.flares = this.flares.filter((f) => {
      f.t -= dt;
      if (f.t <= 0) {
        f.mesh?.removeFromParent();
        return false;
      }
      return true;
    });
    const flare = this.flares[0];
    if (flare && this.flareLight) {
      this.flareLight.position.set(flare.x, 0.6, flare.z);
      this.flareLight.intensity = 18 * (flare.t / 6);
    } else if (this.flareLight) this.flareLight.intensity = 0;
    for (const kit of this.kits) {
      const d = Math.hypot(kit.x - p.x, kit.z - p.z);
      if (d < 1.15) {
        p.health = Math.min(100, p.health + kit.heal);
        kit.mesh.removeFromParent();
        kit.gone = true;
        this.ui.toast(`Kit +${kit.heal}`);
        this.audio.play('pickup_health_almond_water', { volume: 0.6 });
      }
    }
    this.kits = this.kits.filter((k) => !k.gone);
    if (this.pingT > 0) {
      this.pingT -= dt;
      if (this.pingT <= 0) {
        for (const m of this.pingMarks) m.removeFromParent();
        this.pingMarks = [];
      }
    }
  }

  tickFace(dt) {
    const face = this.player?.face;
    if (!face) return;
    face.ouch = Math.max(0, face.ouch - dt);
    face.grin = Math.max(0, face.grin - dt);
    face.look = Math.max(0, face.look - dt);
  }

  noteDamage(from) {
    const p = this.player;
    if (!p.face) return;
    p.face.ouch = 0.32;
    p.face.look = 1.05;
    if (!from) {
      p.face.side = 0;
      return;
    }
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    const side = (from.x - p.x) * rx + (from.z - p.z) * rz;
    p.face.side = side >= 0 ? 1 : -1;
  }

  faceIndex() {
    const p = this.player;
    if (!p || p.health <= 0) return 18;
    if (p.face?.ouch > 0.12) return 15;
    if (p.face?.grin > 0) return 16;
    if (p.sanity <= 25) return 17;
    const stage = p.health > 80 ? 0 : p.health > 60 ? 1 : p.health > 40 ? 2 : p.health > 20 ? 3 : 4;
    let look = 1;
    if (p.face?.look > 0) look = p.face.side < 0 ? 0 : p.face.side > 0 ? 2 : 1;
    return stage * 3 + look;
  }

  renderFrame() {
    if (this.world?.update?.focus && this.player) {
      this.world.update.focus.x = this.player.x;
      this.world.update.focus.z = this.player.z;
    }
    this.post.render(this.scene, this.camera);
  }

  attachDebug() {
    const game = this;
    window.__GAME = {
      get state() { return game.state; },
      get seed() { return game.seed; },
      get player() { return game.player; },
      get kills() { return game.kills; },
      get enemies() {
        return game.enemies.map((e) => ({ type: e.type, x: e.x, z: e.z, dead: e.dead }));
      },
      teleport(x, z) {
        game.player.x = x;
        game.player.z = z;
      },
      giveAll() {
        const p = game.player;
        for (const id of GUNS) {
          p.unlocked[id] = true;
          p.mag[id] = WEAPONS[id].mag;
        }
        p.bullets = 180;
        p.shells = 36;
        p.health = 100;
        p.armor = 100;
        p.sanity = 100;
        p.battery = 100;
        p.cards = game.level.spec.cards;
        p.cardHave = [true, true, true];
      },
      hurt(n = 30) { game.hurt(n, 10); },
      killAll() {
        for (const e of game.enemies) {
          damageEnemy(e, 9999, game.audio, () => { game.kills += 1; });
        }
      },
      win() {
        const p = game.player;
        p.cards = game.level.spec.cards;
        for (let i = 0; i < p.cards; i++) p.cardHave[i] = true;
        game.beginWin();
      },
      god(v = true) { game.god = v; },
      pose(id = 'pistol', anim = 'idle', time = 0) {
        const p = game.player;
        p.weapon = id;
        p.unlocked[id] = true;
        game.ui.setHint('');
        game.gun.reloading = false;
        game.gun.recoil = 0;
        game.gun.flash = anim === 'fire' ? 0.05 : 0;
        game.muzzleLight.intensity = anim === 'fire' ? 11 : 0;
        game.rig.hold(id, anim, time);
        game.syncView(0.016, false, false, false);
      },
    };
  }
}
