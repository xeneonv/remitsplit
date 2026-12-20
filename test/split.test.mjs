import { test } from "node:test";
import assert from "node:assert";
import { splitInvoice, reconcile, invoiceMemo } from "../src/split.js";

test("shares sum exactly to total, remainder distributed by stroop", () => {
  const shares = splitInvoice("10", ["A", "B", "C"]);
  const sum = shares.reduce((a, s) => a + BigInt(s.stroops), 0n);
  assert.equal(sum, 100_000_000n);
  assert.equal(shares[0].xlm, "3.3333334");
  assert.equal(shares[2].xlm, "3.3333333");
});

test("reconcile only counts native payments with the invoice memo", () => {
  const shares = splitInvoice("9", ["A", "B", "C"]);
  const payments = [
    { type: "payment", asset_type: "native", from: "A", amount: "3.0000000", memo: "RS:INV1" },
    { type: "payment", asset_type: "native", from: "B", amount: "3.0000000", memo: "RS:OTHER" },
    { type: "payment", asset_type: "credit_alphanum4", from: "C", amount: "3.0000000", memo: "RS:INV1" },
  ];
  const r = reconcile(shares, payments, "INV1");
  assert.deepEqual(r.map((x) => x.settled), [true, false, false]);
});

test("memo length guard", () => {
  assert.equal(invoiceMemo("INV1"), "RS:INV1");
  assert.throws(() => invoiceMemo("x".repeat(26)));
});
