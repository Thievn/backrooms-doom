import * as THREE from 'three';
import { cellCenter } from './maze.js';

function cloneMap(tex, color) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function makeStandard(maps, { color, roughness, metalness, tile }) {
  const map = cloneMap(maps.map, true);
  map.repeat.set(tile[0], tile[1]);
  const normalMap = maps.normalMap ? cloneMap(maps.normalMap, false) : null;
  if (normalMap) normalMap.repeat.set(tile[0], tile[1]);
  const roughnessMap = maps.roughnessMap ? cloneMap(maps.roughnessMap, false) : null;
  if (roughnessMap) roughnessMap.repeat.set(tile[0], tile[1]);
  const aoMap = maps.aoMap ? cloneMap(maps.aoMap, false) : null;
  if (aoMap) aoMap.repeat.set(tile[0], tile[1]);
  return new THREE.MeshStandardMaterial({
    color,
    map,
    normalMap,
    roughnessMap,
    aoMap,
    roughness,
    metalness,
    normalScale: new THREE.Vector2(0.65, 0.65),
    aoMapIntensity: aoMap ? 0.85 : 0,
  });
}

function pushQuad(buf, a, b, c, d, normal, tile, jitter) {
  const pts = [a, b, c, a, c, d];
  let tangent = [1, 0, 0];
  if (Math.abs(normal[0]) > 0.5) tangent = [0, 0, 1];
  for (const p of pts) {
    buf.pos.push(p[0], p[1], p[2]);
    buf.nor.push(normal[0], normal[1], normal[2]);
    let u;
    let v;
    if (Math.abs(normal[1]) > 0.5) {
      u = p[0] / tile;
      v = p[2] / tile;
    } else if (Math.abs(normal[0]) > 0.5) {
      u = p[2] / tile;
      v = p[1] / tile;
    } else {
      u = p[0] / tile;
      v = p[1] / tile;
    }
    buf.uv.push(u, v);
    const damp = p[1] < 0.35 ? 0.58 : p[1] < 0.85 ? 0.8 : 1;
    const s = damp * jitter;
    buf.col.push(s, s, s * 0.96);
    buf.tan.push(tangent[0], tangent[1], tangent[2], 1);
  }
}

function pushBox(buf, x, y, z, sx, sy, sz, tile, jitter) {
  const x0 = x - sx / 2;
  const x1 = x + sx / 2;
  const y0 = y - sy / 2;
  const y1 = y + sy / 2;
  const z0 = z - sz / 2;
  const z1 = z + sz / 2;
  pushQuad(buf, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], tile, jitter);
  pushQuad(buf, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], tile, jitter);
  pushQuad(buf, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], tile, jitter);
  pushQuad(buf, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], tile, jitter);
  pushQuad(buf, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], tile, jitter);
  pushQuad(buf, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], tile, jitter);
}

