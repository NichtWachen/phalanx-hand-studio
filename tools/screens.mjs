// Native-renderer UI screenshots and transparent exports for Phalanx Hand Studio.
// Run with the dev server + headless Edge CDP (9222). Writes:
//   docs/screenshots/01..07-*.png (full UI)
//   docs/exports/phalanx_*_1200x1500.png (transparent native exports)
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9222';

const url = process.argv[2] || 'http://127.0.0.1:5173/';
const shotDir = 'docs/screenshots';
const exportDir = 'docs/exports';
fs.mkdirSync(shotDir, { recursive: true });
fs.mkdirSync(exportDir, { recursive: true });

const browser = await chromium.connectOverCDP(CDP_URL);
const page = await browser.contexts()[0].newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__STAGE_READY__ || window.__STAGE_ERROR__, null, { timeout: 30000 });
await page.waitForTimeout(600);

async function hideToast() {
  await page.evaluate(() => document.querySelector('#toast')?.classList.remove('is-visible'));
  await page.waitForTimeout(360);
}

async function saveExport(filename) {
  const dataUrl = await page.evaluate(() => window.__PHALANX__.stage.exportPNG({ width: 1200, height: 1500 }).dataUrl);
  fs.writeFileSync(`${exportDir}/${filename}`, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function settleTransforms() {
  await page.evaluate(() => {
    const s = window.__PHALANX__.stage;
    s._finishPoseTween();
    s.finishCameraTween();
  });
  await page.waitForTimeout(120);
}

const presets = [
  ['open', '01-open'],
  ['peace', '02-peace'],
  ['point', '03-point'],
  ['fist', '04-fist'],
];
for (const [id, file] of presets) {
  await page.locator(`.preset-card[data-preset="${id}"]`).click();
  await page.waitForTimeout(800);
  await settleTransforms();
  await hideToast();
  await page.screenshot({ path: `${shotDir}/${file}.png` });
  await saveExport(`phalanx_${id}_cel_1200x1500.png`);
  const info = await page.evaluate(() => {
    const t = window.__PHALANX__;
    return { preset: t.state.activePreset, tab: t.state.poseTab, zoom: +t.stage.getDebugInfo().zoom.toFixed(3) };
  });
  console.log(file, JSON.stringify(info));
}

// 05 — linked control pose (hand pad + index finger link)
await page.locator('.preset-card[data-preset="open"]').click();
await page.waitForTimeout(700);
await page.locator('#tab-link').click();
await page.waitForTimeout(150);
const pad = await page.locator('#link-pad').boundingBox();
const gx = 75 + 55 * 0.35;
const gy = 52 - 31 * 0.45;
await page.mouse.move(pad.x + pad.width * 0.5, pad.y + pad.height * 0.5);
await page.mouse.down();
await page.mouse.move(pad.x + pad.width * (gx / 150), pad.y + pad.height * (gy / 104), { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(150);
const indexLink = page.locator('#link-sliders input').nth(1);
await indexLink.focus();
await page.keyboard.press('End');
await page.waitForTimeout(150);
await page.evaluate(() => {
  const s = window.__PHALANX__.stage;
  const p = window.__PHALANX__.state.pose;
  s.applyPose(p, { animate: false });
  s.fitViewForPose(p, { animate: false, direction: [0.25, 0.06, 1] });
  s.applyPose(p, { animate: false });
});
await page.waitForTimeout(120);
await hideToast();
await page.screenshot({ path: `${shotDir}/05-link.png` });
await saveExport('phalanx_link_cel_1200x1500.png');
console.log('05-link', JSON.stringify(await page.evaluate(() => ({
  link: window.__PHALANX__.state.link,
  activePreset: window.__PHALANX__.state.activePreset,
}))));

// 06 — single-joint editor (two sliders: flex + spread, no rotation)
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('joint'));
await page.waitForTimeout(200);
await hideToast();
await page.screenshot({ path: `${shotDir}/06-joint.png` });
console.log('06-joint', JSON.stringify(await page.evaluate(() => ({
  labels: [...document.querySelectorAll('#joint-sliders .field-label')].map((e) => e.textContent),
}))));

// 07 — mirror toggle + custom palette selected
await page.evaluate(() => {
  const t = window.__PHALANX__;
  t.actions.setPoseTab('link');
  t.actions.setPalette('custom');
  t.actions.handleMirrorToggle();
});
await page.waitForTimeout(250);
await hideToast();
await page.screenshot({ path: `${shotDir}/07-mirror-custom.png` });
console.log('07-mirror-custom', JSON.stringify(await page.evaluate(() => ({
  mirror: window.__PHALANX__.state.mirror,
  palette: window.__PHALANX__.state.paletteId,
}))));

// 08 — content statement dialog (text sourced from Content announcement.md)
await page.evaluate(() => {
  const t = window.__PHALANX__;
  if (t.state.mirror) t.actions.handleMirrorToggle();
  t.actions.setPalette('default');
  t.actions.setPoseTab('link');
});
await page.waitForTimeout(150);
await page.locator('.footer .link-btn').click();
await page.waitForTimeout(200);
await hideToast();
await page.screenshot({ path: `${shotDir}/08-statement.png` });
console.log('08-statement', JSON.stringify(await page.evaluate(() => ({
  open: document.querySelector('#statement-dialog').open,
  title: document.querySelector('#statement-title').textContent.trim(),
}))));
await page.locator('[data-close-statement]').click();

if (errors.length) console.log('ERRORS', errors.join('\n'));
await page.close();
process.exit(0);
