import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { shortestAngleDiff } from '../lib/MathUtils.js';

/**
 * Low-poly Pirate Ship / Landing Boat operating across ocean approaches,
 * flag tinting per faction, landing boat shuttle, broadside cannonballs, and retreat.
 */
export class PirateShip {
  constructor(scene, assets, faction, approachAngle, shorePos, anchorPos) {
    this.scene = scene;
    this.assets = assets;
    this.faction = faction;
    this.approachAngle = approachAngle;
    this.shorePos = shorePos.clone();
    this.anchorPos = anchorPos.clone();

    const startDist = faction.spawnDist || 96;
    const oceanLevel = Number(defaultConfigManager.get('world', 'oceanLevel', -0.26));
    this.startPos = new THREE.Vector3(
      Math.cos(approachAngle) * startDist,
      oceanLevel,
      Math.sin(approachAngle) * startDist
    );

    this.mesh = this._createShipMesh(faction.shipModel, faction);
    this.mesh.position.copy(this.startPos);
    this.yaw = Math.atan2(-(anchorPos.x - this.startPos.x), -(anchorPos.z - this.startPos.z));
    this.mesh.rotation.y = this.yaw;
    this.scene.add(this.mesh);

    this.landingBoat = null;
    this.landingBoatPos = this.anchorPos.clone();
    this.landingBoatArrived = false;
    this.cannonCooldown = faction.cannonEnabled ? 3.5 : Infinity;
    this.bobSeed = Math.random() * Math.PI * 2;
    this.anchored = false;
    this.escaped = false;
  }

