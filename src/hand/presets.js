/**
 * PHALANX Hand Studio — rig definitions, gesture presets, palettes and small constants.
 * Rig bone names follow the cleaned deform-only skeleton exported from Blender.
 */

export const JOINTS = [
  { id: 'palm', part: '腕部', cn: '腕掌根', en: 'WRIST / PALM' },
  { id: 'thumb_1', part: '拇指', cn: '腕掌关节', en: 'THUMB / CMC' },
  { id: 'thumb_2', part: '拇指', cn: '掌指关节', en: 'THUMB / MCP' },
  { id: 'thumb_3', part: '拇指', cn: '指间关节', en: 'THUMB / IP' },
  { id: 'index_1', part: '食指', cn: '腕掌关节', en: 'INDEX / CMC' },
  { id: 'index_2', part: '食指', cn: '掌指关节', en: 'INDEX / MCP' },
  { id: 'index_3', part: '食指', cn: '近端指间', en: 'INDEX / PIP' },
  { id: 'index_4', part: '食指', cn: '远端指间', en: 'INDEX / DIP' },
  { id: 'middle_1', part: '中指', cn: '腕掌关节', en: 'MIDDLE / CMC' },
  { id: 'middle_2', part: '中指', cn: '掌指关节', en: 'MIDDLE / MCP' },
  { id: 'middle_3', part: '中指', cn: '近端指间', en: 'MIDDLE / PIP' },
  { id: 'middle_4', part: '中指', cn: '远端指间', en: 'MIDDLE / DIP' },
  { id: 'ring_1', part: '无名指', cn: '腕掌关节', en: 'RING / CMC' },
  { id: 'ring_2', part: '无名指', cn: '掌指关节', en: 'RING / MCP' },
  { id: 'ring_3', part: '无名指', cn: '近端指间', en: 'RING / PIP' },
  { id: 'ring_4', part: '无名指', cn: '远端指间', en: 'RING / DIP' },
  { id: 'little_1', part: '小指', cn: '腕掌关节', en: 'LITTLE / CMC' },
  { id: 'little_2', part: '小指', cn: '掌指关节', en: 'LITTLE / MCP' },
  { id: 'little_3', part: '小指', cn: '近端指间', en: 'LITTLE / PIP' },
  { id: 'little_4', part: '小指', cn: '远端指间', en: 'LITTLE / DIP' },
];

export const JOINT_MAP = Object.fromEntries(JOINTS.map((j, i) => [j.id, { ...j, index: i }]));

/** Schematic hand rig (fingers pointing right, thumb below) — viewBox 0 0 168 138 */
export const RIG_NODES = {
  palm: [17, 63],
  little_1: [64, 15], little_2: [84, 11], little_3: [101, 9], little_4: [116, 8],
  ring_1: [66, 34], ring_2: [88, 33], ring_3: [106, 34], ring_4: [121, 35],
  middle_1: [68, 54], middle_2: [91, 56], middle_3: [111, 58], middle_4: [128, 60],
  index_1: [66, 74], index_2: [87, 79], index_3: [104, 83], index_4: [120, 87],
  thumb_1: [39, 95], thumb_2: [55, 109], thumb_3: [73, 119],
};

export const RIG_LINKS = [
  ['palm', 'little_1'], ['palm', 'ring_1'], ['palm', 'middle_1'], ['palm', 'index_1'], ['palm', 'thumb_1'],
  ['little_1', 'little_2'], ['little_2', 'little_3'], ['little_3', 'little_4'],
  ['ring_1', 'ring_2'], ['ring_2', 'ring_3'], ['ring_3', 'ring_4'],
  ['middle_1', 'middle_2'], ['middle_2', 'middle_3'], ['middle_3', 'middle_4'],
  ['index_1', 'index_2'], ['index_2', 'index_3'], ['index_3', 'index_4'],
  ['thumb_1', 'thumb_2'], ['thumb_2', 'thumb_3'],
];

