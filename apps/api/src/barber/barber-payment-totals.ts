export const FINANCIAL_STATUSES = [
  'PENDING',
  'PARTIALLY_PAID',
  'PAID',
  'REFUNDED',
] as const;

export function paymentTotals(
  dueCents: number,
  grossCents: number,
  refundedCents: number,
) {
  const netCents = grossCents - refundedCents;
  const balanceCents = dueCents - netCents;
  const status =
    grossCents > 0 && netCents === 0
      ? 'REFUNDED'
      : balanceCents === 0
        ? 'PAID'
        : netCents > 0
          ? 'PARTIALLY_PAID'
          : 'PENDING';
  return {
    dueCents,
    grossCents,
    refundedCents,
    netCents,
    balanceCents,
    status,
    currency: 'EUR' as const,
  };
}

export const financialAggregate = `
  SELECT min(due_cents) AS due,
    coalesce(sum(amount_cents) FILTER (WHERE kind='PAYMENT'), 0) AS gross,
    coalesce(sum(amount_cents) FILTER (WHERE kind='REFUND'), 0) AS refunded
  FROM barber_payment_movements
  WHERE organization_id=appointment.organization_id AND appointment_id=appointment.id
`;
