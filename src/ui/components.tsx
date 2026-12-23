// Shared UI screens: main menu, campaign select, enemy codex, settings panel.

import { useState } from 'react';
import { MAPS } from '../engine/maps';
import { ENEMY_TYPES } from '../engine/enemies';
import { HERO_IDS } from '../engine/heroes';
import { DIFFICULTIES, DEFAULT_DIFFICULTY, difficultyMeta } from '../engine/difficulty';
import type { Difficulty } from '../engine/types';
import type { SaveData } from '../state/persistence';
import type { AudioSystem } from '../audio/AudioSystem';

/** P1: compact multiplier text ("1.15", "0.86") — never float noise. */
function formatMult(n: number): string {
  return Number(n.toFixed(2)).toString();
}

export function MainMenu({
  onPlay,
  onCodex,
  onSettings,
  firstRun,
}: {
  onPlay: () => void;
  /** B1: opens the enemy codex. */
  onCodex: () => void;
  onSettings: () => void;
  /** B2: true until the player has seen the in-game tutorial. */
  firstRun: boolean;
}) {
  return (
    <div className="screen menu-screen">
      <div className="title">OUTPOST</div>
      <div className="subtitle">HOLD THE LINE. DEFEND THE CORE.</div>
      <div className="menu-buttons">
        <button className="btn primary" onClick={onPlay}>
          Campaign
        </button>
        <button className="btn" onClick={onCodex}>
          Enemy Codex
        </button>
        <button className="btn" onClick={onSettings}>
          Settings
        </button>
      </div>
      {firstRun && (
        <div className="menu-hint">
          First mission? An in-game tutorial walks you through the basics.
        </div>
      )}
    </div>
  );
}

