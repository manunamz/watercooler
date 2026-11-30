// Smoke test: loads each skin in headless Chromium, clocks in, lets the
// coworkers talk (demo mode), and saves screenshots + any console errors.
// Usage: yarn dev (in another terminal), then: yarn check [url] [outdir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] || 'http://localhost:5333/';
const out = process.argv[3] || 'tmp/check';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
for (const skin of (process.env.SKINS || 'office,sf,fine').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  // OLLAMA_MODEL=mistral runs the coworkers on a local model instead of demo lines
  await page.addInitScript(([s, model, phase]) => {
    const k = 'watercooler.settings.v1';
    const cur = JSON.parse(localStorage.getItem(k) || '{}');
    const extra = model ? { providers: [{ id: 'demo', type: 'mock', name: 'Demo' }, { id: 'ol', type: 'openai', name: 'Ollama', baseUrl: 'http://localhost:11434/v1', model }] } : {};
    localStorage.setItem(k, JSON.stringify({ ...cur, skin: s, quality: 'medium', sfPhase: phase, ...extra }));
    if (model) localStorage.setItem('wc.test.model', '1');
  }, [skin, process.env.OLLAMA_MODEL || '', process.env.PHASE || 'golden']);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/${skin}-title.png` });
  if (process.env.OLLAMA_MODEL) {
    // point every coworker at the local model through the settings UI
    await page.click('[data-title-settings]');
    const n = await page.locator('select[data-k=providerId]').count();
    for (let i = 0; i < n; i++) await page.locator('select[data-k=providerId]').nth(i).selectOption('ol');
    await page.click('.panel footer [data-close]');
  }
  await page.click('[data-start]');
  await page.waitForTimeout(+(process.env.WAIT || 14000));
  await page.screenshot({ path: `${out}/${skin}${process.env.PHASE ? `-${process.env.PHASE}` : ''}-play.png` });
  if (process.env.SAY) {
    await page.fill('input[name=msg]', process.env.SAY);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(+(process.env.WAIT || 14000) * 1.5);
    await page.screenshot({ path: `${out}/${skin}-reply.png` });
  }
  if (skin === 'office') {
    await page.keyboard.press('n');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${skin}-paper.png` });
    await page.keyboard.press('Escape');
  }
  const log = await page.$$eval('.log li', (lis) => lis.map((l) => (l as HTMLElement).innerText.replace(/\s+/g, ' ')));
  console.log(`\n[${skin}] lines: ${log.length}`); for (const l of log.slice(0, 8)) console.log('  ', l.slice(0, 300));
  if (errors.length) { failed = true; console.log(`[${skin}] errors:`); for (const e of errors.slice(0, 10)) console.log('  ', e.slice(0, 300)); }
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
