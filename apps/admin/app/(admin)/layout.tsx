'use client';

import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bell,
  Briefcase,
  ChevronDown,
  Database,
  LayoutDashboard,
  LogOut,
  MailPlus,
  Menu,
  Users,
  UserCircle,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Breadcrumbs,
  Drawer,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  IconButton,
  Sidebar,
  SidebarItem,
  SidebarSection,
  Spinner,
  type BreadcrumbItem,
} from '@jobmarket/ui';
import { adminAuthRepo } from '@/lib/auth';
import type { AdminUser } from '@jobmarket/types';
import { Logo } from '@/app/_components/logo';

interface NavLink {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number | string;
}
interface NavGroup {
  title: string;
  items: NavLink[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Aperçu',
    items: [
      { href: '/', label: 'Tableau de bord', icon: <LayoutDashboard /> },
    ],
  },
  {
    title: 'Données',
    items: [
      { href: '/jobs', label: 'Offres', icon: <Briefcase /> },
      { href: '/sources', label: 'Sources', icon: <Database /> },
    ],
  },
  {
    title: 'Utilisateurs',
    items: [
      { href: '/users', label: 'Utilisateurs', icon: <Users /> },
    ],
  },
  {
    title: 'Communication',
    items: [
      { href: '/notifications', label: 'Notifications', icon: <MailPlus /> },
    ],
  },
  {
    title: 'Compte',
    items: [
      { href: '/profile', label: 'Profil', icon: <UserCircle /> },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  '': 'Tableau de bord',
  jobs: 'Offres',
  sources: 'Sources',
  users: 'Utilisateurs',
  notifications: 'Notifications',
  profile: 'Profil',
};

function isActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function deriveBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const segments = pathname.split('/').filter(Boolean);
  const items: BreadcrumbItem[] = [
    { label: 'Admin', href: '/' },
  ];
  let acc = '';
  for (const seg of segments) {
    acc += `/${seg}`;
    items.push({ label: ROUTE_LABELS[seg] ?? seg, href: acc });
  }
  if (segments.length === 0) items.push({ label: 'Tableau de bord' });
  return items;
}

function roleLabel(role: AdminUser['role']): string {
  switch (role) {
    case 'super_admin':
      return 'Super-admin';
    case 'admin':
      return 'Administrateur';
    case 'support':
      return 'Support';
  }
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <span className="flex min-w-0 items-center">
        <Logo className="h-6" />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Logo className="h-7 shrink-0" />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[12px] font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-400">
          Admin
        </span>
        <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-text-tertiary">
          <span className="h-1 w-1 rounded-full bg-success-500" />
          Production
        </span>
      </span>
    </span>
  );
}

function SidebarFooter({
  admin,
  onLogout,
  onProfile,
}: {
  admin: AdminUser;
  onLogout: () => void;
  onProfile: () => void;
}) {
  return (
    <DropdownMenu
      align="start"
      side="top"
      trigger={
        <button
          type="button"
          className="group flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
        >
          <Avatar name={admin.fullName} src={admin.avatarUrl} size="sm" />
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-[13px] font-medium text-text">{admin.fullName}</span>
            <span className="truncate text-[11px] text-text-tertiary">{roleLabel(admin.role)}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-tertiary transition-transform group-aria-expanded:rotate-180" />
        </button>
      }
    >
      <DropdownMenuLabel>Connecté en tant que</DropdownMenuLabel>
      <div className="px-2.5 pb-1.5">
        <p className="truncate text-sm font-medium text-text">{admin.fullName}</p>
        <p className="truncate text-xs text-text-tertiary">{admin.email}</p>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<UserCircle />} onSelect={onProfile}>
        Mon profil
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<LogOut />} destructive onSelect={onLogout}>
        Se déconnecter
      </DropdownMenuItem>
    </DropdownMenu>
  );
}

function AvatarMenu({
  admin,
  onLogout,
  onProfile,
}: {
  admin: AdminUser;
  onLogout: () => void;
  onProfile: () => void;
}) {
  return (
    <DropdownMenu
      align="end"
      trigger={
        <button
          type="button"
          aria-label="Compte"
          className="inline-flex h-9 items-center gap-2 rounded-full px-1 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 md:pr-2"
        >
          <Avatar name={admin.fullName} src={admin.avatarUrl} size="sm" />
          <span className="hidden text-[13px] font-medium text-text md:inline">
            {admin.fullName.split(' ')[0]}
          </span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-text-tertiary md:inline" />
        </button>
      }
    >
      <DropdownMenuLabel>{admin.email}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<UserCircle />} onSelect={onProfile}>
        Mon profil
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem leftIcon={<LogOut />} destructive onSelect={onLogout}>
        Se déconnecter
      </DropdownMenuItem>
    </DropdownMenu>
  );
}

