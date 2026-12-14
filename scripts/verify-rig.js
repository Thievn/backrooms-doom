import { readFileSync } from 'node:fs';
import { samplePose, sampleTrack } from '../src/rig.js';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  }
}

const pistol = JSON.parse(readFileSync(new URL('../public/assets/weapons/pistol/rig.json', import.meta.url)));
const shotgun = JSON.parse(readFileSync(new URL('../public/assets/weapons/shotgun/rig.json', import.meta.url)));

const idle = samplePose(pistol, 'idle', 0);
const slide = idle.find((l) => l.name === 'slide');
const flash = idle.find((l) => l.name === 'muzzle_flash');
assert(slide && slide.x === 0 && slide.y === 0 && slide.visible, 'pistol idle is the rest pose');
assert(flash && !flash.visible, 'muzzle flash is hidden at rest');

const firing = samplePose(pistol, 'fire', 0.02);
assert(firing.find((l) => l.name === 'muzzle_flash').visible, 'flash is on at the start of fire');
assert(firing.find((l) => l.name === 'slide').y > 0, 'slide kicks down toward the camera');

const mid = sampleTrack(pistol.animations.fire.tracks.root, 0.195);
assert(mid.y > -1.5 && mid.y < 0, 'ease out arrives faster than a linear blend');

const dropped = samplePose(pistol, 'reload', 0.34);
assert(dropped.find((l) => l.name === 'magazine').y >= 70, 'reload shows the magazine out');

const pumped = samplePose(shotgun, 'pump', 0.2);
assert(pumped.find((l) => l.name === 'pump').y >= 10, 'pump back pulls the forend');
assert(shotgun.animations.fire.next === 'pump', 'shotgun fire leads into the pump');

if (failed) {
  console.error(`${failed} rig checks failed`);
  process.exit(1);
}
console.log('rig ok');
