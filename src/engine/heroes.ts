// Hero definitions. Heroes are deployed on fixed hero spots and fight on their own.

import type { HeroDef } from './types';

export const HERO_DEFS: Record<string, HeroDef> = {
  kael: {
    id: 'kael',
    name: 'Kael',
    title: 'The Vanguard',
    description: 'Melee fighter who blocks the front line with brutal area strikes.',
    color: 0xd06a3c,
    attack: {
      damage: 16,
      attackRate: 1.0,
      range: 4.5,
      damageType: 'physical',
      canHitFlying: false,
    },
    abilities: [
      {
        id: 'whirlwind',
        name: 'Whirlwind',
        description: 'Spin strike: heavy physical damage and a short stagger-slow to all enemies nearby.',
        cooldown: 18,
        effect: { kind: 'aoeDamage', damageType: 'physical', damage: 55, radius: 6, slowPower: 0.6, slowDuration: 2.5 },
      },
      {
        id: 'rally',
        name: 'Rally Cry',
        description: 'Belt out a war cry that strengthens every tower near Kael for a while.',
        cooldown: 25,
        effect: { kind: 'towerBuff', mult: 0.5, duration: 10 },
      },
    ],
  },
  lyra: {
    id: 'lyra',
    name: 'Lyra',
    title: 'Starcaller',
    description: 'Ranged arcane support who picks off stragglers and bends time.',
    color: 0x8a5fe0,
    attack: {
      damage: 13,
      attackRate: 1.2,
      range: 9,
      damageType: 'magic',
      canHitFlying: true,
    },
    abilities: [
      {
        id: 'starfall',
        name: 'Starfall',
        description: 'Call down a meteor burst: heavy magic damage around Lyra.',
        cooldown: 20,
        effect: { kind: 'aoeDamage', damageType: 'magic', damage: 80, radius: 7 },
      },
      {
        id: 'timewarp',
        name: 'Time Warp',
        description: 'Slow every enemy on the field to a crawl for several seconds.',
        cooldown: 40,
        effect: { kind: 'globalSlow', slowPower: 0.55, duration: 6 },
      },
    ],
  },
};

export const HERO_IDS = Object.keys(HERO_DEFS);