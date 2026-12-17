import handGlbUrl from '../assets/hand-tripo.glb?inline';

/**
 * Primary hand model for PHALANX Hand Studio.
 * The rigged TripoHand asset (20-joint anatomical rig + regenerated skin weights)
 * is the only bundled hand model.
 */
export const HAND_MODEL = {
  id: 'tripo',
  glb: handGlbUrl,
  // Recommended native-renderer views for the anatomical rig: the open hand reads
  // best from the back, curled gestures from a palm-side 3/4.
  viewDirs: {
    open: [0.06, 0.035, 1],
    peace: [0.45, -0.08, -1],
    point: [0.38, -0.06, -1],
    fist: [0.5, -0.12, -1],
  },
};

export const HAND_MODELS = [HAND_MODEL];
export const DEFAULT_MODEL_ID = HAND_MODEL.id;

export function getModel(id) {
  return HAND_MODELS.find((m) => m.id === id) || HAND_MODEL;
}
