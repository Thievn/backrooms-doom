import * as THREE from 'three';

function ease(u, kind) {
  const t = Math.max(0, Math.min(1, u));
  if (kind === 'out') return 1 - (1 - t) * (1 - t);
  if (kind === 'in') return t * t;
  return t;
}

function hold(keys, time, field, fallback) {
  let value = fallback;
  if (!keys) return value;
  for (const key of keys) {
    if (key.t > time) break;
    if (key[field] !== undefined) value = key[field];
  }
  return value;
}

/** Pixel offset of one track at `time`. `ease` on a key applies to the segment that arrives there. */
export function sampleTrack(keys, time) {
  if (!keys?.length) return { x: 0, y: 0 };
  const first = keys[0];
  if (time <= first.t) return { x: first.x || 0, y: first.y || 0 };
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    const a = keys[i - 1];
    if (time > b.t) continue;
    const span = Math.max(0.0001, b.t - a.t);
    const u = ease((time - a.t) / span, b.ease);
    const ax = a.x || 0;
    const ay = a.y || 0;
    const bx = b.x ?? ax;
    const by = b.y ?? ay;
    return { x: ax + (bx - ax) * u, y: ay + (by - ay) * u };
  }
  const last = keys[keys.length - 1];
  return { x: last.x || 0, y: last.y || 0 };
}

export function samplePose(rig, animName, time) {
  const anim = rig.animations?.[animName] || rig.animations?.idle;
  const root = sampleTrack(anim?.tracks?.root, time);
  const layers = [...(rig.layers || [])].sort((a, b) => a.z - b.z);
  return layers.map((layer) => {
    const keys = anim?.tracks?.[layer.name];
    const local = sampleTrack(keys, time);
    return {
      name: layer.name,
      x: Math.round(local.x + root.x),
      y: Math.round(local.y + root.y),
      visible: hold(keys, time, 'visible', layer.visible !== false),
    };
  });
}

/**
 * Composites a rig.json cutout onto one nearest-neighbor canvas.
 * If the caller has no images, it never draws and the viewmodel uses the baked sheet.
 */
export class CutoutPlayer {
  constructor(rig, images) {
    this.rig = rig;
    this.images = images;
    this.rigged = true;
    const w = rig.canvas?.width || 256;
    const h = rig.canvas?.height || 192;
    this.canvasW = w;
    this.canvasH = h;
    this.crosshair = rig.crosshair || { x: w / 2, y: h * 0.16 };
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      alphaTest: 0.45,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.name = '';
    this.time = 0;
    this.finished = false;
    this.fresh = true;
    this.draw('idle', 0);
  }

  has(name) {
    return !!this.rig.animations?.[name];
  }

  set(name, force = false) {
    if (!this.has(name)) name = 'idle';
    if (!force && this.name === name && !this.finished) return;
    this.name = name;
    this.time = 0;
    this.finished = false;
    this.fresh = true;
    this.draw(name, 0);
  }

  seek(name, time) {
    if (!this.has(name)) name = 'idle';
    this.name = name;
    this.time = time;
    this.finished = false;
    this.fresh = false;
    this.draw(name, time);
  }

  spec() {
    return this.rig.animations?.[this.name] || this.rig.animations?.idle;
  }

  emit(from, to, onEvent) {
    const events = this.spec()?.events || [];
    for (const ev of events) {
      if (ev.t > from && ev.t <= to) onEvent?.(ev.name);
    }
  }

  update(dt, onEvent) {
    const spec = this.spec();
    const duration = Math.max(0.05, spec?.duration || 0.2);
    const from = this.fresh ? -0.0001 : this.time;
    this.fresh = false;
    if (!this.finished) {
      this.time += dt;
      if (this.time >= duration) {
        if (spec?.loop) {
          this.emit(from, duration, onEvent);
          this.time %= duration;
          this.emit(-0.0001, this.time, onEvent);
        } else if (spec?.next && this.has(spec.next)) {
          this.emit(from, duration, onEvent);
          this.set(spec.next, true);
          this.fresh = true;
          this.update(0, onEvent);
          return;
        } else {
          this.time = duration;
          this.finished = true;
          this.emit(from, this.time, onEvent);
        }
      } else {
        this.emit(from, this.time, onEvent);
      }
    }
    this.draw(this.name, this.time);
  }

  draw(name, time) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvasW, this.canvasH);
    ctx.imageSmoothingEnabled = false;
    for (const layer of samplePose(this.rig, name, time)) {
      if (!layer.visible) continue;
      const img = this.images[layer.name];
      if (!img) continue;
      ctx.drawImage(img, layer.x, layer.y);
    }
    this.tex.needsUpdate = true;
  }
}
