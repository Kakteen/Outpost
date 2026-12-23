// OUTPOST core game engine. Pure TypeScript: no DOM, no Three.js, no React.
// The UI reads lightweight snapshots; the renderer reads engine arrays directly.

import { ENEMY_TYPES, bossScale } from './enemies';
import { computeDamage } from './damage';
import { HERO_DEFS } from './heroes';
import { TOWER_DEFS, statsFor, investedGold } from './towers';
import { difficultyMeta } from './difficulty';
import {
  preparePath,
  pointAtPathInto,
  distToPathSq,
  makeRng,
  type PreparedPath,
} from './geometry';
import type {
  DamageType,
  Difficulty,
  EngineEvent,
  EnemyInstance,
  GameSnapshot,
  HeroInstance,
  MapDef,
  TowerInstance,
  TowerSnapshot,
  TowerStats,
  Vec2,
  WaveGroup,
} from './types';

export interface SpawnJob {
  enemyTypeId: string;
  spawnTime: number;
  pathIndex: number;
}

export interface Projectile {
  active: boolean;
  x: number;
  z: number;
  targetId: number;
  lastX: number;
  lastZ: number;
  speed: number;
  damage: number;
  damageType: DamageType;
  splashRadius: number;
  /** Whether splash damage may also hit flying enemies (e.g. Bombard shells may not). */
  canHitFlying: boolean;
  slowPower: number;
  slowDuration: number;
  dotDps: number;
  dotDuration: number;
  crit: boolean;
  color: number;
  /** Tower that fired this shell — credits damage/kills on arrival (B3). */
  sourceTowerId: number;
  /** Monotonic spawn counter; used to pick the oldest projectile when the pool saturates. */
  spawnOrder: number;
}

/** Seconds between wave clear and the next wave's automatic start (B7). */
export const AUTO_WAVE_DELAY = 8;

/** Scratch position for per-frame path sampling — reused, never reallocated (A-P1). */
const posScratch: Vec2 = { x: 0, z: 0 };

export interface EngineEffect {
  id: number;
  kind: 'beam' | 'blast' | 'burst';
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
  color: number;
  ttl: number;
  remaining: number;
}

export interface EngineOptions {
  mapIndex?: number;
  seed?: number;
  availableHeroIds?: string[];
  /** Difficulty mode (B4). Defaults to "normal" — the tuned baseline. */
  difficulty?: Difficulty;
}

const ROAD_THRESHOLD_SQ = 3.2 * 3.2;

export class GameEngine {
  readonly map: MapDef;
  readonly mapIndex: number;
  private rng: () => number;
  /** Precomputed paths — shared with the renderer so nothing is prepared per frame. */
  readonly paths: PreparedPath[];
  private availableHeroIds: string[];

  enemies: EnemyInstance[] = [];
  towers: TowerInstance[] = [];
  heroes: HeroInstance[] = [];
  effects: EngineEffect[] = [];
  projectiles: Projectile[] = [];
  private spawnQueue: SpawnJob[] = [];
  private spawnCounter = 0;
  /** O(1) lookup of live enemies by id (projectile homing, etc.). */
  private enemyById = new Map<number, EnemyInstance>();
  /** Indices of inactive projectile slots, for O(1) reuse. */
  private freeProjSlots: number[] = [];
  /** Cached statsFor() results, invalidated whenever a tower changes. */
  private statsCache = new Map<number, TowerStats>();

  gold: number;
  coreHp: number;
  waveIndex = 0; // number of waves started
  waveActive = false;
  phase: 'playing' | 'won' | 'lost' = 'playing';
  time = 0;
  bossAlive = false;

  private nextId = 1;
  private blocked = new Set<number>();
  private occupied = new Map<number, number>();
  private heroSpotCells = new Set<number>();
  private rallyBuffs: { x: number; z: number; mult: number; remaining: number }[] = [];
  private auraTimer = 0;
  private listeners: ((e: EngineEvent) => void)[] = [];
  /** O(1) lookup of towers by id (damage/kill crediting, B3). */
  private towerById = new Map<number, TowerInstance>();
  /** Snapshot rows of towers sold mid-run, so the end-of-run report keeps
   * their lifetime stats even though they leave this.towers (pass-3 fix 1). */
  private soldTowerLog: TowerSnapshot[] = [];
  /** Seconds until the next wave auto-starts; counts down while no wave is active (B7). */
  waveCooldown = AUTO_WAVE_DELAY;
  /** Enemy HP/shield multiplier from the chosen difficulty (B4). */
  private hpMult: number;

