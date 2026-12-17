import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Music,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PRESETS, SONG_PRESETS } from '../presets/scenes';
import type { ScaleId, SceneState } from '../types';

const SCALE_OPTIONS: Array<{ id: ScaleId; label: string }> = [
  { id: 'lydian', label: 'Lydian' },
  { id: 'pentatonic', label: 'Pentatonic' },
  { id: 'hirajoshi', label: 'Hirajoshi' },
  { id: 'dorian', label: 'Dorian' },
  { id: 'harmonic', label: 'Harmonic' },
];

export interface TopBarProps {
  scene: SceneState;
  isPlaying: boolean;
  isMuted: boolean;
  masterVolume: number;
  linkCopied: boolean;
  onSelectPreset: (presetId: string) => void;
  onChangeScale: (scale: ScaleId) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (volume: number) => void;
  onChangeReverbMix: (mix: number) => void;
  onShareLink: () => void;
  onResetPreset: () => void;
}

export function TopBar({
  scene,
  isPlaying,
  isMuted,
  masterVolume,
  linkCopied,
  onSelectPreset,
  onChangeScale,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
  onChangeReverbMix,
  onShareLink,
  onResetPreset,
}: TopBarProps) {
  const [presetOpen, setPresetOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);

  const presetMenuRef = useRef<HTMLDivElement>(null);
  const audioMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!presetOpen && !audioOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (presetOpen && presetMenuRef.current && target && !presetMenuRef.current.contains(target)) {
        setPresetOpen(false);
      }
      if (audioOpen && audioMenuRef.current && target && !audioMenuRef.current.contains(target)) {
        setAudioOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetOpen(false);
        setAudioOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [presetOpen, audioOpen]);

  const isSong = scene.category === 'song' || Boolean(scene.score);
  const activeSongIdx = SONG_PRESETS.findIndex((p) => p.id === scene.id);
  const activeSandboxIdx = PRESETS.findIndex((p) => p.id === scene.id);

  return (
    <header className="top-bar-wrap">
      <div className="top-bar glass-surface">
        {/* Brand Wordmark */}
        <div className="brand-mark" title="Heliophone — Optical Acoustic Synthesizer">
          <svg
            className="brand-prism-icon"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <polygon
              points="12,3 21,19 3,19"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              fill="rgba(218, 185, 125, 0.12)"
            />
            <line x1="1.5" y1="12.5" x2="8" y2="11" stroke="#eef2ff" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="15.5" y1="10.5" x2="22.5" y2="7.5" stroke="#fb7185" strokeWidth="1.3" strokeLinecap="round" />
            <line x1="16.5" y1="12.5" x2="22.5" y2="12.5" stroke="#4ade80" strokeWidth="1.3" strokeLinecap="round" />
            <line x1="17.5" y1="14.5" x2="22.5" y2="17.5" stroke="#60a5fa" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <span className="brand-text">HELIOPHONE</span>
        </div>

        <div className="hud-divider" />

        {/* Preset Dropdown */}
        <div className="popover-anchor" ref={presetMenuRef}>
          <button
            type="button"
            className="preset-trigger"
            aria-label="Select preset"
            aria-expanded={presetOpen}
            onClick={() => {
              setPresetOpen((v) => !v);
              setAudioOpen(false);
            }}
          >
            {isSong ? (
              <Music size={13} style={{ color: 'var(--brass)' }} />
            ) : (
              activeSandboxIdx >= 0 &&
              activeSandboxIdx < 2 && (
                <span className="preset-index-badge">{activeSandboxIdx + 8}</span>
              )
            )}
            <span>{scene.score?.title ?? scene.name}</span>
            {isSong && activeSongIdx >= 0 && (
              <span className="preset-index-badge">{activeSongIdx + 1}</span>
            )}
            <ChevronDown size={13} style={{ color: 'var(--brass-dim)' }} />
          </button>

          {presetOpen && (
            <div className="glass-popover preset-menu" role="menu" aria-label="Optical Songbook & Presets">
              <div className="preset-group-label">
                Optical Songs · 曲目演奏 ({SONG_PRESETS.length})
              </div>
              {SONG_PRESETS.map((song, idx) => {
                const isSelected = song.id === scene.id;
                return (
                  <button
                    key={song.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    data-preset={song.id}
                    className={`preset-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      onSelectPreset(song.id);
                      setPresetOpen(false);
                    }}
                  >
                    <div className="preset-option-head">
                      <span className="preset-option-title-wrap">
                        <Music size={12} style={{ color: 'var(--brass)', flexShrink: 0 }} />
                        <span className="preset-option-title">{song.score?.title ?? song.name}</span>
                      </span>
                      <span className="preset-option-badges">
                        {song.score && (
                          <span className="preset-bpm-badge">{song.score.bpm} BPM</span>
                        )}
                        <span className="preset-index-badge">{idx + 1}</span>
                      </span>
                    </div>
                    {song.score && (
                      <span className="preset-option-composer">{song.score.composer}</span>
                    )}
                    <span className="preset-option-desc">{song.description}</span>
                  </button>
                );
              })}

              <div className="preset-group-divider" />

              <div className="preset-group-label">
                Optical Sandboxes · 自由实验 ({PRESETS.length})
              </div>
              {PRESETS.map((preset, idx) => {
                const isSelected = preset.id === scene.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    data-preset={preset.id}
                    className={`preset-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      onSelectPreset(preset.id);
                      setPresetOpen(false);
                    }}
                  >
                    <div className="preset-option-head">
                      <span className="preset-option-title">{preset.name}</span>
                      {idx < 2 && (
                        <span className="preset-index-badge">{idx + 8}</span>
                      )}
                    </div>
                    <span className="preset-option-desc">{preset.description}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Musical Scale */}
        <div className="hud-select-wrap" title="Musical scale">
          <select
            className="hud-select"
            aria-label="Musical scale"
            value={scene.settings.scale}
            onChange={(e) => onChangeScale(e.target.value as ScaleId)}
          >
            {SCALE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown size={13} className="hud-select-chevron" />
        </div>

        <div className="hud-divider" />

        {/* Play / Pause */}
        <button
          type="button"
          className={`hud-btn ${isPlaying ? 'is-active' : ''}`}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          onClick={onTogglePlay}
        >
          {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          <span className="btn-label-hide-sm">{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        {/* Sound Toggle & Volume/Reverb Popover */}
        <div className="popover-anchor sound-group" ref={audioMenuRef}>
          <button
            type="button"
            className={`hud-btn icon-only ${isMuted ? 'is-muted' : ''}`}
            aria-label={isMuted ? 'Unmute sound' : 'Mute sound'}
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            onClick={onToggleMute}
          >
            {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            className={`hud-btn icon-only ${audioOpen ? 'is-active' : ''}`}
            aria-label="Sound settings"
            aria-expanded={audioOpen}
            title="Volume & Reverb"
            onClick={() => {
              setAudioOpen((v) => !v);
              setPresetOpen(false);
            }}
          >
            <SlidersHorizontal size={13} />
          </button>

          {audioOpen && (
            <div className="glass-popover align-right audio-popover">
              <div className="control-row">
                <div className="control-head">
                  <span className="control-label">Master Volume</span>
                  <span className="control-value">{Math.round(masterVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="hud-slider"
                  aria-label="Master Volume"
                  min={0}
                  max={1}
                  step={0.01}
                  value={masterVolume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                />
              </div>

              <div className="control-row">
                <div className="control-head">
                  <span className="control-label">Hall Reverb</span>
                  <span className="control-value">{Math.round(scene.settings.reverbMix * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="hud-slider"
                  aria-label="Hall Reverb"
                  min={0}
                  max={1}
                  step={0.01}
                  value={scene.settings.reverbMix}
                  onChange={(e) => onChangeReverbMix(Number(e.target.value))}
                />
              </div>
            </div>
          )}
        </div>

        <div className="hud-divider" />

        {/* Share Link */}
        <button
          type="button"
          className="hud-btn"
          aria-label="Share Link"
          title="Copy shareable scene URL"
          onClick={onShareLink}
        >
          {linkCopied ? <Check size={14} /> : <Share2 size={14} />}
          <span className="btn-label-hide-sm">{linkCopied ? 'Copied' : 'Share'}</span>
        </button>

        {/* Reset Preset */}
        <button
          type="button"
          className="hud-btn icon-only"
          aria-label="Reset Preset"
          title="Reset Preset"
          onClick={onResetPreset}
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </header>
  );
}
