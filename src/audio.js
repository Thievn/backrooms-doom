export class AudioBus {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.ambient = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.ambient.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.buffers = new Map();
    this.loopFlags = new Map();
    this.voices = 0;
    this.master.gain.value = 0.85;
    this.sfx.gain.value = 1;
    this.ambient.gain.value = 0.75;
    this.music.gain.value = 0.7;
    this.bedBase = 0.55;
    this.bedDuck = false;
    this.bedName = null;
    this.bed = null;
    this.heart = null;
    this.heartGain = null;
    this.draft = null;
    this.draftGain = null;
    this.draftPanner = null;
  }

  setBuffers(buffers, loops = {}) {
    this.buffers = new Map(Object.entries(buffers).filter(([, buf]) => buf));
    this.loopFlags = new Map(Object.entries(loops));
  }

  resume() {
    if (this.ctx.state !== 'running') return this.ctx.resume();
    return Promise.resolve();
  }

  setVolumes(master, sfx, ambience = 0.75, music = null) {
    this.master.gain.value = master;
    this.sfx.gain.value = sfx;
    this.ambient.gain.value = ambience;
    if (music != null) this.music.gain.value = music;
  }

  setBedDuck(on) {
    this.bedDuck = !!on;
    this._applyBedGain();
  }

  startHum() {
    this.setBed('breakroom_ambience');
  }

  setHum() {}

  setBed(name) {
    if (!name || this.bedName === name) return;
    this.bedName = name;
    this._stopNode(this.bed);
    this.bed = null;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = this.loopFlags.get(name) !== false;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    this.bedBase = name.startsWith('ambience') || name.startsWith('breakroom') ? 0.55 : 0.4;
    src.connect(gain);
    gain.connect(this.ambient);
    src.start();
    this.bed = { src, gain };
    this._applyBedGain();
  }

  _applyBedGain() {
    if (!this.bed?.gain) return;
    const target = (this.bedBase || 0.55) * (this.bedDuck ? 0.72 : 1);
    const param = this.bed.gain.gain;
    const now = this.ctx.currentTime;
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(Math.max(0.0001, target), now + 0.6);
    } catch {
      param.value = target;
    }
  }

  stopBed() {
    this.bedName = null;
    this._stopNode(this.bed);
    this.bed = null;
  }

  setHeartbeat(on, amount = 0.5) {
    if (!on) {
      this._stopNode(this.heart);
      this.heart = null;
      this.heartGain = null;
      return;
    }
    const buf = this.buffers.get('low_sanity_heartbeat');
    if (!buf) return;
    if (!this.heart) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(gain);
      gain.connect(this.ambient);
      src.start();
      this.heart = { src, gain };
      this.heartGain = gain;
    }
    const target = 0.15 + amount * 0.7;
    this.heartGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  }

  setDraft(x, y, z, amount) {
    if (amount <= 0.01) {
      if (this.draftGain) this.draftGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
      return;
    }
    if (!this.draft) {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.4;
      panner.maxDistance = 8;
      panner.rolloffFactor = 1.6;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.ambient);
      src.start();
      this.draft = { src };
      this.draftGain = gain;
      this.draftPanner = panner;
    }
    const p = this.draftPanner;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y || 0.4;
      p.positionZ.value = z;
    } else p.setPosition(x, y || 0.4, z);
    this.draftGain.gain.setTargetAtTime(Math.min(0.08, amount), this.ctx.currentTime, 0.12);
  }

  _stopNode(node) {
    if (!node) return;
    try { node.src.stop(); } catch { /* already stopped */ }
    try { node.src.disconnect(); } catch { /* gone */ }
    try { node.gain?.disconnect(); } catch { /* gone */ }
  }

  play(name, { volume = 1, rate = 1, x, y, z } = {}) {
    const buf = this.buffers.get(name);
    if (!buf || this.voices > 28) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.loop = false;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    let panner = null;
    src.connect(gain);
    if (x != null) {
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.4;
      panner.maxDistance = 26;
      panner.rolloffFactor = 1.35;
      if (panner.positionX) {
        panner.positionX.value = x;
        panner.positionY.value = y || 1;
        panner.positionZ.value = z;
      } else panner.setPosition(x, y || 1, z);
      gain.connect(panner);
      panner.connect(this.sfx);
    } else {
      gain.connect(this.sfx);
    }
    this.voices += 1;
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      src.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    try { src.start(); } catch { this.voices = Math.max(0, this.voices - 1); }
  }

  setListener(x, y, z, fx, fy, fz) {
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = fx;
      l.forwardY.value = fy;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(x, y, z);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }
}
