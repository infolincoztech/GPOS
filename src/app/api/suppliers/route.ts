import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireTenantUser } from "@/lib/auth";
import {
  formatLedgerDescription,
  parseNonNegativeAmount,
  summarizeSupplierLedger,
} from "@/lib/supplier";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = requireTenantUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const suppliers = await prisma.supplier.findMany({
      where: { tenantId: user.tenantId },
      include: {
        ledger: {
          orderBy: { createdAt: "desc" },
        },
        _count: {
          select: { purchases: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const enriched = suppliers.map((s) => ({
      ...s,
      ...summarizeSupplierLedger(s.ledger),
    }));

    return NextResponse.json(enriched);
  } catch (error: any) {
    console.error("GET Suppliers Error:", error);
    return NextResponse.json({ error: "Failed to load suppliers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const {
      name,
      contact,
      email,
      address,
      initialAmount,
      initialPaid,
      invoiceNo,
      initialDescription,
      paymentMethod,
    } = await req.json();

    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName) {
      return NextResponse.json({ error: "Supplier name is required" }, { status: 400 });
    }

    const bought = parseNonNegativeAmount(initialAmount);
    const paid = parseNonNegativeAmount(initialPaid);
    if (bought === null || paid === null) {
      return NextResponse.json({ error: "Amounts must be valid non-negative numbers" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.create({
        data: {
          name: cleanName,
          contact: contact?.trim() || null,
          email: email?.trim() || null,
          address: address?.trim() || null,
          tenantId: user.tenantId,
        },
      });

      const ledgerEntries = [];
      if (bought > 0) {
        const entry = await tx.supplierLedger.create({
          data: {
            supplierId: supplier.id,
            amount: bought,
            type: "PURCHASE",
            description: formatLedgerDescription(
              initialDescription?.trim() || "Initial purchase balance",
              { invoiceNo }
            ),
            tenantId: user.tenantId,
          },
        });
        ledgerEntries.push(entry);
      }

      if (paid > 0) {
        const entry = await tx.supplierLedger.create({
          data: {
            supplierId: supplier.id,
            amount: -paid,
            type: "PAYMENT",
            description: formatLedgerDescription(
              bought > 0 ? "Initial payment to supplier" : "Advance payment to supplier",
              { invoiceNo, paymentMethod }
            ),
            tenantId: user.tenantId,
          },
        });
        ledgerEntries.push(entry);
      }

      return {
        ...supplier,
        ledger: ledgerEntries,
        ...summarizeSupplierLedger(ledgerEntries),
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    console.error("POST Supplier Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
