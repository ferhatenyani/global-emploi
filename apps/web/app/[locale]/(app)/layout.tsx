'use client';
/**
 * Authed app shell — the persistent chrome around every (app)/* page.
 *
 *  - Top navbar (desktop ≥md): brand · primary nav · inline search · bell · avatar
 *  - Compact bar (mobile <md): brand · search icon · bell · avatar
 *  - Mobile bottom nav (Offres / Sauvegardées / Notifications / Profil)
 *  - Auth guard: redirects to /login if no current user
 *  - Detail pages can hide the bottom nav via `useHideMobileBottomNav()`
 */
import {
  Bell,
  Bookmark,
  Briefcase,
  ChevronDown,
  LogOut,
  Search as SearchIcon,
  Settings as SettingsIcon,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Avatar,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  IconButton,
  MobileBottomNav,
  MobileBottomNavItem,
  Navbar,
  SearchInput,
  Skeleton,
  Spinner,
  cn,
  useToast,
} from '@jobmarket/ui';
import { authRepo } from '@/lib/auth';
import { notificationRepo } from '@/lib/repos';
import type { User } from '@jobmarket/types';
import { LayoutChromeProvider, useLayoutChrome } from './_lib/layout-chrome';
import { LanguageSwitcherMenuItems } from '../_components/language-switcher';

interface UnreadBellProps {
  count: number;
  onClick: () => void;
}

function UnreadBell({ count, onClick }: UnreadBellProps) {
  const t = useTranslations('account.chrome.bell');
  const label = count > 0 ? t('ariaLabelWithCount', { count }) : t('ariaLabel');
  return (
    <span className="relative inline-flex">
      <IconButton aria-label={label} variant="ghost" size="sm" onClick={onClick}>
        <Bell />
      </IconButton>
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -end-0.5 -top-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-error-500 px-1 text-[10px] font-semibold leading-[18px] text-white ring-2 ring-bg"
        >
          {count > 9 ? '9+' : count}
        </span>
      ) : null}
    </span>
  );
}

interface PrimaryLink {
  href: '/jobs' | '/saved' | '/notifications';
  labelKey: 'jobs' | 'saved' | 'notifications';
  match: (pathname: string) => boolean;
  icon: typeof Briefcase;
}

const PRIMARY_LINKS: PrimaryLink[] = [
  {
    href: '/jobs',
    labelKey: 'jobs',
    icon: Briefcase,
    match: (p) => p === '/jobs' || p.startsWith('/jobs/'),
  },
  {
    href: '/saved',
    labelKey: 'saved',
    icon: Bookmark,
    match: (p) => p.startsWith('/saved'),
  },
  {
    href: '/notifications',
    labelKey: 'notifications',
    icon: Bell,
    match: (p) => p.startsWith('/notifications'),
  },
];

function NavbarBrand() {
  const t = useTranslations('account.chrome');
  return (
    <Link
      href="/jobs"
      aria-label={t('brandAriaLabel')}
      className="group inline-flex items-center gap-2 rounded-md py-1 pe-2 transition-colors hover:bg-surface-muted/60"
    >
      <span className="relative grid h-8 w-8 place-items-center rounded-lg bg-primary-500 text-white shadow-sm transition-transform duration-fast ease-standard group-hover:scale-[1.04]">
        <Briefcase aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
      </span>
      <span className="hidden text-base font-semibold tracking-tight text-text sm:inline">
        GlobalEmploi
      </span>
    </Link>
  );
}

interface InlineSearchProps {
  onSubmit: (q: string) => void;
}

function InlineSearch({ onSubmit }: InlineSearchProps) {
  const t = useTranslations('account.chrome.search');
  const [value, setValue] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value.trim());
      }}
      className="hidden flex-1 max-w-md md:block lg:flex"
    >
      <SearchInput
        size="sm"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onClear={() => setValue('')}
        placeholder={t('placeholder')}
        aria-label={t('ariaLabel')}
        className="w-full"
      />
    </form>
  );
}

interface MobileSearchOverlayProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (q: string) => void;
}

