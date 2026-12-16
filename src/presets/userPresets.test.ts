import { describe, expect, it } from 'vitest';
import {
  USER_PRESETS_STORAGE_KEY,
  createUserPreset,
  getDefaultUserPresetName,
  loadUserPresets,
  parseUserPresets,
  saveUserPresets,
} from './userPresets';

function createMemoryStorage(initialValue?: string): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();

  if (initialValue) {
    values.set(USER_PRESETS_STORAGE_KEY, initialValue);
  }

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('user presets', () => {
  it('round trips a custom finish and discards only invalid appearance data', () => {
    const storage = createMemoryStorage();
    const appearance = {
      material: 'Iridescent' as const, roughness: 0, metalness: 100, emission: 43,
      direction: 360, intensity: 200,
    };
    const view = {
      mode: 'Torus' as const, height: 95, autoRotate: false, azimuth: 1, polar: 1, zoom: 2,
    };
    const preset = createUserPreset({
      name: 'Finish',
      params: { feed: 0.029, kill: 0.057, diffA: 1, diffB: 0.5 },
      seedMode: 'center',
      view: { ...view, appearance },
    });
    saveUserPresets([preset], storage);
    expect(loadUserPresets(storage)[0].view).toEqual({ ...view, appearance });
    for (const invalid of [
      { material: 'toString' }, { roughness: -1 }, { metalness: '70' },
      { emission: 101 }, { direction: 361 }, { intensity: null },
    ]) {
      const record = { ...preset, view: { ...view, appearance: { ...appearance, ...invalid } } };
      expect(parseUserPresets(JSON.stringify([record]))).toEqual([{ ...preset, view }]);
    }
  });

  it('round trips flat and 3D views without saving drawing or simulation state', () => {
    const storage = createMemoryStorage();
    const base = {
      name: 'View',
      params: { feed: 0.029, kill: 0.057, diffA: 1, diffB: 0.5 },
      seedMode: 'center' as const,
    };
    const camera = { height: 0, autoRotate: true, azimuth: -2.7, polar: 1, zoom: 4 };
    const presets = [
      createUserPreset({ ...base, view: { mode: '2D' } }),
      createUserPreset({ ...base, view: { mode: 'Terrain', ...camera } }),
      createUserPreset({ ...base, view: { mode: 'Torus', ...camera, height: 200 } }),
      createUserPreset({ ...base, view: { mode: 'Sphere', ...camera, polar: 2.8, zoom: 0.6 } }),
      createUserPreset({ ...base, view: { mode: 'Cylinder', ...camera } }),
      createUserPreset({ ...base, view: { mode: 'Capsule', ...camera } }),
      createUserPreset({ ...base, view: { mode: 'Torus Knot', ...camera } }),
    ];
    saveUserPresets(presets, storage);
    const restored = loadUserPresets(storage);
    expect(restored).toEqual(presets);
    expect(restored.map(p => p.view?.mode)).toEqual([
      '2D', 'Terrain', 'Torus', 'Sphere', 'Cylinder', 'Capsule', 'Torus Knot',
    ]);
    expect(restored[1].view).toEqual({ mode: 'Terrain', ...camera });
  });

  it('keeps the simulation preset when a saved view is damaged or absent', () => {
    const base = createUserPreset({
      name: 'Legacy',
      params: { feed: 0.029, kill: 0.057, diffA: 1, diffB: 0.5 },
      seedMode: 'center',
    });
    const view = { mode: 'Terrain', height: 100, autoRotate: false, azimuth: 0, polar: 1, zoom: 1 };
    for (const invalid of [
      { mode: 'Cube' }, { height: 37 }, { height: 205 }, { autoRotate: 'false' },
      { azimuth: null }, { polar: 2.7 }, { zoom: 0 }, { zoom: 4.1 },
    ]) {
      expect(parseUserPresets(JSON.stringify([{ ...base, view: { ...view, ...invalid } }])))
        .toEqual([base]);
    }
  });

  it('creates a saved preset from the current simulation settings', () => {
    const preset = createUserPreset({
      name: '  Random keeper  ',
      params: {
        feed: 0.03403,
        kill: 0.06197,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'spots',
      palette: {
        background: '#ABCDEF',
        material: ' #123456 ',
      },
      scalePercent: 150,
      now: () => 123456,
      random: () => 0.5,
    });

    expect(preset.id).toMatch(/^user:/);
    expect(preset.name).toBe('Random keeper');
    expect(preset.params.feed).toBe(0.034);
    expect(preset.params.kill).toBe(0.062);
    expect(preset.seedMode).toBe('spots');
    expect(preset.palette).toEqual({
      background: '#abcdef',
      material: '#123456',
    });
    expect(preset.scalePercent).toBe(150);
    expect(preset.description).toContain('Feed 0.0340');
  });

  it('parses only valid localStorage entries', () => {
    const validPreset = createUserPreset({
      name: 'Valid',
      params: {
        feed: 0.029,
        kill: 0.057,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'center',
      now: () => 1,
      random: () => 0.1,
    });

    expect(parseUserPresets(JSON.stringify([validPreset, { id: 'bad' }]))).toEqual([validPreset]);
    expect(parseUserPresets('not-json')).toEqual([]);
  });

  it('keeps legacy saved presets that do not include colors', () => {
    const legacyPreset = createUserPreset({
      name: 'Legacy',
      params: {
        feed: 0.029,
        kill: 0.057,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'center',
      now: () => 3,
      random: () => 0.3,
    });

    expect(parseUserPresets(JSON.stringify([legacyPreset]))).toEqual([legacyPreset]);
  });

  it('ignores invalid saved colors without dropping the preset', () => {
    const preset = createUserPreset({
      name: 'Color damaged',
      params: {
        feed: 0.034,
        kill: 0.062,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'spots',
      now: () => 4,
      random: () => 0.4,
    });

    expect(
      parseUserPresets(
        JSON.stringify([
          {
            ...preset,
            palette: {
              background: 'bad',
              material: '#ffffff',
            },
          },
        ]),
      ),
    ).toEqual([preset]);
  });

  it('ignores invalid saved scale values without dropping the preset', () => {
    const preset = createUserPreset({
      name: 'Scale damaged',
      params: {
        feed: 0.034,
        kill: 0.062,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'spots',
      now: () => 5,
      random: () => 0.5,
    });

    expect(
      parseUserPresets(
        JSON.stringify([
          {
            ...preset,
            scalePercent: 205,
          },
        ]),
      ),
    ).toEqual([preset]);
  });

  it('saves and loads presets through storage', () => {
    const storage = createMemoryStorage();
    const preset = createUserPreset({
      name: '',
      params: {
        feed: 0.05,
        kill: 0.063,
        diffA: 1,
        diffB: 0.5,
      },
      seedMode: 'web',
      palette: {
        background: '#111111',
        material: '#eeeeee',
      },
      scalePercent: 200,
      now: () => 2,
      random: () => 0.2,
    });

    saveUserPresets([preset], storage);

    expect(loadUserPresets(storage)).toEqual([
      {
        ...preset,
        name: 'Custom Pattern',
      },
    ]);
  });

  it('generates default names from the current saved preset count', () => {
    expect(getDefaultUserPresetName(0)).toBe('Custom 1');
    expect(getDefaultUserPresetName(4)).toBe('Custom 5');
  });
});
