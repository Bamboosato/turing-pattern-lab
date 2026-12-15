import {
  createEyeInteractionState,
  createFaceInteractionState,
  getGazeFromFaceLandmarks,
  getHeadSignalFromMatrix,
  normalizeGazeDirection,
  STIMULUS_POSITIONS,
  updateEyeInteraction,
  updateFaceInteractionState,
  type GazeDirection,
  type EyeEvent,
} from '../simulation/faceInteraction';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const TASKS_VISION_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';

type EyeCallbacks = {
  onEyeEvent: (event: EyeEvent, position: { x: number; y: number }) => void;
  onEyeClosedChange: (closed: boolean) => void;
  setGaze: (gaze: GazeDirection) => void;
  setEyeLabel: (label: string) => void;
  onFailure: () => void;
};

export async function startEyeTracking(
  video: HTMLVideoElement,
  signal: AbortSignal,
  { onEyeEvent, onEyeClosedChange, setGaze, setEyeLabel, onFailure }: EyeCallbacks,
) {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  if (signal.aborted) return;
  const vision = await FilesetResolver.forVisionTasks(TASKS_VISION_WASM_URL);
  if (signal.aborted) return;
  const landmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  if (signal.aborted) {
    landmarker.close();
    return;
  }

  let eyeState = createEyeInteractionState();
  let faceState = createFaceInteractionState();
  let lastStimulusAt = 0;
  let lastTime = 0;
  let frame = requestAnimationFrame(loop);
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      landmarker.close();
    },
    { once: true },
  );

  function loop(time: number) {
    if (signal.aborted) return;
    try {
      if (video.readyState >= 2) detect(time);
      frame = requestAnimationFrame(loop);
    } catch {
      onFailure();
    }
  }

  function detect(time: number) {
    const result = landmarker.detectForVideo(video, time);
    const face = result.faceLandmarks?.[0];
    if (face) {
      const blend = result.faceBlendshapes?.[0]?.categories ?? [];
      const blink =
        blend
          .filter(
            (item) => item.categoryName === 'eyeBlinkLeft' || item.categoryName === 'eyeBlinkRight',
          )
          .reduce((sum, item) => sum + item.score, 0) /
          2 >
        0.55;
      const eyeLocalGaze = getGazeFromFaceLandmarks(face);
      const eyeSignal = eyeLocalGaze ? { x: 1 - eyeLocalGaze.x, y: eyeLocalGaze.y } : null;
      const headSignal = getHeadSignalFromMatrix(result.facialTransformationMatrixes?.[0]?.data);
      if (!blink) {
        faceState = updateFaceInteractionState(faceState, {
          timestampMs: time,
          isFaceDetected: true,
          eyeSignal,
          headSignal,
          isBlinking: false,
          areEyesClosed: false,
          stimulusCooldown: time - lastStimulusAt < 700,
        });
      }
      const gaze = faceState.attentionDirection;
      setGaze(gaze);
      const delta = lastTime ? time - lastTime : 16;
      const next = updateEyeInteraction(eyeState, blink, delta);
      eyeState = next.state;
      onEyeClosedChange(next.state.eyeState === 'closed');
      if (next.event !== 'none') {
        lastStimulusAt = time;
        onEyeEvent(next.event, STIMULUS_POSITIONS[normalizeGazeDirection(gaze)]);
      }
      setEyeLabel(
        next.state.eyeState === 'closed'
          ? `CLOSED (${Math.round(next.state.eyesClosedMs)}ms)`
          : next.event === 'longClose'
            ? 'LONG CLOSE'
            : next.event === 'blink'
              ? 'BLINK'
              : 'OPEN',
      );
    } else {
      faceState = updateFaceInteractionState(faceState, {
        timestampMs: time,
        isFaceDetected: false,
        eyeSignal: null,
        headSignal: null,
        isBlinking: false,
        areEyesClosed: false,
      });
      // 顔を見失ったら閉眼による一時停止を解除し、再検出を瞬きとみなさない。
      eyeState = createEyeInteractionState();
      onEyeClosedChange(false);
      setGaze('unknown');
      setEyeLabel('—');
    }
    lastTime = time;
  }
}
