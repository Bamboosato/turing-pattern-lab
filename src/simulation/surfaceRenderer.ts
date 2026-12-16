import {
  Color, DataTexture, LinearFilter, Mesh, OrthographicCamera,
  RedFormat, RepeatWrapping, Scene, ShaderMaterial,
  LinearMipmapLinearFilter, Vector2, VideoTexture, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PatternPalette } from './palette';
import type { SimulationState } from './types';
import {
  MAX_ZOOM, MIN_ZOOM, maxPolarAngle, surfaceViewport, writeSurfaceField,
  type SurfaceMode, type SurfaceSettings, type SurfaceCamera,
} from './surface';
import { surfaceVertex, surfaceFragment } from './surfaceShaders';
import { createSurfaceBrush } from './surfaceBrush';
import { MATERIALS } from './material';
import { geometryFor } from './surfaceGeometry';

export function createSurfaceRenderer(canvas: HTMLCanvasElement, onFailure: () => void) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new Error('WebGL 2 unavailable');

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x090d11);
  renderer.debug.onShaderError = () => { throw new Error('Surface shader compilation failed'); };
  canvas.addEventListener('webglcontextlost', onFailure);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(2.1, 3.8, 4.4);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = MIN_ZOOM;
  controls.maxZoom = MAX_ZOOM;
  controls.saveState();
  const initialOrientation = camera.quaternion.clone();

  function keyDown(event: KeyboardEvent) {
    if (!controls.enabled || event.altKey || event.metaKey || event.ctrlKey) return;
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

  let brush: ReturnType<typeof createSurfaceBrush> | undefined;

  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const { width, height, halfWidth, halfHeight } =
      surfaceViewport(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      brush?.dispose();
      brush = undefined;
      renderer.setSize(width, height, false);
    }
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
    knot: { value: false },
    meridian: { value: 0 },
    backgroundColor: { value: new Color() },
    materialColor: { value: new Color() },
    styleId: { value: 0 },
    rough: { value: 0 },
    metal: { value: 0 },
    emission: { value: 0 },
    direction: { value: 0 },
    strength: { value: 0 },
    reflectionMap: { value: null as VideoTexture | null },
    reflectionScale: { value: new Vector2() },
    reflectionStrength: { value: 0 },
    reflectionBlur: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms, vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
  });
  let mesh: Mesh | undefined;
  let currentMode: SurfaceMode | undefined;
  let currentState: SimulationState | undefined;
  let previousTime = 0;
  let pixels = new Uint8Array(0);

  function setReflection(video: HTMLVideoElement | null, strength = 0, blur = 0, mirror = true) {
    const map = uniforms.reflectionMap;
    if (map.value?.image !== video) {
      map.value?.dispose();
      map.value = null;
      if (video) {
        // ぼかしは映像フレームの縮小段階を補間し、描画パスを増やさない。
        const texture = new VideoTexture(video);
        texture.generateMipmaps = true;
        texture.minFilter = LinearMipmapLinearFilter;
        // play() 直後のフレームも、次の映像更新を待たずに描画する。
        texture.needsUpdate = true;
        map.value = texture;
      }
    }
    uniforms.reflectionStrength.value = video ? strength / 100 : 0;
    uniforms.reflectionBlur.value = blur / 100;
    if (video) {
      const aspect = video.videoWidth / video.videoHeight;
      uniforms.reflectionScale.value.set(
        (mirror ? -1 : 1) * Math.min(1, 1 / aspect), Math.min(1, aspect),
      );
    }
  }

  function draw(
    state: SimulationState, palette: PatternPalette,
    settings: SurfaceSettings & { drawing: boolean; scalePercent: number },
    time: number, restore: SurfaceCamera | null,
  ) {
    const { mode, height, autoRotate, drawing, scalePercent } = settings;
    if (mode === '2D') return;
    if (!drawing || currentMode !== mode || currentState !== state || restore) {
      brush?.dispose();
      brush = undefined;
    }
    currentState = state;
    const field = uniforms.field.value;
    const resized = field?.image.width !== state.width || field.image.height !== state.height;
    if (resized) {
      field?.dispose();
      pixels = new Uint8Array(state.b.length);
      const texture = new DataTexture(pixels, state.width, state.height, RedFormat);
      texture.magFilter = texture.minFilter = LinearFilter;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      uniforms.field.value = texture;
      uniforms.cell.value.set(1 / state.width, 1 / state.height);
    }
    if (currentMode !== mode || resized) {
      if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      const { geometry, meridian } = geometryFor(mode, state);
      uniforms.ring.value = mode === 'Torus';
      uniforms.knot.value = mode === 'Torus Knot';
      uniforms.meridian.value = meridian;
      mesh = new Mesh(geometry, material);
      if (mode === 'Torus Knot') {
        mesh.quaternion.copy(initialOrientation);
        mesh.rotateZ(Math.PI / 2);
      } else if (meridian > 0) {
        mesh.rotation.y = -Math.PI / 2;
        if (mode !== 'Sphere') mesh.rotation.x = -0.32;
      } else {
        mesh.rotation.x = -Math.PI / 2;
      }
      scene.add(mesh);
      controls.maxPolarAngle = maxPolarAngle(mode);
      currentMode = mode;
    }

    if (restore) {
      camera.position.setFromSphericalCoords(camera.position.length(), restore.polar, restore.azimuth);
      camera.zoom = restore.zoom;
      camera.updateProjectionMatrix();
    }
    controls.enabled = !drawing;
    controls.autoRotate = autoRotate && !drawing;
    controls.update(restore ? 0 : Math.min(0.1, (time - previousTime) / 1000));
    previousTime = time;

    // 前回画面に出した凹凸に描き込み、更新した濃度をこのフレームで表示する。
    if (drawing) {
      brush ??= createSurfaceBrush(renderer, scene, camera, material);
      brush.paint(state, mode, scalePercent);
    }
    writeSurfaceField(state.b, pixels);
    uniforms.field.value!.needsUpdate = true;
    uniforms.backgroundColor.value.set(palette.background);
    uniforms.materialColor.value.set(palette.material);
    const finish = settings.appearance;
    uniforms.styleId.value = MATERIALS.indexOf(finish.material);
    uniforms.rough.value = finish.roughness / 100;
    uniforms.metal.value = finish.metalness / 100;
    uniforms.emission.value = finish.emission / 100;
    uniforms.direction.value = finish.direction * Math.PI / 180;
    uniforms.strength.value = finish.intensity / 100;
    const relief = mode === 'Sphere' ? 0.105 : mode === 'Torus Knot' ? 0.045 : 0.07;
    uniforms.relief.value = (height / 100) * relief;
    renderer.render(scene, camera);
  }

  return {
    draw,
    setReflection,
    getCamera(): SurfaceCamera {
      return {
        // 自動回転で±πをまたぐフレームでも保存可能な範囲に収める。
        azimuth: Math.atan2(camera.position.x, camera.position.z),
        polar: controls.getPolarAngle(),
        zoom: camera.zoom,
      };
    },
    reset: () => controls.reset(),
    capture() {
      // PNGにはカメラ映像を含めない。保存失敗時も画面の設定を戻す。
      const reflection = uniforms.reflectionStrength;
      const previous = reflection.value;
      try {
        reflection.value = 0;
        renderer.render(scene, camera);
        return canvas.toDataURL('image/png');
      } finally {
        reflection.value = previous;
        if (previous > 0) renderer.render(scene, camera);
      }
    },
    dispose() {
      setReflection(null);
      brush?.dispose();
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
