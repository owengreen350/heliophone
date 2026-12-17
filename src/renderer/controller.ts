import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type CrystalTriggerEvent,
  type OpticalElement,
  type SceneState,
  type BenchStats,
} from '../types';
import type { HeliophoneAudio } from '../audio';
import { applyOpticalScore, traceScene } from '../optics';
import { BeamRenderer, type ActiveRipple } from './drawBeams';
import {
  drawBenchBackground,
  drawOpticalElements,
  drawSelectionOverlay,
} from './drawOptics';
import {
  computeViewport,
  findTopElementAt,
  hitTestRotationHandle,
  screenToWorld,
  type ViewportTransform,
} from './viewport';

export interface BenchControllerOptions {
  canvas: HTMLCanvasElement;
  audio: HeliophoneAudio;
  getScene: () => SceneState;
  getSelectedId: () => string | null;
  isPlaying: () => boolean;
  getTempoMultiplier?: () => number;
  onSelect: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<OpticalElement>) => void;
  onStats?: (stats: BenchStats) => void;
  onUserGesture?: () => void;
}

type DragMode = 'idle' | 'drag' | 'rotate';

/**
 * Orchestrates the interactive optical bench: animation loop, raytracing,
 * audio crystal excitation, canvas rendering, and pointer/touch manipulation.
 */
export class BenchController {
  private readonly options: BenchControllerOptions;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly beamRenderer = new BeamRenderer();

  private vp: ViewportTransform;
  private rafId: number | null = null;
  private running = false;
  private disposed = false;

  private timeSec = 0;
  private lastFrameMs = 0;
  private fpsSmoothed = 60;
  private lastStatsEmitMs = 0;

  private ripples: ActiveRipple[] = [];

  private dragMode: DragMode = 'idle';
  private activePointerId: number | null = null;
  private targetId: string | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private downWorldX = 0;
  private downWorldY = 0;
  private pointerMoved = false;

  private hoveredId: string | null = null;
  private hoverKnob = false;

  private resizeObserver: ResizeObserver | null = null;

