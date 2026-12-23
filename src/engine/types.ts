// Shared type definitions for the OUTPOST game engine.
// Pure TypeScript — no DOM, no Three.js, no React.

export type DamageType = 'physical' | 'magic' | 'fire' | 'frost' | 'poison';

export interface Vec2 {
  x: number;
  z: number;
}

export type Theme = 'forest' | 'desert' | 'frozen' | 'volcanic';

/** Campaign difficulty mode. "normal" is the tuned baseline (B4). */
export type Difficulty = 'recruit' | 'normal' | 'veteran';

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------

export interface EnemyType {
  id: string;
  name: string;
  hp: number;
  speed: number; // world units per second along the path
  flying: boolean;
  /** Flat reduction applied to each incoming physical/fire hit (min 1 dmg). */
  armor: number;
  /** Multiplier applied to incoming magic damage (0.7 = takes 70%). */
  magicResist: number;
  /** Absorb pool that takes damage before HP. */
  shield: number;
  bounty: number; // gold awarded on kill
  leakDamage: number; // core HP lost when the enemy reaches the core
  radius: number; // visual/selection radius
  color: number; // 0xRRGGBB accent color
  ability?: EnemyAbility;
  /** Boss multiplier applied to HP/shield by map index. */
  boss?: boolean;
}

export type EnemyAbility = 'aura' | 'summoner' | 'shieldRegen';

export interface Dot {
  type: DamageType;
  dps: number;
  remaining: number;
  /** Tower that applied this DoT, for kill/damage attribution (0 = none). */
  sourceTowerId: number;
}

export interface EnemyInstance {
  id: number;
  typeId: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  pathIndex: number;
  distance: number; // world units travelled along its path
  totalLength: number;
  baseSpeed: number;
  slowFactor: number; // multiplicative slow, clamped to (0,1]
  slowRemaining: number;
  dots: Dot[];
  auraMult: number; // speed multiplier granted by support auras (recomputed)
  auraResist: number; // damage-taken multiplier from auras (recomputed)
  auraSlow: number; // continuous slow from beacon auras (recomputed)
  armorBonus: number; // extra armor from boss enrage
  summonCooldown: number;
  enraged: boolean;
  dead: boolean;
  leaked: boolean;
  /** Cached world position, updated each tick. */
  x: number;
  z: number;
  spawnTime: number;
}

// ---------------------------------------------------------------------------
// Towers
// ---------------------------------------------------------------------------

export interface TowerStats {
  damage: number;
  attackRate: number; // attacks per second
  range: number;
  splashRadius: number; // 0 = single target
  chains: number; // chain lightning target count (0 = projectile only)
  slowPower: number; // multiplicative slow applied to hit enemies (0 = none)
  slowDuration: number;
  dotDps: number; // poison/burn damage per second applied on hit
  dotDuration: number;
  buffDamageMult: number; // aura damage buff for nearby towers (support)
  buffRange: number;
  projectileSpeed: number;
  canHitFlying: boolean;
  critChance: number;
  critMult: number;
}

export interface TowerBranch {
  id: string;
  name: string;
  description: string;
  stats: Partial<TowerStats>;
  meshAccent: string; // key for the renderer to add specialty geometry
  /** Gold charged to apply this specialization at level 3 (counted in sell value). */
  branchCost: number;
}

export interface TowerDef {
  id: string;
  name: string;
  description: string;
  damageType: DamageType;
  cost: number;
  sellRatio: number;
  color: number;
  /** Stats at each level: [1, 2, 3]. */
  levels: [TowerStats, TowerStats, TowerStats];
  /** Chosen when the player upgrades from level 3 (each branch has its own branchCost). */
  branches: [TowerBranch, TowerBranch];
  upgradeCosts: [number, number]; // cost 1->2, cost 2->3
}

export interface TowerInstance {
  id: number;
  defId: string;
  level: number; // 1..3, or 4 when specialized
  branchId: string | null;
  gx: number; // grid cell
  gz: number;
  x: number;
  z: number;
  cooldown: number;
  buffMult: number; // damage multiplier from nearby support towers
  /** Lifetime kill count, credited for damage this tower dealt (B3). */
  kills: number;
  /** Lifetime damage dealt after resistances, credited to this tower (B3). */
  totalDamageDealt: number;
}

