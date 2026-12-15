'use client';
import { useCallback, useRef, useState } from 'react';

interface Options<T> {
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
}

// Standard controllable/uncontrolled state hook. If `value` is provided the
// component runs in controlled mode and `onChange` is the only way to update;
// otherwise the hook owns the state.
export function useControllableState<T>({ value, defaultValue, onChange }: Options<T>): [T | undefined, (next: T) => void] {
  const [uncontrolled, setUncontrolled] = useState<T | undefined>(defaultValue);
  const isControlled = value !== undefined;
  const current = isControlled ? value : uncontrolled;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const setValue = useCallback(
    (next: T) => {
      if (!isControlled) setUncontrolled(next);
      onChangeRef.current?.(next);
    },
    [isControlled],
  );

  return [current, setValue];
}
