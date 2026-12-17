import '@fontsource/jost/latin-200.css';
import '@fontsource/jost/latin-300.css';
import '@fontsource/jost/latin-400.css';
import './style.css';

import { HandStage } from './hand/stage.js';
import {
  JOINTS, JOINT_MAP, RIG_NODES, RIG_LINKS, RIG_TIPS, RIG_STEM,
  jointRanges, AXIS_KEYS, AXIS_LABELS,
  PRESETS, DEFAULT_PRESET_ID, PALETTES, MODES, EXPORT_SIZES, PREVIEW_BGS, DEFAULTS, STORAGE_KEYS,
  clonePose, LINK_FINGERS, emptyLink, composeLinkedPose,
} from './hand/presets.js';
import { PRESET_ICONS } from './assets/preset-icons.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const ANIM = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EXPORT_NOTE_DEFAULT = '仅导出画布内的模型与线稿，不含界面与预览底色。';
const MAX_CUSTOM = 24;

/* -------------------------------------------------------------------------- */
/*  State                                                                     */
/* -------------------------------------------------------------------------- */

function readJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode / file quarantine) — app still works */
  }
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function numOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
function safeColor(value, fallback) {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value.toUpperCase() : fallback;
}

function normalizePose(raw) {
  const pose = {};
  for (const j of JOINTS) {
    const r = jointRanges(j.id);
    const src = Array.isArray(raw?.[j.id]) ? raw[j.id] : [];
    pose[j.id] = [
      clamp(numOr(src[0], 0), r.flex[0], r.flex[1]),
      clamp(numOr(src[1], 0), r.spread[0], r.spread[1]),
      0,
    ];
  }
  return pose;
}

function loadCustomPresets() {
  const raw = readJSON(STORAGE_KEYS.presets, []);
  if (!Array.isArray(raw)) return [];
  const out = [];
  const ids = new Set();
  for (const item of raw.slice(0, MAX_CUSTOM)) {
    if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
    const id = item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28) || `c${out.length}`;
    if (ids.has(id)) continue;
    const name = item.name.trim().slice(0, 14) || '未命名手势';
    ids.add(id);
    out.push({ id, name, pose: normalizePose(item.pose) });
  }
  return out;
}

function loadSettings() {
  const raw = readJSON(STORAGE_KEYS.settings, {}) || {};
  const modes = MODES.map((m) => m.id);
  const sizes = EXPORT_SIZES.map((s) => s.id);
  const bgs = PREVIEW_BGS.map((b) => b.id);
  const lightRaw = raw.light || {};
  const customRaw = raw.customPalette || {};
  const paletteIds = [...PALETTES.map((p) => p.id), 'custom'];
  return {
    mode: modes.includes(raw.mode) ? raw.mode : DEFAULTS.mode,
    paletteId: paletteIds.includes(raw.paletteId) ? raw.paletteId : DEFAULTS.paletteId,
    customPalette: {
      base: safeColor(customRaw.base, '#F2EBE5'),
      shade: safeColor(customRaw.shade, '#E2D6D1'),
    },
    mirror: Boolean(raw.mirror),
    light: {
      azimuth: Math.round(((numOr(lightRaw.azimuth, DEFAULTS.light.azimuth) % 360) + 360) % 360),
      elevation: Math.round(clamp(numOr(lightRaw.elevation, DEFAULTS.light.elevation), 0, 90)),
      threshold: Math.round(clamp(numOr(lightRaw.threshold, DEFAULTS.light.threshold), -0.6, 0.6) * 100) / 100,
    },
    lineWidth: Math.round(clamp(numOr(raw.lineWidth, DEFAULTS.lineWidth), 0.6, 4.0) * 10) / 10,
    exportSize: sizes.includes(raw.exportSize) ? raw.exportSize : DEFAULTS.exportSize,
    previewBg: bgs.includes(raw.previewBg) ? raw.previewBg : DEFAULTS.previewBg,
  };
}

const initialPose = clonePose(PRESETS.find((p) => p.id === DEFAULT_PRESET_ID).pose);
const settings = loadSettings();
const state = {
  mode: settings.mode,
  paletteId: settings.paletteId,
  light: settings.light,
  lineWidth: settings.lineWidth,
  exportSize: settings.exportSize,
  previewBg: settings.previewBg,
  customPalette: settings.customPalette,
  /** Effective joint pose (what the stage, saving and export use). */
  pose: clonePose(initialPose),
  /** Persistent joint layer; effective pose = linked(base, link). Never baked. */
  linkBasePose: clonePose(initialPose),
  link: emptyLink(),
  poseTab: 'link',
  selectedJoint: 'index_2',
  activePreset: DEFAULT_PRESET_ID,
  mirror: settings.mirror,
  customPresets: loadCustomPresets(),
};

function saveSettings() {
  writeJSON(STORAGE_KEYS.settings, {
    mode: state.mode,
    paletteId: state.paletteId,
    customPalette: state.customPalette,
    mirror: state.mirror,
    light: state.light,
    lineWidth: state.lineWidth,
    exportSize: state.exportSize,
    previewBg: state.previewBg,
  });
}

function saveCustomPresets() {
  writeJSON(STORAGE_KEYS.presets, state.customPresets.map((p) => ({ id: p.id, name: p.name, pose: p.pose })));
}

/* -------------------------------------------------------------------------- */
/*  Runtime flags + tiny helpers                                              */
/* -------------------------------------------------------------------------- */

let stage = null;
let stageReady = false;
let exporting = false;
let toastTimer = 0;
let padPointerId = null;
let linkPadPointerId = null;

const paletteById = (id) => {
  if (id === 'custom') {
    return { id: 'custom', cn: '自定义', en: 'Custom', base: state.customPalette.base, shade: state.customPalette.shade };
  }
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
};
const sizeById = (id) => EXPORT_SIZES.find((s) => s.id === id) || EXPORT_SIZES[1];

