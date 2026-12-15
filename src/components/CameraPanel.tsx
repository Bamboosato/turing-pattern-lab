import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { EyeEvent, GazeDirection } from '../simulation/faceInteraction';
import type { SurfaceRenderer } from '../simulation/surfaceRenderer';
import { startEyeTracking } from './eyeTracker';
import { Slider } from './Slider';

type CameraProps = {
  is3D: boolean;
  ready: boolean;
  renderer: RefObject<SurfaceRenderer | null>;
  onStopAll?: () => void;
  onEnabled: (enabled: boolean) => void;
  onEyeClosedChange: (closed: boolean) => void;
  onEyeEvent: (event: EyeEvent, position: { x: number; y: number }) => void;
};

export function CameraPanel({
  is3D,
  ready,
  renderer,
  onEnabled,
  onEyeClosedChange,
  onEyeEvent,
  onStopAll,
}: CameraProps) {
  const [status, setStatus] = useState<'off' | 'starting' | 'active'>('off');
  const [error, setError] = useState('');
  const [front, setFront] = useState(true);
  const [strength, setStrength] = useState(70);
  const [blur, setBlur] = useState(20);
  const [gaze, setGaze] = useState<GazeDirection>('unknown');
  const [eyeLabel, setEyeLabel] = useState('—');
  const session = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const enabled = status !== 'off';
  const available = Boolean(navigator.mediaDevices?.getUserMedia);

  function stop(message = '') {
    session.current?.abort();
    session.current = null;
    onEnabled(false);
    onEyeClosedChange(false);
    setStatus('off');
    setError(message);
    setGaze('unknown');
    setEyeLabel('—');
  }

  useLayoutEffect(() => {
    const hide = () => {
      if (session.current) stop();
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', hide);
      hide();
    };
  }, []);

  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!is3D || !video || status !== 'active') return;
    const update = () => {
      if (video.videoWidth && video.videoHeight && session.current) {
        renderer.current?.setReflection(video, strength, blur, front);
      }
    };
    update();
    video.addEventListener('resize', update);
    return () => video.removeEventListener('resize', update);
  }, [is3D, status, renderer, strength, blur, front]);

  async function start(useFront: boolean) {
    const video = videoRef.current;
    if (!video || document.hidden || !ready) return;
    session.current?.abort();
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    setFront(useFront);
    setStatus('starting');
    setError('');
    onEnabled(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: is3D
          ? {
              facingMode: useFront ? 'user' : { exact: 'environment' },
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 24, max: 30 },
            }
          : { facingMode: 'user' },
      });
      // 権限ダイアログの応答がOFFや画面切替より遅れた場合も必ず解放する。
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) {
        release();
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          if (is3D) renderer.current?.setReflection(null);
          video.srcObject = null;
          release();
        },
        { once: true },
      );
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('Camera unavailable');
      track.addEventListener('ended', () => stop('Camera disconnected.'), { signal });
      video.srcObject = stream;
      await video.play();
      if (signal.aborted) return;
      if (!is3D) {
        await startEyeTracking(video, signal, {
          onEyeClosedChange,
          onEyeEvent,
          setEyeLabel,
          setGaze,
          onFailure: () => stop('Eye tracking stopped. Please try again.'),
        });
      }
      if (!signal.aborted) setStatus('active');
    } catch (cause) {
      if (signal.aborted) return;
      if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
        stop('Camera permission was denied.');
      } else if (!useFront) {
        stop('Rear camera unavailable. Select Reflection to retry with the front camera.');
      } else {
        stop(is3D ? 'Unable to start the camera.' : 'Camera or face model initialization failed.');
      }
    }
  }

  return (
    <section className="camera" aria-label="Camera">
      <div className="between camera-heading">
        <h2>Camera</h2>
        <span role="status">
          {!available
            ? 'Unavailable'
            : status === 'starting'
              ? 'Starting…'
              : status === 'active'
                ? 'Active'
                : 'Off'}
        </span>
        {onStopAll && (
          <button className="link" onClick={onStopAll}>
            Turn all off
          </button>
        )}
      </div>
      <div className="seg" role="group" aria-label="Camera mode">
        <button aria-pressed={!enabled} onClick={() => stop()}>
          OFF
        </button>
        <button
          aria-pressed={enabled}
          disabled={!available || !ready}
          onClick={() => {
            if (!enabled) void start(true);
          }}
        >
          {is3D ? 'Reflection' : 'Eye interaction'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {is3D ? (
        <>
          {status === 'active' && (
            <>
              <Slider label="Reflection strength" value={strength} onChange={setStrength} />
              <Slider label="Reflection blur" value={blur} onChange={setBlur} />
              <label className="between">
                Lens
                <select
                  value={front ? 'front' : 'rear'}
                  onChange={(event) => void start(event.target.value === 'front')}
                >
                  <option value="front">Front</option>
                  <option value="rear">Rear</option>
                </select>
              </label>
            </>
          )}
          <p>Try Metal for a clear reflection. Saved PNGs exclude camera images.</p>
        </>
      ) : enabled ? (
        <p>
          Gaze: {gaze} · Eyes: {eyeLabel}
        </p>
      ) : (
        <p>Blink to draw. Close your eyes to pause growth.</p>
      )}
      <video ref={videoRef} muted playsInline hidden />
    </section>
  );
}
