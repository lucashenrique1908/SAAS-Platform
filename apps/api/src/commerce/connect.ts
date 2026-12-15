// Only call with the beneficiary resolved by the server from the order.
export function connectAllocation(
  grossCents: number,
  beneficiary: { organizationId: string; account: string; enabled: boolean },
  organizationId: string,
) {
  if (!Number.isSafeInteger(grossCents) || grossCents <= 0) {
    throw new RangeError('Invalid amount');
  }
  if (
    !organizationId ||
    beneficiary.organizationId !== organizationId ||
    !beneficiary.enabled ||
    !/^acct_[a-zA-Z0-9]+$/.test(beneficiary.account)
  ) {
    throw new Error('Unavailable beneficiary');
  }
  const commissionCents = Number((BigInt(grossCents) + 25n) / 50n);
  return {
    account: beneficiary.account,
    grossCents,
    commissionCents,
    beforeProcessorFeesCents: grossCents - commissionCents,
  };
}
