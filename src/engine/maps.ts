// Handcrafted campaign maps. Grid coordinates are in cells; world = cell * cellSize.
// Each map has a theme, difficulty rating, hero spots and a wave ladder.

import type { MapDef, WaveDef, WaveGroup } from './types';

function g(enemyType: string, count: number, interval: number, delay = 0, pathIndex?: number): WaveGroup {
  return { enemyType, count, interval, delay, pathIndex };
}

function wave(reward: number, boss: boolean, ...groups: WaveGroup[]): WaveDef {
  return { reward, boss, groups };
}

const CELL = 4;

export const MAPS: MapDef[] = [
  {
    id: 'greenwood',
    name: 'Greenwood Trail',
    theme: 'forest',
    difficulty: 1,
    description: 'A quiet forest road with one long switchback. Learn the ropes here.',
    gridW: 24,
    gridH: 14,
    cellSize: CELL,
    paths: [
      {
        waypoints: [
          { x: -4, z: 28 },
          { x: 14, z: 28 },
          { x: 14, z: 10 },
          { x: 44, z: 10 },
          { x: 44, z: 46 },
          { x: 70, z: 46 },
          { x: 70, z: 20 },
          { x: 90, z: 20 },
        ],
      },
    ],
    heroSpots: [
      { id: 'kael', pos: { x: 42, z: 6 } }, // cell center (10,1): 4u off the road, mid-path
      { id: 'lyra', pos: { x: 38, z: 22 } }, // cell center (9,5): 6u off the road (range 9)
    ],
    coreHp: 30,
    startGold: 320,
    waves: [
      wave(25, false, g('grunt', 8, 1.1)),
      wave(30, false, g('grunt', 10, 1.0), g('runner', 4, 0.8, 7)),
      wave(35, false, g('runner', 10, 0.7), g('armored', 3, 2.0, 5)),
      wave(40, false, g('wisp', 6, 1.4), g('grunt', 8, 1.0, 4)),
      wave(45, false, g('armored', 8, 1.6), g('shade', 4, 2.2, 6)),
      wave(50, false, g('shielded', 5, 2.4), g('runner', 10, 0.7, 5)),
      wave(55, false, g('heavy', 3, 4.0), g('wisp', 8, 1.2, 3), g('shade', 6, 1.8, 8)),
      wave(60, false, g('banner', 3, 3.0), g('armored', 10, 1.4, 3), g('runner', 12, 0.6, 8)),
      wave(70, false, g('shielded', 8, 2.0), g('heavy', 4, 3.5, 4), g('shade', 8, 1.5, 6)),
      wave(100, true, g('tyrant', 1, 1), g('grunt', 10, 1.6, 6), g('runner', 10, 1.2, 12)),
    ],
  },
  {
    id: 'dunes',
    name: 'Dune Crossing',
    theme: 'desert',
    difficulty: 2,
    description: 'Two caravan roads merge into a single bottleneck. Defend the junction.',
    gridW: 24,
    gridH: 14,
    cellSize: CELL,
    paths: [
      {
        waypoints: [
          { x: -4, z: 12 },
          { x: 20, z: 12 },
          { x: 20, z: 28 },
          { x: 52, z: 28 },
          { x: 52, z: 44 },
          { x: 88, z: 44 },
        ],
      },
      {
        waypoints: [
          { x: -4, z: 44 },
          { x: 30, z: 44 },
          { x: 30, z: 28 },
          { x: 52, z: 28 },
          { x: 52, z: 44 },
          { x: 88, z: 44 },
        ],
      },
    ],
    heroSpots: [
      { id: 'kael', pos: { x: 26, z: 34 } }, // cell center (6,8): 4u off the merge road
      { id: 'lyra', pos: { x: 34, z: 22 } }, // cell center (8,5): 6u off the road (range 9)
    ],
    coreHp: 32,
    startGold: 340,
    waves: [
      wave(25, false, g('grunt', 10, 1.0)),
      wave(30, false, g('runner', 8, 0.8), g('grunt', 8, 1.1, 5)),
      wave(35, false, g('wisp', 8, 1.2), g('runner', 6, 0.9, 6)),
      wave(40, false, g('armored', 8, 1.5), g('wisp', 6, 1.3, 6)),
      wave(45, false, g('shade', 8, 1.5), g('grunt', 10, 0.9, 4)),
      wave(50, false, g('shielded', 6, 2.2), g('runner', 12, 0.6, 4)),
      wave(55, false, g('banner', 3, 3.0), g('armored', 10, 1.3, 3), g('wisp', 8, 1.2, 7)),
      wave(65, false, g('heavy', 4, 3.2), g('shade', 10, 1.3, 4), g('shielded', 6, 2.2, 8)),
      wave(75, false, g('banner', 4, 2.6), g('heavy', 5, 3.0, 3), g('runner', 14, 0.5, 6)),
      wave(110, true, g('tyrant', 1, 1), g('wisp', 10, 1.2, 5), g('armored', 10, 1.4, 10)),
    ],
  },
  {
    id: 'frostreach',
    name: 'Frost Reach',
    theme: 'frozen',
    difficulty: 3,
    description: 'A freezing serpentine gauntlet. Armor-heavy invaders, slow and steady.',
    gridW: 22,
    gridH: 14,
    cellSize: CELL,
    hpScale: 1.15,
    paths: [
      {
        waypoints: [
          { x: -4, z: 28 },
          { x: 10, z: 28 },
          { x: 10, z: 46 },
          { x: 34, z: 46 },
          { x: 34, z: 12 },
          { x: 58, z: 12 },
          { x: 58, z: 44 },
          { x: 74, z: 44 },
          { x: 74, z: 24 },
          { x: 84, z: 24 },
        ],
      },
    ],
    heroSpots: [
      { id: 'kael', pos: { x: 30, z: 14 } }, // cell center (7,3): 4u off the mid road
      { id: 'lyra', pos: { x: 30, z: 26 } }, // cell center (7,6): 4u off the late gauntlet
    ],
    coreHp: 30,
    startGold: 360,
    waves: [
      wave(30, false, g('grunt', 12, 0.9)),
      wave(35, false, g('armored', 8, 1.4), g('runner', 6, 0.8, 6)),
      wave(40, false, g('shielded', 8, 1.8), g('grunt', 10, 0.9, 5)),
      wave(45, false, g('wisp', 10, 1.1), g('armored', 8, 1.4, 5)),
      wave(50, false, g('heavy', 4, 3.0), g('shade', 8, 1.4, 4)),
      wave(55, false, g('armored', 12, 1.2), g('shielded', 6, 2.0, 6)),
      wave(60, false, g('banner', 4, 2.4), g('heavy', 5, 2.8, 3), g('wisp', 10, 1.1, 7)),
      wave(70, false, g('shade', 12, 1.2), g('shielded', 8, 1.8, 5), g('runner', 12, 0.5, 9)),
      wave(80, false, g('heavy', 6, 2.6), g('banner', 5, 2.2, 4), g('armored', 12, 1.1, 7)),
      wave(130, true, g('tyrant', 1, 1), g('shielded', 10, 1.6, 5), g('heavy', 5, 3.0, 10)),
    ],
  },
  {
    id: 'emberruins',
    name: 'Ember Ruins',
    theme: 'volcanic',
    difficulty: 4,
    description: 'Crumbling ruins over hot ash. Two fronts, one core, no mercy.',
    gridW: 26,
    gridH: 14,
    cellSize: CELL,
    hpScale: 1.3,
    paths: [
      {
        waypoints: [
          { x: -4, z: 10 },
          { x: 16, z: 10 },
          { x: 16, z: 30 },
          { x: 40, z: 30 },
          { x: 40, z: 48 },
          { x: 64, z: 48 },
          { x: 64, z: 16 },
          { x: 84, z: 16 },
          { x: 84, z: 34 },
          { x: 100, z: 34 },
        ],
      },
      {
        waypoints: [
          { x: -4, z: 46 },
          { x: 20, z: 46 },
          { x: 20, z: 34 },
          { x: 48, z: 34 },
          { x: 48, z: 48 },
          { x: 64, z: 48 },
          { x: 64, z: 16 },
          { x: 84, z: 16 },
          { x: 84, z: 34 },
          { x: 100, z: 34 },
        ],
      },
    ],
    heroSpots: [
      { id: 'kael', pos: { x: 46, z: 30 } }, // cell center (11,7): 4u off the front roads
      { id: 'lyra', pos: { x: 46, z: 54 } }, // cell center (11,13): 6u off the merge (range 9)
    ],
    coreHp: 35,
    startGold: 380,
    waves: [
      wave(30, false, g('grunt', 14, 0.8)),
      wave(35, false, g('runner', 10, 0.7), g('wisp', 8, 1.1, 5)),
      wave(40, false, g('armored', 10, 1.3), g('shade', 6, 1.5, 5)),
      wave(45, false, g('shielded', 8, 1.7), g('runner', 12, 0.6, 5)),
      wave(50, false, g('heavy', 5, 2.8), g('banner', 4, 2.4, 4)),
      wave(55, false, g('shade', 12, 1.1), g('wisp', 12, 1.0, 4)),
      wave(60, false, g('armored', 14, 1.0), g('shielded', 8, 1.7, 5), g('heavy', 4, 3.0, 9)),
      wave(70, false, g('banner', 6, 2.0), g('heavy', 6, 2.4, 3), g('shade', 12, 1.1, 7)),
      wave(80, false, g('shielded', 12, 1.5), g('wisp', 14, 0.9, 4), g('runner', 14, 0.5, 8)),
      wave(90, false, g('heavy', 8, 2.2), g('banner', 6, 2.0, 4), g('armored', 14, 1.0, 7)),
      wave(150, true, g('tyrant', 2, 12), g('heavy', 8, 2.2, 6), g('shade', 12, 1.1, 12)),
    ],
  },
];