import * as THREE from 'three';

/**
 * Builds simple low-poly trees and rocks for the starter environment.
 */
export function createTree(x, z, scale = 1) {
  const tree = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.25 * scale, 0.35 * scale, 1.8 * scale, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.9 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.9 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;

  const foliageGeo = new THREE.ConeGeometry(1.3 * scale, 2.8 * scale, 8);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 });
  const foliage = new THREE.Mesh(foliageGeo, foliageMat);
  foliage.position.y = 2.8 * scale;
  foliage.castShadow = true;
  foliage.receiveShadow = true;

  tree.add(trunk, foliage);
  tree.position.set(x, 0, z);

  return {
    mesh: tree,
    collider: { x, z, radius: 0.45 * scale },
  };
}

export function createRock(x, z, scale = 1) {
  const geo = new THREE.DodecahedronGeometry(0.8 * scale, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x78828c, roughness: 0.95 });
  const rock = new THREE.Mesh(geo, mat);
  rock.position.set(x, 0.45 * scale, z);
  rock.rotation.set(0.3, x, 0.2);
  rock.castShadow = true;
  rock.receiveShadow = true;

  return {
    mesh: rock,
    collider: { x, z, radius: 0.75 * scale },
  };
}
