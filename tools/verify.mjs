// Phalanx Hand Studio — dev-server end-to-end verification.
// Requires the dev server (127.0.0.1:5173) and a headless Edge with CDP on 9222.
// Writes docs/verification/dev-results.json.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9222';

const url = process.argv[2] || 'http://127.0.0.1:5173/';
const results = [];
function check(name, pass, detail = '') {
  const item = { name, pass: Boolean(pass) };
  if (detail !== '') item.detail = detail;
  results.push(item);
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const read = (p) => fs.readFileSync(p, 'utf8');
const appFiles = ['index.html', 'src/main.js', 'src/style.css', 'src/hand/presets.js', 'src/hand/stage.js', 'src/hand/models.js', 'src/hand/shaders.js'];
const appText = appFiles.map((f) => read(f)).join('\n');

/* -------------------------- static checks -------------------------- */
check('legacy model asset and source files are gone',
  !fs.existsSync('src/assets/hand.glb') && !fs.existsSync('src/assets/hand_meta.json')
  && !fs.existsSync('.source') && !fs.existsSync('hand_rigging_model.zip'));
check('app sources contain no legacy branding',
  !/TEGAKI|Fuka|BOOTH/i.test(appText));
check('only the Tripo asset is bundled',
  fs.existsSync('src/assets/hand-tripo.glb') && fs.readdirSync('src/assets').filter((f) => f.endsWith('.glb')).join(',') === 'hand-tripo.glb');
const meta = JSON.parse(read('tripo-hand/rig/rig_meta.json'));
check('weights regenerated on the anatomical rig',
  meta.weights.zero_weight_verts === 0 && meta.weights.sum_not_one === 0 && meta.weights.max_influences <= 4
  && meta.source_sha_before === meta.source_sha_after, JSON.stringify({
    avg: meta.weights.avg_influences, zero: meta.weights.zero_weight_verts, glb: meta.glb_bytes,
  }));
check('thumb IP roll correction is present in binding metadata',
  meta.thumb_ip_roll?.bone === 'thumb_3' && meta.thumb_ip_roll?.angle_deg === 90
  && Math.abs(meta.thumb_ip_roll.roll_after_deg - meta.thumb_ip_roll.roll_before_deg - 90) < 0.01,
  JSON.stringify(meta.thumb_ip_roll));
const presetsMod = await import('../src/hand/presets.js').catch(() => null);
// The preset module is plain ESM (no Vite imports), so Node can import it directly.
const pmod = presetsMod || (await import('file:///' + path.resolve('src/hand/presets.js').replaceAll('\\', '/')));
const open = pmod.PRESETS.find((p) => p.id === 'open');
const openNonZero = Object.entries(open.pose).filter(([, v]) => v[0] !== 0 || v[1] !== 0 || v[2] !== 0);
check('OPEN preset is zeroed except index_2 spread +2 and little_2 spread -5',
  openNonZero.length === 2
  && JSON.stringify(open.pose.index_2) === '[0,2,0]'
  && JSON.stringify(open.pose.little_2) === '[0,-5,0]',
  JSON.stringify(openNonZero));
check('rotation axis removed from presets/UI',
  pmod.AXIS_KEYS.length === 2 && pmod.AXIS_KEYS.join(',') === 'flex,spread'
  && !pmod.AXIS_LABELS.finger.some((l) => /旋转|TWIST|ROLL/i.test(l.cn + l.en)));
check('palette list is Default then Dark with exact requested colours',
  pmod.PALETTES.length === 2
  && JSON.stringify(pmod.PALETTES.map((p) => [p.id, p.cn, p.en, p.base.toUpperCase(), p.shade.toUpperCase()])) ===
     JSON.stringify([
       ['default', '默认', 'Default', '#F2EBE5', '#E2D6D1'],
       ['dark', '深色', 'Dark', '#F2E1D8', '#CFA29C'],
     ]),
  JSON.stringify(pmod.PALETTES));

/* --------------------------- browser run --------------------------- */
const browser = await chromium.connectOverCDP(CDP_URL);
const page = await browser.contexts()[0].newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__STAGE_READY__ === true || window.__STAGE_ERROR__, null, { timeout: 30000 });
await page.waitForTimeout(600);
check('page boots without a WebGL error', !(await page.evaluate(() => window.__STAGE_ERROR__)));