const fmtDeg = (v) => `${Math.round(v)}°`;
const fmtSigned = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const fmtPx = (v) => `${Number(v).toFixed(1)} px`;

function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 2500);
}

/* -------------------------------------------------------------------------- */
/*  Slider field factory                                                      */
/* -------------------------------------------------------------------------- */

function createField({ onInput, className = '' }) {
  const el = document.createElement('div');
  el.className = `field${className ? ` ${className}` : ''}`;
  const head = document.createElement('div');
  head.className = 'field-head';
  const label = document.createElement('span');
  label.className = 'field-label';
  const valueEl = document.createElement('span');
  valueEl.className = 'field-value';
  head.append(label, valueEl);
  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'range';
  el.append(head, input);

  let fmt = (v) => `${v}`;
  let cnLabel = '';

  function paint() {
    const v = Number(input.value);
    const min = Number(input.min);
    const max = Number(input.max);
    const p = max > min ? ((v - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--p', `${clamp(p, 0, 100).toFixed(2)}%`);
    const text = fmt(v);
    valueEl.textContent = text;
    input.setAttribute('aria-valuetext', text);
  }

  input.addEventListener('input', () => {
    if (input.disabled) return;
    paint();
    onInput?.(Number(input.value));
  });

  const api = {
    el,
    input,
    configure({ min, max, step, value, label: cn, en, format, ariaLabel }) {
      if (min !== undefined) input.min = String(min);
      if (max !== undefined) input.max = String(max);
      if (step !== undefined) input.step = String(step);
      if (format) fmt = format;
      if (cn !== undefined) cnLabel = cn;
      label.innerHTML = `${cnLabel}${en ? ` <em>${en}</em>` : ''}`;
      input.setAttribute('aria-label', ariaLabel || `${cnLabel}${en ? ` ${en}` : ''}`);
      if (value !== undefined) input.value = String(value);
      paint();
      return api;
    },
    setValue(v) {
      input.value = String(v);
      paint();
    },
    setDisabled(flag) {
      input.disabled = Boolean(flag);
    },
    paint,
  };
  return api;
}

/* -------------------------------------------------------------------------- */
/*  UI construction                                                           */
/* -------------------------------------------------------------------------- */

const modeBtns = new Map();
const paletteBtns = new Map();
const bgBtns = new Map();
const sizeBtns = new Map();
const presetBtns = new Map();
const jointFields = [];
const linkFields = new Map();
let lightFields = [];
let lineField = null;

const LINK_PAD_GEOM = { cx: 75, cy: 52, hx: 55, hy: 31, vw: 150, vh: 104 };

const LIGHT_DEFS = [
  { key: 'azimuth', cn: '光源方位', en: 'AZIMUTH', min: 0, max: 360, step: 1, format: fmtDeg },
  { key: 'elevation', cn: '光源仰角', en: 'ELEVATION', min: 0, max: 90, step: 1, format: fmtDeg },
  { key: 'threshold', cn: '明暗阈值', en: 'THRESHOLD', min: -0.6, max: 0.6, step: 0.02, format: fmtSigned },
];

function buildRigMap() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 168 138');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', '手部骨骼示意图，选择要调整的关节');

  const addLine = (a, b, cls) => {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', a[0]);
    l.setAttribute('y1', a[1]);
    l.setAttribute('x2', b[0]);
    l.setAttribute('y2', b[1]);
    l.setAttribute('class', cls);
    svg.appendChild(l);
  };

  RIG_TIPS.forEach((t) => addLine(RIG_NODES[t.from], t.to, 'rig-tip'));
  addLine(RIG_STEM.from, RIG_STEM.to, 'rig-stem');
  RIG_LINKS.forEach(([a, b]) => addLine(RIG_NODES[a], RIG_NODES[b], 'rig-link'));

  for (const j of JOINTS) {
    const [x, y] = RIG_NODES[j.id];
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'rig-node');
    g.dataset.joint = j.id;
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${j.part} ${j.cn}，${j.en}`);
    const title = document.createElementNS(NS, 'title');
    title.textContent = `${j.part} · ${j.cn}（${j.en}）`;
    g.appendChild(title);
    const mkCircle = (cls, r) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('class', cls);
      c.setAttribute('cx', x);
      c.setAttribute('cy', y);
      c.setAttribute('r', r);
      return c;
    };
    g.append(mkCircle('hit', 7.6), mkCircle('halo', 7), mkCircle('dot', 3.8));
    const pick = () => selectJoint(j.id);
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
    svg.appendChild(g);
  }
  $('#rig-map').appendChild(svg);
}

function buildJointSliders() {
  const wrap = $('#joint-sliders');
  for (let i = 0; i < AXIS_KEYS.length; i++) {
    const f = createField({
      onInput: (v) => handleJointInput(i, Math.round(v)),
    });
    jointFields.push(f);
    wrap.appendChild(f.el);
  }
}

function buildLinkSliders() {
  const wrap = $('#link-sliders');
  for (const finger of LINK_FINGERS) {
    const field = createField({
      onInput: (v) => handleFingerLink(finger.id, v),
    });
    field.configure({
      min: 0,
      max: 1,
      step: 0.01,
      value: 0,
      label: finger.cn,
      en: finger.en,
      format: (v) => `${Math.round(v * 100)}%`,
      ariaLabel: `${finger.cn}联动屈伸 ${finger.en}`,
    });
    linkFields.set(finger.id, field);
    wrap.appendChild(field.el);
  }
}

function buildModeButtons() {
  const wrap = $('#mode-seg');
  for (const m of MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn';
    b.dataset.mode = m.id;
    b.title = m.caption;
    b.innerHTML = `${m.cn} <em>${m.en}</em>`;
    b.addEventListener('click', () => setMode(m.id));
    modeBtns.set(m.id, b);
    wrap.appendChild(b);
  }
}

function paintCustomPaletteButton() {
  const b = paletteBtns.get('custom');
  if (!b) return;
  b.style.setProperty('--base', state.customPalette.base);
  b.style.setProperty('--shade', state.customPalette.shade);
  b.title = `自定义 / CUSTOM — 受光 ${state.customPalette.base} · 背光 ${state.customPalette.shade}`;
}

function buildPaletteButtons() {
  const wrap = $('#palettes');
  for (const p of PALETTES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'palette-btn';
    b.dataset.palette = p.id;
    b.style.setProperty('--base', p.base);
    b.style.setProperty('--shade', p.shade);
    b.title = `${p.cn} / ${p.en} — 受光 ${p.base} · 背光 ${p.shade}`;
    b.setAttribute('aria-label', `配色：${p.cn} ${p.en}`);
    b.addEventListener('click', () => setPalette(p.id));
    paletteBtns.set(p.id, b);
    wrap.appendChild(b);
  }

  // Custom palette button — its two colours are editable below the row.
  const custom = document.createElement('button');
  custom.type = 'button';
  custom.className = 'palette-btn palette-btn--custom';
  custom.dataset.palette = 'custom';
  custom.setAttribute('aria-label', '配色：自定义 CUSTOM');
  custom.addEventListener('click', () => setPalette('custom'));
  paletteBtns.set('custom', custom);
  wrap.appendChild(custom);
  paintCustomPaletteButton();

  const baseInput = $('#custom-base');
  const shadeInput = $('#custom-shade');
  const onCustomColor = () => {
    state.customPalette.base = safeColor(baseInput.value, state.customPalette.base);
    state.customPalette.shade = safeColor(shadeInput.value, state.customPalette.shade);
    paintCustomPaletteButton();
    if (state.paletteId === 'custom' && stageReady) stage.setPalette(paletteById('custom'));
    refreshPaletteUI();
    saveSettings();
    resetExportNote();
  };
  baseInput.addEventListener('input', onCustomColor);
  shadeInput.addEventListener('input', onCustomColor);
}

function buildLightFields() {
  const wrap = $('#light-fields');
  lightFields = LIGHT_DEFS.map((def) => {
    const f = createField({
      onInput: (v) => {
        const val = def.key === 'threshold' ? Math.round(v * 100) / 100 : Math.round(v);
        state.light[def.key] = val;
        if (stageReady) stage.setLight(state.light);
        updateLightHud();
        saveSettings();
        resetExportNote();
      },
    });
    f.configure({
      ...def,
      value: state.light[def.key],
      ariaLabel: `${def.cn} ${def.en}`,
    });
    wrap.appendChild(f.el);
    return f;
  });
}

function buildLineField() {
  lineField = createField({
    onInput: (v) => {
      state.lineWidth = Math.round(v * 10) / 10;
      if (stageReady) stage.setLineWidth(state.lineWidth);
      refreshLineUI();
      saveSettings();
      resetExportNote();
    },
  });
  lineField.configure({
    min: 0.6,
    max: 4.0,
    step: 0.1,
    value: state.lineWidth,
    label: '线稿粗细',
    en: 'WEIGHT',
    format: fmtPx,
    ariaLabel: '线稿粗细 WEIGHT',
  });
  $('#line-field').appendChild(lineField.el);
}

function buildBgDots() {
  const wrap = $('#bg-dots');
  for (const bg of PREVIEW_BGS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bg-dot';
    b.dataset.bg = bg.id;
    b.title = `${bg.cn} ${bg.en}（仅预览，不参与导出）`;
    b.setAttribute('aria-label', `预览底色：${bg.cn}`);
    b.addEventListener('click', () => setPreviewBg(bg.id));
    bgBtns.set(bg.id, b);
    wrap.appendChild(b);
  }
}

function glyphMarkup(id) {
  const icon = PRESET_ICONS[id];
  if (icon) return `<img src="${icon}" alt="" draggable="false">`;
  return `<svg viewBox="0 0 40 28" aria-hidden="true"><path d="M13 26V17c-3-.2-5-2.2-6-6 .2-1.4 2-1.5 2.6-.2L12 14V6c0-1.8 2.3-1.8 2.3 0v7V4.5c0-1.8 2.3-1.8 2.3 0V13V6c0-1.8 2.3-1.8 2.3 0v7V8c0-1.8 2.3-1.8 2.3 0v11c0 3 2 3.8 3.8.8l1.3-2.8c.6-1.3 2.4-.5 1.8.8l-1.9 5.3c-1 2.8-3 3.7-6 3.9V26" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function buildPresetCards() {
  const wrap = $('#preset-grid');
  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset-card';
    b.dataset.preset = p.id;
    b.title = `${p.cn} · ${p.en} — ${p.note}`;
    b.setAttribute('aria-label', `载入手势预设：${p.cn} ${p.en}`);
    b.innerHTML = `<span class="preset-glyph">${glyphMarkup(p.id)}</span><span class="pc-cn">${p.cn}</span><span class="pc-en">${p.en}</span>`;
    b.addEventListener('click', () => applyPreset(p.id));
    presetBtns.set(p.id, b);
    wrap.appendChild(b);
  }
}

