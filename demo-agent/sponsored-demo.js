// Proves Phase 5 end-to-end: a keypair that never holds XLM onboards, gets USDC, pays, and gets settled.
// Needs a running backend with online workers (see worker-sim.js) and FUNDING_PAYER_SECRET.
import { Keypair, TransactionBuilder, Operation, Asset, BASE_FEE, Horizon } from '@stellar/stellar-sdk';
import { post, buildSignedSubmit, waitFor, link, printResult, assert, HORIZON, PASSPHRASE } from './lib.js';

assert(process.env.FUNDING_PAYER_SECRET, 'FUNDING_PAYER_SECRET is required');
const horizon = new Horizon.Server(HORIZON);
const funder = Keypair.fromSecret(process.env.FUNDING_PAYER_SECRET);
const fresh = Keypair.random();
const xlmOf = async (addr) => (await horizon.loadAccount(addr)).balances.find((b) => b.asset_type === 'native').balance;
console.log(`fresh keypair: ${fresh.publicKey()} (never funded with XLM)`);

// 1. Sponsored account + USDC trustline
const built = await post('/sponsor/onboard/build', { address: fresh.publicKey() });
assert(built.status === 200, `onboard/build: ${JSON.stringify(built.body)}`);
const onboardTx = TransactionBuilder.fromXDR(built.body.xdr, PASSPHRASE);
onboardTx.sign(fresh);
const onboarded = await post('/sponsor/onboard/submit', { xdr: onboardTx.toXDR() });
assert(onboarded.status === 200, `onboard/submit: ${JSON.stringify(onboarded.body)}`);
console.log(`✓ sponsored onboarding: ${link(onboarded.body.hash)}  XLM=${await xlmOf(fresh.publicKey())}`);

// 2. Fund with USDC; the sender pays its own fee
const challenge = await post('/oracle', { question: process.argv[2] ?? 'What is the capital of France?' });
assert(challenge.status === 402, `expected 402, got ${challenge.status}`);
const { asset, amount } = challenge.body;
const fundTx = new TransactionBuilder(await horizon.loadAccount(funder.publicKey()), { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
  .addOperation(Operation.payment({ destination: fresh.publicKey(), asset: new Asset(asset.code, asset.issuer), amount }))
  .setTimeout(60).build();
fundTx.sign(funder);
console.log(`✓ funded ${amount} USDC: ${link((await horizon.submitTransaction(fundTx)).hash)}`);

// 3. Sign submit() with the XLM-less key; platform fee-bumps it
const submitTx = await buildSignedSubmit(fresh, challenge.body);
const paid = await post('/sponsor/pay', { xdr: submitTx.toXDR(), payerAddress: fresh.publicKey(), questionId: challenge.body.questionId });
assert(paid.status === 200, `sponsor/pay: ${JSON.stringify(paid.body)}`);
await waitFor(paid.body.hash);
console.log(`✓ fee-bumped payment: ${link(paid.body.hash)}`);

// 4. Full oracle flow
const result = await post('/oracle', {}, { 'X-Payment-Tx': paid.body.hash, 'X-Question-Id': challenge.body.questionId });
printResult(result);
assert(result.status === 200 && ['resolved', 'refunded'].includes(result.body.outcome), 'oracle did not settle');

// 5. Still zero XLM
const xlm = await xlmOf(fresh.publicKey());
assert(Number(xlm) === 0, `expected 0 XLM, found ${xlm}`);
console.log(`\n✓ PROOF: ${fresh.publicKey()} onboarded, paid and was settled holding exactly ${xlm} XLM`);
