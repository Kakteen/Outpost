// Difficulty modes (B4). Pure data: the engine only uses hpMult, and the
// campaign UI reads the labels/descriptions.

import type { Difficulty } from './types';

export interface DifficultyMeta {
  id: Difficulty;
  label: string;
  /** Multiplier applied to every spawned enemy's HP and shield. */
  hpMult: number;
  description: string;
}

export const DIFFICULTIES: DifficultyMeta[] = [
  {
    id: 'recruit',
    label: 'Recruit',
    hpMult: 0.75,
    description: 'Gentler foes. Same maps, same rewards — a relaxed run.',
  },
  {
    id: 'normal',
    label: 'Normal',
    hpMult: 1,
    description: 'The tuned baseline. Exactly how OUTPOST was designed to play.',
  },
  {
    id: 'veteran',
    label: 'Veteran',
    hpMult: 1.35,
    description: 'Tougher, tankier invaders. For commanders who want a real test.',
  },
];

export const DEFAULT_DIFFICULTY: Difficulty = 'normal';

export function difficultyMeta(id: Difficulty): DifficultyMeta {
  const m = DIFFICULTIES.find((d) => d.id === id);
  return m ?? DIFFICULTIES[1]; // always "normal"
}

export function isDifficulty(v: unknown): v is Difficulty {
  return v === 'recruit' || v === 'normal' || v === 'veteran';
}
