import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireTenantUser } from "@/lib/auth";
import { summarizeSupplierLedger } from "@/lib/supplier";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const supplier = await prisma.supplier.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        ledger: { orderBy: { createdAt: "desc" } },
        purchases: {
          orderBy: { createdAt: "desc" },
          include: {
            items: {
              include: { product: { select: { id: true, name: true, unit: true } } },
            },
          },
        },
      },
    });

    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...supplier,
      ...summarizeSupplierLedger(supplier.ledger),
    });
  } catch (error: any) {
    console.error("GET Supplier Error:", error);
    return NextResponse.json({ error: "Failed to load supplier details" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const existing = await prisma.supplier.findFirst({
      where: { id, tenantId: user.tenantId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const { name, contact, email, address } = await req.json();
    const cleanName = name !== undefined ? String(name).trim() : undefined;
    if (cleanName !== undefined && !cleanName) {
      return NextResponse.json({ error: "Supplier name cannot be empty" }, { status: 400 });
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: {
        ...(cleanName !== undefined ? { name: cleanName } : {}),
        ...(contact !== undefined ? { contact: contact?.trim() || null } : {}),
        ...(email !== undefined ? { email: email?.trim() || null } : {}),
        ...(address !== undefined ? { address: address?.trim() || null } : {}),
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PATCH Supplier Error:", error);
    return NextResponse.json({ error: "Failed to update supplier" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const existing = await prisma.supplier.findFirst({
      where: { id, tenantId: user.tenantId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    await prisma.supplier.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE Supplier Error:", error);
    return NextResponse.json({ error: "Failed to delete supplier" }, { status: 500 });
  }
}
