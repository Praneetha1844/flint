import { formatPrice } from "./format.js";

export function invoiceTotal(items) {
  const total = items.reduce((sum, i) => sum + i.cents, 0);
  return "Total: " + formatPrice(total);
}
