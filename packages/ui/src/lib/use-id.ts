'use client';
import { useId as reactUseId } from 'react';

export function useId(prefix = 'jm'): string {
  const id = reactUseId();
  return `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}
