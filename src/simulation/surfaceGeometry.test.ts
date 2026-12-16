import { describe, expect, it } from 'vitest';
import { geometryFor } from './surfaceGeometry';
import { SURFACE_MODES, wrapsVertically } from './surface';

describe('surface seams', () => {
  it.each(SURFACE_MODES.filter(mode => mode !== 'Terrain'))(
    '%s has matching positions and displacement normals at each wrapped edge',
    mode => {
      const { geometry } = geometryFor(mode, { width: 184, height: 120 });
      const { position, normal, uv } = geometry.attributes;
      for (const axis of wrapsVertically(mode) ? [0, 1] : [0]) {
        const edges = [new Map<number, number>(), new Map<number, number>()];
        for (let i = 0; i < uv.count; i++) {
          const coordinate = uv.getComponent(i, axis);
          if (coordinate !== 0 && coordinate !== 1) continue;
          edges[coordinate].set(uv.getComponent(i, 1 - axis), i);
        }
        expect(edges[0].size).toBeGreaterThan(100);
        expect(edges[1].size).toBe(edges[0].size);
        for (const [t, a] of edges[0]) {
          const b = edges[1].get(t)!;
          for (const attribute of [position, normal]) {
            for (let j = 0; j < 3; j++) {
              expect(attribute.getComponent(a, j)).toBeCloseTo(attribute.getComponent(b, j), 5);
            }
          }
        }
      }
      geometry.dispose();
    },
  );
});
