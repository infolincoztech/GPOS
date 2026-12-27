import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireTenantUser } from "@/lib/auth";
import {
  formatLedgerDescription,
  parseNonNegativeAmount,
  summarizeSupplierLedger,
} from "@/lib/supplier";

const createSupplierSchema = z.object({
  name: z.string().trim().min(1).max(200),
  contact: z.string().trim().max(100).optional().nullable(),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  initialAmount: z.union([z.number(), z.string()]).optional().nullable(),
  initialPaid: z.union([z.number(), z.string()]).optional().nullable(),
  invoiceNo: z.string().trim().max(100).optional().nullable(),
  initialDescription: z.string().trim().max(500).optional().nullable(),
  paymentMethod: z.string().trim().max(50).optional().nullable(),
});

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
    const parsed = createSupplierSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid supplier details", issues: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      name: cleanName,
      contact,
      email,
      address,
      initialAmount,
      initialPaid,
      invoiceNo,
      initialDescription,
      paymentMethod,
    } = parsed.data;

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
    return NextResponse.json({ error: "Failed to create supplier" }, { status: 500 });
  }
}
