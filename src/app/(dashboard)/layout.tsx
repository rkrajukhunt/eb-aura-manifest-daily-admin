import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { RefreshDataButton } from '@/components/admin/refresh-data-button';
import { AppSidebar } from '@/components/app-sidebar';
import { Separator } from '@/components/ui/separator';
import {
  SIDEBAR_COOKIE_NAME,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { requireAdmin } from '@/lib/auth';
import { dbConfig } from '@/lib/env';

// Every page here reads live data behind a session check — never prerendered.
export const dynamic = 'force-dynamic';

/** Host only — never the user or password — so it is clear which database this is. */
function databaseHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown host';
  }
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const db = dbConfig();
  const sidebarOpen = (await cookies()).get(SIDEBAR_COOKIE_NAME)?.value !== 'false';

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar
        identity={admin.identity}
        databaseHost={db.ok ? databaseHost(db.value.DATABASE_URL) : null}
      />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <span className="hidden truncate text-sm text-muted-foreground sm:inline">
            Read-only · app versions editable · test users via backend
          </span>
          <RefreshDataButton />
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