function buildSizeButtons() {
  const wrap = $('#size-seg');
  for (const s of EXPORT_SIZES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn';
    b.dataset.size = s.id;
    b.title = `导出 ${s.width} × ${s.height} px`;
    b.innerHTML = `<span class="sz">${s.label}</span><em>${s.width}</em>`;
    b.addEventListener('click', () => setExportSize(s.id));
    sizeBtns.set(s.id, b);
    wrap.appendChild(b);
  }
}

function renderSavedList() {
  const list = $('#saved-list');
  list.replaceChildren();
  if (!state.customPresets.length) {
    list.classList.remove('has-items');
    const p = document.createElement('p');
    p.className = 'saved-empty';
    p.textContent = '尚无自定义手势 — 调整骨骼关节后保存为你的预设。';
    list.appendChild(p);
    refreshPresetUI();
    return;
  }
  list.classList.add('has-items');
  for (const item of state.customPresets) {
    const row = document.createElement('div');
    row.className = 'saved-item';
    row.dataset.id = item.id;
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'saved-apply';
    apply.title = '载入此手势';
    const nm = document.createElement('span');
    nm.className = 'saved-name';
    nm.textContent = item.name;
    const meta = document.createElement('span');
    meta.className = 'saved-meta';
    meta.textContent = 'CUSTOM · SAVED';
    apply.append(nm, meta);
    apply.addEventListener('click', () => applyCustom(item.id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'saved-del';
    del.title = '删除此手势';
    del.setAttribute('aria-label', `删除预设：${item.name}`);
    del.textContent = '×';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCustom(item.id);
    });
    row.append(apply, del);
    list.appendChild(row);
  }
  refreshPresetUI();
}

