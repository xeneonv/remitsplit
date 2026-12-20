// RemitSplit live demo on Stellar TESTNET (free test XLM from Friendbot, no real funds).
// Creates a receiver + 3 payers, splits a 10 XLM invoice, each payer sends their exact
// share with memo RS:<invoiceId>, then reconciles from Horizon and prints tx hashes.
import * as StellarSdk from "@stellar/stellar-sdk";
import { splitInvoice, invoiceMemo, reconcile } from "./src/split.js";

const server = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
const invoiceId = "INV" + Date.now().toString(36).toUpperCase();

async function fundedAccount() {
  const kp = StellarSdk.Keypair.random();
  const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error("friendbot failed: " + res.status);
  return kp;
}

const receiver = await fundedAccount();
const payers = [await fundedAccount(), await fundedAccount(), await fundedAccount()];
const shares = splitInvoice("10", payers.map((p) => p.publicKey()));
console.log("Invoice", invoiceId, "receiver", receiver.publicKey());
for (const s of shares) console.log(" share", s.payer, s.xlm, "XLM");

const hashes = [];
for (let i = 0; i < payers.length; i++) {
  const account = await server.loadAccount(payers[i].publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: receiver.publicKey(),
      asset: StellarSdk.Asset.native(),
      amount: shares[i].xlm,
    }))
    .addMemo(StellarSdk.Memo.text(invoiceMemo(invoiceId)))
    .setTimeout(180)
    .build();
  tx.sign(payers[i]);
  const xdr = tx.toEnvelope().toXDR("base64");
  let result=null, lastErr=null;
  for (let attempt=1; attempt<=4 && !result; attempt++) {
    try {
      const r = await fetch("https://horizon-testnet.stellar.org/transactions", {
        method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"},
        body: new URLSearchParams({tx:xdr}), signal: AbortSignal.timeout(45000)});
      const j = await r.json();
      if (r.ok && j.hash) result=j; else lastErr=new Error(r.status+" "+JSON.stringify(j).slice(0,300));
    } catch(e){ lastErr=e; console.log(" submit attempt",attempt,"failed:",e.message); }
    if(!result) await new Promise(r=>setTimeout(r,3000));
  }
  if(!result) throw lastErr;
  hashes.push(result.hash);
  console.log(" paid", shares[i].xlm, "XLM tx", result.hash);
}

// Reconcile from Horizon: payments to receiver + their transaction memos.
const page = await server.payments().forAccount(receiver.publicKey()).limit(50).call();
const payments = [];
for (const p of page.records) {
  if (p.type !== "payment") continue;
  const tx = await p.transaction();
  payments.push({ ...p, memo: tx.memo });
}
const status = reconcile(shares, payments, invoiceId);
console.log("Reconciled:", status.map((s) => `${s.payer.slice(0, 8)}… settled=${s.settled}`).join(" | "));
if (!status.every((s) => s.settled)) { console.error("NOT ALL SETTLED"); process.exit(1); }
console.log("ALL SHARES SETTLED ✓ invoice", invoiceId);
console.log("Explorer:", hashes.map((h) => `https://stellar.expert/explorer/testnet/tx/${h}`).join("\n"));
