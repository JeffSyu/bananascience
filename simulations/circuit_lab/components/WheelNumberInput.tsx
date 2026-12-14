import React, { useRef, useEffect, useState } from 'react';

const getStepDecimals = (step: number): number => {
  const str = step.toString();
  if (str.includes('e-')) {
    return parseInt(str.split('e-')[1], 10) || 0;
  }
  const dotIdx = str.indexOf('.');
  return dotIdx === -1 ? 0 : str.length - dotIdx - 1;
};

export const roundToStepPrecision = (val: number, step: number): number => {
  const decimals = getStepDecimals(step);
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
};

export function useWheelAdjust<T extends HTMLElement>(
  ref: React.RefObject<T | null>,
  options: {
    value: number | undefined;
    onValueChange: (nextValue: number) => void;
    step?: number;
    min?: number;
    max?: number;
  }
) {
  const latestRef = useRef(options);
  latestRef.current = options;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.deltaY === 0) return;

      const { value: curVal, onValueChange: emit, step = 1, min, max } = latestRef.current;
      const numericVal = typeof curVal === 'number' && Number.isFinite(curVal) ? curVal : 0;
      const delta = e.deltaY < 0 ? step : -step;
      let nextVal = roundToStepPrecision(numericVal + delta, step);

      if (min !== undefined && nextVal < min) nextVal = min;
      if (max !== undefined && nextVal > max) nextVal = max;

      if (nextVal !== numericVal) {
        latestRef.current = { ...latestRef.current, value: nextVal };
        emit(nextVal);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [ref]);
}

interface WheelNumberInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | undefined;
  onValueChange: (nextValue: number) => void;
  step?: number;
  min?: number;
  max?: number;
}

export const WheelNumberInput: React.FC<WheelNumberInputProps> = ({
  value,
  onValueChange,
  step = 1,
  min,
  max,
  title,
  onFocus,
  onBlur,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState<string>(value !== undefined ? String(value) : '');

  useEffect(() => {
    if (!isFocused) {
      setDraft(value !== undefined ? String(value) : '');
    }
  }, [value, isFocused]);

  useWheelAdjust(inputRef, {
    value,
    step,
    min,
    max,
    onValueChange: (nextVal) => {
      setDraft(String(nextVal));
      onValueChange(nextVal);
    },
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return;

    let nextVal = parsed;
    if (min !== undefined && nextVal < min) return;
    if (max !== undefined && nextVal > max) return;
    onValueChange(nextVal);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    setDraft(value !== undefined ? String(value) : '');
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      let clamped = parsed;
      if (min !== undefined && clamped < min) clamped = min;
      if (max !== undefined && clamped > max) clamped = max;
      if (clamped !== value) {
        onValueChange(clamped);
      }
      setDraft(String(clamped));
    } else {
      setDraft(value !== undefined ? String(value) : '');
    }
    onBlur?.(e);
  };

  return (
    <input
      ref={inputRef}
      type="number"
      value={isFocused ? draft : (value ?? '')}
      step={step}
      min={min}
      max={max}
      title={title ?? '可直接使用滑鼠滾輪調整數值'}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      {...rest}
    />
  );
};

interface WheelRangeInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  onValueChange: (nextValue: number) => void;
  step?: number;
  min?: number;
  max?: number;
}

export const WheelRangeInput: React.FC<WheelRangeInputProps> = ({
  value,
  onValueChange,
  step = 0.1,
  min,
  max,
  title,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useWheelAdjust(inputRef, {
    value,
    onValueChange,
    step,
    min,
    max,
  });

  return (
    <input
      ref={inputRef}
      type="range"
      value={value}
      step={step}
      min={min}
      max={max}
      title={title ?? '可直接使用滑鼠滾輪調整數值'}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }}
      {...rest}
    />
  );
};
