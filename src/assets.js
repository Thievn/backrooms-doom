import { TextureLoader } from 'three';
import { createMusicPlayer } from './music.js';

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
  let musicIndex = { tracks: [] };
  try {
    const musicRes = await fetch(assetUrl('assets/music/music.json'));
    if (musicRes.ok) musicIndex = await musicRes.json();
  } catch (err) {
    console.warn(err);
  }
  const musicTracks = Array.isArray(musicIndex.tracks) ? musicIndex.tracks : [];
  const total = paths.size + sounds.length + musicTracks.length;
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

  const music = [];
  await Promise.all(musicTracks.map(async (entry) => {
    const id = entry.id;
    try {
      const res = await fetch(assetUrl(`assets/music/${entry.file}`));
      if (!res.ok) throw new Error(`Missing music ${entry.file}`);
      const raw = await res.arrayBuffer();
      music.push({
        id,
        buffer: await audioCtx.decodeAudioData(raw.slice(0)),
        loop: entry.loop !== false,
      });
    } catch (err) {
      console.warn(err);
    }
    tick(id || entry.file);
  }));

  const rigs = {};
  await Promise.all(Object.entries(manifest.weapons).map(async ([id, def]) => {
    if (!def.rig) return;
    try {
      const res = await fetch(assetUrl(`assets/${def.rig}`));
      if (!res.ok) throw new Error(`Missing rig ${def.rig}`);
      const rig = await res.json();
      const base = def.rig.replace(/[^/]+$/, '');
      const images = {};
      await Promise.all((rig.layers || []).map(async (layer) => {
        const img = await loadImage(assetUrl(`assets/${base}${layer.file}`));
        images[layer.name] = img;
      }));
      if (!Object.keys(images).length) throw new Error(`No layers for ${id}`);
      rigs[id] = { rig, images };
    } catch (err) {
      console.warn(err);
    }
  }));

  return { textures, buffers, loops, music, rigs };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Missing image ${url}`));
    img.src = url;
  });
}

export function attachMusic(audio, tracks) {
  const player = createMusicPlayer(audio);
  player.setTracks(tracks);
  audio.musicPlayer = player;
  return player;
}
