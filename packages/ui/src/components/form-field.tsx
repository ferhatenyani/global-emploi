'use client';
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn';

export interface FormFieldProps {
  label?: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  /** Visible "facultatif" hint near the label. */
  optional?: boolean;
  required?: boolean;
  /** Wraps a single input/textarea/select; cloned to wire up id + a11y attrs. */
  children: ReactNode;
  className?: string;
  /** Override the rendered id (otherwise auto-generated). */
  htmlFor?: string;
}

export function FormField({
  label,
  description,
  error,
  optional,
  required,
  children,
  className,
  htmlFor,
}: FormFieldProps) {
  const generated = useId();
  const fieldId = htmlFor ?? `field-${generated}`;
  const descId = description ? `${fieldId}-desc` : undefined;
  const errorId = error ? `${fieldId}-err` : undefined;

  const enhanced = Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    const original = (child.props as Record<string, unknown>) ?? {};
    const describedBy = [
      (original['aria-describedby'] as string | undefined) ?? '',
      descId ?? '',
      errorId ?? '',
    ]
      .filter(Boolean)
      .join(' ') || undefined;

    return cloneElement(child as ReactElement<Record<string, unknown>>, {
      id: (original['id'] as string | undefined) ?? fieldId,
      'aria-describedby': describedBy,
      'aria-invalid':
        error !== undefined && error !== null
          ? true
          : (original['aria-invalid'] as boolean | undefined),
      required: required || (original['required'] as boolean | undefined),
      invalid: error !== undefined && error !== null ? true : (original['invalid'] as boolean | undefined),
    });
  });

  return (
    <div className={cn('flex w-full flex-col gap-1.5', className)}>
      {label !== undefined ? (
        <label htmlFor={fieldId} className="flex items-baseline justify-between gap-2 text-sm font-medium text-text">
          <span>
            {label}
            {required ? <span className="ml-0.5 text-error-500">*</span> : null}
          </span>
          {optional ? <span className="text-xs font-normal text-text-tertiary">Facultatif</span> : null}
        </label>
      ) : null}
      {enhanced}
      {description && !error ? (
        <p id={descId} className="text-xs text-text-tertiary">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-error-600 dark:text-error-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
