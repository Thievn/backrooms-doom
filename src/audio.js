export class AudioBus {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.ambient = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.ambient.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.buffers = new Map();
    this.voices = 0;
    this.hum = null;
    this.master.gain.value = 0.85;
    this.sfx.gain.value = 1;
  }

  setBuffers(buffers) {
    this.buffers = new Map(Object.entries(buffers));
  }

  resume() {
    if (this.ctx.state !== 'running') return this.ctx.resume();
    return Promise.resolve();
  }

  setVolumes(master, sfx) {
    this.master.gain.value = master;
    this.sfx.gain.value = sfx;
  }

  startHum() {
    if (this.hum) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 120;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = 240;
    const o3 = ctx.createOscillator();
    o3.type = 'sine';
    o3.frequency.value = 60;
    const og = ctx.createGain();
    og.gain.value = 0.55;
    o1.connect(og);
    o2.connect(og);
    o3.connect(og);
    const len = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const ng = ctx.createGain();
    ng.gain.value = 0.18;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 0.7;
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(g);
    og.connect(g);
    g.connect(filter);
    filter.connect(this.ambient);
    o1.start();
    o2.start();
    o3.start();
    noise.start();
    this.hum = g;
  }

  setHum(amount) {
    if (!this.hum) return;
    const v = Math.max(0, Math.min(0.045, amount));
    this.hum.gain.value = v;
  }

  heartbeat() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    o.connect(g);
    g.connect(this.ambient);
    o.start(now);
    o.stop(now + 0.22);
  }

  play(name, { volume = 1, rate = 1, x, y, z } = {}) {
    const buf = this.buffers.get(name);
    if (!buf || this.voices > 24) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    let panner = null;
    src.connect(gain);
    if (x != null) {
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.2;
      panner.maxDistance = 30;
      panner.rolloffFactor = 1.15;
      if (panner.positionX) {
        panner.positionX.value = x;
        panner.positionY.value = y || 1;
        panner.positionZ.value = z;
      } else {
        panner.setPosition(x, y || 1, z);
      }
      gain.connect(panner);
      panner.connect(this.sfx);
    } else {
      gain.connect(this.sfx);
    }
    this.voices++;
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
      src.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    src.start();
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
