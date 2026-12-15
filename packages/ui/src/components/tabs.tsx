'use client';
import { createContext, useContext, useId, useMemo, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { useControllableState } from '../lib/use-controllable-state';

interface TabsCtx {
  value: string;
  setValue: (v: string) => void;
  baseId: string;
  variant: 'underline' | 'pill';
}

const TabsContext = createContext<TabsCtx | null>(null);

function useTabsCtx(): TabsCtx {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('Tabs.* must be used inside <Tabs>');
  return ctx;
}

export interface TabsProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  children: ReactNode;
  className?: string;
  variant?: 'underline' | 'pill';
}

export function Tabs({ value, defaultValue, onValueChange, children, className, variant = 'underline' }: TabsProps) {
  const [internal, setInternal] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? '',
    onChange: onValueChange,
  });
  const baseId = useId();
  const ctx = useMemo<TabsCtx>(
    () => ({ value: internal ?? '', setValue: (v) => setInternal(v), baseId, variant }),
    [internal, setInternal, baseId, variant],
  );
  return (
    <TabsContext.Provider value={ctx}>
      <div className={cn('flex w-full flex-col gap-4', className)}>{children}</div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps extends HTMLAttributes<HTMLDivElement> {}

export function TabsList({ className, ...rest }: TabsListProps) {
  const { variant } = useTabsCtx();
  return (
    <div
      role="tablist"
      className={cn(
        'flex items-center gap-1 overflow-x-auto',
        variant === 'underline' && 'border-b border-border',
        variant === 'pill' && 'rounded-full bg-surface-muted p-1',
        className,
      )}
      {...rest}
    />
  );
}

export interface TabsTriggerProps extends HTMLAttributes<HTMLButtonElement> {
  value: string;
  disabled?: boolean;
}

export function TabsTrigger({ value, className, children, disabled, ...rest }: TabsTriggerProps) {
  const { value: selected, setValue, baseId, variant } = useTabsCtx();
  const active = selected === value;
  return (
    <button
      role="tab"
      type="button"
      id={`${baseId}-tab-${value}`}
      aria-controls={`${baseId}-panel-${value}`}
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      disabled={disabled}
      onClick={() => setValue(value)}
      className={cn(
        'relative inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium',
        'transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'underline' && [
          'h-10 px-3 -mb-px border-b-2',
          active
            ? 'border-primary-500 text-text'
            : 'border-transparent text-text-secondary hover:text-text',
        ],
        variant === 'pill' && [
          'h-8 rounded-full px-3',
          active
            ? 'bg-surface text-text shadow-xs'
            : 'text-text-secondary hover:text-text',
        ],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface TabsContentProps extends HTMLAttributes<HTMLDivElement> {
  value: string;
}

export function TabsContent({ value, className, ...rest }: TabsContentProps) {
  const { value: selected, baseId } = useTabsCtx();
  if (selected !== value) return null;
  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      className={cn('animate-fade-in focus:outline-none', className)}
      tabIndex={0}
      {...rest}
    />
  );
}