function MobileSearchOverlay({ open, onClose, onSubmit }: MobileSearchOverlayProps) {
  const t = useTranslations('account.chrome.search');
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    // Defer to a microtask so the setter isn't called synchronously in the effect.
    void Promise.resolve().then(() => setValue(''));
    return undefined;
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-modal bg-bg/95 backdrop-blur md:hidden animate-slide-up">
      <div className="flex h-14 items-center gap-2 border-b border-border px-3">
        <form
          role="search"
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(value.trim());
            onClose();
          }}
        >
          <SearchInput
            ref={inputRef}
            size="md"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onClear={() => setValue('')}
            placeholder={t('mobilePlaceholder')}
            aria-label={t('ariaLabel')}
          />
        </form>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('closeAriaLabel')}
          onClick={onClose}
        >
          <X />
        </IconButton>
      </div>
    </div>
  );
}

interface AppShellProps {
  user: User;
  children: ReactNode;
  onLogout: () => void;
}

function AppShell({ user, children, onLogout }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const tNav = useTranslations('account.chrome.nav');
  const tMobileNav = useTranslations('account.chrome.mobileNav');
  const tSearch = useTranslations('account.chrome.search');
  const tUserMenu = useTranslations('account.chrome.userMenu');
  const tActions = useTranslations('common.actions');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { hideMobileBottomNav } = useLayoutChrome();

  useEffect(() => {
    let cancelled = false;
    const fn = (notificationRepo as { unreadCount?: (uid: string) => Promise<number> }).unreadCount;
    if (!fn) return;
    fn.call(notificationRepo, user.id)
      .then((n) => {
        if (!cancelled) setUnreadCount(n);
      })
      .catch(() => {
        if (!cancelled) setUnreadCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, pathname]);

  const handleSearchSubmit = useCallback(
    (q: string) => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      router.push(`/jobs${params.toString() ? `?${params.toString()}` : ''}`);
    },
    [router],
  );

  const desktopNav = (
    <>
      {PRIMARY_LINKS.map((link) => {
        const active = link.match(pathname);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium',
              'transition-colors duration-fast focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
              active ? 'text-text' : 'text-text-secondary hover:bg-surface-muted hover:text-text',
            )}
          >
            <span>{tNav(link.labelKey)}</span>
            {active ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary-500"
              />
            ) : null}
          </Link>
        );
      })}
    </>
  );

  const avatarMenu = (
    <DropdownMenu
      align="end"
      trigger={
        <button
          type="button"
          aria-label={tUserMenu('openAriaLabel')}
          className="inline-flex h-10 min-h-tap items-center gap-1.5 rounded-full p-0.5 pe-2 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
        >
          <Avatar size="sm" name={user.fullName} src={user.avatarUrl} />
          <ChevronDown aria-hidden="true" className="hidden h-3.5 w-3.5 text-text-tertiary sm:block" />
        </button>
      }
    >
      <DropdownMenuLabel>
        <div className="flex flex-col">
          <span className="truncate text-sm font-medium text-text">{user.fullName}</span>
          <span className="truncate text-xs text-text-tertiary">{user.email}</span>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<UserIcon />} onSelect={() => router.push('/profile')}>
        {tUserMenu('profile')}
      </DropdownMenuItem>
      <DropdownMenuItem
        leftIcon={<SettingsIcon />}
        onSelect={() => router.push('/settings/notifications')}
      >
        {tUserMenu('settings')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <LanguageSwitcherMenuItems />
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<LogOut />} destructive onSelect={onLogout}>
        {tUserMenu('logout')}
      </DropdownMenuItem>
    </DropdownMenu>
  );

  const desktopActions = (
    <div className="flex items-center gap-1">
      <UnreadBell count={unreadCount} onClick={() => router.push('/notifications')} />
      {avatarMenu}
    </div>
  );

  const mobileActions = (
    <div className="flex items-center gap-1 md:hidden">
      <IconButton
        aria-label={tSearch('openAriaLabel')}
        variant="ghost"
        size="sm"
        onClick={() => setMobileSearchOpen(true)}
      >
        <SearchIcon />
      </IconButton>
      <UnreadBell count={unreadCount} onClick={() => router.push('/notifications')} />
      {avatarMenu}
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar
        sticky
        openMenuLabel={tActions('openMenu')}
        closeMenuLabel={tActions('closeMenu')}
        brand={<NavbarBrand />}
        items={<div className="hidden md:flex md:items-center md:gap-1">{desktopNav}</div>}
        actions={
          <div className="flex items-center gap-2">
            <InlineSearch onSubmit={handleSearchSubmit} />
            <div className="hidden md:flex">{desktopActions}</div>
            {mobileActions}
          </div>
        }
        mobileContent={
          <div className="flex flex-col gap-1">
            {PRIMARY_LINKS.map((link) => {
              const Icon = link.icon;
              const active = link.match(pathname);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium min-h-tap',
                    active
                      ? 'bg-primary-500/10 text-primary-700 dark:text-primary-300'
                      : 'text-text-secondary hover:bg-surface-muted',
                  )}
                >
                  <Icon aria-hidden="true" className="h-4 w-4" />
                  {tNav(link.labelKey)}
                </Link>
              );
            })}
          </div>
        }
      />

      <MobileSearchOverlay
        open={mobileSearchOpen}
        onClose={() => setMobileSearchOpen(false)}
        onSubmit={handleSearchSubmit}
      />

      <main
        id="main-content"
        className={cn(
          'flex-1',
          // Reserve space for the bottom-nav on mobile + iOS safe area
          hideMobileBottomNav ? 'pb-0' : 'pb-[calc(56px+env(safe-area-inset-bottom,0px))] md:pb-0',
        )}
      >
        {children}
      </main>

      {!hideMobileBottomNav ? (
        <MobileBottomNav>
          <MobileBottomNavItem
            href="/jobs"
            icon={<Briefcase />}
            label={tMobileNav('jobs')}
            active={pathname === '/jobs' || pathname.startsWith('/jobs/')}
          />
          <MobileBottomNavItem
            href="/saved"
            icon={<Bookmark />}
            label={tMobileNav('saved')}
            active={pathname.startsWith('/saved')}
          />
          <MobileBottomNavItem
            href="/notifications"
            icon={<Bell />}
            label={tMobileNav('notifications')}
            active={pathname.startsWith('/notifications')}
          />
          <MobileBottomNavItem
            href="/profile"
            icon={<UserIcon />}
            label={tMobileNav('profile')}
            active={pathname.startsWith('/profile')}
          />
        </MobileBottomNav>
      ) : null}
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-fixed border-b border-border bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-3">
            <Skeleton variant="circle" width={32} height={32} />
            <Skeleton width={120} height={14} />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton variant="circle" width={36} height={36} />
            <Skeleton variant="circle" width={36} height={36} />
          </div>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center">
        <Spinner size="md" />
      </main>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const tLogout = useTranslations('account.chrome.logout');
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unauthenticated'>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const current = await authRepo.currentUser();
        if (cancelled) return;
        if (!current) {
          setStatus('unauthenticated');
          router.replace('/login');
          return;
        }
        setUser(current);
        setStatus('ready');
      } catch (err) {
        if (!cancelled) {
          setStatus('unauthenticated');
          router.replace('/login');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleLogout = useCallback(async () => {
    await authRepo.logout();
    toast.show({
      title: tLogout('toastTitle'),
      description: tLogout('toastDescription'),
      variant: 'success',
      durationMs: 2500,
    });
    router.replace('/login');
  }, [router, toast, tLogout]);

  const content = useMemo(() => {
    if (status === 'ready' && user) {
      return (
        <AppShell user={user} onLogout={handleLogout}>
          {children}
        </AppShell>
      );
    }
    return <ShellSkeleton />;
  }, [status, user, handleLogout, children]);

  return <LayoutChromeProvider>{content}</LayoutChromeProvider>;
}
