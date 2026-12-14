import { RARE_WEAPONS } from './balance.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return (Math.random() * 0x7fffffff) | 0;
}

function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function cellCenter(level, x, y) {
  const s = level.cell;
  return {
    x: -level.W * s * 0.5 + (x + 0.5) * s,
    z: -level.H * s * 0.5 + (y + 0.5) * s,
  };
}

export function worldToCell(level, x, z) {
  const s = level.cell;
  const cx = Math.floor((x + level.W * s * 0.5) / s);
  const cy = Math.floor((z + level.H * s * 0.5) / s);
  if (cx < 0 || cy < 0 || cx >= level.W || cy >= level.H) return null;
  return { x: cx, y: cy };
}

export function neighbors(level, x, y) {
  const out = [];
  if (y > 0 && !level.hWall[y][x]) out.push([x, y - 1]);
  if (y + 1 < level.H && !level.hWall[y + 1][x]) out.push([x, y + 1]);
  if (x > 0 && !level.vWall[y][x]) out.push([x - 1, y]);
  if (x + 1 < level.W && !level.vWall[y][x + 1]) out.push([x + 1, y]);
  return out;
}

function openBetween(level, a, b) {
  if (a.y === b.y && Math.abs(a.x - b.x) === 1) {
    const x = Math.max(a.x, b.x);
    return !level.vWall[a.y][x];
  }
  if (a.x === b.x && Math.abs(a.y - b.y) === 1) {
    const y = Math.max(a.y, b.y);
    return !level.hWall[y][a.x];
  }
  return false;
}

export function clearLine(level, ax, az, bx, bz) {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(dist / (level.cell * 0.45)));
  let prev = worldToCell(level, ax, az);
  if (!prev) return false;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const c = worldToCell(level, ax + (bx - ax) * t, az + (bz - az) * t);
    if (!c) return false;
    if (c.x !== prev.x || c.y !== prev.y) {
      if (c.x !== prev.x && c.y !== prev.y) {
        const a = openBetween(level, prev, { x: c.x, y: prev.y });
        const b = openBetween(level, prev, { x: prev.x, y: c.y });
        if (!a || !b) return false;
      } else if (!openBetween(level, prev, c)) return false;
    }
    prev = c;
  }
  return true;
}

export function castWall(level, x, z, dx, dz, maxDist) {
  const s = level.cell;
  const ox = -level.W * s * 0.5;
  const oz = -level.H * s * 0.5;
  let cx = Math.floor((x - ox) / s);
  let cy = Math.floor((z - oz) / s);
  if (cx < 0 || cy < 0 || cx >= level.W || cy >= level.H) return 0;
  const stepX = dx === 0 ? 0 : dx > 0 ? 1 : -1;
  const stepY = dz === 0 ? 0 : dz > 0 ? 1 : -1;
  const tDeltaX = dx === 0 ? 1e9 : Math.abs(s / dx);
  const tDeltaY = dz === 0 ? 1e9 : Math.abs(s / dz);
  let tMaxX = dx === 0 ? 1e9 : dx > 0 ? ((cx + 1) * s + ox - x) / dx : (cx * s + ox - x) / dx;
  let tMaxY = dz === 0 ? 1e9 : dz > 0 ? ((cy + 1) * s + oz - z) / dz : (cy * s + oz - z) / dz;
  let dist = 0;
  for (let n = 0; n < level.W + level.H + 4; n++) {
    if (tMaxX < tMaxY) {
      if (tMaxX > maxDist) return maxDist;
      const wx = stepX > 0 ? cx + 1 : cx;
      if (cy < 0 || cy >= level.H || wx < 0 || wx > level.W) return tMaxX;
      if (level.vWall[cy][wx]) return tMaxX;
      cx += stepX;
      dist = tMaxX;
      tMaxX += tDeltaX;
    } else {
      if (tMaxY > maxDist) return maxDist;
      const wy = stepY > 0 ? cy + 1 : cy;
      if (cx < 0 || cx >= level.W || wy < 0 || wy > level.H) return tMaxY;
      if (level.hWall[wy][cx]) return tMaxY;
      cy += stepY;
      dist = tMaxY;
      tMaxY += tDeltaY;
    }
    if (dist >= maxDist) return maxDist;
  }
  return maxDist;
}

