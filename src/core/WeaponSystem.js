import * as THREE from 'three';

export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'M416',
    ammoId: 'ammo556',
    ammoLabel: '5.56mm',
    magSize: 30,
    fireInterval: 0.095,
    reloadTime: 1.75,
    damage: 30,
    bulletSpeed: 120,
    gravity: 9.8,
    recoilPitch: 0.02,
    recoilYaw: 0.009,
    hipSpread: 0.028,
    adsSpread: 0.004,
    modes: ['AUTO', 'SINGLE'],
    defaultMode: 'AUTO',
  },
  pistol: {
    id: 'pistol',
    name: 'P92',
    ammoId: 'ammo9',
    ammoLabel: '9mm',
    magSize: 15,
    fireInterval: 0.17,
    reloadTime: 1.15,
    damage: 25,
    bulletSpeed: 95,
    gravity: 9.8,
    recoilPitch: 0.024,
    recoilYaw: 0.006,
    hipSpread: 0.02,
    adsSpread: 0.003,
    modes: ['SINGLE'],
    defaultMode: 'SINGLE',
  },
  tank: {
    id: 'tank',
    name: '120mm Cannon',
    ammoId: null,
    ammoLabel: 'HE SHELL',
    magSize: 1,
    fireInterval: 1.35,
    reloadTime: 0,
    damage: 120,
    bulletSpeed: 105,
    gravity: 6.5,
    recoilPitch: 0.04,
    recoilYaw: 0.0,
    hipSpread: 0.004,
    adsSpread: 0.002,
    modes: ['HE'],
    defaultMode: 'HE',
    infiniteAmmo: true,
    shellScale: 3.2,
  },
};

