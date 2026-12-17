import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Music, RotateCcw } from 'lucide-react';
import type { BenchStats, OpticalScore } from '../types';

export interface SongBarProps {
  score: OpticalScore;
  songProgress: BenchStats['songProgress'];
  tempoMultiplier: number;
  onPrevSong: () => void;
  onNextSong: () => void;
  onSeek: (progress: number) => void;
  onChangeTempo: (tempo: number) => void;
  onRestart: () => void;
}

const TEMPO_OPTIONS = [0.75, 1, 1.25] as const;

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function SongBar({
  score,
  songProgress,
  tempoMultiplier,
  onPrevSong,
  onNextSong,
  onSeek,
  onChangeTempo,
  onRestart,
}: SongBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const progress = Math.max(0, Math.min(1, songProgress?.progress ?? 0));
  const currentBeat = songProgress?.currentBeat ?? 0;
  const loopBeats = songProgress?.loopBeats ?? score.loopBeats;
  const effectiveBpm = songProgress?.effectiveBpm ?? Math.round(score.bpm * tempoMultiplier);
  const safeBpm = Math.max(1, effectiveBpm);
  const totalSec = Math.round((loopBeats / safeBpm) * 60);
  const elapsedSec = Math.min(totalSec, Math.floor((currentBeat / safeBpm) * 60));

  const computeSeekProgress = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return progress;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return progress;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  return (
    <div className="song-bar-wrap">
      <div className="song-bar glass-surface" role="region" aria-label="Optical Song Transport">
        <div className="song-nav-group">
          <button
            type="button"
            className="hud-btn icon-only"
            aria-label="Previous song"
            title="Previous song"
            onClick={onPrevSong}
          >
            <ChevronLeft size={15} />
          </button>

          <div className="song-meta">
            <Music size={13} className="song-meta-icon" />
            <div className="song-meta-text">
              <span className="song-title">{score.title}</span>
              <span className="song-composer">{score.composer}</span>
            </div>
          </div>

          <button
            type="button"
            className="hud-btn icon-only"
            aria-label="Next song"
            title="Next song"
            onClick={onNextSong}
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="hud-divider" />

        <div className="song-seek-group">
          <div
            ref={trackRef}
            className="song-progress-track"
            role="slider"
            tabIndex={0}
            aria-label="Song progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            onPointerDown={(e) => {
              draggingRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore if synthetic event
              }
              onSeek(computeSeekProgress(e.clientX));
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              onSeek(computeSeekProgress(e.clientX));
            }}
            onPointerUp={(e) => {
              if (!draggingRef.current) return;
              draggingRef.current = false;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onSeek(Math.max(0, progress - 0.05));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                onSeek(Math.min(1, progress + 0.05));
              }
            }}
          >
            <div
              className="song-progress-fill"
              style={{ width: `${(progress * 100).toFixed(2)}%` }}
            />
            <div
              className="song-progress-thumb"
              style={{ left: `${(progress * 100).toFixed(2)}%` }}
            />
          </div>

          <span className="song-beat-readout">
            {formatDuration(elapsedSec)} / {formatDuration(totalSec)} · {effectiveBpm} bpm
          </span>
        </div>

        <div className="hud-divider" />

        <div className="song-tempo-group">
          <div className="tempo-pills" role="group" aria-label="Tempo speed">
            {TEMPO_OPTIONS.map((t) => {
              const isActive = Math.abs(tempoMultiplier - t) < 0.01;
              return (
                <button
                  key={t}
                  type="button"
                  className={`tempo-pill ${isActive ? 'is-active' : ''}`}
                  onClick={() => onChangeTempo(t)}
                >
                  {t}×
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="hud-btn icon-only"
            aria-label="Restart song"
            title="Restart song"
            onClick={onRestart}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
