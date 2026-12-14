export const FINISHES = {
  Standard: { roughness: 60, metalness: 0, emission: 0 },
  Matte: { roughness: 95, metalness: 0, emission: 0 },
  Ceramic: { roughness: 24, metalness: 0, emission: 0 },
  Metal: { roughness: 19, metalness: 96, emission: 0 },
  Glass: { roughness: 10, metalness: 8, emission: 0 },
  Rubber: { roughness: 80, metalness: 2, emission: 0 },
  Stone: { roughness: 91, metalness: 6, emission: 0 },
  Neon: { roughness: 42, metalness: 5, emission: 83 },
  Iridescent: { roughness: 32, metalness: 42, emission: 4 },
};

export type MaterialName = keyof typeof FINISHES;
export const MATERIALS = Object.keys(FINISHES) as MaterialName[];
export const DEFAULT_LIGHT = { direction: 129, intensity: 100 };
export type Appearance = typeof DEFAULT_LIGHT &
  typeof FINISHES.Standard & {
    material: MaterialName;
  };

export const DEFAULT_APPEARANCE: Appearance = {
  material: 'Standard',
  ...FINISHES.Standard,
  ...DEFAULT_LIGHT,
};

export function parseAppearance(value: unknown): Appearance | undefined {
  if (!value || typeof value !== 'object') return;
  const { material, roughness, metalness, emission, direction, intensity } = value as Record<
    string,
    unknown
  >;
  if (
    typeof material !== 'string' ||
    !Object.hasOwn(FINISHES, material) ||
    !inRange(roughness, 100) ||
    !inRange(metalness, 100) ||
    !inRange(emission, 100) ||
    !inRange(direction, 360) ||
    !inRange(intensity, 200)
  )
    return;
  return {
    material: material as MaterialName,
    roughness,
    metalness,
    emission,
    direction,
    intensity,
  };
}

function inRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}
