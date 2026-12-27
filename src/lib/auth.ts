import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is required.");
  }
  return secret;
}

export function getAuthUser(req: NextRequest): any | null {
  const cookieToken = req.cookies.get("token")?.value;
  const headerToken =
    req.headers.get("x-auth-token") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const token = cookieToken || headerToken;
  if (!token) return null;
  try {
    return jwt.verify(token, getJwtSecret()) as any;
  } catch {
    return null;
  }
}

export function requireSuperAdmin(req: NextRequest): any | null {
  const user = getAuthUser(req);
  if (!user || user.role !== "SUPER_ADMIN") return null;
  return user;
}

export function requireTenantUser(req: NextRequest): any | null {
  const user = getAuthUser(req);
  if (!user || !user.tenantId) return null;
  return user;
}
