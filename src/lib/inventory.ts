export type StockStatus = "out" | "low" | "in";

export function getStockStatus(stock: number, reorderLevel: number): StockStatus {
  if (stock <= 0) return "out";
  return reorderLevel > 0 && stock <= reorderLevel ? "low" : "in";
}

export function applyStockChange(stock: number, change: number): number {
  if (!Number.isFinite(stock) || !Number.isFinite(change) || change === 0) {
    throw new Error("Enter a valid, non-zero stock change.");
  }
  const next = Number((stock + change).toFixed(3));
  if (next < 0) throw new Error("Stock cannot be reduced below zero.");
  return next;
}

export function validateReturnQuantity(
  purchased: number,
  alreadyReturned: number,
  requested: number,
): void {
  if (!Number.isFinite(requested) || requested <= 0) {
    throw new Error("Return quantity must be greater than zero.");
  }
  if (alreadyReturned < 0 || alreadyReturned + requested > purchased) {
    throw new Error("Return quantity exceeds the remaining purchased quantity.");
  }
}
