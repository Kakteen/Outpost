// Presentational pieces of the game screen: HUD, build bar, upgrade panel,
// hero bar, overlays. All state lives in GameScreen; these are pure views.

import type { GameSnapshot, TowerDef, HeroDef, Settings, Difficulty } from '../engine/types';
import { difficultyMeta } from '../engine/difficulty';

/** P4: mm:ss run-time display for the end card.
 * Pass-4: round the TOTAL first — rounding seconds % 60 alone could yield
 * "0:60"/"1:60" when the remainder is >= 59.5. */
function formatRunTime(seconds: number): string {
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function HudTop({
  snap,
  speed,
  onPause,
  onToggleSpeed,
  onStartWave,
  canStartWave,
}: {
  snap: GameSnapshot;
  speed: number;
  onPause: () => void;
  onToggleSpeed: () => void;
  onStartWave: () => void;
  canStartWave: boolean;
}) {
  const coreFrac = Math.max(0, snap.coreHp / snap.coreMaxHp);
  return (
    <div className="hud-top">
      <div className="hud-item">
        <span className="gold-label">{snap.gold}</span>
        <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>gold</span>
      </div>
      <div className="hud-item">
        <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>CORE</span>
        <div className="core-bar">
          <div className="core-fill" style={{ width: `${coreFrac * 100}%` }} />
        </div>
        <span style={{ fontSize: 13 }}>{snap.coreHp}</span>
      </div>
      <div className="hud-item wave-label">
        {snap.wave === 0 && !snap.waveActive
          ? `Next: wave 1 / ${snap.wavesTotal}`
          : `Wave ${snap.wave} / ${snap.wavesTotal}`}
        {snap.waveActive && <span style={{ color: 'var(--accent-2)' }}> · {snap.enemiesAlive} enemies</span>}
        {/* B7: between-wave countdown — wave 1 waits indefinitely, later waves
            auto-start after the engine's cooldown unless skipped. */}
        {!snap.waveActive && snap.nextWaveIn > 0 && snap.phase === 'playing' && (
          <span style={{ color: 'var(--accent-2)' }}> · next in {Math.ceil(snap.nextWaveIn)}s</span>
        )}
      </div>
      {canStartWave && !snap.waveActive && snap.phase === 'playing' && (
        <button
          className="btn primary small"
          onClick={onStartWave}
          title={snap.nextWaveIn > 0 ? 'Skip the auto-start countdown' : 'Send the next wave now'}
        >
          Start Wave
        </button>
      )}
      <button className="btn small" onClick={onToggleSpeed}>
        {speed}x
      </button>
      <button className="btn small" onClick={onPause}>
        Pause
      </button>
    </div>
  );
}

export function BuildBar({
  defs,
  gold,
  placingId,
  flashId,
  onPick,
  onBlocked,
}: {
  defs: TowerDef[];
  gold: number;
  placingId: string | null;
  flashId: string | null;
  onPick: (id: string) => void;
  onBlocked: (id: string) => void;
}) {
  return (
    <div className="hud-bottom">
      {defs.map((def) => {
        const affordable = gold >= def.cost;
        const flashing = flashId === def.id;
        // A12: surface targeting restrictions visibly (title tooltips are not
        // discoverable). Cannon shells cannot damage flying enemies.
        const noAntiAir = def.levels.every((l) => !l.canHitFlying);
        // A-MR1: role badges derived from the defs — a tower that never attacks
        // is support, and one that always chains is a chain attacker.
        const support = def.levels.every((l) => l.attackRate <= 0);
        const chains = def.levels.every((l) => l.chains > 0);
        return (
          <button
            key={def.id}
            className={`build-btn ${placingId === def.id ? 'active' : ''} ${flashing ? 'insufficient' : ''}`}
            onClick={() => {
              if (affordable) onPick(def.id);
              else onBlocked(def.id);
            }}
            title={def.description}
          >
            <div className="tower-dot" style={{ background: `#${def.color.toString(16).padStart(6, '0')}` }} />
            <div className="tower-name">{def.name}</div>
            <div className="tower-cost" style={{ color: affordable ? 'var(--accent)' : 'var(--bad)' }}>
              {def.cost}
            </div>
            {noAntiAir && <div className="tower-flag">NO FLYERS</div>}
            {support && <div className="tower-flag">SUPPORT</div>}
            {chains && <div className="tower-flag">CHAINS</div>}
          </button>
        );
      })}
    </div>
  );
}

export interface UpgradePanelData {
  towerId: number;
  defName: string;
  levelLabel: string;
  desc: string;
  damage: number;
  rate: number;
  range: number;
  dps: number;
  upgradeCost: number | null; // null when at level 3 (branch choice instead)
  /** B8: each branch ships precomputed "old → new" stat lines for its preview. */
  branches: { id: string; name: string; description: string; cost: number; deltaLines: string[] }[] | null;
  sellValue: number;
}

export function UpgradePanel({
  data,
  gold,
  onUpgrade,
  onBranch,
  onSell,
  onClose,
}: {
  data: UpgradePanelData;
  gold: number;
  onUpgrade: () => void;
  onBranch: (branchId: string) => void;
  onSell: () => void;
  onClose: () => void;
}) {
  return (
    <div className="panel">
      <h3>{data.defName}</h3>
      <div className="stat-row">
        <span>Level</span>
        <b>{data.levelLabel}</b>
      </div>
      <div className="stat-row">
        <span>Damage</span>
        <b>{data.damage.toFixed(1)}</b>
      </div>
      <div className="stat-row">
        <span>Rate</span>
        <b>{data.rate.toFixed(2)}/s</b>
      </div>
      <div className="stat-row">
        <span>Range</span>
        <b>{data.range.toFixed(1)}</b>
      </div>
      <div className="stat-row">
        <span>DPS</span>
        <b>{data.dps.toFixed(1)}</b>
      </div>
      <p className="desc">{data.desc}</p>
      {data.upgradeCost !== null && (
        <button className="btn primary small" disabled={gold < data.upgradeCost} onClick={onUpgrade}>
          Upgrade ({data.upgradeCost})
        </button>
      )}
      {data.branches && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>Choose a specialization:</div>
          {data.branches.map((b) => (
            <div key={b.id} className="branch-option">
              <button
                className="btn small"
                disabled={gold < b.cost}
                onClick={() => onBranch(b.id)}
                title={b.description}
              >
                {/* A4: the specialization is a purchase — show and gate its cost. */}
                {b.name} ({b.cost})
              </button>
              {/* B8: preview what the specialization actually changes before buying. */}
              {b.deltaLines.length > 0 && <div className="branch-deltas">{b.deltaLines.join(' · ')}</div>}
            </div>
          ))}
        </>
      )}
      <button className="btn danger small" onClick={onSell}>
        Sell (+{data.sellValue})
      </button>
      <button className="btn small" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

export function HeroBar({
  heroDefs,
  deployedHeroes,
  heroPlacingId,
  onAbility,
  onDeployPick,
}: {
  heroDefs: HeroDef[];
  deployedHeroes: { defId: string; cooldowns: [number, number]; id: number }[];
  heroPlacingId: string | null;
  onAbility: (heroId: number, abilityIndex: number) => void;
  onDeployPick: (heroId: string) => void;
}) {
  return (
    <div className="hud-bottom hero-bar">
      {deployedHeroes.map((h) => {
        const def = heroDefs.find((d) => d.id === h.defId);
        if (!def) return null;
        return (
          <div key={h.id} className="hero-btn">
            <div style={{ color: `#${def.color.toString(16).padStart(6, '0')}`, fontSize: 12 }}>{def.name}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {def.abilities.map((ab, i) => {
                const cd = h.cooldowns[i];
                const ready = cd <= 0;
                return (
                  <button
                    key={ab.id}
                    className="ability-btn"
                    disabled={!ready}
                    onClick={() => onAbility(h.id, i)}
                    title={ab.description}
                  >
                    {ab.name}
                    {!ready && <div className="cd-overlay">{Math.ceil(cd)}s</div>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {heroDefs
        .filter((d) => !deployedHeroes.some((h) => h.defId === d.id))
        .map((d) => (
          <button
            key={d.id}
            className={`hero-btn ${heroPlacingId === d.id ? 'active' : ''}`}
            onClick={() => onDeployPick(d.id)}
            title={d.description}
          >
            <span>Deploy {d.name}</span>
          </button>
        ))}
      {heroPlacingId && (
        <div style={{ fontSize: 12, color: 'var(--accent-2)' }}>Click a glowing spot to deploy</div>
      )}
    </div>
  );
}

export function PauseOverlay({
  onResume,
  onRestart,
  onSettings,
  onQuit,
}: {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onQuit: () => void;
}) {
  return (
    <div className="overlay">
      <div className="overlay-card">
        <h2 style={{ color: 'var(--accent-2)' }}>PAUSED</h2>
        <div className="overlay-buttons">
          <button className="btn primary" onClick={onResume}>
            Resume
          </button>
          <button className="btn" onClick={onRestart}>
            Restart
          </button>
          <button className="btn" onClick={onSettings}>
            Settings
          </button>
          <button className="btn danger" onClick={onQuit}>
            Quit
          </button>
        </div>
      </div>
    </div>
  );
}

export function EndOverlay({
  won,
  wave,
  wavesTotal,
  towerRows,
  elapsed,
  difficulty,
  onReplay,
  onNext,
  onQuit,
}: {
  won: boolean;
  wave: number;
  wavesTotal: number;
  /** B3: per-tower lifetime report for the end screen (empty = hide section).
   * Pass-3 fix 1: towers sold mid-run are included here, flagged sold. */
  towerRows: { name: string; kills: number; damage: number; sold: boolean }[];
  /** P4: run duration and the difficulty the run was played on. */
  elapsed: number;
  difficulty: Difficulty;
  onReplay: () => void;
  onNext: (() => void) | null;
  onQuit: () => void;
}) {
  return (
    <div className="overlay">
      <div className="overlay-card">
        <h2 className={won ? 'victory' : 'defeat'}>{won ? 'VICTORY' : 'DEFEAT'}</h2>
        <div style={{ color: 'var(--text-dim)', fontSize: 14 }}>
          {won ? 'The outpost stands. All waves repelled.' : `Fell at wave ${wave} of ${wavesTotal}.`}
        </div>
        {/* P4: run meta — duration and difficulty, same dim styling as above. */}
        <div style={{ color: 'var(--text-dim)', fontSize: 12 }}>
          Time {formatRunTime(elapsed)} · Difficulty {difficultyMeta(difficulty).label}
        </div>
        {towerRows.length > 0 && (
          <div className="end-report">
            <div className="end-report-title">Tower report</div>
            {towerRows.map((t, i) => (
              <div key={i} className={`end-report-row${t.sold ? ' sold' : ''}`}>
                <span className="end-report-name">
                  {t.name}
                  {t.sold && <span className="end-report-sold">SOLD</span>}
                </span>
                <span>{t.kills} kills</span>
                <span>{t.damage.toLocaleString()} dmg</span>
              </div>
            ))}
          </div>
        )}
        <div className="overlay-buttons">
          <button className="btn" onClick={onReplay}>
            Replay
          </button>
          {won && onNext && (
            <button className="btn primary" onClick={onNext}>
              Next Mission
            </button>
          )}
          <button className="btn" onClick={onQuit}>
            Campaign
          </button>
        </div>
      </div>
    </div>
  );
}

/** B2: one-time onboarding overlay for first-time players (GameScreen gates it
 * on the saved "tutorial seen" flag). */
export function TutorialOverlay({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="overlay">
      <div className="overlay-card">
        <h2 style={{ color: 'var(--accent)' }}>WELCOME, COMMANDER</h2>
        <div className="tutorial-lines">
          <div>
            <b>Build</b> — pick a tower in the bottom bar, then click an empty cell. Esc cancels.
          </div>
          <div>
            <b>Heroes</b> — deploy on the glowing spots; abilities recharge on their own.
          </div>
          <div>
            <b>Waves</b> — wave 1 waits for you as long as you like. After a wave clears, the
            next one auto-starts after 8 seconds; <b>Start Wave</b> skips the countdown.
          </div>
          <div>
            <b>Speed</b> — the speed button cycles 1x / 2x / 3x. Pause anytime.
          </div>
        </div>
        <button className="btn primary" onClick={onDismiss}>
          Got it
        </button>
      </div>
    </div>
  );
}

export function BossBanner() {
  return <div className="boss-banner">BOSS ENCOUNTER</div>;
}

export function WaveToast({ text }: { text: string }) {
  return <div className="wave-toast">{text}</div>;
}

export type { Settings };