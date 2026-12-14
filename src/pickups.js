import * as THREE from 'three';
import { cellCenter } from './maze.js';
import { CARD_COLORS } from './balance.js';

function bobGroup(mesh, phase) {
  mesh.userData.phase = phase;
  mesh.userData.baseY = mesh.position.y;
  return mesh;
}

export function createPickups(level, textures, manifest) {
  const root = new THREE.Group();
  const items = [];

  const makeWeapon = (id, x, y, z) => {
    const def = manifest.weapons[id];
    const tex = textures[def.world || def.sheet].clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const cols = def.world ? 1 : def.columns;
    tex.repeat.set(1 / cols, 1);
    tex.offset.set(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.05,
      fog: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const h = 0.55;
    const aspect = def.world ? 1 : def.frameWidth / def.frameHeight;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), mat);
    mesh.position.set(x, 0.7, z);
    return bobGroup(mesh, Math.random() * 6);
  };

  for (const p of level.pickups) {
    const c = cellCenter(level, p.x, p.y);
    let mesh;
    if (p.kind === 'weapon') {
      mesh = makeWeapon(p.weapon, c.x, 0, c.z);
    } else if (p.kind === 'card') {
      const color = new THREE.Color(CARD_COLORS[p.color] || '#e2c56a');
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.55,
      });
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.24), mat);
      mesh.position.set(c.x, 0.7, c.z);
      bobGroup(mesh, p.color);
    } else if (p.kind === 'almond') {
      mesh = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.085, 0.28, 12),
        new THREE.MeshStandardMaterial({ color: 0xd7e2ad, roughness: 0.22, metalness: 0.05 }),
      );
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.045, 0.06, 10),
        new THREE.MeshStandardMaterial({ color: 0xf2f0e4, roughness: 0.4, metalness: 0.1 }),
      );
      cap.position.y = 0.16;
      mesh.add(body, cap);
      mesh.position.set(c.x, 0.55, c.z);
      bobGroup(mesh, 1);
    } else if (p.kind === 'battery') {
      mesh = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10),
        new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.45, metalness: 0.4 }),
      );
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10),
        new THREE.MeshStandardMaterial({ color: 0xe2c56a, emissive: 0x6a5a20, emissiveIntensity: 0.4, roughness: 0.4 }),
      );
      mesh.add(body, band);
      mesh.position.set(c.x, 0.5, c.z);
      bobGroup(mesh, 2);
    } else {
      const map = {
        health: { size: [0.36, 0.22, 0.28], color: 0xd8d0c2, emissive: 0x661818, ei: 0.18 },
        armor: { size: [0.42, 0.32, 0.14], color: 0x3e628c, emissive: 0x102030, ei: 0.15 },
        bullets: { size: [0.28, 0.16, 0.2], color: 0x6d8a48, emissive: 0x203010, ei: 0.1 },
        shells: { size: [0.3, 0.16, 0.22], color: 0x8d4034, emissive: 0x401008, ei: 0.12 },
      }[p.kind];
      const mat = new THREE.MeshStandardMaterial({
        color: map.color,
        emissive: map.emissive,
        emissiveIntensity: map.ei,
        roughness: 0.62,
        metalness: 0.12,
        map: p.kind === 'health' || p.kind === 'bullets' || p.kind === 'shells' ? textures['textures/cardboard_Color.jpg'] : null,
      });
      if (mat.map) {
        mat.map = mat.map.clone();
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
      }
      mesh = new THREE.Mesh(new THREE.BoxGeometry(...map.size), mat);
      mesh.position.set(c.x, 0.45 + map.size[1] / 2, c.z);
      if (p.kind === 'health') {
        const cross = new THREE.MeshStandardMaterial({ color: 0xffe8e8, emissive: 0xff3030, emissiveIntensity: 0.7, roughness: 0.4 });
        const a = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.05), cross);
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.16), cross);
        a.position.y = map.size[1] / 2 + 0.01;
        b.position.y = a.position.y;
        mesh.add(a, b);
      }
      bobGroup(mesh, Math.random() * 4);
    }
    root.add(mesh);
    items.push({ ...p, mesh, x: c.x, z: c.z, taken: false });
  }

  function addItem(p, x, z) {
    let mesh;
    if (p.kind === 'weapon') {
      mesh = makeWeapon(p.weapon, x, 0, z);
      mesh.position.set(x, 0.7, z);
    } else if (p.kind === 'almond') {
      mesh = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.085, 0.28, 12),
        new THREE.MeshStandardMaterial({ color: 0xd7e2ad, roughness: 0.22, metalness: 0.05 }),
      );
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.045, 0.06, 10),
        new THREE.MeshStandardMaterial({ color: 0xf2f0e4, roughness: 0.4, metalness: 0.1 }),
      );
      cap.position.y = 0.16;
      mesh.add(body, cap);
      mesh.position.set(x, 0.55, z);
      bobGroup(mesh, 1);
    } else {
      const map = {
        health: { size: [0.36, 0.22, 0.28], color: 0xd8d0c2, emissive: 0x661818, ei: 0.18 },
        armor: { size: [0.42, 0.32, 0.14], color: 0x3e628c, emissive: 0x102030, ei: 0.15 },
        bullets: { size: [0.28, 0.16, 0.2], color: 0x6d8a48, emissive: 0x203010, ei: 0.1 },
        shells: { size: [0.3, 0.16, 0.22], color: 0x8d4034, emissive: 0x401008, ei: 0.12 },
      }[p.kind] || { size: [0.28, 0.16, 0.2], color: 0x6d8a48, emissive: 0x203010, ei: 0.1 };
      const mat = new THREE.MeshStandardMaterial({
        color: map.color,
        emissive: map.emissive,
        emissiveIntensity: map.ei,
        roughness: 0.62,
        metalness: 0.12,
      });
      mesh = new THREE.Mesh(new THREE.BoxGeometry(...map.size), mat);
      mesh.position.set(x, 0.45 + map.size[1] / 2, z);
      bobGroup(mesh, Math.random() * 4);
    }
    root.add(mesh);
    const item = { ...p, mesh, x, z, taken: false };
    items.push(item);
    return item;
  }

  return {
    root,
    items,
    spawnAt(kind, x, z, extra = {}) {
      return addItem({ kind, ...extra }, x, z);
    },
    update(time, cam) {
      for (const item of items) {
        if (item.taken) continue;
        const ph = item.mesh.userData.phase || 0;
        const base = item.mesh.userData.baseY ?? item.mesh.position.y;
        item.mesh.position.y = base + Math.sin(time * 2 + ph) * 0.06;
        if (item.kind === 'weapon') {
          item.mesh.rotation.y = Math.atan2(cam.position.x - item.x, cam.position.z - item.z);
        } else {
          item.mesh.rotation.y = time * 0.7 + ph;
        }
      }
    },
  };
}
