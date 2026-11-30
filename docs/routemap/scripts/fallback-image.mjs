/* Makes public/route-map.webp, the picture people see when the map cannot load.
 * It is a picture of the built map, so run "npm run build" before this, and again after it
 * to copy the new picture to the website.
 * Needs Node 22 or newer and Google Chrome. Set CHROME if Chrome is not in the usual macOS place.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preview } from 'vite';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = new URL('../public/route-map.webp', import.meta.url);
const WIDTH = 1600;
const HEIGHT = 1290;
const PIXEL_RATIO = 1.5;

// No buttons or animation. Labels are a bit larger, and Perne has more space.
const STYLE = `
  .map-topbar, .map-controls, .map-hint, .place-sheet, .map-clouds { display: none !important }
  * { animation: none !important; transition: none !important }
  #map-world { transform: translate3d(0, 8px, 0) scale(${WIDTH / 2200}) !important; --icon-scale: 1.18 !important }
  .km-badge { transform: scale(1.25) }
  .landmark[aria-label^="Perne Bus Stop"] { flex-direction: column-reverse !important; transform: translate(-50%, -92%) scale(var(--icon-scale)) !important }
  .landmark[aria-label^="Perne Bus Stop"] .landmark-label { margin: 0 0 -34px !important }
  .landmark.is-destination .landmark-art { width: 108px !important; height: 103px !important }
  .landmark.is-destination { transform: translate(-50%, -68%) scale(var(--icon-scale)) !important }`;

// Distance labels moved by hand so nothing overlaps: [text, near x, near y, move x, move y]
const MOVES = [
  ['1.4 KM', 590, 1075, 0, -56],
  ['600 M', 535, 1113, 20, 4],
  ['5.6 KM', 375, 1055, 0, 8],
  ['5.5 KM', 325, 1456, 85, 42],
  ['35 KM', 216, 280, -32, -16],
  ['60 KM', 216, 467, -30, -12],
  ['30 KM', 943, 912, -4, -20],
  ['10 KM', 858, 1075, 100, 0],
];

/** Runs in the page */
function prepare(style, moves) {
  const el = document.createElement('style');
  el.textContent = style;
  document.head.append(el);
  const position = (badge) => badge.parentNode.getAttribute('transform').match(/-?[\d.]+/g).map(Number);
  for (const [text, x, y, dx, dy] of moves) {
    const [found] = [...document.querySelectorAll('.km-badge')]
      .filter((badge) => badge.textContent.trim() === text)
      .map((badge) => ({ badge, at: position(badge) }))
      .map((item) => ({ ...item, distance: Math.hypot(item.at[0] - x, item.at[1] - y) }))
      .sort((a, b) => a.distance - b.distance);
    if (!found || found.distance > 60) throw new Error(`Label not found: ${text}. Update MOVES.`);
    found.badge.parentNode.setAttribute('transform', `translate(${found.at[0] + dx}, ${found.at[1] + dy})`);
  }
  return document.fonts.ready.then(() => true);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'route-map-'));
const server = await preview({ preview: { port: 0, host: '127.0.0.1' } });
const url = `http://127.0.0.1:${server.httpServer.address().port}/contactus/routemap/`;
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const closed = new Promise((resolve) => chrome.once('close', resolve));

try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  await sleep(200);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve) => (socket.onopen = resolve));
  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const send = async (method, params = {}) => {
    const id = ++lastId;
    const reply = new Promise((resolve) => waiting.set(id, resolve));
    socket.send(JSON.stringify({ id, method, params }));
    const { result, error } = await reply;
    const problem = error?.message ?? result.exceptionDetails?.exception?.description;
    if (problem) throw new Error(problem);
    return result;
  };
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: PIXEL_RATIO, mobile: false });
  await send('Page.navigate', { url });
  await sleep(2500);
  await send('Runtime.evaluate', {
    expression: `(${prepare})(${JSON.stringify(STYLE)}, ${JSON.stringify(MOVES)})`,
    awaitPromise: true,
  });
  await sleep(1000);
  const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 85 });
  fs.writeFileSync(OUT, Buffer.from(data, 'base64'));
  console.log('Saved public/route-map.webp. Check it for overlapping labels.');
  socket.close();
} finally {
  chrome.kill();
  await closed;
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  await server.close();
}