  constructor(map: MapDef, opts: EngineOptions = {}) {
    this.map = map;
    this.mapIndex = opts.mapIndex ?? 0;
    this.rng = makeRng(opts.seed ?? 987654321);
    this.hpMult = difficultyMeta(opts.difficulty ?? 'normal').hpMult;
    if (map.paths.length === 0) throw new Error(`Map "${map.id}" has no paths.`);
    this.paths = map.paths.map((p) => preparePath(p));
    // A17: the renderer places the OUTPOST core at paths[0]'s endpoint, so every
    // path must converge on the same point. Fail fast on maps that do not.
    const coreEnd = this.paths[0].waypoints[this.paths[0].waypoints.length - 1];
    for (let i = 1; i < this.paths.length; i++) {
      const end = this.paths[i].waypoints[this.paths[i].waypoints.length - 1];
      if (Math.abs(end.x - coreEnd.x) > 1e-6 || Math.abs(end.z - coreEnd.z) > 1e-6) {
        throw new Error(
          `Map "${map.id}": path ${i} ends at (${end.x}, ${end.z}) but the shared core is at (${coreEnd.x}, ${coreEnd.z}).`,
        );
      }
    }
    this.availableHeroIds = opts.availableHeroIds ?? Object.keys(HERO_DEFS);
    this.gold = map.startGold;
    this.coreHp = map.coreHp;

    // Mark road cells and hero-spot cells as unbuildable.
    const { gridW, gridH, cellSize } = map;
    for (let gz = 0; gz < gridH; gz++) {
      for (let gx = 0; gx < gridW; gx++) {
        const cx = (gx + 0.5) * cellSize;
        const cz = (gz + 0.5) * cellSize;
        let onRoad = false;
        for (const path of this.paths) {
          if (distToPathSq(path, cx, cz) < ROAD_THRESHOLD_SQ) {
            onRoad = true;
            break;
          }
        }
        if (onRoad) this.blocked.add(this.cellKey(gx, gz));
      }
    }
    for (const spot of map.heroSpots) {
      const gx = Math.floor(spot.pos.x / cellSize);
      const gz = Math.floor(spot.pos.z / cellSize);
      this.heroSpotCells.add(this.cellKey(gx, gz));
    }
  }

  private cellKey(gx: number, gz: number): number {
    return gz * this.map.gridW + gx;
  }

