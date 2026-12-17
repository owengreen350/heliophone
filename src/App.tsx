import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { HeliophoneAudio } from './audio';
import { Inspector } from './components/Inspector';
import { SongBar } from './components/SongBar';
import { ToolDock } from './components/ToolDock';
import { TopBar } from './components/TopBar';
import {
  PRESETS,
  SONG_PRESETS,
  decodeSceneFromHash,
  encodeSceneToHash,
  getPresetById,
} from './presets/scenes';
import { BenchController } from './renderer';
import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type BenchStats,
  type CrystalElement,
  type OpticalElement,
  type ScaleId,
  type SceneState,
} from './types';

function loadInitialScene(): SceneState {
  if (typeof window !== 'undefined' && window.location.hash) {
    const decoded = decodeSceneFromHash(window.location.hash);
    if (decoded) return decoded;
  }
  return getPresetById('song-canon');
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export default function App() {
  const [scene, setScene] = useState<SceneState>(loadInitialScene);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.78);
  const [tempoMultiplier, setTempoMultiplier] = useState(1);
  const [soundAwakened, setSoundAwakened] = useState(false);
  const [whisperDismissed, setWhisperDismissed] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [stats, setStats] = useState<BenchStats>({
    fps: 60,
    segmentCount: 0,
    activeCrystals: 0,
    activeVoices: 0,
    songProgress: null,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HeliophoneAudio | null>(null);
  const controllerRef = useRef<BenchController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const tempoMultiplierRef = useRef(tempoMultiplier);
  tempoMultiplierRef.current = tempoMultiplier;

  const awakenAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setSoundAwakened(true);
    if (!audio.isUnlocked()) {
      void audio.unlock().catch(() => {
        // Ignore unlock errors in restricted environments
      });
    }
  }, []);

  const handleSelect = useCallback((id: string | null) => {
    selectedIdRef.current = id;
    setSelectedId(id);
  }, []);

  const handleUpdateElement = useCallback((id: string, patch: Partial<OpticalElement>) => {
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === id ? ({ ...el, ...patch } as OpticalElement) : el,
        ),
      };
      sceneRef.current = next;
      return next;
    });
  }, []);

  // Instantiate audio engine and canvas bench controller once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initial = sceneRef.current;
    const audio = new HeliophoneAudio(initial.settings);
    audio.setMasterVolume(masterVolume);
    audio.setReverbMix(initial.settings.reverbMix);
    audio.setScale(initial.settings.scale, initial.settings.rootMidi);
    audioRef.current = audio;

    const controller = new BenchController({
      canvas,
      audio,
      getScene: () => sceneRef.current,
      getSelectedId: () => selectedIdRef.current,
      isPlaying: () => isPlayingRef.current,
      getTempoMultiplier: () => tempoMultiplierRef.current,
      onSelect: handleSelect,
      onUpdateElement: handleUpdateElement,
      onStats: (nextStats) => setStats(nextStats),
      onUserGesture: awakenAudio,
    });
    controllerRef.current = controller;
    controller.start();

    return () => {
      controller.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Awaken audio on first pointer or key interaction anywhere in window
  useEffect(() => {
    if (soundAwakened) return;
    const onFirstGesture = () => awakenAudio();
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [soundAwakened, awakenAudio]);

  // Listen for external URL hash changes
  useEffect(() => {
    const onHashChange = () => {
      const decoded = decodeSceneFromHash(window.location.hash);
      if (!decoded) return;
      sceneRef.current = decoded;
      setScene(decoded);
      setSelectedId(null);
      selectedIdRef.current = null;
      audioRef.current?.resetState();
      controllerRef.current?.resetTime();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Sync audio parameters when scene settings change
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.setScale(scene.settings.scale, scene.settings.rootMidi);
    audio.setReverbMix(scene.settings.reverbMix);
  }, [scene.settings.scale, scene.settings.rootMidi, scene.settings.reverbMix]);

  const handleSelectPreset = useCallback((presetId: string) => {
    const next = getPresetById(presetId);
    sceneRef.current = next;
    setScene(next);
    setSelectedId(null);
    selectedIdRef.current = null;
    setTempoMultiplier(1);
    tempoMultiplierRef.current = 1;
    audioRef.current?.resetState();
    controllerRef.current?.resetTime();
  }, []);

  const handleResetPreset = useCallback(() => {
    const next = getPresetById(sceneRef.current.id);
    sceneRef.current = next;
    setScene(next);
    setSelectedId(null);
    selectedIdRef.current = null;
    setTempoMultiplier(1);
    tempoMultiplierRef.current = 1;
    audioRef.current?.resetState();
    controllerRef.current?.resetTime();
  }, []);

  const handlePrevSong = useCallback(() => {
    if (SONG_PRESETS.length === 0) return;
    const idx = SONG_PRESETS.findIndex((s) => s.id === sceneRef.current.id);
    const nextIdx = idx >= 0 ? (idx - 1 + SONG_PRESETS.length) % SONG_PRESETS.length : SONG_PRESETS.length - 1;
    handleSelectPreset(SONG_PRESETS[nextIdx].id);
  }, [handleSelectPreset]);

  const handleNextSong = useCallback(() => {
    if (SONG_PRESETS.length === 0) return;
    const idx = SONG_PRESETS.findIndex((s) => s.id === sceneRef.current.id);
    const nextIdx = idx >= 0 ? (idx + 1) % SONG_PRESETS.length : 0;
    handleSelectPreset(SONG_PRESETS[nextIdx].id);
  }, [handleSelectPreset]);

  const handleSeekSong = useCallback((progress: number) => {
    awakenAudio();
    controllerRef.current?.seekToProgress(progress);
  }, [awakenAudio]);

  const handleChangeTempo = useCallback((tempo: number) => {
    tempoMultiplierRef.current = tempo;
    setTempoMultiplier(tempo);
  }, []);

  const handleRestartSong = useCallback(() => {
    awakenAudio();
    controllerRef.current?.seekToProgress(0);
  }, [awakenAudio]);

  const handleChangeScale = useCallback((scale: ScaleId) => {
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        settings: {
          ...prev.settings,
          scale,
        },
      };
      sceneRef.current = next;
      return next;
    });
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      isPlayingRef.current = next;
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    awakenAudio();
    setIsMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, [awakenAudio]);

  const handleChangeVolume = useCallback((volume: number) => {
    awakenAudio();
    setMasterVolume(volume);
    audioRef.current?.setMasterVolume(volume);
    if (volume > 0 && isMuted) {
      setIsMuted(false);
      audioRef.current?.setMuted(false);
    }
  }, [awakenAudio, isMuted]);

  const handleChangeReverbMix = useCallback((mix: number) => {
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        settings: {
          ...prev.settings,
          reverbMix: mix,
        },
      };
      sceneRef.current = next;
      return next;
    });
    audioRef.current?.setReverbMix(mix);
  }, []);

  const handleShareLink = useCallback(() => {
    const hash = encodeSceneToHash(sceneRef.current);
    try {
      window.history.replaceState(null, '', hash);
    } catch {
      window.location.hash = hash;
    }

    const url = window.location.href;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(url).catch(() => {
        // Clipboard permission unavailable; hash is still updated
      });
    }

    setLinkCopied(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLinkCopied(false);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const handleAddElement = useCallback((element: OpticalElement) => {
    awakenAudio();
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        elements: [...prev.elements, element],
      };
      sceneRef.current = next;
      return next;
    });
    selectedIdRef.current = element.id;
    setSelectedId(element.id);
  }, [awakenAudio]);

  const handleClearBench = useCallback(() => {
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        elements: [],
      };
      sceneRef.current = next;
      return next;
    });
    selectedIdRef.current = null;
    setSelectedId(null);
    audioRef.current?.resetState();
  }, []);

  const handleDeleteSelected = useCallback(() => {
    const targetId = selectedIdRef.current;
    if (!targetId) return;
    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        elements: prev.elements.filter((el) => el.id !== targetId),
      };
      sceneRef.current = next;
      return next;
    });
    selectedIdRef.current = null;
    setSelectedId(null);
  }, []);

  const handleDuplicateSelected = useCallback(() => {
    const targetId = selectedIdRef.current;
    if (!targetId) return;
    const source = sceneRef.current.elements.find((el) => el.id === targetId);
    if (!source) return;

    const dup: OpticalElement = {
      ...structuredClone(source),
      id: `${source.kind}-${Math.random().toString(36).slice(2, 8)}`,
      x: Math.max(40, Math.min(BENCH_WIDTH - 40, source.x + 28)),
      y: Math.max(40, Math.min(BENCH_HEIGHT - 40, source.y + 28)),
    };

    setScene((prev) => {
      const next: SceneState = {
        ...prev,
        elements: [...prev.elements, dup],
      };
      sceneRef.current = next;
      return next;
    });
    selectedIdRef.current = dup.id;
    setSelectedId(dup.id);
  }, []);

  const handlePluckCrystal = useCallback(
    (crystal: CrystalElement) => {
      awakenAudio();
      const audio = audioRef.current;
      if (!audio) return;
      const event = audio.pluckCrystal(crystal);
      controllerRef.current?.triggerRipple(event);
    },
    [awakenAudio],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'm') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIdRef.current) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (lower === 'd') {
        if (selectedIdRef.current) {
          e.preventDefault();
          handleDuplicateSelected();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (selectedIdRef.current) {
          selectedIdRef.current = null;
          setSelectedId(null);
        }
        return;
      }

      if (e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) - 1;
        const song = SONG_PRESETS[idx];
        if (song) {
          e.preventDefault();
          handleSelectPreset(song.id);
        }
        return;
      }

      if (e.key >= '8' && e.key <= '9') {
        const idx = Number(e.key) - 8;
        const sandbox = PRESETS[idx];
        if (sandbox) {
          e.preventDefault();
          handleSelectPreset(sandbox.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    handleToggleMute,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleSelectPreset,
  ]);

  // Cleanup toast timer
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const selectedElement = useMemo(
    () => (selectedId ? scene.elements.find((el) => el.id === selectedId) ?? null : null),
    [scene.elements, selectedId],
  );

  const showWhisper = !soundAwakened && !whisperDismissed;
  const hasSongBar = Boolean(scene.score);

  return (
    <div className="heliophone-shell">
      <canvas ref={canvasRef} className="bench-canvas" />

      <TopBar
        scene={scene}
        isPlaying={isPlaying}
        isMuted={isMuted}
        masterVolume={masterVolume}
        linkCopied={linkCopied}
        onSelectPreset={handleSelectPreset}
        onChangeScale={handleChangeScale}
        onTogglePlay={handleTogglePlay}
        onToggleMute={handleToggleMute}
        onChangeVolume={handleChangeVolume}
        onChangeReverbMix={handleChangeReverbMix}
        onShareLink={handleShareLink}
        onResetPreset={handleResetPreset}
      />

      {linkCopied && (
        <div className="toast-pill glass-surface" role="status" aria-live="polite">
          <Check size={13} />
          <span>Link copied</span>
        </div>
      )}

      <ToolDock onAddElement={handleAddElement} onClearBench={handleClearBench} />

      {selectedElement && (
        <Inspector
          element={selectedElement}
          onUpdate={(patch) => handleUpdateElement(selectedElement.id, patch)}
          onDuplicate={handleDuplicateSelected}
          onDelete={handleDeleteSelected}
          onClose={() => handleSelect(null)}
          onPluckCrystal={handlePluckCrystal}
        />
      )}

      <div
        className={`whisper-pill glass-surface ${hasSongBar ? 'has-song-bar' : ''} ${
          showWhisper ? '' : 'is-hidden'
        }`}
        role="button"
        tabIndex={showWhisper ? 0 : -1}
        aria-hidden={!showWhisper}
        onClick={() => {
          awakenAudio();
          setWhisperDismissed(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            awakenAudio();
            setWhisperDismissed(true);
          }
        }}
      >
        <span className="whisper-dot" />
        <span>Click anywhere to awaken sound · Drag optics to compose</span>
      </div>

      {scene.score && (
        <SongBar
          score={scene.score}
          songProgress={stats.songProgress}
          tempoMultiplier={tempoMultiplier}
          onPrevSong={handlePrevSong}
          onNextSong={handleNextSong}
          onSeek={handleSeekSong}
          onChangeTempo={handleChangeTempo}
          onRestart={handleRestartSong}
        />
      )}

      <div className="telemetry-cluster">
        <div className="telemetry-pill glass-surface">
          {stats.fps} fps · {stats.segmentCount} rays · {stats.activeCrystals} resonant
        </div>
        <div className="shortcut-hint">
          Space Play · M Mute · D Dup · Del · 1–7 Songs · 8–9 Bench
        </div>
      </div>
    </div>
  );
}
