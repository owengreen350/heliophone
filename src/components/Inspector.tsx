import { Copy, Sparkles, Trash2, X } from 'lucide-react';
import { midiToNoteName } from '../audio';
import type { CrystalElement, CrystalTimbre, EmitterElement, OpticalElement, PrismElement } from '../types';

export interface InspectorProps {
  element: OpticalElement;
  onUpdate: (patch: Partial<OpticalElement>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
  onPluckCrystal: (crystal: CrystalElement) => void;
}

const KIND_DISPLAY_NAMES: Record<OpticalElement['kind'], string> = {
  emitter: 'Light Emitter',
  prism: 'Dispersive Prism',
  mirror: 'Plane Mirror',
  'curved-mirror': 'Curved Mirror',
  lens: 'Refractive Lens',
  splitter: 'Beam Splitter',
  chopper: 'Chopper Wheel',
  crystal: 'Resonant Crystal',
};

function radToDeg(rad: number): number {
  const deg = Math.round((rad * 180) / Math.PI);
  return ((deg + 180) % 360 + 360) % 360 - 180;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function Inspector({
  element,
  onUpdate,
  onDuplicate,
  onDelete,
  onClose,
  onPluckCrystal,
}: InspectorProps) {
  const angleDeg = radToDeg(element.angle);

  return (
    <aside className="inspector-panel glass-surface" aria-label="Element Inspector">
      <div className="inspector-header">
        <div className="inspector-title-group">
          <span className="inspector-kind">{KIND_DISPLAY_NAMES[element.kind]}</span>
          <span className="inspector-label">{element.label || element.id}</span>
        </div>
        <button
          type="button"
          className="hud-btn icon-only"
          aria-label="Close inspector"
          title="Deselect (Esc)"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <div className="inspector-body">
        {/* Orientation & Motion */}
        <div className="inspector-section">
          <div className="control-row">
            <div className="control-head">
              <span className="control-label">Angle</span>
              <span className="control-value">{angleDeg}°</span>
            </div>
            <input
              type="range"
              className="hud-slider"
              aria-label="Angle"
              min={-180}
              max={180}
              step={1}
              value={angleDeg}
              onChange={(e) => onUpdate({ angle: degToRad(Number(e.target.value)) })}
            />
          </div>

          <div className="control-row">
            <div className="control-head">
              <span className="control-label">Spin Speed</span>
              <span className="control-value-group">
                <button
                  type="button"
                  className="mini-zero-btn"
                  title="Stop rotation"
                  onClick={() => onUpdate({ angularSpeed: 0 })}
                >
                  0
                </button>
                <span className="control-value">{element.angularSpeed.toFixed(2)} rad/s</span>
              </span>
            </div>
            <input
              type="range"
              className="hud-slider"
              aria-label="Spin Speed"
              min={-2.5}
              max={2.5}
              step={0.05}
              value={element.angularSpeed}
              onChange={(e) => onUpdate({ angularSpeed: Number(e.target.value) })}
            />
          </div>
        </div>

        {/* Context-Specific Controls */}
        {element.kind === 'emitter' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Spectrum</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Spectrum">
                {(['white', 'warm', 'cool', 'monochrome'] as EmitterElement['spectrum'][]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`segmented-btn ${element.spectrum === mode ? 'is-active' : ''}`}
                    onClick={() => onUpdate({ spectrum: mode })}
                  >
                    {mode === 'monochrome' ? 'mono' : mode}
                  </button>
                ))}
              </div>
            </div>

            {element.spectrum === 'monochrome' && (
              <div className="control-row">
                <div className="control-head">
                  <span className="control-label">Wavelength</span>
                  <span className="control-value">{Math.round(element.wavelength)} nm</span>
                </div>
                <input
                  type="range"
                  className="hud-slider rainbow-slider"
                  aria-label="Wavelength"
                  min={400}
                  max={680}
                  step={1}
                  value={element.wavelength}
                  onChange={(e) => onUpdate({ wavelength: Number(e.target.value) })}
                />
              </div>
            )}

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Intensity</span>
                <span className="control-value">{element.intensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Intensity"
                min={0.2}
                max={2.0}
                step={0.05}
                value={element.intensity}
                onChange={(e) => onUpdate({ intensity: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Ray Count</span>
                <span className="control-value">{element.rayCount}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Ray Count"
                min={1}
                max={5}
                step={1}
                value={element.rayCount}
                onChange={(e) => onUpdate({ rayCount: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Beam Spread</span>
                <span className="control-value">{element.spread.toFixed(2)} rad</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Beam Spread"
                min={0}
                max={0.45}
                step={0.01}
                value={element.spread}
                onChange={(e) => onUpdate({ spread: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Pulse Rate</span>
                <span className="control-value">{element.pulseHz.toFixed(1)} Hz</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Pulse Rate"
                min={0}
                max={6}
                step={0.1}
                value={element.pulseHz}
                onChange={(e) => onUpdate({ pulseHz: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'prism' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Shape</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Prism Shape">
                {(['equilateral', 'right', 'diamond'] as PrismElement['shape'][]).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    className={`segmented-btn ${element.shape === shape ? 'is-active' : ''}`}
                    onClick={() => onUpdate({ shape })}
                  >
                    {shape}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Size</span>
                <span className="control-value">{Math.round(element.size)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Prism Size"
                min={48}
                max={180}
                step={2}
                value={element.size}
                onChange={(e) => onUpdate({ size: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Refractive Index</span>
                <span className="control-value">{element.refractiveIndex.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Refractive Index"
                min={1.25}
                max={2.1}
                step={0.01}
                value={element.refractiveIndex}
                onChange={(e) => onUpdate({ refractiveIndex: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Dispersion</span>
                <span className="control-value">{element.dispersion.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Dispersion"
                min={0}
                max={0.4}
                step={0.01}
                value={element.dispersion}
                onChange={(e) => onUpdate({ dispersion: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'mirror' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Length</span>
                <span className="control-value">{Math.round(element.length)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Mirror Length"
                min={50}
                max={300}
                step={2}
                value={element.length}
                onChange={(e) => onUpdate({ length: Number(e.target.value) })}
              />
            </div>

            <div className="toggle-row">
              <span>Double-Sided</span>
              <button
                type="button"
                role="switch"
                aria-checked={element.doubleSided}
                aria-label="Double-Sided"
                className={`switch-btn ${element.doubleSided ? 'is-on' : ''}`}
                onClick={() => onUpdate({ doubleSided: !element.doubleSided })}
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Reflectivity</span>
                <span className="control-value">{Math.round(element.reflectivity * 100)}%</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Reflectivity"
                min={0.4}
                max={1}
                step={0.01}
                value={element.reflectivity}
                onChange={(e) => onUpdate({ reflectivity: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'curved-mirror' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Curvature</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Mirror Curvature">
                <button
                  type="button"
                  className={`segmented-btn ${element.concave ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ concave: true })}
                >
                  Concave
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${!element.concave ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ concave: false })}
                >
                  Convex
                </button>
              </div>
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Radius</span>
                <span className="control-value">{Math.round(element.radius)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Radius"
                min={70}
                max={360}
                step={5}
                value={element.radius}
                onChange={(e) => onUpdate({ radius: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Arc Span</span>
                <span className="control-value">{element.arcSpan.toFixed(2)} rad</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Arc Span"
                min={0.3}
                max={2.6}
                step={0.05}
                value={element.arcSpan}
                onChange={(e) => onUpdate({ arcSpan: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'lens' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Lens Type</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Lens Type">
                <button
                  type="button"
                  className={`segmented-btn ${element.lensType === 'convex' ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ lensType: 'convex' })}
                >
                  Convex
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${element.lensType === 'concave' ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ lensType: 'concave' })}
                >
                  Concave
                </button>
              </div>
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Aperture Height</span>
                <span className="control-value">{Math.round(element.height)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Aperture Height"
                min={60}
                max={280}
                step={4}
                value={element.height}
                onChange={(e) => onUpdate({ height: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Curvature</span>
                <span className="control-value">{element.curvature.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Lens Curvature"
                min={0.15}
                max={0.85}
                step={0.02}
                value={element.curvature}
                onChange={(e) => onUpdate({ curvature: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Refractive Index</span>
                <span className="control-value">{element.refractiveIndex.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Refractive Index"
                min={1.25}
                max={2.0}
                step={0.01}
                value={element.refractiveIndex}
                onChange={(e) => onUpdate({ refractiveIndex: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'splitter' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Length</span>
                <span className="control-value">{Math.round(element.length)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Splitter Length"
                min={50}
                max={260}
                step={4}
                value={element.length}
                onChange={(e) => onUpdate({ length: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Split Ratio</span>
                <span className="control-value">
                  {Math.round(element.ratio * 100)}% / {Math.round((1 - element.ratio) * 100)}%
                </span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Split Ratio"
                min={0.1}
                max={0.9}
                step={0.05}
                value={element.ratio}
                onChange={(e) => onUpdate({ ratio: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'chopper' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Wheel Radius</span>
                <span className="control-value">{Math.round(element.radius)} px</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Wheel Radius"
                min={28}
                max={120}
                step={2}
                value={element.radius}
                onChange={(e) => onUpdate({ radius: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Slots</span>
                <span className="control-value">{element.slots}</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Slots"
                min={2}
                max={12}
                step={1}
                value={element.slots}
                onChange={(e) => onUpdate({ slots: Number(e.target.value) })}
              />
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Duty Cycle</span>
                <span className="control-value">{Math.round(element.dutyCycle * 100)}%</span>
              </div>
              <input
                type="range"
                className="hud-slider"
                aria-label="Duty Cycle"
                min={0.15}
                max={0.85}
                step={0.02}
                value={element.dutyCycle}
                onChange={(e) => onUpdate({ dutyCycle: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {element.kind === 'crystal' && (
          <div className="inspector-section">
            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Timbre</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Crystal Timbre">
                {(['glass', 'bowl', 'marimba', 'celesta'] as CrystalTimbre[]).map((timbre) => (
                  <button
                    key={timbre}
                    type="button"
                    className={`segmented-btn ${element.timbre === timbre ? 'is-active' : ''}`}
                    onClick={() => onUpdate({ timbre })}
                  >
                    {timbre}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-row">
              <div className="control-head">
                <span className="control-label">Tuning</span>
              </div>
              <div className="segmented-group" role="group" aria-label="Crystal Tuning">
                <button
                  type="button"
                  className={`segmented-btn ${typeof element.fixedMidi !== 'number' ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ fixedMidi: undefined })}
                >
                  Scale
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${typeof element.fixedMidi === 'number' ? 'is-active' : ''}`}
                  onClick={() => onUpdate({ fixedMidi: element.fixedMidi ?? 69 })}
                >
                  Fixed Note
                </button>
              </div>
            </div>

            {typeof element.fixedMidi === 'number' ? (
              <div className="control-row">
                <div className="control-head">
                  <span className="control-label">Fixed Pitch</span>
                  <span className="control-value">
                    {midiToNoteName(element.fixedMidi)} ({element.fixedMidi})
                  </span>
                </div>
                <input
                  type="range"
                  className="hud-slider"
                  aria-label="Fixed Pitch"
                  min={36}
                  max={88}
                  step={1}
                  value={element.fixedMidi}
                  onChange={(e) => onUpdate({ fixedMidi: Number(e.target.value) })}
                />
              </div>
            ) : (
              <>
                <div className="control-row">
                  <div className="control-head">
                    <span className="control-label">Octave</span>
                  </div>
                  <div className="segmented-group" role="group" aria-label="Crystal Octave">
                    {([-1, 0, 1] as const).map((oct) => (
                      <button
                        key={oct}
                        type="button"
                        className={`segmented-btn ${element.octave === oct ? 'is-active' : ''}`}
                        onClick={() => onUpdate({ octave: oct })}
                      >
                        {oct > 0 ? `+${oct}` : String(oct)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-row">
                  <div className="control-head">
                    <span className="control-label">Pitch Offset</span>
                    <span className="control-value">
                      {element.pitchOffset > 0 ? `+${element.pitchOffset}` : element.pitchOffset} st
                    </span>
                  </div>
                  <input
                    type="range"
                    className="hud-slider"
                    aria-label="Pitch Offset"
                    min={-7}
                    max={7}
                    step={1}
                    value={element.pitchOffset}
                    onChange={(e) => onUpdate({ pitchOffset: Number(e.target.value) })}
                  />
                </div>
              </>
            )}

            <div className="toggle-row">
              <span>Absorb Beam</span>
              <button
                type="button"
                role="switch"
                aria-checked={element.absorb}
                aria-label="Absorb Beam"
                className={`switch-btn ${element.absorb ? 'is-on' : ''}`}
                onClick={() => onUpdate({ absorb: !element.absorb })}
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <button
              type="button"
              className="pluck-btn"
              onClick={() => onPluckCrystal(element)}
            >
              <Sparkles size={14} />
              <span>Pluck Crystal</span>
            </button>
          </div>
        )}
      </div>

      <div className="inspector-footer">
        <button
          type="button"
          className="footer-btn"
          title="Duplicate (D)"
          onClick={onDuplicate}
        >
          <Copy size={13} />
          <span>Duplicate</span>
        </button>
        <button
          type="button"
          className="footer-btn is-danger"
          title="Delete (Del)"
          onClick={onDelete}
        >
          <Trash2 size={13} />
          <span>Delete</span>
        </button>
      </div>
    </aside>
  );
}
