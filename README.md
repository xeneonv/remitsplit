# RemitSplit — split invoices, settle on Stellar, verify from Horizon

Built for **Stellar Hacks: Full Orbit** (DoraHacks, deadline 29 Dec 2026 20:00 UTC).

## What it does
Groups (roommates, teams, families receiving remittances) split a bill all the
time, then argue about who paid. RemitSplit makes the split exact and the
settlement public:

1. **Exact split** — an invoice total is divided in integer stroops
   (1 XLM = 10,000,000 stroops), remainder distributed 1 stroop at a time.
   Shares always sum to the total exactly; no float drift, no rounding disputes.
2. **On-chain settlement** — each payer sends their share as a native Stellar
   payment with memo `RS:<invoiceId>` to the receiver.
3. **Trustless reconciliation** — anyone can read the receiver's payments from
   Horizon, match memo + sender + amount, and see who has settled. No backend,
   no database, no trusting a screenshot.

## How to run
```bash
npm install
npm test        # unit tests: exact split, memo guard, reconciliation rules
npm run demo    # live Stellar TESTNET demo (free Friendbot XLM, no real funds):
                # creates receiver + 3 payers, splits 10 XLM, pays each share,
                # reconciles from Horizon, prints transaction hashes
```
Open `index.html` in a browser for the dashboard: paste a receiver account +
invoice ID and it reconciles live from Horizon testnet.

## Status / honesty
- Core logic (`src/split.js`) is unit-tested (3/3 passing).
- Live testnet demo completed 20 Dec 2026, invoice `INVMXVZ2TS5`,
  receiver `GBAYI2T3T4T5NAA7EKXJ7CZKJEWN5BIHPBCR72IE7TOEDHVMEJIOJ5VL`.
  All 3 shares settled and reconciled from Horizon. Tx hashes:
  - `ed4858f1d2960c993245d38385bfaa2c1ae335e6c38c212a8a653b692103bbda`
  - `5a4714c1da9d00087afba88814faba42fc96a7c1d04a97b6103ed4d6804fd9c9`
  - `ac9df9e1f484bff8708448e7463672f08ca82a2b8447a99ac46f63e61c98fac8`
  Explorer: https://stellar.expert/explorer/testnet/tx/ed4858f1d2960c993245d38385bfaa2c1ae335e6c38c212a8a653b692103bbda
- Testnet only. No mainnet keys, no real funds anywhere in this repo.

## Why Stellar
Sub-cent fees and ~5-second finality make per-share payments practical;
text memos carry the invoice ID on-chain, so reconciliation needs no indexer.
