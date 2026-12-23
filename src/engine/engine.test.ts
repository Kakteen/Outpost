// Unit tests for the OUTPOST engine (bun test).

import { describe, expect, test } from 'bun:test';
import { GameEngine, AUTO_WAVE_DELAY, type Projectile } from './GameEngine';
import { preparePath, pointAtPath } from './geometry';
import { computeDamage } from './damage';
import { statsFor } from './towers';
import { MAPS } from './maps';
import type { MapDef } from './types';

function miniMap(): MapDef {
  return {
    id: 'test-mini',
    name: 'Test Mini',
    theme: 'forest',
    difficulty: 1,
    description: '',
    gridW: 12,
    gridH: 6,
    cellSize: 4,
    paths: [{ waypoints: [{ x: -4, z: 12 }, { x: 44, z: 12 }] }],
    heroSpots: [{ id: 'kael', pos: { x: 8, z: 4 } }],
    coreHp: 5,
    startGold: 100,
    waves: [
      {
        reward: 10,
        boss: false,
        groups: [{ enemyType: 'grunt', count: 1, interval: 1, delay: 0 }],
      },
    ],
  };
}

describe('geometry', () => {
  test('path length and sampling', () => {
    const path = preparePath({ waypoints: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 5 }] });
    expect(path.totalLength).toBeCloseTo(15);
    const p0 = pointAtPath(path, 0);
    expect(p0.x).toBeCloseTo(0);
    const pMid = pointAtPath(path, 10);
    expect(pMid.x).toBeCloseTo(10);
    expect(pMid.z).toBeCloseTo(0);
    const pEnd = pointAtPath(path, 999);
    expect(pEnd.x).toBeCloseTo(10);
    expect(pEnd.z).toBeCloseTo(5);
  });
});

describe('damage rules', () => {
  const base = { armor: 0, magicResist: 1, auraResist: 1 };
  test('armor reduces physical and fire, floored at 1', () => {
    expect(computeDamage(9, 'physical', { ...base, armor: 5 })).toBe(4);
    expect(computeDamage(3, 'fire', { ...base, armor: 5 })).toBe(1);
    expect(computeDamage(9, 'magic', { ...base, armor: 5 })).toBe(9); // armor does not stop magic
  });
  test('magic resist scales magic damage', () => {
    expect(computeDamage(10, 'magic', { ...base, magicResist: 0.65 })).toBeCloseTo(6.5);
    expect(computeDamage(10, 'physical', { ...base, magicResist: 0.65 })).toBe(10);
  });
  test('aura resist multiplies everything', () => {
    expect(computeDamage(20, 'physical', { ...base, auraResist: 0.85 })).toBeCloseTo(17);
  });
});

describe('movement & leaking', () => {
  test('enemy leaks damage the core and triggers defeat', () => {
    const engine = new GameEngine(miniMap());
    engine.coreHp = 1;
    engine.startWave();
    for (let i = 0; i < 400; i++) engine.tick(0.1); // 40s, path takes ~15.5s
    expect(engine.phase).toBe('lost');
    expect(engine.coreHp).toBe(0);
  });
});

