import { cn } from '../lib/cn';

interface SpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

const SIZE_PX: Record<NonNullable<SpinnerProps['size']>, number> = {
  xs: 12,
  sm: 16,
  md: 20,
  lg: 28,
};

export function Spinner({ size = 'md', className, label = 'Chargement' }: SpinnerProps) {
  const px = SIZE_PX[size];
  return (
    <span
      role="status"
      aria-label={label}
      className={cn('inline-block animate-[spin_0.8s_linear_infinite]', className)}
      style={{ width: px, height: px }}
    >
      <svg viewBox="0 0 24 24" fill="none" width={px} height={px} aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.18" strokeWidth="3" />
        <path
          d="M21 12a9 9 0 0 0-9-9"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
