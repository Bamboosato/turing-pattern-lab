import { describe, expect, it } from 'vitest';
import { surfaceSegments, surfaceViewport, writeSurfaceField } from './surface';
import { writePatternImageData } from './render';
import { createSimulationState, stepSimulation } from './grayScott';
import { defaultPreset } from '../presets/presets';

describe('3D surfaces', () => {
  it('uses the 2D color intensity after the simulation swaps buffers, without modifying B', () => {
    const state = createSimulationState(64, 64, defaultPreset.seedMode);
    const pixels = new Uint8Array(state.b.length);
    for (let frame = 0; frame < 2; frame++) {
      stepSimulation(state, defaultPreset.params, 3);
      const before = state.b.slice();
      const rgba = new Uint8ClampedArray(state.b.length * 4);
      writePatternImageData(state, { data: rgba } as ImageData, {
        background: '#000000', material: '#ffffff',
      });
      writeSurfaceField(state.b, pixels);
      expect(pixels).toEqual(new Uint8Array(rgba.filter((_, i) => i % 4 === 0)));
      expect(state.b).toEqual(before);
    }
  });

  it('keeps equal world units per pixel and limits high-DPI fullscreen buffers', () => {
    for (const [w, h] of [[1920, 1080], [432, 960], [360, 360]]) {
      const view = surfaceViewport(w, h, 3);
      expect(Math.max(view.width, view.height)).toBeLessThanOrEqual(1440);
      expect(view.halfWidth / view.halfHeight).toBeCloseTo(w / h);
      expect(view.width / view.height).toBeCloseTo(w / h);
      expect(Math.min(view.halfWidth, view.halfHeight)).toBeGreaterThan(1);
    }
  });

  it('bounds geometry at high Scale without changing the simulation size', () => {
    const size = Object.freeze({ width: 448, height: 224 });
    expect(surfaceSegments(size)).toEqual({ u: 256, v: 224 });
  });
});
