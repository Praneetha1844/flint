export function invoiceTotal(items) {
  const total = items.reduce((sum, i) => sum + i.cents, 0);
  return "Total: $" + (total / 100).toFixed(2);
}
