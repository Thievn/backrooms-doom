import * as THREE from 'three';
import '@fontsource/special-elite/400.css';
import '@fontsource/share-tech-mono/400.css';
import './style.css';
import { loadAll, attachMusic } from './assets.js';
import { AudioBus } from './audio.js';
import { Input } from './input.js';
import { createPost } from './post.js';
import { createUI } from './ui.js';
import { Game } from './game.js';
import { loadSettings, saveSettings, touchEnabled } from './settings.js';
import { bindTouch } from './touch.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  alpha: false,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x070604, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(82, 1, 0.08, 90);
const post = createPost(renderer);
const audio = new AudioBus();
const input = new Input(canvas);
const ui = createUI();
const settings = loadSettings();

const params = new URLSearchParams(location.search);
let game;

function readSettings() {
  settings.sensitivity = Number(document.getElementById('sens').value);
  settings.invertY = document.getElementById('invert').checked;
  settings.fov = Number(document.getElementById('fov').value);
  settings.volume = Number(document.getElementById('vol').value);
  settings.sfx = Number(document.getElementById('sfx').value);
  settings.ambience = Number(document.getElementById('ambience').value);
  settings.music = Number(document.getElementById('music').value);
  settings.touchLook = Number(document.getElementById('touch-look').value);
  saveSettings(settings);
  paintTouch();
  game?.applySettings(settings);
}

function paintSettings() {
  document.getElementById('sens').value = String(settings.sensitivity);
  document.getElementById('invert').checked = !!settings.invertY;
  document.getElementById('fov').value = String(settings.fov);
  document.getElementById('vol').value = String(settings.volume);
  document.getElementById('sfx').value = String(settings.sfx);
  document.getElementById('ambience').value = String(settings.ambience ?? 0.75);
  document.getElementById('music').value = String(settings.music ?? 0.7);
  document.getElementById('touch-look').value = String(settings.touchLook ?? 1.2);
  for (const button of document.querySelectorAll('#touch-mode button')) {
    button.classList.toggle('on', button.dataset.touch === (settings.touch || 'auto'));
  }
  for (const button of document.querySelectorAll('#gfx button')) {
    button.classList.toggle('on', button.dataset.q === settings.quality);
  }
}

function bind() {
  const click = () => {
    audio.resume();
    audio.play('ui_click', { volume: 0.4 });
  };
  const toggleFullscreen = () => {
    const root = document.documentElement;
    if (!document.fullscreenElement) root.requestFullscreen?.();
    else document.exitFullscreen?.();
  };
  const paintFullscreen = () => {
    const on = !!document.fullscreenElement;
    for (const id of ['btn-full-title', 'btn-full-pause', 'btn-full-settings']) {
      const button = document.getElementById(id);
      if (button) button.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
    }
  };
  for (const id of ['btn-full-title', 'btn-full-pause', 'btn-full-settings']) {
    ui.on(id, () => {
      click();
      toggleFullscreen();
    });
  }
  document.addEventListener('fullscreenchange', () => {
    paintFullscreen();
    game?.resize();
    if (game && !input.touchOn && (game.state === 'playing' || game.state === 'lobby')) {
      setTimeout(() => game.input.lock(), 60);
    }
  });
  window.addEventListener('keydown', (e) => {
    const chord = (e.code === 'Enter' && e.altKey) || (e.code === 'Backslash' && !e.repeat);
    if (!chord) return;
    e.preventDefault();
    toggleFullscreen();
  });
  async function goFullscreenLandscape() {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    try { await req?.call(el); } catch { /* iOS Safari has no element fullscreen */ }
    try { await screen.orientation?.lock?.('landscape'); } catch { /* lock is unsupported on iOS */ }
  }
  ui.on('btn-enter', () => {
    click();
    if (input.touchOn) goFullscreenLandscape();
    game.enterLobby();
  });
  ui.on('btn-settings', () => {
    click();
    game.settingsReturn = 'title';
    ui.show('settings');
  });
  ui.on('btn-settings-pause', () => {
    click();
    game.settingsReturn = 'pause';
    ui.show('settings');
  });
  ui.on('btn-settings-back', () => {
    click();
    ui.show(game.settingsReturn || 'title');
  });
  ui.on('btn-credits', () => { click(); ui.show('credits'); });
  ui.on('btn-credits-back', () => { click(); ui.show('title'); });
  ui.on('btn-resume', () => { click(); game.resume(); });
  ui.on('btn-quit', () => { click(); game.showTitle(); });
  ui.on('btn-again', () => { click(); game.enterLobby(); });
  ui.on('btn-descend', () => { click(); game.descend(); });
  ui.on('btn-surface', () => { click(); game.showTitle(); });
  ui.on('btn-title', () => { click(); game.showTitle(); });
  for (const id of ['sens', 'fov', 'vol', 'sfx', 'ambience', 'music', 'touch-look']) {
    document.getElementById(id).addEventListener('input', readSettings);
  }
  document.getElementById('invert').addEventListener('change', readSettings);
  for (const button of document.querySelectorAll('#gfx button')) {
    button.addEventListener('click', () => {
      settings.quality = button.dataset.q;
      for (const other of document.querySelectorAll('#gfx button')) {
        other.classList.toggle('on', other === button);
      }
      saveSettings(settings);
      game.applySettings(settings);
      audio.play('ui_click', { volume: 0.3 });
    });
  }
  for (const button of document.querySelectorAll('#touch-mode button')) {
    button.addEventListener('click', () => {
      settings.touch = button.dataset.touch;
      for (const other of document.querySelectorAll('#touch-mode button')) {
        other.classList.toggle('on', other === button);
      }
      saveSettings(settings);
      paintTouch();
      audio.play('ui_click', { volume: 0.3 });
    });
  }
  canvas.addEventListener('click', () => {
    if (input.touchOn) return;
    if (game?.state === 'playing' && !input.locked) input.lock();
  });
  bindTouch({ input, settings });
  paintTouch();
  window.addEventListener('pointerdown', () => { audio.resume(); }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.musicPlayer?.hold();
    else audio.resume().then(() => { if (game?.state !== 'paused') audio.musicPlayer?.releaseHold(); });
  });
}

