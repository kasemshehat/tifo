// Headless play test: serves the game, opens it in real Chrome at phone size,
// plays a full round with real mouse input, and captures screenshots.
// Run from /tmp/pptr:  node playtest.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = '/downloads/tifo';
const SHOTS = '/downloads/shots';
const PORT = 8765;
const ROUND = Number(process.env.ROUND || 60);
const VW = Number(process.env.VW || 390);
const VH = Number(process.env.VH || 844);
const TAG = process.env.TAG || '';

fs.mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? '/index.html' : url);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(PORT, r));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: VW, height: VH, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});

const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));

page.setDefaultNavigationTimeout(60000);
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: `${SHOTS}/01-intro${TAG}.png` });

const startVisible = await page.$eval('#startBtn', (b) => b.offsetParent !== null);
await page.click('#startBtn');
await new Promise((r) => setTimeout(r, 250));

// Shorten the round for the browser test; balance itself is covered by tests/sim.mjs.
await page.evaluate((n) => {
  window.__hype.cfg.roundSeconds = n;
}, ROUND);

const state = () =>
  page.evaluate(() => {
    const g = window.__hype;
    if (!g) return null;
    return {
      t: g.time,
      hype: g.hype,
      band: g.bandCenter,
      bottom: g.bandBottom,
      top: g.bandTop,
      lock: g.lock,
      cd: g.cooldown,
      charge: g.charge,
      score: g.score,
      inBand: g.inBand,
      over: g.isOver,
    };
  });

const BTN = { x: Math.round(VW / 2), y: Math.round(VH - Math.min(VW * 0.185, 74) - Math.max(24, VH * 0.032)) };
let holding = false;
let midShot = false;
let burnShot = false;
const taps = [];
let lastTap = 0;

const t0 = Date.now();
for (;;) {
  const s = await state();
  if (!s || s.over) break;
  const gap = s.band - s.hype;
  if (holding) {
    if ((s.charge >= 1.0 && gap > 4) || s.charge > 1.7) {
      await page.mouse.up();
      holding = false;
    }
  } else if (s.lock <= 0 && s.cd <= 0) {
    if (gap > 16 && s.hype < s.bottom - 2) {
      await page.mouse.move(BTN.x, BTN.y);
      await page.mouse.down();
      holding = true;
    } else if (gap > 2.5) {
      await page.mouse.move(BTN.x, BTN.y);
      await page.mouse.down();
      await page.mouse.up();
      taps.push(Date.now() - lastTap);
      lastTap = Date.now();
    }
  }
  if (!midShot && s.t > ROUND * 0.22 && s.inBand && s.score > 300) {
    await page.screenshot({ path: `${SHOTS}/02-play${TAG}.png` });
    midShot = true;
  }
  if (!burnShot && s.lock > 0.6) {
    await page.screenshot({ path: `${SHOTS}/03-burnout${TAG}.png` });
    burnShot = true;
  }
  await new Promise((r) => setTimeout(r, 55));
  if (Date.now() - t0 > 150000) {
    errors.push('play loop exceeded 150s');
    break;
  }
}

await new Promise((r) => setTimeout(r, 900));
const resultsVisible = await page.$eval('#results', (e) => !e.hidden);
const finalScore = await page.$eval('#finalScore', (e) => e.textContent);
const finalStats = await page.$eval('#finalStats', (e) => e.textContent);
await page.screenshot({ path: `${SHOTS}/04-results${TAG}.png` });

// Save an arcade name and confirm the booth board renders it.
await page.click('#arcadeName');
await page.type('#arcadeName', 'QSM');
await page.click('#saveBtn');
await new Promise((r) => setTimeout(r, 300));
const boardRows = await page.$$eval('#board li', (ls) => ls.map((l) => l.textContent.trim()));
await page.screenshot({ path: `${SHOTS}/05-board${TAG}.png` });

// Replay path: PLAY AGAIN must start a fresh round.
await page.click('#againBtn');
await new Promise((r) => setTimeout(r, 400));
const replay = await page.evaluate(() => ({
  hidden: document.getElementById('results').hidden,
  t: window.__hype.time,
  score: window.__hype.score,
}));

console.log(
  JSON.stringify(
    {
      startVisible,
      resultsVisible,
      finalScore,
      finalStats,
      taps: taps.length,
      medianTapGapMs: taps.length
        ? taps.slice().sort((a, b) => a - b)[Math.floor(taps.length / 2)]
        : null,
      boardRows,
      replay,
      errors,
    },
    null,
    2,
  ),
);

await browser.close();
server.close();
