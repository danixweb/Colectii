// Deschide o pagină de test în Edge (fără fereastră) prin protocolul DevTools
// și așteaptă până când <pre id="out"> nu mai începe cu „rulează”. Afișează rezultatul.
// Folosire: node test/cdp.mjs <url> <cale-edge> <dosar-profil> [fișier.png]
// Cu fișier.png: la final salvează o captură a paginii (lățime 420 px, ca un telefon).
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [url, edge, profile, shot] = process.argv.slice(2);
// portul vine din run-tests.sh (altul pentru fiecare pagină): un Edge rămas de la pagina precedentă nu-l mai ține ocupat
const PORT = +process.env.CDP_PORT || 9333;
const wait = ms => new Promise(r => setTimeout(r, ms));
const proc = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore' });
let code = 1;
try {
  let page = null;
  for (let i = 0; i < 100 && !page; i++) { // cel mult 20 s: uneori Edge pornește greu când rulează multe pagini la rând
    await wait(200);
    try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch { /* încă pornește */ }
  }
  if (!page) throw new Error('Edge nu a pornit');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  if (shot) await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url });
  let text = '';
  for (let i = 0; i < 150; i++) {
    await wait(200);
    const r = await send('Runtime.evaluate', { expression: "document.getElementById('out')?.textContent || ''", returnByValue: true });
    text = r.result?.result?.value || '';
    if (text && !text.startsWith('rulează')) break;
  }
  console.log(text || '(fără rezultat)');
  if (shot) {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    if (r.result?.data) { writeFileSync(shot, Buffer.from(r.result.data, 'base64')); console.log('captură: ' + shot); }
  }
  code = text && !text.startsWith('rulează') && !text.includes('FAIL') ? 0 : 1;
  ws.close();
} catch (e) { console.log('FAIL ' + e.message); }
// pe Windows se închide tot grupul de procese Edge (proc.kill oprește doar procesul principal)
if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill();
process.exit(code);
