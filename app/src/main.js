import { Buffer } from 'buffer';
import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils';
import { HotWalletModule } from '@creit.tech/stellar-wallets-kit/modules/hotwallet';
import { Networks } from '@creit.tech/stellar-wallets-kit/types';

// HOT Wallet's SDK calls the global Buffer at runtime (kit docs: needs `global` + `Buffer` polyfills).
globalThis.Buffer ??= Buffer;

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000';
const HORIZON = import.meta.env.VITE_HORIZON_URL || 'https://horizon-testnet.stellar.org';
const USDC_ISSUER = import.meta.env.VITE_USDC_ISSUER || 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

StellarWalletsKit.init({
  modules: [...defaultModules(), new HotWalletModule()],
  network: Networks.TESTNET,
});

const $ = (id) => document.getElementById(id);
const el = {
  walletStatus: $('wallet-status'), connectBtn: $('connect-btn'),
  onboardPanel: $('onboard-panel'), onboardBtn: $('onboard-btn'), onboardResult: $('onboard-result'),
  onlinePanel: $('online-panel'), onlineStatus: $('online-status'), onlineBtn: $('online-btn'),
  qPanel: $('question-panel'), qText: $('question-text'), qBar: $('question-bar'), qTimer: $('question-timer'),
  form: $('answer-form'), input: $('answer-input'), answerBtn: $('answer-btn'), answerResult: $('answer-result'),
  log: $('log'),
};

let address = null;
let source = null;
let question = null; // { questionId, deadline, raf }

// ---------- helpers ----------
function log(msg) {
  const li = document.createElement('li');
  const t = document.createElement('time');
  const now = new Date();
  t.dateTime = now.toISOString();
  t.textContent = now.toLocaleTimeString();
  li.append(t, document.createTextNode(msg));
  el.log.prepend(li);
}

function setMsg(node, text, kind) {
  node.textContent = text;
  node.className = kind || '';
}

// Wallet kit rejects with plain objects ({code, message}), fetch with Errors.
const errMsg = (e) => e?.message || (typeof e === 'string' ? e : JSON.stringify(e));

async function postJSON(path, body) {
  const res = await fetch(`${BACKEND}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- wallet + readiness ----------
async function checkReady() {
  const res = await fetch(`${HORIZON}/accounts/${encodeURIComponent(address)}`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Horizon HTTP ${res.status}`);
  const acct = await res.json();
  return acct.balances.some((b) => b.asset_code === 'USDC' && b.asset_issuer === USDC_ISSUER);
}

async function refreshReady() {
  el.walletStatus.textContent = `Connected: ${address} — checking USDC trustline…`;
  const ready = await checkReady();
  el.walletStatus.textContent = `Connected: ${address}${ready ? ' — ready (USDC trustline found)' : ' — not onboarded'}`;
  el.onboardPanel.hidden = ready;
  el.onlinePanel.hidden = !ready;
  return ready;
}

el.connectBtn.addEventListener('click', async () => {
  try {
    const res = await StellarWalletsKit.authModal();
    if (source) goOffline('switched wallet');
    address = res.address;
    log(`Wallet connected: ${address}`);
    el.connectBtn.textContent = 'Switch wallet';
    await refreshReady();
  } catch (e) {
    const m = errMsg(e);
    el.walletStatus.textContent = `Connect failed: ${m}`;
    log(`Wallet connect failed: ${m}`);
  }
});

