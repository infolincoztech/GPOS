import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { checkRateLimit } from "@/lib/rate-limit";

function getProxyJwtSecret(): Uint8Array | null {
  const s = process.env.JWT_SECRET;
  if (!s) return null;
  return new TextEncoder().encode(s);
}

const ADMIN_ROUTES = [
  "/admin-dashboard",
  "/tenants",
  "/modules",
  "/subscriptions",
  "/admin-settings",
];

const MODULE_ROUTES: Record<string, string> = {
  "/dashboard/pos": "POS_BASIC",
  "/dashboard/orders": "POS_BASIC",
  "/dashboard/inventory": "POS_BASIC",
  "/dashboard/suppliers": "POS_BASIC",
  "/dashboard/restaurant": "RESTAURANT_PRO",
  "/dashboard/customers": "CRM_LOYALTY",
  "/dashboard/hr": "HR_PAYROLL",
  "/dashboard/expenses": "POS_BASIC",
  "/dashboard/finance": "POS_BASIC",
  "/dashboard/reports": "ANALYTICS",
  "/dashboard/users": "POS_BASIC",
};

export async function proxy(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  const { pathname } = request.nextUrl;

  // Global API rate limit: 60 requests/min per IP (auth & upload routes enforce stricter limits)
  if (pathname.startsWith("/api/")) {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const rate = checkRateLimit(`api:${clientIp}`, 60, 60000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }
    return NextResponse.next();
  }

  const isAuthEntryRoute = pathname === "/" || pathname === "/login";
  const isAdminRoute = ADMIN_ROUTES.some((r) => pathname.startsWith(r));
  const isDashboardRoute = pathname.startsWith("/dashboard");

  // If user opens "/" or "/login" while already logged in, keep them logged in and redirect to their dashboard
  if (isAuthEntryRoute) {
    if (!token) {
      return NextResponse.next();
    }
    try {
      const secret = getProxyJwtSecret();
      if (!secret) return NextResponse.next();
      const { payload } = await jwtVerify(token, secret);
      const role = payload.role as string;
      const status = payload.status as string;
      const isImpersonated = Boolean(payload.isImpersonated);

      if (status && status !== "ACTIVE") {
        return NextResponse.next();
      }

      if (role === "SUPER_ADMIN" && !isImpersonated) {
        return NextResponse.redirect(new URL("/admin-dashboard", request.url));
      }
      if (role === "CASHIER") {
        return NextResponse.redirect(new URL("/dashboard/pos", request.url));
      }
      return NextResponse.redirect(new URL("/dashboard", request.url));
    } catch {
      return NextResponse.next();
    }
  }

  if (!isAdminRoute && !isDashboardRoute) {
    return NextResponse.next();
  }

  // No token → redirect to login
  if (!token) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    const secret = getProxyJwtSecret();
    if (!secret) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    const { payload } = await jwtVerify(token, secret);
    const role = payload.role as string;

    const isImpersonated = Boolean(payload.isImpersonated);

    // Admin routes: only SUPER_ADMIN or impersonator allowed
    if (isAdminRoute && role !== "SUPER_ADMIN" && !isImpersonated) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    // Dashboard routes: SUPER_ADMIN (unless impersonating) should go to admin panel
    if (isDashboardRoute && role === "SUPER_ADMIN" && !isImpersonated) {
      return NextResponse.redirect(new URL("/admin-dashboard", request.url));
    }

    // Suspended/inactive accounts
    const status = payload.status as string;
    if (status && status !== "ACTIVE") {
      const res = NextResponse.redirect(new URL("/login", request.url));
      res.cookies.delete("token");
      return res;
    }

    // Module-based access control for dashboard
    if (isDashboardRoute && role !== "SUPER_ADMIN") {
      const userModules = (payload.modules as string[]) || [];
      
      // Find if the current path requires a specific module
      const requiredModule = Object.entries(MODULE_ROUTES).find(([route]) => 
        pathname.startsWith(route)
      )?.[1];

      // If module assignment is missing from token, allow access but log warning
      // This prevents legacy sessions from being locked out
      if (requiredModule && userModules.length > 0 && !userModules.includes(requiredModule)) {
        return NextResponse.redirect(new URL("/dashboard", request.url));
      }
    }

    return NextResponse.next();
  } catch {
    // Invalid/expired token
    const res = NextResponse.redirect(new URL("/login", request.url));
    res.cookies.delete("token");
    return res;
  }
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/api/:path*",
    "/admin-dashboard/:path*",
    "/tenants/:path*",
    "/modules/:path*",
    "/subscriptions/:path*",
    "/admin-settings/:path*",
    "/dashboard/:path*",
  ],
};
