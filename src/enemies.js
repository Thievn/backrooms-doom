import * as THREE from 'three';
import { ENEMIES } from './balance.js';
import { cellCenter, worldToCell, nextStep, clearLine, neighbors } from './maze.js';
import { facingIndex, makeBillboard } from './sprites.js';

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createEnemies(level, manifest, textures) {
  const list = [];
  for (const sp of level.enemies) {
    const stats = ENEMIES[sp.type];
    const def = manifest.enemies[sp.type];
    const { frames, mesh, height, width } = makeBillboard(def, textures[def.sheet]);
    const c = cellCenter(level, sp.x, sp.y);
    mesh.position.set(c.x, height / 2, c.z);
    const enemy = {
      type: sp.type,
      stats,
      frames,
      mesh,
      height,
      width,
      x: c.x,
      z: c.z,
      yaw: Math.random() * Math.PI * 2,
      health: stats.health,
      state: 'wander',
      timer: Math.random() * 2,
      attackT: 0,
      didHit: false,
      cooldown: 1 + Math.random(),
      hurtFlash: 0,
      burn: 0,
      repath: 0,
      waypoint: null,
      dead: false,
      scream: false,
      foot: 0,
    };
    list.push(enemy);
  }
  return list;
}

export function updateEnemies(list, dt, ctx) {
  const { player, level, world, camera, audio, onHurt, onKill, heard, flashAt } = ctx;
  const pCell = worldToCell(level, player.x, player.z);

  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.dead || b.dead) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const min = a.stats.radius + b.stats.radius;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < min) {
        const push = (min - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
  }

  for (const e of list) {
    if (e.dead && e.frames.anim.finished) {
      e.mesh.position.set(e.x, e.height / 2, e.z);
      continue;
    }
    if (e.dead) {
      e.frames.update(dt, 0);
      billboard(e, camera);
      continue;
    }

    e.cooldown = Math.max(0, e.cooldown - dt);
    e.hurtFlash = Math.max(0, e.hurtFlash - dt);
    e.mesh.material.color.setHex(e.hurtFlash > 0 ? 0xff3a2a : 0xffffff);
    if (e.type !== 'smiler') {
      e.mesh.material.color.setScalar(e.hurtFlash > 0 ? 2.2 : 1);
    }

    const dx = player.x - e.x;
    const dz = player.z - e.z;
    const dist = Math.hypot(dx, dz);
    const los = dist < e.stats.sight && clearLine(level, e.x, e.z, player.x, player.z);
    const lightHere = world.lightLevelAt(e.x, e.z, flashAt(e.x, e.z));
    const lightPlayer = world.lightLevelAt(player.x, player.z, flashAt(player.x, player.z));

    if (e.type === 'smiler') {
      const beam = flashAt(e.x, e.z);
      if (beam > 0.25) {
        e.burn += dt;
        e.hurtFlash = 0.08;
        if (e.burn >= e.stats.burnTime) {
          kill(e, audio, onKill);
          continue;
        }
      } else e.burn = Math.max(0, e.burn - dt * 0.45);
      const hide = THREE.MathUtils.smoothstep(lightHere, 0.16, 0.58);
      e.mesh.material.opacity = 1 - hide * 0.93;
      e.mesh.material.transparent = true;
      e.mesh.material.alphaTest = 0.02;
      e.mesh.material.depthWrite = e.mesh.material.opacity > 0.55;
      if (lightHere > 0.42 && e.state !== 'dead') e.state = e.state === 'attack' ? e.state : 'flee';
    }

    if (heard && dist < e.stats.hearing && e.state !== 'attack' && e.state !== 'pain') {
      if (!(e.type === 'smiler' && lightHere > 0.5)) e.state = 'chase';
    }

    if (e.state === 'pain') {
      e.timer -= dt;
      e.frames.set('pain');
      if (e.timer <= 0) e.state = 'chase';
    } else if (e.state === 'attack') {
      e.attackT += dt;
      e.frames.set('attack');
      const face = Math.atan2(dx, dz);
      e.yaw += clamp(wrap(face - e.yaw), -0.7 * dt, 0.7 * dt);
      const wind = e.stats.windup;
      if (e.type === 'hound' && e.attackT > wind * 0.45) {
        const lunge = world.move(e.x, e.z, (dx / (dist || 1)) * e.stats.charge * dt, (dz / (dist || 1)) * e.stats.charge * dt, e.stats.radius);
        e.x = lunge.x;
        e.z = lunge.z;
      }
      if (!e.didHit && e.attackT >= wind) {
        e.didHit = true;
        resolveHit(e, dist, los, lightPlayer, onHurt, audio);
      }
      if (e.attackT >= wind + e.stats.recover) {
        e.state = 'chase';
        e.cooldown = e.stats.cooldown;
        e.frames.set('walk', true);
      }
    } else {
      let speed = e.stats.speed;
      let dirx = 0;
      let dirz = 0;
      if (e.type === 'smiler' && (e.state === 'flee' || lightHere > 0.42)) {
        e.state = 'flee';
        speed = e.stats.crawl;
        const away = steerAway(e, level, world);
        dirx = away.x;
        dirz = away.z;
      } else if ((los && dist < e.stats.sight) || e.state === 'chase') {
        if (e.type === 'smiler' && lightPlayer > 0.4 && lightHere > 0.3) {
          e.state = 'flee';
        } else {
          e.state = 'chase';
          const wantAttack = shouldAttack(e, dist, los, lightPlayer);
          if (wantAttack && e.cooldown <= 0 && e.state !== 'pain') {
            e.state = 'attack';
            e.attackT = 0;
            e.didHit = false;
            e.scream = e.type === 'howler' && dist > e.stats.attackRange;
            if (e.scream) audio.play('howler_scream', { volume: 0.45, x: e.x, y: 1.2, z: e.z, rate: 0.9 });
            else if (e.type === 'hound') audio.play('hound_lunge', { volume: 0.55, x: e.x, y: 0.8, z: e.z, rate: 0.96 + Math.random() * 0.08 });
            else if (e.type === 'smiler') audio.play('smiler_hurt', { volume: 0.55, x: e.x, y: 1.4, z: e.z });
          } else if (e.type === 'howler' && dist < e.stats.screamMin) {
            dirx = -dx / (dist || 1);
            dirz = -dz / (dist || 1);
          } else {
            const cell = worldToCell(level, e.x, e.z);
            e.repath -= dt;
            if (pCell && cell && (e.repath <= 0 || !e.waypoint)) {
              e.waypoint = nextStep(level, cell.x, cell.y, pCell.x, pCell.y);
              e.repath = 0.35;
            }
            if (e.waypoint) {
              const w = cellCenter(level, e.waypoint.x, e.waypoint.y);
              const wx = w.x - e.x;
              const wz = w.z - e.z;
              if (Math.hypot(wx, wz) < 0.35) e.waypoint = null;
              else {
                dirx = wx;
                dirz = wz;
              }
            } else {
              dirx = dx;
              dirz = dz;
            }
          }
        }
      } else {
        e.state = 'wander';
        e.timer -= dt;
        if (e.timer <= 0 || !e.waypoint) {
          const cell = worldToCell(level, e.x, e.z);
          const n = cell ? neighbors(level, cell.x, cell.y) : [];
          if (n.length) {
            const pick = n[(Math.random() * n.length) | 0];
            e.waypoint = { x: pick[0], y: pick[1] };
          }
          e.timer = 1.4 + Math.random() * 2;
        }
        if (e.waypoint) {
          const w = cellCenter(level, e.waypoint.x, e.waypoint.y);
          dirx = w.x - e.x;
          dirz = w.z - e.z;
          if (Math.hypot(dirx, dirz) < 0.3) e.waypoint = null;
        }
        speed *= 0.55;
      }

      if (ctx.slowZones) {
        for (const zone of ctx.slowZones) {
          const sx = e.x - zone.x;
          const sz = e.z - zone.z;
          if (sx * sx + sz * sz < zone.r * zone.r) {
            speed *= zone.mul ?? 0.5;
            break;
          }
        }
      }

      const len = Math.hypot(dirx, dirz);
      if (len > 0.001 && e.state !== 'attack') {
        const nx = dirx / len;
        const nz = dirz / len;
        const moved = world.move(e.x, e.z, nx * speed * dt, nz * speed * dt, e.stats.radius);
        e.x = moved.x;
        e.z = moved.z;
        const targetYaw = Math.atan2(nx, nz);
        e.yaw += clamp(wrap(targetYaw - e.yaw), -2.4 * dt, 2.4 * dt);
        e.frames.set(speed > 1 ? 'walk' : 'idle');
        e.foot -= dt;
        if (e.foot <= 0 && e.state === 'chase' && dist < 14) {
          e.foot = 0.42;
          const snd = e.type === 'smiler' ? 'smiler_idle' : e.type === 'howler' ? null : 'hound_growl';
          if (snd) audio.play(snd, { volume: 0.22, rate: 0.9 + Math.random() * 0.2, x: e.x, y: 0.4, z: e.z });
        }
      } else if (e.state !== 'attack') {
        e.frames.set('idle');
      }
    }

    const dir = e.frames.def.directions > 1 ? facingIndex(e.yaw, camera.position.x, camera.position.z, e.x, e.z) : 0;
    e.frames.update(dt, dir);
    billboard(e, camera);
  }
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function billboard(e, camera) {
  const dx = camera.position.x - e.x;
  const dz = camera.position.z - e.z;
  e.mesh.position.set(e.x, e.height / 2, e.z);
  e.mesh.rotation.y = Math.atan2(dx, dz);
  e.mesh.scale.x = e.frames.anim.flip ? -1 : 1;
  e.mesh.scale.y = 1;
}

function shouldAttack(e, dist, los, lightPlayer) {
  if (!los) return false;
  if (e.type === 'smiler') return dist < e.stats.attackRange && lightPlayer < 0.38;
  if (e.type === 'howler') {
    if (dist < e.stats.attackRange) return true;
    return dist < e.stats.screamRange && dist > e.stats.screamMin * 0.85;
  }
  return dist < Math.max(e.stats.attackRange + 0.3, 2.2);
}

function resolveHit(e, dist, los, lightPlayer, onHurt, audio) {
  if (e.type === 'howler' && e.scream) {
    if (los && dist < e.stats.screamRange) {
      onHurt(e.stats.screamDamage, e.stats.screamSanity, { x: e.x, z: e.z });
      audio.play('howler_scream', { volume: 0.85, x: e.x, y: 1.5, z: e.z, rate: 0.92 + Math.random() * 0.1 });
    }
    return;
  }
  if (dist < e.stats.attackRange + 0.35) {
    if (e.type === 'smiler' && lightPlayer > 0.4) return;
    onHurt(e.stats.attackDamage, e.stats.sanityOnHit || 0, { x: e.x, z: e.z });
    if (e.type === 'hound') audio.play('hound_lunge', { volume: 0.4, x: e.x, y: 0.6, z: e.z, rate: 1.1 });
  }
}

function steerAway(e, level, world) {
  const cell = worldToCell(level, e.x, e.z);
  if (!cell) return { x: 0, z: 0 };
  let best = null;
  let bestL = 99;
  for (const [nx, ny] of neighbors(level, cell.x, cell.y)) {
    const c = cellCenter(level, nx, ny);
    const L = world.lightLevelAt(c.x, c.z, 0);
    if (L < bestL) {
      bestL = L;
      best = c;
    }
  }
  if (!best) return { x: 0, z: 0 };
  return { x: best.x - e.x, z: best.z - e.z };
}

export function damageEnemy(e, amount, audio, onKill) {
  if (e.dead) return;
  e.health -= amount;
  e.hurtFlash = 0.22;
  if (e.health <= 0) {
    kill(e, audio, onKill);
    return;
  }
  const hurtSnd = e.type === 'smiler' ? 'smiler_hurt' : e.type === 'hound' ? 'hound_growl' : 'howler_scream';
  audio.play(hurtSnd, { volume: 0.4, x: e.x, y: 1, z: e.z, rate: 0.96 + Math.random() * 0.08 });
  if (Math.random() < e.stats.painChance && e.state !== 'attack') {
    e.state = 'pain';
    e.timer = 0.26;
    e.frames.set('pain', true);
  } else if (e.state === 'wander' || e.state === 'flee') {
    e.state = 'chase';
  }
}

function kill(e, audio, onKill) {
  if (e.dead) return;
  e.dead = true;
  e.state = 'dead';
  e.frames.set('death', true);
  const snd = e.type === 'hound' ? 'hound_death' : e.type === 'howler' ? 'howler_death' : 'smiler_death';
  audio.play(snd, { volume: 0.7, x: e.x, y: 1, z: e.z, rate: 0.95 + Math.random() * 0.1 });
  onKill(e);
}
