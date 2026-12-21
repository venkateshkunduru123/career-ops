#!/usr/bin/env node
// Screenshot pages of the running app, for visual checks during development.
//   node scripts/shots.mjs <outDir> [--dark] [--base http://127.0.0.1:4310] <route> [<route> ...]
// Console errors and failed requests are printed, so a broken page is noticed.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const outDir = args.shift();
let base = 'http://127.0.0.1:4310';
let dark = false;
let width = 1440;
let height = 900;
let full = true;
const routes = [];
while (args.length) {
  const a = args.shift();
  if (a === '--dark') dark = true;
  else if (a === '--base') base = args.shift();
  else if (a === '--width') width = Number(args.shift());
  else if (a === '--height') height = Number(args.shift());
  else if (a === '--viewport') full = false;
  // Routes may be given without the leading slash ("settings/system", "home"),
  // which avoids Git Bash rewriting them into Windows paths.
  else routes.push(a === "home" ? "/" : a.startsWith("/") ? a : "/" + a);
}
if (!outDir || routes.length === 0) {
  console.error('usage: node scripts/shots.mjs <outDir> [--dark] [--viewport] [--width n] <route> ...');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

async function launch() {
  for (const opts of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) {
    try {
      return await chromium.launch({ headless: true, ...opts });
    } catch {
      /* try the next browser */
    }
  }
  throw new Error('No Chromium, Edge or Chrome could be started. Run: npx playwright install chromium');
}

const browser = await launch();
const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
const page = await context.newPage();
let problems = 0;
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    problems++;
    console.log(`  console error: ${msg.text().slice(0, 300)}`);
  }
});
page.on('pageerror', (err) => {
  problems++;
  console.log(`  page error: ${String(err).slice(0, 300)}`);
});
page.on('response', (res) => {
  if (res.status() >= 400 && res.url().includes('/api/')) console.log(`  ${res.status()} ${res.url().replace(base, '')}`);
});
for (const route of routes) {
  const name = (route.replace(/^\//, '').replace(/[^\w-]+/g, '_') || 'home') + (dark ? '-dark' : '');
  console.log(`${route}`);
  await page.goto(base + route, { waitUntil: 'networkidle' }).catch((e) => console.log(`  navigation: ${e.message}`));
  await page.waitForTimeout(700);
  const file = path.join(outDir, `${name}.png`);
  // The app scrolls inside <main>, so a "full page" shot needs the viewport
  // to be as tall as that content.
  if (full) {
    const tall = await page.evaluate(() => {
      const main = document.querySelector('main');
      return main ? Math.max(main.scrollHeight, window.innerHeight) : document.documentElement.scrollHeight;
    });
    await page.setViewportSize({ width, height: Math.min(Math.max(tall, height), 6000) });
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: file });
  if (full) await page.setViewportSize({ width, height });
  console.log(`  -> ${file}`);
}
await browser.close();
console.log(problems ? `${problems} problem(s) logged above.` : 'No console errors.');
