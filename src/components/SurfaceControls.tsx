import { useRef, useState } from 'react';
import { DEFAULT_LIGHT, FINISHES, MATERIALS, type Appearance } from '../simulation/material';
import type { PatternPalette } from '../simulation/palette';
import { Icon } from './Icons';
import { Slider } from './Slider';
import type { useSurface } from './useSurface';

type Props = { surface: ReturnType<typeof useSurface> };

export function SurfaceTools({ surface }: Props) {
  const { drawing, setDrawing, status, settings, setSettings, renderer } = surface;
  return (
    <>
      <div className="seg" role="group" aria-label="3D interaction">
        {(['Rotate', 'Draw'] as const).map((tool) => (
          <button
            key={tool}
            disabled={status !== 'ready'}
            aria-pressed={drawing === (tool === 'Draw')}
            onClick={() => setDrawing(tool === 'Draw')}
          >
            <Icon name={tool} />
            {tool}
          </button>
        ))}
      </div>
      <button
        title="Auto rotate"
        aria-label="Auto rotate"
        aria-pressed={settings.autoRotate && !drawing}
        disabled={drawing || status !== 'ready'}
        onClick={() => setSettings({ ...settings, autoRotate: !settings.autoRotate })}
      >
        <Icon name="Auto" />
        <span>
          Auto<span> rotate</span>
        </span>
      </button>
      <button
        aria-label="Reset view"
        title="Reset view"
        disabled={status !== 'ready'}
        onClick={() => renderer.current?.reset()}
      >
        <Icon name="Reset" />
        <span>
          Reset<span> view</span>
        </span>
      </button>
    </>
  );
}

type SurfaceControlsProps = Props & {
  palette: PatternPalette;
  onColor: (key: keyof PatternPalette, color: string) => void;
  resetColors: () => void;
  isDefaultPalette: boolean;
};

export function SurfaceControls({
  surface,
  palette,
  onColor,
  resetColors,
  isDefaultPalette,
}: SurfaceControlsProps) {
  const { active, settings, setSettings } = surface;
  const { appearance } = settings;
  const [expanded, setExpanded] = useState(false);
  const heightGroup = useRef<HTMLDivElement>(null);
  const disclosure = useRef<HTMLButtonElement>(null);

  function change(update: Partial<Appearance>) {
    setSettings((current) => ({ ...current, appearance: { ...current.appearance, ...update } }));
  }

  function adjust() {
    setExpanded(true);
    requestAnimationFrame(() => {
      heightGroup.current?.scrollIntoView({ block: 'start' });
      heightGroup.current?.querySelector('input')?.focus({ preventScroll: true });
    });
  }

  return (
    <>
      {active && (
        <>
          <div className="between">
            <h2>Material</h2>
            <button className="link jump" onClick={adjust}>
              <Icon name="tune" size={16} />
              Adjust surface
              <Icon name="down" size={15} />
            </button>
          </div>
          <div className="materials" role="group" aria-label="Material">
            {MATERIALS.map((material) => (
              <button
                key={material}
                aria-pressed={material === appearance.material}
                onClick={() => change({ material, ...FINISHES[material] })}
              >
                <i className={'sample ' + material} />
                {material}
                {material === appearance.material && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
          <div ref={heightGroup} className="height-group">
            <Slider
              label="Height"
              value={settings.height}
              max={200}
              step={5}
              onChange={(height) => setSettings({ ...settings, height })}
            />
          </div>
          <hr />
        </>
      )}
      <div className="between">
        <h2>Colors</h2>
        <button className="link" disabled={isDefaultPalette} onClick={resetColors}>
          <Icon name="Reset" size={15} />
          Reset colors
        </button>
      </div>
      <div className="pair">
        {(['background', 'material'] as const).map((key) => {
          const label = key === 'background' ? 'Base' : 'Pattern';
          return (
            <label className="color" key={key}>
              <input
                aria-label={label + ' color'}
                type="color"
                value={palette[key]}
                onChange={(event) => onColor(key, event.target.value)}
              />
              <span>
                {label}
                <code>{palette[key].toUpperCase()}</code>
              </span>
            </label>
          );
        })}
      </div>
      {active ? (
        <>
          <hr />
          <button
            ref={disclosure}
            aria-expanded={expanded}
            className="disclose"
            onClick={() => {
              setExpanded(!expanded);
              if (!expanded)
                requestAnimationFrame(() => disclosure.current?.scrollIntoView({ block: 'start' }));
            }}
          >
            <Icon name="tune" />
            Finish &amp; lighting
            <Icon name="down" />
          </button>
          {expanded && (
            <>
              <div className="between">
                <h2>{appearance.material}</h2>
                <button className="link" onClick={() => change(FINISHES[appearance.material])}>
                  Reset finish
                </button>
              </div>
              <Slider
                label="Roughness"
                value={appearance.roughness}
                onChange={(roughness) => change({ roughness })}
              />
              <Slider
                label="Metalness"
                value={appearance.metalness}
                onChange={(metalness) => change({ metalness })}
              />
              <Slider
                label="Emission"
                value={appearance.emission}
                onChange={(emission) => change({ emission })}
              />
              <hr />
              <div className="between">
                <h2>Light</h2>
                <button className="link" onClick={() => change(DEFAULT_LIGHT)}>
                  Reset light
                </button>
              </div>
              <Slider
                label="Direction"
                value={appearance.direction}
                max={360}
                unit="°"
                onChange={(direction) => change({ direction })}
              />
              <Slider
                label="Intensity"
                value={appearance.intensity}
                max={200}
                onChange={(intensity) => change({ intensity })}
              />
            </>
          )}
        </>
      ) : (
        <p>Choose Terrain, Torus or Sphere to adjust the material, height and lighting.</p>
      )}
    </>
  );
}
