import * as THREE from 'three';

export const DEFAULT_LOOP_ONCE_CLIPS = new Set(['Jump', 'Death', 'Attack', 'Celebrate']);

/**
 * Creates a Three.js AnimationMixer and binds clips matching WildLand clip conventions.
 * @param {THREE.Object3D} root
 * @param {Array<THREE.AnimationClip>} animations
 * @param {Set<string>} [loopOnceNames]
 * @returns {{ mixer: THREE.AnimationMixer | null, actions: Record<string, THREE.AnimationAction>, currentState: string | null }}
 */
export function bindAnimationClips(root, animations, loopOnceNames = DEFAULT_LOOP_ONCE_CLIPS) {
  const actions = {};
  if (!root || !Array.isArray(animations) || animations.length === 0) {
    return { mixer: null, actions, currentState: null };
  }

  const mixer = new THREE.AnimationMixer(root);
  for (let i = 0; i < animations.length; i += 1) {
    const clip = animations[i];
    const action = mixer.clipAction(clip);
    if (loopOnceNames && loopOnceNames.has(clip.name)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    actions[clip.name] = action;
  }

  return { mixer, actions, currentState: null };
}

/**
 * Crossfades a bound animation rig cleanly from `rig.currentState` to `name`.
 * @param {{ mixer: THREE.AnimationMixer | null, actions: Record<string, THREE.AnimationAction>, currentState: string | null }} rig
 * @param {string} name
 * @param {number} [fadeDuration=0.16]
 * @param {boolean} [force=false]
 * @returns {boolean}
 */
export function playClipState(rig, name, fadeDuration = 0.16, force = false) {
  if (!rig || !rig.actions) return false;
  const nextAction = rig.actions[name];
  if (!nextAction) return false;
  if (!force && rig.currentState === name) return false;

  const prevAction = rig.currentState ? rig.actions[rig.currentState] : null;
  if (!force && prevAction === nextAction) return false;

  nextAction.reset();
  if (prevAction && prevAction !== nextAction && fadeDuration > 0) {
    nextAction.play();
    prevAction.crossFadeTo(nextAction, fadeDuration, false);
  } else {
    if (prevAction && prevAction !== nextAction) prevAction.stop();
    if (fadeDuration > 0) {
      nextAction.fadeIn(fadeDuration).play();
    } else {
      nextAction.play();
    }
  }
  rig.currentState = name;
  return true;
}

/**
 * Finds the first descendant node whose name matches one of `candidateNames` (case-insensitive).
 * @param {THREE.Object3D} root
 * @param {Array<string>} [candidateNames]
 * @returns {THREE.Object3D | null}
 */
export function findFirstBone(root, candidateNames = []) {
  if (!root || candidateNames.length === 0) return null;
  const targets = new Set(candidateNames.map((n) => String(n).toLowerCase()));
  let match = null;
  root.traverse((node) => {
    if (match) return;
    if (node.name && targets.has(node.name.toLowerCase())) {
      match = node;
    }
  });
  return match;
}
