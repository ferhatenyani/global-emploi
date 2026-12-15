'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  children: ReactNode;
  containerId?: string;
}

// Tiny portal so we don't pull in another library. Creates the container
// lazily on first mount; safe to call from any tree depth.
export function Portal({ children, containerId = 'jm-portal-root' }: Props) {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let el = document.getElementById(containerId);
    if (!el) {
      el = document.createElement('div');
      el.id = containerId;
      document.body.appendChild(el);
    }
    setContainer(el);
  }, [containerId]);

  if (!container) return null;
  return createPortal(children, container);
}
