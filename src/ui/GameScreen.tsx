// GameScreen: owns the engine + renderer lifecycle, input handling and all
// in-game UI. Game state lives outside React; the UI polls a lightweight
// snapshot a few times per second.

import { useEffect, useRef, useState } from 'react';
import type { GameSnapshot, Settings, Difficulty, TowerStats } from '../engine/types';
import { GameEngine } from '../engine/GameEngine';
import { GameRenderer } from '../render/GameRenderer';
import { MAPS } from '../engine/maps';
import { TOWER_DEFS, statsFor, investedGold } from '../engine/towers';
import { HERO_DEFS } from '../engine/heroes';
import type { AudioSystem } from '../audio/AudioSystem';
import { HudTop, BuildBar, UpgradePanel, HeroBar, PauseOverlay, EndOverlay, BossBanner, WaveToast, TutorialOverlay, type UpgradePanelData } from './gameParts';

/** B8: human-readable stat changes a specialization applies over the base
 * level-3 stats. Only lines that actually differ are emitted. */
function branchDeltaLines(base: TowerStats, spec: TowerStats): string[] {
  const lines: string[] = [];
  if (spec.damage !== base.damage) lines.push(`Damage ${base.damage} → ${spec.damage}`);
  if (spec.attackRate !== base.attackRate) lines.push(`Rate ${base.attackRate.toFixed(2)}/s → ${spec.attackRate.toFixed(2)}/s`);
  if (spec.range !== base.range) lines.push(`Range ${base.range} → ${spec.range}`);
  if (spec.splashRadius !== base.splashRadius) lines.push(`Splash ${base.splashRadius || 'none'} → ${spec.splashRadius || 'none'}`);
  if (spec.chains !== base.chains) lines.push(`Chains ${base.chains || 'none'} → ${spec.chains || 'none'}`);
  if (spec.dotDps !== base.dotDps) lines.push(`Venom/burn ${base.dotDps || 'none'} → ${spec.dotDps}/s`);
  if (spec.slowPower !== base.slowPower) {
    lines.push(`Slow ${Math.round((1 - base.slowPower) * 100)}% → ${Math.round((1 - spec.slowPower) * 100)}%`);
  }
  if (spec.buffDamageMult !== base.buffDamageMult) {
    lines.push(`Buff +${Math.round(base.buffDamageMult * 100)}% → +${Math.round(spec.buffDamageMult * 100)}%`);
  }
  if (spec.buffRange !== base.buffRange) lines.push(`Aura range ${base.buffRange} → ${spec.buffRange}`);
  return lines;
}

interface GameScreenProps {
  mapIndex: number;
  unlockedHeroes: string[];
  /** Current saved settings — the in-game settings panel seeds from these (A5). */
  settings: Settings;
  /** B4: difficulty mode chosen for this map in the campaign screen. */
  difficulty: Difficulty;
  /** B2: whether the player has already seen the onboarding overlay. */
  tutorialSeen: boolean;
  /** B2: persist the seen-flag when the overlay is dismissed. */
  onTutorialSeen: () => void;
  audio: AudioSystem;
  onResult: (won: boolean, waveReached: number) => void;
  onExit: () => void;
  onNext: (() => void) | null;
  onSettingsChange: (settings: Settings) => void;
}

