import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SavedView, SurfaceCamera, SurfaceSettings } from '../simulation/surface';
import type { SurfaceRenderer } from '../simulation/surfaceRenderer';
import type { PatternPalette } from '../simulation/palette';
import type { SimulationState } from '../simulation/types';
import { DEFAULT_APPEARANCE } from '../simulation/material';

export function useSurface(scalePercent: number) {
  const [settings, setSettings] = useState<SurfaceSettings>({
    mode: '2D', height: 100, autoRotate: false, appearance: DEFAULT_APPEARANCE,
  });
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [drawing, setDrawing] = useState(false);
  const settingsRef = useRef({ ...settings, drawing, scalePercent });
  const pendingCamera = useRef<SurfaceCamera | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<SurfaceRenderer | null>(null);
  const firstFrame = useRef(true);
  const active = settings.mode !== '2D';

  useLayoutEffect(() => {
    settingsRef.current = { ...settings, drawing, scalePercent };
  }, [settings, drawing, scalePercent]);

  const fail = useCallback(() => {
    pendingCamera.current = null;
    setDrawing(false);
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
      renderer.current.draw(state, palette, settingsRef.current, time, pendingCamera.current);
      pendingCamera.current = null;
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

  function changeView(next: SurfaceSettings, camera: SurfaceCamera | null) {
    pendingCamera.current = camera;
    if (next.mode === '2D') {
      setDrawing(false);
      setStatus('idle');
    } else if (!active) {
      setStatus('loading');
    }
    setSettings(next);
  }

  function select(mode: SurfaceSettings['mode']) {
    changeView({ ...settings, mode }, null);
  }

  function saveView(): SavedView | undefined {
    const { mode, height, autoRotate } = settings;
    if (mode === '2D') return { mode };
    const camera = pendingCamera.current ?? renderer.current?.getCamera();
    return camera && { mode, height, autoRotate, appearance: settings.appearance, ...camera };
  }

  function restoreView(view: SavedView) {
    if (view.mode === '2D') return select('2D');
    setDrawing(false);
    const { mode, height, autoRotate, azimuth, polar, zoom } = view;
    changeView({ mode, height, autoRotate, appearance: view.appearance ?? DEFAULT_APPEARANCE }, { azimuth, polar, zoom });
  }

  return {
    settings, setSettings, select, active, status, canvasRef, renderer, draw,
    drawing, setDrawing, saveView, restoreView,
  };
}
