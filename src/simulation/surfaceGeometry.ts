import { CapsuleGeometry, LatheGeometry, PlaneGeometry, SphereGeometry, TorusGeometry, TorusKnotGeometry, Vector2 } from 'three';
import { surfaceSegments, type SurfaceMode } from './surface';
import type { SimulationSize } from './size';

const CYLINDER_RADIUS = 0.62;
const HALF_HEIGHT = 0.72;
const RIM = 0.095;
const FLAT = CYLINDER_RADIUS - RIM;
const SIDE = HALF_HEIGHT - RIM;
const ARC = RIM * Math.PI / 2;
const HALF_PROFILE = FLAT + ARC + SIDE;
const CAPSULE_RADIUS = 0.46;
const CAPSULE_LENGTH = 1.04;

// 底面中心から側面を通って上面中心まで、継ぎ目のない1本の断面を回転させる。
function cylinder(u: number, v: number) {
  const profile: Vector2[] = [];
  for (let i = 0; i <= v; i++) {
    const y = 2 * i / v - 1;
    const distance = HALF_PROFILE * (1 - Math.abs(y));
    const sign = Math.sign(y);
    if (distance < FLAT) {
      profile.push(new Vector2(distance, sign * HALF_HEIGHT));
    } else if (distance < FLAT + ARC) {
      const angle = (distance - FLAT) / RIM;
      profile.push(new Vector2(FLAT + RIM * Math.sin(angle), sign * (SIDE + RIM * Math.cos(angle))));
    } else {
      profile.push(new Vector2(CYLINDER_RADIUS, y * HALF_PROFILE));
    }
  }
  // 球・カプセルと経度の起点をそろえる。
  return new LatheGeometry(profile, u).rotateY(-Math.PI / 2);
}

export function geometryFor(mode: SurfaceMode, size: SimulationSize) {
  const { u, v } = surfaceSegments(size);
  switch (mode) {
    case 'Cylinder':
      return { geometry: cylinder(u, v), meridian: HALF_PROFILE * 2 };
    case 'Capsule': {
      const meridian = Math.PI * CAPSULE_RADIUS + CAPSULE_LENGTH;
      const cap = Math.round(v * 0.5 * (1 - CAPSULE_LENGTH / meridian));
      return { geometry: new CapsuleGeometry(CAPSULE_RADIUS, CAPSULE_LENGTH, cap, u, v - cap * 2), meridian };
    }
    case 'Sphere':
      return { geometry: new SphereGeometry(0.9, u, v), meridian: 0.9 * Math.PI };
    case 'Torus Knot':
      return { geometry: new TorusKnotGeometry(0.56, 0.145, Math.max(160, u), v, 2, 3), meridian: 0 };
    case 'Torus':
      return { geometry: new TorusGeometry(0.68, 0.28, v, u), meridian: 0 };
    case 'Terrain':
      return { geometry: new PlaneGeometry(1.55, 1.55, u, v), meridian: 0 };
  }
}