export function bfsDistances(level, sx, sy) {
  const W = level.W;
  const dist = new Int16Array(W * level.H).fill(-1);
  const q = [[sx, sy]];
  dist[sy * W + sx] = 0;
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    const d = dist[y * W + x];
    for (const [nx, ny] of neighbors(level, x, y)) {
      const k = ny * W + nx;
      if (dist[k] !== -1) continue;
      dist[k] = d + 1;
      q.push([nx, ny]);
    }
  }
  return dist;
}

export function nextStep(level, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return null;
  const W = level.W;
  const prev = new Int32Array(W * level.H).fill(-1);
  const q = [[sx, sy]];
  prev[sy * W + sx] = -2;
  let found = false;
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    if (x === tx && y === ty) {
      found = true;
      break;
    }
    for (const [nx, ny] of neighbors(level, x, y)) {
      const k = ny * W + nx;
      if (prev[k] !== -1) continue;
      prev[k] = y * W + x;
      q.push([nx, ny]);
    }
  }
  if (!found) return null;
  let cx = tx;
  let cy = ty;
  while (true) {
    const p = prev[cy * W + cx];
    if (p === -2) return { x: cx, y: cy };
    const px = p % W;
    const py = (p / W) | 0;
    if (px === sx && py === sy) return { x: cx, y: cy };
    cx = px;
    cy = py;
  }
}

function degree(level, x, y) {
  return neighbors(level, x, y).length;
}

function carveRoom(level, x, y, w, h) {
  for (let cy = y; cy < y + h; cy++) {
    for (let cx = x; cx < x + w; cx++) {
      if (cx + 1 < x + w) level.vWall[cy][cx + 1] = false;
      if (cy + 1 < y + h) level.hWall[cy + 1][cx] = false;
    }
  }
}

function sealBorder(level) {
  for (let x = 0; x < level.W; x++) {
    level.hWall[0][x] = true;
    level.hWall[level.H][x] = true;
  }
  for (let y = 0; y < level.H; y++) {
    level.vWall[y][0] = true;
    level.vWall[y][level.W] = true;
  }
}

