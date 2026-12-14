import type { CSSProperties } from 'react';

type SliderProps = {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  fine?: boolean;
  onChange: (value: number) => void;
};

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  fine = false,
  onChange,
}: SliderProps) {
  const formatted = (fine ? value.toFixed(4) : value) + unit;
  return (
    <div className="slider">
      <div className="between">
        <span>{label}</span>
        <output>{formatted}</output>
      </div>
      <div className="rail">
        {fine && (
          <button
            aria-label={'Decrease ' + label + ' by ' + step}
            disabled={value <= min}
            onClick={() => onChange(value - step)}
          >
            −
          </button>
        )}
        <input
          type="range"
          aria-label={label}
          aria-valuetext={formatted}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ '--fill': ((value - min) / (max - min)) * 100 + '%' } as CSSProperties}
        />
        {fine && (
          <button
            aria-label={'Increase ' + label + ' by ' + step}
            disabled={value >= max}
            onClick={() => onChange(value + step)}
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}