const brand = await page.evaluate(() => ({
  title: document.title,
  wordmark: document.querySelector('.wordmark')?.textContent.trim(),
  seal: !!document.querySelector('.seal'),
  body: document.body.innerText,
  rails: [...document.querySelectorAll('.stage-rail')].map((e) => e.textContent.trim()),
  footerRight: document.querySelector('.footer .link-btn')?.textContent.trim(),
  topButtons: [...document.querySelectorAll('.masthead-meta button, .masthead-meta a')].length,
  noSwitch: !document.querySelector('#model-switch') && !document.querySelector('.model-btn'),
  footerMid: document.querySelector('.footer-mid')?.textContent.trim(),
}));
check('branding renamed to Phalanx Hand Studio / PHALANX', /Phalanx Hand Studio/.test(brand.title) && brand.wordmark === 'PHALANX'
  && brand.rails.some((r) => r.includes('PHALANX')) && brand.rails.every((r) => !/TEGAKI/i.test(r)), JSON.stringify({ title: brand.title, wordmark: brand.wordmark }));
check('red seal and old model/credit UI removed',
  !brand.seal && brand.noSwitch && brand.topButtons === 0
  && !/TEGAKI|Fuka|BOOTH|TripoHand|模型授权|授权与署名|素体 A|新模 B/i.test(brand.body),
  JSON.stringify({ topButtons: brand.topButtons, footerRight: brand.footerRight }));
check('bottom-right content-statement button renamed', brand.footerRight === '内容声明 ↗', brand.footerRight);

const tabs = await page.evaluate(() => ({
  order: [...document.querySelectorAll('.pose-tab')].map((b) => b.dataset.poseTab),
  active: [...document.querySelectorAll('.pose-tab.is-active')].map((b) => b.dataset.poseTab),
  pane: document.querySelector('.pose-pane:not([hidden])')?.id,
  reset: document.querySelector('#pose-reset')?.textContent.trim(),
  caption: document.querySelector('.link-caption')?.textContent.trim(),
}));
check('LINK tab precedes JOINT and is the initial tab', JSON.stringify(tabs.order) === '["link","joint"]'
  && JSON.stringify(tabs.active) === '["link"]' && tabs.pane === 'pose-pane-link', JSON.stringify(tabs));

const jointUi = await page.evaluate(() => {
  window.__PHALANX__.actions.setPoseTab('joint');
  return {
    sliders: document.querySelectorAll('#joint-sliders .field').length,
    labels: [...document.querySelectorAll('#joint-sliders .field-label')].map((e) => e.textContent),
    reset: document.querySelector('#pose-reset')?.textContent.trim(),
  };
});
check('single-joint editor exposes exactly two sliders (no rotation)',
  jointUi.sliders === 2 && jointUi.labels.length === 2 && !/旋转|TWIST|ROLL/i.test(jointUi.labels.join(' ')), JSON.stringify(jointUi));

const palettes = await page.evaluate(() => ({
  btns: [...document.querySelectorAll('.palette-btn')].map((b) => b.dataset.palette),
  name: document.querySelector('#palette-name')?.textContent.trim(),
  colors: Object.fromEntries([...document.querySelectorAll('.palette-btn')].filter((b) => b.dataset.palette !== 'custom')
    .map((b) => [b.dataset.palette, [getComputedStyle(b).getPropertyValue('--base').trim(), getComputedStyle(b).getPropertyValue('--shade').trim()]])),
}));
check('palette buttons are Default, Dark, then custom',
  JSON.stringify(palettes.btns) === '["default","dark","custom"]' && palettes.name === '默认 / Default', JSON.stringify(palettes));
await page.click('.palette-btn[data-palette="dark"]');
await page.waitForTimeout(80);
const darkInfo = await page.evaluate(() => ({
  id: window.__PHALANX__.state.paletteId,
  stage: { base: window.__PHALANX__.stage.palette.base, shade: window.__PHALANX__.stage.palette.shade },
  name: document.querySelector('#palette-name')?.textContent.trim(),
}));
check('Dark palette applies the original porcelain pair', darkInfo.id === 'dark' && darkInfo.stage.base === '#F2E1D8' && darkInfo.stage.shade === '#CFA29C'
  && darkInfo.name === '深色 / Dark', JSON.stringify(darkInfo));
await page.click('.palette-btn[data-palette="custom"]');
await page.waitForTimeout(80);
const customInfo = await page.evaluate(() => ({
  rowHidden: document.querySelector('#custom-palette')?.hidden,
  inputs: [...document.querySelectorAll('#custom-palette input')].map((i) => i.value.toLowerCase()),
  name: document.querySelector('#palette-name')?.textContent.trim(),
}));
check('custom palette button reveals two editable colours', customInfo.rowHidden === false && customInfo.inputs.length === 2
  && customInfo.name === '自定义 / Custom', JSON.stringify(customInfo));
