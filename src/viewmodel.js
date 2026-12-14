import * as THREE from 'three';

/**
 * Classic boomer-shooter viewmodel: one sprite sheet, facing the camera,
 * sitting low so the barrel aims up at the crosshair without covering it.
 * Frames come from the manifest. There are no separate part meshes.
 */
export function createViewRig(camera, manifest, textures, frameFactory) {
  const view = new THREE.Group();
  camera.add(view);
  const models = {};

  for (const [id, def] of Object.entries(manifest.weapons)) {
    const frames = frameFactory(def, textures[def.sheet]);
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
      const dist = w.view.dist || 0.62;
      const halfH = Math.tan(fov / 2) * dist;
      const halfW = halfH * Math.max(0.75, ctx.aspect);
      const topLimit = -halfH * 0.14;
      const bottomLimit = -halfH * 0.56;
      const H = Math.min(w.view.height || 0.32, (topLimit - bottomLimit) * 0.96);
      const y = (topLimit + bottomLimit) / 2;
      anim.raise = Math.min(1, anim.raise + dt * 6);
      const drop = (1 - anim.raise) * H;
      const reloadDip = ctx.reloading ? Math.sin(Math.min(1, ctx.reloadT / Math.max(0.05, ctx.reloadDur)) * Math.PI) * H * 0.22 : 0;
      const bob = Math.sin(ctx.bob) * (ctx.sprint && ctx.moving ? 0.012 : ctx.moving ? 0.007 : 0.003);
      const side = Math.cos(ctx.bob * 0.5) * (ctx.moving ? 0.01 : 0.002);
      const x = halfW * (w.view.side ?? 0.06);
      model.root.position.set(
        x + side + ctx.swayX * 0.25,
        y + bob + ctx.swayY * 0.15 - drop - reloadDip + ctx.recoil * 0.25,
        -dist - ctx.recoil * 0.45,
      );
      model.root.scale.set(H, H, 1);
      model.root.rotation.set(-ctx.recoil * 1.4, 0, Math.sin(ctx.bob * 0.5) * 0.012);
      if (!ctx.reloading && model.frames.anim.name !== 'fire' && model.frames.anim.name !== 'raise') {
        if (model.frames.anim.name !== 'idle') model.frames.set('idle');
      }
      model.frames.update(dt, 0);

      const flash = ctx.flash > 0 && !w.melee;
      muzzle.visible = flash;
      if (flash) {
        muzzle.position.set(x * 0.15, y + H * 0.28, -dist - 0.05);
        muzzle.material.opacity = Math.min(0.85, ctx.flash / 0.05);
      }
      view.visible = ctx.visible !== false;
    },
  };
}
