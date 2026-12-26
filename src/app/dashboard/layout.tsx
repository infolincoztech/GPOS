"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  Utensils,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Store,
  CreditCard,
  History,
  Bell,
  UserCog,
  Briefcase,
  Receipt,
  Pill,
  Dumbbell,
  PanelLeft,
  Wallet,
  WifiOff,
  RefreshCw,
  Truck
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import axios from "axios";
import { toast } from "sonner";
import { getOfflineOrdersQueue, syncOfflineOrders } from "@/lib/mobile-bridge";

const sidebarItems = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
  { icon: ShoppingCart, label: "POS", href: "/dashboard/pos", moduleId: "POS_BASIC" },
  { icon: History, label: "Sales", href: "/dashboard/orders", moduleId: "POS_BASIC" },
  { icon: Package, label: "Inventory", href: "/dashboard/inventory", moduleId: "POS_BASIC" },
  { icon: Truck, label: "Suppliers", href: "/dashboard/suppliers", moduleId: "POS_BASIC" },
  { icon: Utensils, label: "Restaurant & Cafe", href: "/dashboard/restaurant", moduleId: ["RESTAURANT_PRO", "BAKERY_PRO"] },
  { icon: Dumbbell, label: "Gym & Fitness", href: "/dashboard/gym", moduleId: "GYM_FITNESS_PRO" },
  { icon: Users, label: "Customers", href: "/dashboard/customers", moduleId: "CRM_LOYALTY" },
  { icon: UserCog, label: "Staff", href: "/dashboard/users", moduleId: "POS_BASIC" },
  { icon: Wallet, label: "Finance", href: "/dashboard/finance", moduleId: "POS_BASIC" },
  { icon: Receipt, label: "Expenses", href: "/dashboard/expenses", moduleId: "POS_BASIC" },
  { icon: BarChart3, label: "Reports", href: "/dashboard/reports", moduleId: "ANALYTICS_AI" },
  { icon: Pill, label: "Medical/Pharmacy", href: "/dashboard/pharmacy", moduleId: "PHARMACY_SPECIAL" },
  { icon: Settings, label: "Settings", href: "/dashboard/settings" },
];

