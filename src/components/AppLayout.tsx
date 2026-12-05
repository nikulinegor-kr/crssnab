import crssMark from "@/assets/crss-mark.svg";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { ReactNode, useEffect, useState } from "react";
import { SubscriptionBanner } from "./SubscriptionBanner";
import { NotificationBell } from "./NotificationBell";
import { GlobalSearch } from "./GlobalSearch";
import { PermissionRoute } from "./PermissionRoute";
// FloatingAiChat is intentionally not rendered by default — accessible via specific pages/dialogs when needed.
import { MobileBottomNav } from "./MobileBottomNav";
import { QuickRequestFab } from "./quick-request/QuickRequestFab";
import { TaskAssignmentNotice } from "./tasks/TaskAssignmentNotice";
import { cn } from "@/lib/utils";
import { useOrgBranding } from "@/hooks/useOrgBranding";
import { useLocation } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";

interface AppLayoutProps {
  children: ReactNode;
  fullBleed?: boolean;
  hideSubscriptionBanner?: boolean;
}

export function AppLayout({ children, fullBleed, hideSubscriptionBanner }: AppLayoutProps) {
  const { orgName, logoUrl } = useOrgBranding();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const { pathname } = useLocation();
  const isMobile = useIsMobile();

  const SIDEBAR_STATE_KEY = "sidebar:open:v1";
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      const raw = localStorage.getItem(SIDEBAR_STATE_KEY);
      if (raw !== null) return raw === "true";
    } catch {
      // ignore
    }
    return false;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STATE_KEY, String(sidebarOpen));
    } catch {
      // ignore
    }
  }, [sidebarOpen]);

  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md">
        Перейти к основному содержимому
      </a>
      <div className="h-screen min-h-0 flex w-full overflow-hidden bg-gradient-to-br from-background via-background to-background/95">
        <AppSidebar />
        
        <div className="flex-1 grid min-w-0 min-h-0 h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">

          <header className="mobile-app-header h-14 flex items-center justify-between border-b border-border/40 glassmorphism px-4 sticky top-0 z-10">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="md:hidden hover:bg-background/10 hover:text-foreground transition-colors rounded-md" />
              <span className="inline-flex shrink-0 items-center gap-2" aria-label="CRSS CRM">
                <img src={crssMark} alt="" className="h-8 w-8" />
                <span className="text-[17px] font-bold leading-none tracking-[0.01em] text-foreground">
                  CRSS<span className="ml-1 text-[10px] font-semibold tracking-[0.04em] text-muted-foreground">CRM</span>
                </span>
              </span>
              <span className="hidden h-5 w-px shrink-0 bg-border sm:block" aria-hidden="true" />
              <span className="hidden min-w-0 max-w-[220px] items-center gap-2 text-sm font-semibold text-foreground sm:inline-flex">
                {logoUrl && failedLogoUrl !== logoUrl && (
                  <img src={logoUrl} alt="" width={48} height={40}
                    className="h-10 w-12 shrink-0 object-contain" onError={() => setFailedLogoUrl(logoUrl)} />
                )}
                <span className="truncate">{orgName}</span>
              </span>
            </div>
            <div className="flex-1 flex justify-center px-2 max-md:hidden">
              <GlobalSearch />
            </div>
            <div className="flex items-center gap-1">
              <NotificationBell />
            </div>
          </header>


          <main id="main-content" className={cn(
            "min-w-0 min-h-0 h-full max-w-full overflow-x-hidden",
            fullBleed ? "overflow-y-hidden" : "overflow-y-auto overscroll-contain"
          )}>
            {fullBleed ? (
              <div className="flex flex-col h-full min-h-0 w-full min-w-0">
                {!hideSubscriptionBanner && <SubscriptionBanner />}
                <PermissionRoute>{children}</PermissionRoute>
                {/* Отступ под нижним меню на телефоне */}
                <div className="h-16 shrink-0 md:hidden" aria-hidden />
              </div>
            ) : (
              <div className="w-full p-2 sm:p-3 md:p-6 min-w-0">
                <SubscriptionBanner />
                <PermissionRoute>{children}</PermissionRoute>
                <div className="h-16 md:hidden" aria-hidden />
              </div>
            )}
          </main>

        </div>
        {/* AI chat panel removed from default layout per user preference. */}
        {!isMobile && pathname !== "/requests" && pathname !== "/executive" && pathname !== "/tasks" && !pathname.startsWith("/me") && <QuickRequestFab className="hidden md:flex" />}
        <MobileBottomNav />
        <TaskAssignmentNotice />
      </div>
    </SidebarProvider>
  );
}
