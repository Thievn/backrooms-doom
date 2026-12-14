import { generateLevel, bfsDistances, neighbors } from '../src/maze.js';
import { LEVELS } from '../src/balance.js';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  }
}

for (const spec of LEVELS) {
  for (let seed = 1; seed <= 24; seed++) {
    const level = generateLevel(seed * 17 + spec.id * 1000, spec);
    const dist = bfsDistances(level, level.start.x, level.start.y);
    let reachable = 0;
    for (let i = 0; i < dist.length; i++) if (dist[i] >= 0) reachable++;
    assert(reachable === level.W * level.H, `seed ${seed} level ${spec.id} reachable ${reachable}/${level.W * level.H}`);
    assert(level.dist[level.exit.y * level.W + level.exit.x] > 4, `exit too close seed ${seed}`);
    assert(level.cards.length === spec.cards, `cards ${level.cards.length} != ${spec.cards}`);
    for (const c of level.cards) {
      assert(!(c.x === level.start.x && c.y === level.start.y), 'card on start');
      assert(dist[c.y * level.W + c.x] >= 0, 'card unreachable');
    }
    const border = level.hWall[0].some((w) => !w) || level.hWall[level.H].some((w) => !w);
    assert(!border, 'border opened');
    assert(neighbors(level, level.start.x, level.start.y).length >= 1, 'start sealed');
    assert(level.enemies.length >= spec.hounds, `not enough enemies seed ${seed}`);
    const guns = level.pickups.filter((p) => p.kind === 'weapon').map((p) => p.weapon);
    assert(guns.includes('shotgun') && guns.includes('rifle'), `weapons ${guns}`);
  }
}

if (failed) {
  console.error(`${failed} failures`);
  process.exit(1);
}
console.log('maze ok', LEVELS.map((s) => s.name).join(', '));