describe('towers & economy', () => {
  test('archer kills grunts, awards bounty, wave clears without leaks', () => {
    const engine = new GameEngine(MAPS[0], { seed: 42 });
    let kills = 0;
    engine.onEvent((e) => {
      if (e.kind === 'kill') kills++;
    });
    // Three archers covering the first path segment.
    expect(engine.canPlace(0, 5)).toBe(true);
    expect(engine.placeTower('archer', 0, 5)).toBe(true);
    expect(engine.placeTower('archer', 1, 5)).toBe(true);
    expect(engine.placeTower('archer', 2, 5)).toBe(true);
    expect(engine.gold).toBe(320 - 210);
    engine.startWave();
    for (let i = 0; i < 120; i++) engine.tick(0.1); // 12s
    const snap = engine.snapshot();
    expect(kills).toBeGreaterThanOrEqual(5);
    expect(snap.waveActive).toBe(false); // wave 1 fully resolved
    expect(engine.coreHp).toBe(30); // no leaks
    expect(engine.gold).toBeGreaterThan(110);
  });

  test('upgrade path and charged branching specialization', () => {
    const engine = new GameEngine(MAPS[0], { seed: 7 });
    engine.placeTower('archer', 2, 9);
    expect(engine.gold).toBe(250);
    expect(engine.upgradeTower(1)).toBe(true);
    expect(engine.gold).toBe(195);
    expect(engine.upgradeTower(1)).toBe(true);
    expect(engine.gold).toBe(105);
    const t = engine.towers[0];
    expect(t.level).toBe(3);
    // A4: specializations are purchases — unaffordable branch is rejected.
    expect(engine.upgradeTower(1, 'rapid')).toBe(false); // costs 110, have 105
    expect(engine.gold).toBe(105);
    expect(t.branchId).toBeNull();
    engine.gold = 300;
    expect(engine.upgradeTower(1, 'rapid')).toBe(true);
    expect(engine.gold).toBe(190); // 300 - 110
    expect(t.level).toBe(4);
    expect(t.branchId).toBe('rapid');
    expect(statsFor('archer', 4, 'rapid').attackRate).toBe(3.4);
    // Selling refunds invested gold * sell ratio, branch cost included:
    // (70 + 55 + 90 + 110) * 0.6 = 195.
    expect(engine.sellTower(1)).toBe(true);
    expect(engine.gold).toBe(190 + Math.floor(325 * 0.6));
    expect(engine.towers.length).toBe(0);
  });

  test('placement rejects road cells and occupied cells', () => {
    const engine = new GameEngine(MAPS[0]);
    // Road cells are unbuildable (A-m1). MAPS[0] roads run along z=28 (x from
    // -4 to 14) and then up x=14: cell (2,6) centers at (10,26) — 2u from the
    // z=28 segment — and cell (3,6) centers at (14,26) — 2u from the x=14
    // segment. Both sit well inside the 3.2u road threshold.
    expect(engine.canPlace(2, 6)).toBe(false);
    expect(engine.canPlace(3, 6)).toBe(false);
    expect(engine.placeTower('archer', 3, 6)).toBe(false);
    expect(engine.placeTower('archer', 2, 9)).toBe(true);
    expect(engine.placeTower('archer', 2, 9)).toBe(false); // occupied
  });
});

describe('bookkeeping', () => {
  test('dead and leaked enemies are pruned from the engine arrays (A3)', () => {
    const engine = new GameEngine(miniMap());
    expect(engine.placeTower('archer', 1, 1)).toBe(true);
    engine.startWave();
    for (let i = 0; i < 10; i++) engine.tick(0.1); // 1s: grunt spawned, in flight
    expect(engine.enemies.length).toBe(1);
    for (let i = 0; i < 50; i++) engine.tick(0.1); // to 6s: archer killed it
    expect(engine.enemies.length).toBe(0); // dead entry pruned, not retained
    expect(engine.snapshot().enemiesAlive).toBe(0);
  });

  test('leaked enemies are pruned too', () => {
    const engine = new GameEngine(miniMap(), { seed: 3 });
    engine.startWave(); // no towers: the grunt leaks
    for (let i = 0; i < 200; i++) engine.tick(0.1); // 20s: path is ~15.5s
    expect(engine.enemies.length).toBe(0);
  });

  test('map with divergent path endpoints is rejected (A17)', () => {
    const bad = {
      ...miniMap(),
      paths: [
        { waypoints: [{ x: -4, z: 12 }, { x: 44, z: 12 }] },
        { waypoints: [{ x: -4, z: 20 }, { x: 44, z: 8 }] }, // ends elsewhere
      ],
    };
    expect(() => new GameEngine(bad)).toThrow();
    // Identical endpoints are fine.
    const ok = {
      ...miniMap(),
      paths: [
        { waypoints: [{ x: -4, z: 12 }, { x: 44, z: 12 }] },
        { waypoints: [{ x: -4, z: 8 }, { x: 44, z: 12 }] },
      ],
    };
    expect(new GameEngine(ok).paths.length).toBe(2);
  });
});

