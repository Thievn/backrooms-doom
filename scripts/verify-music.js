import { createMusicDirector, MUSIC_TIMING } from '../src/music-director.js';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  }
}

function run(director, seconds, opts, step = 0.05) {
  let last = null;
  let stings = 0;
  let fade = 0;
  let bed = null;
  const n = Math.round(seconds / step);
  for (let i = 0; i < n; i++) {
    const prev = last?.bed;
    last = director.update(step, opts);
    if (last.sting) stings += 1;
    if (prev && prev !== last.bed) {
      fade = last.fade;
      bed = last.bed;
    }
  }
  return { last, stings, fade, bed };
}

const title = createMusicDirector();
let now = title.update(0.1, { scene: 'title', threat: false });
assert(now.bed === 'title' && now.loop === false, 'title starts as a one-shot');
assert(!now.duck, 'title does not duck the hum');
now = title.noteTitleEnded();
assert(now.bed === 'explore' && Math.abs(now.gain - MUSIC_TIMING.titleGain) < 0.001, 'after the title, explore sits low');

const play = createMusicDirector();
play.update(0.1, { scene: 'title' });
now = play.update(0.1, { scene: 'play', threat: false });
assert(now.bed === 'explore' && now.gain === 1 && !now.sting, 'entering the halls starts explore');

const flick = createMusicDirector();
flick.update(0.1, { scene: 'play' });
run(flick, 0.3, { scene: 'play', threat: true });
now = flick.update(0.1, { scene: 'play', threat: false });
assert(now.bed === 'explore', 'a short glimpse does not start the chase');
run(flick, 0.3, { scene: 'play', threat: true });
assert(flick.state.mode === 'explore', 'threat has to hold, or it resets');

const chase = createMusicDirector();
chase.update(0.1, { scene: 'play' });
const entered = run(chase, MUSIC_TIMING.enter + 0.1, { scene: 'play', threat: true });
assert(entered.last.bed === 'chase' && entered.fade === MUSIC_TIMING.fadeChase, 'chase crossfades in 1.5s');
assert(entered.last.duck, 'chase ducks the hum');
const still = run(chase, 5, { scene: 'play', threat: false });
assert(still.last.bed === 'chase' && still.stings === 0, 'losing sight for 5s stays on the chase');
const back = run(chase, 1, { scene: 'play', threat: true });
assert(back.last.bed === 'chase' && chase.state.calmTime === 0, 'seeing them again clears the calm timer');

const leave = createMusicDirector();
leave.update(0.1, { scene: 'play' });
run(leave, MUSIC_TIMING.enter + 0.1, { scene: 'play', threat: true });
const escaped = run(leave, MUSIC_TIMING.calm + 0.1, { scene: 'play', threat: false });
assert(escaped.stings === 1 && escaped.last.bed === 'explore', 'six quiet seconds play the sting and return');
assert(escaped.fade === MUSIC_TIMING.fadeEscape, 'the return crossfade is 3s');
assert(!escaped.last.duck, 'explore restores the hum');
const again = leave.update(0.1, { scene: 'play', threat: false });
assert(!again.sting && again.bed === 'explore', 'the sting does not repeat');

const held = createMusicDirector();
held.update(0.1, { scene: 'play' });
run(held, MUSIC_TIMING.enter + 0.1, { scene: 'play', threat: true });
const before = held.state.chaseTime;
held.update(5, { scene: 'hold', threat: true });
assert(held.state.chaseTime === before, 'pause and a hidden tab do not advance the chase');

const long = createMusicDirector();
long.update(0.1, { scene: 'play' });
run(long, 19.5, { scene: 'play', threat: true });
assert(long.state.mode === 'chase', 'nineteen seconds is still the chase');
run(long, 1.2, { scene: 'play', threat: true });
assert(long.state.mode === 'chase_long', 'twenty seconds steps up to the long chase');
const longFade = long.update(0, { scene: 'play', threat: true });
assert(longFade.bed === 'chase_long', 'long chase keeps playing');

const forced = createMusicDirector();
forced.update(0.1, { scene: 'play', threat: false });
const locked = forced.force('chase');
assert(locked.bed === 'chase', 'forceMusic can hold the chase');
const stay = forced.update(1, { scene: 'play', threat: false });
assert(stay.bed === 'chase' && !stay.sting, 'a forced chase ignores the calm timer');
forced.force('auto');
const released = forced.update(0.1, { scene: 'play', threat: false });
assert(released.bed === 'explore', 'clearing the force returns to explore');

const sting = createMusicDirector();
sting.update(0.1, { scene: 'play' });
assert(sting.force('escaped').sting === 'escaped', 'forceMusic can fire the sting');

if (failed) {
  console.error(`${failed} music checks failed`);
  process.exit(1);
}
console.log('music ok');