export default function GameScreen(props: GameScreenProps) {
  const { mapIndex, unlockedHeroes, settings, difficulty, tutorialSeen, onTutorialSeen, audio, onResult, onExit, onNext, onSettingsChange } = props;
  const map = MAPS[mapIndex];

  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);

  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [placingId, setPlacingId] = useState<string | null>(null);
  const [heroPlacingId, setHeroPlacingId] = useState<string | null>(null);
  const [selectedTowerId, setSelectedTowerId] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [runId, setRunId] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  // B2: local dismiss state — the persisted flag is only written once, on dismiss.
  const [tutorialDismissed, setTutorialDismissed] = useState(false);

  const pausedRef = useRef(false);
  const speedRef = useRef(1);
  const endedRef = useRef(false);
  const toastTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);

  /**
   * Show a transient HUD message; always cancels any previous toast timer (A10).
   * A-U2 (accepted, not changed): toasts share a single slot on purpose — the
   * newest message wins and overlapping banners would stack visually. The
   * single-slot tradeoff was reviewed and kept; a queue would add UI complexity
   * for messages that are almost never simultaneous.
   */
  const showToast = (text: string, ms = 2400): void => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };

  // A-P1: pointermove fires at display rate; statsFor() is pure but still
  // allocates. Cache the level-1 stats of the tower being placed while the
  // selection stays the same, and recompute only when it changes.
  const ghostStatsCache = useRef<{ id: string | null; range: number }>({ id: null, range: 0 });
  const ghostRange = (id: string): number => {
    const c = ghostStatsCache.current;
    if (c.id !== id) {
      c.range = statsFor(id, 1, null).range;
      c.id = id;
    }
    return c.range;
  };

  /** Abort tower/hero placement mode entirely (A15). */
  const cancelPlacement = (): void => {
    const renderer = rendererRef.current;
    setPlacingId(null);
    setHeroPlacingId(null);
    renderer?.setGhost(null);
    renderer?.hideRange();
    renderer?.clearHighlight();
  };

  // Escape cancels an active placement (A15).
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (placingId || heroPlacingId) {
        cancelPlacement();
        audio.click();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placingId, heroPlacingId]);

  // -------------------------------------------------------------------------
  // Engine + renderer lifecycle (re-created on restart)
  // -------------------------------------------------------------------------

  useEffect(() => {
    const engine = new GameEngine(map, { mapIndex, availableHeroIds: unlockedHeroes, difficulty });
    const renderer = new GameRenderer(engine);
    engineRef.current = engine;
    rendererRef.current = renderer;

    const host = hostRef.current;
    if (host) renderer.attach(host);

    // Audio + UI event wiring.
    const unsub = engine.onEvent((e) => {
      switch (e.kind) {
        case 'shot':
        case 'heroShot':
          audio.shot(e.damageType);
          break;
        case 'hit':
          audio.hit();
          break;
        case 'kill':
          audio.kill();
          break;
        case 'leak':
          audio.leak();
          break;
        case 'waveStart':
          audio.waveStart(e.boss);
          showToast(e.boss ? 'BOSS WAVE INCOMING' : `WAVE ${e.wave}`);
          break;
        case 'ability':
          audio.ability();
          break;
      }
    });

    // Simulation loop.
    let last = performance.now();
    let raf = 0;
    const loop = () => {
      const now = performance.now();
      const dtReal = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!pausedRef.current && engine.phase === 'playing') {
        engine.tick(dtReal * speedRef.current);
      }
      renderer.sync();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // Lightweight snapshot polling for the UI.
    const poll = window.setInterval(() => setSnap(engine.snapshot()), 120);

    setSnap(engine.snapshot());
    endedRef.current = false;

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(poll);
      unsub();
      // A10: never leave pending UI timers firing after teardown.
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      renderer.dispose();
      engineRef.current = null;
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, mapIndex, difficulty]);

  // Victory / defeat detection (fires the result callback exactly once).
  useEffect(() => {
    if (!snap) return;
    if ((snap.phase === 'won' || snap.phase === 'lost') && !endedRef.current) {
      endedRef.current = true;
      const won = snap.phase === 'won';
      if (won) audio.victory();
      else audio.defeat();
      onResult(won, snap.wave);
    }
  }, [snap?.phase, snap, audio, onResult]);

  // -------------------------------------------------------------------------
  // Pointer interaction
  // -------------------------------------------------------------------------

  const spotCellIndex = (gx: number, gz: number): number => {
    return map.heroSpots.findIndex(
      (s) => Math.floor(s.pos.x / map.cellSize) === gx && Math.floor(s.pos.z / map.cellSize) === gz,
    );
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    const cell = renderer.cellFromPointer(ev.clientX, ev.clientY);
    if (placingId && cell) {
      const def = TOWER_DEFS[placingId];
      const valid = engine.canPlace(cell.gx, cell.gz) && engine.gold >= def.cost;
      renderer.updateGhost(cell.gx, cell.gz, valid, ghostRange(placingId));
    } else if (heroPlacingId && cell) {
      const spotIdx = spotCellIndex(cell.gx, cell.gz);
      const taken = spotIdx >= 0 && engine.heroes.some((h) => h.spotIndex === spotIdx);
      renderer.highlightCell(cell.gx, cell.gz, spotIdx >= 0 && !taken);
    } else {
      renderer.clearHighlight();
    }
  };

  // B1: browsers fire `click` after a press-move-release drag of any size,
  // so camera-orbit drags would silently place towers. Remember where the
  // press started and treat pointer releases beyond the threshold as drags.
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    pointerDownPos.current = { x: ev.clientX, y: ev.clientY };
  };

  const handleClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    if (paused || snap?.phase !== 'playing') return;
    const down = pointerDownPos.current;
    if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 8) {
      // Drag (camera orbit), not a tap — never act on it.
      return;
    }
    const cell = renderer.cellFromPointer(ev.clientX, ev.clientY);
    if (!cell) return;

    if (placingId) {
      const def = TOWER_DEFS[placingId];
      if (engine.canPlace(cell.gx, cell.gz) && engine.gold >= def.cost) {
        engine.placeTower(placingId, cell.gx, cell.gz);
        audio.click();
        setPlacingId(null);
        renderer.setGhost(null);
        renderer.hideRange();
        setSnap(engine.snapshot());
      } else {
        // A14: never fail silently — explain why the spot was rejected.
        showToast(engine.canPlace(cell.gx, cell.gz) ? 'NOT ENOUGH GOLD' : 'CANNOT BUILD HERE', 1600);
      }
      return;
    }

    if (heroPlacingId) {
      const spotIdx = spotCellIndex(cell.gx, cell.gz);
      const taken = spotIdx >= 0 && engine.heroes.some((h) => h.spotIndex === spotIdx);
      if (spotIdx >= 0 && !taken) {
        engine.deployHero(heroPlacingId, spotIdx);
        audio.click();
        setHeroPlacingId(null);
        renderer.clearHighlight();
        setSnap(engine.snapshot());
      } else {
        showToast(spotIdx >= 0 ? 'SPOT ALREADY TAKEN' : 'HEROES DEPLOY ON MARKED SPOTS', 1600);
      }
      return;
    }

    const tower = engine.towers.find((t) => t.gx === cell.gx && t.gz === cell.gz);
    if (tower) {
      setSelectedTowerId(tower.id);
      const range = statsFor(tower.defId, tower.level, tower.branchId).range;
      renderer.showRange(tower.x, tower.z, range, 0x9fd4f8);
    } else {
      setSelectedTowerId(null);
      renderer.hideRange();
      renderer.clearHighlight();
    }
  };

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  const pickBuild = (id: string) => {
    const renderer = rendererRef.current;
    setHeroPlacingId(null);
    setSelectedTowerId(null);
    if (placingId === id) {
      // A15: re-clicking the active button cancels placement.
      cancelPlacement();
      audio.click();
      return;
    }
    setPlacingId(id);
    renderer?.setGhost(id);
    renderer?.hideRange();
    audio.click();
  };

  const blockedBuild = (id: string) => {
    setFlashId(id);
    audio.click();
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashId(null), 350);
  };

  const doUpgrade = () => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || selectedTowerId === null) return;
    const tower = engine.towers.find((t) => t.id === selectedTowerId);
    if (!tower || tower.level >= 3) return;
    if (engine.upgradeTower(selectedTowerId)) {
      renderer.refreshTowerMesh(selectedTowerId);
      const range = statsFor(tower.defId, tower.level, tower.branchId).range;
      renderer.showRange(tower.x, tower.z, range, 0x9fd4f8);
      audio.click();
      setSnap(engine.snapshot());
    }
  };

  const doBranch = (branchId: string) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || selectedTowerId === null) return;
    if (engine.upgradeTower(selectedTowerId, branchId)) {
      renderer.refreshTowerMesh(selectedTowerId);
      audio.click();
      setSnap(engine.snapshot());
    }
  };

  const doSell = () => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || selectedTowerId === null) return;
    if (engine.sellTower(selectedTowerId)) {
      setSelectedTowerId(null);
      renderer.hideRange();
      audio.click();
      setSnap(engine.snapshot());
    }
  };

  const doAbility = (heroId: number, abilityIndex: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.useAbility(heroId, abilityIndex);
    setSnap(engine.snapshot());
  };

  const doDeployPick = (heroId: string) => {
    const renderer = rendererRef.current;
    setPlacingId(null);
    setSelectedTowerId(null);
    if (heroPlacingId === heroId) {
      // A15: re-clicking the active hero button cancels placement.
      cancelPlacement();
      audio.click();
      return;
    }
    renderer?.setGhost(null);
    renderer?.hideRange();
    setHeroPlacingId(heroId);
    audio.click();
  };

  const doStartWave = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.startWave();
    setSnap(engine.snapshot());
  };

  const togglePause = () => {
    const next = !paused;
    // A-m5: pausing cancels any active placement — a frozen ghost invites
    // confusing half-built states, and clicks are blocked while paused anyway.
    if (next) cancelPlacement();
    pausedRef.current = next;
    setPaused(next);
    audio.click();
  };

  const toggleSpeed = () => {
    // B7: cycle 1x -> 2x -> 3x -> 1x.
    const next = speed === 1 ? 2 : speed === 2 ? 3 : 1;
    speedRef.current = next;
    setSpeed(next);
    audio.click();
  };

  const doRestart = () => {
    endedRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    setSelectedTowerId(null);
    setPlacingId(null);
    setHeroPlacingId(null);
    setToast(null);
    setRunId((r) => r + 1);
    audio.click();
  };

  // -------------------------------------------------------------------------
  // Derived UI data
  // -------------------------------------------------------------------------

  const towerDefs = Object.values(TOWER_DEFS);
  const heroDefs = Object.values(HERO_DEFS).filter((h) => unlockedHeroes.includes(h.id));

  let panelData: UpgradePanelData | null = null;
  const engine = engineRef.current;
  if (engine && selectedTowerId !== null) {
    const tower = engine.towers.find((t) => t.id === selectedTowerId);
    if (tower) {
      const def = TOWER_DEFS[tower.defId];
      const stats = statsFor(tower.defId, tower.level, tower.branchId);
      const branch = tower.branchId ? def.branches.find((b) => b.id === tower.branchId) : null;
      panelData = {
        towerId: tower.id,
        defName: branch ? `${def.name} — ${branch.name}` : def.name,
        levelLabel: tower.level >= 4 ? `MAX (${branch?.name ?? 'specialized'})` : `${tower.level} / 3`,
        desc: branch?.description ?? def.description,
        damage: stats.damage * tower.buffMult,
        rate: stats.attackRate,
        range: stats.range,
        dps: stats.attackRate > 0 ? stats.damage * tower.buffMult * stats.attackRate : 0,
        upgradeCost: tower.level < 3 ? def.upgradeCosts[tower.level - 1] : null,
        // B8: preview each specialization's stat changes against the current
        // (base level-3) stats shown above, so the choice is informed.
        branches:
          tower.level === 3
            ? def.branches.map((b) => ({
                id: b.id,
                name: b.name,
                description: b.description,
                cost: b.branchCost,
                deltaLines: branchDeltaLines(statsFor(tower.defId, 3, null), statsFor(tower.defId, 3, b.id)),
              }))
            : null,
        sellValue: Math.floor(investedGold(tower.defId, tower.level, tower.branchId) * def.sellRatio),
      };
    }
  }

  const deployedHeroes =
    snap?.heroes.map((h) => ({ id: h.id, defId: h.defId, cooldowns: h.cooldowns })) ?? [];

  // B3: end-screen per-tower report, built from the snapshot's lifetime stats.
  // Pass-3 fix 1: the snapshot also carries towers sold mid-run (sold: true),
  // so their kills/damage stay visible instead of vanishing with the tower.
  const endTowerRows =
    snap?.towers.map((t) => {
      const def = TOWER_DEFS[t.defId];
      const branch = t.branchId ? def.branches.find((b) => b.id === t.branchId) : null;
      return {
        name: branch ? `${def.name} — ${branch.name}` : def.name,
        kills: t.kills,
        damage: t.damageDealt,
        sold: t.sold,
      };
    }) ?? [];

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="game-wrap">
      <div
        className="canvas-host"
        ref={hostRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onClick={handleClick}
        style={{ cursor: placingId || heroPlacingId ? 'crosshair' : 'default' }}
      />

      {snap && (
        <>
          <HudTop
            snap={snap}
            speed={speed}
            onPause={togglePause}
            onToggleSpeed={toggleSpeed}
            onStartWave={doStartWave}
            canStartWave={snap.wave < snap.wavesTotal}
          />
          {snap.bossAlive && <BossBanner />}
          {toast && <WaveToast text={toast} />}

          <BuildBar
            defs={towerDefs}
            gold={snap.gold}
            placingId={placingId}
            flashId={flashId}
            onPick={pickBuild}
            onBlocked={blockedBuild}
          />

          <HeroBar
            heroDefs={heroDefs}
            deployedHeroes={deployedHeroes}
            heroPlacingId={heroPlacingId}
            onAbility={doAbility}
            onDeployPick={doDeployPick}
          />

          {panelData && (
            <UpgradePanel
              data={panelData}
              gold={snap.gold}
              onUpgrade={doUpgrade}
              onBranch={doBranch}
              onSell={doSell}
              onClose={() => {
                setSelectedTowerId(null);
                rendererRef.current?.hideRange();
              }}
            />
          )}

          {paused && snap.phase === 'playing' && (
            <PauseOverlay
              onResume={togglePause}
              onRestart={doRestart}
              onSettings={() => setShowSettings(true)}
              onQuit={onExit}
            />
          )}

          {(snap.phase === 'won' || snap.phase === 'lost') && (
            <EndOverlay
              won={snap.phase === 'won'}
              wave={snap.wave}
              wavesTotal={snap.wavesTotal}
              towerRows={endTowerRows}
              elapsed={snap.elapsed}
              difficulty={difficulty}
              onReplay={doRestart}
              onNext={onNext}
              onQuit={onExit}
            />
          )}

          {/* B2: first-run onboarding; dismissing persists the seen-flag (A8-safe). */}
          {!tutorialSeen && !tutorialDismissed && (
            <TutorialOverlay
              onDismiss={() => {
                setTutorialDismissed(true);
                onTutorialSeen();
                audio.click();
              }}
            />
          )}
        </>
      )}

      {showSettings && (
        <SettingsPanelWrapper
          audio={audio}
          initial={settings}
          onClose={() => setShowSettings(false)}
          onSave={onSettingsChange}
        />
      )}
    </div>
  );
}

function SettingsPanelWrapper({
  audio,
  initial,
  onClose,
  onSave,
}: {
  audio: AudioSystem;
  /** Seed from the saved settings instead of hardcoded defaults (A5). */
  initial: Settings;
  onClose: () => void;
  onSave: (s: { masterVolume: number; musicVolume: number; sfxVolume: number; muted: boolean }) => void;
}) {
  const [local, setLocal] = useState({
    masterVolume: initial.masterVolume,
    musicVolume: initial.musicVolume,
    sfxVolume: initial.sfxVolume,
    muted: initial.muted,
  });
  const update = (patch: Partial<typeof local>) => {
    const next = { ...local, ...patch };
    setLocal(next);
    audio.applySettings(next);
    onSave(next);
    audio.click();
  };
  const slider = (label: string, key: keyof typeof local) => (
    <div className="settings-row">
      <label>{label}</label>
      <input type="range" min={0} max={1} step={0.05} value={Number(local[key])} onChange={(e) => update({ [key]: Number(e.target.value) })} />
      <div className="val">{Math.round(Number(local[key]) * 100)}%</div>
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
          <div className={`toggle ${local.muted ? 'on' : ''}`} onClick={() => update({ muted: !local.muted })}>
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