// ---------------------------------------------------------------------------
// Heroes
// ---------------------------------------------------------------------------

export type HeroAbilityEffect =
  | { kind: 'aoeDamage'; damageType: DamageType; damage: number; radius: number; slowPower?: number; slowDuration?: number }
  | { kind: 'aoeSlow'; slowPower: number; duration: number; radius: number }
  | { kind: 'globalSlow'; slowPower: number; duration: number }
  | { kind: 'towerBuff'; mult: number; duration: number };

export interface HeroAbility {
  id: string;
  name: string;
  description: string;
  cooldown: number;
  effect: HeroAbilityEffect;
}

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  description: string;
  color: number;
  attack: {
    damage: number;
    attackRate: number;
    range: number;
    damageType: DamageType;
    canHitFlying: boolean;
  };
  abilities: [HeroAbility, HeroAbility];
}

export interface HeroInstance {
  id: number;
  defId: string;
  spotIndex: number;
  x: number;
  z: number;
  attackCooldown: number;
  abilityCooldowns: [number, number];
}

// ---------------------------------------------------------------------------
// Waves & maps
// ---------------------------------------------------------------------------

export interface WaveGroup {
  enemyType: string;
  count: number;
  interval: number; // seconds between spawns within the group
  delay: number; // seconds after wave start before the group begins
  pathIndex?: number; // defaults to cycling across all paths
}

export interface WaveDef {
  groups: WaveGroup[];
  boss?: boolean;
  reward: number; // gold awarded when the wave is cleared
}

export interface PathDef {
  waypoints: Vec2[]; // world coordinates
}

export interface HeroSpot {
  id: string;
  pos: Vec2;
}

export interface MapDef {
  id: string;
  name: string;
  theme: Theme;
  difficulty: number; // 1..5
  description: string;
  gridW: number;
  gridH: number;
  cellSize: number;
  paths: PathDef[];
  heroSpots: HeroSpot[];
  coreHp: number;
  startGold: number;
  waves: WaveDef[];
  /** Optional per-map HP scale applied to every spawned enemy (HP and shield). */
  hpScale?: number;
}

// ---------------------------------------------------------------------------
// Engine events & snapshots (consumed by UI / audio / renderer)
// ---------------------------------------------------------------------------

export type EngineEvent =
  | { kind: 'shot'; towerId: number; damageType: DamageType }
  | { kind: 'heroShot'; heroId: number; damageType: DamageType }
  | { kind: 'hit'; damageType: DamageType }
  | { kind: 'kill'; bounty: number }
  | { kind: 'leak'; damage: number }
  | { kind: 'waveStart'; wave: number; boss: boolean }
  | { kind: 'waveCleared'; wave: number; reward: number }
  | { kind: 'ability'; heroId: number }
  | { kind: 'ended'; won: boolean };

export interface TowerSnapshot {
  id: number;
  defId: string;
  level: number;
  branchId: string | null;
  gx: number;
  gz: number;
  /** Lifetime stats for the end-of-run summary (B3). */
  kills: number;
  damageDealt: number;
  /** True for towers sold mid-run — their stats stay in the end report. */
  sold: boolean;
}

export interface HeroSnapshot {
  id: number;
  defId: string;
  spotIndex: number;
  cooldowns: [number, number];
  deployed: boolean;
}

export interface GameSnapshot {
  phase: 'playing' | 'won' | 'lost';
  gold: number;
  coreHp: number;
  coreMaxHp: number;
  wave: number; // 1-based wave currently running (or last completed)
  waveActive: boolean;
  wavesTotal: number;
  /** Seconds until the next wave auto-starts (0 when a wave is running or none remain) (B7). */
  nextWaveIn: number;
  enemiesAlive: number;
  towers: TowerSnapshot[];
  heroes: HeroSnapshot[];
  elapsed: number;
  bossAlive: boolean;
}

export interface Settings {
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}