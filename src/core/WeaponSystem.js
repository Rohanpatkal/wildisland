import * as THREE from 'three';
import { defaultDataRegistry } from './DataRegistry.js';
import { ObjectPool } from '../lib/ObjectPool.js';

export const WEAPONS = defaultDataRegistry.getAll('weapons');

function isVisibleInHierarchy(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Handles PUBG-style weapon state, firing, ADS spread, recoil, reload,
 * pooled ballistics & impact sparks, and target hits.
 */
export class WeaponSystem {
  constructor(scene, sound = null, options = {}) {
    this.scene = scene;
    this.sound = sound;
    this.weapons = options.dataRegistry?.getAll('weapons') || WEAPONS;
    this.raycaster = new THREE.Raycaster();

    this.bullets = [];
    this.sparks = [];
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.reloadingWeaponId = null;
    this.muzzleFlashTimer = 0;
    this.spreadBloom = 0;
    this.wasTriggerDown = false;

    this.bulletGeo = new THREE.BoxGeometry(0.04, 0.04, 0.55);
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.sparkGeo = new THREE.SphereGeometry(0.07, 6, 6);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });

    // Scratch vectors reused across shots & ticks to avoid per-frame allocations.
    this._rayCenter = new THREE.Vector2(0, 0);
    this._aimPoint = new THREE.Vector3();
    this._startPos = new THREE.Vector3();
    this._velDir = new THREE.Vector3();
    this._prevPos = new THREE.Vector3();
    this._stepVec = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();

    this.bulletPool = new ObjectPool({
      create: () => {
        const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
        mesh.visible = false;
        return {
          mesh,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          gravity: 9.8,
          damage: 0,
          life: 0,
          weaponId: null,
          remoteOnly: false,
        };
      },
      reset: (b) => {
        b.mesh.visible = false;
        b.mesh.scale.setScalar(1);
        b.mesh.position.set(0, 0, 0);
        b.pos.set(0, 0, 0);
        b.vel.set(0, 0, 0);
        b.gravity = 9.8;
        b.damage = 0;
        b.life = 0;
        b.weaponId = null;
        b.remoteOnly = false;
        this.scene?.remove?.(b.mesh);
      },
      initialSize: 16,
      maxSize: 96,
    });

    this.sparkPool = new ObjectPool({
      create: () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
        const mesh = new THREE.Mesh(this.sparkGeo, mat);
        mesh.visible = false;
        return {
          mesh,
          vel: new THREE.Vector3(),
          life: 0,
        };
      },
      reset: (s) => {
        s.mesh.visible = false;
        s.mesh.scale.setScalar(1);
        s.mesh.position.set(0, 0, 0);
        s.mesh.material.color.setHex(0xfb923c);
        s.vel.set(0, 0, 0);
        s.life = 0;
        this.scene?.remove?.(s.mesh);
      },
      dispose: (s) => {
        this.scene?.remove?.(s.mesh);
        s.mesh.material?.dispose?.();
      },
      initialSize: 24,
      maxSize: 120,
    });

    this.weaponStates = {};
    this.reset();
  }

  reset() {
    const rifleSpec = this.weapons.rifle || WEAPONS.rifle;
    const pistolSpec = this.weapons.pistol || WEAPONS.pistol;
    const tankSpec = this.weapons.tank || WEAPONS.tank;

    this.weaponStates = {
      rifle: { mag: rifleSpec.magSize, mode: rifleSpec.defaultMode },
      pistol: { mag: pistolSpec.magSize, mode: pistolSpec.defaultMode },
      tank: { mag: 1, mode: tankSpec.defaultMode },
    };
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.reloadingWeaponId = null;
    this.muzzleFlashTimer = 0;
    this.spreadBloom = 0;
    this.wasTriggerDown = false;

    for (let i = 0; i < this.bullets.length; i += 1) {
      this.bulletPool.release(this.bullets[i]);
    }
    for (let i = 0; i < this.sparks.length; i += 1) {
      this.sparkPool.release(this.sparks[i]);
    }
    this.bullets.length = 0;
    this.sparks.length = 0;
  }

  getWeaponSpec(weaponId) {
    return this.weapons[weaponId] || null;
  }

  getWeaponState(weaponId) {
    return this.weaponStates[weaponId] || null;
  }

  toggleFireMode(weaponId) {
    const spec = this.weapons[weaponId];
    const state = this.weaponStates[weaponId];
    if (!spec || !state || spec.modes.length <= 1) return null;

    const idx = spec.modes.indexOf(state.mode);
    state.mode = spec.modes[(idx + 1) % spec.modes.length];
    this.sound?.playClick(760, 0.04);
    return state.mode;
  }

  startReload(weaponId, inventory) {
    const spec = this.weapons[weaponId];
    const state = this.weaponStates[weaponId];
    if (!spec || !state || spec.infiniteAmmo) return false;
    if (this.reloadingWeaponId) return false;
    if (state.mag >= spec.magSize) return false;
    if (inventory.getItemCount(spec.ammoId) <= 0) {
      this.sound?.combat?.playEmptyClick?.() ?? this.sound?.playClick(260, 0.05);
      return false;
    }

    this.reloadingWeaponId = weaponId;
    this.reloadTimer = spec.reloadTime;
    this.sound?.combat?.playReload?.() ?? this.sound?.playClick(520, 0.06);
    return true;
  }

  cancelReload() {
    this.reloadingWeaponId = null;
    this.reloadTimer = 0;
  }

  update(
    dt,
    {
      weaponId,
      triggerDown,
      adsActive,
      moving,
      camera,
      muzzleWorldPos,
      inventory,
      zombieMeshes,
      pirateMeshes = [],
      worldMeshes,
      remotePlayerMeshes = [],
    }
  ) {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.spreadBloom = Math.max(0, this.spreadBloom - dt * 0.09);

    let reloadCompleted = false;
    if (this.reloadingWeaponId) {
      if (this.reloadingWeaponId !== weaponId) {
        this.cancelReload();
      } else {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          this._finishReload(weaponId, inventory);
          reloadCompleted = true;
        }
      }
    }

    const spec = this.weapons[weaponId];
    const state = this.weaponStates[weaponId];
    let recoilPitch = 0;
    let recoilYaw = 0;
    let fired = false;
    let bulletShot = null;

    if (spec && state && !this.reloadingWeaponId && triggerDown) {
      const canFireMode = state.mode === 'AUTO' || !this.wasTriggerDown;
      if (canFireMode && this.fireCooldown <= 0) {
        if (spec.infiniteAmmo || state.mag > 0) {
          fired = true;
          if (!spec.infiniteAmmo) {
            state.mag -= 1;
          }
          this.fireCooldown = spec.fireInterval;
          this.muzzleFlashTimer = 0.055;

          const baseSpread = adsActive ? spec.adsSpread : spec.hipSpread;
          const moveSpread = moving ? (adsActive ? 0.008 : 0.025) : 0;
          const totalSpread = baseSpread + moveSpread + this.spreadBloom;
          this.spreadBloom = Math.min(0.055, this.spreadBloom + 0.012);

          bulletShot = this._spawnBullet(
            spec,
            camera,
            muzzleWorldPos,
            totalSpread,
            zombieMeshes,
            worldMeshes,
            remotePlayerMeshes,
            pirateMeshes
          );
          this.sound?.combat?.playGunshot?.(spec.id, muzzleWorldPos, camera?.position) ?? this.sound?.playGunshot(spec.id);

          const adsRecoilScale = adsActive ? 0.72 : 1.0;
          recoilPitch = spec.recoilPitch * adsRecoilScale;
          recoilYaw = (Math.random() - 0.5) * 2 * spec.recoilYaw * adsRecoilScale;
        } else if (!this.wasTriggerDown) {
          this.sound?.combat?.playEmptyClick?.() ?? this.sound?.playClick(240, 0.05);
          this.startReload(weaponId, inventory);
        }
      }
    }

    this.wasTriggerDown = triggerDown;

    const { hitResult, fenceHits } = this._updateBullets(
      dt,
      zombieMeshes,
      worldMeshes,
      remotePlayerMeshes,
      pirateMeshes
    );
    this._updateSparks(dt);

    return {
      fired,
      bulletShot,
      recoilPitch,
      recoilYaw,
      hitResult,
      fenceHits,
      reloadCompleted,
      spreadRatio: this._computeCrosshairRatio(spec, adsActive, moving),
    };
  }

  _computeCrosshairRatio(spec, adsActive, moving) {
    if (!spec) return 0.25;
    const base = adsActive ? 0.15 : 0.45;
    const moveAdd = moving ? (adsActive ? 0.15 : 0.35) : 0;
    const bloomAdd = Math.min(0.5, this.spreadBloom * 7);
    return Math.min(1.2, base + moveAdd + bloomAdd);
  }

  _finishReload(weaponId, inventory) {
    const spec = this.weapons[weaponId];
    const state = this.weaponStates[weaponId];
    if (spec && state) {
      const needed = spec.magSize - state.mag;
      const taken = inventory.consumeItem(spec.ammoId, needed);
      state.mag += taken;
      this.sound?.playClick(860, 0.06);
    }
    this.reloadingWeaponId = null;
    this.reloadTimer = 0;
  }

  spawnRemoteBullet({ startX, startY, startZ, dirX, dirY, dirZ, weaponId = 'rifle' }) {
    const spec = this.weapons[weaponId] || this.weapons.rifle;
    const b = this.bulletPool.acquire();
    this._startPos.set(startX, startY, startZ);
    this._velDir.set(dirX, dirY, dirZ).normalize();

    b.mesh.scale.setScalar(spec.shellScale || 1);
    b.mesh.position.copy(this._startPos);
    this._lookTarget.copy(this._startPos).add(this._velDir);
    b.mesh.lookAt(this._lookTarget);
    b.mesh.visible = true;
    this.scene?.add?.(b.mesh);

    b.pos.copy(this._startPos);
    b.vel.copy(this._velDir).multiplyScalar(spec.bulletSpeed);
    b.gravity = spec.gravity;
    b.damage = 0;
    b.life = 1.5;
    b.weaponId = spec.id;
    b.remoteOnly = true;

    this.bullets.push(b);
  }

  _spawnBullet(
    spec,
    camera,
    muzzleWorldPos,
    spread,
    zombieMeshes = [],
    worldMeshes = [],
    remotePlayerMeshes = [],
    pirateMeshes = []
  ) {
    this._rayCenter.set(0, 0);
    this.raycaster.setFromCamera(this._rayCenter, camera);
    this.raycaster.near = 3.2;
    this.raycaster.far = 140;

    const hitables = [
      ...zombieMeshes,
      ...pirateMeshes,
      ...remotePlayerMeshes.filter(isVisibleInHierarchy),
      ...worldMeshes.filter(isVisibleInHierarchy),
    ];
    const hits = hitables.length > 0 ? this.raycaster.intersectObjects(hitables, false) : [];
    if (hits.length > 0) {
      this._aimPoint.copy(hits[0].point);
    } else {
      this._aimPoint.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 120);
    }

    this.raycaster.near = 0;

    if (muzzleWorldPos) {
      this._startPos.copy(muzzleWorldPos);
    } else {
      this._startPos.copy(this.raycaster.ray.origin);
    }

    this._velDir.copy(this._aimPoint).sub(this._startPos).normalize();
    this._velDir.x += (Math.random() - 0.5) * spread;
    this._velDir.y += (Math.random() - 0.5) * spread;
    this._velDir.z += (Math.random() - 0.5) * spread;
    this._velDir.normalize();

    const b = this.bulletPool.acquire();
    b.mesh.scale.setScalar(spec.shellScale || 1);
    b.mesh.position.copy(this._startPos);
    this._lookTarget.copy(this._startPos).add(this._velDir);
    b.mesh.lookAt(this._lookTarget);
    b.mesh.visible = true;
    this.scene?.add?.(b.mesh);

    b.pos.copy(this._startPos);
    b.vel.copy(this._velDir).multiplyScalar(spec.bulletSpeed);
    b.gravity = spec.gravity;
    b.damage = spec.damage;
    b.life = 1.8;
    b.weaponId = spec.id;
    b.remoteOnly = false;
    this.bullets.push(b);

    return {
      weaponId: spec.id,
      startX: this._startPos.x,
      startY: this._startPos.y,
      startZ: this._startPos.z,
      dirX: this._velDir.x,
      dirY: this._velDir.y,
      dirZ: this._velDir.z,
    };
  }

  _updateBullets(dt, zombieMeshes = [], worldMeshes = [], remotePlayerMeshes = [], pirateMeshes = []) {
    let latestHit = null;
    const fenceHits = [];
    const hitables = [
      ...zombieMeshes,
      ...pirateMeshes,
      ...remotePlayerMeshes.filter(isVisibleInHierarchy),
      ...worldMeshes.filter(isVisibleInHierarchy),
    ];

    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      this._prevPos.copy(b.pos);

      b.vel.y -= b.gravity * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;

      this._stepVec.copy(b.pos).sub(this._prevPos);
      const stepLen = this._stepVec.length();

      let hit = false;
      if (stepLen > 0.0001 && hitables.length > 0) {
        this.raycaster.set(this._prevPos, this._stepVec.normalize());
        this.raycaster.far = stepLen;
        const intersects = this.raycaster.intersectObjects(hitables, false);
        if (intersects.length > 0) {
          const hitObj = intersects[0];
          this.spawnSparks(hitObj.point);
          if (!b.remoteOnly) {
            const zombie = hitObj.object.userData?.zombie;
            const pirate = hitObj.object.userData?.pirate;
            const remotePeerId = hitObj.object.userData?.remotePlayerPeerId;
            const fenceId = hitObj.object.userData?.fenceId;
            if (pirate) {
              const res = pirate.takeDamage(
                b.damage,
                Boolean(hitObj.object.userData.isHead),
                this._prevPos
              );
              if (res) {
                latestHit = {
                  ...res,
                  type: 'pirate',
                  pirateNetId: pirate.netId || null,
                  damage: b.damage,
                  isHead: Boolean(hitObj.object.userData.isHead),
                  x: pirate.mesh.position.x,
                  y: pirate.mesh.position.y,
                  z: pirate.mesh.position.z,
                };
                this.sound?.playClick(res.headshot ? 1320 : 980, 0.045);
                if (res.killed) this.sound?.enemy?.playPirateDeath?.(pirate.mesh.position, this._prevPos) ?? this.sound?.playZombieDeath();
                else this.sound?.enemy?.playPirateHit?.(pirate.mesh.position, this._prevPos) ?? this.sound?.playZombieHit();
              }
            } else if (zombie) {
              const res = zombie.takeDamage(
                b.damage,
                Boolean(hitObj.object.userData.isHead),
                this._prevPos
              );
              if (res) {
                latestHit = {
                  ...res,
                  type: 'zombie',
                  zombieType: zombie.type || 'normal',
                  zombieNetId: zombie.netId || null,
                  damage: b.damage,
                  fromX: this._prevPos.x,
                  fromZ: this._prevPos.z,
                  x: zombie.mesh.position.x,
                  y: zombie.mesh.position.y,
                  z: zombie.mesh.position.z,
                };
                this.sound?.playClick(res.isHead ? 1320 : 980, 0.045);
                if (res.killed) this.sound?.enemy?.playZombieDeath?.(zombie.mesh.position, this._prevPos) ?? this.sound?.playZombieDeath();
                else this.sound?.enemy?.playZombieHit?.(zombie.mesh.position, this._prevPos) ?? this.sound?.playZombieHit();
              }
            } else if (remotePeerId) {
              const isHead = Boolean(hitObj.object.userData.isHead);
              const dmg = isHead ? Math.round(b.damage * 1.45) : b.damage;
              latestHit = {
                type: 'player',
                peerId: remotePeerId,
                damage: dmg,
                isHead,
                weaponId: b.weaponId || 'rifle',
                x: hitObj.point.x,
                y: hitObj.point.y,
                z: hitObj.point.z,
              };
              this.sound?.playClick(isHead ? 1320 : 980, 0.045);
            } else if (fenceId) {
              fenceHits.push({
                fenceId,
                damage: b.damage,
                x: hitObj.point.x,
                y: hitObj.point.y,
                z: hitObj.point.z,
              });
              this.sound?.combat?.playBulletImpact?.('wood', hitObj.point, this._prevPos);
            } else {
              this.sound?.combat?.playBulletImpact?.('stone', hitObj.point, this._prevPos);
            }
          }
          hit = true;
        }
      }

      if (!hit && b.pos.y <= -1.2) {
        this.spawnSparks(b.pos);
        hit = true;
      }

      if (hit || b.life <= 0) {
        this.bulletPool.release(b);
        this.bullets.splice(i, 1);
      } else {
        b.mesh.position.copy(b.pos);
        this._lookTarget.copy(b.pos).add(b.vel);
        b.mesh.lookAt(this._lookTarget);
      }
    }

    return { hitResult: latestHit, fenceHits };
  }

  spawnSparks(point, colorHex = 0xfb923c) {
    for (let i = 0; i < 4; i += 1) {
      const s = this.sparkPool.acquire();
      s.mesh.material.color.setHex(colorHex);
      s.mesh.position.copy(point);
      s.mesh.scale.setScalar(1);
      s.mesh.visible = true;
      s.vel.set(
        (Math.random() - 0.5) * 6,
        Math.random() * 4 + 1,
        (Math.random() - 0.5) * 6
      );
      s.life = 0.22;
      this.scene?.add?.(s.mesh);
      this.sparks.push(s);
    }
  }

  _updateSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const s = this.sparks[i];
      s.vel.y -= 15 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.life -= dt;
      s.mesh.scale.setScalar(Math.max(0.05, s.life / 0.22));
      if (s.life <= 0) {
        this.sparkPool.release(s);
        this.sparks.splice(i, 1);
      }
    }
  }

  dispose() {
    this.reset();
    this.bulletPool.disposeAll();
    this.sparkPool.disposeAll();
    this.bulletGeo?.dispose?.();
    this.bulletMat?.dispose?.();
    this.sparkGeo?.dispose?.();
    this.sparkMat?.dispose?.();
  }
}