function geoFrom(buf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setAttribute('uv2', new THREE.Float32BufferAttribute(buf.uv.slice(), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
  g.setAttribute('tangent', new THREE.Float32BufferAttribute(buf.tan, 4));
  return g;
}

function emptyBuf() {
  return { pos: [], nor: [], uv: [], col: [], tan: [] };
}

export function buildWorld(scene, level, tex, mats) {
  const spec = level.spec;
  const root = new THREE.Group();
  const s = level.cell;
  const ox = -level.W * s * 0.5;
  const oz = -level.H * s * 0.5;
  const Hgt = level.ceiling;
  const thick = 0.2;
  const tile = 1.45;

  const wallMat = makeStandard(mats.wall, {
    color: spec.wall,
    roughness: spec.red ? 0.94 : 0.88,
    metalness: 0,
    tile: [1, 1],
  });
  wallMat.vertexColors = true;
  const floorMat = makeStandard(mats.carpet, {
    color: spec.carpet,
    roughness: spec.red ? 0.92 : 0.72,
    metalness: 0.04,
    tile: [1, 1],
  });
  const ceilMat = makeStandard(mats.ceiling, {
    color: spec.ceilingColor,
    roughness: 0.94,
    metalness: 0,
    tile: [1, 1],
  });
  const cardMat = makeStandard(mats.cardboard, {
    color: 0xc4aa84,
    roughness: 0.9,
    metalness: 0,
    tile: [1, 1],
  });
  const concreteMat = makeStandard(mats.concrete, {
    color: spec.red ? 0x6a5854 : 0xb7aa98,
    roughness: 0.92,
    metalness: 0,
    tile: [1, 1],
  });
  const metalMat = makeStandard(mats.metal, {
    color: 0x3a3a38,
    roughness: 0.42,
    metalness: 0.82,
    tile: [1, 1],
  });

  const walls = emptyBuf();
  const floors = emptyBuf();
  const ceilings = emptyBuf();
  const boxes = emptyBuf();
  const stairs = emptyBuf();
  const aabbs = [];

  const addAabb = (minX, minZ, maxX, maxZ) => aabbs.push({ minX, minZ, maxX, maxZ });

  for (let y = 0; y < level.H; y++) {
    for (let x = 0; x < level.W; x++) {
      const cx = ox + (x + 0.5) * s;
      const cz = oz + (y + 0.5) * s;
      const exit = x === level.exit.x && y === level.exit.y;
      if (!exit) {
        pushQuad(
          floors,
          [cx - s / 2, 0, cz + s / 2],
          [cx + s / 2, 0, cz + s / 2],
          [cx + s / 2, 0, cz - s / 2],
          [cx - s / 2, 0, cz - s / 2],
          [0, 1, 0],
          1.7,
          0.94 + ((x * 13 + y * 7) % 5) * 0.012,
        );
      }
      pushQuad(
        ceilings,
        [cx - s / 2, Hgt, cz - s / 2],
        [cx + s / 2, Hgt, cz - s / 2],
        [cx + s / 2, Hgt, cz + s / 2],
        [cx - s / 2, Hgt, cz + s / 2],
        [0, -1, 0],
        1.15,
        1,
      );
    }
  }

  const secretDoors = new Set(
    (level.secrets || [])
      .filter((sec) => sec.door && !sec.open)
      .map((sec) => `${sec.door.axis}:${sec.door.x},${sec.door.y}`),
  );

  for (let y = 0; y <= level.H; y++) {
    for (let x = 0; x < level.W; x++) {
      if (!level.hWall[y][x]) continue;
      if (secretDoors.has(`h:${x},${y}`)) continue;
      const cx = ox + (x + 0.5) * s;
      const cz = oz + y * s;
      const jitter = 0.9 + ((x * 3 + y * 5) % 7) * 0.015;
      pushBox(walls, cx, Hgt / 2, cz, s + thick, Hgt, thick, tile, jitter);
      addAabb(cx - (s + thick) / 2, cz - thick / 2, cx + (s + thick) / 2, cz + thick / 2);
    }
  }
  for (let y = 0; y < level.H; y++) {
    for (let x = 0; x <= level.W; x++) {
      if (!level.vWall[y][x]) continue;
      if (secretDoors.has(`v:${x},${y}`)) continue;
      const cx = ox + x * s;
      const cz = oz + (y + 0.5) * s;
      const jitter = 0.9 + ((x * 5 + y * 3) % 7) * 0.015;
      pushBox(walls, cx, Hgt / 2, cz, thick, Hgt, s + thick, tile, jitter);
      addAabb(cx - thick / 2, cz - (s + thick) / 2, cx + thick / 2, cz + (s + thick) / 2);
    }
  }

  for (const p of level.pillars) {
    const c = cellCenter(level, p.x, p.y);
    pushBox(walls, c.x, Hgt / 2, c.z, 0.66, Hgt, 0.66, tile, 0.95);
    addAabb(c.x - 0.33, c.z - 0.33, c.x + 0.33, c.z + 0.33);
  }
  for (const b of level.boxes) {
    const c = cellCenter(level, b.x, b.y);
    const bx = c.x + b.ox;
    const bz = c.z + b.oz;
    pushBox(boxes, bx, 0.28, bz, 0.7, 0.56, 0.7, 0.7, 1);
    addAabb(bx - 0.35, bz - 0.35, bx + 0.35, bz + 0.35);
  }

  const secretBlocks = [];
  const secretMovers = [];
  const offMat = concreteMat.clone();
  offMat.color = new THREE.Color(spec.red ? 0x4a3030 : 0xc8b48a);
  for (const sec of level.secrets || []) {
    const cell = cellCenter(level, sec.x, sec.y);
    if ((sec.type === 'panel' || sec.type === 'closet') && sec.door) {
      const horizontal = sec.door.axis === 'h';
      const edge = horizontal
        ? { x: ox + (sec.door.x + 0.5) * s, z: oz + sec.door.y * s }
        : { x: ox + sec.door.x * s, z: oz + (sec.door.y + 0.5) * s };
      const gap = 0.1;
      const height = Hgt - gap;
      const geo = horizontal
        ? new THREE.BoxGeometry(s * 0.92, height, 0.12)
        : new THREE.BoxGeometry(0.12, height, s * 0.92);
      const mesh = new THREE.Mesh(geo, sec.type === 'closet' ? metalMat : offMat);
      mesh.position.set(edge.x, gap + height / 2, edge.z);
      root.add(mesh);
      const block = {
        id: sec.id,
        minX: edge.x - (horizontal ? s * 0.46 : 0.2),
        maxX: edge.x + (horizontal ? s * 0.46 : 0.2),
        minZ: edge.z - (horizontal ? 0.2 : s * 0.46),
        maxZ: edge.z + (horizontal ? 0.2 : s * 0.46),
        gone: false,
      };
      secretBlocks.push(block);
      const normal = horizontal ? [0, 0, sec.y >= sec.door.y ? -1 : 1] : [sec.x >= sec.door.x ? -1 : 1, 0, 0];
      secretMovers.push({
        id: sec.id,
        type: sec.type,
        mesh,
        block,
        base: mesh.position.clone(),
        normal,
        openT: 0,
        opening: false,
        cell,
      });
    } else if (sec.type === 'vent' && sec.door) {
      const horizontal = sec.door.axis === 'h';
      const edge = horizontal
        ? { x: ox + (sec.door.x + 0.5) * s, z: oz + sec.door.y * s }
        : { x: ox + sec.door.x * s, z: oz + (sec.door.y + 0.5) * s };
      const lintelH = Hgt - 1.05;
      const geo = horizontal
        ? new THREE.BoxGeometry(s * 0.96, lintelH, 0.16)
        : new THREE.BoxGeometry(0.16, lintelH, s * 0.96);
      const mesh = new THREE.Mesh(geo, metalMat);
      mesh.position.set(edge.x, 1.05 + lintelH / 2, edge.z);
      root.add(mesh);
      secretBlocks.push({
        id: sec.id,
        vent: true,
        minX: edge.x - (horizontal ? s * 0.48 : 0.22),
        maxX: edge.x + (horizontal ? s * 0.48 : 0.22),
        minZ: edge.z - (horizontal ? 0.22 : s * 0.48),
        maxZ: edge.z + (horizontal ? 0.22 : s * 0.48),
        gone: false,
      });
      secretMovers.push({ id: sec.id, type: 'vent', mesh, cell, opening: false, openT: 1 });
    } else if (sec.type === 'passage') {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.06), offMat);
      plate.position.set(cell.x + s * 0.42, 1.15, cell.z);
      root.add(plate);
      secretMovers.push({ id: sec.id, type: 'passage', mesh: plate, cell, opening: false, openT: 1 });
    }
  }

  const exitC = cellCenter(level, level.exit.x, level.exit.y);
  for (let i = 0; i < 5; i++) {
    const top = 0.04 - i * 0.22;
    pushBox(stairs, exitC.x, top - 0.11, exitC.z - 0.85 + i * 0.36, 1.55, 0.22, 0.38, 1.2, 0.72);
  }
  pushBox(stairs, exitC.x, -1.05, exitC.z + 0.15, 2.4, 0.12, 2.4, 1.2, 0.45);

  const readerMat = new THREE.MeshStandardMaterial({
    color: 0x222018,
    emissive: new THREE.Color(spec.red ? 0xff2218 : 0x8a1a14),
    emissiveIntensity: 0.8,
    roughness: 0.45,
    metalness: 0.6,
  });
  const reader = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.08), readerMat);
  reader.position.set(exitC.x + 0.85, 1.15, exitC.z);

  const wallMesh = new THREE.Mesh(geoFrom(walls), wallMat);
  const floorMesh = new THREE.Mesh(geoFrom(floors), floorMat);
  const ceilMesh = new THREE.Mesh(geoFrom(ceilings), ceilMat);
  const boxMesh = new THREE.Mesh(geoFrom(boxes), cardMat);
  const stairMesh = new THREE.Mesh(geoFrom(stairs), concreteMat);
  root.add(wallMesh, floorMesh, ceilMesh, boxMesh, stairMesh, reader);

  const count = level.lights.length;
  const panelGeo = new THREE.BoxGeometry(1.18, 0.045, 0.34);
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const panels = new THREE.InstancedMesh(panelGeo, panelMat, count);
  const frameGeo = new THREE.BoxGeometry(1.32, 0.03, 0.5);
  const frames = new THREE.InstancedMesh(frameGeo, metalMat, count);
  const glowGeo = new THREE.PlaneGeometry(1.7, 1.7);
  const glowMat = new THREE.MeshBasicMaterial({
    map: tex.glow,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    toneMapped: false,
    opacity: 0.85,
    side: THREE.DoubleSide,
    color: spec.red ? 0xff5544 : 0xfff4d2,
  });
  const glowMax = 20;
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, glowMax);
  glows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  glows.count = 0;
  const dummy = new THREE.Object3D();
  const logical = [];
  level.lights.forEach((L, i) => {
    const c = cellCenter(level, L.x, L.y);
    dummy.position.set(c.x, Hgt - 0.035, c.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    frames.setMatrixAt(i, dummy.matrix);
    dummy.position.y = Hgt - 0.07;
    dummy.updateMatrix();
    panels.setMatrixAt(i, dummy.matrix);
    logical.push({
      x: L.x,
      y: L.y,
      wx: c.x,
      wz: c.z,
      mode: L.mode,
      phase: (L.x * 1.7 + L.y * 2.3) % (Math.PI * 2),
      speed: 9 + ((L.x + L.y) % 5),
      lit: L.mode === 'off' ? 0 : 1,
    });
  });
  root.add(frames, panels, glows);

  const color = new THREE.Color();
  const exitLightPos = new THREE.Vector3(exitC.x, 0.7, exitC.z);

  let crouching = false;

  function blocked(x, z, radius, list) {
    for (const a of list) {
      if (a.gone) continue;
      if (a.vent && crouching) continue;
      const cx = Math.max(a.minX, Math.min(x, a.maxX));
      const cz = Math.max(a.minZ, Math.min(z, a.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  function hits(x, z, radius) {
    const pad = 4;
    const x0 = Math.floor((x - radius) / pad);
    const x1 = Math.floor((x + radius) / pad);
    const z0 = Math.floor((z - radius) / pad);
    const z1 = Math.floor((z + radius) / pad);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = buckets.get(`${ix},${iz}`);
        if (!list) continue;
        for (const a of list) {
          const cx = Math.max(a.minX, Math.min(x, a.maxX));
          const cz = Math.max(a.minZ, Math.min(z, a.maxZ));
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz < radius * radius) return true;
        }
      }
    }
    if (blocked(x, z, radius, secretBlocks)) return true;
    return false;
  }

  const buckets = new Map();
  for (const a of aabbs) {
    const x0 = Math.floor(a.minX / 4);
    const x1 = Math.floor(a.maxX / 4);
    const z0 = Math.floor(a.minZ / 4);
    const z1 = Math.floor(a.maxZ / 4);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const k = `${x},${z}`;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(a);
      }
    }
  }

  function move(x, z, dx, dz, radius) {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.1));
    let cx = x;
    let cz = z;
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      if (!hits(cx + sx, cz, radius)) cx += sx;
      if (!hits(cx, cz + sz, radius)) cz += sz;
    }
    return { x: cx, z: cz };
  }

  function update(time, quality) {
    for (let i = 0; i < logical.length; i++) {
      const L = logical[i];
      let lit = 1;
      if (L.mode === 'off') lit = 0;
      else if (L.mode === 'flicker') {
        const n = Math.sin(time * L.speed + L.phase);
        const spike = Math.sin(time * 23 + L.phase * 4);
        lit = spike > 0.92 ? 0 : n > 0.2 ? 1 : 0.25;
      }
      L.lit = lit;
      if (lit <= 0) color.setHex(0x12100c);
      else color.setHex(spec.light).multiplyScalar(0.25 + lit * 0.75);
      panels.setColorAt(i, color);
    }
    panels.instanceColor.needsUpdate = true;

    const glowBudget = quality === 'low' ? 8 : 18;
    const ranked = logical
      .filter((L) => L.lit > 0.2)
      .sort((a, b) => b.lit - a.lit);
    // nearest is decided by the caller via a focus point stored on the world
    const focus = update.focus || { x: exitC.x, z: exitC.z };
    ranked.sort((a, b) => {
      const da = (a.wx - focus.x) ** 2 + (a.wz - focus.z) ** 2;
      const db = (b.wx - focus.x) ** 2 + (b.wz - focus.z) ** 2;
      return da - db;
    });
    const n = Math.min(glowBudget, ranked.length);
    glows.count = n;
    for (let i = 0; i < n; i++) {
      const L = ranked[i];
      dummy.position.set(L.wx, Hgt - 0.16, L.wz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      const sc = 0.85 + L.lit * 0.35;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      glows.setMatrixAt(i, dummy.matrix);
    }
    glows.instanceMatrix.needsUpdate = true;
    for (const mover of secretMovers) {
      if (!mover.opening || !mover.base) continue;
      mover.openT = Math.min(1, mover.openT + 0.04);
      mover.mesh.position.set(
        mover.base.x + mover.normal[0] * mover.openT * 1.35,
        mover.base.y,
        mover.base.z + mover.normal[2] * mover.openT * 1.35,
      );
    }
    return ranked;
  }
  update.focus = { x: exitC.x, z: exitC.z };

  function lightLevelAt(x, z, flash = 0) {
    let level = spec.ambient * 0.45 + flash;
    for (let i = 0; i < logical.length; i++) {
      const L = logical[i];
      if (L.lit < 0.04) continue;
      const dx = x - L.wx;
      const dz = z - L.wz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 220) continue;
      level += (L.lit * 1.25) / (1 + d2 * 0.2);
    }
    const dx = x - exitC.x;
    const dz = z - exitC.z;
    const ed = dx * dx + dz * dz;
    if (ed < 80) level += 0.35 / (1 + ed * 0.15);
    return Math.max(0, Math.min(1, level));
  }

  scene.add(root);

  return {
    root,
    spec,
    exit: exitC,
    readerMat,
    logical,
    update,
    lightLevelAt,
    hits,
    move,
    setCrouch(v) { crouching = !!v; },
    secrets: secretMovers,
    openSecret(id) {
      const mover = secretMovers.find((m) => m.id === id);
      if (!mover || mover.opening) return false;
      mover.opening = true;
      if (mover.block) mover.block.gone = true;
      return true;
    },
    raySecret(x, z, dx, dz) {
      let best = null;
      let bestT = 4.2;
      for (const mover of secretMovers) {
        if (mover.type !== 'panel' || mover.opening) continue;
        const sec = (level.secrets || []).find((s) => s.id === mover.id);
        if (!sec?.door) continue;
        const door = sec.door;
        let t = null;
        if (door.axis === 'v') {
          if (Math.abs(dx) < 1e-5) continue;
          t = (ox + door.x * s - x) / dx;
          const hz = z + dz * t;
          const z0 = oz + door.y * s;
          if (hz < z0 - 0.15 || hz > z0 + s + 0.15) continue;
        } else {
          if (Math.abs(dz) < 1e-5) continue;
          t = (oz + door.y * s - z) / dz;
          const hx = x + dx * t;
          const x0 = ox + door.x * s;
          if (hx < x0 - 0.15 || hx > x0 + s + 0.15) continue;
        }
        if (t > 0.15 && t < bestT) {
          bestT = t;
          best = sec;
        }
      }
      return best ? { secret: best, t: bestT } : null;
    },
    nearestSecret(x, z, yaw) {
      let best = null;
      let bestD = 1.65;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (const mover of secretMovers) {
        if (mover.type === 'passage' || mover.type === 'vent') continue;
        if (mover.opening) continue;
        const px = mover.base ? mover.base.x : mover.cell.x;
        const pz = mover.base ? mover.base.z : mover.cell.z;
        const dx = px - x;
        const dz = pz - z;
        const dist = Math.hypot(dx, dz);
        if (dist > bestD) continue;
        if (dist > 0.2 && (dx / dist) * fx + (dz / dist) * fz < 0.35) continue;
        bestD = dist;
        best = (level.secrets || []).find((s) => s.id === mover.id) || null;
      }
      return best;
    },
    exitLightPos,
    dispose() {
      scene.remove(root);
      root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material && obj.material !== glowMat) {
          const m = obj.material;
          if (m.map && m.map !== tex.glow) m.map.dispose?.();
          m.normalMap?.dispose?.();
          m.roughnessMap?.dispose?.();
          m.aoMap?.dispose?.();
          m.dispose?.();
        }
      });
      glowMat.dispose();
    },
  };
}