export function CodexScreen({ onBack }: { onBack: () => void }) {
  // B1: the codex reads straight from the enemy defs — it cannot drift from
  // the engine's actual roster.
  const enemies = Object.values(ENEMY_TYPES);
  return (
    <div className="screen codex-screen">
      <h2 style={{ color: 'var(--accent)', letterSpacing: 6 }}>ENEMY CODEX</h2>
      <div className="codex-grid">
        {enemies.map((e) => (
          <div key={e.id} className={`codex-card ${e.boss ? 'boss' : ''}`}>
            <div className="codex-head">
              <div className="codex-swatch" style={{ background: `#${e.color.toString(16).padStart(6, '0')}` }} />
              <h3>
                {e.name}
                {e.boss && <span className="codex-boss-tag">BOSS</span>}
              </h3>
            </div>
            <div className="codex-stats">
              <span>HP {e.hp}</span>
              <span>Speed {e.speed}</span>
              <span>Armor {e.armor}</span>
              <span title="Fraction of magic damage this enemy takes">Magic ×{e.magicResist}</span>
              <span>Shield {e.shield}</span>
              <span>Bounty {e.bounty}</span>
            </div>
            <div className="codex-tags">
              {e.flying && <span className="codex-tag">FLYING</span>}
              {e.ability === 'aura' && <span className="codex-tag">AURA</span>}
              {e.ability === 'summoner' && <span className="codex-tag">SUMMONS MINIONS</span>}
              {e.ability === 'shieldRegen' && <span className="codex-tag">REGENERATES SHIELDS</span>}
            </div>
            <div className="codex-leak">Leaks {e.leakDamage} core HP</div>
          </div>
        ))}
      </div>
      {/* P2: the listed stats are base values — say so before anyone plans
          a push around them. */}
      <div className="screen-hint">
        Stats shown at Normal difficulty. Harder maps and Veteran mode scale enemy HP and shields.
      </div>
      <div style={{ display: 'flex', gap: 12 }}>
        <button className="btn" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}

export function CampaignSelect({
  save,
  onPlayMap,
  onSetDifficulty,
  onSettings,
  onBack,
}: {
  save: SaveData;
  onPlayMap: (mapIndex: number) => void;
  /** B4: remember the difficulty chosen for a specific map. */
  onSetDifficulty: (mapId: string, difficulty: Difficulty) => void;
  onSettings: () => void;
  onBack: () => void;
}) {
  return (
    <div className="screen campaign-screen">
      <h2 style={{ color: 'var(--accent)', letterSpacing: 6 }}>CAMPAIGN</h2>
      <div className="campaign-grid">
        {MAPS.map((map, i) => {
          const unlocked = i <= save.unlockedLevel;
          const best = save.best[map.id];
          // B4: per-map difficulty; missing entries fall back to the baseline.
          const current = save.difficultyByLevel[map.id] ?? DEFAULT_DIFFICULTY;
          // P1: the engine stacks map hpScale on top of the difficulty's
          // hpMult — show both the map's scale and their product.
          const mapHp = map.hpScale ?? 1;
          const effHp = mapHp * difficultyMeta(current).hpMult;
          return (
            <div
              key={map.id}
              className={`map-card ${unlocked ? 'unlocked' : 'locked'}`}
              onClick={unlocked ? () => onPlayMap(i) : undefined}
            >
              <h3>{map.name}</h3>
              <div className="theme-tag">{map.theme}</div>
              <div className="stars">
                {'★'.repeat(map.difficulty)}
                {'☆'.repeat(5 - map.difficulty)}
              </div>
              {mapHp !== 1 && <div className="hp-tag">Enemy HP ×{mapHp}</div>}
              <p>{map.description}</p>
              <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                {map.waves.length} waves · {map.paths.length > 1 ? `${map.paths.length} enemy paths` : 'single path'}
              </div>
              {best?.completed && <div className="badge">DEFEATED</div>}
              {!best?.completed && best && best.bestWave > 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>Best: wave {best.bestWave}</div>
              )}
              {unlocked && (
                <div className="difficulty-row">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d.id}
                      className={`btn small diff-btn ${current === d.id ? 'active' : ''}`}
                      title={d.description}
                      // Stop the card's "play" click from firing when the picker
                      // is tapped (the card itself is clickable).
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onSetDifficulty(map.id, d.id);
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              )}
              {/* P1: effective enemy-HP multiplier for this map + the chosen
                  difficulty (map hpScale × difficulty hpMult). */}
              {unlocked && <div className="diff-readout">Enemy HP ×{formatMult(effHp)}</div>}
              {!unlocked && <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>Complete the previous mission to unlock.</div>}
            </div>
          );
        })}
      </div>
      {/* P3: hero unlocks are silent otherwise — point at the mission that
          grants the next hero while one is still locked. */}
      {save.unlockedHeroes.length < HERO_IDS.length && (
        <div className="screen-hint">Complete Mission 1 to unlock a second hero.</div>
      )}
      <div style={{ display: 'flex', gap: 12 }}>
        <button className="btn" onClick={onSettings}>
          Settings
        </button>
        <button className="btn" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}

export function SettingsPanel({
  save,
  audio,
  onChangeSettings,
  onClose,
}: {
  save: SaveData;
  audio: AudioSystem;
  onChangeSettings: (settings: SaveData['settings']) => void;
  onClose: () => void;
}) {
  const [local, setLocal] = useState(save.settings);

  const update = (patch: Partial<SaveData['settings']>) => {
    const next = { ...local, ...patch };
    setLocal(next);
    onChangeSettings(next);
    audio.applySettings(next);
    audio.click();
  };

  const slider = (label: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume') => (
    <div className="settings-row">
      <label>{label}</label>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={local[key]}
        onChange={(e) => update({ [key]: Number(e.target.value) })}
      />
      <div className="val">{Math.round(local[key] * 100)}%</div>
    </div>
  );

  return (
    <div className="overlay">
      <div className="overlay-card">
        <h2 style={{ color: 'var(--accent)' }}>SETTINGS</h2>
        {slider('Master Volume', 'masterVolume')}
        {slider('Music Volume', 'musicVolume')}
        {slider('SFX Volume', 'sfxVolume')}
        <div className="checkbox-row">
          <span>Mute all</span>
          <div
            className={`toggle ${local.muted ? 'on' : ''}`}
            onClick={() => update({ muted: !local.muted })}
            role="switch"
            aria-checked={local.muted}
          >
            <div className="knob" />
          </div>
        </div>
        <button className="btn primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}