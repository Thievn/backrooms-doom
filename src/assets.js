import { TextureLoader } from 'three';

export function assetUrl(path) {
  const base = import.meta.env.BASE_URL || './';
  return `${base}${String(path).replace(/^\//, '')}`;
}

export async function loadAll(manifest, audioCtx, onProgress) {
  const loader = new TextureLoader();
  const paths = new Set();
  for (const mat of Object.values(manifest.materials)) {
    for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
      if (mat[key]) paths.add(mat[key]);
    }
  }
  for (const w of Object.values(manifest.weapons)) {
    paths.add(w.sheet);
    if (w.viewSheet) paths.add(w.viewSheet);
    if (w.world) paths.add(w.world);
    if (w.parts) for (const part of Object.values(w.parts)) paths.add(part.sheet);
  }
  for (const e of Object.values(manifest.enemies)) paths.add(e.sheet);
  for (const fx of Object.values(manifest.fx)) paths.add(fx);
  if (manifest.faces) for (const face of Object.values(manifest.faces)) paths.add(face.sheet);
  if (manifest.mannequins) for (const sheet of Object.values(manifest.mannequins)) paths.add(sheet);
  const sfxRes = await fetch(assetUrl('assets/sfx/sfx.json'));
  if (!sfxRes.ok) throw new Error('sfx.json missing');
  const sfxIndex = await sfxRes.json();
  const sounds = sfxIndex.sounds.map((entry) => [entry.file.replace(/\.mp3$/i, ''), `sfx/${entry.file}`, !!entry.loop]);
  sounds.push(['melee', 'audio/melee.ogg', false]);
  const total = paths.size + sounds.length;
  let done = 0;
  const tick = (label) => {
    done++;
    onProgress?.(done / total, label);
  };

  const textures = {};
  await Promise.all([...paths].map(async (path) => {
    const tex = await loader.loadAsync(assetUrl(`assets/${path}`));
    textures[path] = tex;
    tick(path);
  }));

  const buffers = {};
  const loops = {};
  await Promise.all(sounds.map(async ([name, path, loop]) => {
    try {
      const res = await fetch(assetUrl(`assets/${path}`));
      if (!res.ok) throw new Error(`Missing sound ${path}`);
      const raw = await res.arrayBuffer();
      buffers[name] = await audioCtx.decodeAudioData(raw.slice(0));
      loops[name] = loop;
    } catch (err) {
      console.warn(err);
      buffers[name] = null;
    }
    tick(name);
  }));

  return { textures, buffers, loops };
}
