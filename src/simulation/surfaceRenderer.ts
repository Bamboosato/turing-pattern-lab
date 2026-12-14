import {
  Color, DataTexture, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry,
  RedFormat, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, TorusGeometry,
  Vector2, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PatternPalette } from './palette';
import type { SimulationState } from './types';
import {
  surfaceSegments, surfaceViewport, writeSurfaceField,
  type SurfaceMode, type SurfaceSettings,
} from './surface';
import { surfaceVertex, surfaceFragment } from './surfaceShaders';

function geometryFor(mode: SurfaceMode, state: SimulationState) {
  const { u, v } = surfaceSegments(state);
  if (mode === 'Sphere') return new SphereGeometry(0.9, u, v);
  if (mode === 'Torus') return new TorusGeometry(0.68, 0.28, v, u);
  return new PlaneGeometry(1.55, 1.55, u, v);
}

export function createSurfaceRenderer(canvas: HTMLCanvasElement, onFailure: () => void) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new Error('WebGL 2 unavailable');

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x101014);
  renderer.debug.onShaderError = () => { throw new Error('Surface shader compilation failed'); };
  canvas.addEventListener('webglcontextlost', onFailure);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(2.1, 3.8, 4.4);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.6;
  controls.maxZoom = 4;
  controls.saveState();

  function keyDown(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    switch (event.key) {
      case 'ArrowLeft': controls.rotateLeft(0.12); break;
      case 'ArrowRight': controls.rotateLeft(-0.12); break;
      case 'ArrowUp': controls.rotateUp(0.12); break;
      case 'ArrowDown': controls.rotateUp(-0.12); break;
      case '=':
      case '+': controls.dollyIn(0.9); break;
      case '-': controls.dollyOut(0.9); break;
      case 'Home': controls.reset(); break;
      default: return;
    }
    event.preventDefault();
  }
  canvas.addEventListener('keydown', keyDown);

  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const { width, height, halfWidth, halfHeight } =
      surfaceViewport(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    renderer.setSize(width, height, false);
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const uniforms = {
    field: { value: null as DataTexture | null },
    cell: { value: new Vector2() },
    relief: { value: 0 },
    ring: { value: false },
    sphere: { value: false },
    backgroundColor: { value: new Color() },
    materialColor: { value: new Color() },
  };
  const material = new ShaderMaterial({
    uniforms, vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
  });
  let mesh: Mesh | undefined;
  let currentMode: SurfaceMode | undefined;
  let previousTime = 0;
  let pixels = new Uint8Array(0);

  function draw(state: SimulationState, palette: PatternPalette, settings: SurfaceSettings, time: number) {
    const { mode, height, autoRotate } = settings;
    if (mode === '2D') return;
    const field = uniforms.field.value;
    if (currentMode !== mode || field?.image.width !== state.width || field.image.height !== state.height) {
      if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      field?.dispose();
      pixels = new Uint8Array(state.b.length);
      const texture = new DataTexture(pixels, state.width, state.height, RedFormat);
      texture.magFilter = texture.minFilter = LinearFilter;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      uniforms.field.value = texture;
      uniforms.cell.value.set(1 / state.width, 1 / state.height);
      uniforms.ring.value = mode === 'Torus';
      uniforms.sphere.value = mode === 'Sphere';
      mesh = new Mesh(geometryFor(mode, state), material);
      if (mode === 'Sphere') mesh.rotation.y = -Math.PI / 2;
      else mesh.rotation.x = -Math.PI / 2;
      scene.add(mesh);
      controls.maxPolarAngle = mode === 'Terrain' ? Math.PI * 0.485 : Math.PI;
      currentMode = mode;
    }

    writeSurfaceField(state.b, pixels);
    uniforms.field.value!.needsUpdate = true;
    uniforms.backgroundColor.value.set(palette.background);
    uniforms.materialColor.value.set(palette.material);
    uniforms.relief.value = (height / 100) * (mode === 'Sphere' ? 0.105 : 0.07);
    controls.autoRotate = autoRotate;
    controls.update(Math.min(0.1, (time - previousTime) / 1000));
    previousTime = time;
    renderer.render(scene, camera);
  }

  return {
    draw,
    reset: () => controls.reset(),
    capture() {
      // WebGLの描画バッファが消去される前に同じ視点で書き出す。
      renderer.render(scene, camera);
      return canvas.toDataURL('image/png');
    },
    dispose() {
      observer.disconnect();
      canvas.removeEventListener('keydown', keyDown);
      canvas.removeEventListener('webglcontextlost', onFailure);
      controls.dispose();
      mesh?.geometry.dispose();
      material.dispose();
      uniforms.field.value?.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}

export type SurfaceRenderer = ReturnType<typeof createSurfaceRenderer>;