function isVisibleInHierarchy(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Handles PUBG-style weapon state, firing, ADS spread, recoil, reload, ballistics, and zombie hits.
 */
export class WeaponSystem {
  constructor(scene, sound = null) {
    this.scene = scene;
    this.sound = sound;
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

    this.weaponStates = {};
    this.reset();
  }

  reset() {
    this.weaponStates = {
      rifle: { mag: WEAPONS.rifle.magSize, mode: WEAPONS.rifle.defaultMode },
      pistol: { mag: WEAPONS.pistol.magSize, mode: WEAPONS.pistol.defaultMode },
      tank: { mag: 1, mode: WEAPONS.tank.defaultMode },
    };
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.reloadingWeaponId = null;
    this.muzzleFlashTimer = 0;
    this.spreadBloom = 0;
    this.wasTriggerDown = false;

    for (const b of this.bullets) this.scene.remove(b.mesh);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.bullets = [];
    this.sparks = [];
  }

  getWeaponSpec(weaponId) {
    return WEAPONS[weaponId] || null;
  }

  getWeaponState(weaponId) {
    return this.weaponStates[weaponId] || null;
  }

  toggleFireMode(weaponId) {
    const spec = WEAPONS[weaponId];
    const state = this.weaponStates[weaponId];
    if (!spec || !state || spec.modes.length <= 1) return null;

    const idx = spec.modes.indexOf(state.mode);
    state.mode = spec.modes[(idx + 1) % spec.modes.length];
    this.sound?.playClick(760, 0.04);
    return state.mode;
  }

  startReload(weaponId, inventory) {
    const spec = WEAPONS[weaponId];
    const state = this.weaponStates[weaponId];
    if (!spec || !state || spec.infiniteAmmo) return false;
    if (this.reloadingWeaponId) return false;
    if (state.mag >= spec.magSize) return false;
    if (inventory.getItemCount(spec.ammoId) <= 0) {
      this.sound?.playClick(260, 0.05);
      return false;
    }

    this.reloadingWeaponId = weaponId;
    this.reloadTimer = spec.reloadTime;
    this.sound?.playClick(520, 0.06);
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

    const spec = WEAPONS[weaponId];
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
          this.sound?.playGunshot(spec.id);

          const adsRecoilScale = adsActive ? 0.72 : 1.0;
          recoilPitch = spec.recoilPitch * adsRecoilScale;
          recoilYaw = (Math.random() - 0.5) * 2 * spec.recoilYaw * adsRecoilScale;
        } else if (!this.wasTriggerDown) {
          this.sound?.playClick(240, 0.05);
          this.startReload(weaponId, inventory);
        }
      }
    }

    this.wasTriggerDown = triggerDown;

    const { hitResult, fenceHits } = this._updateBullets(dt, zombieMeshes, worldMeshes, remotePlayerMeshes, pirateMeshes);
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
    const spec = WEAPONS[weaponId];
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
    const spec = WEAPONS[weaponId] || WEAPONS.rifle;
    const startPos = new THREE.Vector3(startX, startY, startZ);
    const velDir = new THREE.Vector3(dirX, dirY, dirZ).normalize();
    const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    if (spec.shellScale) {
      mesh.scale.setScalar(spec.shellScale);
    }
    mesh.position.copy(startPos);
    mesh.lookAt(startPos.clone().add(velDir));
    this.scene.add(mesh);

    this.bullets.push({
      mesh,
      pos: startPos,
      vel: velDir.multiplyScalar(spec.bulletSpeed),
      gravity: spec.gravity,
      damage: 0, // Cosmetic tracer only; shooter's client validates hit or Host handles zombie hits
      life: 1.5,
      remoteOnly: true,
    });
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
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    this.raycaster.near = 3.2;
    this.raycaster.far = 140;

    const hitables = [
      ...zombieMeshes,
      ...pirateMeshes,
      ...remotePlayerMeshes.filter(isVisibleInHierarchy),
      ...worldMeshes.filter(isVisibleInHierarchy),
    ];
    const hits = hitables.length > 0 ? this.raycaster.intersectObjects(hitables, false) : [];
    const aimPoint =
      hits.length > 0
        ? hits[0].point.clone()
        : this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 120);

    this.raycaster.near = 0;

    const startPos = muzzleWorldPos ? muzzleWorldPos.clone() : this.raycaster.ray.origin.clone();
    const velDir = aimPoint.sub(startPos).normalize();
    velDir.x += (Math.random() - 0.5) * spread;
    velDir.y += (Math.random() - 0.5) * spread;
    velDir.z += (Math.random() - 0.5) * spread;
    velDir.normalize();

    const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
    if (spec.shellScale) {
      mesh.scale.setScalar(spec.shellScale);
    }
    mesh.position.copy(startPos);
    mesh.lookAt(startPos.clone().add(velDir));
    this.scene.add(mesh);

    this.bullets.push({
      mesh,
      pos: startPos,
      vel: velDir.clone().multiplyScalar(spec.bulletSpeed),
      gravity: spec.gravity,
      damage: spec.damage,
      life: 1.8,
      weaponId: spec.id,
    });

    return {
      weaponId: spec.id,
      startX: startPos.x,
      startY: startPos.y,
      startZ: startPos.z,
      dirX: velDir.x,
      dirY: velDir.y,
      dirZ: velDir.z,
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
      const prevPos = b.pos.clone();

      b.vel.y -= b.gravity * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;

      const step = b.pos.clone().sub(prevPos);
      const stepLen = step.length();

      let hit = false;
      if (stepLen > 0.0001 && hitables.length > 0) {
        this.raycaster.set(prevPos, step.normalize());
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
                prevPos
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
                if (res.killed) this.sound?.playZombieDeath();
                else this.sound?.playZombieHit();
              }
            } else if (zombie) {
              const res = zombie.takeDamage(
                b.damage,
                Boolean(hitObj.object.userData.isHead),
                prevPos
              );
              if (res) {
                latestHit = {
                  ...res,
                  type: 'zombie',
                  zombieNetId: zombie.netId || null,
                  damage: b.damage,
                  fromX: prevPos.x,
                  fromZ: prevPos.z,
                  x: zombie.mesh.position.x,
                  y: zombie.mesh.position.y,
                  z: zombie.mesh.position.z,
                };
                this.sound?.playClick(res.isHead ? 1320 : 980, 0.045);
                if (res.killed) this.sound?.playZombieDeath();
                else this.sound?.playZombieHit();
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
            }
          }
          hit = true;
        }
      }

      if (!hit && b.pos.y <= -1.2) {
        this.spawnSparks(new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z));
        hit = true;
      }

      if (hit || b.life <= 0) {
        this.scene.remove(b.mesh);
        this.bullets.splice(i, 1);
      } else {
        b.mesh.position.copy(b.pos);
        b.mesh.lookAt(b.pos.clone().add(b.vel));
      }
    }

    return { hitResult: latestHit, fenceHits };
  }

  spawnSparks(point, colorHex = 0xfb923c) {
    for (let i = 0; i < 4; i += 1) {
      const mat =
        colorHex === 0xfb923c
          ? this.sparkMat
          : new THREE.MeshBasicMaterial({ color: colorHex });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          Math.random() * 4 + 1,
          (Math.random() - 0.5) * 6
        ),
        life: 0.22,
      });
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
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }
  }
}
