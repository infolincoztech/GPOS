import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import jwt from "jsonwebtoken";
import { getAuthUser, getJwtSecret } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function handleExitImpersonation(req: NextRequest) {
  const currentUser = getAuthUser(req);
  if (!currentUser || (!currentUser.isImpersonated && currentUser.role !== "SUPER_ADMIN")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const targetEmail = currentUser.impersonatorEmail || process.env.SUPER_ADMIN_EMAIL;
  let superAdminUser = targetEmail
    ? await prisma.user.findFirst({ where: { email: targetEmail, role: "SUPER_ADMIN" } })
    : null;

  if (!superAdminUser) {
    superAdminUser = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN" },
    });
  }

  if (!superAdminUser) {
    return NextResponse.json({ error: "Super admin account not found" }, { status: 404 });
  }

  const superToken = jwt.sign(
    {
      id: superAdminUser.id,
      email: superAdminUser.email,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    },
    getJwtSecret(),
    { expiresIn: "1d" }
  );

  const response = req.method === "GET"
    ? NextResponse.redirect(new URL("/tenants", req.url))
    : NextResponse.json({ success: true, redirectUrl: "/tenants" });

  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  response.cookies.set("token", superToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "strict",
    maxAge: 60 * 60 * 24,
    path: "/",
  });

  return response;
}

export async function GET(req: NextRequest) {
  return handleExitImpersonation(req);
}

export async function POST(req: NextRequest) {
  return handleExitImpersonation(req);
}