describe('splash vs flying (A6)', () => {
  test('cannon splash does not damage flyers it cannot target', () => {
    // A cannon beside the road; a grunt and a wisp spawn together. The grunt
    // is the only legal target, but the blast lands near the wisp too.
    const map = {
      ...miniMap(),
      waves: [
        {
          reward: 10,
          boss: false,
          groups: [
            { enemyType: 'grunt', count: 1, interval: 1, delay: 0 },
            { enemyType: 'wisp', count: 1, interval: 1, delay: 0 },
          ],
        },
      ],
    };
    const engine = new GameEngine(map, { seed: 11 });
    engine.gold += 140; // Bombard costs 140, miniMap starts with 100
    expect(engine.placeTower('cannon', 1, 1)).toBe(true); // (6,6): in cannon range of the z=12 road
    engine.startWave();
    for (let i = 0; i < 20; i++) engine.tick(0.1); // 2s: first shell landed
    const wisp = engine.enemies.find((e) => e.typeId === 'wisp');
    expect(wisp).toBeDefined();
    expect(wisp!.hp).toBe(28); // untouched by splash despite being in blast range
    for (let i = 0; i < 20; i++) engine.tick(0.1); // 4s: second shell kills grunt
    expect(engine.enemies.find((e) => e.typeId === 'grunt')).toBeUndefined(); // grunt killed
    expect(engine.enemies.find((e) => e.typeId === 'wisp')).toBeDefined(); // wisp alive
  });
});

describe('waves', () => {
  test('wave spawner releases enemies on schedule', () => {
    const engine = new GameEngine(MAPS[0]);
    engine.startWave();
    for (let i = 0; i < 30; i++) engine.tick(0.1); // t = 3.0s
    // Grunts spawn at 0, 1.1, 2.2 (interval 1.1) -> 3 alive at t=3.
    expect(engine.snapshot().enemiesAlive).toBe(3);
    expect(engine.snapshot().waveActive).toBe(true);
  });
});

describe('victory', () => {
  test('clearing the final wave wins the map', () => {
    const engine = new GameEngine(miniMap());
    expect(engine.placeTower('archer', 1, 1)).toBe(true); // (6,6): 6 units from path, in range, not road
    engine.startWave();
    for (let i = 0; i < 300; i++) engine.tick(0.1); // 30s
    expect(engine.phase).toBe('won');
    expect(engine.gold).toBe(100 - 70 + 4 + 10);
  });
});

describe('heroes', () => {
  test('hero deployment and ability cooldowns', () => {
    const engine = new GameEngine(miniMap());
    expect(engine.deployHero('kael', 0)).toBe(true);
    const hero = engine.heroes[0];
    expect(engine.useAbility(hero.id, 0)).toBe(true); // Whirlwind
    expect(hero.abilityCooldowns[0]).toBe(18);
    expect(engine.useAbility(hero.id, 0)).toBe(false); // still on cooldown
    for (let i = 0; i < 10; i++) engine.tick(0.1);
    expect(hero.abilityCooldowns[0]).toBeCloseTo(17);
    expect(engine.useAbility(hero.id, 0)).toBe(false);
  });

  test('the same hero cannot be deployed twice, even on free spots (A9)', () => {
    const engine = new GameEngine(
      { ...miniMap(), heroSpots: [{ id: 'a', pos: { x: 8, z: 4 } }, { id: 'b', pos: { x: 24, z: 4 } }] },
      { availableHeroIds: ['kael', 'lyra'] },
    );
    expect(engine.deployHero('kael', 0)).toBe(true);
    expect(engine.deployHero('kael', 1)).toBe(false); // duplicate defId, empty spot
    expect(engine.deployHero('lyra', 1)).toBe(true); // different hero, other spot
    expect(engine.heroes.length).toBe(2);
  });

  test('heroes are gated by availability', () => {
    const engine = new GameEngine(miniMap(), { availableHeroIds: ['kael'] });
    expect(engine.deployHero('kael', 0)).toBe(true);
    expect(engine.deployHero('lyra', 0)).toBe(false); // locked AND spot taken
    const engine2 = new GameEngine(miniMap(), { availableHeroIds: ['kael'] });
    expect(engine2.deployHero('lyra', 0)).toBe(false);
  });
});

describe('difficulty HP scaling (B4)', () => {
  /** Spawn wave 1's single grunt and read its scaled max HP. */
  function gruntMaxHp(engine: GameEngine): number {
    engine.startWave();
    engine.tick(0.1); // the grunt spawns on the first tick (delay 0)
    const grunt = engine.enemies.find((e) => e.typeId === 'grunt');
    expect(grunt).toBeDefined();
    return grunt!.maxHp;
  }

  test('recruit / normal / veteran scale grunt HP as designed', () => {
    // Grunt base HP is 34, so the designed values are:
    // 34 * 0.75 = 25.5 -> 26, 34 * 1 = 34, 34 * 1.35 = 45.9 -> 46.
    expect(gruntMaxHp(new GameEngine(miniMap(), { difficulty: 'recruit' }))).toBe(26);
    expect(gruntMaxHp(new GameEngine(miniMap(), { difficulty: 'normal' }))).toBe(34);
    expect(gruntMaxHp(new GameEngine(miniMap(), { difficulty: 'veteran' }))).toBe(46);
  });

  test('normal is the default and map hpScale stacks on top', () => {
    expect(gruntMaxHp(new GameEngine(miniMap()))).toBe(34); // default = tuned baseline
    const scaled: MapDef = { ...miniMap(), hpScale: 2 };
    expect(gruntMaxHp(new GameEngine(scaled, { difficulty: 'veteran' }))).toBe(92); // round(34*2*1.35)
  });
});

