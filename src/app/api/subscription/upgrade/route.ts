import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const admin = requireSuperAdmin(req);
  if (!admin) return NextResponse.json({ error: "Forbidden: Super admin required" }, { status: 403 });

  try {
    const { planId, tenantId: bodyTenantId } = await req.json();
    if (!planId) return NextResponse.json({ error: "planId is required" }, { status: 400 });

    const tenantId = bodyTenantId || admin.tenantId;
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });

    // Check plan exists
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    // Upsert subscription
    const existing = await prisma.subscription.findUnique({ where: { tenantId } });

    let subscription;
    if (existing) {
      subscription = await prisma.subscription.update({
        where: { tenantId },
        data: {
          planId,
          status: "ACTIVE",
          startDate: new Date(),
          endDate: new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
        },
        include: { plan: true },
      });
    } else {
      subscription = await prisma.subscription.create({
        data: {
          tenantId,
          planId,
          status: "ACTIVE",
          startDate: new Date(),
          endDate: new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
        },
        include: { plan: true },
      });
    }

    // Update tenant modules to match new plan
    const planModules = await prisma.planModule.findMany({ where: { planId } });
    await prisma.tenantModule.deleteMany({ where: { tenantId } });
    if (planModules.length > 0) {
      await prisma.tenantModule.createMany({
        data: planModules.map((pm) => ({ tenantId, moduleId: pm.moduleId })),
        skipDuplicates: true,
      });
    }

    return NextResponse.json({ success: true, subscription });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
