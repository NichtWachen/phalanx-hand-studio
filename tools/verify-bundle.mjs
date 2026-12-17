// Phalanx Hand Studio — single-file (file://) verification.
// Requires a headless Edge with CDP on 9222.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9222';

const file = path.resolve('PHALANX-hand-studio.html');
const results = [];
function check(name, pass, detail = '') {
  const item = { name, pass: Boolean(pass) };
  if (detail !== '') item.detail = detail;
  results.push(item);
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

check('single-file HTML exists with the new brand filename', fs.existsSync(file) && fs.statSync(file).size > 1_000_000,
  `${path.basename(file)} ${fs.existsSync(file) ? fs.statSync(file).size : 0} bytes`);
check('old standalone filename is gone', !fs.existsSync('TEGAKI-hand-studio.html'));

const browser = await chromium.connectOverCDP(CDP_URL);
const page = await browser.contexts()[0].newPage();
const errors = [];
const httpRequests = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { if (/^https?:/i.test(r.url())) httpRequests.push(r.url()); });
await page.setViewportSize({ width: 1440, height: 900 });
const fileUrl = pathToFileURL(file).href;
await page.goto(fileUrl, { waitUntil: 'load', timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__STAGE_READY__ === true || window.__STAGE_ERROR__, null, { timeout: 30000 });
await page.waitForTimeout(500);
check('bundle boots from file:// without external network requests',
  !(await page.evaluate(() => window.__STAGE_ERROR__)) && httpRequests.length === 0,
  JSON.stringify({ error: await page.evaluate(() => window.__STAGE_ERROR__ || ''), httpRequests }));

const basic = await page.evaluate(() => ({
  title: document.title,
  wordmark: document.querySelector('.wordmark')?.textContent.trim(),
  body: document.body.innerText,
  linkActive: document.querySelector('.pose-tab.is-active')?.dataset.poseTab,
  order: [...document.querySelectorAll('.pose-tab')].map((b) => b.dataset.poseTab),
  sliders: document.querySelectorAll('#joint-sliders .field').length,
  buttons: [...document.querySelectorAll('.palette-btn')].map((b) => b.dataset.palette),
  footer: document.querySelector('.footer .link-btn')?.textContent.trim(),
}));
check('bundle shows the new Phalanx brand',
  basic.title.startsWith('Phalanx Hand Studio') && basic.wordmark === 'PHALANX',
  JSON.stringify({ title: basic.title, wordmark: basic.wordmark }));
const ui = await page.evaluate(() => ({
  seal: !!document.querySelector('.seal'),
  modelButtons: document.querySelectorAll('.model-btn, #model-switch').length,
  creditButtons: document.querySelectorAll('[data-open-credits], .masthead-meta .link-btn').length,
  banned: /TEGAKI|Fuka|BOOTH|TripoHand|模型授权|授权与署名/i.test(document.body.innerText),
  statement: document.querySelector('.footer .link-btn')?.textContent.trim(),
}));
check('no legacy model UI or credit text remains in the bundle', !ui.seal && ui.modelButtons === 0 && ui.creditButtons === 0
  && ui.banned === false && ui.statement === '内容声明 ↗', JSON.stringify(ui));
check('bundle LINK tab is first/default and the joint editor has two sliders',
  JSON.stringify(basic.order) === '["link","joint"]' && basic.linkActive === 'link' && basic.sliders === 2, JSON.stringify({ linkActive: basic.linkActive, order: basic.order, sliders: basic.sliders }));
check('bundle palettes are Default, Dark, Custom', JSON.stringify(basic.buttons) === '["default","dark","custom"]', JSON.stringify(basic.buttons));

// OPEN preset state
await page.evaluate(() => window.__PHALANX__.actions.applyPreset('open'));
await page.waitForTimeout(200);
const openInfo = await page.evaluate(() => JSON.parse(JSON.stringify({
  base: window.__PHALANX__.state.linkBasePose,
  labels: [...document.querySelectorAll('#joint-sliders .field-label')].map((e) => e.textContent),
})));
const nz = Object.entries(openInfo.base).filter(([, v]) => v[0] || v[1] || v[2]);
check('bundle OPEN preset carries only index_2 +2 / little_2 -5',
  nz.length === 2 && JSON.stringify(openInfo.base.index_2) === '[0,2,0]' && JSON.stringify(openInfo.base.little_2) === '[0,-5,0]', JSON.stringify(nz));

// Persistent link + mirror
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('link'));
const pad = await page.locator('#link-pad').boundingBox();
await page.mouse.move(pad.x + pad.width * 0.5, pad.y + pad.height * 0.5);
await page.mouse.down();
await page.mouse.move(pad.x + pad.width * 0.7, pad.y + pad.height * 0.3, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(100);
const link = await page.evaluate(() => JSON.parse(JSON.stringify(window.__PHALANX__.state.link)));
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('joint'));
await page.click('#rig-map .rig-node[data-joint="thumb_3"]');
await page.evaluate(() => {
  const input = document.querySelectorAll('#joint-sliders input')[0];
  input.value = '20'; input.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(100);
const afterJoint = await page.evaluate(() => ({
  link: JSON.parse(JSON.stringify(window.__PHALANX__.state.link)),
  base: window.__PHALANX__.state.linkBasePose.thumb_3,
}));
check('bundle linkage layer survives joint editing without baking', JSON.stringify(afterJoint.link) === JSON.stringify(link)
  && JSON.stringify(afterJoint.base) === '[20,0,0]', JSON.stringify(afterJoint));

await page.click('#mirror-toggle');
await page.waitForTimeout(150);
const mirror = await page.evaluate(() => ({
  state: window.__PHALANX__.state.mirror,
  stage: window.__PHALANX__.stage.mirror,
  scale: window.__PHALANX__.stage.model.scale.toArray(),
  light: JSON.parse(JSON.stringify(window.__PHALANX__.stage.light)),
  data: window.__PHALANX__.stage.exportPNG({ width: 600, height: 750 }).dataUrl,
}));
check('bundle MIRROR flips the model, keeps light, and renders', mirror.state === true && mirror.stage === true
  && JSON.stringify(mirror.scale) === '[10,10,-10]' && mirror.light.azimuth === 302 && mirror.data.startsWith('data:image/png;base64,') && mirror.data.length > 5000,
  JSON.stringify({ scale: mirror.scale, light: mirror.light }));
await page.click('#mirror-toggle');

const exportInfo = await page.evaluate(() => {
  const { dataUrl, width, height } = window.__PHALANX__.stage.exportPNG({ width: 1200, height: 1500 });
  return { width, height, bytes: Math.round(dataUrl.length * 0.75), prefix: dataUrl.slice(0, 22) };
});
check('bundle exports a 1200×1500 transparent PNG', exportInfo.width === 1200 && exportInfo.height === 1500
  && exportInfo.bytes > 5000 && exportInfo.prefix.startsWith('data:image/png;base64'), JSON.stringify(exportInfo));
await page.evaluate(() => window.__PHALANX__.actions.handleExport());
await page.waitForFunction(() => !!window.__PHALANX_LAST_EXPORT__, null, { timeout: 30000 }).catch(() => {});
const filename = await page.evaluate(() => window.__PHALANX_LAST_EXPORT__?.filename || '');
check('bundle export uses the phalanx_ filename prefix', filename.startsWith('phalanx_') && filename.endsWith('.png'), filename);

const dialog = await page.evaluate(() => {
  document.querySelector('.footer .link-btn').click();
  const d = document.querySelector('#statement-dialog');
  return { open: d?.open, title: document.querySelector('#statement-title')?.textContent.trim(), text: d?.innerText };
});
check('bundle content-statement dialog opens with the provided content statement', dialog.open === true && dialog.title === '内容声明'
  && /NichtWachen/.test(dialog.text) && /DeepSeek/.test(dialog.text) && /Tripo/.test(dialog.text)
  && !/待补充/.test(dialog.text) && !/TEGAKI|Fuka|BOOTH/i.test(dialog.text),
  JSON.stringify({ open: dialog.open, title: dialog.title }));
await page.evaluate(() => document.querySelector('[data-close-statement]')?.click());
check('bundle runs without console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

const passed = results.filter((r) => r.pass).length;
fs.mkdirSync('docs/verification', { recursive: true });
fs.writeFileSync('docs/verification/bundle-results.json', JSON.stringify({
  at: new Date().toISOString(), file: path.basename(file), bytes: fs.statSync(file).size,
  total: results.length, passed, failed: results.length - passed, results,
}, null, 2));
console.log(`BUNDLE SUMMARY: ${passed}/${results.length} passed, ${results.length - passed} failed`);
await page.close();
process.exit(passed === results.length ? 0 : 1);
