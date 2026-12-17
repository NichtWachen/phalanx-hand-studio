import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HAND_MODELS, DEFAULT_MODEL_ID } from './models.js';
import {
  JOINTS, DEFAULT_PRESET_ID, PRESETS, PALETTES, DEFAULTS, PRESET_VIEW_DIRS,
} from './presets.js';
import { TOON_VERTEX, TOON_FRAGMENT, HULL_VERTEX, HULL_FRAGMENT } from './shaders.js';

const UP = new THREE.Vector3(0, 1, 0);
const PALM_DIR = new THREE.Vector3(0, -1, 0);
const DEG = Math.PI / 180;
const MODEL_SCALE = 10;
const LINE_INK = '#171513';
const INITIAL_CAMERA_POS = new THREE.Vector3(0.16, 0.1, 5.2);
const INITIAL_CAMERA_TARGET = new THREE.Vector3(0, 0, 0);
const DEFAULT_MARGINS = { x: 0.78, y: 0.8 };
/**
 * Extra hinge-frame roll around the bone's own long axis for the thumb IP joint.
 * A left-hand-screw rotation of about -90° equals +90° in the right-handed
 * quaternion convention used by Three.js; this aligns thumb IP flexion with
 * the opposed-thumb anatomy (the flexion plane faces the fingers).
 */