export default function AdminShellLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const [admin, setAdmin] = useState<AdminUser | null | undefined>(undefined);
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const drawerOpen = drawerOpenPath === pathname;
  const openDrawer = () => setDrawerOpenPath(pathname);
  const closeDrawer = () => setDrawerOpenPath(null);

  // Auth gate
  useEffect(() => {
    let active = true;
    adminAuthRepo
      .currentAdmin()
      .then((a) => {
        if (!active) return;
        if (!a) {
          router.replace('/login');
          return;
        }
        setAdmin(a);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });
    return () => {
      active = false;
    };
  }, [router]);

  const breadcrumbs = useMemo(() => deriveBreadcrumbs(pathname), [pathname]);

  async function handleLogout() {
    await adminAuthRepo.logout();
    router.replace('/login');
  }

  if (admin === undefined) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <div className="flex items-center gap-3 text-sm text-text-secondary">
          <Spinner size="sm" />
          <span>Chargement de l&apos;espace administrateur…</span>
        </div>
      </div>
    );
  }
  if (admin === null) {
    // Redirect in flight
    return null;
  }

  const renderNav = (onItemClick?: () => void) =>
    NAV_GROUPS.map((group) => (
      <SidebarSection key={group.title} title={group.title}>
        {group.items.map((item) => (
          <SidebarItem
            key={item.href}
            icon={item.icon}
            label={item.label}
            active={isActive(item.href, pathname)}
            badge={item.badge}
            onClick={() => {
              onItemClick?.();
              router.push(item.href);
            }}
          />
        ))}
      </SidebarSection>
    ));

  return (
    <div className="flex min-h-dvh bg-bg text-text">
      {/* Desktop sidebar */}
      <Sidebar
        brand={<Brand />}
        footer={
          <SidebarFooter
            admin={admin}
            onLogout={handleLogout}
            onProfile={() => router.push('/profile')}
          />
        }
      >
        {renderNav()}
      </Sidebar>

      {/* Mobile drawer */}
      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        side="left"
        size="sm"
        aria-label="Navigation administrateur"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <Brand />
            <Badge variant="success" size="sm" dot>
              Production
            </Badge>
          </div>
          <nav className="-mx-2 flex flex-1 flex-col gap-1 overflow-y-auto py-3">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-0.5 px-2 first:mt-0">
                <div className="px-2.5 pb-1.5 pt-3 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const active = isActive(item.href, pathname);
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => {
                        closeDrawer();
                        router.push(item.href);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={
                        'relative flex h-11 w-full items-center gap-3 rounded-md px-2.5 text-left text-sm font-medium transition-colors ' +
                        (active
                          ? 'bg-primary-500/10 text-primary-700 dark:text-primary-300'
                          : 'text-text-secondary hover:bg-surface-muted hover:text-text')
                      }
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center [&_svg]:h-5 [&_svg]:w-5">
                        {item.icon}
                      </span>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge !== undefined ? (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-500 px-1.5 text-xs font-medium text-white">
                          {item.badge}
                        </span>
                      ) : null}
                      {active ? (
                        <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-r-full bg-primary-500" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="border-t border-border pt-3">
            <div className="flex items-center gap-2.5">
              <Avatar name={admin.fullName} src={admin.avatarUrl} size="sm" />
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-[13px] font-medium text-text">{admin.fullName}</span>
                <span className="truncate text-[11px] text-text-tertiary">{roleLabel(admin.role)}</span>
              </div>
              <IconButton
                aria-label="Se déconnecter"
                variant="ghost"
                size="sm"
                onClick={handleLogout}
              >
                <LogOut />
              </IconButton>
            </div>
          </div>
        </div>
      </Drawer>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-sticky border-b border-border bg-bg/85 backdrop-blur-md">
          <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
            {/* Mobile-only hamburger */}
            <IconButton
              aria-label="Ouvrir la navigation"
              variant="ghost"
              size="sm"
              className="lg:hidden"
              onClick={openDrawer}
            >
              <Menu />
            </IconButton>

            {/* Mobile-only compact brand */}
            <span className="inline-flex items-center gap-2 lg:hidden">
              <Logo className="h-6" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-400">
                Admin
              </span>
            </span>

            {/* Breadcrumbs (desktop) */}
            <div className="hidden min-w-0 flex-1 lg:block">
              <Breadcrumbs items={breadcrumbs} />
            </div>

            {/* Right actions */}
            <div className="ml-auto flex items-center gap-1 sm:gap-1.5 md:ml-2">
              <IconButton
                aria-label="Notifications"
                variant="ghost"
                size="sm"
                onClick={() => router.push('/notifications')}
              >
                <Bell />
              </IconButton>
              <AvatarMenu
                admin={admin}
                onLogout={handleLogout}
                onProfile={() => router.push('/profile')}
              />
            </div>
          </div>
          {/* Mobile breadcrumb strip */}
          <div className="border-t border-border/60 px-3 py-1.5 lg:hidden">
            <Breadcrumbs items={breadcrumbs} />
          </div>
        </header>

        {/* Content */}
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
