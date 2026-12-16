import { useRef } from 'react';
import { SURFACE_MODES, type SurfaceMode, type SurfaceSettings } from '../simulation/surface';
import terrain from '../shapes/terrain.webp';
import torus from '../shapes/torus.webp';
import sphere from '../shapes/sphere.webp';
import cylinder from '../shapes/cylinder.webp';
import capsule from '../shapes/capsule.webp';
import knot from '../shapes/torus-knot.webp';
import { Icon } from './Icons';

const thumbnails: Record<SurfaceMode, string> = {
  Terrain: terrain,
  Torus: torus,
  Sphere: sphere,
  Cylinder: cylinder,
  Capsule: capsule,
  'Torus Knot': knot,
};

type Props = {
  mode: SurfaceSettings['mode'];
  onSelect: (mode: SurfaceSettings['mode']) => void;
};

export function ShapePicker({ mode, onSelect }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const flat = mode === '2D';

  function open() {
    const picker = dialog.current;
    if (!picker) return;
    picker.showModal();
    const selected = picker.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    (selected ?? picker.querySelector<HTMLButtonElement>('.shape-grid button'))?.focus();
  }

  function step(delta: number) {
    if (flat) return;
    const count = SURFACE_MODES.length;
    onSelect(SURFACE_MODES[(SURFACE_MODES.indexOf(mode) + delta + count) % count]);
  }

  return (
    <div className="shape-picker" role="group" aria-label="Pattern view">
      <button className="flat-button" aria-pressed={flat} onClick={() => onSelect('2D')}>
        <Icon name="2D" />2D
      </button>
      <button
        className="shape-trigger"
        aria-haspopup="dialog"
        aria-label={flat ? '3D shapes' : '3D shapes, current ' + mode}
        onClick={open}
      >
        {flat ? (
          <span className="shape-samples">
            {[sphere, torus, knot].map((src) => <img key={src} src={src} alt="" />)}
          </span>
        ) : (
          <img src={thumbnails[mode]} alt="" />
        )}
        {flat ? '3D shapes' : mode}
        <Icon name="down" size={16} />
      </button>
      {!flat && (
        <>
          <button className="previous" aria-label="Previous shape" title="Previous shape" onClick={() => step(-1)}>
            <Icon name="down" />
          </button>
          <button className="next" aria-label="Next shape" title="Next shape" onClick={() => step(1)}>
            <Icon name="down" />
          </button>
        </>
      )}
      <dialog
        ref={dialog}
        className="shape-dialog"
        aria-labelledby="shapes-title"
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
            if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
              event.currentTarget.close();
            }
          }
        }}
      >
        <div className="between">
          <h2 id="shapes-title">3D shapes</h2>
          <button aria-label="Close shapes" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <div className="shape-grid">
          {SURFACE_MODES.map((shape) => (
            <button key={shape} aria-pressed={mode === shape} onClick={() => {
              dialog.current?.close();
              onSelect(shape);
            }}>
              <img src={thumbnails[shape]} alt="" />
              {shape}
              {mode === shape && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
