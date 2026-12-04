// Dev helper: drives the game in headless Chrome and saves screenshots.
// Usage: node scripts/shot.mjs <outDir> '<json steps>' [width] [height]
// Steps: {"wait":ms} | {"eval":"js"} | {"shot":"name"} | {"click":[x,y]} | {"key":"w","ms":500}
import { chromium } from 'playwright-core';

const [outDir, stepsJson, w = '1440', h = '900'] = process.argv.slice(2);
const steps = JSON.parse(stepsJson);

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('response', (r) => {
  if (r.status() >= 400) {
    logs.push(`[http ${r.status()}] ${r.url()}`);
  }
});
await page.goto(process.env.SHOT_URL ?? 'http://localhost:5179/', { waitUntil: 'load' });
await page.waitForTimeout(2500);
for (const s of steps) {
  if (s.wait) {
    await page.waitForTimeout(s.wait);
  }
  if (s.eval) {
    const r = await page.evaluate(s.eval);
    if (r !== undefined) {
      console.log('eval:', JSON.stringify(r));
    }
  }
  if (s.click) {
    await page.mouse.click(s.click[0], s.click[1]);
  }
  if (s.key) {
    await page.keyboard.down(s.key);
    await page.waitForTimeout(s.ms ?? 300);
    await page.keyboard.up(s.key);
  }
  if (s.shot) {
    await page.screenshot({ path: `${outDir}/${s.shot}.png` });
    console.log('shot:', s.shot);
  }
}
console.log(logs.filter((l) => !l.includes('[vite]')).join('\n'));
await browser.close();
