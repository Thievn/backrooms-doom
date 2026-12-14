import * as THREE from 'three';

export class FramePlayer {
  constructor(def, texture, { soft = false } = {}) {
    this.def = def;
    this.tex = texture.clone();
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.wrapS = THREE.ClampToEdgeWrapping;
    this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    const nearest = def.filter !== 'linear';
    const filter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    this.tex.magFilter = filter;
    this.tex.minFilter = filter;
    this.cols = def.columns;
    this.rows = Math.max(1, Math.round(texture.image.height / def.frameHeight));
    this.tex.repeat.set(1 / this.cols, 1 / this.rows);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      alphaTest: soft ? 0.04 : 0.45,
      depthWrite: !soft,
      depthTest: !soft,
      fog: !soft,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.anim = { name: '', frame: 0, time: 0, finished: false, flip: false, loop: true };
    this._spec = { list: [0], fps: 1, loop: true, flip: false };
  }

  set(name, force = false) {
    if (!this.def.animations[name]) name = 'idle';
    if (!force && this.anim.name === name && !this.anim.finished) return;
    this.anim.name = name;
    this.anim.frame = 0;
    this.anim.time = 0;
    this.anim.finished = false;
    this._applyDir(0);
  }

  _specFor(dir) {
    const a = this.def.animations[this.anim.name] || this.def.animations.idle;
    if (a.perDirection) {
      const d = ((dir % 8) + 8) % 8;
      return {
        list: a.perDirection[d] || a.perDirection[0],
        fps: a.fps || 8,
        loop: !!a.loop,
        flip: !!(a.flipDirection && a.flipDirection[d]),
        next: a.next || null,
      };
    }
    return { list: a.frames || [0], fps: a.fps || 8, loop: !!a.loop, flip: false, next: a.next || null };
  }

  _apply(index) {
    const col = index % this.cols;
    const row = Math.floor(index / this.cols);
    this.tex.offset.set(col / this.cols, 1 - (row + 1) / this.rows);
  }

  _applyDir(dir) {
    this._spec = this._specFor(dir);
    this.anim.flip = this._spec.flip;
    const list = this._spec.list;
    const index = list[Math.min(this.anim.frame, list.length - 1)] ?? 0;
    this._apply(index);
  }

  update(dt, dir = 0) {
    this._spec = this._specFor(dir);
    this.anim.flip = this._spec.flip;
    const list = this._spec.list;
    if (!list.length) return;
    if (list.length > 1 && !this.anim.finished) {
      this.anim.time += dt;
      const step = 1 / this._spec.fps;
      while (this.anim.time >= step) {
        this.anim.time -= step;
        if (this.anim.frame < list.length - 1) this.anim.frame++;
        else if (this._spec.loop) this.anim.frame = 0;
        else {
          this.anim.finished = true;
          if (this._spec.next) {
            this.set(this._spec.next, true);
            return;
          }
          break;
        }
      }
    }
    this._apply(list[Math.min(this.anim.frame, list.length - 1)] ?? 0);
  }
}

export function facingIndex(yaw, camX, camZ, ex, ez) {
  const ang = Math.atan2(camX - ex, camZ - ez);
  let rel = ang - yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  let idx = Math.round(rel / (Math.PI / 4));
  idx = ((idx % 8) + 8) % 8;
  return idx;
}

export function makeBillboard(def, texture) {
  const frames = new FramePlayer(def, texture, { soft: false });
  const aspect = def.frameWidth / def.frameHeight;
  const h = def.worldHeight || 1.8;
  const geo = new THREE.PlaneGeometry(h * aspect, h);
  const mesh = new THREE.Mesh(geo, frames.mat);
  mesh.frustumCulled = false;
  frames.set('idle', true);
  return { frames, mesh, height: h, width: h * aspect };
}
