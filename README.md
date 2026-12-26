# RemitSplit — split invoices, settle on Stellar, verify from Horizon

Built for **Stellar Hacks: Full Orbit** (DoraHacks, deadline 29 Dec 2026 20:00 UTC).

**For judges, 60-second check:** open `index.html`, press the button — it is
prefilled with the real testnet invoice below and reconciles it live from
Horizon. Or run `npm install && npm test` (10 tests), then `npm run demo`
for a fresh end-to-end testnet settlement with free Friendbot XLM.

## The problem

Groups — roommates, teams, families receiving remittances — split a bill all
the time, then argue about who paid. The usual tools round each share in
floating point (shares stop summing to the total) and "proof of payment" is a
screenshot anyone can fake.

## What it does

1. **Exact split** — an invoice total is divided in integer stroops
   (1 XLM = 10,000,000 stroops), remainder distributed 1 stroop at a time.
   Amounts are parsed from their decimal string form with `BigInt` — no
   `Number` arithmetic anywhere — so shares always sum to the total exactly.
   Equal splits (`splitInvoice`) and weighted splits
   (`splitWeightedInvoice`, e.g. weights 2:1:1 or percentages 50:30:20)
   share the same core; weighted shares use the largest-remainder method,
   so no share is ever more than 1 stroop from its exact proportional
   value and the total is preserved to the stroop.
2. **On-chain settlement** — each payer sends their share as a native Stellar
   payment with memo `RS:<invoiceId>` to the receiver.
3. **Trustless reconciliation** — anyone can read the receiver's payments from
   Horizon, match memo + sender + amount, and see who has settled and exactly
   how many stroops remain. Partial payments accumulate; one stroop short is
   reported as not settled. No backend, no database, no trusting a screenshot.

Worked example — 10 XLM split three ways (the live demo below):

| Payer | Share (XLM) | Share (stroops) |
|---|---|---|
| 1 | 3.3333334 | 33,333,334 |
| 2 | 3.3333333 | 33,333,333 |
| 3 | 3.3333333 | 33,333,333 |
| **Total** | **10.0000000** | **100,000,000** |

## How to run

Requires Node 20+.

```bash
npm install
npm test        # 10 unit tests: exact parsing, equal + weighted split edge
                # cases, memo guard, reconciliation incl. partial payments
npm run demo    # live Stellar TESTNET demo (free Friendbot XLM, no real funds):
                # creates receiver + 3 payers, splits 10 XLM, pays each share,
                # reconciles from Horizon, prints transaction hashes
```

Open `index.html` in a browser for the dashboard. It is prefilled with the
verified invoice below; paste any receiver account + invoice ID to reconcile
that invoice live from Horizon testnet instead.

## Verified on Stellar testnet

Live demo completed 20 Dec 2026, invoice `INVMXVZ2TS5`,
receiver `GBAYI2T3T4T5NAA7EKXJ7CZKJEWN5BIHPBCR72IE7TOEDHVMEJIOJ5VL`.
All 3 shares settled and reconciled from Horizon:

- `ed4858f1d2960c993245d38385bfaa2c1ae335e6c38c212a8a653b692103bbda`
- `5a4714c1da9d00087afba88814faba42fc96a7c1d04a97b6103ed4d6804fd9c9`
- `ac9df9e1f484bff8708448e7463672f08ca82a2b8447a99ac46f63e61c98fac8`

Explorer: https://stellar.expert/explorer/testnet/tx/ed4858f1d2960c993245d38385bfaa2c1ae335e6c38c212a8a653b692103bbda

Demo output (real run, account keys truncated):

```
Invoice INVMXVZ2TS5 receiver GBAYI2T3…
 share GCLLONTE… 3.3333334 XLM
 share GDMYFJEA… 3.3333333 XLM
 share GBG5UFCX… 3.3333333 XLM
 paid 3.3333334 XLM tx ed4858f1…
 paid 3.3333333 XLM tx 5a4714c1…
 paid 3.3333333 XLM tx ac9df9e1…
Reconciled: GCLLONTE… settled=true | GDMYFJEA… settled=true | GBG5UFCX… settled=true
ALL SHARES SETTLED ✓ invoice INVMXVZ2TS5
```

## Design decisions and honest limits

- **Memo as the join key.** The invoice ID rides in the payment's text memo,
  so reconciliation needs no indexer and no server state. The trade-off:
  invoice IDs are capped at 25 ASCII characters (28-byte memo limit), and
  anyone can see who paid — this is public settlement, not private billing.
- **Integer weights.** Weighted shares take positive integer weights
  (percentages work as 50:30:20); fractional weights are rejected rather
  than rounded silently.
- **Native XLM only.** Reconciliation deliberately ignores issued assets, so
  a look-alike token payment can never mark a share settled.
- **Testnet only.** No mainnet keys, no real funds anywhere in this repo.
  The same code paths run on mainnet by swapping the Horizon endpoint and
  network passphrase; that switch is intentionally not made here.

## Why Stellar

Sub-cent fees and ~5-second finality make per-share payments practical;
text memos carry the invoice ID on-chain, so reconciliation needs no indexer.

## AI disclosure

Built with AI assistance (Muse) during the hackathon window; the testnet
transactions above are real, and every figure in this README is from the
actual demo run or the test suite in this repo.