/** Decorative tips beyond the last joint (hairline, not interactive). */
export const RIG_TIPS = [
  { from: 'little_4', to: [130, 8] },
  { from: 'ring_4', to: [136, 36] },
  { from: 'middle_4', to: [144, 62] },
  { from: 'index_4', to: [135, 90] },
  { from: 'thumb_3', to: [91, 126] },
];

export const RIG_STEM = { from: [17, 63], to: [5, 63] };

export const JOINT_RANGES = {
  palm: { flex: [-40, 40], spread: [-35, 35] },
  thumb_1: { flex: [-20, 60], spread: [-25, 50] },
  thumb_2: { flex: [-15, 70], spread: [-15, 40] },
  thumb_3: { flex: [-15, 80], spread: [-15, 25] },
  _1: { flex: [-12, 40], spread: [-20, 20] },
  _2: { flex: [-15, 100], spread: [-22, 22] },
  _3: { flex: [-8, 110], spread: [-12, 12] },
  _4: { flex: [-10, 85], spread: [-10, 10] },
};

export function jointRanges(id) {
  if (JOINT_RANGES[id]) return JOINT_RANGES[id];
  return JOINT_RANGES[id.slice(-2)];
}

export const AXIS_KEYS = ['flex', 'spread'];

export const AXIS_LABELS = {
  palm: [
    { cn: '弯曲', en: 'BEND' },
    { cn: '偏摆', en: 'YAW' },
  ],
  finger: [
    { cn: '屈曲', en: 'FLEX' },
    { cn: '侧摆', en: 'SPREAD' },
  ],
};

export function zeroPose() {
  return Object.fromEntries(JOINTS.map((j) => [j.id, [0, 0, 0]]));
}

export function makePose(overrides = {}) {
  const pose = zeroPose();
  for (const [id, vals] of Object.entries(overrides)) {
    pose[id] = [vals[0] ?? 0, vals[1] ?? 0, vals[2] ?? 0];
  }
  return pose;
}

export function clonePose(pose) {
  return Object.fromEntries(JOINTS.map((j) => [j.id, (pose[j.id] || [0, 0, 0]).slice(0, 3)]));
}

/* ------------------------------------------------------------------ */
/*  Linked controls — a browser-side rebuild of the original rig's    */
/*  constraint behaviour: one hand control plus five finger controls  */
/*  each drive several phalanges together.                            */
/* ------------------------------------------------------------------ */

export const LINK_FINGERS = [
  { id: 'thumb', cn: '拇指', en: 'THUMB', joints: ['thumb_1', 'thumb_2', 'thumb_3'], curl: [12, 26, 28] },
  { id: 'index', cn: '食指', en: 'INDEX', joints: ['index_2', 'index_3', 'index_4'], curl: [42, 52, 52] },
  { id: 'middle', cn: '中指', en: 'MIDDLE', joints: ['middle_2', 'middle_3', 'middle_4'], curl: [42, 52, 52] },
  { id: 'ring', cn: '无名指', en: 'RING', joints: ['ring_2', 'ring_3', 'ring_4'], curl: [42, 52, 52] },
  { id: 'little', cn: '小指', en: 'LITTLE', joints: ['little_2', 'little_3', 'little_4'], curl: [42, 52, 52] },
];

/** Hand-control curl response per finger at y = +1 (degrees added to each linked joint's flex). */
export const LINK_HAND_CURL = {
  thumb: [9, 22, 24],
  index: [32, 40, 40],
  middle: [32, 42, 42],
  ring: [36, 44, 44],
  little: [36, 46, 46],
};

/**
 * Hand-control fan/gather response at x = +1 (degrees added).
 * axis 0 = flex, axis 1 = spread. Besides the MCP joints (_2), the ± axis also
 * drives the carpometacarpal / metacarpal base joints (_1) of fingers 1–4 with
 * a little palmar flex, so the whole ray fans from the wrist rather than only
 * hinging at the knuckles.
 */