export default function TenantLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isSidebarOpen, setSidebarOpen] = useState(true);
  const [isMobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    axios.get("/api/auth/me").then(res => setUser(res.data)).catch(() => { });
    if (typeof window !== "undefined") {
      setIsOnline(navigator.onLine);
      setQueuedCount(getOfflineOrdersQueue().length);
      const onNet = () => setIsOnline(navigator.onLine);
      const onQueue = (e: any) => setQueuedCount(e?.detail?.count ?? getOfflineOrdersQueue().length);
      window.addEventListener("online", onNet);
      window.addEventListener("offline", onNet);
      window.addEventListener("gpos-offline-queue-changed", onQueue as EventListener);
      return () => {
        window.removeEventListener("online", onNet);
        window.removeEventListener("offline", onNet);
        window.removeEventListener("gpos-offline-queue-changed", onQueue as EventListener);
      };
    }
  }, []);

  // RBAC Guard: Redirect users to their allowed screens based on role
  useEffect(() => {
    if (user) {
      if (user.role === "CASHIER") {
        if (pathname !== "/dashboard/pos") {
          router.push("/dashboard/pos");
          toast.error("Cashier role is restricted to POS interface only.");
        }
      } else if (user.role === "HR_STAFF") {
        if (pathname !== "/dashboard/users") {
          router.push("/dashboard/users");
          toast.error("HR Staff is restricted to Staff management only.");
        }
      } else if (user.role === "KITCHEN_STAFF") {
        if (pathname !== "/dashboard/kitchen") {
          router.push("/dashboard/kitchen");
          toast.error("Kitchen Staff is restricted to KDS only.");
        }
      } else if (user.role !== "TENANT_ADMIN" && user.role !== "SUPER_ADMIN" && user.role !== "BRANCH_MANAGER") {
        if (pathname !== "/dashboard/pos" && pathname !== "/dashboard") {
          router.push("/dashboard/pos");
        }
      }
    }
  }, [user, pathname, router]);

  const handleLogout = async () => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("gpos_auth_token");
        localStorage.removeItem("gpos_user_role");
      }
      await axios.post("/api/auth/logout");
      toast.success("Logged out successfully");
      router.replace("/login");
    } catch {
      toast.error("Logout failed");
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#f8fafc] overflow-hidden">
      {/* Impersonation Banner */}
      {user?.isImpersonated && (
        <div className="bg-gradient-to-r from-purple-700 via-indigo-600 to-purple-800 text-white px-4 py-2 flex items-center justify-between text-xs sm:text-sm font-bold shadow-md z-[100] border-b border-purple-400/30 shrink-0">
          <div className="flex items-center gap-2">
            <span className="bg-white/20 px-2 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider">Super Admin Impersonation</span>
            <span>Viewing <strong>{user?.tenant?.name || "Business"}</strong> Portal</span>
          </div>
          <Button
            size="sm"
            onClick={async () => {
              try {
                await axios.post("/api/admin/impersonate/exit");
                window.location.href = "/tenants";
              } catch {
                window.location.href = "/tenants";
              }
            }}
            className="bg-white text-purple-900 hover:bg-purple-50 font-black h-7 px-3 text-xs rounded-lg shadow-sm"
          >
            Exit & Return to SuperAdmin
          </Button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden relative">
      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 bg-white border-r border-slate-200 transition-all duration-300 ease-in-out z-50 lg:static lg:translate-x-0",
          isSidebarOpen ? "w-64" : "w-20",
          isMobileOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="h-full flex flex-col">
          {/* Logo */}
          <div className="h-14 flex items-center px-5 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0 shadow-md shadow-blue-100">
              <Store className="w-4 h-4" />
            </div>
            {(isSidebarOpen || isMobileOpen) && (
              <span className="ml-2.5 font-black text-xs text-slate-900 break-words leading-tight uppercase line-clamp-2">
                {user?.tenant?.name || "LINCOZ POS"}
              </span>
            )}
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-2 overflow-y-auto scrollbar-hide">
            {sidebarItems.filter(item => {
              // 1. Core items always shown to everyone (Dashboard)
              if (item.label === "Dashboard") return true;

              if (!user) return false;
              
              // RBAC Links Filtering based on Role
              if (user.role === "CASHIER") {
                return item.label === "Point of Sale";
              }
              if (user.role === "HR_STAFF") {
                return item.label === "Staff";
              }
              if (user.role === "KITCHEN_STAFF") {
                return item.label === "Kitchen KDS";
              }

              // Tenant Admin check
              if (user.role === "TENANT_ADMIN" || user.role === "SUPER_ADMIN" || user.role === "BRANCH_MANAGER") {
                if (!item.moduleId) return true;
                const tenantModules = user?.tenant?.modules || [];
                const matchModules = Array.isArray(item.moduleId) ? item.moduleId : [item.moduleId];
                return tenantModules.some((tm: any) => {
                  const mName = typeof tm === "string" ? tm : (tm.module?.name || tm.name || tm.code || tm.moduleId || "");
                  return matchModules.includes(mName);
                });
              }
            }).map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}>
                  <div className={cn(
                    "flex items-center px-3 py-3 rounded-xl transition-all group",
                    isActive
                      ? "bg-blue-600 text-white shadow-lg shadow-blue-100"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  )}>
                    <item.icon className={cn(
                      "w-6 h-6 shrink-0",
                      isActive ? "text-white" : "text-slate-400 group-hover:text-slate-600"
                    )} />
                    {(isSidebarOpen || isMobileOpen) && (
                      <span className="ml-3 font-semibold">{item.label}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </nav>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100">
            <Button
              variant="ghost"
              onClick={handleLogout}
              className="w-full justify-start text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl mb-4"
            >
              <LogOut className="w-6 h-6 shrink-0" />
              {(isSidebarOpen || isMobileOpen) && <span className="ml-3 font-semibold">Logout</span>}
            </Button>
            {(isSidebarOpen || isMobileOpen) && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Powered by</p>
                <p className="text-[12px] font-bold text-blue-600 text-center mt-0.5 truncate uppercase">Lincoz Tech</p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-12 sm:h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between z-20 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Single Sidebar Toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setMobileOpen(!isMobileOpen);
                } else {
                  setSidebarOpen(!isSidebarOpen);
                }
              }}
              className="h-9 w-9 text-slate-500 rounded-xl hover:bg-slate-50"
              title="Toggle Sidebar"
            >
              <PanelLeft className="w-5 h-5" />
            </Button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {queuedCount > 0 && (
              <button
                type="button"
                onClick={() => syncOfflineOrders()}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold"
                title="Tap to sync queued offline orders"
              >
                <RefreshCw className="w-3 h-3 animate-spin" />
                {queuedCount} Queued
              </button>
            )}
            {isOnline ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600 text-xs font-bold">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></div>
                Live
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 text-xs font-bold">
                <WifiOff className="w-3.5 h-3.5" />
                Offline
              </div>
            )}
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-500 relative">
              <Bell className="w-4 h-4" />
            </Button>
            <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-xs shadow-sm">
              {user?.name?.charAt(0) || "U"}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-2 sm:p-5 pb-20 lg:pb-5 bg-[#f8fafc]">
          {children}
        </main>

        {/* Native-Style Mobile Bottom Navigation Bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 flex items-center justify-around z-40 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
          {[
            { icon: LayoutDashboard, label: "Home", href: "/dashboard" },
            { icon: ShoppingCart, label: "POS", href: "/dashboard/pos" },
            { icon: History, label: "Sales", href: "/dashboard/orders" },
            { icon: Package, label: "Stock", href: "/dashboard/inventory" },
            { icon: Wallet, label: "Finance", href: "/dashboard/finance" },
          ].map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex flex-col items-center justify-center flex-1 py-1.5 rounded-xl transition-colors",
                  active ? "text-blue-600" : "text-slate-400 hover:text-slate-700"
                )}
              >
                <tab.icon className={cn("w-5 h-5", active && "stroke-[2.5px]")} />
                <span className="text-[10px] font-bold mt-0.5">{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  </div>
  );
}

