import * as THREE from 'three';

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

/**
 * Doom-style viewmodel. The sprite's bottom tucks behind the status bar and
 * the gun fills about a third of the screen above it, under the crosshair.
 * Size comes from the viewport and the bar, so it holds at 1080p, ultrawide,
 * and short windows. Frames come from the manifest.
 */
export function createViewRig(camera, manifest, textures, frameFactory) {
  const view = new THREE.Group();
  camera.add(view);
  const models = {};

  for (const [id, def] of Object.entries(manifest.weapons)) {
    const frames = frameFactory(def, textures[def.sheet]);
    warmView(frames.mat);
    const aspect = def.frameWidth / def.frameHeight;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(aspect, 1), frames.mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    frames.set('idle', true);
    const root = new THREE.Group();
    root.add(mesh);
    root.visible = false;
    view.add(root);
    models[id] = { root, mesh, frames, aspect };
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

  return {
    view,
    models,
    muzzle,
    fire(id) {
      models[id]?.frames.set('fire', true);
    },
    reload(id) {
      const frames = models[id]?.frames;
      if (frames?.def.animations.reload) frames.set('reload', true);
    },
    raise() {
      anim.raise = 0;
    },
    idle(id) {
      models[id]?.frames.set('idle', true);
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
      const want = (phone ? 0.4 : 0.36) * 2;
      const span = Math.max(0.2, Math.min(want, topCap - bottomNdc));
      const H = span * halfH;
      const y = bottomNdc * halfH + H * 0.5;
      anim.raise = Math.min(1, anim.raise + dt * 6);
      const drop = (1 - anim.raise) * H * 0.85;
      const reloadDip = ctx.reloading ? Math.sin(Math.min(1, ctx.reloadT / Math.max(0.05, ctx.reloadDur)) * Math.PI) * H * 0.12 : 0;
      const bob = Math.sin(ctx.bob) * H * (ctx.sprint && ctx.moving ? 0.035 : ctx.moving ? 0.022 : 0.008);
      const side = Math.cos(ctx.bob * 0.5) * H * (ctx.moving ? 0.04 : 0.01);
      const x = halfW * 0.045;
      model.root.position.set(
        x + side + ctx.swayX * 0.2,
        y + bob + ctx.swayY * 0.12 - drop - reloadDip + ctx.recoil * H * 0.15,
        -dist - ctx.recoil * 0.35,
      );
      model.root.scale.set(H, H, 1);
      model.root.rotation.set(-ctx.recoil * 0.8, 0, Math.sin(ctx.bob * 0.5) * 0.01);
      if (!ctx.reloading && model.frames.anim.name !== 'fire' && model.frames.anim.name !== 'raise') {
        if (model.frames.anim.name !== 'idle') model.frames.set('idle');
      }
      model.frames.update(dt, 0);

      const flash = ctx.flash > 0 && !w.melee;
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
