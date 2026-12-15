import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Logo } from './components/Icons';
import { Slider } from './components/Slider';
import { SimulationCanvas } from './components/SimulationCanvas';
import { SurfaceControls, SurfaceTools } from './components/SurfaceControls';
import { useSurface } from './components/useSurface';
import { CameraPanel } from './components/CameraPanel';
import type { EyeEvent } from './simulation/faceInteraction';
import { patternPresets, defaultPreset } from './presets/presets';
import {
  createUserPreset,
  getDefaultUserPresetName,
  loadUserPresets,
  saveUserPresets,
  type UserPreset,
} from './presets/userPresets';
import { FEED_RANGE, KILL_RANGE, generateRandomParams, withFeedKill } from './simulation/random';
import {
  AUDIO_NOISE_SENSITIVITY_RANGE,
  createAudioNoiseSample,
  type AudioNoiseSample,
} from './simulation/audioNoise';
import {
  getFullscreenSimulationSize,
  getScaledSimulationSize,
  NORMAL_SIMULATION_SIZE,
  SIMULATION_SCALE_RANGE,
  type SimulationSize,
} from './simulation/size';
import { MOTION_SENSITIVITY_RANGE, type MotionShakeSample } from './simulation/motionShake';
import {
  DEFAULT_PATTERN_PALETTE,
  isDefaultPatternPalette,
  normalizeHexColor,
  type PatternPalette,
} from './simulation/palette';
import { SEED_MODE_OPTIONS, isSeedMode } from './simulation/seedModes';
import type { ReactionDiffusionParams, SeedMode } from './simulation/types';

const APP_CANVAS_VIEW_QUERY = '(max-width: 820px), (pointer: coarse)';
const FINE_TUNE_STEP = 0.0001;

type MotionShakeStatus = 'unavailable' | 'idle' | 'active' | 'denied';
type AudioNoiseStatus = 'unavailable' | 'ready' | 'active' | 'stopped' | 'blocked';

type DeviceMotionEventWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<PermissionState>;
};

type AudioContextConstructor = typeof AudioContext;
type WindowWithWebkitAudioContext = Window &
  typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor;
  };

type AudioNoiseSession = {
  audioContext: AudioContext;
  analyser: AnalyserNode;
  source: MediaStreamAudioSourceNode;
  stream: MediaStream;
  frequencyData: Uint8Array<ArrayBuffer>;
  animationFrame: number;
};

const MOTION_SHAKE_STATUS_LABEL: Record<MotionShakeStatus, string> = {
  unavailable: 'Unavailable',
  idle: 'Off',
  active: 'On',
  denied: 'Blocked',
};

const AUDIO_NOISE_STATUS_LABEL: Record<AudioNoiseStatus, string> = {
  unavailable: 'Unavailable',
  ready: 'Ready',
  active: 'Active',
  stopped: 'Stopped',
  blocked: 'Blocked',
};

function shouldUseAppCanvasView() {
  return window.matchMedia(APP_CANVAS_VIEW_QUERY).matches;
}

function getPresentationViewportSize(canvas: HTMLCanvasElement | null): SimulationSize {
  const rect = canvas?.getBoundingClientRect();

  if (rect && rect.width > 0 && rect.height > 0) {
    return {
      width: rect.width,
      height: rect.height,
    };
  }

  const visualViewport = window.visualViewport;

  return {
    width: visualViewport?.width ?? window.innerWidth,
    height: visualViewport?.height ?? window.innerHeight,
  };
}

function getDeviceMotionEventConstructor() {
  if (typeof window.DeviceMotionEvent === 'undefined') {
    return null;
  }

  return window.DeviceMotionEvent as DeviceMotionEventWithPermission;
}

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window.AudioContext !== 'undefined') {
    return window.AudioContext;
  }

  const webkitAudioContext = (window as WindowWithWebkitAudioContext).webkitAudioContext;

  return typeof webkitAudioContext === 'undefined' ? null : webkitAudioContext;
}