/* -------------------------------------------------------------------------- */
/*  UI state sync                                                             */
/* -------------------------------------------------------------------------- */

function refreshModeUI() {
  for (const m of MODES) {
    const b = modeBtns.get(m.id);
    const active = state.mode === m.id;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  $('#mode-caption').textContent = MODES.find((m) => m.id === state.mode).caption;
  updateAvailability();
  updateStatus();
}

function updateAvailability() {
  const isLine = state.mode === 'line';
  const isCel = state.mode === 'cel';
  const paletteRow = $('#palette-row');
  paletteRow.classList.toggle('is-disabled', isLine);
  paletteRow.setAttribute('aria-disabled', String(isLine));
  for (const b of paletteBtns.values()) b.disabled = isLine;
  for (const input of $$('#custom-palette input')) input.disabled = isLine;

  const lightWrap = $('#light-fields');
  lightWrap.classList.toggle('is-disabled', !isCel);
  lightWrap.setAttribute('aria-disabled', String(!isCel));
  for (const f of lightFields) f.setDisabled(!isCel);

  const frame = $('#frame');
  frame.classList.toggle('is-light-off', !isCel);
  const pad = $('#light-pad');
  pad.setAttribute('tabindex', isCel ? '0' : '-1');
  pad.setAttribute('aria-disabled', String(!isCel));
  $('#light-mode-tag').textContent = isCel ? 'ON' : 'OFF';
}

function refreshPaletteUI() {
  for (const [id, b] of paletteBtns) {
    const active = state.paletteId === id;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const p = paletteById(state.paletteId);
  $('#palette-name').textContent = `${p.cn} / ${p.en}`;
  const baseInput = $('#custom-base');
  const shadeInput = $('#custom-shade');
  if (baseInput) baseInput.value = state.customPalette.base;
  if (shadeInput) shadeInput.value = state.customPalette.shade;
  paintCustomPaletteButton();
  const customRow = $('#custom-palette');
  if (customRow) customRow.hidden = state.paletteId !== 'custom';
  updateStatus();
}

function refreshLineUI() {
  lineField.setValue(state.lineWidth);
  $('#line-sample-path').style.strokeWidth = `${state.lineWidth}px`;
  updateStatus();
}

function updateLightHud() {
  const az = Math.round(state.light.azimuth);
  const el = Math.round(state.light.elevation);
  $('#light-readout').textContent = `${az}° / ${el}°`;
  const ang = (az * Math.PI) / 180;
  const r = 27 * (1 - clamp(el / 90, 0, 1));
  const cx = 32 + Math.sin(ang) * r;
  const cy = 32 - Math.cos(ang) * r;
  const dot = $('#lp-dot');
  const ray = $('#lp-ray');
  dot.setAttribute('cx', cx.toFixed(2));
  dot.setAttribute('cy', cy.toFixed(2));
  ray.setAttribute('x2', cx.toFixed(2));
  ray.setAttribute('y2', cy.toFixed(2));
  const pad = $('#light-pad');
  pad.setAttribute('aria-valuenow', String(az));
  pad.setAttribute('aria-valuetext', `方位 ${az} 度，仰角 ${el} 度`);
}

function syncLightControls() {
  LIGHT_DEFS.forEach((def, i) => lightFields[i].setValue(state.light[def.key]));
  updateLightHud();
}

function updateStatus() {
  const m = MODES.find((x) => x.id === state.mode);
  let text;
  if (state.mode === 'line') {
    text = `${m.en} / ${state.lineWidth.toFixed(1)} PX`;
  } else {
    const p = paletteById(state.paletteId);
    text = `${m.en} / ${p.cn} / ${state.lineWidth.toFixed(1)} PX`;
  }
  $('#status-summary').textContent = text;
}

function syncJointEditor() {
  const j = JOINT_MAP[state.selectedJoint];
  const ranges = jointRanges(j.id);
  const labels = j.id === 'palm' ? AXIS_LABELS.palm : AXIS_LABELS.finger;
  jointFields.forEach((f, i) => {
    const key = AXIS_KEYS[i];
    f.configure({
      min: ranges[key][0],
      max: ranges[key][1],
      step: 1,
      value: state.linkBasePose[j.id][i],
      label: labels[i].cn,
      en: labels[i].en,
      format: fmtDeg,
      ariaLabel: `${j.part} ${j.cn} ${labels[i].cn} ${labels[i].en}`,
    });
  });
  $('#joint-cn').textContent = `${j.part} · ${j.cn}`;
  $('#joint-en').textContent = j.en;
  for (const n of $$('.rig-node')) {
    const on = n.dataset.joint === j.id;
    n.classList.toggle('is-selected', on);
    n.setAttribute('aria-pressed', String(on));
  }
}

function syncJointValuesOnly() {
  const j = JOINT_MAP[state.selectedJoint];
  jointFields.forEach((f, i) => f.setValue(state.linkBasePose[j.id][i]));
}

const fmtLinkPct = (v) => {
  const n = Math.round(v * 100);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;
};

function refreshLinkUI() {
  const { x, y } = state.link.hand;
  const g = LINK_PAD_GEOM;
  const px = g.cx + x * g.hx;
  const py = g.cy - y * g.hy;
  const dot = $('#link-dot');
  const ring = $('#link-ring');
  const ray = $('#link-ray');
  if (dot && ring && ray) {
    for (const el of [dot, ring]) {
      el.setAttribute('cx', px.toFixed(2));
      el.setAttribute('cy', py.toFixed(2));
    }
    ray.setAttribute('x2', px.toFixed(2));
    ray.setAttribute('y2', py.toFixed(2));
    ray.setAttribute('opacity', Math.hypot(x, y) > 0.015 ? '0.65' : '0');
  }
  const pad = $('#link-pad');
  if (pad) {
    pad.setAttribute('aria-valuenow', String(Math.round(y * 100)));
    pad.setAttribute('aria-valuetext', `联动屈伸 ${fmtLinkPct(y)}，侧摆开合 ${fmtLinkPct(x)}`);
  }
  for (const f of LINK_FINGERS) {
    const field = linkFields.get(f.id);
    if (field) field.setValue(state.link.fingers[f.id] || 0);
  }
}

function setPoseTab(tab, { focus = false } = {}) {
  if (tab !== 'joint' && tab !== 'link') return;
  state.poseTab = tab;
  for (const t of $$('.pose-tab')) {
    const active = t.dataset.poseTab === tab;
    t.classList.toggle('is-active', active);
    t.setAttribute('aria-selected', String(active));
    t.tabIndex = active ? 0 : -1;
    if (active && focus) t.focus();
  }
  const jointPane = $('#pose-pane-joint');
  const linkPane = $('#pose-pane-link');
  if (jointPane) jointPane.hidden = tab !== 'joint';
  if (linkPane) linkPane.hidden = tab !== 'link';
  const resetBtn = $('#pose-reset');
  if (resetBtn) resetBtn.textContent = tab === 'link' ? '联动归零 ↺' : '当前关节归零 ↺';
  if (tab === 'link') refreshLinkUI();
  else syncJointValuesOnly();
}

function refreshPresetUI() {
  for (const p of PRESETS) {
    const b = presetBtns.get(p.id);
    const active = state.activePreset === p.id;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  for (const row of $$('.saved-item')) {
    const active = state.activePreset === `custom:${row.dataset.id}`;
    row.classList.toggle('is-active', active);
    const apply = $('.saved-apply', row);
    if (apply) apply.setAttribute('aria-pressed', String(active));
  }
}

function updateHudTitle() {
  let title = '自定义姿态 · CUSTOM';
  if (state.activePreset) {
    const builtin = PRESETS.find((p) => p.id === state.activePreset);
    if (builtin) {
      title = `${builtin.cn} · ${builtin.en}`;
    } else if (state.activePreset.startsWith('custom:')) {
      const custom = state.customPresets.find((p) => `custom:${p.id}` === state.activePreset);
      if (custom) title = `${custom.name} · CUSTOM`;
    }
  }
  $('#hud-view').textContent = title;
}

function refreshExportUI() {
  for (const s of EXPORT_SIZES) {
    const b = sizeBtns.get(s.id);
    const active = state.exportSize === s.id;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const s = sizeById(state.exportSize);
  $('#export-px').textContent = `${s.width} × ${s.height} px`;
  const btn = $('#export-btn');
  btn.disabled = exporting || !stageReady;
  if (!exporting) $('#export-btn-label').textContent = '导出透明 PNG';
}

function refreshPreviewBgUI() {
  $('#frame').dataset.bg = state.previewBg;
  for (const bg of PREVIEW_BGS) {
    const b = bgBtns.get(bg.id);
    const active = state.previewBg === bg.id;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
}

function resetExportNote() {
  if (exporting) return;
  const note = $('#export-note');
  if (!note) return;
  note.textContent = EXPORT_NOTE_DEFAULT;
  note.classList.remove('is-success');
}

function refreshMirrorUI() {
  const btn = $('#mirror-toggle');
  if (!btn) return;
  btn.classList.toggle('is-active', state.mirror);
  btn.setAttribute('aria-pressed', String(state.mirror));
}

/* -------------------------------------------------------------------------- */
/*  Actions                                                                   */
/* -------------------------------------------------------------------------- */

function selectJoint(id) {
  if (!JOINT_MAP[id] || state.selectedJoint === id) {
    syncJointEditor();
    return;
  }
  state.selectedJoint = id;
  syncJointEditor();
}

function hasLinkage() {
  const l = state.link;
  return (
    Math.abs(l.hand.x) > 0.0001 ||
    Math.abs(l.hand.y) > 0.0001 ||
    LINK_FINGERS.some((f) => Math.abs(l.fingers[f.id] || 0) > 0.0001)
  );
}

/**
 * The linkage layer is persistent: it is never baked into the joint layer and is
 * only changed by the LINK controls or the explicit "联动归零" button.
 */
function applyLinkedState() {
  state.pose = composeLinkedPose(state.linkBasePose, state.link);
  if (stageReady) stage.applyPose(state.pose, { animate: false });
  syncJointValuesOnly();
  markPoseEdited();
}

function setHandLink(x, y) {
  let nx = Math.round(clamp(x, -1, 1) * 100) / 100;
  let ny = Math.round(clamp(y, -1, 1) * 100) / 100;
  if (Math.abs(nx) < 0.05) nx = 0;
  if (Math.abs(ny) < 0.05) ny = 0;
  if (state.link.hand.x === nx && state.link.hand.y === ny) return;
  state.link.hand.x = nx;
  state.link.hand.y = ny;
  applyLinkedState();
  refreshLinkUI();
}

function handleFingerLink(fingerId, value) {
  if (!(fingerId in state.link.fingers)) return;
  const nv = Math.round(clamp(value, 0, 1) * 100) / 100;
  if (state.link.fingers[fingerId] === nv) return;
  state.link.fingers[fingerId] = nv;
  applyLinkedState();
  refreshLinkUI();
}

function resetLinkage(showToast = true) {
  if (!hasLinkage()) {
    if (showToast) toast('联动控制已位于中心');
    return;
  }
  state.link = emptyLink();
  state.pose = clonePose(state.linkBasePose);
  if (stageReady) stage.applyPose(state.pose, { animate: false });
  syncJointValuesOnly();
  refreshLinkUI();
  markPoseEdited();
  resetExportNote();
  if (showToast) toast('联动已归零，回到基础姿态');
}

function handleJointInput(axisIndex, value) {
  const id = state.selectedJoint;
  // Edit only the joint layer; the persistent linkage layer stays untouched.
  state.linkBasePose[id][axisIndex] = value;
  state.pose = composeLinkedPose(state.linkBasePose, state.link);
  if (stageReady) stage.applyPose(state.pose, { animate: false });
  syncJointValuesOnly();
  markPoseEdited();
}

function markPoseEdited() {
  if (state.activePreset !== null) {
    state.activePreset = null;
    refreshPresetUI();
    updateHudTitle();
  }
  resetExportNote();
}

function applyPreset(id) {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return;
  // Presets replace the joint layer only; the user's linkage values persist.
  state.linkBasePose = clonePose(preset.pose);
  state.pose = composeLinkedPose(state.linkBasePose, state.link);
  state.activePreset = id;
  if (stageReady) {
    stage.applyPose(state.pose, { animate: ANIM });
    const view = stage.getPresetView(id);
    if (view) stage.setView(view, { animate: ANIM });
  }
  syncJointValuesOnly();
  refreshLinkUI();
  refreshPresetUI();
  updateHudTitle();
  resetExportNote();
  toast(`已载入手势「${preset.cn}」· 同步推荐视角`);
}

function applyCustom(id) {
  const item = state.customPresets.find((p) => p.id === id);
  if (!item) return;
  state.linkBasePose = clonePose(item.pose);
  state.pose = composeLinkedPose(state.linkBasePose, state.link);
  state.activePreset = `custom:${id}`;
  if (stageReady) {
    stage.applyPose(state.pose, { animate: ANIM });
    // Refit along the current viewing direction so saved gestures are centred without
    // assuming which side of the hand the user is looking at.
    stage.fitViewForPose(state.pose, { animate: ANIM });
  }
  syncJointValuesOnly();
  refreshLinkUI();
  refreshPresetUI();
  updateHudTitle();
  resetExportNote();
  toast(`已载入自定义手势「${item.name}」`);
}

function saveCustom() {
  if (state.customPresets.length >= MAX_CUSTOM) {
    toast(`已达到 ${MAX_CUSTOM} 个自定义手势上限，请先删除旧预设`);
    return;
  }
  const input = $('#preset-name');
  const base = input.value.trim().replace(/\s+/g, ' ').slice(0, 14) || `我的手势 ${String(state.customPresets.length + 1).padStart(2, '0')}`;
  let name = base;
  let suffix = 2;
  while (state.customPresets.some((p) => p.name === name)) {
    name = `${base.slice(0, 11)} ${suffix}`;
    suffix += 1;
  }
  const item = {
    id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    // Custom gestures store the joint layer; the linkage layer stays independent.
    pose: clonePose(state.linkBasePose),
  };
  state.customPresets.push(item);
  saveCustomPresets();
  input.value = '';
  state.activePreset = `custom:${item.id}`;
  renderSavedList();
  const list = $('#saved-list');
  list.scrollTop = list.scrollHeight;
  updateHudTitle();
  resetExportNote();
  toast(`已保存手势「${name}」`);
}

function deleteCustom(id) {
  const item = state.customPresets.find((p) => p.id === id);
  if (!item) return;
  state.customPresets = state.customPresets.filter((p) => p.id !== id);
  saveCustomPresets();
  if (state.activePreset === `custom:${id}`) {
    state.activePreset = null;
    updateHudTitle();
  }
  renderSavedList();
  resetExportNote();
  toast(`已删除手势「${item.name}」`);
}

function resetSelectedJoint() {
  const id = state.selectedJoint;
  state.linkBasePose[id] = [0, 0, 0];
  state.pose = composeLinkedPose(state.linkBasePose, state.link);
  if (stageReady) stage.applyPose(state.pose, { animate: false });
  syncJointValuesOnly();
  markPoseEdited();
  const j = JOINT_MAP[id];
  toast(hasLinkage() ? `基础角度已归零：${j.part} · ${j.cn}（联动层保留）` : `已归零：${j.part} · ${j.cn}`);
}

function setMode(mode) {
  if (!MODES.some((m) => m.id === mode)) return;
  state.mode = mode;
  if (stageReady) stage.setMode(mode);
  refreshModeUI();
  saveSettings();
  resetExportNote();
}

function setPalette(id) {
  if (state.mode === 'line') return;
  if (id !== 'custom' && !PALETTES.some((p) => p.id === id)) return;
  const palette = paletteById(id);
  state.paletteId = palette.id;
  if (stageReady) stage.setPalette(palette);
  refreshPaletteUI();
  saveSettings();
  resetExportNote();
}

function setPreviewBg(id) {
  if (!PREVIEW_BGS.some((b) => b.id === id)) return;
  state.previewBg = id;
  refreshPreviewBgUI();
  saveSettings();
}

function setExportSize(id) {
  if (!EXPORT_SIZES.some((s) => s.id === id)) return;
  state.exportSize = id;
  refreshExportUI();
  saveSettings();
  resetExportNote();
}

function handleResetView(showToast = true) {
  if (!stageReady) return;
  stage.resetView({ animate: ANIM });
  if (showToast) toast('视角已重置到推荐机位');
}

function handleMirrorToggle() {
  state.mirror = !state.mirror;
  if (stageReady) stage.setMirror(state.mirror);
  refreshMirrorUI();
  saveSettings();
  resetExportNote();
  toast(state.mirror ? '模型已镜像（光照与骨骼动态不变）' : '已恢复模型方向');
}

function setLightFromPad(az, el) {
  if (state.mode !== 'cel') return;
  state.light.azimuth = ((Math.round(az) % 360) + 360) % 360;
  state.light.elevation = clamp(Math.round(el), 0, 90);
  if (stageReady) stage.setLight(state.light);
  lightFields[0].setValue(state.light.azimuth);
  lightFields[1].setValue(state.light.elevation);
  updateLightHud();
  saveSettings();
  resetExportNote();
}

function padPointerUpdate(e) {
  const pad = $('#light-pad');
  const rect = pad.getBoundingClientRect();
  const vx = ((e.clientX - rect.left) / rect.width) * 64 - 32;
  const vy = ((e.clientY - rect.top) / rect.height) * 64 - 32;
  const dist = Math.hypot(vx, vy);
  const norm = Math.min(1, dist / 27);
  let az = (Math.atan2(vx, -vy) * 180) / Math.PI;
  if (az < 0) az += 360;
  const el = (1 - norm) * 90;
  setLightFromPad(az, el);
}

async function handleExport() {
  if (exporting || !stageReady) return;
  const size = sizeById(state.exportSize);
  exporting = true;
  const btn = $('#export-btn');
  const label = $('#export-btn-label');
  const note = $('#export-note');
  btn.classList.add('is-busy');
  btn.disabled = true;
  label.textContent = '正在渲染透明画布…';
  note.classList.remove('is-success');
  note.textContent = `正在以 ${size.width} × ${size.height} px 重新渲染当前画面…`;

  // Give the browser a frame to paint the busy state before the synchronous export.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  try {
    const t0 = performance.now();
    const { dataUrl, width, height } = stage.exportPNG({ width: size.width, height: size.height });
    const blob = await (await fetch(dataUrl)).blob();
    let slug = 'custom';
    if (PRESETS.some((p) => p.id === state.activePreset)) slug = state.activePreset;
    else if (state.activePreset === null) slug = 'custom';
    const filename = `phalanx_${slug}_${state.mode}_${width}x${height}.png`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    const kb = blob.size / 1024;
    const sizeText = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`;
    const elapsed = Math.round(performance.now() - t0);
    window.__PHALANX_LAST_EXPORT__ = { filename, width, height, bytes: blob.size, ms: elapsed, mode: state.mode };
    note.textContent = `已导出 ${filename} · ${sizeText} · 透明底 · ${elapsed} ms`;
    note.classList.add('is-success');
    toast(`已导出透明 PNG · ${width} × ${height} px`);
  } catch (err) {
    console.error(err);
    note.textContent = `导出失败：${err?.message || '未知错误'}`;
    note.classList.remove('is-success');
    toast('导出失败，请重试');
  } finally {
    exporting = false;
    btn.classList.remove('is-busy');
    label.textContent = '导出透明 PNG';
    refreshExportUI();
  }
}

/* -------------------------------------------------------------------------- */
/*  Accordion, dialog, global bindings                                        */
/* -------------------------------------------------------------------------- */

function bindAccordion() {
  for (const head of $$('.section-head')) {
    const body = document.getElementById(head.getAttribute('aria-controls'));
    const inner = body?.querySelector('.section-inner');
    head.addEventListener('click', () => {
      const expanded = head.getAttribute('aria-expanded') === 'true';
      head.setAttribute('aria-expanded', String(!expanded));
      body.classList.toggle('is-collapsed', expanded);
      if (inner) {
        if (expanded) inner.setAttribute('inert', '');
        else inner.removeAttribute('inert');
      }
    });
  }
}

function bindDialog() {
  const dialog = $('#statement-dialog');
  if (!dialog) return;
  const open = () => {
    if (dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  };
  const close = () => {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  };
  for (const b of $$('[data-open-statement]')) b.addEventListener('click', open);
  for (const b of $$('[data-close-statement]', dialog)) b.addEventListener('click', close);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
}

function bindEvents() {
  buildRigMap();
  buildJointSliders();
  buildLinkSliders();
  buildModeButtons();
  buildPaletteButtons();
  buildLightFields();
  buildLineField();
  buildBgDots();
  buildPresetCards();
  buildSizeButtons();
  renderSavedList();
  bindAccordion();

  // Initial joint editor + linkage values. LINK is the first/default tab.
  syncJointEditor();
  refreshLinkUI();
  setPoseTab('link');
  refreshModeUI();
  refreshPaletteUI();
  syncLightControls();
  refreshLineUI();
  refreshPresetUI();
  refreshExportUI();
  refreshPreviewBgUI();
  refreshMirrorUI();
  updateHudTitle();

  // Pose tabs: single-joint editor ↔ original-style linked controls.
  for (const tab of $$('.pose-tab')) {
    tab.addEventListener('click', () => setPoseTab(tab.dataset.poseTab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        setPoseTab(tab.dataset.poseTab === 'joint' ? 'link' : 'joint', { focus: true });
      }
    });
  }

  // Contextual reset: selected joint (JOINT tab) or linkage layer (LINK tab).
  $('#pose-reset').addEventListener('click', () => {
    if (state.poseTab === 'link') resetLinkage(true);
    else resetSelectedJoint();
  });

  // Link pad: pointer drag, double-click to zero the hand control, arrow keys.
  const linkPad = $('#link-pad');
  const linkPadPointerUpdate = (e) => {
    const rect = linkPad.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * LINK_PAD_GEOM.vw;
    const vy = ((e.clientY - rect.top) / rect.height) * LINK_PAD_GEOM.vh;
    setHandLink((vx - LINK_PAD_GEOM.cx) / LINK_PAD_GEOM.hx, (LINK_PAD_GEOM.cy - vy) / LINK_PAD_GEOM.hy);
  };
  linkPad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    linkPadPointerId = e.pointerId;
    try {
      linkPad.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture can fail on synthetic events */
    }
    linkPadPointerUpdate(e);
  });
  linkPad.addEventListener('pointermove', (e) => {
    if (linkPadPointerId !== e.pointerId) return;
    linkPadPointerUpdate(e);
  });
  const endLinkPad = (e) => {
    if (linkPadPointerId !== e.pointerId) return;
    linkPadPointerId = null;
    try {
      linkPad.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };
  linkPad.addEventListener('pointerup', endLinkPad);
  linkPad.addEventListener('pointercancel', endLinkPad);
  linkPad.addEventListener('dblclick', () => {
    if (state.link.hand.x !== 0 || state.link.hand.y !== 0) {
      state.link.hand.x = 0;
      state.link.hand.y = 0;
      applyLinkedState();
      refreshLinkUI();
    }
  });
  linkPad.addEventListener('keydown', (e) => {
    const step = 0.08;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = step;
    else if (e.key === 'ArrowDown') dy = -step;
    else return;
    e.preventDefault();
    setHandLink(state.link.hand.x + dx, state.link.hand.y + dy);
  });

  // Save custom preset.
  $('#save-preset').addEventListener('click', saveCustom);
  $('#preset-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCustom();
    }
  });

  // View controls.
  $('#mirror-toggle').addEventListener('click', handleMirrorToggle);
  $('#reset-view').addEventListener('click', () => handleResetView(true));
  $('#hand-canvas').addEventListener('dblclick', () => handleResetView(true));

  // Export.
  $('#export-btn').addEventListener('click', handleExport);

  // Light pad drag + keyboard.
  const pad = $('#light-pad');
  pad.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'cel') return;
    e.preventDefault();
    padPointerId = e.pointerId;
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture can fail on synthetic events */
    }
    padPointerUpdate(e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (padPointerId !== e.pointerId) return;
    padPointerUpdate(e);
  });
  const endPad = (e) => {
    if (padPointerId !== e.pointerId) return;
    padPointerId = null;
    try {
      pad.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };
  pad.addEventListener('pointerup', endPad);
  pad.addEventListener('pointercancel', endPad);
  pad.addEventListener('keydown', (e) => {
    if (state.mode !== 'cel') return;
    let az = state.light.azimuth;
    let el = state.light.elevation;
    let used = true;
    if (e.key === 'ArrowLeft') az = (az - 4 + 360) % 360;
    else if (e.key === 'ArrowRight') az = (az + 4) % 360;
    else if (e.key === 'ArrowUp') el = Math.min(90, el + 4);
    else if (e.key === 'ArrowDown') el = Math.max(0, el - 4);
    else used = false;
    if (used) {
      e.preventDefault();
      setLightFromPad(az, el);
    }
  });

  // Global shortcut: R resets the view when not typing.
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (!typing && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      handleResetView(true);
    }
  });
}

/* -------------------------------------------------------------------------- */
/*  Stage lifecycle                                                           */
/* -------------------------------------------------------------------------- */

function applyStateToStage() {
  if (!stageReady) return;
  stage.setMode(state.mode);
  stage.setPalette(paletteById(state.paletteId));
  stage.setLight(state.light);
  stage.setLineWidth(state.lineWidth);
  stage.setMirror(state.mirror);
  stage.applyPose(state.pose, { animate: false });
  const view = stage.getPresetView(state.activePreset);
  if (view) stage.setView(view, { animate: false });
}

function handleStageReady() {
  if (stageReady) return;
  stageReady = true;
  applyStateToStage();
  refreshModeUI();
  refreshPaletteUI();
  syncLightControls();
  refreshLineUI();
  refreshExportUI();
  refreshMirrorUI();
  $('#export-btn').disabled = false;
  $('#app').dataset.ready = 'true';
  window.__STAGE_READY__ = true;
  window.dispatchEvent(new CustomEvent('phalanx:ready'));
}

function handleStageError(err) {
  console.error('[PHALANX] stage error', err);
  stageReady = false;
  $('#app').dataset.ready = 'true';
  const cover = $('#error-cover');
  const msg = $('#error-message');
  if (cover && msg) {
    cover.hidden = false;
    msg.textContent = `无法启动三维渲染：${err?.message || '未知错误'}。请确认浏览器已启用 WebGL / 硬件加速后重试。`;
  }
  const btn = $('#export-btn');
  if (btn) btn.disabled = true;
  window.__STAGE_ERROR__ = err?.message || String(err);
}

function boot() {
  bindEvents();
  bindDialog();

  const canvas = $('#hand-canvas');
  try {
    stage = new HandStage(canvas, {
      onReady: handleStageReady,
      onZoom: (zoom) => {
        const el = $('#zoom-readout');
        if (el) el.textContent = `${zoom.toFixed(2)}×`;
      },
      onError: handleStageError,
    });
  } catch (err) {
    handleStageError(err);
  }

  window.__PHALANX__ = {
    stage,
    state,
    presets: PRESETS,
    palettes: PALETTES,
    actions: {
      applyPreset, applyCustom, setMode, setPalette, setPreviewBg, setExportSize,
      handleExport, selectJoint, handleResetView, handleMirrorToggle, setPoseTab,
    },
  };

  if (stage) {
    stage.init().catch(handleStageError);
  }
}

boot();
