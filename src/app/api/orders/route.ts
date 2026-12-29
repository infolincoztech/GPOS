import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  getCached,
  setCached,
  invalidateTenantCache,
  getIdempotentResponse,
  setIdempotentResponse,
} from "@/lib/cache";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const JWT_SECRET = process.env.JWT_SECRET!;

const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().positive().max(100000),
  price: z.coerce.number().min(0).max(100000000),
  notes: z.string().max(500).nullable().optional(),
});

const createOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1).max(500),
  totalAmount: z.coerce.number().min(0).max(100000000),
  paymentMethod: z.string().min(1).max(50),
  customerId: z.string().nullable().optional(),
  discount: z.coerce.number().min(0).max(100000000).optional(),
  tax: z.coerce.number().min(0).max(100000000).optional(),
  deliveryCharges: z.coerce.number().min(0).max(100000000).optional(),
  orderType: z.string().max(50).optional(),
  tableId: z.string().nullable().optional(),
  riderName: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  status: z.enum(["PENDING", "PREPARING", "READY", "COMPLETED", "CANCELLED"]).optional(),
  paymentStatus: z.enum(["UNPAID", "PARTIAL", "PAID", "REFUNDED"]).optional(),
  specialInstructions: z.string().max(1000).nullable().optional(),
});

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function incrementVariantStock(tx: any, productId: string, variantName: string, qtyToAdd: number) {
  const prod = await tx.product.findUnique({
    where: { id: productId },
  });
  if (!prod) return;

  if (prod.sizes) {
    const sizesList = typeof prod.sizes === "string" ? JSON.parse(prod.sizes) : prod.sizes;
    if (Array.isArray(sizesList)) {
      let found = false;
      const updatedSizes = sizesList.map((sz: any) => {
        if (sz.sizeName === variantName) {
          found = true;
          const currentStock = parseInt(sz.stock || "0");
          return { ...sz, stock: String(currentStock + qtyToAdd) };
        }
        return sz;
      });

      if (found) {
        await tx.product.update({
          where: { id: productId },
          data: {
            sizes: updatedSizes,
            stock: { increment: qtyToAdd },
          },
        });
        return;
      }
    }
  }

  await tx.product.update({
    where: { id: productId },
    data: { stock: { increment: qtyToAdd } },
  });
}