export const LINK_HAND_FAN = [
  // CMC / metacarpal base joints — thumb already participates below
  { joint: 'index_1', axis: 0, deg: 1.6 },
  { joint: 'index_1', axis: 1, deg: -3.6 },
  { joint: 'middle_1', axis: 0, deg: 1.2 },
  { joint: 'middle_1', axis: 1, deg: 1.0 },
  { joint: 'ring_1', axis: 0, deg: 1.6 },
  { joint: 'ring_1', axis: 1, deg: 2.8 },
  { joint: 'little_1', axis: 0, deg: 1.8 },
  { joint: 'little_1', axis: 1, deg: 4.2 },
  // MCP / knuckle joints
  { joint: 'index_2', axis: 1, deg: -7 },
  { joint: 'ring_2', axis: 1, deg: 5 },
  { joint: 'little_2', axis: 1, deg: 10 },
  // Thumb CMC opposition / abduction
  { joint: 'thumb_1', axis: 1, deg: -11 },
];

export function emptyLink() {
  return {
    hand: { x: 0, y: 0 },
    fingers: Object.fromEntries(LINK_FINGERS.map((f) => [f.id, 0])),
  };
}

const clampAngle = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Linkage layer: effective pose = clamped(base pose + hand control + finger controls).
 * hand.y > 0 curls all fingers (thumb lags), hand.y < 0 opens them;
 * hand.x > 0 fans the fingers apart, hand.x < 0 gathers them;
 * each finger control adds extra curl across that finger's three phalanges.
 */
export function composeLinkedPose(basePose, link) {
  const pose = clonePose(basePose);
  const add = (jointId, axis, deg) => {
    if (!pose[jointId] || !Number.isFinite(deg)) return;
    pose[jointId][axis] += deg;
  };
  const hx = Math.min(1, Math.max(-1, Number(link?.hand?.x) || 0));
  const hy = Math.min(1, Math.max(-1, Number(link?.hand?.y) || 0));

  for (const finger of LINK_FINGERS) {
    const amount = Math.min(1, Math.max(0, Number(link?.fingers?.[finger.id]) || 0));
    const globalCurl = LINK_HAND_CURL[finger.id] || [0, 0, 0];
    finger.joints.forEach((jointId, i) => {
      add(jointId, 0, globalCurl[i] * hy + finger.curl[i] * amount);
    });
  }
  for (const s of LINK_HAND_FAN) add(s.joint, s.axis, s.deg * hx);

  for (const j of JOINTS) {
    const ranges = jointRanges(j.id);
    pose[j.id] = [
      clampAngle(pose[j.id][0], ranges.flex[0], ranges.flex[1]),
      clampAngle(pose[j.id][1], ranges.spread[0], ranges.spread[1]),
      0,
    ];
  }
  return pose;
}