function supportsAudioNoise() {
  return (
    getAudioContextConstructor() !== null &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

function getMotionEventSample(event: DeviceMotionEvent): MotionShakeSample | null {
  const acceleration = event.acceleration;
  const accelerationIncludingGravity = event.accelerationIncludingGravity;
  const rotationRate = event.rotationRate;
  const x =
    acceleration?.x ??
    accelerationIncludingGravity?.x ??
    (typeof rotationRate?.gamma === 'number' ? rotationRate.gamma / 45 : undefined);
  const y =
    acceleration?.y ??
    accelerationIncludingGravity?.y ??
    (typeof rotationRate?.beta === 'number' ? rotationRate.beta / 45 : undefined);

  if (x === null && y === null) {
    return null;
  }

  if (typeof x === 'undefined' && typeof y === 'undefined') {
    return null;
  }

  return { x, y };
}

const sections = ['Pattern', 'Surface', 'Sensors'] as const;
type Section = (typeof sections)[number];

function App() {
  const [section, setSection] = useState<Section>('Pattern');
  const panel = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);
  const [motionStarting, setMotionStarting] = useState(false);
  const [audioStarting, setAudioStarting] = useState(false);
  const sensorGeneration = useRef(0);
  function showSection(next: Section) {
    setSection(next);
    if (panel.current) panel.current.scrollTop = 0;
  }
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasStageRef = useRef<HTMLDivElement | null>(null);
  const motionSampleRef = useRef<MotionShakeSample | null>(null);
  const audioSampleRef = useRef<AudioNoiseSample | null>(null);
  const audioSessionRef = useRef<AudioNoiseSession | null>(null);
  const eyeClosedRef = useRef(false);
  const stimulusRef = useRef<{ x: number; y: number; strength: number } | null>(null);

  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(defaultPreset.id);
  const [userPresets, setUserPresets] = useState<UserPreset[]>(() => loadUserPresets());
  const [params, setParams] = useState<ReactionDiffusionParams>(defaultPreset.params);
  const [seedMode, setSeedMode] = useState<SeedMode>(defaultPreset.seedMode);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCanvasView, setIsCanvasView] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [baseSimulationSize, setBaseSimulationSize] =
    useState<SimulationSize>(NORMAL_SIMULATION_SIZE);
  const [scalePercent, setScalePercent] = useState(100);
  const surface = useSurface(scalePercent);
  const [patternPalette, setPatternPalette] = useState<PatternPalette>(DEFAULT_PATTERN_PALETTE);
  const [resetKey, setResetKey] = useState(0);
  const [motionShakeStatus, setMotionShakeStatus] = useState<MotionShakeStatus>('unavailable');
  const [isMotionControlVisible, setIsMotionControlVisible] = useState(false);
  const [motionSensitivityPercent, setMotionSensitivityPercent] = useState(100);
  const [audioNoiseStatus, setAudioNoiseStatus] = useState<AudioNoiseStatus>('unavailable');
  const [isAudioControlVisible, setIsAudioControlVisible] = useState(false);
  const [audioSensitivityPercent, setAudioSensitivityPercent] = useState(100);

  const selectablePresets = useMemo(() => [...patternPresets, ...userPresets], [userPresets]);

  const selectedPreset = useMemo(
    () => selectablePresets.find((preset) => preset.id === selectedPresetId),
    [selectablePresets, selectedPresetId],
  );

  const selectedUserPreset = useMemo(
    () => userPresets.find((preset) => preset.id === selectedPresetId),
    [selectedPresetId, userPresets],
  );
  const savedView = selectedUserPreset?.view;

  const simulationSize = useMemo(
    () => getScaledSimulationSize(baseSimulationSize, scalePercent),
    [baseSimulationSize, scalePercent],
  );

  const stopAudioSession = useCallback(() => {
    const session = audioSessionRef.current;

    if (!session) {
      audioSampleRef.current = null;
      return;
    }

    window.cancelAnimationFrame(session.animationFrame);
    session.source.disconnect();
    session.analyser.disconnect();
    session.stream.getTracks().forEach((track) => track.stop());
    void session.audioContext.close().catch(() => {
      // The browser may already have closed the context during page lifecycle changes.
    });
    audioSessionRef.current = null;
    audioSampleRef.current = null;
  }, []);

  const stopAudioNoise = useCallback(
    (nextStatus: AudioNoiseStatus = 'stopped') => {
      stopAudioSession();
      setAudioNoiseStatus(nextStatus);
    },
    [stopAudioSession],
  );

  const startAudioNoiseSampling = useCallback((session: AudioNoiseSession) => {
    const sampleRate = session.audioContext.sampleRate;
    const fftSize = session.analyser.fftSize;

    const readSample = () => {
      if (audioSessionRef.current !== session) {
        return;
      }

      session.analyser.getByteFrequencyData(session.frequencyData);
      audioSampleRef.current = createAudioNoiseSample(session.frequencyData, sampleRate, fftSize);
      session.animationFrame = window.requestAnimationFrame(readSample);
    };

    readSample();
  }, []);

  useEffect(() => {
    const syncFullscreenState = () => {
      const canvas = canvasRef.current;
      const canvasStage = canvasStageRef.current;
      const canvasStageIsFullscreen = Boolean(
        canvasStage && document.fullscreenElement === canvasStage,
      );
      const shouldUseViewportSize = canvasStageIsFullscreen || isCanvasView;
      const viewportSize = shouldUseViewportSize
        ? getPresentationViewportSize(canvas)
        : NORMAL_SIMULATION_SIZE;
      const nextBaseSimulationSize = shouldUseViewportSize
        ? getFullscreenSimulationSize(viewportSize.width, viewportSize.height)
        : NORMAL_SIMULATION_SIZE;

      setIsFullscreen(canvasStageIsFullscreen);
      setCanFullscreen(Boolean(canvas));
      setBaseSimulationSize((current) =>
        current.width === nextBaseSimulationSize.width &&
        current.height === nextBaseSimulationSize.height
          ? current
          : nextBaseSimulationSize,
      );
    };

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncFullscreenState);

    if (canvasRef.current) {
      resizeObserver?.observe(canvasRef.current);
    }

    syncFullscreenState();
    const animationFrame = window.requestAnimationFrame(syncFullscreenState);

    document.addEventListener('fullscreenchange', syncFullscreenState);
    window.addEventListener('resize', syncFullscreenState);
    window.visualViewport?.addEventListener('resize', syncFullscreenState);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      window.removeEventListener('resize', syncFullscreenState);
      window.visualViewport?.removeEventListener('resize', syncFullscreenState);
    };
  }, [isCanvasView]);

  useEffect(() => {
    if (!isCanvasView) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCanvasView(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCanvasView]);

  useEffect(() => {
    saveUserPresets(userPresets);
  }, [userPresets]);

  useEffect(() => {
    const motionMedia = window.matchMedia(APP_CANVAS_VIEW_QUERY);

    const syncMotionAvailability = () => {
      const isVisible = motionMedia.matches;
      const supportsMotion = getDeviceMotionEventConstructor() !== null;

      setIsMotionControlVisible(isVisible);
      setMotionShakeStatus((current) => {
        if (!isVisible || !supportsMotion) {
          return 'unavailable';
        }

        if (current === 'active' || current === 'denied') {
          return current;
        }

        return 'idle';
      });
    };

    syncMotionAvailability();

    if (typeof motionMedia.addEventListener === 'function') {
      motionMedia.addEventListener('change', syncMotionAvailability);

      return () => {
        motionMedia.removeEventListener('change', syncMotionAvailability);
      };
    }

    motionMedia.addListener(syncMotionAvailability);

    return () => {
      motionMedia.removeListener(syncMotionAvailability);
    };
  }, []);

  useEffect(() => {
    const audioMedia = window.matchMedia(APP_CANVAS_VIEW_QUERY);

    const syncAudioAvailability = () => {
      const isVisible = audioMedia.matches;
      const supportsAudio = supportsAudioNoise();

      setIsAudioControlVisible(isVisible);

      if (!isVisible || !supportsAudio) {
        stopAudioSession();
        setAudioNoiseStatus('unavailable');
        return;
      }

      setAudioNoiseStatus((current) => {
        if (current === 'active' || current === 'blocked' || current === 'stopped') {
          return current;
        }

        return 'ready';
      });
    };

    syncAudioAvailability();

    if (typeof audioMedia.addEventListener === 'function') {
      audioMedia.addEventListener('change', syncAudioAvailability);

      return () => {
        audioMedia.removeEventListener('change', syncAudioAvailability);
      };
    }

    audioMedia.addListener(syncAudioAvailability);

    return () => {
      audioMedia.removeListener(syncAudioAvailability);
    };
  }, [stopAudioSession]);

  useEffect(() => {
    const stopForBackground = () => {
      if (audioSessionRef.current) {
        stopAudioNoise('stopped');
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopForBackground();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', stopForBackground);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', stopForBackground);
    };
  }, [stopAudioNoise]);

  useEffect(() => {
    return () => {
      sensorGeneration.current++;
      stopAudioSession();
    };
  }, [stopAudioSession]);

  useEffect(() => {
    if (motionShakeStatus !== 'active') {
      motionSampleRef.current = null;
      return;
    }

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      const sample = getMotionEventSample(event);

      if (sample) {
        motionSampleRef.current = sample;
      }
    };

    window.addEventListener('devicemotion', handleDeviceMotion, { passive: true });

    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
      motionSampleRef.current = null;
    };
  }, [motionShakeStatus]);

  const resetSimulation = (nextParams: ReactionDiffusionParams, nextSeedMode: SeedMode) => {
    setParams(nextParams);
    setSeedMode(nextSeedMode);
    setResetKey((current) => current + 1);
  };

  const handlePresetChange = (presetId: string) => {
    const preset = selectablePresets.find((candidate) => candidate.id === presetId);

    if (!preset) {
      setSelectedPresetId(null);
      return;
    }

    setSelectedPresetId(preset.id);
    resetSimulation(preset.params, preset.seedMode);

    const savedUserPreset = userPresets.find((userPreset) => userPreset.id === preset.id);
    const savedPalette = savedUserPreset?.palette;
    if (savedUserPreset?.view) surface.restoreView(savedUserPreset.view);

    if (savedPalette) {
      setPatternPalette(savedPalette);
    }

    if (typeof savedUserPreset?.scalePercent === 'number') {
      setScalePercent(savedUserPreset.scalePercent);
    }
  };

  const handleSeedModeChange = (value: string) => {
    if (!isSeedMode(value)) {
      return;
    }

    setSelectedPresetId(null);
    resetSimulation(params, value);
  };

  const handleFeedChange = (feed: number) => {
    setParams((current) => withFeedKill(current, feed, current.kill));
    setSelectedPresetId(null);
  };

  const handleKillChange = (kill: number) => {
    setParams((current) => withFeedKill(current, current.feed, kill));
    setSelectedPresetId(null);
  };

  const handleScaleChange = (scale: number) => {
    setScalePercent(scale);
  };

  const handlePaletteChange = (key: keyof PatternPalette, color: string) => {
    const normalizedColor = normalizeHexColor(color);

    if (!normalizedColor) {
      return;
    }

    setPatternPalette((current) => ({
      ...current,
      [key]: normalizedColor,
    }));
  };

  const handlePaletteReset = () => {
    setPatternPalette(DEFAULT_PATTERN_PALETTE);
  };

  const handleMotionShakeToggle = async () => {
    if (motionShakeStatus === 'active') {
      setMotionShakeStatus('idle');
      return;
    }

    if (!isMotionControlVisible) {
      return;
    }

    const deviceMotionEvent = getDeviceMotionEventConstructor();

    if (!deviceMotionEvent) {
      setMotionShakeStatus('unavailable');
      return;
    }

    if (typeof deviceMotionEvent.requestPermission === 'function') {
      const generation = sensorGeneration.current;
      setMotionStarting(true);
      try {
        const permission = await deviceMotionEvent.requestPermission();
        if (generation !== sensorGeneration.current) return;
        if (!shouldUseAppCanvasView()) {
          setMotionShakeStatus('unavailable');
          return;
        }

        if (permission !== 'granted') {
          setMotionShakeStatus('denied');
          return;
        }
      } catch {
        if (generation === sensorGeneration.current) setMotionShakeStatus('denied');
        return;
      } finally {
        if (generation === sensorGeneration.current) setMotionStarting(false);
      }
    }

    setMotionShakeStatus('active');
  };

  const handleAudioNoiseToggle = async () => {
    if (audioNoiseStatus === 'active') {
      stopAudioNoise('stopped');
      return;
    }

    if (audioStarting) {
      return;
    }

    if (!isAudioControlVisible) {
      return;
    }

    const AudioContextConstructor = getAudioContextConstructor();

    if (!AudioContextConstructor || !navigator.mediaDevices?.getUserMedia) {
      setAudioNoiseStatus('unavailable');
      return;
    }

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;

    const generation = sensorGeneration.current;
    const cancelled = () => generation !== sensorGeneration.current || !shouldUseAppCanvasView();
    try {
      setAudioStarting(true);
      stopAudioSession();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      audioContext = new AudioContextConstructor();
      const analyser = audioContext.createAnalyser();
      const source = audioContext.createMediaStreamSource(stream);

      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      if (document.hidden || cancelled()) {
        source.disconnect();
        analyser.disconnect();
        stream.getTracks().forEach((track) => track.stop());
        void audioContext.close();
        if (!cancelled()) setAudioNoiseStatus('stopped');
        return;
      }

      const session: AudioNoiseSession = {
        audioContext,
        analyser,
        source,
        stream,
        frequencyData: new Uint8Array(analyser.frequencyBinCount),
        animationFrame: 0,
      };

      audioSessionRef.current = session;
      startAudioNoiseSampling(session);
      setAudioNoiseStatus('active');
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      void audioContext?.close().catch(() => {
        // Ignore cleanup failures after a denied or interrupted permission request.
      });
      if (cancelled()) return;
      audioSampleRef.current = null;
      audioSessionRef.current = null;
      setAudioNoiseStatus('blocked');
    } finally {
      if (generation === sensorGeneration.current) setAudioStarting(false);
    }
  };

  const handleRandomize = () => {
    const randomPattern = generateRandomParams();
    setSelectedPresetId(null);
    resetSimulation(randomPattern.params, randomPattern.seedMode);
  };

  const handleRestart = () => {
    resetSimulation(params, seedMode);
  };

  const defaultName = selectedPreset
    ? (selectedPreset.name + ' Custom').slice(0, 40)
    : getDefaultUserPresetName(userPresets.length);

  const handleSavePreset = () => {
    if (!dialog.current || !nameInput.current) return;
    nameInput.current.value = defaultName;
    dialog.current.showModal();
    nameInput.current.select();
  };

  function savePreset() {
    const view = surface.saveView();
    const name = nameInput.current?.value.trim() || defaultName;
    if (!view) return;
    dialog.current?.close();
    const userPreset = createUserPreset({
      view,
      name,
      params,
      seedMode,
      palette: patternPalette,
      scalePercent,
    });

    setUserPresets((current) => [...current, userPreset]);
    setSelectedPresetId(userPreset.id);
  }

  const handleDeletePreset = () => {
    if (!selectedUserPreset) {
      return;
    }

    const shouldDelete = window.confirm(`Delete "${selectedUserPreset.name}"?`);

    if (!shouldDelete) {
      return;
    }

    setUserPresets((current) => current.filter((preset) => preset.id !== selectedUserPreset.id));
    setSelectedPresetId(null);
  };

  const handleSavePng = () => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const link = document.createElement('a');
    link.href = surface.renderer.current?.capture() ?? canvas.toDataURL('image/png');
    link.download = 'turing-pattern.png';
    link.click();
  };

  const handleExitPresentationView = async () => {
    const canvasStage = canvasStageRef.current;

    if (document.fullscreenElement === canvasStage && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
    }

    setIsCanvasView(false);
  };

  const handleFullscreen = async () => {
    const canvas = canvasRef.current;
    const canvasStage = canvasStageRef.current;

    if (!canvas || !canvasStage) {
      return;
    }

    if (document.fullscreenElement === canvasStage || isCanvasView) {
      await handleExitPresentationView();
      return;
    }

    if (!canvasStage.requestFullscreen) {
      setIsCanvasView(true);
      return;
    }

    try {
      await canvasStage.requestFullscreen();
    } catch {
      setIsCanvasView(true);
    }
  };

  const isPresentationView = isFullscreen || isCanvasView;
  const isMotionShakeActive = motionShakeStatus === 'active';
  const isAudioNoiseActive = audioNoiseStatus === 'active';
  const isDefaultPalette = isDefaultPatternPalette(patternPalette);

  const playing = isPaused ? 'Resume' : 'Pause';
  const count =
    Number(isMotionShakeActive || motionStarting) +
    Number(isAudioNoiseActive || audioStarting) +
    Number(cameraEnabled);
  const { active, settings, status } = surface;
  function stopAll() {
    sensorGeneration.current++;
    setMotionStarting(false);
    setAudioStarting(false);
    if (isMotionShakeActive || motionStarting) setMotionShakeStatus('idle');
    if (isAudioNoiseActive || audioStarting) stopAudioNoise();
    setCameraKey((key) => key + 1);
    setCameraEnabled(false);
  }

  return (
    <>
      <header hidden={isPresentationView}>
        <div className="brand">
          <Logo />
          <h1>Turing Pattern Lab</h1>
        </div>
        <div className="actions">
          <button
            aria-label="Save preset"
            title="Save preset"
            disabled={status === 'loading'}
            onClick={handleSavePreset}
          >
            <Icon name="Save" />
            <span>Save preset</span>
          </button>
          <button
            aria-label="Save PNG"
            className="primary"
            onClick={handleSavePng}
            disabled={status === 'loading'}
          >
            <Icon name="PNG" />
            <span>Save </span>PNG
          </button>
        </div>
      </header>
      <main className={isPresentationView ? 'expanded' : ''}>
        <div ref={canvasStageRef} className="viewer" role="region" aria-label="Pattern viewer">
          <div className="views">
            <div className="seg" role="group" aria-label="Pattern view">
              {(['2D', 'Terrain', 'Torus', 'Sphere'] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={settings.mode === mode}
                  onClick={() => {
                    if (!active && mode !== '2D' && section !== 'Sensors') showSection('Surface');
                    surface.select(mode);
                  }}
                >
                  <Icon name={mode} />
                  {mode}
                </button>
              ))}
            </div>
            <button
              className="square"
              disabled={!canFullscreen}
              title={isPresentationView ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={isPresentationView ? 'Exit fullscreen' : 'Fullscreen'}
              onClick={handleFullscreen}
            >
              <Icon name={isPresentationView ? 'Exit' : 'Expand'} />
            </button>
          </div>
          <div className="stage">
            <div className={'frame ' + (active ? 'three' : 'flat')}>
              <SimulationCanvas
                canvasRef={canvasRef}
                drawSurface={surface.draw}
                surfaceVisible={surface.status === 'ready'}
                params={params}
                isPaused={isPaused}
                resetKey={resetKey}
                scalePercent={scalePercent}
                seedMode={seedMode}
                simulationSize={simulationSize}
                eyeClosedRef={eyeClosedRef}
                stimulusRef={stimulusRef}
                isAudioNoiseActive={isAudioNoiseActive}
                audioSampleRef={audioSampleRef}
                audioSensitivityPercent={audioSensitivityPercent}
                isMotionShakeActive={isMotionShakeActive}
                motionSampleRef={motionSampleRef}
                motionSensitivityPercent={motionSensitivityPercent}
                palette={patternPalette}
              />
              {surface.active && (
                <canvas
                  ref={surface.canvasRef}
                  className={`simulation-canvas surface-canvas${surface.drawing ? ' drawing' : ''}`}
                  aria-label={
                    surface.settings.mode +
                    (surface.drawing
                      ? ' view. Tap or drag to draw on the surface.'
                      : ' view. Arrow keys rotate, plus and minus zoom, Home resets.')
                  }
                  tabIndex={0}
                  style={{ visibility: surface.status === 'ready' ? 'visible' : 'hidden' }}
                />
              )}
            </div>
            <div className="readout">
              <i className={isPaused ? 'paused' : ''} />
              <span>{selectedPreset?.name || 'Custom'}</span>
              <b>/</b>
              {active ? settings.appearance.material : '2D'}
            </div>
            <div className="size">
              {simulationSize.width} × {simulationSize.height}
            </div>
            {status === 'loading' ? (
              <span className="warn" role="status">Loading 3D…</span>
            ) : (
              active && (
                <div className="hint">
                  {surface.drawing
                    ? 'Drag on the surface to draw · Rotation paused'
                    : 'Drag to rotate · Pinch or scroll to zoom'}
                </div>
              )
            )}
          </div>
          <div className="tools">
            <button className="primary play" onClick={() => setIsPaused((value) => !value)}>
              <Icon name={playing} />
              {playing}
            </button>
            {active ? (
              <SurfaceTools surface={surface} />
            ) : status === 'failed' ? (
              <span role="status">3D unavailable. Back in 2D. Check WebGL 2 or reload to retry.</span>
            ) : (
              <span>Tap or drag to draw on the pattern</span>
            )}
          </div>
          {isPresentationView && count > 0 && (
            <button className="stop-sensors" onClick={stopAll}>
              Stop sensors ({count})
            </button>
          )}
        </div>
        <aside hidden={isPresentationView}>
          <nav aria-label="Settings">
            {sections.map((t) => (
              <button key={t} aria-pressed={section === t} onClick={() => showSection(t)}>
                <Icon name={t} />
                {t}
                {t === 'Sensors' && count > 0 && (
                  <sup aria-label={count + ' enabled or starting'}>{count}</sup>
                )}
              </button>
            ))}
          </nav>
          <div className="panel" ref={panel}>
            <section hidden={section !== 'Pattern'}>
              <h2>Preset</h2>
              <select
                value={selectedPresetId ?? ''}
                onChange={(event) => handlePresetChange(event.target.value)}
                aria-label="Pattern preset"
              >
                <option value="" disabled hidden>
                  Current settings
                </option>
                <optgroup label="Built-in">
                  {patternPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </optgroup>
                {userPresets.length > 0 && (
                  <optgroup label="Saved">
                    {userPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}
                        {preset.view ? ' · ' + preset.view.mode : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {selectedUserPreset ? (
                <div className="between">
                  {savedView && (
                    <button className="link" onClick={() => surface.restoreView(savedView)}>
                      Restore view
                    </button>
                  )}
                  <button className="link danger" onClick={handleDeletePreset}>
                    Delete preset
                  </button>
                </div>
              ) : (
                <p>{selectedPreset?.description || 'Custom reaction settings.'}</p>
              )}
              <div className="pair">
                <button onClick={handleRandomize}>
                  <Icon name="Random" />
                  Random
                </button>
                <button onClick={handleRestart}>
                  <Icon name="Reset" />
                  Restart
                </button>
              </div>
              <hr />
              <h2>Reaction</h2>
              <Slider
                fine
                label="Feed"
                value={params.feed}
                {...FEED_RANGE}
                step={FINE_TUNE_STEP}
                unit=""
                onChange={handleFeedChange}
              />
              <Slider
                fine
                label="Kill"
                value={params.kill}
                {...KILL_RANGE}
                step={FINE_TUNE_STEP}
                unit=""
                onChange={handleKillChange}
              />
              <hr />
              <h2>Initial conditions</h2>
              <p>Changing the seed or scale restarts the pattern.</p>
              <label className="between">
                Seed
                <select
                  aria-label="Seed"
                  value={seedMode}
                  onChange={(event) => handleSeedModeChange(event.target.value)}
                >
                  {SEED_MODE_OPTIONS.map((o) => (
                    <option value={o.value} key={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <Slider
                label="Scale"
                {...SIMULATION_SCALE_RANGE}
                value={scalePercent}
                onChange={handleScaleChange}
              />
              <hr />
              <details>
                <summary>How patterns form</summary>
                <p>
                  A Turing pattern can emerge when nearby reactions amplify small differences while
                  diffusion spreads them through space. The Gray-Scott model used here simulates two
                  chemicals, A and B, competing across a grid. Changing Feed and Kill shifts the
                  balance, so the same rules can become spots, stripes, branching forms, or
                  maze-like paths. In 3D, the concentration of B determines both color and surface
                  height.
                </p>
              </details>
              <footer aria-label="Application version">© 2026 Bamboosato v1.0.0</footer>
            </section>
            <section hidden={section !== 'Surface'}>
              <SurfaceControls
                surface={surface}
                palette={patternPalette}
                onColor={handlePaletteChange}
                resetColors={handlePaletteReset}
                isDefaultPalette={isDefaultPalette}
              />
            </section>
            <section hidden={section !== 'Sensors'}>
              {/* 2Dと3Dをまたぐときだけカメラを破棄し、3D同士では映像を維持する。 */}
              <CameraPanel
                key={cameraKey + (active ? '-3D' : '-2D')}
                onStopAll={count > 0 ? stopAll : undefined}
                is3D={active}
                ready={!active || status === 'ready'}
                renderer={surface.renderer}
                onEnabled={(enabled) => {
                  setCameraEnabled(enabled);
                  if (!enabled) stimulusRef.current = null;
                }}
                onEyeClosedChange={(closed) => {
                  eyeClosedRef.current = closed;
                }}
                onEyeEvent={(event: EyeEvent, position) => {
                  stimulusRef.current = {
                    ...position,
                    strength: event === 'longClose' ? 0.95 : 0.58,
                  };
                }}
              />
              <p className="sensor-note">
                Inputs stay on across tabs. Switching between 2D and 3D turns the camera off.
                Video and audio are processed on this device.
              </p>
              {isMotionControlVisible && (
                <div className="motion-control" aria-label="Phone motion pattern disturbance">
                  <span className="motion-control__label">
                    Phone motion{' '}
                    <strong aria-live="polite">
                      {motionStarting ? 'Starting…' : MOTION_SHAKE_STATUS_LABEL[motionShakeStatus]}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleMotionShakeToggle}
                    disabled={motionStarting || motionShakeStatus === 'unavailable'}
                    aria-pressed={isMotionShakeActive}
                    aria-label={
                      isMotionShakeActive
                        ? 'Disable phone motion pattern disturbance'
                        : 'Enable phone motion pattern disturbance'
                    }
                  >
                    {isMotionShakeActive ? 'Stop Shake' : 'Enable Shake'}
                  </button>
                  <Slider
                    label="Phone motion sensitivity"
                    value={motionSensitivityPercent}
                    {...MOTION_SENSITIVITY_RANGE}
                    onChange={setMotionSensitivityPercent}
                  />
                </div>
              )}

              {isAudioControlVisible && (
                <div className="motion-control" aria-label="Audio noise pattern disturbance">
                  <span className="motion-control__label">
                    Audio noise{' '}
                    <strong aria-live="polite">
                      {audioStarting ? 'Starting…' : AUDIO_NOISE_STATUS_LABEL[audioNoiseStatus]}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleAudioNoiseToggle}
                    disabled={audioStarting || audioNoiseStatus === 'unavailable'}
                    aria-pressed={isAudioNoiseActive}
                    aria-label={
                      isAudioNoiseActive
                        ? 'Disable audio noise pattern disturbance'
                        : 'Enable audio noise pattern disturbance'
                    }
                  >
                    {isAudioNoiseActive ? 'Stop Audio' : 'Enable Audio'}
                  </button>
                  <Slider
                    label="Audio noise sensitivity"
                    value={audioSensitivityPercent}
                    {...AUDIO_NOISE_SENSITIVITY_RANGE}
                    onChange={setAudioSensitivityPercent}
                  />
                </div>
              )}
            </section>
          </div>
        </aside>
      </main>
      <dialog ref={dialog} aria-labelledby="save-title">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            savePreset();
          }}
        >
          <h2 id="save-title">Save preset</h2>
          <p>Save settings and view in this browser. Use Save PNG to keep the current image.</p>
          <input
            aria-label="Preset name"
            ref={nameInput}
            placeholder={defaultName}
            maxLength={40}
          />
          <div className="pair">
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="primary">Save</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
export default App;