async function decrementVariantStock(tx: any, prod: any, variantName: string, qtyToDeduct: number) {
  if (!prod) return;

  if (prod.sizes) {
    const sizesList = typeof prod.sizes === "string" ? JSON.parse(prod.sizes) : prod.sizes;
    if (Array.isArray(sizesList)) {
      let found = false;
      const updatedSizes = sizesList.map((sz: any) => {
        if (sz.sizeName === variantName) {
          found = true;
          const currentStock = parseInt(sz.stock || "0");
          return { ...sz, stock: String(Math.max(0, currentStock - qtyToDeduct)) };
        }
        return sz;
      });

      if (found) {
        await tx.product.update({
          where: { id: prod.id },
          data: {
            sizes: updatedSizes,
            stock: { decrement: qtyToDeduct },
          },
        });
        return;
      }
    }
  }

  await tx.product.update({
    where: { id: prod.id },
    data: { stock: { decrement: qtyToDeduct } },
  });
}

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get("token")?.value;
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded: any = jwt.verify(token, JWT_SECRET);
    const { tenantId } = decoded;
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(200, parseInt(searchParams.get("limit") || "20"));
    const status = searchParams.get("status");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const showClosed = searchParams.get("showClosed");
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (status) where.status = status;

    if (showClosed === "true") {
      where.isClosed = true;
    } else if (showClosed === "false") {
      where.isClosed = false;
    } else if (showClosed === "all") {
      // Show both closed and active orders
    } else if (startDate || endDate) {
      // Show both closed and active orders when filtering by date/month
    } else {
      where.isClosed = false;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate + "T00:00:00.000Z");
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate + "T23:59:59.999Z");
      }
    }

    const cacheKey = `tenant:${tenantId}:orders:${searchParams.toString()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) return NextResponse.json(cached);

    const [orders, total, tenant] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: { include: { product: { select: { name: true } } } },
          user: { select: { name: true } },
          customer: { select: { name: true, phone: true } },
          table: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.order.count({ where }),
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          name: true,
          logoUrl: true,
          ntn: true,
          strn: true,
          receiptAddressString: true,
          receiptWhatsAppString: true,
          receiptEasyPaisaString: true,
          receiptJazzCashString: true,
          receiptRaastString: true,
          receiptBankString: true,
          cashierPrinterIp: true,
          cashierPrinterPort: true,
        },
      }),
    ]);

    const payload = { orders, total, page, limit, tenant };
    setCached(cacheKey, payload, 15000);
    return NextResponse.json(payload);
  } catch (error: any) {
    console.error("GET /api/orders error:", error);
    return NextResponse.json({ error: "Failed to load orders" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get("token")?.value;
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded: any = jwt.verify(token, JWT_SECRET);
    const { tenantId, id: userId } = decoded;

    // 1. Sliding-Window Rate Limiting per Tenant (protects DB pool under massive spikes)
    const rateCheck = checkRateLimit(`order-post:${tenantId}`, 180, 60000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Too many checkout requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rateCheck.retryAfterSec) } }
      );
    }

    // 2. Idempotency Guard (prevents duplicate orders when mobile clients retry on flaky networks)
    const idempotencyKey = req.headers.get("x-idempotency-key");
    const existingResponse = getIdempotentResponse(tenantId, idempotencyKey);
    if (existingResponse) {
      return NextResponse.json(existingResponse);
    }

    const parsed = createOrderSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order payload", issues: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      items,
      totalAmount,
      paymentMethod,
      customerId,
      discount,
      tax,
      deliveryCharges,
      orderType,
      tableId,
      riderName,
      notes,
      status,
      paymentStatus,
      specialInstructions,
    } = parsed.data;

    // Get the user's branch
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { tenant: { include: { branches: { take: 1 } } } },
    });

    const branchId = user?.branchId || user?.tenant?.branches?.[0]?.id;
    if (!branchId) {
      return NextResponse.json({ error: "No branch found for this user" }, { status: 400 });
    }

    // Verify optional customer & table belong to this tenant
    if (customerId) {
      const cust = await prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } });
      if (!cust) return NextResponse.json({ error: "Customer not found" }, { status: 400 });
    }
    const cleanTableId = tableId && tableId !== "none" && tableId !== "" ? tableId : null;
    if (cleanTableId) {
      const tbl = await prisma.table.findFirst({
        where: { id: cleanTableId, branch: { tenantId } },
        select: { id: true },
      });
      if (!tbl) return NextResponse.json({ error: "Table not found" }, { status: 400 });
    }

    // 3. Batch-fetch all referenced products scoped to tenant (eliminates N+1 and cross-tenant IDOR)
    const productIds = Array.from(new Set<string>(items.map((i) => i.productId)));
    const productsList = await prisma.product.findMany({
      where: { id: { in: productIds }, tenantId },
      include: { dealItems: { include: { product: true } } },
    });
    if (productsList.length !== productIds.length) {
      return NextResponse.json({ error: "One or more products were not found" }, { status: 400 });
    }
    const productMap = new Map<string, any>(productsList.map((p) => [p.id, p]));

    const result = await prisma.$transaction(async (tx: any) => {
      const order = await tx.order.create({
        data: {
          totalAmount,
          discount: discount ?? 0,
          tax: tax ?? 0,
          deliveryCharges: deliveryCharges ?? 0,
          specialInstructions: specialInstructions || null,
          paymentMethod,
          orderType: orderType || "RETAIL",
          status: status || "COMPLETED",
          paymentStatus: paymentStatus || "PAID",
          riderName: riderName || null,
          notes: notes || null,
          userId,
          tenantId,
          branchId,
          customerId: customerId || null,
          tableId: cleanTableId,
          items: {
            create: items.map((item: any) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: item.price,
              notes: item.notes || null,
            })),
          },
        },
      });

      // Update stock for each product using pre-fetched productMap
      for (const item of items) {
        const prod = productMap.get(item.productId);

        if (prod?.type === "DEAL" && prod.dealItems && prod.dealItems.length > 0) {
          for (const di of prod.dealItems) {
            let actualProductId = di.productId;
            let variantName = "";

            if (!actualProductId && di.categoryId) {
              const catProds = await tx.product.findMany({
                where: { categoryId: di.categoryId, tenantId },
              });
              for (const p of catProds) {
                if (item.notes && item.notes.toLowerCase().includes(p.name.toLowerCase())) {
                  actualProductId = p.id;
                  const regex = new RegExp(`${escapeRegExp(p.name)}\\s*\\(([^)]+)\\)`, "i");
                  const match = item.notes.match(regex);
                  if (match) {
                    variantName = match[1].trim();
                  }
                  break;
                }
              }
            } else if (item.notes && di.product) {
              if (item.notes.toLowerCase().includes(di.product.name.toLowerCase())) {
                const regex = new RegExp(`${escapeRegExp(di.product.name)}\\s*\\(([^)]+)\\)`, "i");
                const match = item.notes.match(regex);
                if (match) {
                  variantName = match[1].trim();
                }
              }
            }

            if (actualProductId) {
              if (variantName) {
                const targetProd = productMap.get(actualProductId) || (await tx.product.findUnique({ where: { id: actualProductId } }));
                await decrementVariantStock(tx, targetProd, variantName, di.quantity * item.quantity);
              } else {
                await tx.product.update({
                  where: { id: actualProductId },
                  data: { stock: { decrement: di.quantity * item.quantity } },
                });
              }
            }
          }
        } else {
          if (item.notes) {
            await decrementVariantStock(tx, prod, item.notes, item.quantity);
          } else {
            await tx.product.update({
              where: { id: item.productId },
              data: { stock: { decrement: item.quantity } },
            });
          }
        }
      }

      if (tableId && tableId !== "none" && tableId !== "") {
        const nextTableStatus = (status || "COMPLETED") === "COMPLETED" ? "AVAILABLE" : "OCCUPIED";
        await tx.table.update({
          where: { id: tableId },
          data: {
            status: nextTableStatus,
            isFree: nextTableStatus === "AVAILABLE",
          },
        });
      }

      return order;
    });

    setIdempotentResponse(tenantId, idempotencyKey, result);
    invalidateTenantCache(tenantId);
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("POST /api/orders error:", error);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}