function paintTouch() {
  const on = touchEnabled(settings);
  input.setTouch(on);
  document.body.classList.toggle('touch', on);
  const layer = document.getElementById('touch');
  if (layer) layer.hidden = !on;
  const enter = document.getElementById('btn-enter');
  if (enter) enter.textContent = on ? 'Tap to start' : 'Enter the halls';
  game?.applySettings(settings);
}

async function boot() {
  ui.setLoad(0.02, 'opening the manifest');
  const manifestRes = await fetch(`${import.meta.env.BASE_URL}assets/manifest.json`);
  if (!manifestRes.ok) throw new Error('manifest missing');
  const manifest = await manifestRes.json();
  const { textures, buffers, loops, music, rigs } = await loadAll(manifest, audio.ctx, (p, label) => {
    ui.setLoad(0.08 + p * 0.9, label.split('/').pop());
  });
  for (const tex of Object.values(textures)) {
    if (tex.image) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
  }
  audio.setBuffers(buffers, loops);
  attachMusic(audio, music);
  window.__levelZero = {
    forceMusic(id) { audio.musicPlayer?.force(id); },
    get music() { return audio.musicPlayer?.debugState() ?? null; },
  };
  document.querySelectorAll('button').forEach((button) => {
    button.addEventListener('mouseenter', () => audio.play('ui_hover', { volume: 0.2 }));
  });
  game = new Game({ renderer, scene, camera, post, audio, input, ui, manifest, textures, rigs });
  game.applySettings(settings);
  game.bootTitle();
  if (params.has('debug') || import.meta.env.DEV) game.attachDebug();
  ui.hideLoader();
  paintSettings();
  if (params.has('lobby')) game.enterLobby();
  else if (params.has('autostart')) {
    const seed = params.has('seed') ? Number(params.get('seed')) : 7;
    game.start(seed, 0, null);
  }
  const loop = (t) => {
    try {
      game.frame(t);
    } catch (err) {
      console.error(err);
      window.__FRAME_ERROR = String(err && err.stack || err);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bind();
window.addEventListener('resize', () => game?.resize());
boot().catch((err) => {
  console.error(err);
  const label = document.getElementById('load-label');
  if (label) label.textContent = `Failed to load: ${err.message || err}`;
});
