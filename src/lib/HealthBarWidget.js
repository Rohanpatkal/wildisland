import * as THREE from 'three';
import { clamp, distSqXZ } from './MathUtils.js';

let sharedUnitPlaneGeo = null;

function getUnitPlaneGeo() {
  if (!sharedUnitPlaneGeo) {
    sharedUnitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  }
  return sharedUnitPlaneGeo;
}

/**
 * Creates a lightweight billboarded 3D health bar sharing a unit plane geometry across all entities.
 * @param {object} [options]
 * @param {number} [options.width=0.95]
 * @param {number} [options.height=0.11]
 * @param {number} [options.yOffset=2.15]
 * @param {number} [options.bgColor=0x0f172a]
 * @param {number} [options.fillColor=0x22c55e]
 */
export function createHealthBarWidget({
  width = 0.95,
  height = 0.11,
  yOffset = 2.15,
  bgColor = 0x0f172a,
  fillColor = 0x22c55e,
} = {}) {
  const geo = getUnitPlaneGeo();
  const group = new THREE.Group();
  group.position.y = yOffset;

  const bgMat = new THREE.MeshBasicMaterial({
    color: bgColor,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bgMesh = new THREE.Mesh(geo, bgMat);
  bgMesh.scale.set(width, height, 1);

  const fillMat = new THREE.MeshBasicMaterial({
    color: fillColor,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(geo, fillMat);
  fillMesh.scale.set(width, height * 0.72, 1);
  fillMesh.position.z = 0.004;

  group.add(bgMesh, fillMesh);

  return {
    group,
    bgMesh,
    fillMesh,
    setProgress(ratio) {
      const r = clamp(Number(ratio) || 0, 0, 1);
      fillMesh.scale.x = Math.max(0.0001, width * r);
      fillMesh.position.x = -0.5 * width * (1 - r);
    },
    setColor(hex) {
      fillMat.color.setHex(hex);
    },
    setVisible(visible) {
      group.visible = Boolean(visible);
    },
    updateBillboard(cameraPos, entityX, entityZ, maxDistSq = Infinity) {
      if (!cameraPos) return;
      if (Number.isFinite(maxDistSq)) {
        const dSq = distSqXZ(entityX, entityZ, cameraPos.x, cameraPos.z);
        if (dSq > maxDistSq) {
          group.visible = false;
          return;
        }
      }
      group.lookAt(cameraPos);
    },
    dispose() {
      bgMat.dispose();
      fillMat.dispose();
    },
  };
}
