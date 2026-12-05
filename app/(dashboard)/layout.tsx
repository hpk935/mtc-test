import { Suspense } from 'react';
import { getSession } from '@/lib/auth';
import { NavigationProgress } from '@/components/navigation-progress';
import { findUserById } from '@/features/users/queries';
import { AppSidebar } from '@/components/app-sidebar';
import { NavBreadcrumb } from '@/components/nav-breadcrumb';
import { Separator } from '@/components/ui/separator';
import { ThemeToggle } from '@/components/theme-toggle';
import { DateDisplay } from '@/features/dashboard/components/date-display';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

// Every dashboard page shows live business data. Without this, pages that
// don't read cookies (e.g. while auth is disabled) get prerendered at build
// time and their numbers never update.
export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  const user = session ? await findUserById(session.userId) : null;
  const permissions = (user?.permissions ?? []) as string[];

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar session={session} permissions={permissions} />
        {/* A FormPage fills the screen and scrolls its own fields, so the
            page stops growing with its content. */}
        <SidebarInset className="min-w-0 has-data-[slot=form-page]:h-svh">
          <header className="flex h-16 shrink-0 items-center justify-between gap-2 px-4 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger className="-ml-1" />
              <Separator
                orientation="vertical"
                className="mr-2 data-[orientation=vertical]:h-4"
              />
              <NavBreadcrumb />
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <DateDisplay />
              <ThemeToggle />
            </div>
          </header>
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 pt-0">
            {children}
            <Suspense fallback={null}>
              <NavigationProgress />
            </Suspense>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
