import 'dotenv/config';
import { rpc, TransactionBuilder, Contract, Address, nativeToScVal, BASE_FEE } from '@stellar/stellar-sdk';

export const BACKEND = process.env.BACKEND_URL ?? 'http://localhost:4000';
export const HORIZON = process.env.HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
export const PASSPHRASE = process.env.NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';
export const rpcServer = new rpc.Server(process.env.SOROBAN_RPC_URL ?? 'https://soroban-testnet.stellar.org');
export const link = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

export async function post(path, body, headers = {}) {
  const r = await fetch(`${BACKEND}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}

// Builds, simulates (fills auth + footprint) and signs submit(payer, qid, amount). Returns the signed tx.
export async function buildSignedSubmit(kp, challenge) {
  const account = await rpcServer.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(challenge.contractId).call('submit',
      new Address(kp.publicKey()).toScVal(),
      nativeToScVal(BigInt(challenge.questionId), { type: 'u64' }),
      nativeToScVal(BigInt(challenge.amountStroops), { type: 'i128' })))
    .setTimeout(120)
    .build();
  const prepared = await rpcServer.prepareTransaction(tx);
  prepared.sign(kp);
  return prepared;
}

export async function waitFor(hash, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await rpcServer.getTransaction(hash);
    if (r.status === 'SUCCESS') return r;
    if (r.status === 'FAILED') throw new Error(`tx ${hash} failed`);
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error(`tx ${hash} timed out`);
}

export function printResult(r) {
  console.log(`\n→ HTTP ${r.status}`);
  console.log(JSON.stringify(r.body, null, 2));
  if (r.body.payoutTx) console.log(`RESOLVED — payout tx: ${link(r.body.payoutTx)}`);
  if (r.body.refundTx) console.log(`REFUNDED — refund tx: ${link(r.body.refundTx)}`);
}

export const assert = (cond, msg) => { if (!cond) { console.error(`✗ ${msg}`); process.exit(1); } };
