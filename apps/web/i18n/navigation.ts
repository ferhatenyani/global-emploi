import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

// Locale-aware replacements for next/link, next/navigation. Consumers should
// import Link / useRouter / usePathname / redirect from here (not next/*) so
// the current locale prefix is preserved across navigations.
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
