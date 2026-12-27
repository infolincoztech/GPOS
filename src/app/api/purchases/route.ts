import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireTenantUser } from "@/lib/auth";
import { invalidateTenantCache } from "@/lib/cache";
import {
  formatLedgerDescription,
  parseNonNegativeAmount,
  roundMoney,
} from "@/lib/supplier";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = requireTenantUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const purchases = await prisma.purchase.findMany({
      where: { tenantId: user.tenantId },
      include: {
        supplier: true,
        items: {
          include: {
            product: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(purchases);
  } catch (error: any) {
    console.error("GET Purchases Error:", error);
    return NextResponse.json({ error: "Failed to load purchases" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = requireTenantUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { supplierId, invoiceNo, items, paidAmount, paymentMethod, description } =
      await req.json();

    if (!supplierId) {
      return NextResponse.json({ error: "Supplier is required" }, { status: 400 });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "At least one purchase item is required" }, { status: 400 });
    }

    const paid = parseNonNegativeAmount(paidAmount);
    if (paid === null) {
      return NextResponse.json({ error: "Paid amount must be a valid non-negative number" }, { status: 400 });
    }

    // Verify supplier belongs to tenant
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, tenantId: user.tenantId },
      select: { id: true },
    });
    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    // Validate items & resolve productId or productName within tenant
    const explicitProductIds = Array.from(
      new Set<string>(
        items.filter((item: any) => item.productId).map((item: any) => String(item.productId))
      )
    );

    const ownedProducts = explicitProductIds.length
      ? await prisma.product.findMany({
          where: { id: { in: explicitProductIds }, tenantId: user.tenantId },
          select: { id: true },
        })
      : [];
    const ownedSet = new Set(ownedProducts.map((p) => p.id));

    let totalAmount = 0;
    for (const item of items) {
      const hasName = typeof item.productName === "string" && item.productName.trim().length > 0;
      if (item.productId) {
        if (!ownedSet.has(item.productId)) {
          return NextResponse.json({ error: "One or more selected products were not found" }, { status: 400 });
        }
      } else if (!hasName) {
        return NextResponse.json({ error: "Each item needs a product name" }, { status: 400 });
      }
      const qty = Number(item.quantity);
      const cost = Number(item.costPrice);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
        return NextResponse.json({ error: "Each item needs quantity > 0 and cost price >= 0" }, { status: 400 });
      }
      totalAmount += qty * cost;
    }
    totalAmount = roundMoney(totalAmount);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Purchase
      const purchase = await tx.purchase.create({
        data: {
          supplierId,
          invoiceNo: invoiceNo?.trim() || null,
          totalAmount,
          tenantId: user.tenantId,
        },
      });

      const resolvedByName = new Map<string, string>();

      // 2. Create Purchase Items and update stocks & batches
      for (const item of items) {
        const qty = Number(item.quantity);
        const cost = Number(item.costPrice);
        const exp = item.expiryDate ? new Date(item.expiryDate) : null;

        let targetProductId: string = item.productId || "";
        let createdNew = false;

        if (!targetProductId) {
          const cleanName = String(item.productName).trim();
          const key = cleanName.toLowerCase();
          const cachedId = resolvedByName.get(key);
          if (cachedId) {
            targetProductId = cachedId;
          } else {
            const existing = await tx.product.findFirst({
              where: {
                tenantId: user.tenantId,
                name: { equals: cleanName, mode: "insensitive" },
              },
              select: { id: true },
            });
            if (existing) {
              targetProductId = existing.id;
            } else {
              // shortcut: new product's initial selling price defaults to costPrice, update in Inventory later
              const created = await tx.product.create({
                data: {
                  name: cleanName,
                  costPrice: cost,
                  price: cost,
                  stock: qty,
                  tenantId: user.tenantId,
                },
                select: { id: true },
              });
              targetProductId = created.id;
              createdNew = true;
            }
            resolvedByName.set(key, targetProductId);
          }
        }

        await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            productId: targetProductId,
            quantity: qty,
            costPrice: cost,
            batchNumber: item.batchNumber || null,
            expiryDate: exp,
          },
        });

        // 3. Update Product Stock and Cost Price (skip increment if newly created with stock: qty)
        if (!createdNew) {
          await tx.product.update({
            where: { id: targetProductId, tenantId: user.tenantId },
            data: {
              stock: { increment: qty },
              costPrice: cost,
            },
          });
        }

        // 4. Create Stock Movement
        await tx.stockMovement.create({
          data: {
            type: "IN",
            quantity: qty,
            notes: `Purchase Supply Invoice ${invoiceNo || "N/A"}`,
            productId: targetProductId,
          },
        });

        // 5. Manage Batch
        if (item.batchNumber) {
          const existingBatch = await tx.batch.findFirst({
            where: {
              productId: targetProductId,
              batchNumber: item.batchNumber,
            },
          });

          if (existingBatch) {
            await tx.batch.update({
              where: { id: existingBatch.id },
              data: {
                quantity: { increment: qty },
                expiryDate: exp,
              },
            });
          } else {
            await tx.batch.create({
              data: {
                batchNumber: item.batchNumber,
                expiryDate: exp,
                productId: targetProductId,
                quantity: qty,
              },
            });
          }
        }
      }

      // 6. Create Supplier Ledger Entry (Credit/Purchase Amount)
      await tx.supplierLedger.create({
        data: {
          supplierId,
          amount: totalAmount, // credit balance (company owes supplier)
          type: "PURCHASE",
          description: formatLedgerDescription(
            description?.trim() || "Purchase Inward Supply",
            { invoiceNo }
          ),
          tenantId: user.tenantId,
        },
      });

      // 7. Optional immediate payment made at purchase time
      if (paid > 0) {
        await tx.supplierLedger.create({
          data: {
            supplierId,
            amount: -paid,
            type: "PAYMENT",
            description: formatLedgerDescription("Payment on purchase", {
              invoiceNo,
              paymentMethod,
            }),
            tenantId: user.tenantId,
          },
        });
      }

      return purchase;
    });

    invalidateTenantCache(user.tenantId);
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("POST Purchase Error:", error);
    return NextResponse.json({ error: "Failed to record purchase" }, { status: 500 });
  }
}
