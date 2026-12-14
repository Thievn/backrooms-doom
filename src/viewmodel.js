import * as THREE from 'three';
import { CutoutPlayer } from './rig.js';

function warmView(mat) {
  mat.toneMapped = false;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        vec3 hall = vec3(1.18, 0.92, 0.5);
        vec3 lifted = diffuseColor.rgb * hall * 2.1 + hall * 0.18;
        diffuseColor.rgb = min(lifted, vec3(1.05));
      }`,
    );
  };
  mat.customProgramCacheKey = () => 'hall-view';
}

function sheetPlayer(frames) {
  return {
    rigged: false,
    mat: frames.mat,
    has: (name) => !!frames.def.animations?.[name],
    get name() { return frames.anim.name; },
    set: (name, force) => frames.set(name, force),
    seek: (name) => frames.set(name, true),
    update: (dt) => frames.update(dt, 0),
  };
}

/**
 * Doom-style viewmodel. Rigged guns are composited from cutout layers.
 * The muzzle point in rig.json sits just under the crosshair and the
 * canvas bottom tucks behind the status bar. Guns without a rig keep
 * the manifest sheet.
 */
export function createViewRig(camera, manifest, textures, frameFactory, rigs = {}) {
  const view = new THREE.Group();
  camera.add(view);
  const models = {};

  for (const [id, def] of Object.entries(manifest.weapons)) {
    const pack = rigs[id];
    let player = null;
    if (pack?.rig && pack.images && Object.keys(pack.images).length) {
      try {
        player = new CutoutPlayer(pack.rig, pack.images);
      } catch (err) {
        console.warn(`rig failed for ${id}`, err);
        player = null;
      }
    }
    if (!player) player = sheetPlayer(frameFactory(def, textures[def.sheet]));
    if (!player.rigged) warmView(player.mat);
    const aspect = (player.canvasW || def.frameWidth) / (player.canvasH || def.frameHeight);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(aspect, 1), player.mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    player.set('idle', true);
    const root = new THREE.Group();
    root.add(mesh);
    root.visible = false;
    view.add(root);
    models[id] = {
      root,
      mesh,
      player,
      aspect,
      rigged: !!player.rigged,
      crosshair: player.crosshair || null,
      canvasH: player.canvasH || def.frameHeight,
    };
  }

  const mtex = textures[manifest.fx.muzzle].clone();
  mtex.colorSpace = THREE.SRGBColorSpace;
  mtex.magFilter = THREE.LinearFilter;
  mtex.minFilter = THREE.LinearFilter;
  const muzzle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.22),
    new THREE.MeshBasicMaterial({
      map: mtex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  muzzle.visible = false;
  muzzle.renderOrder = 30;
  muzzle.frustumCulled = false;
  view.add(muzzle);

  const anim = { raise: 1 };
  let hold = null;

  function play(id, name) {
    hold = null;
    const model = models[id];
    if (!model) return;
    if (name !== 'idle' && !model.player.has(name)) name = 'idle';
    model.player.set(name, true);
  }

  return {
    view,
    models,
    muzzle,
    hasRig(id) {
      return !!models[id]?.rigged;
    },
    hasAnim(id, name) {
      return !!models[id]?.player.has(name);
    },
    fire(id) { play(id, 'fire'); },
    reload(id) { play(id, 'reload'); },
    pump(id) { play(id, 'pump'); },
    raise(id) {
      anim.raise = 0;
      if (id && models[id]?.rigged && models[id].player.has('raise')) play(id, 'raise');
    },
    idle(id) { play(id, 'idle'); },
    hold(id, name, time) {
      hold = { id, name, time };
      models[id]?.player.seek(name, time);
    },
    update(dt, ctx) {
      const id = ctx.id;
      const model = models[id];
      if (!model) return;
      for (const key of Object.keys(models)) models[key].root.visible = key === id;
      const w = ctx.weapon;
      const fov = (ctx.fov * Math.PI) / 180;
      const dist = 0.72;
      const halfH = Math.tan(fov / 2) * dist;
      const halfW = halfH * Math.max(0.75, ctx.aspect);
      const screenH = Math.max(1, ctx.screenH || 720);
      const phone = document.body.classList.contains('touch') && screenH <= 520;
      const barPx = Math.max(phone ? 32 : 72, ctx.barPx || (phone ? 56 : 128));
      const tuck = Math.min(phone ? 12 : 28, screenH * 0.02);
      const bottomScreen = Math.min(screenH - 8, screenH - barPx + tuck);
      const bottomNdc = 1 - 2 * (bottomScreen / screenH);
      const topCap = phone ? -0.08 : -0.07;
      const muzzleUp = model.crosshair
        ? (model.canvasH - model.crosshair.y) / model.canvasH
        : 0.86;
      const aim = topCap - 0.06;
      const span = Math.max(0.2, (aim - bottomNdc) / Math.max(0.4, muzzleUp));
      const H = span * halfH;
      const y = bottomNdc * halfH + H * 0.5;
      const rigged = model.rigged;
      anim.raise = Math.min(1, anim.raise + dt * 6);
      const drop = rigged ? 0 : (1 - anim.raise) * H * 0.85;
      const reloadDip = !rigged && ctx.reloading
        ? Math.sin(Math.min(1, ctx.reloadT / Math.max(0.05, ctx.reloadDur)) * Math.PI) * H * 0.12
        : 0;
      const bob = Math.sin(ctx.bob) * H * (ctx.sprint && ctx.moving ? 0.028 : ctx.moving ? 0.016 : 0.006);
      const side = Math.cos(ctx.bob * 0.5) * H * (ctx.moving ? 0.03 : 0.008);
      const kick = rigged ? 0 : ctx.recoil;
      const x = rigged ? 0 : halfW * 0.045;
      model.root.position.set(
        x + side + ctx.swayX * 0.2,
        y + bob + ctx.swayY * 0.12 - drop - reloadDip + kick * H * 0.15,
        -dist - kick * 0.35,
      );
      model.root.scale.set(H, H, 1);
      model.root.rotation.set(rigged ? 0 : -kick * 0.8, 0, Math.sin(ctx.bob * 0.5) * 0.008);
      if (hold && hold.id === id) model.player.seek(hold.name, hold.time);
      else model.player.update(dt, ctx.onEvent);
      if (!rigged && !ctx.reloading && model.player.name !== 'fire' && model.player.name !== 'raise' && model.player.name !== 'pump') {
        if (model.player.name && model.player.name !== 'idle') model.player.set('idle');
      }

      const flash = ctx.flash > 0 && !w.melee && !rigged;
      muzzle.visible = flash;
      if (flash) {
        muzzle.position.set(x * 0.2, y + H * 0.42, -dist - 0.04);
        muzzle.scale.set(H * 0.9, H * 0.9, 1);
        muzzle.material.opacity = Math.min(0.85, ctx.flash / 0.05);
      }
      view.visible = ctx.visible !== false;
    },
  };
}
