import * as THREE from 'three';

/**
 * Builds simple low-poly trees and rocks for the starter environment.
 */
export function createTree(x, z, scale = 1) {
  const tree = new THREE.Group();

  const trunkGeo = new THREE.CylinderGeometry(0.22 * scale, 0.36 * scale, 1.9 * scale, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e24, roughness: 0.92 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.95 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const foliageColors = [0x23642a, 0x2c7832, 0x368c3a];
  for (let tier = 0; tier < 3; tier += 1) {
    const r = (1.35 - tier * 0.28) * scale;
    const h = (1.95 - tier * 0.25) * scale;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 8),
      new THREE.MeshStandardMaterial({ color: foliageColors[tier], roughness: 0.84 })
    );
    cone.position.y = (2.15 + tier * 1.05) * scale;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
  }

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
