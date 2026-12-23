// Pure damage-computation rules shared by the engine and its tests.

import type { DamageType } from './types';

export interface DamageContext {
  armor: number; // flat reduction vs physical/fire (incl. enrage bonus)
  magicResist: number; // multiplier vs magic damage
  auraResist: number; // multiplier from support auras
}

/** Apply resistance rules to a raw damage amount. */
export function computeDamage(amount: number, type: DamageType, ctx: DamageContext): number {
  let dmg = amount;
  if (type === 'magic') dmg *= ctx.magicResist;
  if (type === 'physical' || type === 'fire') {
    if (ctx.armor > 0) dmg = Math.max(1, dmg - ctx.armor);
  }
  dmg *= ctx.auraResist;
  return dmg;
}