describe('damage & kill crediting (B3)', () => {
  test('tower shots are credited to the firing tower', () => {
    const engine = new GameEngine(miniMap());
    expect(engine.placeTower('archer', 1, 1)).toBe(true); // (6,6): covers the z=12 road
    const tower = engine.towers[0];
    engine.startWave();
    for (let i = 0; i < 300; i++) engine.tick(0.1);
    // The grunt (34 HP, no armor; archer L1 never crits) dies on the fourth
    // 9-damage shot: 4 shots land, a fifth is never fired.
    expect(tower.kills).toBe(1);
    expect(tower.totalDamageDealt).toBe(36);
    const row = engine.snapshot().towers[0];
    expect(row.kills).toBe(1);
    expect(row.damageDealt).toBe(36);
    expect(engine.phase).toBe('won');
  });

  test('sold towers keep their end-report stats (pass-3 fix 1)', () => {
    const engine = new GameEngine(miniMap());
    expect(engine.placeTower('archer', 1, 1)).toBe(true); // (6,6): covers the z=12 road
    const tower = engine.towers[0];
    engine.startWave();
    // Run until the archer lands its killing shot (4 shots x 9 dmg on a
    // 34 HP grunt), then sell mid-run.
    for (let i = 0; i < 300 && tower.kills === 0; i++) engine.tick(0.1);
    expect(tower.kills).toBe(1);
    expect(engine.snapshot().towers[0].sold).toBe(false); // live tower: not flagged
    expect(engine.sellTower(tower.id)).toBe(true);
    expect(engine.towers.length).toBe(0); // gone from the live list...
    const rows = engine.snapshot().towers;
    expect(rows.length).toBe(1); // ...but the report row survives
    expect(rows[0].id).toBe(tower.id);
    expect(rows[0].defId).toBe('archer');
    expect(rows[0].sold).toBe(true);
    expect(rows[0].kills).toBe(1);
    expect(rows[0].damageDealt).toBe(36); // stats frozen at sell time
    expect(engine.sellTower(tower.id)).toBe(false); // re-selling is a no-op
    expect(engine.snapshot().towers.length).toBe(1); // ...and logs no duplicate
  });

  test('hero damage applies without credit and never crashes', () => {
    const engine = new GameEngine(
      { ...miniMap(), heroSpots: [{ id: 's', pos: { x: 8, z: 4 } }] },
      { availableHeroIds: ['lyra'] },
    );
    expect(engine.deployHero('lyra', 0)).toBe(true); // (8,4) is 8u from the road, in range 9
    engine.startWave();
    for (let i = 0; i < 300; i++) engine.tick(0.1);
    expect(engine.enemies.length).toBe(0); // Lyra finished the grunt...
    expect(engine.coreHp).toBe(5); // ...before it could leak
    expect(engine.phase).toBe('won');
  });

  test('selling a tower mid-flight does not crash and stops crediting', () => {
    const engine = new GameEngine(miniMap());
    engine.placeTower('archer', 1, 1);
    const tower = engine.towers[0];
    engine.startWave();
    for (let i = 0; i < 20; i++) engine.tick(0.1); // 2s: first shots landed
    // At least one 9-damage hit was credited, but not enough shots landed to
    // kill the grunt yet (a fourth shot cannot land this early).
    expect(tower.totalDamageDealt).toBeGreaterThanOrEqual(9);
    expect(engine.sellTower(1)).toBe(true);
    expect(engine.towers.length).toBe(0);
    // The in-flight projectile lands fine without a credit target, and the
    // sold tower accrues nothing further.
    for (let i = 0; i < 300; i++) engine.tick(0.1);
    expect(tower.kills).toBe(0);
    expect(engine.enemies.length).toBe(0); // the grunt leaked, then got pruned
    expect(engine.coreHp).toBe(4); // one leak (5 - 1)
    expect(engine.phase).toBe('won'); // the wave still resolved
  });
});

