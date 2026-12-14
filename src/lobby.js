import * as THREE from 'three';
import { CLASS_ORDER, CLASSES } from './classes.js';

function cloneMap(tex, color) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function makeMat(maps, { color, roughness, metalness, repeat }) {
  const map = cloneMap(maps.map, true);
  map.repeat.set(repeat[0], repeat[1]);
  const normalMap = maps.normalMap ? cloneMap(maps.normalMap, false) : null;
  if (normalMap) normalMap.repeat.set(repeat[0], repeat[1]);
  const roughnessMap = maps.roughnessMap ? cloneMap(maps.roughnessMap, false) : null;
  if (roughnessMap) roughnessMap.repeat.set(repeat[0], repeat[1]);
  return new THREE.MeshStandardMaterial({
    color,
    map,
    normalMap,
    roughnessMap,
    roughness,
    metalness,
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
}

function namePlate(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#161208';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#e2c56a';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#f6e7b0';
  g.font = '64px "Special Elite", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.23),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
  );
}

function box(mat, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

export function buildLobby(scene, textures, maps, manifest) {
  const root = new THREE.Group();
  const ceiling = 2.72;
  const hx = 7.4;
  const hz = 5.4;
  const thick = 0.28;

  const wallMat = makeMat(maps.wall, { color: 0xe2c56a, roughness: 0.88, metalness: 0, repeat: [6, 2] });
  const floorMat = makeMat(maps.carpet, { color: 0xf0e2c6, roughness: 0.74, metalness: 0.04, repeat: [8, 6] });
  const ceilMat = makeMat(maps.ceiling, { color: 0xe6e0d2, roughness: 0.94, metalness: 0, repeat: [8, 6] });
  const metalMat = makeMat(maps.metal, { color: 0x3a3a38, roughness: 0.4, metalness: 0.82, repeat: [1, 1] });
  const cardMat = makeMat(maps.cardboard, { color: 0xc4aa84, roughness: 0.9, metalness: 0, repeat: [1, 1] });
  const concreteMat = makeMat(maps.concrete, { color: 0xb7aa98, roughness: 0.9, metalness: 0, repeat: [2, 1] });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.geometry.setAttribute('uv2', floor.geometry.attributes.uv);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = ceiling;

  root.add(floor, ceil);
  root.add(box(wallMat, hx * 2 + thick, ceiling, thick, 0, ceiling / 2, -hz));
  root.add(box(wallMat, hx * 2 + thick, ceiling, thick, 0, ceiling / 2, hz));
  root.add(box(wallMat, thick, ceiling, hz * 2, -hx, ceiling / 2, 0));
  root.add(box(wallMat, thick, ceiling, hz * 2, hx, ceiling / 2, 0));

  const aabbs = [
    { minX: -hx - 1, maxX: hx + 1, minZ: -hz - thick, maxZ: -hz },
    { minX: -hx - 1, maxX: hx + 1, minZ: hz, maxZ: hz + thick },
    { minX: -hx - thick, maxX: -hx, minZ: -hz - 1, maxZ: hz + 1 },
    { minX: hx, maxX: hx + thick, minZ: -hz - 1, maxZ: hz + 1 },
  ];

  // Break table and a pair of seats.
  root.add(box(cardMat, 2.2, 0.12, 1.05, 0.4, 0.72, 0.2));
  root.add(box(metalMat, 0.08, 0.7, 0.08, -0.55, 0.35, -0.2));
  root.add(box(metalMat, 0.08, 0.7, 0.08, 1.35, 0.35, -0.2));
  root.add(box(metalMat, 0.08, 0.7, 0.08, -0.55, 0.35, 0.6));
  root.add(box(metalMat, 0.08, 0.7, 0.08, 1.35, 0.35, 0.6));
  root.add(box(concreteMat, 0.55, 0.46, 0.55, -1.3, 0.23, 0.15));
  root.add(box(concreteMat, 0.55, 0.46, 0.55, 2.1, 0.23, 0.2));
  aabbs.push({ minX: -0.8, maxX: 1.6, minZ: -0.4, maxZ: 0.85 });

  // Door into the halls, set into the far wall.
  const doorZ = -hz + 0.2;
  root.add(box(metalMat, 1.7, 2.35, 0.12, 0, 1.2, doorZ));
  root.add(box(concreteMat, 1.15, 2.05, 0.16, 0, 1.05, doorZ + 0.02));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xc6b15a });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), lampMat);
  lamp.position.set(0.95, 1.7, doorZ + 0.08);
  root.add(lamp);
  const door = { x: 0, z: doorZ + 0.9 };

  // Ready board.
  const board = { x: 5.6, z: 0.4 };
  root.add(box(metalMat, 0.12, 1.7, 1.15, board.x, 1.35, board.z));
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xc6b15a });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), screenMat);
  screen.position.set(board.x - 0.08, 1.4, board.z);
  screen.rotation.y = -Math.PI / 2;
  root.add(screen);
  aabbs.push({ minX: board.x - 0.3, maxX: board.x + 0.3, minZ: board.z - 0.7, maxZ: board.z + 0.7 });

  const mannequins = [];
  CLASS_ORDER.forEach((id, i) => {
    const tex = textures[manifest.mannequins[id]].clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const aspect = 54 / 120;
    const h = 1.82;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(h * aspect, h),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    const z = -1.6 + i * 1.15;
    const x = -6.15;
    mesh.position.set(x, h / 2, z);
    mesh.rotation.y = Math.PI / 2;
    root.add(mesh);
    const mark = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.04, 0.7),
      new THREE.MeshStandardMaterial({
        color: CLASSES[id].color,
        emissive: CLASSES[id].color,
        emissiveIntensity: 0.35,
        roughness: 0.5,
      }),
    );
    mark.position.set(x + 0.55, 0.02, z);
    root.add(mark);
    const plate = namePlate(CLASSES[id].name);
    plate.position.set(x + 0.15, 2.08, z);
    plate.rotation.y = Math.PI / 2;
    root.add(plate);
    aabbs.push({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.28, maxZ: z + 0.28 });
    mannequins.push({ id, x: x + 0.7, z, mesh });
  });

  const fixtures = [
    { x: -3.2, z: -2.2, mode: 'on' },
    { x: 3.2, z: -2.2, mode: 'flicker' },
    { x: -3.2, z: 2.4, mode: 'on' },
    { x: 3.2, z: 2.4, mode: 'on' },
  ];
  const panelGeo = new THREE.BoxGeometry(1.2, 0.05, 0.36);
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const panels = new THREE.InstancedMesh(panelGeo, panelMat, fixtures.length);
  const frameGeo = new THREE.BoxGeometry(1.35, 0.03, 0.52);
  const frames = new THREE.InstancedMesh(frameGeo, metalMat, fixtures.length);
  const dummy = new THREE.Object3D();
  const logical = fixtures.map((L, i) => {
    dummy.position.set(L.x, ceiling - 0.16, L.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    frames.setMatrixAt(i, dummy.matrix);
    dummy.position.y = ceiling - 0.22;
    dummy.updateMatrix();
    panels.setMatrixAt(i, dummy.matrix);
    return { ...L, wx: L.x, wz: L.z, phase: i * 1.7, speed: 8 + i, lit: 1 };
  });
  root.add(frames, panels);
  const color = new THREE.Color();

  function hits(x, z, radius) {
    for (const a of aabbs) {
      const cx = Math.max(a.minX, Math.min(x, a.maxX));
      const cz = Math.max(a.minZ, Math.min(z, a.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  function move(x, z, dx, dz, radius) {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.1));
    let cx = x;
    let cz = z;
    for (let i = 0; i < steps; i++) {
      if (!hits(cx + dx / steps, cz, radius)) cx += dx / steps;
      if (!hits(cx, cz + dz / steps, radius)) cz += dz / steps;
    }
    return { x: cx, z: cz };
  }

  function update(time) {
    logical.forEach((L, i) => {
      let lit = 1;
      if (L.mode === 'flicker') {
        const n = Math.sin(time * L.speed + L.phase);
        lit = n > 0.2 ? 1 : 0.2;
      }
      L.lit = lit;
      color.setHex(lit > 0.5 ? 0xfff1cc : 0x3a3420);
      panels.setColorAt(i, color);
    });
    if (panels.instanceColor) panels.instanceColor.needsUpdate = true;
    const focus = update.focus || { x: 0, z: 0 };
    return logical.slice().sort((a, b) => {
      const da = (a.wx - focus.x) ** 2 + (a.wz - focus.z) ** 2;
      const db = (b.wx - focus.x) ** 2 + (b.wz - focus.z) ** 2;
      return da - db;
    });
  }
  update.focus = { x: 0, z: 2 };

  function lightLevelAt(x, z, flash = 0) {
    let level = 0.12 + flash;
    for (const L of logical) {
      const d2 = (x - L.wx) ** 2 + (z - L.wz) ** 2;
      level += (L.lit * 1.2) / (1 + d2 * 0.18);
    }
    return Math.max(0, Math.min(1, level));
  }

  scene.add(root);
  return {
    kind: 'lobby',
    root,
    ceiling,
    door,
    board,
    mannequins,
    lampMat,
    screenMat,
    spawn: { x: 0.2, z: 3.5, yaw: 0 },
    move,
    hits,
    update,
    lightLevelAt,
    dispose() {
      scene.remove(root);
      root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
    },
  };
}
