import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireTenantUser } from "@/lib/auth";
import {
  formatLedgerDescription,
  parseNonNegativeAmount,
  roundMoney,
} from "@/lib/supplier";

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
      select: { id: true },
    });
    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const ledger = await prisma.supplierLedger.findMany({
      where: {
        supplierId: id,
        tenantId: user.tenantId,
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(ledger);
  } catch (error: any) {
    console.error("GET Supplier Ledger Error:", error);
    return NextResponse.json({ error: "Failed to load ledger history" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const supplier = await prisma.supplier.findFirst({
      where: { id, tenantId: user.tenantId },
      select: { id: true },
    });
    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const { type = "PAYMENT", amount, paidAmount, description, invoiceNo, paymentMethod } =
      await req.json();

    const amt = parseNonNegativeAmount(amount);
    if (amt === null || amt <= 0) {
      return NextResponse.json({ error: "Valid positive amount is required" }, { status: 400 });
    }

    if (type === "PURCHASE") {
      const paid = parseNonNegativeAmount(paidAmount);
      if (paid === null) {
        return NextResponse.json({ error: "Paid amount must be a valid non-negative number" }, { status: 400 });
      }

      const entries = await prisma.$transaction(async (tx) => {
        const purchaseEntry = await tx.supplierLedger.create({
          data: {
            supplierId: id,
            amount: amt,
            type: "PURCHASE",
            description: formatLedgerDescription(
              description?.trim() || "Purchase from supplier",
              { invoiceNo }
            ),
            tenantId: user.tenantId,
          },
        });

        let paymentEntry = null;
        if (paid > 0) {
          paymentEntry = await tx.supplierLedger.create({
            data: {
              supplierId: id,
              amount: -paid,
              type: "PAYMENT",
              description: formatLedgerDescription(
                description?.trim() ? `Payment for ${description.trim()}` : "Payment on purchase",
                { invoiceNo, paymentMethod }
              ),
              tenantId: user.tenantId,
            },
          });
        }

        return {
          purchaseEntry,
          paymentEntry,
          remainingForBill: roundMoney(amt - paid),
        };
      });

      return NextResponse.json(entries, { status: 201 });
    }

    if (type !== "PAYMENT") {
      return NextResponse.json({ error: "Invalid ledger entry type" }, { status: 400 });
    }

    const ledgerEntry = await prisma.supplierLedger.create({
      data: {
        supplierId: id,
        amount: -amt,
        type: "PAYMENT",
        description: formatLedgerDescription(
          description?.trim() || "Payment made to supplier",
          { invoiceNo, paymentMethod }
        ),
        tenantId: user.tenantId,
      },
    });

    return NextResponse.json(ledgerEntry, { status: 201 });
  } catch (error: any) {
    console.error("POST Supplier Ledger Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
