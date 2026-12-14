const KEY = 'level-zero-settings';
const BEST = 'level-zero-best';

export const DEFAULTS = {
  sensitivity: 1,
  invertY: false,
  fov: 82,
  volume: 0.85,
  sfx: 1,
  ambience: 0.75,
  music: 0.7,
  quality: 'medium',
  touch: 'auto',
  touchLook: 1.2,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function loadBest() {
  const n = Number(localStorage.getItem(BEST) || 0);
  return Number.isFinite(n) ? n : 0;
}

export function saveBest(score) {
  const best = Math.max(loadBest(), score | 0);
  localStorage.setItem(BEST, String(best));
  return best;
}

export function coarsePointer() {
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
  return !!(coarse || navigator.maxTouchPoints > 0);
}

export function touchEnabled(settings) {
  if (settings?.touch === 'on') return true;
  if (settings?.touch === 'off') return false;
  return coarsePointer();
}

export function pixelRatioFor(quality, touch = false) {
  const dpr = window.devicePixelRatio || 1;
  if (touch) {
    if (quality === 'high') return Math.min(1.15, dpr);
    if (quality === 'low') return Math.min(0.7, dpr);
    return Math.min(1, dpr);
  }
  if (quality === 'low') return Math.min(1, dpr) * 0.8;
  if (quality === 'high') return Math.min(1.5, dpr);
  return Math.min(1.15, dpr);
}
