'use client';

import { UserButton } from '@clerk/nextjs';
import { Database, Gauge } from 'lucide-react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';
import { NAV } from '@/lib/nav';

/**
 * Pages swap only once they are ready (no loading skeleton), so while a click
 * is in flight the link shows a small pulsing dot instead.
 */
function PendingDot() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      aria-hidden
      className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-sidebar-primary"
    />
  ) : null;
}

function isActive(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({
  identity,
  databaseHost,
}: {
  identity: string;
  databaseHost: string | null;
}) {
  const pathname = usePathname();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <Gauge className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Aura Admin</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Read-only dashboard
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {NAV.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.links.map((link) => {
                  const active = isActive(pathname, link.href);
                  return (
                    <SidebarMenuItem key={link.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={link.label}>
                        <Link href={link.href} aria-current={active ? 'page' : undefined}>
                          <link.icon />
                          <span>{link.label}</span>
                          <PendingDot />
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        {databaseHost ? (
          <div
            className="flex items-center gap-2 px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden"
            title="Database host"
          >
            <Database className="size-3.5 shrink-0" />
            <span className="truncate font-mono">{databaseHost}</span>
          </div>
        ) : null}
        <div className="flex items-center gap-2 p-1">
          <UserButton />
          <span className="truncate text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            {identity}
          </span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