  onEvent(fn: (e: EngineEvent) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  private emit(e: EngineEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  // -------------------------------------------------------------------------
  // Placement / economy
  // -------------------------------------------------------------------------

  canPlace(gx: number, gz: number): boolean {
    const { gridW, gridH } = this.map;
    if (gx < 0 || gz < 0 || gx >= gridW || gz >= gridH) return false;
    const key = this.cellKey(gx, gz);
    if (this.blocked.has(key)) return false;
    if (this.occupied.has(key)) return false;
    if (this.heroSpotCells.has(key)) return false;
    return true;
  }

  placeTower(defId: string, gx: number, gz: number): boolean {
    const def = TOWER_DEFS[defId];
    if (!def || !this.canPlace(gx, gz)) return false;
    if (this.gold < def.cost) return false;
    this.gold -= def.cost;
    const tower: TowerInstance = {
      id: this.nextId++,
      defId,
      level: 1,
      branchId: null,
      gx,
      gz,
      x: (gx + 0.5) * this.map.cellSize,
      z: (gz + 0.5) * this.map.cellSize,
      cooldown: 0,
      buffMult: 1,
      kills: 0,
      totalDamageDealt: 0,
    };
    this.towers.push(tower);
    this.occupied.set(this.cellKey(gx, gz), tower.id);
    this.towerById.set(tower.id, tower);
    return true;
  }

  /** Upgrade level, or apply a branch when upgrading from level 3. */
  upgradeTower(id: number, branchId?: string): boolean {
    const tower = this.towers.find((t) => t.id === id);
    if (!tower) return false;
    const def = TOWER_DEFS[tower.defId];
    if (tower.level < 3) {
      const cost = def.upgradeCosts[tower.level - 1];
      if (this.gold < cost) return false;
      this.gold -= cost;
      tower.level++;
      this.statsCache.delete(tower.id);
      return true;
    }
    if (tower.level === 3 && branchId) {
      const branch = def.branches.find((b) => b.id === branchId);
      if (!branch) return false;
      // Specializations cost gold (A4) and count toward the sell value.
      if (this.gold < branch.branchCost) return false;
      this.gold -= branch.branchCost;
      tower.branchId = branchId;
      tower.level = 4;
      this.statsCache.delete(tower.id);
      return true;
    }
    return false;
  }

  sellTower(id: number): boolean {
    const idx = this.towers.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    const tower = this.towers[idx];
    const def = TOWER_DEFS[tower.defId];
    this.gold += Math.floor(investedGold(tower.defId, tower.level, tower.branchId) * def.sellRatio);
    this.occupied.delete(this.cellKey(tower.gx, tower.gz));
    this.towerById.delete(id);
    // Pass-3 fix 1: the tower leaves this.towers, but its lifetime stats must
    // survive for the end-of-run report — log a frozen snapshot row first.
    this.soldTowerLog.push({
      id: tower.id,
      defId: tower.defId,
      level: tower.level,
      branchId: tower.branchId,
      gx: tower.gx,
      gz: tower.gz,
      kills: tower.kills,
      damageDealt: Math.round(tower.totalDamageDealt),
      sold: true,
    });
    this.towers.splice(idx, 1);
    this.statsCache.delete(id);
    return true;
  }

  deployHero(defId: string, spotIndex: number): boolean {
    const def = HERO_DEFS[defId];
    const spot = this.map.heroSpots[spotIndex];
    if (!def || !spot) return false;
    if (!this.availableHeroIds.includes(defId)) return false;
    // A9: one hero per spot, and the same hero cannot be deployed twice.
    if (this.heroes.some((h) => h.spotIndex === spotIndex)) return false;
    if (this.heroes.some((h) => h.defId === defId)) return false;
    this.heroes.push({
      id: this.nextId++,
      defId,
      spotIndex,
      x: spot.pos.x,
      z: spot.pos.z,
      attackCooldown: 0,
      abilityCooldowns: [0, 0],
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // Waves & abilities
  // -------------------------------------------------------------------------

  startWave(): boolean {
    if (this.phase !== 'playing' || this.waveActive) return false;
    if (this.waveIndex >= this.map.waves.length) return false;
    const wave = this.map.waves[this.waveIndex];
    this.waveIndex++;
    this.waveActive = true;
    for (let gi = 0; gi < wave.groups.length; gi++) {
      const group: WaveGroup = wave.groups[gi];
      for (let i = 0; i < group.count; i++) {
        this.spawnQueue.push({
          enemyTypeId: group.enemyType,
          spawnTime: this.time + group.delay + i * group.interval,
          pathIndex: group.pathIndex ?? (this.spawnCounter++ % this.paths.length),
        });
      }
    }
    this.spawnQueue.sort((a, b) => a.spawnTime - b.spawnTime);
    this.emit({ kind: 'waveStart', wave: this.waveIndex, boss: !!wave.boss });
    return true;
  }

  useAbility(heroId: number, abilityIndex: number): boolean {
    const hero = this.heroes.find((h) => h.id === heroId);
    if (!hero) return false;
    const def = HERO_DEFS[hero.defId];
    const ability = def?.abilities[abilityIndex];
    if (!ability || hero.abilityCooldowns[abilityIndex] > 0) return false;

    const eff = ability.effect;
    if (eff.kind === 'aoeDamage') {
      for (const e of this.enemies) {
        if (e.dead || e.leaked) continue;
        const d2 = (e.x - hero.x) ** 2 + (e.z - hero.z) ** 2;
        if (d2 <= eff.radius * eff.radius) {
          this.applyDamage(e, eff.damage, eff.damageType);
          // Optional accompanying slow (e.g. Kael's Whirlwind stagger).
          if (eff.slowPower !== undefined && eff.slowDuration !== undefined) {
            this.applySlow(e, eff.slowPower, eff.slowDuration);
          }
        }
      }
      this.addEffect('burst', hero.x, hero.z, eff.radius, def.color);
    } else if (eff.kind === 'aoeSlow') {
      for (const e of this.enemies) {
        if (e.dead || e.leaked) continue;
        const d2 = (e.x - hero.x) ** 2 + (e.z - hero.z) ** 2;
        if (d2 <= eff.radius * eff.radius) this.applySlow(e, eff.slowPower, eff.duration);
      }
      this.addEffect('burst', hero.x, hero.z, eff.radius, 0x9fd4e8);
    } else if (eff.kind === 'globalSlow') {
      for (const e of this.enemies) {
        if (!e.dead && !e.leaked) this.applySlow(e, eff.slowPower, eff.duration);
      }
    } else if (eff.kind === 'towerBuff') {
      this.rallyBuffs.push({ x: hero.x, z: hero.z, mult: eff.mult, remaining: eff.duration });
    }

    hero.abilityCooldowns[abilityIndex] = ability.cooldown;
    this.emit({ kind: 'ability', heroId });
    return true;
  }

  private applySlow(e: EnemyInstance, power: number, duration: number): void {
    if (power < e.slowFactor) e.slowFactor = power;
    if (duration > e.slowRemaining) e.slowRemaining = duration;
  }

  // -------------------------------------------------------------------------
  // Spawning & auras
  // -------------------------------------------------------------------------

  private spawnEnemy(typeId: string, pathIndex: number, distance = 0): void {
    const type = ENEMY_TYPES[typeId];
    if (!type) return;
    const path = this.paths[pathIndex];
    // Difficulty (B4) scales every spawned enemy's HP and shield; map hpScale stacks on top.
    const scale = (this.map.hpScale ?? 1) * this.hpMult;
    const bossMult = type.boss ? bossScale(this.mapIndex) : 1;
    const hp = Math.round(type.hp * scale * bossMult);
    const enemy: EnemyInstance = {
      id: this.nextId++,
      typeId,
      hp,
      maxHp: hp,
      shield: Math.round(type.shield * scale * bossMult),
      maxShield: Math.round(type.shield * scale * bossMult),
      pathIndex,
      distance,
      totalLength: path.totalLength,
      baseSpeed: type.speed,
      slowFactor: 1,
      slowRemaining: 0,
      dots: [],
      auraMult: 1,
      auraResist: 1,
      auraSlow: 1,
      armorBonus: 0,
      summonCooldown: 8,
      enraged: false,
      dead: false,
      leaked: false,
      x: 0,
      z: 0,
      spawnTime: this.time,
    };
    const p = pointAtPathInto(path, distance, posScratch);
    enemy.x = p.x;
    enemy.z = p.z;
    this.enemies.push(enemy);
    this.enemyById.set(enemy.id, enemy);
  }

  /** Cached statsFor() per tower; callers must invalidate on upgrade/sell. */
  private towerStats(t: TowerInstance): TowerStats {
    let s = this.statsCache.get(t.id);
    if (!s) {
      s = statsFor(t.defId, t.level, t.branchId);
      this.statsCache.set(t.id, s);
    }
    return s;
  }

  /** Drop enemies that died or leaked; keeps the array (and lookups) bounded. */
  private pruneEnemies(): void {
    let write = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead || e.leaked) {
        this.enemyById.delete(e.id);
      } else {
        this.enemies[write++] = e;
      }
    }
    this.enemies.length = write;
  }

  private recomputeAuras(): void {
    for (const e of this.enemies) {
      if (e.dead || e.leaked) continue;
      e.auraMult = 1;
      e.auraResist = 1;
      e.auraSlow = 1;
    }
    // Banner enemies speed up and toughen nearby enemies.
    const banners = this.enemies.filter((e) => !e.dead && !e.leaked && ENEMY_TYPES[e.typeId].ability === 'aura');
    for (const banner of banners) {
      const r2 = 9 * 9;
      for (const e of this.enemies) {
        if (e === banner || e.dead || e.leaked) continue;
        const d2 = (e.x - banner.x) ** 2 + (e.z - banner.z) ** 2;
        if (d2 <= r2) {
          e.auraMult = Math.max(e.auraMult, 1.15);
          e.auraResist = Math.min(e.auraResist, 0.85);
        }
      }
    }
    // Beacon-specialized war halls apply a continuous slow aura.
    for (const tower of this.towers) {
      if (tower.defId === 'warhall' && tower.branchId === 'beacon') {
        const stats = this.towerStats(tower);
        const r2 = stats.buffRange * stats.buffRange;
        for (const e of this.enemies) {
          if (e.dead || e.leaked) continue;
          const d2 = (e.x - tower.x) ** 2 + (e.z - tower.z) ** 2;
          if (d2 <= r2) e.auraSlow = Math.min(e.auraSlow, stats.slowPower);
        }
      }
    }
  }

  private recomputeTowerBuffs(): void {
    for (const buff of this.rallyBuffs) buff.remaining -= this.lastDt;
    this.rallyBuffs = this.rallyBuffs.filter((b) => b.remaining > 0);
    for (const tower of this.towers) {
      let mult = 1;
      // War halls: strongest aura wins.
      let hallMult = 0;
      for (const hall of this.towers) {
        if (hall.defId !== 'warhall') continue;
        const stats = this.towerStats(hall);
        const d2 = (tower.x - hall.x) ** 2 + (tower.z - hall.z) ** 2;
        if (d2 <= stats.buffRange * stats.buffRange) hallMult = Math.max(hallMult, stats.buffDamageMult);
      }
      mult += hallMult;
      // Rally cries stack.
      for (const buff of this.rallyBuffs) {
        const d2 = (tower.x - buff.x) ** 2 + (tower.z - buff.z) ** 2;
        if (d2 <= 13 * 13) mult += buff.mult;
      }
      tower.buffMult = mult;
    }
  }

  private lastDt = 0;

  // -------------------------------------------------------------------------
  // Targeting & damage
  // -------------------------------------------------------------------------

  private findTarget(x: number, z: number, range: number, canHitFlying: boolean): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    const r2 = range * range;
    for (const e of this.enemies) {
      if (e.dead || e.leaked) continue;
      const type = ENEMY_TYPES[e.typeId];
      if (type.flying && !canHitFlying) continue;
      const d2 = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d2 > r2) continue;
      if (!best || e.distance > best.distance) best = e;
    }
    return best;
  }

  private applyDamage(e: EnemyInstance, amount: number, type: DamageType, credit?: TowerInstance | null): number {
    if (e.dead || e.leaked) return 0;
    const typeDef = ENEMY_TYPES[e.typeId];
    const dmg = computeDamage(amount, type, {
      armor: typeDef.armor + e.armorBonus,
      magicResist: typeDef.magicResist,
      auraResist: e.auraResist,
    });
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, dmg);
      e.shield -= absorbed;
      const remaining = dmg - absorbed;
      e.hp -= remaining;
    } else {
      e.hp -= dmg;
    }
    // Attribute post-resistance damage to the source tower for the B3 summary.
    if (credit) credit.totalDamageDealt += dmg;
    if (e.hp <= 0) {
      this.killEnemy(e, credit);
    }
    return dmg;
  }

  private killEnemy(e: EnemyInstance, credit?: TowerInstance | null): void {
    if (e.dead) return;
    e.dead = true;
    const type = ENEMY_TYPES[e.typeId];
    this.gold += type.bounty;
    if (credit) credit.kills++;
    this.emit({ kind: 'kill', bounty: type.bounty });
  }

  // -------------------------------------------------------------------------
  // Effects & projectiles
  // -------------------------------------------------------------------------

  private addEffect(kind: EngineEffect['kind'], ax: number, az: number, radius: number, color: number, bx = ax, bz = az): void {
    const ttl = kind === 'beam' ? 0.25 : 0.5;
    this.effects.push({
      id: this.nextId++,
      kind,
      ax,
      az,
      bx,
      bz,
      radius,
      color,
      ttl,
      remaining: ttl,
    });
    if (this.effects.length > 40) this.effects.shift();
  }

  /**
   * Projectile pool invariant (A-M2): every slot is either active, or its
   * index sits exactly once on freeProjSlots. When the free stack is empty
   * the pool is saturated — we then resolve the oldest in-flight projectile
   * at its target's last known position and reuse its slot, so a shot is
   * never silently dropped (the damage still lands, just immediately).
   */
  private spawnProjectile(
    x: number,
    z: number,
    target: EnemyInstance,
    damage: number,
    type: DamageType,
    stats: { splashRadius: number; canHitFlying: boolean; slowPower: number; slowDuration: number; dotDps: number; dotDuration: number; projectileSpeed: number },
    crit: boolean,
    color: number,
    sourceTowerId: number,
  ): void {
    // O(1) slot reuse via the free-index stack.
    let idx = this.freeProjSlots.pop();
    let proj: Projectile | undefined = idx !== undefined ? this.projectiles[idx] : undefined;
    if (proj?.active) proj = undefined; // defensive: a popped slot must be free
    if (!proj) {
      if (this.projectiles.length > 0) {
        // Saturated: land the oldest in-flight projectile now, then reuse its slot.
        let oldest = -1;
        for (let i = 0; i < this.projectiles.length; i++) {
          const p = this.projectiles[i];
          if (!p.active) continue;
          if (oldest < 0 || p.spawnOrder < this.projectiles[oldest].spawnOrder) oldest = i;
        }
        if (oldest >= 0) {
          const old = this.projectiles[oldest];
          const tgt = this.enemyById.get(old.targetId);
          // Resolve the old shot at its target's last known position (same rules
          // as a normal arrival), then claim the released slot back so the free
          // stack never lists an index we are about to reactivate.
          this.landProjectile(oldest, old, tgt ?? null);
          if (this.freeProjSlots[this.freeProjSlots.length - 1] === oldest) {
            this.freeProjSlots.pop();
          }
          proj = old;
        }
      }
      if (!proj) {
        proj = {
          active: false,
          x: 0, z: 0, targetId: 0, lastX: 0, lastZ: 0,
          speed: 0, damage: 0, damageType: 'physical',
          splashRadius: 0, canHitFlying: true, slowPower: 1, slowDuration: 0,
          dotDps: 0, dotDuration: 0, crit: false, color: 0,
          sourceTowerId: 0, spawnOrder: 0,
        };
        this.projectiles.push(proj);
        idx = this.projectiles.length - 1;
      }
    }
    proj.active = true;
    proj.x = x;
    proj.z = z;
    proj.targetId = target.id;
    proj.lastX = target.x;
    proj.lastZ = target.z;
    proj.speed = stats.projectileSpeed;
    proj.damage = damage;
    proj.damageType = type;
    proj.splashRadius = stats.splashRadius;
    proj.canHitFlying = stats.canHitFlying;
    proj.slowPower = stats.slowPower;
    proj.slowDuration = stats.slowDuration;
    proj.dotDps = stats.dotDps;
    proj.dotDuration = stats.dotDuration;
    proj.crit = crit;
    proj.color = color;
    proj.sourceTowerId = sourceTowerId;
    proj.spawnOrder = this.nextId++;
  }

  /** Deal a projectile's damage where it lands and release its pool slot. */
  private landProjectile(i: number, proj: Projectile, target: EnemyInstance | null): void {
    proj.active = false;
    this.freeProjSlots.push(i);
    if (proj.splashRadius > 0) {
      this.addEffect('blast', proj.lastX, proj.lastZ, proj.splashRadius, proj.color);
      const r2 = proj.splashRadius * proj.splashRadius;
      for (const e of this.enemies) {
        if (e.dead || e.leaked) continue;
        // Splash respects the launcher's anti-air ability (A6): a Bombard
        // shell must not damage flyers it cannot target.
        if (ENEMY_TYPES[e.typeId].flying && !proj.canHitFlying) continue;
        const d2 = (e.x - proj.lastX) ** 2 + (e.z - proj.lastZ) ** 2;
        if (d2 <= r2) {
          this.hitEnemy(e, proj);
        }
      }
    } else if (target && !target.dead && !target.leaked) {
      this.hitEnemy(target, proj);
    }
  }

  private chainLightning(tower: TowerInstance, first: EnemyInstance, damage: number, chainCount: number, color: number): void {
    this.addEffect('beam', tower.x, tower.z, 0, color, first.x, first.z);
    let current = first;
    let dmg = damage;
    const hit = new Set<number>();
    hit.add(first.id);
    this.applyDamage(first, dmg, 'magic', tower);
    for (let i = 1; i < chainCount; i++) {
      dmg *= 0.75;
      // Nearest un-hit enemy within 7 units of the previous target.
      let next: EnemyInstance | null = null;
      let bestD = 49;
      for (const e of this.enemies) {
        if (e.dead || e.leaked || hit.has(e.id)) continue;
        const d2 = (e.x - current.x) ** 2 + (e.z - current.z) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          next = e;
        }
      }
      if (!next) break;
      hit.add(next.id);
      this.addEffect('beam', current.x, current.z, 0, color, next.x, next.z);
      this.applyDamage(next, dmg, 'magic', tower);
      current = next;
    }
  }

  // -------------------------------------------------------------------------
  // Main simulation step
  // -------------------------------------------------------------------------

  tick(dt: number): void {
    if (this.phase !== 'playing') return;
    const step = Math.min(dt, 0.25);
    this.lastDt = step;
    this.time += step;

    // 1. Spawns.
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].spawnTime <= this.time) {
      const job = this.spawnQueue.shift()!;
      this.spawnEnemy(job.enemyTypeId, job.pathIndex);
    }

    // 2. Auras recomputed a few times per second.
    this.auraTimer += step;
    if (this.auraTimer >= 0.4) {
      this.auraTimer = 0;
      this.recomputeAuras();
    }
    this.recomputeTowerBuffs();

    // 3. Enemies.
    let bossAlive = false;
    for (const e of this.enemies) {
      if (e.dead || e.leaked) continue;
      if (ENEMY_TYPES[e.typeId].boss) bossAlive = true;

      if (e.slowRemaining > 0) {
        e.slowRemaining -= step;
        if (e.slowRemaining <= 0) e.slowFactor = 1;
      }

      const speed = e.baseSpeed * Math.min(e.slowFactor, e.auraSlow) * e.auraMult * (e.enraged ? 1.3 : 1);
      e.distance += speed * step;
      if (e.distance >= e.totalLength) {
        e.leaked = true;
        e.dead = true;
        const dmg = ENEMY_TYPES[e.typeId].leakDamage;
        this.coreHp -= dmg;
        this.emit({ kind: 'leak', damage: dmg });
        if (this.coreHp <= 0) {
          this.coreHp = 0;
          this.phase = 'lost';
          this.emit({ kind: 'ended', won: false });
          return;
        }
        continue;
      }
      const p = pointAtPathInto(this.paths[e.pathIndex], e.distance, posScratch);
      e.x = p.x;
      e.z = p.z;

      // Damage-over-time ticks (credited to the tower that applied them, B3).
      for (const dot of e.dots) {
        dot.remaining -= step;
        const credit = dot.sourceTowerId !== 0 ? (this.towerById.get(dot.sourceTowerId) ?? null) : null;
        this.applyDamage(e, dot.dps * step, dot.type, credit);
      }
      if (e.dots.some((d) => d.remaining <= 0)) {
        e.dots = e.dots.filter((d) => d.remaining > 0);
      }
      if (e.dead) continue;

      // Special abilities.
      const type = ENEMY_TYPES[e.typeId];
      if (type.ability === 'shieldRegen' && e.shield < e.maxShield) {
        e.shield = Math.min(e.maxShield, e.shield + 8 * step);
      }
      if (type.ability === 'summoner') {
        e.summonCooldown -= step;
        if (e.summonCooldown <= 0) {
          e.summonCooldown = 9;
          this.spawnEnemy('grunt', e.pathIndex, Math.max(0, e.distance - 3));
          this.spawnEnemy('runner', e.pathIndex, Math.max(0, e.distance - 4));
        }
        if (!e.enraged && e.hp < e.maxHp * 0.4) {
          e.enraged = true;
          e.armorBonus += 5;
        }
      }
    }
    this.bossAlive = bossAlive;

    // 4. Towers.
    for (const tower of this.towers) {
      const def = TOWER_DEFS[tower.defId];
      const stats = this.towerStats(tower);
      if (stats.attackRate <= 0) continue; // war halls do not attack
      tower.cooldown -= step;
      if (tower.cooldown > 0) continue;
      const target = this.findTarget(tower.x, tower.z, stats.range, stats.canHitFlying);
      if (!target) continue;
      tower.cooldown = 1 / stats.attackRate;
      this.emit({ kind: 'shot', towerId: tower.id, damageType: def.damageType });
      let dmg = stats.damage * tower.buffMult;
      const crit = this.rng() < stats.critChance;
      if (crit) dmg *= stats.critMult;
      if (stats.chains > 0) {
        this.chainLightning(tower, target, dmg, stats.chains, def.color);
      } else {
        this.spawnProjectile(tower.x, tower.z, target, dmg, def.damageType, stats, crit, def.color, tower.id);
      }
    }

    // 5. Heroes.
    for (const hero of this.heroes) {
      const def = HERO_DEFS[hero.defId];
      // War Council halls speed up ability recharge while the hero is inside.
      let recharge = 1;
      for (const hall of this.towers) {
        if (hall.defId === 'warhall' && hall.branchId === 'council') {
          const stats = this.towerStats(hall);
          const d2 = (hero.x - hall.x) ** 2 + (hero.z - hall.z) ** 2;
          if (d2 <= stats.buffRange * stats.buffRange) recharge = 1.25;
        }
      }
      for (let i = 0; i < hero.abilityCooldowns.length; i++) {
        hero.abilityCooldowns[i] = Math.max(0, hero.abilityCooldowns[i] - step * recharge);
      }
      hero.attackCooldown -= step;
      if (hero.attackCooldown <= 0) {
        const target = this.findTarget(hero.x, hero.z, def.attack.range, def.attack.canHitFlying);
        if (target) {
          hero.attackCooldown = 1 / def.attack.attackRate;
          this.emit({ kind: 'heroShot', heroId: hero.id, damageType: def.attack.damageType });
          this.applyDamage(target, def.attack.damage, def.attack.damageType);
        }
      }
    }

    // 6. Projectiles (homing; splash on arrival). Landing logic lives in
    // landProjectile() so the pool-saturation path in spawnProjectile() reuses
    // exactly the same code (A-M2).
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      if (!proj.active) continue;
      const target = this.enemyById.get(proj.targetId);
      if (target && !target.dead && !target.leaked) {
        proj.lastX = target.x;
        proj.lastZ = target.z;
      }
      const dx = proj.lastX - proj.x;
      const dz = proj.lastZ - proj.z;
      const dist = Math.hypot(dx, dz);
      const move = proj.speed * step;
      if (dist <= move || dist < 0.001) {
        this.landProjectile(i, proj, target ?? null);
      } else {
        proj.x += (dx / dist) * move;
        proj.z += (dz / dist) * move;
      }
    }

    // 6.5. Prune dead/leaked enemies so arrays and lookups stay bounded (A3).
    this.pruneEnemies();

    // 7. Effects decay.
    for (const fx of this.effects) fx.remaining -= step;
    this.effects = this.effects.filter((fx) => fx.remaining > 0);

    // 8. Wave completion / victory. Enemies were pruned above, so an empty
    // array with an empty spawn queue means the wave is fully resolved.
    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      const wave = this.map.waves[this.waveIndex - 1];
      this.waveActive = false;
      this.gold += wave.reward;
      this.waveCooldown = AUTO_WAVE_DELAY; // start the next wave's countdown (B7)
      this.emit({ kind: 'waveCleared', wave: this.waveIndex, reward: wave.reward });
      if (this.waveIndex >= this.map.waves.length) {
        this.phase = 'won';
        this.emit({ kind: 'ended', won: true });
      }
    }

    // 8.5. Between-wave auto-start countdown (B7). Wave 1 stays manual so the
    // player always has unlimited setup time; later waves begin automatically
    // after AUTO_WAVE_DELAY seconds, and the Start Wave button skips ahead.
    if (this.phase === 'playing' && !this.waveActive && this.waveIndex > 0 && this.waveIndex < this.map.waves.length) {
      this.waveCooldown -= step;
      if (this.waveCooldown <= 0) this.startWave();
    }
  }

  private hitEnemy(e: EnemyInstance, proj: Projectile): void {
    this.emit({ kind: 'hit', damageType: proj.damageType });
    // Credit damage/kills to the tower that fired the shot (B3). Sold towers
    // simply stop receiving credit.
    const credit = proj.sourceTowerId !== 0 ? (this.towerById.get(proj.sourceTowerId) ?? null) : null;
    this.applyDamage(e, proj.damage, proj.damageType, credit);
    if (proj.slowPower < 1) this.applySlow(e, proj.slowPower, proj.slowDuration);
    if (proj.dotDps > 0) {
      e.dots.push({ type: proj.damageType, dps: proj.dotDps, remaining: proj.dotDuration, sourceTowerId: proj.sourceTowerId });
      if (e.dots.length > 6) e.dots.shift();
    }
  }

  // -------------------------------------------------------------------------
  // Snapshot for the UI
  // -------------------------------------------------------------------------

  snapshot(): GameSnapshot {
    return {
      phase: this.phase,
      gold: this.gold,
      coreHp: this.coreHp,
      coreMaxHp: this.map.coreHp,
      wave: this.waveIndex,
      waveActive: this.waveActive,
      wavesTotal: this.map.waves.length,
      // 0 while a wave runs, before wave 1, or when none remain (B7).
      nextWaveIn: !this.waveActive && this.waveIndex > 0 && this.waveIndex < this.map.waves.length
        ? Math.max(0, this.waveCooldown)
        : 0,
      enemiesAlive: this.enemies.filter((e) => !e.dead && !e.leaked).length,
      // Live towers first, then sold ones (pass-3 fix 1: sold towers keep
      // their stats in the end-of-run report, flagged sold: true).
      towers: [
        ...this.towers.map((t) => ({
          id: t.id,
          defId: t.defId,
          level: t.level,
          branchId: t.branchId,
          gx: t.gx,
          gz: t.gz,
          kills: t.kills,
          damageDealt: Math.round(t.totalDamageDealt),
          sold: false,
        })),
        ...this.soldTowerLog,
      ],
      heroes: this.heroes.map((h) => ({
        id: h.id,
        defId: h.defId,
        spotIndex: h.spotIndex,
        cooldowns: [h.abilityCooldowns[0], h.abilityCooldowns[1]],
        deployed: true,
      })),
      elapsed: this.time,
      bossAlive: this.bossAlive,
    };
  }
}