// ---------- sponsored onboarding ----------
el.onboardBtn.addEventListener('click', async () => {
  el.onboardBtn.disabled = true;
  setMsg(el.onboardResult, 'Building sponsored transaction…');
  try {
    const { xdr } = await postJSON('/sponsor/onboard/build', { address });
    setMsg(el.onboardResult, 'Please sign in your wallet…');
    const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
      networkPassphrase: Networks.TESTNET,
      address,
    });
    setMsg(el.onboardResult, 'Submitting…');
    const { hash } = await postJSON('/sponsor/onboard/submit', { xdr: signedTxXdr });

    const a = document.createElement('a');
    a.href = `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'View transaction on stellar.expert';
    setMsg(el.onboardResult, 'Onboarded. ', 'ok');
    el.onboardResult.append(a);
    log(`Onboarded (tx ${hash})`);
    if (!(await refreshReady())) {
      setMsg(el.onboardResult, 'Transaction submitted but USDC trustline not visible yet — try again shortly.', 'err');
    }
  } catch (e) {
    const m = errMsg(e);
    setMsg(el.onboardResult, `Onboarding failed: ${m}`, 'err');
    log(`Onboarding failed: ${m}`);
  } finally {
    el.onboardBtn.disabled = false;
  }
});

// ---------- online / SSE ----------
function goOnline() {
  source = new EventSource(`${BACKEND}/app/events?worker=${encodeURIComponent(address)}`);
  let errored = false;
  source.addEventListener('open', () => {
    if (errored) log('Stream reconnected');
    errored = false;
  });
  source.addEventListener('connected', () => {
    el.onlineStatus.textContent = 'Online — waiting for questions.';
    log('Server confirmed connection');
  });
  source.addEventListener('question', (ev) => onQuestion(ev.data));
  source.addEventListener('error', () => {
    if (source?.readyState === EventSource.CLOSED) return goOffline('stream closed by error');
    if (!errored) log('Stream error — reconnecting…');
    errored = true;
    el.onlineStatus.textContent = 'Connection lost — reconnecting…';
  });
  el.onlineBtn.textContent = 'Go offline';
  el.onlineBtn.setAttribute('aria-pressed', 'true');
  el.onlineStatus.textContent = 'Connecting…';
  log('Went online');
}

function goOffline(reason) {
  source?.close();
  source = null;
  clearQuestion();
  el.onlineBtn.textContent = 'Go online';
  el.onlineBtn.setAttribute('aria-pressed', 'false');
  el.onlineStatus.textContent = 'Offline.';
  log(`Went offline${reason ? ` (${reason})` : ''}`);
}

el.onlineBtn.addEventListener('click', () => (source ? goOffline() : goOnline()));

// ---------- questions ----------
function clearQuestion() {
  if (question) cancelAnimationFrame(question.raf);
  question = null;
  el.qPanel.hidden = true;
}

function onQuestion(raw) {
  let q;
  try {
    q = JSON.parse(raw);
  } catch {
    return log('Received malformed question (bad JSON)');
  }
  if (typeof q?.questionId !== 'string' || typeof q.question !== 'string' || !Number.isFinite(q.expiresInMs)) {
    return log('Received malformed question (missing fields)');
  }
  clearQuestion();
  question = { questionId: q.questionId, total: q.expiresInMs, deadline: performance.now() + q.expiresInMs, raf: 0 };

  el.qText.textContent = q.question;
  el.input.value = '';
  el.input.disabled = false;
  el.answerBtn.disabled = false;
  setMsg(el.answerResult, '');
  el.qPanel.hidden = false;
  el.input.focus();
  log(`Question received (${q.questionId}, quorum ${q.quorumSize}): ${q.question}`);
  tick();
}

function tick() {
  if (!question) return;
  const left = question.deadline - performance.now();
  if (left <= 0) {
    el.qBar.style.transform = 'scaleX(0)';
    el.qTimer.textContent = 'Expired';
    el.input.disabled = true;
    el.answerBtn.disabled = true;
    if (!el.answerResult.textContent) setMsg(el.answerResult, 'Expired.', 'err');
    log(`Question expired (${question.questionId})`);
    return;
  }
  el.qBar.style.transform = `scaleX(${left / question.total})`;
  el.qTimer.textContent = `${Math.ceil(left / 1000)}s left`;
  question.raf = requestAnimationFrame(tick);
}

el.form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!question) return;
  const answer = el.input.value.trim();
  if (!answer) return;
  const { questionId } = question;
  el.answerBtn.disabled = true;
  try {
    await postJSON('/app/answer', { questionId, workerId: address, answer });
    setMsg(el.answerResult, 'Answer submitted.', 'ok');
    el.input.disabled = true;
    log(`Answered (${questionId})`);
  } catch (e) {
    setMsg(el.answerResult, `Answer rejected: ${e.message}`, 'err');
    log(`Answer rejected (${questionId}): ${e.message}`);
    if (e.status !== 409 && question?.questionId === questionId) el.answerBtn.disabled = false; // retryable
  }
});
