export function financeTotals(row: {
  received: string;
  refunded: string;
  spent: string;
}) {
  const net = BigInt(row.received) - BigInt(row.refunded);
  return { net: net.toString(), cash: (net - BigInt(row.spent)).toString() };
}