export function generateLevel(seed, spec) {
  const rng = mulberry32(seed);
  const W = spec.width;
  const H = spec.height;
  const level = {
    seed,
    spec,
    W,
    H,
    cell: 4,
    ceiling: spec.ceiling,
    hWall: Array.from({ length: H + 1 }, () => Array(W).fill(true)),
    vWall: Array.from({ length: H }, () => Array(W + 1).fill(true)),
  };

  const seen = Array.from({ length: H }, () => Array(W).fill(false));
  const stack = [[(rng() * W) | 0, (rng() * H) | 0]];
  seen[stack[0][1]][stack[0][0]] = true;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny][nx]) continue;
      options.push([nx, ny, dx, dy]);
    }
    if (!options.length) {
      stack.pop();
      continue;
    }
    const pick = options[(rng() * options.length) | 0];
    const [nx, ny, dx, dy] = pick;
    if (dx === 1) level.vWall[cy][cx + 1] = false;
    else if (dx === -1) level.vWall[cy][cx] = false;
    else if (dy === 1) level.hWall[cy + 1][cx] = false;
    else level.hWall[cy][cx] = false;
    seen[ny][nx] = true;
    stack.push([nx, ny]);
  }

  const loops = Math.floor(W * H * spec.loop);
  for (let i = 0; i < loops; i++) {
    if (rng() < 0.5) {
      const x = (rng() * W) | 0;
      const y = 1 + ((rng() * (H - 1)) | 0);
      level.hWall[y][x] = false;
    } else {
      const x = 1 + ((rng() * (W - 1)) | 0);
      const y = (rng() * H) | 0;
      level.vWall[y][x] = false;
    }
  }

  const rw0 = Math.min(5, W - 2);
  const rh0 = Math.min(4, H - 2);
  const startRoom = { x: 1, y: 1, w: rw0, h: rh0 };
  carveRoom(level, startRoom.x, startRoom.y, startRoom.w, startRoom.h);
  const rooms = [startRoom];
  for (let r = 0; r < spec.rooms; r++) {
    const rw = 3 + ((rng() * 3) | 0);
    const rh = 3 + ((rng() * 3) | 0);
    if (rw >= W - 1 || rh >= H - 1) continue;
    const rx = 1 + ((rng() * (W - rw - 1)) | 0);
    const ry = 1 + ((rng() * (H - rh - 1)) | 0);
    carveRoom(level, rx, ry, rw, rh);
    rooms.push({ x: rx, y: ry, w: rw, h: rh });
  }
  sealBorder(level);

  const sx = startRoom.x + ((startRoom.w / 2) | 0);
  const sy = startRoom.y + ((startRoom.h / 2) | 0);
  const dist = bfsDistances(level, sx, sy);
  let far = 0;
  let exit = { x: sx, y: sy };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = dist[y * W + x];
      if (d > far) {
        far = d;
        exit = { x, y };
      }
    }
  }

  const dead = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (degree(level, x, y) === 1 && !(x === sx && y === sy) && !(x === exit.x && y === exit.y)) {
        dead.push({ x, y, d: dist[y * W + x] });
      }
    }
  }
  dead.sort((a, b) => b.d - a.d);

  const cards = [];
  const used = new Set([`${sx},${sy}`, `${exit.x},${exit.y}`]);
  for (const cell of dead) {
    if (cards.length >= spec.cards) break;
    if (cell.d < 4) continue;
    const key = `${cell.x},${cell.y}`;
    if (used.has(key)) continue;
    used.add(key);
    cards.push({ x: cell.x, y: cell.y, color: cards.length });
  }
  if (cards.length < spec.cards) {
    const cells = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const key = `${x},${y}`;
        if (used.has(key)) continue;
        cells.push({ x, y, d: dist[y * W + x] });
      }
    }
    cells.sort((a, b) => b.d - a.d);
    for (const c of cells) {
      if (cards.length >= spec.cards) break;
      used.add(`${c.x},${c.y}`);
      cards.push({ x: c.x, y: c.y, color: cards.length });
    }
  }

  const inStart = (x, y) =>
    x >= startRoom.x && x < startRoom.x + startRoom.w && y >= startRoom.y && y < startRoom.y + startRoom.h;

  const lights = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) lights.push({ x, y, mode: 'on' });
  }
  const clusters = spec.red ? 6 : 4;
  for (let k = 0; k < clusters; k++) {
    let cx = (rng() * W) | 0;
    let cy = (rng() * H) | 0;
    let guard = 0;
    while (dist[cy * W + cx] < (spec.red ? 3 : 6) && guard++ < 20) {
      cx = (rng() * W) | 0;
      cy = (rng() * H) | 0;
    }
    const rad = spec.red ? 2.4 + rng() * 1.6 : 1.8 + rng() * 1.4;
    for (const L of lights) {
      const dd = Math.hypot(L.x - cx, L.y - cy);
      if (dd <= rad && !inStart(L.x, L.y)) L.mode = 'off';
    }
  }
  for (const L of lights) {
    if (inStart(L.x, L.y)) L.mode = 'on';
    else if (L.mode === 'on' && rng() < (spec.red ? 0.22 : 0.12)) L.mode = 'flicker';
  }

  const pillars = [];
  for (const room of rooms) {
    if (room.w < 4 || room.h < 4) continue;
    for (let y = room.y + 1; y < room.y + room.h - 1; y += 2) {
      for (let x = room.x + 1; x < room.x + room.w - 1; x += 2) {
        if (x === sx && y === sy) continue;
        if (x === exit.x && y === exit.y) continue;
        if (degree(level, x, y) < 3) continue;
        pillars.push({ x, y });
      }
    }
  }

  const boxes = [];
  for (const room of rooms) {
    if (room === startRoom || room.w < 3) continue;
    if (rng() > 0.7) continue;
    const x = room.x + ((rng() * room.w) | 0);
    const y = room.y + ((rng() * room.h) | 0);
    const key = `${x},${y}`;
    if (used.has(key) || (x === sx && y === sy) || (x === exit.x && y === exit.y)) continue;
    if (pillars.some((p) => p.x === x && p.y === y)) continue;
    boxes.push({ x, y, ox: (rng() - 0.5) * 1.4, oz: (rng() - 0.5) * 1.4 });
  }

  function taken(x, y) {
    return used.has(`${x},${y}`);
  }
  function claim(x, y) {
    used.add(`${x},${y}`);
  }

  const path = [];
  {
    let cx = sx;
    let cy = sy;
    path.push({ x: cx, y: cy });
    let guard = 0;
    while ((cx !== exit.x || cy !== exit.y) && guard++ < W * H) {
      const n = nextStep(level, cx, cy, exit.x, exit.y);
      if (!n) break;
      cx = n.x;
      cy = n.y;
      path.push({ x: cx, y: cy });
    }
  }
  const along = (t) => path[Math.min(path.length - 1, Math.max(1, Math.floor(path.length * t)))];

  const pickups = [];
  const shotgunCell = along(0.28 + rng() * 0.12);
  const rifleCell = along(0.62 + rng() * 0.14);
  claim(shotgunCell.x, shotgunCell.y);
  if (!taken(rifleCell.x, rifleCell.y)) claim(rifleCell.x, rifleCell.y);
  pickups.push({ kind: 'weapon', weapon: 'shotgun', rarity: 'uncommon', ...shotgunCell });
  if (rifleCell.x !== shotgunCell.x || rifleCell.y !== shotgunCell.y) {
    pickups.push({ kind: 'weapon', weapon: 'rifle', rarity: 'uncommon', ...rifleCell });
  } else {
    const alt = along(0.8);
    pickups.push({ kind: 'weapon', weapon: 'rifle', rarity: 'uncommon', ...alt });
    claim(alt.x, alt.y);
  }

  const pool = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (taken(x, y) || inStart(x, y)) continue;
      if (dist[y * W + x] < 3) continue;
      pool.push({ x, y, d: dist[y * W + x] });
    }
  }
  shuffle(rng, pool);

  const openWeights = [['common', 58], ['uncommon', 27], ['rare', 12], ['legendary', 3]];
  const openTable = {
    common: ['bullets', 'shells', 'health', 'health', 'bullets'],
    uncommon: ['armor', 'almond', 'battery', 'shells', 'bullets'],
    rare: ['armor', 'almond', 'battery', 'health'],
    legendary: ['weapon'],
  };
  function rarityOf(weights) {
    let total = 0;
    for (const pair of weights) total += pair[1];
    let roll = rng() * total;
    for (const [name, weight] of weights) {
      roll -= weight;
      if (roll <= 0) return name;
    }
    return weights[0][0];
  }
  function rareWeapon() {
    return RARE_WEAPONS[(rng() * RARE_WEAPONS.length) | 0];
  }
  function pushKind(kind, cell, rarity, amount) {
    if (kind === 'weapon') {
      pickups.push({ kind: 'weapon', weapon: rareWeapon(), rarity, x: cell.x, y: cell.y });
    } else {
      pickups.push({ kind, rarity, amount, x: cell.x, y: cell.y });
    }
    claim(cell.x, cell.y);
  }

  const extraCount = (spec.red ? 16 : 14) + ((rng() * 5) | 0);
  let openRare = false;
  let pi = 0;
  for (let n = 0; n < extraCount && pi < pool.length; n++) {
    const rar = rarityOf(openWeights);
    const table = openTable[rar];
    const kind = table[(rng() * table.length) | 0];
    const amount = rar === 'legendary' || rar === 'rare' ? (kind === 'health' ? 1 : 2) : 1;
    if (kind === 'weapon') openRare = true;
    pushKind(kind, pool[pi++], rar, amount);
  }
  if (!openRare && rng() < 0.28 && pi < pool.length) {
    pushKind('weapon', pool[pi++], 'rare', 1);
  }
  for (const card of cards) pickups.push({ kind: 'card', ...card });

  const secretTypes = ['panel', 'vent', 'passage', 'closet'];
  shuffle(rng, secretTypes);
  const secrets = [];
  const wantSecrets = spec.red ? 4 : 5;
  const secretPool = dead.filter((c) => !taken(c.x, c.y) && c.d > 4);
  shuffle(rng, secretPool);
  const secretWeights = [['uncommon', 22], ['rare', 50], ['legendary', 28]];
  for (const cell of secretPool) {
    if (secrets.length >= wantSecrets) break;
    const nbs = neighbors(level, cell.x, cell.y);
    if (nbs.length !== 1) continue;
    const nb = { x: nbs[0][0], y: nbs[0][1] };
    const type = secretTypes[secrets.length % secretTypes.length];
    let door = null;
    if (cell.y === nb.y) door = { axis: 'v', x: Math.max(cell.x, nb.x), y: cell.y };
    else door = { axis: 'h', x: cell.x, y: Math.max(cell.y, nb.y) };
    const sealed = type === 'panel' || type === 'closet';
    if (sealed) {
      if (door.axis === 'h') level.hWall[door.y][door.x] = true;
      else level.vWall[door.y][door.x] = true;
    }
    const rar = rarityOf(secretWeights);
    const secret = {
      id: secrets.length,
      type,
      x: cell.x,
      y: cell.y,
      door,
      open: !sealed,
      found: false,
      hint: type === 'vent' ? 'draft' : type === 'passage' ? 'texture' : type === 'panel' ? 'flicker' : 'metal',
    };
    secrets.push(secret);
    claim(cell.x, cell.y);
    if (rar === 'legendary' || (rar === 'rare' && rng() < 0.62)) {
      pickups.push({ kind: 'weapon', weapon: rareWeapon(), rarity: rar, secret: secret.id, x: cell.x, y: cell.y });
    } else if (rar === 'rare') {
      pickups.push({ kind: 'armor', rarity: rar, secret: secret.id, x: cell.x, y: cell.y });
      pickups.push({ kind: 'almond', rarity: rar, amount: 2, secret: secret.id, x: cell.x, y: cell.y });
    } else {
      const kind = rng() < 0.5 ? 'almond' : 'armor';
      pickups.push({ kind, rarity: rar, amount: 1, secret: secret.id, x: cell.x, y: cell.y });
    }
    if (secret.hint === 'flicker') {
      const lamp = lights.find((L) => L.x === nb.x && L.y === nb.y);
      if (lamp && lamp.mode === 'on') lamp.mode = 'flicker';
    }
  }

  function spawn(type, count, pred) {
    const out = [];
    const candidates = pool.filter((c) => !taken(c.x, c.y) && pred(c));
    shuffle(rng, candidates);
    for (const c of candidates) {
      if (out.length >= count) break;
      if (out.some((e) => Math.abs(e.x - c.x) + Math.abs(e.y - c.y) < 3)) continue;
      out.push({ type, x: c.x, y: c.y });
      claim(c.x, c.y);
    }
    return out;
  }
  const lightAt = (x, y) => lights.find((L) => L.x === x && L.y === y);
  const enemies = [
    ...spawn('smiler', spec.smilers, (c) => lightAt(c.x, c.y)?.mode === 'off' && c.d > 5),
    ...spawn('hound', spec.hounds, (c) => c.d > 7),
    ...spawn('howler', spec.howlers, (c) => c.d > 6 && degree(level, c.x, c.y) >= 2),
  ];

  let yaw = 0;
  const first = path[1] || exit;
  const a = cellCenter(level, sx, sy);
  const b = cellCenter(level, first.x, first.y);
  yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));

  level.start = { x: sx, y: sy };
  level.exit = exit;
  level.yaw = yaw;
  level.cards = cards;
  level.lights = lights;
  level.pillars = pillars;
  level.boxes = boxes;
  level.pickups = pickups;
  level.secrets = secrets;
  level.enemies = enemies;
  level.rooms = rooms;
  level.dist = dist;
  return level;
}