export function posesEqual(a, b) {
  for (const j of JOINTS) {
    const pa = a[j.id];
    const pb = b[j.id];
    if (!pa || !pb) return false;
    if (Math.abs(pa[0] - pb[0]) > 0.01 || Math.abs(pa[1] - pb[1]) > 0.01) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/*  Gesture presets — [flex, spread, twist] in degrees per joint      */
/* ------------------------------------------------------------------ */

export const PRESETS = [
  {
    id: 'open',
    cn: '舒展',
    en: 'OPEN',
    note: '五指自然伸直，食指与小指轻微侧摆',
    pose: makePose({
      index_2: [0, 2, 0],
      little_2: [0, -5, 0],
    }),
  },
  {
    id: 'peace',
    cn: '比耶',
    en: 'PEACE',
    note: '食指与中指比出 V 形，其余轻收',
    pose: makePose({
      palm: [0, -4, 0],
      thumb_1: [12, 30, 0], thumb_2: [34, 24, 0], thumb_3: [46, 0, 0],
      index_1: [0, -3, 0], index_2: [2, -10, 0], index_3: [2, 0, 0], index_4: [2, 0, 0],
      middle_1: [0, 0, 0], middle_2: [0, 12, 0], middle_3: [0, 0, 0], middle_4: [0, 0, 0],
      ring_1: [4, 4, 0], ring_2: [78, 3, 0], ring_3: [96, 0, 0], ring_4: [55, 0, 0],
      little_1: [6, 6, 0], little_2: [82, 2, 0], little_3: [98, 0, 0], little_4: [55, 0, 0],
    }),
  },
  {
    id: 'point',
    cn: '指向',
    en: 'POINT',
    note: '食指单独伸直，余指收拢',
    pose: makePose({
      palm: [0, 4, 0],
      thumb_1: [14, 28, 0], thumb_2: [34, 22, 0], thumb_3: [40, 0, 0],
      index_1: [0, -1, 0], index_2: [2, 0, 0], index_3: [4, 0, 0], index_4: [2, 0, 0],
      middle_1: [4, 0, 0], middle_2: [80, 0, 0], middle_3: [95, 0, 0], middle_4: [55, 0, 0],
      ring_1: [6, 1, 0], ring_2: [84, 1, 0], ring_3: [98, 0, 0], ring_4: [55, 0, 0],
      little_1: [6, 2, 0], little_2: [86, 2, 0], little_3: [96, 0, 0], little_4: [52, 0, 0],
    }),
  },
  {
    id: 'fist',
    cn: '轻握',
    en: 'FIST',
    note: '五指收拢成拳，拇指压住指节',
    pose: makePose({
      palm: [4, 0, 0],
      thumb_1: [18, 34, 0], thumb_2: [40, 28, 0], thumb_3: [45, 0, 0],
      index_1: [6, -1, 0], index_2: [82, 0, 0], index_3: [100, 0, 0], index_4: [58, 0, 0],
      middle_1: [6, 0, 0], middle_2: [82, 0, 0], middle_3: [100, 0, 0], middle_4: [58, 0, 0],
      ring_1: [6, 1, 0], ring_2: [84, 1, 0], ring_3: [100, 0, 0], ring_4: [58, 0, 0],
      little_1: [6, 2, 0], little_2: [86, 2, 0], little_3: [98, 0, 0], little_4: [56, 0, 0],
    }),
  },
];

export const DEFAULT_PRESET_ID = 'open';

/**
 * Recommended viewing directions per gesture (unit-ish vector from the hand toward
 * the camera, in world space). Target and distance are auto-fitted to the posed mesh.
 *  +Z looks at the back of the hand, -Z looks at the palm.
 */
export const PRESET_VIEW_DIRS = {
  open: [0.031, 0.027, 1],
  peace: [-0.075, 0.085, -1],
  point: [-0.07, 0.10, -1],
  fist: [-0.08, 0.16, -1],
};

/* ------------------------------------------------------------------ */
/*  Two-tone palettes                                                  */
/* ------------------------------------------------------------------ */

export const PALETTES = [
  { id: 'default', cn: '默认', en: 'Default', base: '#F2EBE5', shade: '#E2D6D1' },
  { id: 'dark', cn: '深色', en: 'Dark', base: '#F2E1D8', shade: '#CFA29C' },
];

export const MODES = [
  { id: 'cel', cn: '二分', en: 'CEL', caption: '双色阶赛璐璐：受光面与背光面两档，布光可调。' },
  { id: 'flat', cn: '平色', en: 'FLAT', caption: '平色材质：取消二分光照模拟，保留底色与线稿。' },
  { id: 'line', cn: '纯线稿', en: 'LINE', caption: '取消二分光影与平色材质，仅对模型本身进行线稿渲染。' },
];

export const EXPORT_SIZES = [
  { id: 'S', width: 1200, height: 1500, label: 'S', px: '1200 × 1500' },
  { id: 'M', width: 1800, height: 2250, label: 'M', px: '1800 × 2250' },
  { id: 'L', width: 2400, height: 3000, label: 'L', px: '2400 × 3000' },
];

export const PREVIEW_BGS = [
  { id: 'white', cn: '纯白', en: 'WHITE' },
  { id: 'alpha', cn: '透明', en: 'ALPHA' },
];

export const DEFAULTS = {
  mode: 'cel',
  paletteId: 'default',
  light: { azimuth: 302, elevation: 30, threshold: 0.08 },
  lineWidth: 2.2,
  exportSize: 'M',
  previewBg: 'white',
};

export const STORAGE_KEYS = {
  presets: 'phalanx.presets.v1',
  settings: 'phalanx.settings.v1',
};
