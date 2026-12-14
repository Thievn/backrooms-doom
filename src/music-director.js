/** Adaptive score. Pure timing so the chase rules can be tested without Web Audio. */

export const MUSIC_TIMING = {
  enter: 0.45,
  long: 20,
  calm: 6,
  titleGain: 0.32,
  fadeChase: 1.5,
  fadeEscape: 3,
  fadeTitle: 1.2,
};

function decision(bed, { loop = true, gain = 1, fade = 0, sting = null, duck = false } = {}) {
  return {
    bed,
    loop,
    gain,
    fade,
    sting,
    duck: duck || bed === 'chase' || bed === 'chase_long',
  };
}

export function createMusicDirector() {
  const d = {
    mode: 'title',
    scene: 'title',
    forced: null,
    threatTime: 0,
    calmTime: 0,
    chaseTime: 0,
    titleDone: false,
  };

  function output(fade = 0, sting = null) {
    if (d.forced && d.forced !== 'escaped') {
      const bed = d.forced;
      return decision(bed, { loop: bed !== 'title', gain: 1, fade, sting });
    }
    if (d.scene === 'title' && !d.titleDone) {
      return decision('title', { loop: false, gain: 1, fade, sting });
    }
    if (d.scene === 'title') {
      return decision('explore', { gain: MUSIC_TIMING.titleGain, fade, sting });
    }
    const bed = d.mode === 'title' ? 'explore' : d.mode;
    return decision(bed, { gain: 1, fade, sting });
  }

  return {
    get state() {
      return {
        mode: d.mode,
        scene: d.scene,
        forced: d.forced,
        threatTime: d.threatTime,
        calmTime: d.calmTime,
        chaseTime: d.chaseTime,
        titleDone: d.titleDone,
      };
    },
    force(id) {
      if (!id || id === 'auto') {
        d.forced = null;
        return output(0.4, null);
      }
      if (id === 'escaped') return output(0, 'escaped');
      d.forced = id;
      return output(MUSIC_TIMING.fadeChase, null);
    },
    noteTitleEnded() {
      if (!d.titleDone) d.titleDone = true;
      return output(MUSIC_TIMING.fadeTitle, null);
    },
    update(dt, { scene = 'play', threat = false } = {}) {
      const was = d.scene;
      d.scene = scene;
      if (scene === 'hold') return output(0, null);

      if (scene === 'title' && was !== 'title') {
        d.forced = null;
        d.titleDone = false;
        d.mode = 'title';
        d.threatTime = 0;
        d.calmTime = 0;
        d.chaseTime = 0;
        return output(MUSIC_TIMING.fadeTitle, null);
      }

      if (d.forced) return output(0, null);
      if (scene === 'title') return output(0, null);

      const prev = d.mode;
      let fade = 0;
      let sting = null;

      if (d.mode === 'title') {
        d.mode = 'explore';
        fade = MUSIC_TIMING.fadeTitle;
      }

      if (threat) {
        d.calmTime = 0;
        d.threatTime += dt;
      } else {
        d.threatTime = 0;
        if (d.mode === 'chase' || d.mode === 'chase_long') d.calmTime += dt;
        else d.calmTime = 0;
      }

      if ((d.mode === 'explore' || d.mode === 'title') && d.threatTime >= MUSIC_TIMING.enter) {
        d.mode = 'chase';
        d.chaseTime = 0;
        d.calmTime = 0;
        fade = MUSIC_TIMING.fadeChase;
      }

      if (d.mode === 'chase' || d.mode === 'chase_long') d.chaseTime += dt;

      if (d.mode === 'chase' && d.chaseTime >= MUSIC_TIMING.long) {
        d.mode = 'chase_long';
        fade = MUSIC_TIMING.fadeChase;
      }

      if ((d.mode === 'chase' || d.mode === 'chase_long') && d.calmTime >= MUSIC_TIMING.calm) {
        d.mode = 'explore';
        d.chaseTime = 0;
        d.threatTime = 0;
        d.calmTime = 0;
        fade = MUSIC_TIMING.fadeEscape;
        sting = 'escaped';
      }

      if (prev !== d.mode && fade === 0) fade = MUSIC_TIMING.fadeChase;
      return output(fade, sting);
    },
  };
}