describe('projectile pool saturation (A-M2)', () => {
  test('a full pool recycles the oldest shot instead of dropping new ones', () => {
    const engine = new GameEngine(miniMap());
    // Saturate the pool with three "stuck" projectiles that never land:
    // speed ~0 and a 1-unit gap to the target point keep the arrival check
    // false forever. targetId 0 matches no enemy, so their forced landings
    // resolve to nothing.
    const fakes: Projectile[] = [];
    for (let i = 0; i < 3; i++) {
      fakes.push({
        active: true,
        x: -1000 - i * 10, z: -1000,
        lastX: -999 - i * 10, lastZ: -1000,
        targetId: 0,
        speed: 0.0001, damage: 0, damageType: 'physical',
        splashRadius: 0, canHitFlying: true, slowPower: 1, slowDuration: 0,
        dotDps: 0, dotDuration: 0, crit: false, color: 0,
        sourceTowerId: 0, spawnOrder: 10 + i,
      });
    }
    engine.projectiles.push(...fakes);
    expect(engine.placeTower('archer', 1, 1)).toBe(true);
    engine.startWave();
    for (let i = 0; i < 300; i++) engine.tick(0.1);
    // The pool never grew past the three pre-filled slots...
    expect(engine.projectiles.length).toBe(3);
    // ...and the archer's shots reused the oldest stuck slot (index 0),
    // carrying a real source tower and spawn order.
    const shot = engine.projectiles[0];
    expect(shot.sourceTowerId).toBe(engine.towers[0].id);
    expect(shot.spawnOrder).toBeGreaterThan(0);
    // Damage still landed: the grunt died and the wave cleared.
    expect(engine.towers[0].kills).toBe(1);
    expect(engine.towers[0].totalDamageDealt).toBe(36);
    expect(engine.phase).toBe('won');
  });
});

describe('wave auto-start countdown (B7)', () => {
  function twoWaveMap(): MapDef {
    const mkWave = () => ({ reward: 10, boss: false, groups: [{ enemyType: 'grunt', count: 1, interval: 1, delay: 0 }] });
    return { ...miniMap(), waves: [mkWave(), mkWave()] };
  }

  test('wave 1 waits for the player; later waves auto-start after the cooldown', () => {
    const engine = new GameEngine(twoWaveMap());
    expect(engine.placeTower('archer', 1, 1)).toBe(true);
    // Before wave 1 there is no countdown, and ticking never starts the wave.
    expect(engine.snapshot().nextWaveIn).toBe(0);
    for (let i = 0; i < 100; i++) engine.tick(0.1); // 10s of setup time
    expect(engine.waveIndex).toBe(0);
    expect(engine.waveActive).toBe(false);
    expect(engine.snapshot().nextWaveIn).toBe(0);

    engine.startWave();
    expect(engine.waveActive).toBe(true);
    expect(engine.snapshot().nextWaveIn).toBe(0); // countdown paused while a wave runs

    for (let i = 0; i < 400 && engine.waveActive; i++) engine.tick(0.1); // wave 1 clears
    expect(engine.waveActive).toBe(false);
    expect(engine.waveIndex).toBe(1);

    // The countdown is live: within (0, AUTO_WAVE_DELAY] and ticking down.
    const t0 = engine.snapshot().nextWaveIn;
    expect(t0).toBeGreaterThan(0);
    expect(t0).toBeLessThanOrEqual(AUTO_WAVE_DELAY);
    engine.tick(0.1);
    expect(engine.snapshot().nextWaveIn).toBeCloseTo(t0 - 0.1, 5);

    // Letting it expire auto-starts wave 2 (<= 8s remain; 10s cap is ample).
    for (let i = 0; i < 100; i++) {
      engine.tick(0.1);
      if (engine.waveActive) break;
    }
    expect(engine.waveActive).toBe(true);
    expect(engine.waveIndex).toBe(2);
  });

  test('Start Wave during the cooldown skips ahead', () => {
    const engine = new GameEngine(twoWaveMap());
    engine.placeTower('archer', 1, 1);
    engine.startWave();
    for (let i = 0; i < 400 && engine.waveActive; i++) engine.tick(0.1); // wave 1 clears
    expect(engine.waveIndex).toBe(1);
    // Mid-countdown the button works and starts the next wave immediately.
    expect(engine.startWave()).toBe(true);
    expect(engine.waveActive).toBe(true);
    expect(engine.waveIndex).toBe(2);
  });
});