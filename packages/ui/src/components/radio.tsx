'use client';
import { createContext, forwardRef, useContext, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

interface RadioGroupCtx {
  name: string;
  value: string | null;
  onChange: (next: string) => void;
  disabled?: boolean;
}

const RadioGroupContext = createContext<RadioGroupCtx | null>(null);

export interface RadioGroupProps {
  name: string;
  value: string | null;
  onChange: (next: string) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  /** When true, lay items horizontally on >=sm. */
  inline?: boolean;
  'aria-label'?: string;
}

export function RadioGroup({ name, value, onChange, disabled, inline, children, className, ...rest }: RadioGroupProps) {
  return (
    <RadioGroupContext.Provider value={{ name, value, onChange, disabled }}>
      <div
        role="radiogroup"
        className={cn(inline ? 'flex flex-wrap gap-x-5 gap-y-2' : 'flex flex-col gap-2', className)}
        {...rest}
      >
        {children}
      </div>
    </RadioGroupContext.Provider>
  );
}

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'name' | 'value' | 'onChange' | 'size' | 'checked'> {
  value: string;
  label?: ReactNode;
  description?: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { className, value, label, description, disabled, ...rest },
  ref,
) {
  const ctx = useContext(RadioGroupContext);
  const isInGroup = !!ctx;
  const checked = isInGroup ? ctx.value === value : undefined;
  const isDisabled = disabled || ctx?.disabled;

  return (
    <label className={cn('group inline-flex items-start gap-2.5', isDisabled && 'cursor-not-allowed opacity-60', className)}>
      <span
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
          'bg-surface border border-border',
          'transition-[border-color,background-color] duration-fast ease-standard',
          'group-has-[:focus-visible]:ring-4 group-has-[:focus-visible]:ring-primary-500/30',
          checked && 'border-primary-500',
        )}
      >
        <input
          ref={ref}
          type="radio"
          name={ctx?.name}
          value={value}
          checked={checked}
          disabled={isDisabled}
          onChange={(e) => ctx?.onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          {...rest}
        />
        <span
          aria-hidden="true"
          className={cn(
            'h-2.5 w-2.5 rounded-full bg-primary-500',
            'transition-transform duration-fast ease-standard',
            checked ? 'scale-100' : 'scale-0',
          )}
        />
      </span>
      {label !== undefined || description !== undefined ? (
        <span className="flex flex-col">
          {label !== undefined ? <span className="text-sm text-text">{label}</span> : null}
          {description !== undefined ? (
            <span className="text-xs text-text-tertiary">{description}</span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
});
