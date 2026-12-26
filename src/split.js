// RemitSplit core: split an invoice into exact shares (integer stroops, no float drift)
// and verify on Stellar Horizon that each share was actually paid (memo = invoice id).
export const STROOPS_PER_XLM = 10_000_000n;

// Parse a decimal XLM amount into integer stroops exactly, from its string form.
// No Number arithmetic anywhere: "0.1" is 1,000,000 stroops, never 999,999.99….
// Rejects exponent notation, signs, empty strings, and more than 7 decimal
// places (Stellar amounts cannot express an eighth decimal place).
export function xlmToStroops(amount) {
  const text = String(amount).trim();
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(text);
  if (!match) throw new Error(`invalid XLM amount: ${JSON.stringify(amount)}`);
  const whole = BigInt(match[1]) * STROOPS_PER_XLM;
  const fraction = BigInt((match[2] ?? "").padEnd(7, "0") || "0");
  return whole + fraction;
}

export function stroopsToXlm(stroops) {
  const value = BigInt(stroops);
  const whole = value / STROOPS_PER_XLM;
  const fraction = (value % STROOPS_PER_XLM).toString().padStart(7, "0");
  return `${whole}.${fraction}`;
}

export function splitInvoice(totalXlm, payers) {
  if (!Array.isArray(payers) || payers.length === 0) throw new Error("need at least one payer");
  if (new Set(payers).size !== payers.length) throw new Error("duplicate payer in split");
  const total = xlmToStroops(totalXlm);
  if (total <= 0n) throw new Error("total must be positive");
  const n = BigInt(payers.length);
  const base = total / n;
  let remainder = total - base * n; // first `remainder` payers pay 1 extra stroop
  return payers.map((payer) => {
    const extra = remainder > 0n ? 1n : 0n;
    if (remainder > 0n) remainder -= 1n;
    const stroops = base + extra;
    return { payer, stroops: stroops.toString(), xlm: stroopsToXlm(stroops) };
  });
}

// Weighted split: payers carry positive integer weights (e.g. 2:1:1 for a
// double room plus two singles, or percentages as 50:30:20). Shares are
// allocated with the largest-remainder method in exact BigInt arithmetic:
// each payer first gets floor(total * weight / totalWeight) stroops, then the
// leftover stroops go one each to the largest fractional remainders, ties
// broken by payer order. Shares therefore always sum to the total exactly,
// and no share is ever more than 1 stroop from its exact proportional value.
export function splitWeightedInvoice(totalXlm, entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("need at least one payer");
  const payers = entries.map((e) => e?.payer);
  if (payers.some((p) => p === undefined || p === null || p === "")) throw new Error("every entry needs a payer");
  if (new Set(payers).size !== payers.length) throw new Error("duplicate payer in split");
  const weights = entries.map((e) => {
    const w = e.weight;
    if (typeof w === "bigint") {
      if (w <= 0n) throw new Error("weight must be a positive integer");
      return w;
    }
    if (!Number.isSafeInteger(w) || w <= 0) throw new Error("weight must be a positive integer");
    return BigInt(w);
  });
  const total = xlmToStroops(totalXlm);
  if (total <= 0n) throw new Error("total must be positive");
  const totalWeight = weights.reduce((a, w) => a + w, 0n);
  const rows = entries.map((e, i) => {
    const exact = total * weights[i]; // numerator over totalWeight
    return { payer: e.payer, weight: weights[i], stroops: exact / totalWeight, remainder: exact % totalWeight, order: i };
  });
  let leftover = total - rows.reduce((a, r) => a + r.stroops, 0n);
  const byRemainder = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.order - b.order : a.remainder > b.remainder ? -1 : 1,
  );
  for (const row of byRemainder) {
    if (leftover <= 0n) break;
    row.stroops += 1n;
    leftover -= 1n;
  }
  return rows.map((r) => ({
    payer: r.payer,
    weight: r.weight.toString(),
    stroops: r.stroops.toString(),
    xlm: stroopsToXlm(r.stroops),
  }));
}

export function invoiceMemo(invoiceId) {
  const id = String(invoiceId ?? "").trim();
  if (!id) throw new Error("invoice id must not be empty");
  const memo = `RS:${id}`;
  // Stellar text memos are capped at 28 bytes; keep ids ASCII so length == bytes.
  if (!/^[\x20-\x7e]+$/.test(memo)) throw new Error("invoice id must be printable ASCII");
  if (memo.length > 28) throw new Error("invoice id too long for Stellar text memo (max 25 chars)");
  return memo;
}

// Given Horizon payment records for the receiver account, decide who has paid their share.
// Only native payments carrying this invoice's memo count; partial payments from the
// same payer accumulate, and malformed records are ignored rather than crashing.
export function reconcile(shares, payments, invoiceId) {
  const memo = invoiceMemo(invoiceId);
  const paidBy = new Map();
  for (const p of payments ?? []) {
    if (!p || p.type !== "payment" || p.asset_type !== "native") continue;
    if (p.memo !== memo || !p.from) continue;
    let stroops;
    try {
      stroops = xlmToStroops(p.amount);
    } catch {
      continue;
    }
    paidBy.set(p.from, (paidBy.get(p.from) ?? 0n) + stroops);
  }
  return shares.map((s) => {
    const owed = BigInt(s.stroops);
    const paid = paidBy.get(s.payer) ?? 0n;
    const remaining = owed > paid ? owed - paid : 0n;
    return {
      ...s,
      paidStroops: paid.toString(),
      remainingStroops: remaining.toString(),
      remainingXlm: stroopsToXlm(remaining),
      settled: paid >= owed,
    };
  });
}
