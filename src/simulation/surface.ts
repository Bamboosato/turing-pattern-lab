import { patternIntensity } from './render';
import type { Appearance } from './material';
import type { SimulationSize } from './size';

export const SURFACE_MODES = ['Terrain', 'Torus', 'Sphere', 'Cylinder', 'Capsule', 'Torus Knot'] as const;
export type SurfaceMode = (typeof SURFACE_MODES)[number];

export function isSurfaceMode(value: unknown): value is SurfaceMode {
  return SURFACE_MODES.some(mode => mode === value);
}

export function wrapsVertically(mode: SurfaceMode) {
  return mode === 'Torus' || mode === 'Torus Knot';
}

export type SurfaceSettings = {
  mode: '2D' | SurfaceMode;
  height: number;
  autoRotate: boolean;
  appearance: Appearance;
};

export type SurfaceCamera = {
  azimuth: number;
  polar: number;
  zoom: number;
};

export type SavedView = { mode: '2D' } | (
  Omit<SurfaceSettings, 'mode' | 'appearance'> & { mode: SurfaceMode; appearance?: Appearance } & SurfaceCamera
);

export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 4;

export function maxPolarAngle(mode: SurfaceMode) {
  return mode === 'Terrain' ? Math.PI * 0.485 : Math.PI;
}

// シミュレーションの格子数を変えずに、描画バッファだけを制限する。
export function surfaceViewport(width: number, height: number, pixelRatio: number) {
  const scale = Math.min(pixelRatio, 2, 1440 / Math.max(width, height));
  const aspect = width / height;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    halfWidth: 1.12 * Math.max(1, aspect),
    halfHeight: 1.12 * Math.max(1, 1 / aspect),
  };
}

export function writeSurfaceField(b: Float32Array, pixels: Uint8Array) {
  for (let i = 0; i < b.length; i++) {
    pixels[i] = Math.round(patternIntensity(b[i]) * 255);
  }
}

export function surfaceSegments({ width, height }: SimulationSize) {
  return { u: Math.min(256, width), v: Math.min(256, height) };
}
