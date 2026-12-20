// RemitSplit core: split an invoice into exact shares (integer stroops, no float drift)
// and verify on Stellar Horizon that each share was actually paid (memo = invoice id).
export const STROOPS_PER_XLM = 10_000_000n;

export function splitInvoice(totalXlm, payers) {
  if (!Array.isArray(payers) || payers.length === 0) throw new Error("need at least one payer");
  const total = BigInt(Math.round(Number(totalXlm) * 1e7));
  if (total <= 0n) throw new Error("total must be positive");
  const n = BigInt(payers.length);
  const base = total / n;
  let remainder = total - base * n; // first `remainder` payers pay 1 extra stroop
  return payers.map((payer) => {
    const extra = remainder > 0n ? 1n : 0n;
    if (remainder > 0n) remainder -= 1n;
    const stroops = base + extra;
    return { payer, stroops: stroops.toString(), xlm: (Number(stroops) / 1e7).toFixed(7) };
  });
}

export function invoiceMemo(invoiceId) {
  const memo = `RS:${invoiceId}`;
  if (memo.length > 28) throw new Error("invoice id too long for Stellar text memo (max 25 chars)");
  return memo;
}

// Given Horizon payment records for the receiver account, decide who has paid their share.
export function reconcile(shares, payments, invoiceId) {
  const memo = invoiceMemo(invoiceId);
  const paidBy = new Map();
  for (const p of payments) {
    if (p.type !== "payment" || p.asset_type !== "native") continue;
    if (p.memo !== memo) continue;
    const stroops = BigInt(Math.round(Number(p.amount) * 1e7));
    paidBy.set(p.from, (paidBy.get(p.from) ?? 0n) + stroops);
  }
  return shares.map((s) => {
    const paid = paidBy.get(s.payer) ?? 0n;
    return { ...s, paidStroops: paid.toString(), settled: paid >= BigInt(s.stroops) };
  });
}