const THUMB_IP_ROLL_DEG = 90;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class HandStage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onReady?: Function, onZoom?: (zoom:number)=>void, onError?: (e:Error)=>void }} hooks
   */
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.ready = false;
    this.exporting = false;
    this.modelId = null;
    this.materialsReady = false;
    this.mirror = false;
    this.mode = DEFAULTS.mode;
    this.palette = PALETTES.find((p) => p.id === DEFAULTS.paletteId);
    this.light = { ...DEFAULTS.light };
    this.lineWidthPx = DEFAULTS.lineWidth;
    this.tween = null;
    this.cameraTween = null;
    this.defaultView = { position: INITIAL_CAMERA_POS.clone(), target: INITIAL_CAMERA_TARGET.clone() };
    this.presetViews = {};
    this.raf = 0;
    this.lastZoom = -1;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(27, 4 / 5, 0.05, 60);
    this.camera.position.copy(INITIAL_CAMERA_POS);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(INITIAL_CAMERA_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.82;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.8;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 1.9;
    this.controls.maxDistance = 9.2;
    if ('maxTargetRadius' in this.controls) this.controls.maxTargetRadius = 1.8;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.update();
    this.controls.saveState();
    this.defaultDist = this.camera.position.distanceTo(this.controls.target);

    this.controls.addEventListener('start', () => {
      this.cameraTween = null;
    });

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.model = new THREE.Group();
    this.model.scale.set(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE);
    this.pivot.add(this.model);

    this._tempF = new THREE.Quaternion();
    this._tempS = new THREE.Quaternion();
    this._tempT = new THREE.Quaternion();
    this._tempQ = new THREE.Quaternion();
    this._tempV = new THREE.Vector3();

    this.viewW = 1;
    this.viewH = 1;
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(this.canvas);
    this.resize();

    this._onContextLost = (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
      this.hooks.onError?.(new Error('WebGL context lost'));
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost);
  }

  _buildMaterials() {
    if (this.materialsReady) return;
    const baseCol = new THREE.Color(this.palette.base);
    const shadeCol = new THREE.Color(this.palette.shade);
    this.toonMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: baseCol },
        uShadeColor: { value: shadeCol },
        uLightDir: { value: new THREE.Vector3(0, 0, 1) },
        uThreshold: { value: this.light.threshold },
        uFlat: { value: 0 },
      },
      vertexShader: TOON_VERTEX,
      fragmentShader: TOON_FRAGMENT,
      side: THREE.FrontSide,
    });
    this.hullMat = new THREE.ShaderMaterial({
      uniforms: {
        uLineScale: { value: new THREE.Vector2(0.004, 0.004) },
        uLineColor: { value: new THREE.Color(LINE_INK) },
      },
      vertexShader: HULL_VERTEX,
      fragmentShader: HULL_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
    });
    this.occluderMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    });
    this.materialsReady = true;
  }

  _teardownModel() {
    this.tween = null;
    if (this.hull) this.hull.removeFromParent();
    if (this.root) this.root.removeFromParent();
    if (this.fill?.geometry) this.fill.geometry.dispose();
    this.hull = null;
    this.fill = null;
    this.root = null;
    this.bones = {};
    this.joints = {};
    this.restBounds = null;
    this.presetViews = {};
  }

  _setupModel(root) {
    let fill = null;
    this.bones = {};
    root.traverse((o) => {
      if (o.isSkinnedMesh) fill = o;
      if (o.isBone) this.bones[o.name] = o;
    });
    if (!fill) throw new Error('Hand mesh was not found in the GLB');
    this.fill = fill;

    // Rest-pose geometry bounds (mesh-local = armature space, Y-up).
    fill.geometry.computeBoundingBox();
    const box = fill.geometry.boundingBox;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    // Rest world quaternions must be sampled before wrapper transforms are applied.
    root.updateMatrixWorld(true);
    this.joints = {};
    for (const j of JOINTS) {
      const bone = this.bones[j.id];
      if (!bone) throw new Error(`Missing rig bone: ${j.id}`);
      const restWorldQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(restWorldQuat);
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(restWorldQuat).normalize();
      const flexW = new THREE.Vector3().crossVectors(dir, PALM_DIR).normalize();
      const spreadW = new THREE.Vector3().crossVectors(dir, flexW).normalize();
      const twistW = dir.clone();
      const inv = restWorldQuat.clone().invert();
      const axes = {
        flex: flexW.applyQuaternion(inv).normalize(),
        spread: spreadW.applyQuaternion(inv).normalize(),
        twist: twistW.applyQuaternion(inv).normalize(),
      };
      if (j.id === 'thumb_3') {
        // Thumb opposition: roll the IP hinge frame around the bone's own +Y axis.
        const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THUMB_IP_ROLL_DEG * DEG);
        axes.flex.applyQuaternion(roll).normalize();
        axes.spread.applyQuaternion(roll).normalize();
      }
      this.joints[j.id] = {
        bone,
        restWorldQuat,
        restLocalQuat: bone.quaternion.clone(),
        axes,
      };
    }

    root.position.copy(center).multiplyScalar(-1);
    this.model.add(root);
    this.root = root;

    fill.material = this.toonMat;
    fill.renderOrder = 0;
    fill.frustumCulled = false;

    const hull = new THREE.SkinnedMesh(fill.geometry, this.hullMat);
    hull.bind(fill.skeleton, fill.bindMatrix);
    hull.position.copy(fill.position);
    hull.quaternion.copy(fill.quaternion);
    hull.scale.copy(fill.scale);
    hull.renderOrder = 1;
    hull.frustumCulled = false;
    fill.parent.add(hull);
    this.hull = hull;

    this.restBounds = { center, size };
    this.ready = true;
  }

  /**
   * Load or switch the displayed rig. Parsing happens before the old model is
   * torn down, so a failed fetch leaves the current model untouched.
   */
  async loadModel(modelId, { applyInitial = false } = {}) {
    const model = HAND_MODELS.find((m) => m.id === modelId) || HAND_MODELS.find((m) => m.id === DEFAULT_MODEL_ID);
    const response = await fetch(model.glb);
    if (!response.ok) throw new Error(`Failed to load model: ${model.id}`);
    const buffer = await response.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buffer, '');
    this._buildMaterials();
    this._teardownModel();
    this.cameraTween = null;
    try {
      this._setupModel(gltf.scene);
    } catch (err) {
      this.ready = false;
      throw err;
    }
    this.modelId = model.id;

    this.setMode(this.mode);
    this.setPalette(this.palette);
    this.setLight(this.light);
    this.setLineWidth(this.lineWidthPx);

    // Auto-fit recommended camera framings for the bundled gesture presets.
    // A model variant may carry its own recommended view directions.
    const viewDirs = model.viewDirs || PRESET_VIEW_DIRS;
    this.presetViews = {};
    for (const preset of PRESETS) {
      const dir = viewDirs[preset.id];
      if (!dir) continue;
      this.presetViews[preset.id] = this.computeFittedView(preset.pose, dir, DEFAULT_MARGINS);
    }
    if (applyInitial) {
      const initialPreset = PRESETS.find((p) => p.id === DEFAULT_PRESET_ID);
      this.applyPose(initialPreset.pose, { animate: false });
      if (this.presetViews[DEFAULT_PRESET_ID]) {
        this.setView(this.presetViews[DEFAULT_PRESET_ID], { animate: false });
      }
    }
    this.renderNow();
    return model.id;
  }

  async init(modelId = DEFAULT_MODEL_ID) {
    await document.fonts?.ready?.catch?.(() => {});

    this._buildMaterials();

    // Presentation: fingers up, dorsal side facing the viewer, gently turned 3/4.
    const base = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(1, 0, 0),
      ),
    );
    const extra = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.10, -0.46, -0.03, 'YXZ'));
    this.pivot.quaternion.copy(extra).multiply(base);

    try {
      await this.loadModel(modelId, { applyInitial: true });
    } catch (err) {
      this.hooks.onError?.(err);
      throw err;
    }

    this.resize();
    this.hooks.onReady?.();

    this._loop = this._tick.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  /* ----------------------------- pose ----------------------------- */

  _composeJoint(joint, angles, out) {
    const [f, s, t] = angles || [0, 0, 0];
    const { axes } = joint;
    this._tempF.setFromAxisAngle(axes.flex, (f || 0) * DEG);
    this._tempS.setFromAxisAngle(axes.spread, (s || 0) * DEG);
    this._tempT.setFromAxisAngle(axes.twist, (t || 0) * DEG);
    this._tempT.multiply(this._tempS).multiply(this._tempF); // pose delta = T * S * F
    return out.copy(joint.restLocalQuat).multiply(this._tempT);
  }

  _finishPoseTween() {
    if (!this.tween) return;
    for (const j of JOINTS) {
      const target = this.tween.targets[j.id];
      if (target) this.joints[j.id].bone.quaternion.copy(target);
    }
    this.tween = null;
  }

  applyPose(pose, { animate = false, duration = 460 } = {}) {
    if (!this.ready) return;
    const targets = {};
    for (const j of JOINTS) {
      const q = new THREE.Quaternion();
      this._composeJoint(this.joints[j.id], pose[j.id], q);
      targets[j.id] = q;
    }
    if (!animate || duration <= 0) {
      this.tween = null;
      for (const j of JOINTS) this.joints[j.id].bone.quaternion.copy(targets[j.id]);
      return;
    }
    const from = {};
    for (const j of JOINTS) from[j.id] = this.joints[j.id].bone.quaternion.clone();
    this.tween = { from, targets, start: performance.now(), duration };
  }

  applyJoint(id, angles) {
    if (!this.ready || !this.joints[id]) return;
    // Editing a slider interrupts a preset transition and applies the current state exactly.
    if (this.tween) this._finishPoseTween();
    this._composeJoint(this.joints[id], angles, this._tempQ);
    this.joints[id].bone.quaternion.copy(this._tempQ);
  }

  _setPoseImmediate(pose) {
    for (const j of JOINTS) {
      this._composeJoint(this.joints[j.id], pose[j.id] || [0, 0, 0], this._tempQ);
      this.joints[j.id].bone.quaternion.copy(this._tempQ);
    }
  }

  /**
   * Measure the posed, skinned mesh in world space and compute a camera position
   * along `dirArr` (hand → camera) that frames it inside a 4:5 image.
   * Leaves the bones posed to `pose`; callers restore/transition as needed.
   */
  computeFittedView(pose, dirArr = PRESET_VIEW_DIRS.open, margins = DEFAULT_MARGINS) {
    this._setPoseImmediate(pose);
    this.pivot.updateMatrixWorld(true);

    const posAttr = this.fill.geometry.attributes.position;
    const count = posAttr.count;
    if (!this._fitPoints || this._fitPoints.length < count * 3) {
      this._fitPoints = new Float32Array(count * 3);
    }
    const pts = this._fitPoints;
    const v = this._tempV;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(posAttr, i);
      this.fill.applyBoneTransform(i, v);
      v.applyMatrix4(this.fill.matrixWorld);
      const k = i * 3;
      pts[k] = v.x;
      pts[k + 1] = v.y;
      pts[k + 2] = v.z;
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;
    }

    const center = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    const dir = new THREE.Vector3().fromArray(dirArr).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, dir);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();

    const aspect = 4 / 5;
    const tanHalf = Math.tan(((this.camera.fov * 0.5) * Math.PI) / 180);
    const kx = tanHalf * aspect * margins.x;
    const ky = tanHalf * margins.y;
    const rel = new THREE.Vector3();
    let needed = 0;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      rel.set(pts[k] - center.x, pts[k + 1] - center.y, pts[k + 2] - center.z);
      const px = Math.abs(rel.dot(right));
      const py = Math.abs(rel.dot(camUp));
      const pz = rel.dot(dir);
      const d = pz + Math.max(px / kx, py / ky);
      if (d > needed) needed = d;
    }
    const distance = needed * 1.012;
    return {
      position: center.clone().addScaledVector(dir, distance),
      target: center,
    };
  }

  /**
   * Fit the camera to a target pose while preserving a running pose transition.
   * If `direction` is omitted the current viewing direction is kept (custom presets).
   */
  fitViewForPose(pose, { animate = true, duration = 620, direction = null, margins = DEFAULT_MARGINS } = {}) {
    if (!this.ready) return null;
    const saved = {};
    for (const j of JOINTS) saved[j.id] = this.joints[j.id].bone.quaternion.clone();
    let dir = direction;
    if (!dir) {
      dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize().toArray();
    }
    const view = this.computeFittedView(pose, dir, margins);
    for (const j of JOINTS) this.joints[j.id].bone.quaternion.copy(saved[j.id]);
    this.pivot.updateMatrixWorld(true);
    this.setView(view, { animate, duration });
    return view;
  }

  getPresetView(id) {
    return this.presetViews[id] || null;
  }

  /* --------------------------- appearance -------------------------- */

  /**
   * Mirror only the model itself (sagittal plane, local Z). Light direction, pose
   * data and skeleton motion stay untouched.
   */
  setMirror(flag) {
    const on = Boolean(flag);
    if (this.mirror === on) return;
    this.mirror = on;
    this.model.scale.set(MODEL_SCALE, MODEL_SCALE, on ? -MODEL_SCALE : MODEL_SCALE);
    this.pivot.updateMatrixWorld(true);
    if (this.ready) this.renderNow();
  }

  setMode(mode) {
    this.mode = mode;
    if (!this.ready) return;
    if (mode === 'line') {
      this.fill.material = this.occluderMat;
    } else {
      this.fill.material = this.toonMat;
      this.toonMat.uniforms.uFlat.value = mode === 'flat' ? 1 : 0;
    }
    this.hull.visible = this.lineWidthPx > 0.05;
  }

  setPalette(palette) {
    this.palette = palette;
    if (!this.ready) return;
    this.toonMat.uniforms.uBaseColor.value.set(palette.base);
    this.toonMat.uniforms.uShadeColor.value.set(palette.shade);
  }

  setLight(light) {
    this.light = { ...this.light, ...light };
    if (!this.ready) return;
    const az = this.light.azimuth * DEG;
    const el = this.light.elevation * DEG;
    const dir = new THREE.Vector3(
      Math.sin(az) * Math.cos(el),
      Math.cos(az) * Math.cos(el),
      Math.sin(el),
    );
    this.toonMat.uniforms.uLightDir.value.copy(dir);
    this.toonMat.uniforms.uThreshold.value = this.light.threshold;
  }

  setLineWidth(px) {
    this.lineWidthPx = px;
    if (!this.ready) return;
    this._updateLineScale();
    this.hull.visible = px > 0.05;
  }

  _updateLineScale() {
    // Convert CSS pixels to NDC offsets for the current display size. Keeping the
    // normalized value during export makes stroke weight scale proportionally.
    this.hullMat.uniforms.uLineScale.value.set(
      (2 * this.lineWidthPx) / Math.max(1, this.viewW),
      (2 * this.lineWidthPx) / Math.max(1, this.viewH),
    );
  }

  /* ----------------------------- camera ---------------------------- */

  /**
   * Apply a recommended framing (preset view) and remember it for "reset view".
   * @param {{ position: number[]|THREE.Vector3, target: number[]|THREE.Vector3 }} view
   */
  setView(view, { animate = true, duration = 620 } = {}) {
    const pos = view.position.isVector3 ? view.position.clone() : new THREE.Vector3().fromArray(view.position);
    const target = view.target.isVector3 ? view.target.clone() : new THREE.Vector3().fromArray(view.target);
    this.defaultView = { position: pos, target };
    this.defaultDist = pos.distanceTo(target);
    if (!this.ready) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    if (!animate) {
      this.cameraTween = null;
      this._cancelCameraInertia();
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this._updateZoomLabel(true);
      return;
    }
    this.cameraTween = this._makeCameraTween(pos, target, duration);
  }

  resetView({ animate = true } = {}) {
    const view = this.defaultView;
    if (!animate) {
      this.cameraTween = null;
      this._cancelCameraInertia();
      this.camera.position.copy(view.position);
      this.controls.target.copy(view.target);
      this.controls.update();
      this._updateZoomLabel(true);
      return;
    }
    this.cameraTween = this._makeCameraTween(view.position, view.target, 560);
  }

  /** Clear any leftover OrbitControls damping inertia without moving the camera. */
  _cancelCameraInertia() {
    const pos = this.camera.position.clone();
    const tgt = this.controls.target.clone();
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = damping;
    this.camera.position.copy(pos);
    this.controls.target.copy(tgt);
    this.camera.lookAt(tgt);
  }

  _makeCameraTween(toPos, toTarget, duration) {
    this._cancelCameraInertia();
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    const fromRel = fromPos.clone().sub(fromTarget);
    const toRel = toPos.clone().sub(toTarget);
    const fromSph = new THREE.Spherical().setFromVector3(fromRel);
    const toSph = new THREE.Spherical().setFromVector3(toRel);
    let dTheta = toSph.theta - fromSph.theta;
    dTheta = ((dTheta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return {
      t0: performance.now(),
      dur: duration,
      fromSph,
      toSph,
      dTheta,
      fromTarget,
      toTarget: toTarget.clone(),
      toPos: toPos.clone(),
      toTargetOut: toTarget.clone(),
    };
  }

  finishCameraTween() {
    if (!this.cameraTween) return;
    const t = this.cameraTween;
    this.camera.position.copy(t.toPos);
    this.controls.target.copy(t.toTargetOut);
    this.controls.update();
    this.cameraTween = null;
  }

  _updateZoomLabel(force = false) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const zoom = this.defaultDist / Math.max(0.001, dist);
    if (force || Math.abs(zoom - this.lastZoom) > 0.004) {
      this.lastZoom = zoom;
      this.hooks.onZoom?.(zoom);
    }
  }

  /* ----------------------------- resize ---------------------------- */

  resize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    if (w === this.viewW && h === this.viewH && this._sizedOnce) return;
    this.viewW = w;
    this.viewH = h;
    this._sizedOnce = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.hullMat) this._updateLineScale();
    if (!this.exporting) this.renderNow();
  }

  renderNow() {
    if (!this.ready) return;
    this.renderer.render(this.scene, this.camera);
  }

  _tick(now) {
    if (!this.exporting) {
      if (this.tween) {
        const t = this.tween;
        const k = Math.min(1, (now - t.start) / t.duration);
        const e = easeInOutCubic(k);
        for (const j of JOINTS) {
          this.joints[j.id].bone.quaternion.slerpQuaternions(t.from[j.id], t.targets[j.id], e);
        }
        if (k >= 1) this.tween = null;
      }
      if (this.cameraTween) {
        const t = this.cameraTween;
        const k = Math.min(1, (now - t.t0) / t.dur);
        const e = easeInOutCubic(k);
        const target = this._tempV.lerpVectors(t.fromTarget, t.toTarget, e);
        const sph = new THREE.Spherical(
          THREE.MathUtils.lerp(t.fromSph.radius, t.toSph.radius, e),
          THREE.MathUtils.lerp(t.fromSph.phi, t.toSph.phi, e),
          t.fromSph.theta + t.dTheta * e,
        );
        const offset = new THREE.Vector3().setFromSpherical(sph);
        this.controls.target.copy(target);
        this.camera.position.copy(target).add(offset);
        this.camera.lookAt(target);
        if (k >= 1) {
          this.camera.position.copy(t.toPos);
          this.controls.target.copy(t.toTargetOut);
          this.cameraTween = null;
        }
      }
      this.controls.update();
      this._updateZoomLabel();
      this.renderer.render(this.scene, this.camera);
    }
    this.raf = requestAnimationFrame(this._loop);
  }

  /* ----------------------------- export ---------------------------- */

  /**
   * Render into a transparent, high-resolution offscreen-sized frame of the current
   * canvas and return a PNG data URL. No UI or preview background is included.
   */
  exportPNG({ width, height }) {
    if (!this.ready) throw new Error('Renderer is not ready');
    this._finishPoseTween();
    this.finishCameraTween();
    this.controls.update();

    const prevDpr = this.renderer.getPixelRatio();
    const prevW = this.viewW;
    const prevH = this.viewH;
    this.exporting = true;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderNow();
    let dataUrl = '';
    try {
      dataUrl = this.canvas.toDataURL('image/png');
    } finally {
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevW, prevH, false);
      this.camera.aspect = prevW / prevH;
      this.camera.updateProjectionMatrix();
      this._updateLineScale();
      this.exporting = false;
      this.renderNow();
    }
    return { dataUrl, width, height };
  }

  getDebugInfo() {
    return {
      ready: this.ready,
      modelId: this.modelId,
      mirror: this.mirror,
      mode: this.mode,
      viewW: this.viewW,
      viewH: this.viewH,
      zoom: this.defaultDist / this.camera.position.distanceTo(this.controls.target),
      camera: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
      quats: this.ready
        ? Object.fromEntries(JOINTS.map((j) => [j.id, this.joints[j.id].bone.quaternion.toArray()]))
        : {},
      bounds: this.restBounds
        ? { center: this.restBounds.center.toArray(), size: this.restBounds.size.toArray() }
        : null,
    };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this._resizeObserver.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
