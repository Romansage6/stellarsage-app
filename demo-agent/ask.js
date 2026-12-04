// Scripted buyer: full two-step /oracle flow on testnet, signing with DEMO_PAYER_SECRET.
// usage: node ask.js "What is the capital of France?"
import { Keypair } from '@stellar/stellar-sdk';
import { post, buildSignedSubmit, rpcServer, waitFor, link, printResult, assert } from './lib.js';

const question = process.argv[2] ?? 'What is the capital of France?';
assert(process.env.DEMO_PAYER_SECRET, 'DEMO_PAYER_SECRET is required');
const kp = Keypair.fromSecret(process.env.DEMO_PAYER_SECRET);

const challenge = await post('/oracle', { question });
assert(challenge.status === 402, `expected 402 without payment, got ${challenge.status}`);
console.log(`✓ 402 Payment Required: ${challenge.body.amount} USDC, questionId=${challenge.body.questionId}`);

const tx = await buildSignedSubmit(kp, challenge.body);
const sent = await rpcServer.sendTransaction(tx);
assert(sent.status !== 'ERROR', `submit() rejected: ${JSON.stringify(sent.errorResult)}`);
await waitFor(sent.hash);
console.log(`✓ paid on-chain: ${link(sent.hash)}`);

console.log('… waiting for workers to answer');
printResult(await post('/oracle', {}, { 'X-Payment-Tx': sent.hash, 'X-Question-Id': challenge.body.questionId }));
