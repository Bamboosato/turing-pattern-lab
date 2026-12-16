import {
  Color, ShaderMaterial, WebGLRenderTarget, type OrthographicCamera, type Scene, type WebGLRenderer,
} from 'three';
import { injectActivator } from './brush';
import { getGestureBrushRadius } from './brushSize';
import { wrapsVertically, type SurfaceMode } from './surface';
import type { SimulationState } from './types';

type Point = { x: number; y: number };

// 表示と同じ頂点シェーダー・深度テストを使い、手前の面の計算座標を各16bitで返す。
// 背景の黒 (0, 0) と区別するため、座標は1から始める。
const pickFragment = `
varying vec2 fieldUv;
void main() {
  vec2 point = floor(fract(fieldUv) * 65535.0) + 1.0;
  gl_FragColor = vec4(floor(point / 256.0), mod(point, 256.0)) / 255.0;
}
`;

export function createSurfaceBrush(
  renderer: WebGLRenderer, scene: Scene, camera: OrthographicCamera, material: ShaderMaterial,
) {
  const pickColor = new Color();
  const canvas = renderer.domElement;
  const pick = new ShaderMaterial({
    vertexShader: material.vertexShader, uniforms: material.uniforms, fragmentShader: pickFragment,
  });
  const target = new WebGLRenderTarget(canvas.width, canvas.height);
  let needsProjection = false;
  let pixels = new Uint8Array(0);
  let pointer: number | null = null;
  let previous: Point | null = null;
  const samples: Point[] = [];

  function sample(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - canvas.clientLeft) * canvas.width / canvas.clientWidth;
    const y = (event.clientY - rect.top - canvas.clientTop) * canvas.height / canvas.clientHeight;
    if (!(x >= 0 && y >= 0 && x < canvas.width && y < canvas.height)) {
      previous = null;
      return;
    }
    const from = previous ?? { x, y };
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y)));
    // 画面上で補間し、リングの穴やUVの継ぎ目をまたぐ直線を引かない。
    for (let i = 1; i <= steps; i++) {
      samples.push({
        x: Math.floor(from.x + (x - from.x) * i / steps),
        y: canvas.height - 1 - Math.floor(from.y + (y - from.y) * i / steps),
      });
    }
    previous = { x, y };
  }

  function start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
    pointer = event.pointerId;
    needsProjection = true;
    canvas.setPointerCapture(pointer);
    sample(event);
  }

  function end(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    pointer = null;
    previous = null;
  }

  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', sample);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);

  // 描いた直後の隆起に次の点が隠れないよう、一筆の間は開始時の面を使う。
  function projectSurface() {
    const background = renderer.getClearColor(pickColor);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0);
    scene.overrideMaterial = pick;
    try {
      renderer.render(scene, camera);
      needsProjection = false;
    } finally {
      scene.overrideMaterial = null;
      renderer.setClearColor(background);
      renderer.setRenderTarget(null);
    }
  }

  function paint(state: SimulationState, mode: SurfaceMode, scale: number) {
    if (!samples.length) return;
    if (needsProjection) projectSurface();
    let left = canvas.width, bottom = canvas.height, right = 0, top = 0;
    for (const { x, y } of samples) {
      left = Math.min(left, x);
      bottom = Math.min(bottom, y);
      right = Math.max(right, x);
      top = Math.max(top, y);
    }
    const w = right - left + 1, h = top - bottom + 1;
    if (pixels.length < w * h * 4) pixels = new Uint8Array(w * h * 4);
    // 1フレームにつき入力範囲だけを一度読み戻す。
    renderer.readRenderTargetPixels(target, left, bottom, w, h, pixels);
    const radius = getGestureBrushRadius(state, scale);
    const options = { radius, strength: 0.58, wrapX: mode !== 'Terrain', wrapY: wrapsVertically(mode) };
    let last: Point | undefined;
    for (const sample of samples) {
      const index = 4 * ((sample.y - bottom) * w + sample.x - left);
      const u = pixels[index] * 256 + pixels[index + 2];
      const v = pixels[index + 1] * 256 + pixels[index + 3];
      if (!u || !v) {
        last = undefined;
        continue;
      }
      const x = (u - 0.5) / 65535 * state.width - 0.5;
      const y = (v - 0.5) / 65535 * state.height - 0.5;
      if (last && Math.hypot(x - last.x, y - last.y) < radius * 0.4) continue;
      injectActivator(state, x, y, options);
      last = { x, y };
    }
    samples.length = 0;
  }

  function dispose() {
    canvas.removeEventListener('pointerdown', start);
    canvas.removeEventListener('pointermove', sample);
    canvas.removeEventListener('pointerup', end);
    canvas.removeEventListener('pointercancel', end);
    canvas.removeEventListener('lostpointercapture', end);
    if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pick.dispose();
    target.dispose();
  }

  return { paint, dispose };
}
