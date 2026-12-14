import type { useSurface } from './useSurface';

export function SurfaceControls({ surface }: { surface: ReturnType<typeof useSurface> }) {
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
          : active ? 'Drag to rotate · Pinch or scroll to zoom · Draw in 2D'
          : 'Tap or drag to draw on the pattern'}
      </p>
    </>
  );
}
