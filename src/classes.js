export const CLASS_ORDER = ['wanderer', 'hazmat', 'security', 'scavenger', 'medic', 'lightkeeper'];

export const CLASSES = {
  wanderer: {
    id: 'wanderer',
    name: 'WANDERER',
    ability: 'SPRINT BURST',
    blurb: 'A short hard sprint. Stamina comes back faster.',
    cooldown: 12,
    burst: 2.6,
    burstMul: 1.45,
    staminaRegen: 1.7,
    color: '#c6b15a',
  },
  hazmat: {
    id: 'hazmat',
    name: 'HAZMAT TECH',
    ability: 'GAS CLOUD',
    blurb: 'A cloud that slows whatever walks into it. The dark eats less sanity.',
    cooldown: 14,
    gasTime: 4,
    gasRadius: 3.2,
    sanityMul: 0.65,
    color: '#d2c24a',
  },
  security: {
    id: 'security',
    name: 'SECURITY GUARD',
    ability: 'STUN BATON',
    blurb: 'A short swing that stops an entity. You start the run in armor.',
    cooldown: 8,
    armor: 40,
    stun: 1.25,
    color: '#6a7ab0',
  },
  scavenger: {
    id: 'scavenger',
    name: 'SCAVENGER',
    ability: 'PING',
    blurb: 'Marks nearby supplies and keycards. You find more ammunition.',
    cooldown: 16,
    pingTime: 5,
    pingRadius: 14,
    ammoMul: 1.5,
    color: '#c4884a',
  },
  medic: {
    id: 'medic',
    name: 'MEDIC',
    ability: 'HEAL KIT',
    blurb: 'Drops a kit at your feet. Almond water does more.',
    cooldown: 18,
    kitHeal: 35,
    almondMul: 1.5,
    color: '#e6e6dc',
  },
  lightkeeper: {
    id: 'lightkeeper',
    name: 'LIGHTKEEPER',
    ability: 'FLARE',
    blurb: 'A flare that burns Smilers. The flashlight lasts longer.',
    cooldown: 12,
    flareTime: 6,
    batteryMul: 0.6,
    batteryMax: 130,
    color: '#e08a3a',
  },
};

export function classOf(id) {
  return CLASSES[id] || CLASSES.wanderer;
}
