// App shell: screen state machine, save data, audio wiring.

import { useCallback, useEffect, useRef, useState } from 'react';
import { MAPS } from './engine/maps';
import { DEFAULT_DIFFICULTY } from './engine/difficulty';
import { loadSave, saveSave, recordResult, type SaveData } from './state/persistence';
import { AudioSystem } from './audio/AudioSystem';
import { MainMenu, CampaignSelect, CodexScreen, SettingsPanel } from './ui/components';
import GameScreen from './ui/GameScreen';

type Screen = 'menu' | 'campaign' | 'codex' | 'game';

export default function App() {
  const [save, setSave] = useState<SaveData>(loadSave);
  const [screen, setScreen] = useState<Screen>('menu');
  const [activeMap, setActiveMap] = useState<number>(0);
  const [showSettings, setShowSettings] = useState(false);
  const audioRef = useRef<AudioSystem | null>(null);

  if (!audioRef.current) audioRef.current = new AudioSystem();
  const audio = audioRef.current;

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveSave(next);
      return next;
    });
  }, []);

  useEffect(() => {
    audio.applySettings(save.settings);
  }, [save.settings, audio]);

  const handleGameResult = useCallback(
    (won: boolean, waveReached: number) => {
      updateSave((prev) => recordResult(prev, MAPS[activeMap].id, activeMap, waveReached, won));
    },
    [activeMap, updateSave],
  );

  const handleNextMap = useCallback(() => {
    if (activeMap + 1 < MAPS.length) {
      setActiveMap((m) => Math.min(m + 1, MAPS.length - 1));
    }
  }, [activeMap]);

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {screen === 'menu' && (
        <MainMenu
          onPlay={() => {
            audio.init();
            audio.click();
            audio.startMusic();
            setScreen('campaign');
          }}
          onCodex={() => {
            audio.click();
            setScreen('codex');
          }}
          onSettings={() => setShowSettings(true)}
          firstRun={!save.tutorialSeen}
        />
      )}
      {screen === 'codex' && <CodexScreen onBack={() => setScreen('menu')} />}
      {screen === 'campaign' && (
        <CampaignSelect
          save={save}
          onPlayMap={(i) => {
            audio.click();
            setActiveMap(i);
            setScreen('game');
          }}
          onSetDifficulty={(mapId, difficulty) => {
            audio.click();
            updateSave((prev) => ({ ...prev, difficultyByLevel: { ...prev.difficultyByLevel, [mapId]: difficulty } }));
          }}
          onSettings={() => setShowSettings(true)}
          onBack={() => setScreen('menu')}
        />
      )}
      {screen === 'game' && (
        <GameScreen
          key={activeMap}
          mapIndex={activeMap}
          unlockedHeroes={save.unlockedHeroes}
          settings={save.settings}
          difficulty={save.difficultyByLevel[MAPS[activeMap].id] ?? DEFAULT_DIFFICULTY}
          tutorialSeen={save.tutorialSeen}
          onTutorialSeen={() => updateSave((prev) => ({ ...prev, tutorialSeen: true }))}
          audio={audio}
          onResult={handleGameResult}
          onExit={() => setScreen('campaign')}
          onNext={activeMap + 1 < MAPS.length ? handleNextMap : null}
          onSettingsChange={(settings) => updateSave((prev) => ({ ...prev, settings }))}
        />
      )}
      {showSettings && (
        <SettingsPanel
          save={save}
          audio={audio}
          onChangeSettings={(settings) => updateSave((prev) => ({ ...prev, settings }))}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}