  constructor(options: BenchControllerOptions) {
    this.options = options;
    const ctx = options.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context for Heliophone bench');
    }
    this.ctx = ctx;
    options.canvas.style.touchAction = 'none';
    this.vp = computeViewport(options.canvas);
    this.applyCanvasResolution();
    this.bindEvents();
  }

  start(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize(): void {
    if (this.disposed) return;
    this.vp = computeViewport(this.options.canvas);
    this.applyCanvasResolution();
  }

  triggerRipple(event: CrystalTriggerEvent): void {
    if (this.disposed) return;
    const nowMs = event.timestampMs || performance.now();
    this.ripples.push({
      event,
      createdAtMs: nowMs,
      durationMs: 1300,
    });
    if (this.ripples.length > 48) {
      this.ripples.splice(0, this.ripples.length - 48);
    }
    this.beamRenderer.spawnSparks(event, nowMs);
  }

  resetTime(): void {
    this.timeSec = 0;
    this.ripples = [];
    this.beamRenderer.clearTrails();
  }

  seekToProgress(progress: number): void {
    if (this.disposed) return;
    const score = this.options.getScene().score;
    if (!score || score.bpm <= 0 || score.loopBeats <= 0) return;
    const clamped = Math.max(0, Math.min(1, progress));
    this.timeSec = (clamped * score.loopBeats * 60) / score.bpm;
    this.ripples = [];
    this.beamRenderer.clearTrails();
    this.options.audio.resetState();
    this.lastStatsEmitMs = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.unbindEvents();
    this.beamRenderer.dispose();
  }

  private applyCanvasResolution(): void {
    const { canvas } = this.options;
    const targetW = Math.max(1, Math.round(this.vp.cssWidth * this.vp.dpr));
    const targetH = Math.max(1, Math.round(this.vp.cssHeight * this.vp.dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }

  private readonly tick = (nowMs: number): void => {
    if (!this.running || this.disposed) return;

    const dt = Math.min(0.05, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    if (dt > 0.0005) {
      const instantFps = 1 / dt;
      this.fpsSmoothed = this.fpsSmoothed * 0.88 + instantFps * 0.12;
    }

    const tempo = Math.max(0.1, this.options.getTempoMultiplier?.() ?? 1);
    if (this.options.isPlaying()) {
      this.timeSec += dt * tempo;
    }

    const scene = this.options.getScene();
    const selectedId = this.options.getSelectedId();
    const frame = applyOpticalScore(scene.elements, scene.score, this.timeSec);

    const trace = traceScene(frame.elements, scene.settings, this.timeSec);
    const triggers = this.options.audio.updateCrystals(
      trace.crystals,
      frame.elements,
      nowMs,
      { sustainedRetrigger: !scene.score }
    );
    for (let i = 0; i < triggers.length; i++) {
      this.triggerRipple(triggers[i]);
    }

    // Prune expired ripples
    if (this.ripples.length > 0) {
      this.ripples = this.ripples.filter(
        (rp) => nowMs - rp.createdAtMs < rp.durationMs
      );
    }

    // Render full bench frame
    const { ctx, vp } = this;
    ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
    drawBenchBackground(
      ctx,
      vp,
      scene.visualTheme ?? 'default',
      this.timeSec
    );
    this.beamRenderer.renderBeams(
      ctx,
      vp,
      trace.segments,
      scene.settings.bloomStrength,
      this.timeSec,
      nowMs
    );
    drawOpticalElements(
      ctx,
      vp,
      frame.elements,
      selectedId,
      this.hoveredId,
      trace.crystals,
      this.timeSec
    );

    if (selectedId) {
      const selectedEl = frame.elements.find((e) => e.id === selectedId);
      if (selectedEl) {
        drawSelectionOverlay(
          ctx,
          vp,
          selectedEl,
          this.timeSec,
          this.hoverKnob,
          this.dragMode === 'rotate'
        );
      }
    }

    this.beamRenderer.renderRipples(ctx, vp, this.ripples, nowMs);

    // Throttled stats callback (~100ms in song mode, ~250ms in sandbox)
    const statsIntervalMs = scene.score ? 100 : 250;
    if (this.options.onStats && nowMs - this.lastStatsEmitMs >= statsIntervalMs) {
      this.lastStatsEmitMs = nowMs;
      let activeCrystals = 0;
      for (const id of Object.keys(trace.crystals)) {
        if (trace.crystals[id].energy >= 0.05) {
          activeCrystals++;
        }
      }
      this.options.onStats({
        fps: Math.round(this.fpsSmoothed),
        segmentCount: trace.segments.length,
        activeCrystals,
        activeVoices: this.options.audio.getActiveVoiceCount(),
        songProgress: scene.score
          ? {
              currentBeat: frame.currentBeat,
              loopBeats: scene.score.loopBeats,
              progress: frame.progress,
              effectiveBpm: Math.round(scene.score.bpm * tempo),
            }
          : null,
      });
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.options.onUserGesture?.();

    const { canvas } = this.options;
    const rect = canvas.getBoundingClientRect();
    const { x: wx, y: wy } = screenToWorld(this.vp, e.clientX, e.clientY, rect);
    const scene = this.options.getScene();
    const selectedId = this.options.getSelectedId();
    const hitElements = scene.score
      ? applyOpticalScore(scene.elements, scene.score, this.timeSec).elements
      : scene.elements;

    // 1. Check brass rotation handle on currently selected element first
    if (selectedId) {
      const selectedEl = hitElements.find((el) => el.id === selectedId);
      if (
        selectedEl &&
        hitTestRotationHandle(selectedEl, wx, wy, this.timeSec, this.vp.scale)
      ) {
        this.dragMode = 'rotate';
        this.activePointerId = e.pointerId;
        this.targetId = selectedEl.id;
        this.pointerMoved = false;
        this.setCursor('crosshair');
        this.trySetCapture(e.pointerId);
        return;
      }
    }

    // 2. Hit-test optical elements top-to-bottom
    const hit = findTopElementAt(hitElements, wx, wy, this.timeSec);
    if (hit) {
      this.options.onSelect(hit.id);
      this.dragMode = 'drag';
      this.activePointerId = e.pointerId;
      this.targetId = hit.id;
      this.dragOffsetX = wx - hit.x;
      this.dragOffsetY = wy - hit.y;
      this.downWorldX = wx;
      this.downWorldY = wy;
      this.pointerMoved = false;
      this.setCursor('grabbing');
      this.trySetCapture(e.pointerId);
    } else {
      this.options.onSelect(null);
      this.dragMode = 'idle';
      this.targetId = null;
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const { canvas } = this.options;
    const rect = canvas.getBoundingClientRect();
    const { x: wx, y: wy } = screenToWorld(this.vp, e.clientX, e.clientY, rect);
    const scene = this.options.getScene();

    if (
      this.dragMode === 'rotate' &&
      e.pointerId === this.activePointerId &&
      this.targetId
    ) {
      const el = scene.elements.find((item) => item.id === this.targetId);
      if (!el) return;
      const pointerAngle = Math.atan2(wy - el.y, wx - el.x);
      const baseAngle = pointerAngle - el.angularSpeed * this.timeSec;
      this.pointerMoved = true;
      this.options.onUpdateElement(el.id, { angle: baseAngle });
      return;
    }

    if (
      this.dragMode === 'drag' &&
      e.pointerId === this.activePointerId &&
      this.targetId
    ) {
      if (Math.hypot(wx - this.downWorldX, wy - this.downWorldY) > 3) {
        this.pointerMoved = true;
      }
      const nx = Math.max(20, Math.min(BENCH_WIDTH - 20, wx - this.dragOffsetX));
      const ny = Math.max(20, Math.min(BENCH_HEIGHT - 20, wy - this.dragOffsetY));
      this.options.onUpdateElement(this.targetId, { x: nx, y: ny });
      return;
    }

    // Idle hover detection for cursor & subtle element highlight
    const selectedId = this.options.getSelectedId();
    const hitElements = scene.score
      ? applyOpticalScore(scene.elements, scene.score, this.timeSec).elements
      : scene.elements;
    if (selectedId) {
      const selectedEl = hitElements.find((el) => el.id === selectedId);
      if (
        selectedEl &&
        hitTestRotationHandle(selectedEl, wx, wy, this.timeSec, this.vp.scale)
      ) {
        this.hoverKnob = true;
        this.hoveredId = selectedEl.id;
        this.setCursor('crosshair');
        return;
      }
    }
    this.hoverKnob = false;

    const hoverEl = findTopElementAt(hitElements, wx, wy, this.timeSec);
    this.hoveredId = hoverEl ? hoverEl.id : null;
    this.setCursor(hoverEl ? 'grab' : 'default');
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;

    const wasDrag = this.dragMode === 'drag';
    const clickedWithoutMove = wasDrag && !this.pointerMoved;
    const targetId = this.targetId;

    this.dragMode = 'idle';
    this.activePointerId = null;
    this.targetId = null;
    this.tryReleaseCapture(e.pointerId);

    if (clickedWithoutMove && targetId) {
      const el = this.options.getScene().elements.find((item) => item.id === targetId);
      if (el && el.kind === 'crystal') {
        const evt = this.options.audio.pluckCrystal(el, performance.now());
        this.triggerRipple(evt);
      }
    }

    // Refresh hover cursor immediately
    this.handlePointerMove(e);
  };

  private readonly handleWindowResize = (): void => {
    this.resize();
  };

  private trySetCapture(pointerId: number): void {
    try {
      this.options.canvas.setPointerCapture(pointerId);
    } catch {
      // Ignore if synthetic/unsupported
    }
  }

  private tryReleaseCapture(pointerId: number): void {
    try {
      if (this.options.canvas.hasPointerCapture(pointerId)) {
        this.options.canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore
    }
  }

  private setCursor(cursor: string): void {
    if (this.options.canvas.style.cursor !== cursor) {
      this.options.canvas.style.cursor = cursor;
    }
  }

  private bindEvents(): void {
    const { canvas } = this.options;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('resize', this.handleWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
  }

  private unbindEvents(): void {
    const { canvas } = this.options;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('resize', this.handleWindowResize);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}
