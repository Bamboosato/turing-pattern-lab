import type { useSurface } from './useSurface';

type Props = { surface: ReturnType<typeof useSurface> };

export function SurfaceTools({ surface }: Props) {
  const { drawing, setDrawing, status } = surface;
  return (
    <div className="surface-tools" role="group" aria-label="3D interaction">
      <button type="button" disabled={status !== 'ready'} aria-pressed={!drawing} onClick={() => setDrawing(false)}>
        Rotate
      </button>
      <button type="button" disabled={status !== 'ready'} aria-pressed={drawing} onClick={() => setDrawing(true)}>
        Draw
      </button>
    </div>
  );
}

export function SurfaceControls({ surface }: Props) {
  const { active, status, settings, select, setSettings, renderer } = surface;
  return (
    <>
      <div className="view-switch" role="group" aria-label="Pattern view">
        {(['2D', 'Terrain', 'Torus', 'Sphere'] as const).map(mode => (
          <button
            key={mode}
            type="button"
            aria-pressed={settings.mode === mode}
            onClick={() => select(mode)}
          >
            {mode}
          </button>
        ))}
      </div>
      {active && (
        <div className="surface-controls">
          <SurfaceTools surface={surface} />
          <label className="field range-field">
            <span>Height <strong>{settings.height}%</strong></span>
            <input
              type="range"
              min="0"
              max="200"
              step="5"
              value={settings.height}
              aria-label="Surface height"
              aria-valuetext={settings.height + '%'}
              onChange={event => setSettings({ ...settings, height: Number(event.target.value) })}
            />
          </label>
          <label className="auto-rotate">
            <input
              type="checkbox"
              checked={settings.autoRotate}
              disabled={surface.drawing}
              onChange={event => setSettings({ ...settings, autoRotate: event.target.checked })}
            />
            Auto rotate
          </label>
          <button type="button" disabled={status !== 'ready'} onClick={() => renderer.current?.reset()}>
            Reset view
          </button>
        </div>
      )}
      <p className="view-hint" role="status">
        {status === 'failed' ? '3D unavailable. Back in 2D. Check WebGL 2 or reload to retry.'
          : status === 'loading' ? 'Loading 3D…'
          : surface.drawing ? 'Tap or drag on the surface · Rotation paused'
          : active ? 'Drag to rotate · Pinch or scroll to zoom'
          : 'Tap or drag to draw on the pattern'}
      </p>
    </>
  );
}
