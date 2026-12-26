import { test } from "node:test";
import assert from "node:assert";
import { splitInvoice, splitWeightedInvoice, reconcile, invoiceMemo, xlmToStroops, stroopsToXlm } from "../src/split.js";

test("shares sum exactly to total, remainder distributed by stroop", () => {
  const shares = splitInvoice("10", ["A", "B", "C"]);
  const sum = shares.reduce((a, s) => a + BigInt(s.stroops), 0n);
  assert.equal(sum, 100_000_000n);
  assert.equal(shares[0].xlm, "3.3333334");
  assert.equal(shares[2].xlm, "3.3333333");
});

test("amount parsing is exact decimal, never float", () => {
  assert.equal(xlmToStroops("0.1"), 1_000_000n);
  assert.equal(xlmToStroops("0.0000001"), 1n);
  assert.equal(xlmToStroops("123456789.1234567"), 1234567891234567n);
  assert.equal(stroopsToXlm(1n), "0.0000001");
  assert.equal(stroopsToXlm(xlmToStroops("10.5")), "10.5000000");
  for (const bad of ["", "-1", "1e3", "1.00000001", "abc", "1,000", ".5", "1."]) {
    assert.throws(() => xlmToStroops(bad), /invalid XLM amount/, bad);
  }
});

test("split edge cases: one payer, smallest total, many payers", () => {
  assert.deepEqual(splitInvoice("7.25", ["A"]).map((s) => s.xlm), ["7.2500000"]);
  // 3 stroops across 3 payers: one stroop each, nothing invented or lost.
  assert.deepEqual(splitInvoice("0.0000003", ["A", "B", "C"]).map((s) => s.stroops), ["1", "1", "1"]);
  const payers = Array.from({ length: 97 }, (_, i) => `P${i}`);
  const shares = splitInvoice("1000.0000001", payers);
  assert.equal(shares.reduce((a, s) => a + BigInt(s.stroops), 0n), xlmToStroops("1000.0000001"));
  const amounts = shares.map((s) => BigInt(s.stroops));
  assert.ok(amounts[0] - amounts.at(-1) <= 1n, "shares differ by at most 1 stroop");
});

test("split rejects empty, duplicate, and non-positive input", () => {
  assert.throws(() => splitInvoice("10", []), /at least one payer/);
  assert.throws(() => splitInvoice("10", ["A", "A"]), /duplicate payer/);
  assert.throws(() => splitInvoice("0", ["A"]), /positive/);
  assert.throws(() => splitInvoice("-5", ["A"]), /invalid XLM amount/);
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

test("reconcile accumulates partial payments and reports what remains", () => {
  const shares = splitInvoice("10", ["A", "B"]);
  const payments = [
    { type: "payment", asset_type: "native", from: "A", amount: "2.0000000", memo: "RS:INV2" },
    { type: "payment", asset_type: "native", from: "A", amount: "3.0000000", memo: "RS:INV2" },
    { type: "payment", asset_type: "native", from: "B", amount: "4.9999999", memo: "RS:INV2" },
    { type: "payment", asset_type: "native", from: "B", amount: "not-a-number", memo: "RS:INV2" },
    null,
  ];
  const r = reconcile(shares, payments, "INV2");
  assert.equal(r[0].settled, true);
  assert.equal(r[0].remainingStroops, "0");
  assert.equal(r[1].settled, false);
  assert.equal(r[1].remainingStroops, "1"); // one stroop short is not settled
  assert.equal(r[1].remainingXlm, "0.0000001");
});

test("memo length and charset guard", () => {
  assert.equal(invoiceMemo("INV1"), "RS:INV1");
  assert.equal(invoiceMemo("x".repeat(25)), `RS:${"x".repeat(25)}`);
  assert.throws(() => invoiceMemo("x".repeat(26)));
  assert.throws(() => invoiceMemo(""));
  assert.throws(() => invoiceMemo("inv-€"));
});

test("weighted split: 2:1:1 of 10 XLM is exact", () => {
  const shares = splitWeightedInvoice("10", [
    { payer: "A", weight: 2 },
    { payer: "B", weight: 1 },
    { payer: "C", weight: 1 },
  ]);
  assert.deepEqual(shares.map((s) => s.xlm), ["5.0000000", "2.5000000", "2.5000000"]);
  assert.equal(shares.reduce((a, s) => a + BigInt(s.stroops), 0n), 100_000_000n);
});

test("weighted split: largest remainder keeps the total exact to the stroop", () => {
  // 100 stroops at 1:2:3 -> exact 16.66../33.33../50, so A takes the leftover stroop.
  const shares = splitWeightedInvoice("0.0000100", [
    { payer: "A", weight: 1 },
    { payer: "B", weight: 2 },
    { payer: "C", weight: 3 },
  ]);
  assert.deepEqual(shares.map((s) => s.stroops), ["17", "33", "50"]);
  // Percentage-style weights on an awkward total still sum exactly.
  const pct = splitWeightedInvoice("123.4567891", [
    { payer: "A", weight: 50 },
    { payer: "B", weight: 30 },
    { payer: "C", weight: 20 },
  ]);
  assert.equal(pct.reduce((a, s) => a + BigInt(s.stroops), 0n), xlmToStroops("123.4567891"));
  // Equal weights reproduce the equal split, including remainder order.
  const equal = splitWeightedInvoice("10", [
    { payer: "A", weight: 1 },
    { payer: "B", weight: 1 },
    { payer: "C", weight: 1 },
  ]);
  assert.deepEqual(equal.map((s) => s.stroops), splitInvoice("10", ["A", "B", "C"]).map((s) => s.stroops));
});

test("weighted split rejects bad weights and duplicates, reconciles like equal shares", () => {
  assert.throws(() => splitWeightedInvoice("10", []), /at least one payer/);
  assert.throws(() => splitWeightedInvoice("10", [{ payer: "A", weight: 0 }]), /positive integer/);
  assert.throws(() => splitWeightedInvoice("10", [{ payer: "A", weight: -1 }]), /positive integer/);
  assert.throws(() => splitWeightedInvoice("10", [{ payer: "A", weight: 1.5 }]), /positive integer/);
  assert.throws(
    () => splitWeightedInvoice("10", [{ payer: "A", weight: 1 }, { payer: "A", weight: 2 }]),
    /duplicate payer/,
  );
  const shares = splitWeightedInvoice("10", [
    { payer: "A", weight: 3 },
    { payer: "B", weight: 1 },
  ]);
  const r = reconcile(
    shares,
    [{ type: "payment", asset_type: "native", from: "A", amount: "7.5000000", memo: "RS:INV3" }],
    "INV3",
  );
  assert.deepEqual(r.map((x) => x.settled), [true, false]);
  assert.equal(r[1].remainingXlm, "2.5000000");
});
