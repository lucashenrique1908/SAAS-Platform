"use client";

import { CommercialNotice } from "./commercial-notice";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import {
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  Wallet,
  Building2,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  X,
} from "lucide-react";
import {
  commercialRestrictionEvent,
  type CommercialRestriction,
} from "@/lib/auth-api";
import type { ProfileData } from "@/lib/auth-session";
import type { WorkspaceData } from "@/lib/workspace-api";

const capabilityIcons: Record<string, typeof Boxes> = {
  finance: Wallet,
  reporting: ChartNoAxesCombined,
  "public-booking": CalendarDays,
};

const WorkspaceContext = createContext<{
  workspace: WorkspaceData;
  profile: ProfileData;
} | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace context is unavailable.");
  return value.workspace;
}

export function useAuthProfile() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace context is unavailable.");
  return value.profile;
}

export function WorkspaceShell({
  profile,
  workspace,
  children,
}: {
  profile: ProfileData;
  workspace: WorkspaceData;
  children: React.ReactNode;
}) {
  const [restriction, setRestriction] = useState<{
    pathname: string;
    detail: CommercialRestriction;
  } | null>(null);
  useEffect(() => {
    function handle(event: Event) {
      setRestriction({
        pathname: window.location.pathname,
        detail: (event as CustomEvent<CommercialRestriction>).detail,
      });
    }
    window.addEventListener(commercialRestrictionEvent, handle);
    return () => window.removeEventListener(commercialRestrictionEvent, handle);
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setMobileOpen(false);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [mobileOpen]);
  const pathname = usePathname();
  const router = useRouter();
  const { organization, role, capabilities } = workspace;
  const canManage = role === "owner" || role === "admin";
  const base = "/workspace/" + organization.slug;
  const available = capabilities
    .filter(
      ({ available, hidden, mode }) =>
        available && !hidden && mode !== "blocked",
    )
    .map(({ key, section, label, path }) => ({
      href: base + "/" + path,
      label,
      section,
      icon: capabilityIcons[key] ?? Boxes,
    }));
  const groups = [
    {
      title: "Workspace",
      links: [{ href: base, label: "Dashboard", icon: LayoutDashboard }],
    },
    {
      title: "Funcionalidades gerais",
      links: available.filter(({ section }) => section === "shared"),
    },
    {
      title: "Funcionalidades específicas",
      links: available.filter(({ section }) => section === "professional"),
    },
    {
      title: "Administração",
      links: [
        { href: base + "/members", label: "Membros", icon: Users },
        ...(canManage
          ? [
              { href: base + "/modules", label: "Módulos", icon: Boxes },
              {
                href: base + "/settings",
                label: "Configurações",
                icon: Settings,
              },
            ]
          : []),
        ...(role === "owner"
          ? [
              {
                href: base + "/capabilities",
                label: "Funcionalidades",
                icon: Settings,
              },
              {
                href: base + "/external-projects",
                label: "Projetos externos",
                icon: Boxes,
              },
            ]
          : []),
      ],
    },
  ];

  const sidebar = (
    <nav aria-label="Workspace navigation" className="space-y-1 p-3">
      {groups
        .filter(({ links }) => links.length > 0)
        .map(({ title, links }) => (
          <div key={title} className="space-y-1">
            {!collapsed && (
              <p className="px-3 pt-2 text-xs font-medium text-muted-foreground">
                {title}
              </p>
            )}
            {links.map(({ href, label, icon: Icon }) => {
              const active =
                pathname === href ||
                (href.endsWith("/settings") && pathname.startsWith(`${href}/`));
              return (
                <Link
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm ${active ? "bg-sidebar-accent font-medium" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"}`}
                  href={href}
                  key={href}
                  onClick={() => setMobileOpen(false)}
                  title={collapsed ? label : undefined}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {!collapsed && <span>{label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      {!collapsed && (
        <Link
          prefetch={false}
          className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          href="/onboarding?create=1"
        >
          <Building2 aria-hidden="true" className="size-4" />
          Add organization
        </Link>
      )}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <header className="sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b bg-background px-4 sm:px-6">
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Trigger
            aria-label="Open navigation"
            className="rounded-md border p-2 lg:hidden"
          >
            <Menu className="size-4" />
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
            <Dialog.Popup className="fixed inset-y-0 left-0 z-50 w-72 max-w-full overflow-y-auto bg-background shadow-xl">
              <div className="flex items-center justify-between border-b p-4">
                <Dialog.Title className="min-w-0 break-words font-semibold">
                  {organization.name}
                </Dialog.Title>
                <Dialog.Close
                  aria-label="Close navigation"
                  className="rounded-md p-2"
                >
                  <X className="size-4" />
                </Dialog.Close>
              </div>
              {sidebar}
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
        <Link
          prefetch={false}
          className="flex min-w-0 items-center gap-3"
          href={`/workspace/${organization.slug}`}
        >
          <span
            aria-label={organization.name}
            className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
            role="img"
            style={
              organization.logoUrl
                ? {
                    backgroundImage: `url("${organization.logoUrl}")`,
                    backgroundPosition: "center",
                    backgroundSize: "cover",
                  }
                : undefined
            }
          >
            {!organization.logoUrl &&
              organization.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="hidden max-w-48 truncate font-semibold sm:block">
            {organization.name}
          </span>
        </Link>
        <label className="sr-only" htmlFor="organization-switcher">
          Active organization
        </label>
        <select
          className="h-9 max-w-48 rounded-md border bg-background px-2 text-sm sm:max-w-64"
          id="organization-switcher"
          onChange={(event) => router.push(`/workspace/${event.target.value}`)}
          value={organization.slug}
        >
          {profile.memberships
            .filter((membership) => membership.isActive)
            .map((membership) => (
              <option
                key={membership.organizationId}
                value={membership.organizationSlug}
              >
                {membership.organizationName}
              </option>
            ))}
        </select>
        <div className="ml-auto flex items-center gap-2">
          <Link
            prefetch={false}
            className="hidden text-sm sm:inline-flex"
            href="/subscription"
          >
            Plano
          </Link>
          {canManage && (
            <Link
              prefetch={false}
              className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent sm:inline-flex"
              href={`/workspace/${organization.slug}/settings`}
            >
              Settings
            </Link>
          )}
          <Link
            prefetch={false}
            aria-label="Account profile"
            className="flex size-9 items-center justify-center rounded-full border bg-muted text-sm font-semibold"
            href="/profile"
            title={profile.email}
          >
            {profile.email.slice(0, 1).toUpperCase()}
          </Link>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside
          className={`hidden shrink-0 border-r bg-background transition-[width] lg:block ${collapsed ? "w-16" : "w-64"}`}
        >
          <div className="flex justify-end p-3">
            <button
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="rounded-md p-2 text-muted-foreground hover:bg-accent"
              onClick={() => setCollapsed((value) => !value)}
              type="button"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" />
              ) : (
                <PanelLeftClose className="size-4" />
              )}
            </button>
          </div>
          {sidebar}
        </aside>
        <WorkspaceContext.Provider value={{ workspace, profile }}>
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {restriction?.pathname === pathname && (
              <CommercialNotice
                detail={restriction.detail}
                dismiss={() => setRestriction(null)}
              />
            )}
            {children}
          </main>
        </WorkspaceContext.Provider>
      </div>
    </div>
  );
}
