export interface LedgerLike {
  amount: number;
}

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function summarizeSupplierLedger(ledger: LedgerLike[] = []) {
  let totalBought = 0;
  let totalPaid = 0;
  for (const entry of ledger) {
    const amt = Number(entry.amount) || 0;
    if (amt >= 0) totalBought += amt;
    else totalPaid += Math.abs(amt);
  }
  const bought = roundMoney(totalBought);
  const paid = roundMoney(totalPaid);
  return {
    totalBought: bought,
    totalPaid: paid,
    remaining: roundMoney(bought - paid),
  };
}

export function parseNonNegativeAmount(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return roundMoney(num);
}

export function formatLedgerDescription(
  base: string,
  opts?: { invoiceNo?: string | null; paymentMethod?: string | null }
): string {
  const parts: string[] = [];
  const inv = opts?.invoiceNo?.trim();
  if (inv) parts.push(`Invoice ${inv}`);
  parts.push(base.trim());
  const method = opts?.paymentMethod?.trim();
  if (method) parts.push(`(${method.replace(/_/g, " ")})`);
  return parts.join(" — ");
}
