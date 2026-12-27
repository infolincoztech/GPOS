import prisma from "@/lib/prisma";

export const PRODUCT_LIST_SELECT = {
  id: true,
  name: true,
  price: true,
  costPrice: true,
  sku: true,
  barcode: true,
  description: true,
  image: true,
  sizes: true,
  formula: true,
  type: true,
  stock: true,
  minStock: true,
  unit: true,
  categoryId: true,
  category: { select: { id: true, name: true } },
  batches: {
    select: { id: true, batchNumber: true, quantity: true, expiryDate: true },
    orderBy: { expiryDate: "asc" as const },
  },
  dealItems: {
    select: {
      id: true,
      productId: true,
      categoryId: true,
      sizeName: true,
      quantity: true,
      product: { select: { id: true, name: true, sizes: true } },
      category: { select: { id: true, name: true } },
    },
  },
};

export const POS_PRODUCT_SELECT = {
  id: true,
  name: true,
  price: true,
  costPrice: true,
  sku: true,
  barcode: true,
  sizes: true,
  formula: true,
  type: true,
  stock: true,
  minStock: true,
  unit: true,
  categoryId: true,
  category: { select: { id: true, name: true } },
  dealItems: {
    select: {
      id: true,
      productId: true,
      categoryId: true,
      sizeName: true,
      quantity: true,
      product: { select: { id: true, name: true, sizes: true } },
      category: { select: { id: true, name: true } },
    },
  },
};

/**
 * Loads POS catalog without transferring legacy base64 data: image blobs.
 * Storage URLs (https://...) are returned inline; data: URIs are flagged for lazy hydration.
 */
export async function fetchPosProducts(tenantId: string) {
  const [products, imageRows] = await Promise.all([
    prisma.product.findMany({
      where: { tenantId },
      select: POS_PRODUCT_SELECT,
      orderBy: { name: "asc" },
    }),
    prisma.$queryRaw<Array<{ id: string; image: string | null; hasDataImage: boolean }>>`
      SELECT id,
             CASE WHEN image LIKE 'data:%' THEN NULL ELSE image END AS image,
             (image LIKE 'data:%') AS "hasDataImage"
      FROM "Product"
      WHERE "tenantId" = ${tenantId} AND image IS NOT NULL
    `,
  ]);

  const imgMap = new Map(imageRows.map((r) => [r.id, r]));
  return products.map((p) => {
    const img = imgMap.get(p.id);
    return {
      ...p,
      image: img?.image ?? null,
      ...(img?.hasDataImage ? { hasDataImage: true } : {}),
    };
  });
}
