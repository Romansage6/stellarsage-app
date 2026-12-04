// Scripted worker: speaks the SSE protocol over fetch (no EventSource in Node) and auto-answers.
// usage: node worker-sim.js <G-address> "<answer>"
import { BACKEND, post } from './lib.js';

const [worker, answer] = process.argv.slice(2);
if (!worker || !answer) { console.error('usage: node worker-sim.js <G-address> "<answer>"'); process.exit(1); }

const res = await fetch(`${BACKEND}/app/events?worker=${encodeURIComponent(worker)}`);
if (!res.ok) { console.error(`connect failed: ${res.status} ${await res.text()}`); process.exit(1); }

const decoder = new TextDecoder();
let buf = '';
for await (const chunk of res.body) {
  buf += decoder.decode(chunk, { stream: true });
  let i;
  while ((i = buf.indexOf('\n\n')) >= 0) {
    const frame = buf.slice(0, i);
    buf = buf.slice(i + 2);
    let event = 'message', data = '';
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!data) continue; // keep-alive comment
    const payload = JSON.parse(data);
    if (event === 'connected') console.log(`[${worker.slice(0, 6)}] connected`);
    if (event === 'question') {
      const r = await post('/app/answer', { questionId: payload.questionId, workerId: worker, answer });
      console.log(`[${worker.slice(0, 6)}] Q${payload.questionId} "${payload.question}" → "${answer}" (${r.status})`);
    }
  }
}
console.log(`[${worker.slice(0, 6)}] stream closed`);
