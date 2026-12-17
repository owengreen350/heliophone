import type { ReactNode } from 'react';
import {
  Aperture,
  FlipHorizontal2,
  Focus,
  Gem,
  GitFork,
  Moon,
  Sun,
  Trash2,
  Triangle,
} from 'lucide-react';
import { BENCH_HEIGHT, BENCH_WIDTH, type ElementKind, type OpticalElement } from '../types';
import { createDefaultElement } from '../presets/scenes';

interface ToolItem {
  kind: ElementKind;
  label: string;
  icon: ReactNode;
}

const TOOL_ITEMS: ToolItem[] = [
  { kind: 'emitter', label: 'Emitter', icon: <Sun size={16} /> },
  { kind: 'prism', label: 'Prism', icon: <Triangle size={16} /> },
  { kind: 'mirror', label: 'Mirror', icon: <FlipHorizontal2 size={16} /> },
  { kind: 'curved-mirror', label: 'Curved Mirror', icon: <Moon size={16} /> },
  { kind: 'lens', label: 'Lens', icon: <Focus size={16} /> },
  { kind: 'splitter', label: 'Splitter', icon: <GitFork size={16} /> },
  { kind: 'chopper', label: 'Chopper', icon: <Aperture size={16} /> },
  { kind: 'crystal', label: 'Crystal', icon: <Gem size={16} /> },
];

export interface ToolDockProps {
  onAddElement: (element: OpticalElement) => void;
  onClearBench: () => void;
}

export function ToolDock({ onAddElement, onClearBench }: ToolDockProps) {
  const handleSpawn = (kind: ElementKind) => {
    const jitterX = (Math.random() - 0.5) * 96;
    const jitterY = (Math.random() - 0.5) * 76;
    const x = BENCH_WIDTH / 2 + jitterX;
    const y = BENCH_HEIGHT / 2 + jitterY;
    const el = createDefaultElement(kind, x, y);
    onAddElement(el);
  };

  return (
    <aside className="tool-dock glass-surface" aria-label="Optical Instruments">
      {TOOL_ITEMS.map((item) => (
        <button
          key={item.kind}
          type="button"
          className="dock-btn"
          data-tool={item.kind}
          aria-label={`Add ${item.label}`}
          onClick={() => handleSpawn(item.kind)}
        >
          {item.icon}
          <span className="dock-tooltip">Add {item.label}</span>
        </button>
      ))}

      <div className="dock-divider" />

      <button
        type="button"
        className="dock-btn is-danger"
        aria-label="Clear Bench"
        onClick={onClearBench}
      >
        <Trash2 size={16} />
        <span className="dock-tooltip">Clear Bench</span>
      </button>
    </aside>
  );
}
