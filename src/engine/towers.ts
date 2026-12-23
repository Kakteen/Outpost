// Tower definitions: 7 towers, each with 3 levels and a branching specialization
// chosen at level 3. Stats are per-level; branches apply partial overrides.

import type { DamageType, TowerBranch, TowerDef, TowerStats } from './types';

function stats(partial: Partial<TowerStats>): TowerStats {
  return {
    damage: partial.damage ?? 0,
    attackRate: partial.attackRate ?? 1,
    range: partial.range ?? 10,
    splashRadius: partial.splashRadius ?? 0,
    chains: partial.chains ?? 0,
    slowPower: partial.slowPower ?? 1,
    slowDuration: partial.slowDuration ?? 0,
    dotDps: partial.dotDps ?? 0,
    dotDuration: partial.dotDuration ?? 0,
    buffDamageMult: partial.buffDamageMult ?? 0,
    buffRange: partial.buffRange ?? 0,
    projectileSpeed: partial.projectileSpeed ?? 14,
    canHitFlying: partial.canHitFlying ?? true,
    critChance: partial.critChance ?? 0,
    critMult: partial.critMult ?? 1,
  };
}

export const TOWER_DEFS: Record<string, TowerDef> = {
  archer: {
    id: 'archer',
    name: 'Archer Post',
    description: 'Reliable single-target physical damage. Hits flying enemies.',
    damageType: 'physical',
    cost: 70,
    sellRatio: 0.6,
    color: 0xc9a227,
    levels: [
      stats({ damage: 9, attackRate: 1.4, range: 11, projectileSpeed: 22 }),
      stats({ damage: 15, attackRate: 1.6, range: 12, projectileSpeed: 24 }),
      stats({ damage: 24, attackRate: 1.8, range: 13, projectileSpeed: 26 }),
    ],
    upgradeCosts: [55, 90],
    branches: [
      {
        id: 'precision',
        name: 'Precision Marks',
        description: 'High damage, critical hits, longer range. Slower firing.',
        meshAccent: 'scope',
        branchCost: 120,
        stats: { damage: 42, attackRate: 1.2, range: 16, critChance: 0.25, critMult: 2.5, projectileSpeed: 30 },
      },
      {
        id: 'rapid',
        name: 'Rapid Volley',
        description: 'Very fast firing, moderate damage. Great against swarms.',
        meshAccent: 'quiver',
        branchCost: 110,
        stats: { damage: 18, attackRate: 3.4, range: 13, projectileSpeed: 28 },
      },
    ],
  },
  cannon: {
    id: 'cannon',
    name: 'Bombard',
    description: 'Splash damage in a blast radius. Cannot hit flying enemies.',
    damageType: 'physical',
    cost: 140,
    sellRatio: 0.6,
    color: 0x5a6773,
    levels: [
      stats({ damage: 26, attackRate: 0.55, range: 10, splashRadius: 3.2, canHitFlying: false, projectileSpeed: 10 }),
      stats({ damage: 42, attackRate: 0.65, range: 11, splashRadius: 3.8, canHitFlying: false, projectileSpeed: 11 }),
      stats({ damage: 64, attackRate: 0.75, range: 12, splashRadius: 4.4, canHitFlying: false, projectileSpeed: 12 }),
    ],
    upgradeCosts: [100, 160],
    branches: [
      {
        id: 'mortar',
        name: 'Siege Mortar',
        description: 'Huge blast radius, slower shells. Crowd control.',
        meshAccent: 'wide',
        branchCost: 140,
        stats: { damage: 90, attackRate: 0.5, range: 14, splashRadius: 6.5, projectileSpeed: 9 },
      },
      {
        id: 'shrapnel',
        name: 'Shrapnel Loader',
        description: 'Faster reload and burning shards (fire DoT).',
        meshAccent: 'flame',
        branchCost: 130,
        stats: { damage: 70, attackRate: 1.0, range: 12, splashRadius: 4.6, dotDps: 8, dotDuration: 3, projectileSpeed: 13 },
      },
    ],
  },
  mage: {
    id: 'mage',
    name: 'Arcanist',
    description: 'Magic bolts ignore armor but are weakened by magic resist.',
    damageType: 'magic',
    cost: 110,
    sellRatio: 0.6,
    color: 0x7a5fd0,
    levels: [
      stats({ damage: 14, attackRate: 1.1, range: 10, projectileSpeed: 16 }),
      stats({ damage: 22, attackRate: 1.2, range: 11, projectileSpeed: 18 }),
      stats({ damage: 34, attackRate: 1.3, range: 12, projectileSpeed: 20 }),
    ],
    upgradeCosts: [85, 130],
    branches: [
      {
        id: 'pyromancer',
        name: 'Pyromancer',
        description: 'Fire bolts that set enemies burning (fire DoT).',
        meshAccent: 'ember',
        branchCost: 120,
        stats: { damage: 40, attackRate: 1.2, range: 12, dotDps: 12, dotDuration: 4, projectileSpeed: 18 },
      },
      {
        id: 'sage',
        name: 'Void Sage',
        description: 'Piercing bolts that shred magic resist and crit.',
        meshAccent: 'void',
        branchCost: 130,
        stats: { damage: 55, attackRate: 1.1, range: 13, critChance: 0.3, critMult: 2.0, projectileSpeed: 22 },
      },
    ],
  },
  frost: {
    id: 'frost',
    name: 'Rime Shard',
    description: 'Chills enemies, slowing them down. Small damage.',
    damageType: 'frost',
    cost: 100,
    sellRatio: 0.6,
    color: 0x6fc3e8,
    levels: [
      stats({ damage: 6, attackRate: 1.0, range: 9, slowPower: 0.75, slowDuration: 2.2, projectileSpeed: 15 }),
      stats({ damage: 10, attackRate: 1.1, range: 10, slowPower: 0.68, slowDuration: 2.6, projectileSpeed: 16 }),
      stats({ damage: 16, attackRate: 1.2, range: 11, slowPower: 0.6, slowDuration: 3.0, projectileSpeed: 17 }),
    ],
    upgradeCosts: [80, 120],
    branches: [
      {
        id: 'cryo',
        name: 'Cryo Prism',
        description: 'Strong slow, refreshed on every hit. Freezing lock-down.',
        meshAccent: 'prism',
        branchCost: 115,
        stats: { damage: 22, attackRate: 1.3, range: 12, slowPower: 0.45, slowDuration: 3.5 },
      },
      {
        id: 'glacial',
        name: 'Glacial Mortar',
        description: 'Splash frost shells that slow whole groups.',
        meshAccent: 'glacial',
        branchCost: 125,
        stats: { damage: 34, attackRate: 0.6, range: 12, splashRadius: 5, slowPower: 0.6, slowDuration: 3.2, projectileSpeed: 12 },
      },
    ],
  },
  storm: {
    id: 'storm',
    name: 'Tesla Coil',
    description: 'Chain lightning arcs between enemies. Instant, no travel.',
    damageType: 'magic',
    cost: 150,
    sellRatio: 0.6,
    color: 0x4fd0e8,
    levels: [
      stats({ damage: 12, attackRate: 1.0, range: 10, chains: 3 }),
      stats({ damage: 19, attackRate: 1.1, range: 11, chains: 4 }),
      stats({ damage: 28, attackRate: 1.2, range: 12, chains: 5 }),
    ],
    upgradeCosts: [110, 170],
    branches: [
      {
        id: 'overload',
        name: 'Overload Core',
        description: 'Far more chains and higher damage. Storm of arcs.',
        meshAccent: 'overload',
        branchCost: 145,
        stats: { damage: 40, attackRate: 1.3, range: 13, chains: 8 },
      },
      {
        id: 'focus',
        name: 'Focused Beam',
        description: 'Fewer chains, massive damage on the primary target.',
        meshAccent: 'beam',
        branchCost: 135,
        stats: { damage: 85, attackRate: 1.1, range: 14, chains: 2, critChance: 0.2, critMult: 2.0 },
      },
    ],
  },
  venom: {
    id: 'venom',
    name: 'Venom Court',
    description: 'Poison darts that stack damage-over-time. Ignores armor.',
    damageType: 'poison',
    cost: 120,
    sellRatio: 0.6,
    color: 0x7ad04f,
    levels: [
      stats({ damage: 4, attackRate: 0.9, range: 10, dotDps: 6, dotDuration: 4, projectileSpeed: 16 }),
      stats({ damage: 6, attackRate: 1.0, range: 11, dotDps: 10, dotDuration: 5, projectileSpeed: 17 }),
      stats({ damage: 9, attackRate: 1.1, range: 12, dotDps: 15, dotDuration: 6, projectileSpeed: 18 }),
    ],
    upgradeCosts: [90, 140],
    branches: [
      {
        id: 'toxic',
        name: 'Toxic Cloud',
        description: 'Poison mist splashes a wide area with long-lasting venom.',
        meshAccent: 'cloud',
        branchCost: 130,
        stats: { damage: 10, attackRate: 0.8, range: 12, splashRadius: 4.5, dotDps: 20, dotDuration: 7 },
      },
      {
        id: 'plague',
        name: 'Plaguebearer',
        description: 'Deadly fast darts; kills stack venom rapidly.',
        meshAccent: 'plague',
        branchCost: 120,
        stats: { damage: 16, attackRate: 1.6, range: 13, dotDps: 26, dotDuration: 6 },
      },
    ],
  },
  warhall: {
    id: 'warhall',
    name: 'War Hall',
    description: 'Does not attack. Buffs damage of nearby towers.',
    damageType: 'physical',
    cost: 130,
    sellRatio: 0.6,
    color: 0xd08a3c,
    levels: [
      stats({ buffDamageMult: 0.2, buffRange: 8, attackRate: 0 }),
      stats({ buffDamageMult: 0.3, buffRange: 9.5, attackRate: 0 }),
      stats({ buffDamageMult: 0.45, buffRange: 11, attackRate: 0 }),
    ],
    upgradeCosts: [95, 150],
    branches: [
      {
        id: 'council',
        name: 'War Council',
        description: 'Wider aura, stronger buff, and faster hero ability recharge.',
        meshAccent: 'council',
        branchCost: 160,
        // Extra effect handled in engine: hero cooldowns tick 25% faster inside aura.
        stats: { buffDamageMult: 0.55, buffRange: 13 },
      },
      {
        id: 'beacon',
        name: 'Signal Beacon',
        description: 'Huge aura that also slows enemies near the hall.',
        meshAccent: 'beacon',
        branchCost: 150,
        stats: { buffDamageMult: 0.5, buffRange: 15, slowPower: 0.85, slowDuration: 1.0 },
      },
    ],
  },
};

export const TOWER_IDS = Object.keys(TOWER_DEFS);

/** Effective stats for a tower instance (level + branch applied). */
export function statsFor(defId: string, level: number, branchId: string | null): TowerStats {
  const def = TOWER_DEFS[defId];
  if (!def) throw new Error(`Unknown tower def: ${defId}`);
  const lvlIndex = Math.min(level, 3) - 1;
  const base = def.levels[lvlIndex];
  if (level >= 4 && branchId) {
    const branch = def.branches.find((b) => b.id === branchId);
    if (!branch) throw new Error(`Unknown branch ${branchId} for ${defId}`);
    return { ...base, ...branch.stats };
  }
  return { ...base };
}

/** Total gold invested in a tower up to its current state (for sell value). */
export function investedGold(defId: string, level: number, branchId: string | null): number {
  const def = TOWER_DEFS[defId];
  let spent = def.cost;
  for (let i = 1; i < Math.min(level, 3); i++) spent += def.upgradeCosts[i - 1];
  if (level >= 4 && branchId) {
    const branch = def.branches.find((b) => b.id === branchId);
    if (branch) spent += branch.branchCost;
  }
  return spent;
}