await page.evaluate(() => {
  const a = document.querySelector('#custom-base'); a.value = '#eadfd8'; a.dispatchEvent(new Event('input', { bubbles: true }));
  const b = document.querySelector('#custom-shade'); b.value = '#cdbcb3'; b.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(100);
const customApplied = await page.evaluate(() => ({
  stage: { base: window.__PHALANX__.stage.palette.base, shade: window.__PHALANX__.stage.palette.shade },
  stored: JSON.parse(localStorage.getItem('phalanx.settings.v1') || '{}').customPalette,
}));
check('custom colours apply to the renderer and persist under new keys',
  customApplied.stage.base === '#EADFD8' && customApplied.stage.shade === '#CDBCB3'
  && customApplied.stored?.base === '#EADFD8' && customApplied.stored?.shade === '#CDBCB3', JSON.stringify(customApplied));
await page.click('.palette-btn[data-palette="default"]');
await page.waitForTimeout(80);

// Mirror button geometry and behaviour
const mirrorBefore = await page.evaluate(() => {
  const m = document.querySelector('#mirror-toggle').getBoundingClientRect();
  const r = document.querySelector('#reset-view').getBoundingClientRect();
  const stack = [...document.querySelector('.hud-stack').children].map((e) => e.id);
  const s = window.__PHALANX__.stage;
  return {
    stack, m: { w: m.width, h: m.height, top: m.top, left: m.left }, r: { w: r.width, h: r.height, top: r.top, left: r.left },
    scale: s.model.scale.toArray(), light: JSON.parse(JSON.stringify(s.light)),
    quats: Object.fromEntries(Object.entries(s.joints).map(([k, j]) => [k, j.bone.quaternion.toArray()])),
  };
});
check('MIRROR sits above RESET and matches its size',
  JSON.stringify(mirrorBefore.stack) === '["mirror-toggle","reset-view"]'
  && Math.abs(mirrorBefore.m.top - mirrorBefore.r.top) > 0 && Math.abs(mirrorBefore.m.top - mirrorBefore.r.top) < mirrorBefore.m.h + 20
  && Math.abs(mirrorBefore.m.w - mirrorBefore.r.w) < 1 && Math.abs(mirrorBefore.m.h - mirrorBefore.r.h) < 1,
  JSON.stringify(mirrorBefore));
await page.click('#mirror-toggle');
await page.waitForTimeout(120);
const mirrorAfter = await page.evaluate(() => {
  const s = window.__PHALANX__.stage;
  return {
    state: window.__PHALANX__.state.mirror, stage: s.mirror, pressed: document.querySelector('#mirror-toggle').getAttribute('aria-pressed'),
    scale: s.model.scale.toArray(), light: JSON.parse(JSON.stringify(s.light)),
    quats: Object.fromEntries(Object.entries(s.joints).map(([k, j]) => [k, j.bone.quaternion.toArray()])),
    dataUrl: s.exportPNG({ width: 400, height: 500 }).dataUrl,
  };
});
const quatsSame = JSON.stringify(mirrorBefore.quats) === JSON.stringify(mirrorAfter.quats);
check('MIRROR flips only the model geometry (light + bone rotations untouched)',
  mirrorAfter.state === true && mirrorAfter.stage === true && mirrorAfter.pressed === 'true'
  && JSON.stringify(mirrorAfter.scale) === '[10,10,-10]'
  && JSON.stringify(mirrorBefore.light) === JSON.stringify(mirrorAfter.light) && quatsSame
  && mirrorAfter.dataUrl.startsWith('data:image/png;base64,') && mirrorAfter.dataUrl.length > 5000,
  JSON.stringify({ scale: mirrorAfter.scale, quatsSame, light: mirrorAfter.light }));
// Mirror must not interfere with bone dynamics.
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('joint'));
await page.click('#rig-map .rig-node[data-joint="thumb_3"]');
await page.waitForTimeout(80);
await page.evaluate(() => {
  const input = document.querySelectorAll('#joint-sliders input')[0];
  input.value = '35';
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(120);
const thumbDriven = await page.evaluate(() => ({
  mirror: window.__PHALANX__.state.mirror,
  pose: window.__PHALANX__.state.pose.thumb_3,
  base: window.__PHALANX__.state.linkBasePose.thumb_3,
  labels: [...document.querySelectorAll('#joint-sliders .field-label')].map((e) => e.textContent),
  quat: window.__PHALANX__.stage.joints.thumb_3.bone.quaternion.toArray(),
}));
check('thumb IP joint still articulates while mirrored', thumbDriven.mirror === true && thumbDriven.pose[0] === 35
  && JSON.stringify(thumbDriven.base) === '[35,0,0]', JSON.stringify(thumbDriven));
await page.click('#mirror-toggle');
await page.waitForTimeout(100);
const mirrorOff = await page.evaluate(() => ({
  state: window.__PHALANX__.state.mirror, scale: window.__PHALANX__.stage.model.scale.toArray(),
}));
check('MIRROR toggles back cleanly', mirrorOff.state === false && JSON.stringify(mirrorOff.scale) === '[10,10,10]', JSON.stringify(mirrorOff));

// OPEN preset must apply on the joint layer, keeping linkage values around.
await page.evaluate(() => {
  const t = window.__PHALANX__;
  t.actions.applyPreset('open');
});
await page.waitForTimeout(150);
const openState = await page.evaluate(() => ({
  base: window.__PHALANX__.state.linkBasePose,
  active: window.__PHALANX__.state.activePreset,
  labels: [...document.querySelectorAll('#joint-sliders .field-label')].map((e) => e.textContent),
}));
const openNZ = Object.entries(openState.base).filter(([, v]) => v[0] !== 0 || v[1] !== 0 || v[2] !== 0);
check('OPEN gesture loads with only the two requested spreads',
  openState.active === 'open' && openNZ.length === 2 && JSON.stringify(openState.base.index_2) === '[0,2,0]'
  && JSON.stringify(openState.base.little_2) === '[0,-5,0]', JSON.stringify(openNZ));

// Persistent linkage layer: set hand + finger values, then edit/reset a joint and load presets.
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('link'));
await page.waitForTimeout(100);
const pad = await page.locator('#link-pad').boundingBox();
await page.mouse.move(pad.x + pad.width * 0.5, pad.y + pad.height * 0.5);
await page.mouse.down();
await page.mouse.move(pad.x + pad.width * 0.72, pad.y + pad.height * 0.27, { steps: 5 });
await page.mouse.up();
await page.evaluate(() => {
  const finger = document.querySelectorAll('#link-sliders input')[1];
  finger.value = '1'; finger.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(100);
const linkSet = await page.evaluate(() => JSON.parse(JSON.stringify(window.__PHALANX__.state.link)));
check('linkage controls can be set from the UI', linkSet.hand.x !== 0 && linkSet.hand.y !== 0 && linkSet.fingers.index === 1, JSON.stringify(linkSet));

await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('joint'));
await page.click('#rig-map .rig-node[data-joint="thumb_3"]');
await page.waitForTimeout(80);
await page.evaluate(() => {
  const input = document.querySelectorAll('#joint-sliders input')[0];
  input.value = '25';
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(120);
const afterJoint = await page.evaluate(() => ({
  link: JSON.parse(JSON.stringify(window.__PHALANX__.state.link)),
  baseThumb: window.__PHALANX__.state.linkBasePose.thumb_3,
  poseThumb: window.__PHALANX__.state.pose.thumb_3,
  base: JSON.parse(JSON.stringify(window.__PHALANX__.state.linkBasePose)),
  pose: JSON.parse(JSON.stringify(window.__PHALANX__.state.pose)),
  fields: [...document.querySelectorAll('#joint-sliders input')].map((i) => i.value),
}));
const expectedAfterJoint = pmod.composeLinkedPose(afterJoint.base, linkSet);
check('editing a joint never bakes/clears the linkage values', JSON.stringify(afterJoint.link) === JSON.stringify(linkSet)
  && JSON.stringify(afterJoint.baseThumb) === '[25,0,0]'
  && JSON.stringify(afterJoint.fields) === '["25","0"]'
  && JSON.stringify(afterJoint.pose) === JSON.stringify(expectedAfterJoint),
  JSON.stringify({ link: afterJoint.link, baseThumb: afterJoint.baseThumb, poseThumb: afterJoint.poseThumb }));

await page.click('#pose-reset'); // selected joint zero, link retained
await page.waitForTimeout(120);
const afterJointReset = await page.evaluate(() => ({
  link: JSON.parse(JSON.stringify(window.__PHALANX__.state.link)),
  baseThumb: window.__PHALANX__.state.linkBasePose.thumb_3,
  tab: window.__PHALANX__.state.poseTab,
}));
check('resetting a joint keeps the linkage layer', JSON.stringify(afterJointReset.link) === JSON.stringify(linkSet)
  && JSON.stringify(afterJointReset.baseThumb) === '[0,0,0]', JSON.stringify(afterJointReset));

await page.evaluate(() => window.__PHALANX__.actions.applyPreset('fist'));
await page.waitForTimeout(250);
const afterPreset = await page.evaluate(() => ({
  link: JSON.parse(JSON.stringify(window.__PHALANX__.state.link)),
  base: window.__PHALANX__.state.linkBasePose,
  pose: window.__PHALANX__.state.pose,
  active: window.__PHALANX__.state.activePreset,
  linkInputs: [...document.querySelectorAll('#link-sliders input')].map((i) => i.value),
}));
const expectedFist = pmod.composeLinkedPose(pmod.PRESETS.find((p) => p.id === 'fist').pose, linkSet);
check('loading a preset replaces the joint layer but preserves linkage (effective pose = base + link)',
  JSON.stringify(afterPreset.link) === JSON.stringify(linkSet) && afterPreset.active === 'fist'
  && JSON.stringify(afterPreset.pose) === JSON.stringify(expectedFist)
  && afterPreset.linkInputs[1] === '1', JSON.stringify({ link: afterPreset.link, active: afterPreset.active }));
check('linkage values survive tab switches (JOINT → LINK)',
  (await page.evaluate(() => { window.__PHALANX__.actions.setPoseTab('link'); return JSON.stringify(window.__PHALANX__.state.link); })) === JSON.stringify(linkSet));
await page.evaluate(() => window.__PHALANX__.actions.setPoseTab('link'));
await page.waitForTimeout(80);

// Export on the current (linked) state
const exportInfo = await page.evaluate(async () => {
  const s = window.__PHALANX__.stage;
  const { dataUrl, width, height } = s.exportPNG({ width: 1200, height: 1500 });
  const blob = await (await fetch(dataUrl)).blob();
  const img = new Image();
  img.src = dataUrl;
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
  const c = document.createElement('canvas'); c.width = 1200; c.height = 1500;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
  return { bytes: blob.size, width, height, corners: [px(0, 0), px(1199, 0), px(0, 1499), px(1199, 1499)], center: px(600, 750) };
});
check('native transparent export still works under the new UI', exportInfo.width === 1200 && exportInfo.height === 1500
  && exportInfo.corners.every((c) => c[3] === 0) && exportInfo.center[3] > 0, JSON.stringify(exportInfo));
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }).catch(() => null),
  page.evaluate(() => window.__PHALANX__.actions.handleExport()),
]);
await page.waitForTimeout(800);
const exported = await page.evaluate(() => window.__PHALANX_LAST_EXPORT__);
check('export filenames use the phalanx_ prefix', exported?.filename?.startsWith('phalanx_') && exported.filename.endsWith('.png')
  && (download ? download.suggestedFilename().startsWith('phalanx_') : true), JSON.stringify({ filename: exported?.filename, download: download?.suggestedFilename() }));

// Statement dialog
const dlg = await page.evaluate(() => {
  const btn = document.querySelector('.footer .link-btn');
  btn.click();
  const d = document.querySelector('#statement-dialog');
  return { open: d?.open, title: document.querySelector('#statement-title')?.textContent.trim(), label: document.querySelector('.dialog-head .micro')?.textContent.trim(), text: d?.innerText.trim() };
});
check('content-statement dialog opens with the provided content statement',
  dlg.open === true && dlg.title === '内容声明' && /内容声明/.test(dlg.label)
  && /NichtWachen/.test(dlg.text) && /DeepSeek/.test(dlg.text) && /Tripo/.test(dlg.text)
  && !/待补充/.test(dlg.text) && !/TEGAKI|Fuka|BOOTH/i.test(dlg.text), JSON.stringify(dlg));
await page.click('[data-close-statement]');
await page.waitForTimeout(80);
check('statement dialog closes cleanly', await page.evaluate(() => !document.querySelector('#statement-dialog').open));

// New storage keys only
const store = await page.evaluate(() => Object.keys(localStorage));
check('settings/presets now use phalanx.* storage keys', store.includes('phalanx.settings.v1') && !store.some((k) => /tegaki/i.test(k)), JSON.stringify(store));
check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

const passed = results.filter((r) => r.pass).length;
fs.mkdirSync('docs/verification', { recursive: true });
fs.writeFileSync('docs/verification/dev-results.json', JSON.stringify({ at: new Date().toISOString(), url, total: results.length, passed, failed: results.length - passed, results }, null, 2));
console.log(`SUMMARY: ${passed}/${results.length} passed, ${results.length - passed} failed`);
await page.close();
process.exit(passed === results.length ? 0 : 1);
