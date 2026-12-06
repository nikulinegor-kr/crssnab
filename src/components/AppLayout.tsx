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

          <header className="mobile-app-header h-14 flex items-center justify-between gap-2 border-b border-border/40 glassmorphism px-2 sm:px-4 sticky top-0 z-10">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <SidebarTrigger className="shrink-0 md:hidden hover:bg-background/10 hover:text-foreground transition-colors rounded-md" />
              <span className="inline-flex shrink-0 items-center gap-1 sm:gap-2" aria-label="CRSS CRM">
                <img src={crssMark} alt="" className="size-6 sm:size-8" />
                <span className="text-sm sm:text-[17px] font-bold leading-none tracking-[0.01em] text-foreground">
                  CRSS<span className="ml-1 hidden min-[400px]:inline text-[10px] font-semibold tracking-[0.04em] text-muted-foreground">CRM</span>
                </span>
              </span>
              <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
              <span className="inline-flex min-w-0 max-w-[220px] items-center gap-1.5 text-xs font-semibold text-foreground sm:gap-2 sm:text-sm">
                {logoUrl && failedLogoUrl !== logoUrl && (
                  <img src={logoUrl} alt="" width={48} height={40}
                    className="h-8 w-9 shrink-0 object-contain sm:h-10 sm:w-12" onError={() => setFailedLogoUrl(logoUrl)} />
                )}
                <span className="break-words leading-tight sm:truncate">{orgName}</span>
              </span>
            </div>
            <div className="flex-1 flex justify-center px-2 max-md:hidden">
              <GlobalSearch />
            </div>
            <div className="flex shrink-0 items-center gap-1">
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
