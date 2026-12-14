import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SurfaceSettings } from '../simulation/surface';
import type { SurfaceRenderer } from '../simulation/surfaceRenderer';
import type { PatternPalette } from '../simulation/palette';
import type { SimulationState } from '../simulation/types';

export function useSurface() {
  const [settings, setSettings] = useState<SurfaceSettings>({
    mode: '2D', height: 100, autoRotate: false,
  });
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const settingsRef = useRef(settings);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<SurfaceRenderer | null>(null);
  const firstFrame = useRef(true);
  const active = settings.mode !== '2D';

  useLayoutEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const fail = useCallback(() => {
    setStatus('failed');
    setSettings(current => ({ ...current, mode: '2D' }));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!active || !canvas) return;
    let cancelled = false;
    import('../simulation/surfaceRenderer').then(({ createSurfaceRenderer }) => {
      if (cancelled) return;
      renderer.current = createSurfaceRenderer(canvas, fail);
      firstFrame.current = true;
    }).catch(() => {
      if (!cancelled) fail();
    });
    return () => {
      cancelled = true;
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [active, fail]);

  const draw = useCallback((state: SimulationState, palette: PatternPalette, time: number) => {
    if (!renderer.current || settingsRef.current.mode === '2D') return false;
    try {
      renderer.current.draw(state, palette, settingsRef.current, time);
      if (firstFrame.current) {
        firstFrame.current = false;
        setStatus('ready');
      }
      return true;
    } catch {
      fail();
      return false;
    }
  }, [fail]);

  function select(mode: SurfaceSettings['mode']) {
    if (mode === '2D') setStatus('idle');
    else if (!active) setStatus('loading');
    setSettings(current => ({ ...current, mode }));
  }

  return { settings, setSettings, select, active, status, canvasRef, renderer, draw };
}
