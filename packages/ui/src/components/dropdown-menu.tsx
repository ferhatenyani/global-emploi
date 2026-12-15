'use client';
import { Check, ChevronRight } from 'lucide-react';
import {
  cloneElement,
  isValidElement,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn';
import { useClickOutside } from '../lib/use-click-outside';
import { useOnEscape } from '../lib/use-on-escape';

export interface DropdownMenuProps {
  trigger: ReactElement;
  children: ReactNode;
  align?: 'start' | 'end';
  side?: 'top' | 'bottom';
  className?: string;
}

export function DropdownMenu({ trigger, children, align = 'start', side = 'bottom', className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapperRef, () => setOpen(false), open);
  useOnEscape(open, () => setOpen(false));

  if (!isValidElement(trigger)) return null;

  const triggerEl = cloneElement(trigger as ReactElement<Record<string, unknown>>, {
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      setOpen((v) => !v);
      const original = (trigger.props as { onClick?: (e: React.MouseEvent) => void }).onClick;
      original?.(e);
    },
  });

  return (
    <div ref={wrapperRef} className="relative inline-flex">
      {triggerEl}
      {open ? (
        <div
          role="menu"
          className={cn(
            'absolute z-popover min-w-[12rem] overflow-hidden',
            'rounded-lg border border-border bg-surface-elevated p-1 shadow-lg',
            'animate-scale-in',
            side === 'top' ? 'bottom-full mb-2 origin-bottom' : 'top-full mt-2 origin-top',
            align === 'end' ? 'right-0' : 'left-0',
            className,
          )}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface DropdownMenuItemProps {
  children: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  leftIcon?: ReactNode;
  shortcut?: string;
  selected?: boolean;
  className?: string;
}

export function DropdownMenuItem({
  children,
  onSelect,
  disabled,
  destructive,
  leftIcon,
  shortcut,
  selected,
  className,
}: DropdownMenuItemProps) {
  return (
    <button
      role="menuitem"
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm',
        'transition-colors duration-fast',
        'focus-visible:outline-none focus-visible:bg-primary-500/10',
        'hover:bg-primary-500/10',
        destructive ? 'text-error-600 hover:bg-error-500/10' : 'text-text',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
        className,
      )}
    >
      {leftIcon ? <span className="inline-flex shrink-0 text-text-tertiary [&_svg]:h-4 [&_svg]:w-4">{leftIcon}</span> : null}
      <span className="flex-1 truncate">{children}</span>
      {selected ? <Check aria-hidden="true" className="h-4 w-4 text-primary-500" /> : null}
      {shortcut ? <kbd className="text-xs text-text-tertiary tabular-nums">{shortcut}</kbd> : null}
    </button>
  );
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <div role="separator" aria-orientation="horizontal" className={cn('my-1 h-px bg-border', className)} />;
}

export function DropdownMenuLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('px-2.5 py-1.5 text-xs font-medium uppercase tracking-wide text-text-tertiary', className)}>
      {children}
    </div>
  );
}

export function DropdownMenuSubtrigger({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="flex-1">{children}</span>
      <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-text-tertiary" />
    </div>
  );
}