  _createFallbackShipMesh(modelKey, faction) {
    const group = new THREE.Group();
    const isLarge = modelKey === 'pirateWarshipLarge';
    const isMed = modelKey === 'pirateShipMedium';
    const len = isLarge ? 14 : isMed ? 9.5 : 4.2;
    const wid = isLarge ? 4.4 : isMed ? 3.2 : 1.7;

    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(wid, 1.4, len),
      new THREE.MeshStandardMaterial({ color: 0x6b3e1e, roughness: 0.85 })
    );
    hull.position.y = 0.45;
    group.add(hull);

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.9, 1.4),
      new THREE.MeshStandardMaterial({ color: faction.flagBgHex })
    );
    flag.position.set(0, isLarge ? 8.0 : isMed ? 5.2 : 2.1, len * 0.35);
    group.add(flag);
    return group;
  }

  _createShipMesh(modelKey, faction) {
    const mesh = this.assets?.clone(modelKey) || this._createFallbackShipMesh(modelKey, faction);
    mesh.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const cloned = mats.map((m) => {
        if (!m) return m;
        const copy = m.clone();
        if (copy.name === 'PirateFlagBg') copy.color.setHex(faction.flagBgHex);
        if (copy.name === 'PirateFlagSkull') copy.color.setHex(faction.flagSkullHex);
        if (copy.name === 'PirateSailPrimary') copy.color.setHex(faction.sailPrimaryHex);
        return copy;
      });
      child.material = Array.isArray(child.material) ? cloned : cloned[0];
    });
    return mesh;
  }

  deployLandingBoat() {
    if (this.faction.shipModel === 'pirateBoatSmall') {
      // Small boat lands directly at shorePos itself
      this.landingBoatArrived = true;
      this.landingBoatPos.copy(this.anchorPos);
      return;
    }
    if (this.landingBoat) return;
    this.landingBoat = this._createShipMesh(this.faction.landingBoatModel || 'pirateBoatSmall', this.faction);
    this.landingBoatPos.copy(this.anchorPos);
    this.landingBoat.position.copy(this.landingBoatPos);
    this.scene.add(this.landingBoat);
    this.landingBoatArrived = false;
  }

  getLandingPoint() {
    return this.faction.shipModel === 'pirateBoatSmall' ? this.mesh.position : this.landingBoatPos;
  }

  update(dt, elapsed, phase, targetWorldPos = null, cannonballsOut = null) {
    const oceanY = Number(defaultConfigManager.get('world', 'oceanLevel', -0.26));
    const swellY = Math.sin(elapsed * 1.9 + this.bobSeed) * 0.10;
    const rollZ = Math.cos(elapsed * 1.5 + this.bobSeed) * 0.032;

    if (phase === 'Detection' || phase === 'Warning' || phase === 'Approaching') {
      const target = this.anchorPos;
      const dx = target.x - this.mesh.position.x;
      const dz = target.z - this.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = phase === 'Detection' ? this.faction.shipSpeed * 0.35 : this.faction.shipSpeed;
      if (dist > 0.65) {
        const move = Math.min(dist, speed * dt);
        this.mesh.position.x += (dx / dist) * move;
        this.mesh.position.z += (dz / dist) * move;
        const aimYaw = Math.atan2(-dx, -dz);
        this.yaw += shortestAngleDiff(this.yaw, aimYaw) * Math.min(1, dt * 3.0);
      } else {
        this.anchored = true;
        // Turn broadside toward shore for bigger ships
        if (this.faction.shipModel !== 'pirateBoatSmall') {
          const broadsideYaw = Math.atan2(-dx, -dz) + Math.PI * 0.5;
          this.yaw += shortestAngleDiff(this.yaw, broadsideYaw) * Math.min(1, dt * 1.6);
        }
      }
    } else if (phase === 'Landing') {
      if (this.landingBoat && !this.landingBoatArrived) {
        const dx = this.shorePos.x - this.landingBoatPos.x;
        const dz = this.shorePos.z - this.landingBoatPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.7) {
          const step = Math.min(dist, 5.2 * dt);
          this.landingBoatPos.x += (dx / dist) * step;
          this.landingBoatPos.z += (dz / dist) * step;
          this.landingBoat.position.set(this.landingBoatPos.x, oceanY + swellY * 0.8, this.landingBoatPos.z);
          this.landingBoat.rotation.y = Math.atan2(-dx, -dz);
          this.landingBoat.rotation.z = rollZ * 1.3;
        } else {
          this.landingBoatArrived = true;
        }
      }
    } else if (phase === 'Escape' || phase === 'Defeat') {
      // Boats retreat back into distant horizon
      const dx = this.startPos.x - this.mesh.position.x;
      const dz = this.startPos.z - this.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.5) {
        const step = Math.min(dist, this.faction.shipSpeed * 1.25 * dt);
        this.mesh.position.x += (dx / dist) * step;
        this.mesh.position.z += (dz / dist) * step;
        const outYaw = Math.atan2(-dx, -dz);
        this.yaw += shortestAngleDiff(this.yaw, outYaw) * Math.min(1, dt * 2.5);
      } else {
        this.escaped = true;
      }
      if (this.landingBoat) {
        this.landingBoatPos.lerp(this.mesh.position, Math.min(1, dt * 2.2));
        this.landingBoat.position.set(this.landingBoatPos.x, oceanY + swellY * 0.8, this.landingBoatPos.z);
      }
    }

    this.mesh.position.y = oceanY + swellY;
    this.mesh.rotation.y = this.yaw;
    this.mesh.rotation.z = rollZ;

    // Broadside cannon fire during Invasion / Looting / Combat
    if (
      this.faction.cannonEnabled &&
      cannonballsOut &&
      targetWorldPos &&
      (phase === 'Approaching' || phase === 'Invasion' || phase === 'Looting' || phase === 'Combat')
    ) {
      this.cannonCooldown -= dt;
      if (this.cannonCooldown <= 0) {
        this.cannonCooldown = this.faction.cannonInterval;
        const start = new THREE.Vector3(
          this.mesh.position.x,
          this.mesh.position.y + 1.85,
          this.mesh.position.z
        );
        const scatter = 4.2;
        const aim = new THREE.Vector3(
          targetWorldPos.x + (Math.random() - 0.5) * scatter * 2,
          0.3,
          targetWorldPos.z + (Math.random() - 0.5) * scatter * 2
        );
        const dist = start.distanceTo(aim);
        const flightTime = Math.max(1.1, Math.min(2.6, dist / 26));
        const grav = 14.0;
        const vx = (aim.x - start.x) / flightTime;
        const vz = (aim.z - start.z) / flightTime;
        const vy = (aim.y - start.y) / flightTime + 0.5 * grav * flightTime;
        cannonballsOut.push({
          pos: start.clone(),
          vel: new THREE.Vector3(vx, vy, vz),
          grav,
          damage: this.faction.cannonDamage,
          radius: 3.6,
          life: flightTime + 0.5,
        });
      }
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    if (this.landingBoat) {
      this.scene.remove(this.landingBoat);
      this.landingBoat = null;
    }
  }
}
