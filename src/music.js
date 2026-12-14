import { createMusicDirector } from './music-director.js';

const LOOP_OVERLAP = 0.05;

/**
 * Gapless music on the Web Audio clock. MP3 decode padding makes
 * BufferSource.loop and <audio loop> click, so each repeat is a new
 * buffer source that overlaps the previous one by LOOP_OVERLAP.
 */
export function createMusicPlayer(audio) {
  const ctx = audio.ctx;
  const director = createMusicDirector();
  const tracks = new Map();
  const voices = new Map();
  let last = null;
  let held = false;
  let titleShot = null;
  let stingAt = 0;

  function track(id) {
    return tracks.get(id) || null;
  }

  function ramp(param, to, seconds) {
    const now = ctx.currentTime;
    const from = param.value;
    const dur = Math.max(0.03, seconds || 0.03);
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(from, now);
      param.linearRampToValueAtTime(to, now + dur);
    } catch {
      param.value = to;
    }
    return now + dur;
  }

  function makeVoice(buffer) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(audio.music);
    const voice = {
      buffer,
      gain,
      sources: [],
      stopped: true,
      paused: false,
      target: 0,
      silentAt: null,
      nextAt: null,
      headWhen: 0,
      headOffset: 0,
      resumeOffset: 0,
    };
    return voice;
  }

  function stopSources(voice) {
    for (const src of voice.sources) {
      try { src.stop(); } catch { /* already ended */ }
      try { src.disconnect(); } catch { /* gone */ }
    }
    voice.sources = [];
    voice.nextAt = null;
  }

  function spawn(voice, when, offset) {
    if (voice.stopped || voice.paused) return;
    const dur = voice.buffer.duration;
    const startOffset = Math.min(Math.max(0, offset), Math.max(0, dur - 0.08));
    const remain = Math.max(0.06, dur - startOffset);
    const fade = Math.min(LOOP_OVERLAP, remain / 2);
    const src = ctx.createBufferSource();
    const slice = ctx.createGain();
    src.buffer = voice.buffer;
    src.connect(slice);
    slice.connect(voice.gain);
    const end = when + remain;
    const upEnd = when + fade;
    const downStart = Math.max(upEnd + 0.001, end - fade);
    try {
      slice.gain.setValueAtTime(0.0001, when);
      slice.gain.linearRampToValueAtTime(1, upEnd);
      slice.gain.setValueAtTime(1, downStart);
      slice.gain.linearRampToValueAtTime(0.0001, Math.max(downStart + 0.001, end));
      src.start(when, startOffset);
      src.stop(Math.max(downStart + 0.001, end));
    } catch {
      try { slice.disconnect(); } catch { /* gone */ }
      return;
    }
    voice.sources.push(src);
    src.onended = () => {
      const i = voice.sources.indexOf(src);
      if (i >= 0) voice.sources.splice(i, 1);
      try { slice.disconnect(); } catch { /* gone */ }
    };
    voice.nextAt = end - fade;
    voice.headWhen = when;
    voice.headOffset = startOffset;
  }

  function startVoice(voice, offset = 0) {
    voice.stopped = false;
    voice.paused = false;
    spawn(voice, ctx.currentTime + 0.03, offset);
  }

  function pauseVoice(voice) {
    if (voice.stopped || voice.paused) return;
    const elapsed = Math.max(0, ctx.currentTime - voice.headWhen);
    const span = Math.max(0.1, voice.buffer.duration - LOOP_OVERLAP);
    voice.resumeOffset = (voice.headOffset + elapsed) % span;
    voice.paused = true;
    stopSources(voice);
  }

  function resumeVoice(voice) {
    if (!voice.paused || voice.stopped) return;
    voice.paused = false;
    spawn(voice, ctx.currentTime + 0.03, voice.resumeOffset || 0);
  }

  function tickVoice(voice) {
    if (voice.stopped) return;
    const now = ctx.currentTime;
    if (voice.silentAt != null && now >= voice.silentAt && voice.target === 0) {
      voice.stopped = true;
      voice.paused = false;
      stopSources(voice);
      return;
    }
    if (voice.paused || voice.nextAt == null) return;
    if (now >= voice.nextAt - 0.25) spawn(voice, Math.max(now + 0.03, voice.nextAt), 0);
  }

  function voicePosition(voice) {
    if (!voice || voice.stopped) return 0;
    const elapsed = Math.max(0, ctx.currentTime - voice.headWhen);
    const span = Math.max(0.1, voice.buffer.duration - LOOP_OVERLAP);
    return (voice.headOffset + elapsed) % span;
  }

  function ensureLoop(id, alignFrom) {
    const info = track(id);
    if (!info?.buffer || info.loop === false) return null;
    let voice = voices.get(id);
    if (!voice) {
      voice = makeVoice(info.buffer);
      voices.set(id, voice);
    }
    if (voice.stopped) {
      const span = Math.max(0.1, voice.buffer.duration - LOOP_OVERLAP);
      const offset = alignFrom ? voicePosition(alignFrom) % span : 0;
      startVoice(voice, offset);
    }
    return voice;
  }

  function fadeVoice(voice, to, seconds) {
    if (!voice) return;
    voice.target = to;
    voice.silentAt = to === 0 ? ramp(voice.gain.gain, 0, seconds) : null;
    if (to !== 0) {
      voice.silentAt = null;
      ramp(voice.gain.gain, to, seconds);
    }
  }

  function playBuffer(info, gainValue) {
    if (!info?.buffer) return null;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(audio.music);
    const src = ctx.createBufferSource();
    src.buffer = info.buffer;
    src.loop = false;
    src.connect(gain);
    const when = ctx.currentTime + 0.02;
    try { src.start(when); } catch { return null; }
    ramp(gain.gain, gainValue, 0.15);
    return { src, gain, started: when, duration: info.buffer.duration, offset: 0, paused: false };
  }

  function stopShot(shot, fade) {
    if (!shot) return;
    ramp(shot.gain.gain, 0, fade || 0.2);
    const src = shot.src;
    const gain = shot.gain;
    setTimeout(() => {
      try { src.stop(); } catch { /* ended */ }
      try { gain.disconnect(); } catch { /* gone */ }
    }, Math.ceil((fade || 0.2) * 1000) + 40);
  }

  function ensureTitle() {
    if (titleShot && !titleShot.done && !titleShot.paused) return;
    const info = track('title');
    if (!info?.buffer) {
      titleShot = { done: true, missing: true, paused: false };
      return;
    }
    titleShot = playBuffer(info, 1);
    if (titleShot) titleShot.done = false;
  }

  function titleFinished() {
    if (titleShot?.missing) {
      titleShot = null;
      return true;
    }
    if (!titleShot || titleShot.paused || titleShot.done) return false;
    const elapsed = ctx.currentTime - titleShot.started + (titleShot.offset || 0);
    if (elapsed < titleShot.duration - 0.08) return false;
    titleShot.done = true;
    stopShot(titleShot, 0.2);
    titleShot = null;
    return true;
  }

  function pauseTitle() {
    if (!titleShot || titleShot.paused || titleShot.done) return;
    titleShot.offset = Math.max(0, ctx.currentTime - titleShot.started + (titleShot.offset || 0));
    titleShot.paused = true;
    try { titleShot.src.stop(); } catch { /* ended */ }
  }

  function resumeTitle() {
    if (!titleShot || !titleShot.paused || titleShot.done) return;
    const info = track('title');
    if (!info?.buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = info.buffer;
    src.connect(titleShot.gain);
    const when = ctx.currentTime + 0.03;
    const offset = Math.min(titleShot.offset, Math.max(0, info.buffer.duration - 0.05));
    try { src.start(when, offset); } catch { return; }
    titleShot.src = src;
    titleShot.started = when;
    titleShot.offset = offset;
    titleShot.paused = false;
  }

  function sting(id) {
    if (ctx.currentTime - stingAt < 0.4) return;
    const info = track(id);
    if (!info?.buffer) return;
    stingAt = ctx.currentTime;
    const shot = playBuffer(info, 1);
    if (!shot) return;
    setTimeout(() => {
      try { shot.gain.disconnect(); } catch { /* gone */ }
    }, Math.ceil(info.buffer.duration * 1000) + 200);
  }

  function apply(decision) {
    if (!decision) return;
    audio.setBedDuck(!!decision.duck);
    if (decision.sting) sting(decision.sting);
    if (decision.bed === 'title') {
      for (const voice of voices.values()) fadeVoice(voice, 0, decision.fade || 0.4);
      ensureTitle();
      return;
    }
    if (titleShot && !titleShot.done) {
      stopShot(titleShot, decision.fade || 0.4);
      titleShot.done = true;
      titleShot = null;
    }
    let align = null;
    for (const voice of voices.values()) {
      if (!voice.stopped && voice.target > 0) align = voice;
    }
    const voice = ensureLoop(decision.bed, align);
    fadeVoice(voice, decision.gain, decision.fade || 0.4);
    for (const [id, other] of voices) {
      if (id !== decision.bed) fadeVoice(other, 0, decision.fade || 0.4);
    }
  }

  function changed(decision) {
    if (!last) return true;
    return last.bed !== decision.bed
      || Math.abs((last.gain || 0) - decision.gain) > 0.01
      || last.sting !== decision.sting
      || last.duck !== decision.duck;
  }

  return {
    setTracks(list) {
      tracks.clear();
      for (const entry of list || []) {
        if (entry?.buffer) tracks.set(entry.id, entry);
      }
    },
    hold() {
      if (held) return;
      held = true;
      for (const voice of voices.values()) pauseVoice(voice);
      pauseTitle();
    },
    releaseHold() {
      if (!held) return;
      held = false;
      for (const voice of voices.values()) resumeVoice(voice);
      resumeTitle();
    },
    update(dt, ctxIn) {
      if (held) return;
      let decision = director.update(dt, ctxIn);
      if (decision.bed === 'title' && titleFinished()) decision = director.noteTitleEnded();
      if (changed(decision)) apply(decision);
      last = decision;
      for (const voice of voices.values()) tickVoice(voice);
    },
    force(id) {
      const decision = director.force(id);
      apply(decision);
      last = decision;
      for (const voice of voices.values()) tickVoice(voice);
    },
    debugState() {
      return { ...director.state, bed: last?.bed || null, duck: !!last?.duck, held };
    },
  };
}
