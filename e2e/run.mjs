// Headless wallet-connect check: loads the worker app, clicks Connect, asserts the multi-wallet modal
// renders with no page errors (catches the missing Vite `global` polyfill). usage: node run.mjs [url] [screenshot.png]
import puppeteer from 'puppeteer';
const url = process.argv[2] || 'http://localhost:4000/';
const shot = process.argv[3];
const browser = await puppeteer.launch({ headless: true });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
await page.setViewport({ width: 1100, height: 900 });
await page.goto(url, { waitUntil: 'networkidle0' });
const before = await page.evaluate(() => document.body.children.length);
await page.click('#connect-btn');
let modal = null;
try {
  await page.waitForFunction(() => /Albedo|xBull/.test(document.body.innerText), { timeout: 8000 });
  modal = await page.evaluate(() => {
    const kids = [...document.body.children].filter((n) => n.tagName !== 'MAIN' && n.tagName !== 'SCRIPT');
    const host = kids.at(-1);
    const names = ['Albedo','Varial','Freighter','xBull','LOBSTR','Lobstr','Hana','HOT Wallet','Rabet','Klever','OneKey','Bitget'].filter((w) => document.body.innerText.includes(w));
    return { hostTag: host?.tagName, hostHtmlStart: host?.outerHTML.slice(0, 160), shadow: !!host?.shadowRoot, names };
  });
} catch (e) { errors.push('modal not found: ' + e.message); }
await new Promise((r) => setTimeout(r, 1500));
if (shot) await page.screenshot({ path: shot, fullPage: true });
console.log(JSON.stringify({ bodyChildrenBefore: before, modal, errors }, null, 2));
await browser.close();
process.exit(modal && !errors.some((e) => e.startsWith('pageerror')) ? 0 : 1);
