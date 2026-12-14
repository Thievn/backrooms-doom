import * as THREE from 'three';

function prep(texture) {
  const tex = texture.clone();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function material(tex) {
  return new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.04,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function plane(tex, width, height, order) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material(tex));
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

export function createViewRig(camera, manifest, textures, frameFactory) {
  const view = new THREE.Group();
  camera.add(view);
  const models = {};

  for (const [id, def] of Object.entries(manifest.weapons)) {
    const pose = new THREE.Group();
    const root = new THREE.Group();
    root.add(pose);
    root.visible = false;
    const useSheet = def.viewSheet || def.sheet;
    const fw = def.viewSheet ? (def.viewFrameWidth || def.frameWidth) : def.frameWidth;
    const fh = def.viewSheet ? (def.viewFrameHeight || def.frameHeight) : def.frameHeight;
    const aspect = fw / fh;
    let frames = null;
    let body;
    if (def.viewSheet) {
      body = plane(prep(textures[def.viewSheet]), aspect, 1, 20);
    } else {
      frames = frameFactory(def, textures[def.sheet]);
      body = new THREE.Mesh(new THREE.PlaneGeometry(aspect, 1), frames.mat);
      body.frustumCulled = false;
      body.renderOrder = 20;
      frames.set('idle', true);
    }
    pose.add(body);
    const parts = {};
    let order = 21;
    for (const [name, spec] of Object.entries(def.parts || {})) {
      const tex = prep(textures[spec.sheet]);
      let mesh;
      if (spec.w && spec.h) {
        mesh = plane(tex, spec.w, spec.h, order);
        mesh.position.set(spec.x || 0, spec.y || 0, spec.z || 0.02);
      } else {
        mesh = plane(tex, aspect, 1, order);
        mesh.position.z = 0.004 * (order - 20);
      }
      pose.add(mesh);
      parts[name] = {
        mesh,
        rest: mesh.position.clone(),
        kick: spec.kick || [0, 0, 0],
      };
      order += 1;
    }
    view.add(root);
    models[id] = { root, pose, body, frames, parts, aspect };
  }

  const mtex = prep(textures[manifest.fx.muzzle]);
  const muzzle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.55),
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

  const anim = { slide: 0, pump: 0, bolt: 0, raise: 1, pumping: false, bolting: false };

  function active() {
    return models[anim.id];
  }

  return {
    view,
    models,
    muzzle,
    fire(id) {
      anim.id = id;
      const model = models[id];
      if (!model) return;
      if (model.parts.slide) anim.slide = 1;
      if (model.parts.pump) {
        anim.pump = 0;
        anim.pumping = true;
      }
      if (model.parts.bolt) {
        anim.bolt = 0;
        anim.bolting = true;
      }
      model.frames?.set('fire', true);
    },
    reload(id) {
      models[id]?.frames?.set('reload', true);
    },
    raise() {
      anim.raise = 0;
    },
    idle(id) {
      models[id]?.frames?.set('idle', true);
    },
    update(dt, ctx) {
      const id = ctx.id;
      anim.id = id;
      const model = models[id];
      if (!model) return;
      for (const key of Object.keys(models)) models[key].root.visible = key === id;
      const w = ctx.weapon;
      const H = w.view.height;
      const dist = w.view.dist || 0.58;
      const fov = (ctx.fov * Math.PI) / 180;
      const halfH = Math.tan(fov / 2) * dist;
      const halfW = halfH * Math.max(0.8, ctx.aspect);
      const past = H * 0.22;
      const centerY = -halfH - past + H * 0.5;
      const side = Math.min(halfW * 0.2, 0.46) * (w.view.side ?? 1);
      anim.raise = Math.min(1, anim.raise + dt * 5.5);
      const raiseDrop = (1 - anim.raise) * (halfH + H);
      const bobAmp = ctx.sprint && ctx.moving ? 0.05 : ctx.moving ? 0.026 : 0.007;
      const reloadP = ctx.reloading ? Math.min(1, ctx.reloadT / Math.max(0.05, ctx.reloadDur)) : 0;
      const dip = ctx.reloading ? Math.sin(reloadP * Math.PI) * H * 0.22 : 0;
      const aimPull = ctx.aim ? 0.45 : 1;
      model.root.position.set(
        side * aimPull + ctx.swayX + Math.cos(ctx.bob * 0.5) * (ctx.moving ? 0.028 : 0.008),
        centerY + Math.sin(ctx.bob) * bobAmp + ctx.swayY - dip - raiseDrop,
        -dist - ctx.recoil * 0.55,
      );
      model.root.scale.set(H, H, 1);
      const tilt = w.view.tilt ?? 0.2;
      const yaw = w.view.yaw ?? -0.38;
      model.pose.rotation.set(
        tilt - ctx.recoil * 2.4 - (ctx.reloading ? 0.18 * Math.sin(reloadP * Math.PI) : 0),
        yaw * aimPull,
        -0.06 + Math.sin(ctx.bob * 0.45) * (ctx.moving ? 0.04 : 0.012),
      );

      const empty = !w.melee && (ctx.mag || 0) <= 0 && !ctx.reloading;
      if (model.parts.slide) {
        if (!empty) anim.slide = Math.max(0, anim.slide - dt * 9);
        else anim.slide = 1;
        const k = model.parts.slide.kick;
        const rest = model.parts.slide.rest;
        model.parts.slide.mesh.position.set(
          rest.x + k[0] * anim.slide,
          rest.y + k[1] * anim.slide,
          rest.z + (k[2] || 0) * anim.slide,
        );
      }
      if (model.parts.pump) {
        let s = 0;
        if (anim.pumping) {
          anim.pump += dt / 0.36;
          if (anim.pump >= 1) {
            anim.pump = 0;
            anim.pumping = false;
          } else s = Math.sin(anim.pump * Math.PI);
        }
        const k = model.parts.pump.kick;
        const rest = model.parts.pump.rest;
        model.parts.pump.mesh.position.set(rest.x + k[0] * s, rest.y + k[1] * s, rest.z + (k[2] || 0) * s);
      }
      if (model.parts.bolt) {
        let s = 0;
        if (anim.bolting) {
          anim.bolt += dt / 0.16;
          if (anim.bolt >= 1) {
            anim.bolt = 0;
            anim.bolting = false;
          } else s = Math.sin(anim.bolt * Math.PI);
        }
        const k = model.parts.bolt.kick;
        const rest = model.parts.bolt.rest;
        model.parts.bolt.mesh.position.set(rest.x + k[0] * s, rest.y + k[1] * s, rest.z + (k[2] || 0) * s);
      }
      if (model.parts.mag) {
        const out = ctx.reloading ? (reloadP < 0.48 ? reloadP / 0.48 : Math.max(0, 1 - (reloadP - 0.48) / 0.52)) : 0;
        const k = model.parts.mag.kick;
        const rest = model.parts.mag.rest;
        model.parts.mag.mesh.position.set(rest.x + k[0] * out, rest.y + k[1] * out, rest.z + (k[2] || 0) * out);
      }

      if (model.frames && !ctx.reloading && model.frames.anim.name !== 'fire') {
        if (ctx.aim && model.frames.def.animations.aim) model.frames.set('aim');
        else if (model.frames.anim.name === 'aim') model.frames.set('idle', true);
      }
      model.frames?.update(dt, 0);

      const flash = ctx.flash > 0 && id !== 'shotgun';
      muzzle.visible = flash;
      if (flash) {
        muzzle.position.set(model.root.position.x - 0.02, model.root.position.y + H * 0.22, model.root.position.z - 0.12);
        muzzle.material.opacity = Math.min(1, ctx.flash / 0.04);
      }
      view.visible = ctx.visible !== false;
    },
  };
}
