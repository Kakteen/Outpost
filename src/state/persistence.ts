// localStorage persistence: settings, campaign unlocks, heroes, per-level bests.

import type { Settings, Difficulty } from '../engine/types';
import { isDifficulty, DEFAULT_DIFFICULTY } from '../engine/difficulty';
import { MAPS } from '../engine/maps';

const SAVE_KEY = 'outpost-save-v1';

export interface LevelBest {
  bestWave: number;
  completed: boolean;
}

export interface SaveData {
  version: 1;
  settings: Settings;
  /** Highest unlocked map index (0-based). */
  unlockedLevel: number;
  completedLevels: string[];
  unlockedHeroes: string[];
  best: Record<string, LevelBest>;
  /** B2: has the player seen the in-game tutorial? */
  tutorialSeen: boolean;
  /** B4: chosen difficulty per map id; missing entries mean DEFAULT_DIFFICULTY. */
  difficultyByLevel: Record<string, Difficulty>;
}

export function defaultSave(): SaveData {
  return {
    version: 1,
    settings: { masterVolume: 0.8, musicVolume: 0.5, sfxVolume: 0.7, muted: false },
    unlockedLevel: 0,
    completedLevels: [],
    unlockedHeroes: ['kael'], // Lyra unlocks after completing the first map.
    best: {},
    tutorialSeen: false,
    difficultyByLevel: {},
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return defaultSave();
    const p = parsed as Partial<SaveData>;
    if (p.version !== 1) return defaultSave();
    const base = defaultSave();

    // A8: every carried-over field is validated — a corrupted or hand-edited
    // save must not leak garbage (NaN volumes, string unlock counts, ...) into
    // the app. Anything invalid falls back to the default value.
    const num = (v: unknown, fallback: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    const clamp01 = (v: unknown, fallback: number): number => Math.min(1, Math.max(0, num(v, fallback)));

    const rawSettings = (typeof p.settings === 'object' && p.settings !== null ? p.settings : {}) as Partial<Settings>;
    const settings: Settings = {
      masterVolume: clamp01(rawSettings.masterVolume, base.settings.masterVolume),
      musicVolume: clamp01(rawSettings.musicVolume, base.settings.musicVolume),
      sfxVolume: clamp01(rawSettings.sfxVolume, base.settings.sfxVolume),
      muted: typeof rawSettings.muted === 'boolean' ? rawSettings.muted : base.settings.muted,
    };

    const unlockedLevel = Math.max(0, Math.min(MAPS.length - 1, Math.floor(num(p.unlockedLevel, 0))));

    const completedLevels = Array.isArray(p.completedLevels)
      ? (p.completedLevels as unknown[]).filter((id): id is string => typeof id === 'string')
      : base.completedLevels;

    const unlockedHeroes =
      Array.isArray(p.unlockedHeroes) && p.unlockedHeroes.length > 0
        ? (p.unlockedHeroes as unknown[]).filter((id): id is string => typeof id === 'string')
        : base.unlockedHeroes;

    const best: Record<string, LevelBest> = {};
    if (typeof p.best === 'object' && p.best !== null) {
      for (const [id, entry] of Object.entries(p.best as Record<string, unknown>)) {
        if (typeof entry !== 'object' || entry === null) continue;
        const e = entry as Partial<LevelBest>;
        best[id] = {
          bestWave: Math.max(0, Math.floor(num(e.bestWave, 0))),
          completed: typeof e.completed === 'boolean' ? e.completed : false,
        };
      }
    }

    // B2: migration-safe seen-flag. Saves written before the flag existed come
    // from players who already know the game, so a missing field counts as
    // "seen" — only brand-new players (no save at all) get the tutorial.
    const tutorialSeen = typeof p.tutorialSeen === 'boolean' ? p.tutorialSeen : true;

    // B4: per-level difficulty, validated entry by entry (A8 rule: garbage in
    // the save falls back to the tuned baseline, never into the engine).
    const difficultyByLevel: Record<string, Difficulty> = {};
    if (typeof p.difficultyByLevel === 'object' && p.difficultyByLevel !== null) {
      for (const [id, d] of Object.entries(p.difficultyByLevel as Record<string, unknown>)) {
        difficultyByLevel[id] = isDifficulty(d) ? d : DEFAULT_DIFFICULTY;
      }
    }

    return {
      version: 1,
      settings,
      unlockedLevel,
      completedLevels,
      unlockedHeroes,
      best,
      tutorialSeen,
      difficultyByLevel,
    };
  } catch {
    return defaultSave();
  }
}

export function saveSave(data: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable (private mode etc.) — game still runs.
  }
}

/** Record a level attempt outcome; returns the updated save data. */
export function recordResult(data: SaveData, mapId: string, mapIndex: number, waveReached: number, won: boolean): SaveData {
  const prev = data.best[mapId] ?? { bestWave: 0, completed: false };
  const next: SaveData = {
    ...data,
    best: {
      ...data.best,
      [mapId]: {
        bestWave: Math.max(prev.bestWave, waveReached),
        completed: prev.completed || won,
      },
    },
  };
  if (won) {
    if (!next.completedLevels.includes(mapId)) next.completedLevels = [...next.completedLevels, mapId];
    next.unlockedLevel = Math.max(next.unlockedLevel, mapIndex + 1);
    // Completing map 0 unlocks the second hero.
    if (mapIndex === 0 && !next.unlockedHeroes.includes('lyra')) {
      next.unlockedHeroes = [...next.unlockedHeroes, 'lyra'];
    }
  }
  return next;
}