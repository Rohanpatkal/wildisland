import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { AssetLoader } from './AssetLoader.js';
import { Engine } from './Engine.js';
import { InputManager } from './InputManager.js';
import { SoundManager } from './SoundManager.js';
import { WeaponSystem } from './WeaponSystem.js';
import { Inventory } from '../entities/Inventory.js';
import { Player } from '../entities/Player.js';
import { SELL_VALUES } from '../entities/ShopCatalog.js';
import { Tank } from '../entities/Tank.js';
import { Vehicle } from '../entities/Vehicle.js';
import { ZombieManager } from '../entities/Zombie.js';
import { PARKING_SPOT, TANK_PARKING_SPOT, World } from '../world/World.js';
import { HUD } from '../ui/HUD.js';

/**
 * Coordinates asset loading, game loop, zombies, gathering, weapons, shop, vehicles, and UI.
 */
export class Game {
  constructor(canvas) {
    this.engine = new Engine(canvas);
    this.paused = false;
    this.inventoryOpen = false;
    this.shopOpen = false;
    this.drivingMode = null; // null | 'vehicle' | 'tank'
    this.input = new InputManager(canvas, {
      canLockPointer: () =>
        !this.paused && !this.inventoryOpen && !this.shopOpen && !this.player?.dead,
    });
    this.assets = new AssetLoader();
    this.sound = new SoundManager();
    this.inventory = new Inventory();
    this.weapons = new WeaponSystem(this.engine.scene, this.sound);
    this.zombies = null;
    this.world = null;
    this.player = null;
    this.vehicle = null;
    this.tank = null;

    this.reducedMotion = GAME_SETTINGS.accessibility.reducedMotion;
    this.coins = 150;
    this.toolCooldown = 0;
    this.moveYaw = 0;
    this.freeYawOffset = 0;
    this.freePitchOffset = 0;
    this.cameraPitch = GAME_SETTINGS.camera.defaultPitch;
    this.cameraDistance = GAME_SETTINGS.camera.distance;
    this.cameraPivot = new THREE.Vector3(0, 0, 0);
    this.currentFov = 60;
    this.elapsed = 0;
    this.lastTime = 0;
    this.rafId = null;

    this.hud = new HUD({
      onTogglePause: () => this.togglePause(),
      onToggleInventory: () => this.toggleInventory(),
      onToggleShop: () => this.toggleShop(),
      onPurchaseItem: (item) => this.purchaseShopItem(item),
      onSellResource: (id) => this.sellResource(id),
      onToggleMute: () => {
        this.sound.setMuted(!this.sound.muted);
        return this.sound.muted;
      },
      onRespawn: () => this.respawnPlayer(),
      onReset: () => this.reset(),
      onSelectHotbarSlot: (index) => {
        this.inventory.selectSlot(index);
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
      },
      onSwapInventorySlots: (from, to) => {
        this.inventory.swapSlots(from, to);
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
      },
      onUseSelectedItem: () => this.useSelectedItem(),
      onToggleReducedMotion: (enabled) => {
        this.reducedMotion = enabled;
      },
      onToggleHighContrast: () => {},
    });

    this._onResize = () => this.engine.resize();
    this._loop = this._loop.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  async start() {
    await this.assets.loadAll();

    this.world = new World(this.engine.scene, this.assets);
    this.zombies = new ZombieManager(this.engine.scene, this.assets);

    const { model, animations } = this.assets.createInstance('player');
    this.player = new Player(model, animations);
    this.player.attachWeaponModels({
      rifle: this.assets.clone('rifle'),
      pistol: this.assets.clone('pistol'),
      axe: this.assets.clone('axe'),
      pickaxe: this.assets.clone('pickaxe'),
    });
    this.engine.scene.add(this.player.mesh);

    this.vehicle = new Vehicle(this.assets.clone('vehicle'));
    this.engine.scene.add(this.vehicle.mesh);

    this.tank = new Tank(this.assets.clone('tank'));
    this.engine.scene.add(this.tank.mesh);

    this.hud.setKills(0);
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);
    this.hud.showBanner('You start with 🪙 150! Visit the Supply Store (west) to buy tools & weapons.', 4000);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  togglePause() {
    if (this.shopOpen) {
      this.toggleShop();
      return;
    }
    if (this.inventoryOpen) {
      this.toggleInventory();
      return;
    }
    this.paused = !this.paused;
    if (this.paused) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setPaused(this.paused);
  }

  toggleInventory() {
    if (this.paused || this.shopOpen) return;
    this.inventoryOpen = !this.inventoryOpen;
    if (this.inventoryOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.renderInventory(this.inventory);
    this.hud.setInventoryOpen(this.inventoryOpen);
  }

  toggleShop() {
    if (this.paused || this.inventoryOpen) return;
    if (!this.shopOpen && (!this.world || !this.world.isNearStore(this.player.mesh.position))) {
      this.hud.showBanner('Walk up to the Supply Store counter to shop!', 1800);
      return;
    }
    this.shopOpen = !this.shopOpen;
    if (this.shopOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setShopOpen(this.shopOpen, this.coins, this._getOwnership(), this.inventory);
  }

  _getOwnership() {
    return {
      vehicleOwned: Boolean(this.vehicle?.owned),
      tankOwned: Boolean(this.tank?.owned),
    };
  }

  purchaseShopItem(item) {
    if (this.coins < item.price) return;

    if (item.type === 'vehicle') {
      if (this.vehicle.owned) return;
      this.coins -= item.price;
      this.vehicle.spawnInParking(PARKING_SPOT.x, PARKING_SPOT.z, PARKING_SPOT.yaw);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this.hud.showBanner('Off-Road Buggy parked in the Buggy Bay! Press V near it to drive.', 3000);
      return;
    }

    if (item.type === 'tank') {
      if (this.tank.owned) return;
      this.coins -= item.price;
      this.tank.spawnInParking(TANK_PARKING_SPOT.x, TANK_PARKING_SPOT.z, TANK_PARKING_SPOT.yaw);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this.hud.showBanner('Armored Tank deployed to the Tank Bay! Press V near it to drive & fire!', 3000);
      return;
    }

    const leftover = this.inventory.addItem(item.id, item.amount);
    if (leftover === item.amount) {
      this.hud.showBanner('Inventory full! Free a slot first.', 2000);
      return;
    }

    this.coins -= item.price;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this._syncEquippedItem();
    this.hud.showBanner(`Purchased ${item.name} x${item.amount - leftover}!`, 1800);
  }

  sellResource(id) {
    const unitPrice = SELL_VALUES[id];
    const count = this.inventory.getItemCount(id);
    if (!unitPrice || count <= 0) return;

    this.inventory.consumeItem(id, count);
    const earned = count * unitPrice;
    this.coins += earned;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this.hud.showBanner(`Sold ${count} ${id} for +🪙 ${earned}!`, 1800);
  }

  _toggleVehicleDrive() {
    if (this.drivingMode === 'vehicle') {
      this.drivingMode = null;
      this.player.mesh.position.copy(this.vehicle.getExitPosition());
      this.player.mesh.visible = true;
      this.vehicle.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Off-Road Buggy', 1300);
      return;
    }
    if (this.drivingMode === 'tank') {
      this.drivingMode = null;
      this.player.mesh.position.copy(this.tank.getExitPosition());
      this.player.mesh.visible = true;
      this.tank.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Armored Tank', 1300);
      return;
    }

    if (this.tank?.isNear(this.player.mesh.position)) {
      this.drivingMode = 'tank';
      this.player.mesh.visible = false;
      this.moveYaw = this.tank.yaw;
      this.hud.showBanner('Commanding Armored Tank — W/S Drive · A/D Turn · LMB Fire 120mm · V Exit', 2800);
    } else if (this.vehicle?.isNear(this.player.mesh.position)) {
      this.drivingMode = 'vehicle';
      this.player.mesh.visible = false;
      this.moveYaw = this.vehicle.yaw;
      this.hud.showBanner('Driving Buggy — W/S Drive · A/D Steer · Space Brake · V Exit', 2400);
    }
  }

  useSelectedItem() {
    if (!this.player) return;
    const result = this.inventory.useSelected(this.player);
    if (result.message) {
      this.hud.showBanner(result.message, 2200);
    }
    if (result.used) {
      this.sound.playPickup(false);
      this.player.playCelebrate();
      this._syncVitals();
      this.hud.renderInventory(this.inventory);
    }
  }

  _syncVitals() {
    this.hud.setVitals(
      this.player.health,
      this.player.maxHealth,
      this.player.energy,
      this.player.maxEnergy,
      this.player.getBoostState().tier
    );
    this.hud.setOxygen(this.player.oxygen, this.player.maxOxygen, this.player.underwater);
  }

  respawnPlayer() {
    if (!this.player) return;
    this.drivingMode = null;
    this.sound.updateEngineSound(false);
    this.player.reset();
    this.player.energy = 0;
    this.player.mesh.visible = true;
    this.cameraPivot.set(0, 0, 0);
    this.hud.setDead(false);
    this.hud.setUnderwater(false);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.showBanner('Respawned on the island!', 2000);
  }

  reset() {
    if (!this.world || !this.player) return;
    this.coins = 150;
    this.drivingMode = null;
    this.toolCooldown = 0;
    this.moveYaw = 0;
    this.freeYawOffset = 0;
    this.freePitchOffset = 0;
    this.cameraPitch = GAME_SETTINGS.camera.defaultPitch;
    this.cameraDistance = GAME_SETTINGS.camera.distance;
    this.cameraPivot.set(0, 0, 0);
    this.currentFov = 60;
    this.sound.updateEngineSound(false);
    this.player.reset();
    this.player.mesh.visible = true;
    this.vehicle?.reset();
    this.tank?.reset();
    this.inventory.reset();
    this.weapons.reset();
    this.zombies?.reset();
    this.world.reset();
    this.hud.setKills(0);
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this.hud.setInteractPrompt('');
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);
    this.hud.setFreeLook(false);
    this.hud.setDead(false);
    this.hud.setUnderwater(false);
    this.hud.hideBanner();
    if (this.shopOpen) this.toggleShop();
    if (this.inventoryOpen) this.toggleInventory();
    if (this.paused) this.togglePause();
  }

  _loop(now) {
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.input.isPausePressed()) {
      this.togglePause();
    } else if (this.input.isShopPressed() && !this.drivingMode) {
      this.toggleShop();
    } else if (this.input.isInventoryPressed()) {
      this.toggleInventory();
    }

    const digit = this.input.getHotbarDigitPressed();
    if (digit !== null && !this.drivingMode) {
      this.inventory.selectSlot(digit);
      this.hud.renderInventory(this.inventory);
      this._syncEquippedItem();
    }

    if (this.input.isUseItemPressed() && !this.paused && !this.shopOpen && !this.drivingMode) {
      this.useSelectedItem();
    }

    if (!this.paused && !this.inventoryOpen && !this.shopOpen && !this.player?.dead) {
      this.elapsed += dt;
      this._update(dt);
    } else {
      this.input.consumeLookDelta();
      this.input.consumeZoomDelta();
      this.hud.setCrosshair({ visible: false });
      this.sound.updateEngineSound(false);
    }

    this.engine.render();
    this.input.endFrame();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const cam = GAME_SETTINGS.camera;
    const { x: mouseX, y: mouseY } = this.input.consumeLookDelta();
    const zoomDelta = this.input.consumeZoomDelta();
    const turn = this.input.getCameraTurn();
    const freeLook = this.input.isFreeLookActive();

    const yawDelta = -mouseX * cam.mouseSensitivity + turn * cam.rotateSpeed * dt;
    const pitchDelta = mouseY * cam.mouseSensitivity;
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + zoomDelta * 0.01,
      cam.minDistance,
      cam.maxDistance
    );

    if (freeLook) {
      this.freeYawOffset += yawDelta;
      this.freePitchOffset =
        THREE.MathUtils.clamp(
          this.cameraPitch + this.freePitchOffset + pitchDelta,
          cam.minPitch,
          cam.maxPitch
        ) - this.cameraPitch;
    } else {
      this.moveYaw += yawDelta;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + pitchDelta,
        cam.minPitch,
        cam.maxPitch
      );
      if (this.reducedMotion || Math.abs(this.freeYawOffset) < 0.002) {
        this.freeYawOffset = 0;
      } else {
        this.freeYawOffset *= Math.exp(-cam.freeLookReturnSpeed * dt);
      }
      if (this.reducedMotion || Math.abs(this.freePitchOffset) < 0.002) {
        this.freePitchOffset = 0;
      } else {
        this.freePitchOffset *= Math.exp(-cam.freeLookReturnSpeed * dt);
      }
    }

    this.hud.setFreeLook(freeLook);

    if (this.input.isVehicleInteractPressed()) {
      this._toggleVehicleDrive();
    }

    const weaponId = this._getEquippedWeaponId();
    const toolId = this._getEquippedToolId();
    const adsActive = Boolean(weaponId) && !freeLook && this.input.isAiming();
    const firing = Boolean(weaponId) && !freeLook && this.input.isFiring();

    if (weaponId && weaponId !== 'tank' && this.input.isFireModePressed()) {
      const mode = this.weapons.toggleFireMode(weaponId);
      if (mode) this.hud.showBanner(`Fire mode: ${mode}`, 1200);
    }

    if (weaponId && weaponId !== 'tank' && this.input.isReloadPressed()) {
      this.weapons.startReload(weaponId, this.inventory);
    }

    const { forward, right } = this.input.getMoveAxes();
    const isMoving = forward !== 0 || right !== 0;

    if (this.drivingMode === 'vehicle') {
      this.vehicle.update(
        dt,
        this.input,
        this.world.obstacles,
        (x, z) => this.world.getFloorY(x, z),
        (x, z, m) => this.world.getWalkBoundaryAt(x, z, m)
      );
      this.player.mesh.position.copy(this.vehicle.mesh.position);
      this.player.setEquippedWeapon(null);
      this.sound.updateEngineSound(true, this.vehicle.speed / 20, 'vehicle');
    } else if (this.drivingMode === 'tank') {
      this.tank.update(
        dt,
        this.input,
        this.moveYaw,
        this.world.obstacles,
        (x, z) => this.world.getFloorY(x, z),
        (x, z, m) => this.world.getWalkBoundaryAt(x, z, m)
      );
      this.player.mesh.position.copy(this.tank.mesh.position);
      this.player.setEquippedWeapon(null);
      this.sound.updateEngineSound(true, this.tank.speed / 13, 'tank');
    } else {
      this.sound.updateEngineSound(false);
      this.player.update(
        dt,
        this.input,
        this.moveYaw,
        this.world.obstacles,
        this.reducedMotion,
        adsActive || firing,
        (x, z) => this.world.getFloorY(x, z),
        () => this.world.getSwimBoundary()
      );
      this.player.setAimPitch(weaponId || toolId ? -this.cameraPitch * 0.5 : 0);
    }

    if (this.player.dead) {
      this.input.exitPointerLock();
      this.hud.setCrosshair({ visible: false });
      this._syncVitals();
      this.hud.setDead(true, 'You ran out of oxygen in deep water.');
      return;
    }

    // Tool harvesting (Axe on trees, Pickaxe on stone/gold, or melee vs Zombie)
    if (this.toolCooldown > 0) this.toolCooldown = Math.max(0, this.toolCooldown - dt);
    if (toolId && !freeLook && this.input.isFiring() && this.toolCooldown <= 0) {
      this.toolCooldown = 0.42;
      this.player.triggerToolSwing();
      this._handleToolAction(toolId);
    }

    // Update camera BEFORE firing so crosshair aim ray uses exact current-frame look angle
    this._updateCamera(dt, adsActive, Boolean(weaponId));

    const muzzlePos =
      weaponId === 'tank'
        ? this.tank.getMuzzleWorldPosition()
        : weaponId
          ? this.player.getMuzzleWorldPosition()
          : null;

    const weaponResult = this.weapons.update(dt, {
      weaponId,
      triggerDown: firing,
      adsActive,
      moving: isMoving,
      camera: this.engine.camera,
      muzzleWorldPos: muzzlePos,
      inventory: this.inventory,
      zombieMeshes: this.zombies.getHitMeshes(),
      worldMeshes: this.world.obstacleMeshes,
    });

    this.player.setMuzzleFlash(this.drivingMode ? false : this.weapons.muzzleFlashTimer > 0);

    if (weaponResult.fired) {
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch - weaponResult.recoilPitch,
        cam.minPitch,
        cam.maxPitch
      );
      this.moveYaw += weaponResult.recoilYaw;
    }

    if (weaponResult.reloadCompleted) {
      this.hud.renderInventory(this.inventory);
    }

    if (weaponResult.hitResult) {
      this.hud.flashHitMarker(weaponResult.hitResult.isHead);
      if (weaponResult.hitResult.killed) {
        this._onZombieKilled(weaponResult.hitResult.x, weaponResult.hitResult.z, weaponResult.hitResult.isHead);
      }
    }

    // Zombies update & attack player
    const zombieDmg = this.zombies.update(
      dt,
      this.player.mesh.position,
      this.engine.camera.position,
      this.world,
      this.reducedMotion
    );
    if (zombieDmg > 0 && !this.drivingMode && this.player.takeDamage(zombieDmg)) {
      this.sound.playPlayerHurt();
      if (this.player.dead) {
        this.input.exitPointerLock();
        this.hud.setCrosshair({ visible: false });
        this._syncVitals();
        this.hud.setDead(true, 'You were eliminated by Zombies.');
        return;
      }
      this.hud.showBanner(`-${zombieDmg} HP (Zombie Attack!)`, 1200);
    }

    this.hud.setCrosshair({
      visible: Boolean(weaponId) && !freeLook,
      spreadRatio: weaponResult.spreadRatio,
      adsActive,
    });
    this._syncEquippedItem();

    // Context prompts
    if (this.drivingMode === 'tank') {
      const kmh = Math.round(Math.abs(this.tank.speed) * 3.6);
      this.hud.setInteractPrompt(
        `🛡️ Tank (${kmh} km/h) · W/S Drive · A/D Turn · LMB 120mm Cannon · V Exit`
      );
    } else if (this.drivingMode === 'vehicle') {
      const kmh = Math.round(Math.abs(this.vehicle.speed) * 3.6);
      this.hud.setInteractPrompt(`🚙 Buggy (${kmh} km/h) · W/S Drive · A/D Steer · Space Brake · V Exit`);
    } else if (this.world.isNearStore(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🏪 Press G to Open Supply Store');
    } else if (this.tank?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🛡️ Press V to Command Armored Tank');
    } else if (this.vehicle?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🚙 Press V to Drive Off-Road Buggy');
    } else if (this.world.isInWater(this.player.mesh.position)) {
      this.player.heal(2.5 * dt, this.player.maxHealth);
      this.hud.setInteractPrompt('💧 Oasis Water Pool (+2.5 HP/s cooling)');
    } else if (this.player.underwater) {
      this.hud.setInteractPrompt(
        this.player.oxygen <= 0
          ? '⚠️ OUT OF OXYGEN — Swim up (Space) or return to shore!'
          : '🌊 Underwater — Hold Space to swim up for Oxygen'
      );
    } else {
      this.hud.setInteractPrompt('');
    }

    this._syncVitals();

    const collectedDrops = this.world.update(
      dt,
      this.elapsed,
      this.player.mesh.position,
      this.reducedMotion
    );
    if (collectedDrops.length > 0) {
      for (const drop of collectedDrops) {
        if (drop.id === 'coin') {
          this.coins += drop.count;
          this.sound.playPickup(true);
          this.hud.setCoins(this.coins);
          this.hud.showBanner(`+🪙 ${drop.count} Coins`, 1200);
        } else {
          this.inventory.addItem(drop.id, drop.count);
          this.sound.playPickup(drop.id === 'gold');
          this.hud.renderInventory(this.inventory);
          this.hud.setResources(this.inventory);
          this.hud.showBanner(`+${drop.count} ${drop.id.toUpperCase()}`, 1200);
        }
      }
    }
  }

  _handleToolAction(toolId) {
    const pos = this.player.mesh.position;
    const node = this.world.findHarvestableNear(pos, toolId, 3.3);
    if (node) {
      if (node.type === 'tree') {
        this.sound.playChopWood();
        this.weapons.spawnSparks(new THREE.Vector3(node.x, node.y + 1.0, node.z), 0x8b5a2b);
      } else {
        this.sound.playMineStone(node.type === 'gold');
        this.weapons.spawnSparks(
          new THREE.Vector3(node.x, node.y + 0.6, node.z),
          node.type === 'gold' ? 0xfacc15 : 0x94a3b8
        );
      }

      const res = node.hit(25);
      if (res?.destroyed) {
        this.world.spawnDrop(res.dropId, res.dropCount, res.x, res.z);
        this.hud.showBanner(`Harvested ${res.dropId}! Pick up the drop.`, 1400);
      }
      return;
    }

    // Melee hit nearest zombie in range
    for (const z of this.zombies.zombies) {
      if (z.dead) continue;
      const dx = z.mesh.position.x - pos.x;
      const dz = z.mesh.position.z - pos.z;
      if (dx * dx + dz * dz <= 2.5 * 2.5) {
        const res = z.takeDamage(30, false, pos);
        if (res) {
          this.hud.flashHitMarker(false);
          if (res.killed) {
            this.sound.playZombieDeath();
            this._onZombieKilled(z.mesh.position.x, z.mesh.position.z, false);
          } else {
            this.sound.playZombieHit();
          }
        }
        break;
      }
    }
  }

  _onZombieKilled(x, z, isHead) {
    this.zombies.kills += 1;
    this.hud.setKills(this.zombies.kills);
    this.world.spawnDrop('coin', isHead ? 30 : 20, x, z);
    if (Math.random() < 0.35) {
      this.world.spawnDrop('gold', 1, x + 0.5, z + 0.5);
    }
  }

  _getEquippedWeaponId() {
    if (this.drivingMode === 'tank') return 'tank';
    if (this.drivingMode === 'vehicle') return null;
    return this.inventory.getSelectedItem()?.meta?.weaponId || null;
  }

  _getEquippedToolId() {
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.toolId || null;
  }

  _syncEquippedItem() {
    const weaponId = this._getEquippedWeaponId();
    const toolId = this._getEquippedToolId();
    if (this.player) {
      this.player.setEquippedWeapon(this.drivingMode ? null : weaponId || toolId);
    }
    if (!weaponId) {
      this.hud.setWeaponHUD(null);
      return;
    }

    const spec = this.weapons.getWeaponSpec(weaponId);
    const state = this.weapons.getWeaponState(weaponId);
    const reloading = this.weapons.reloadingWeaponId === weaponId;
    const reloadProgress = reloading
      ? 1 - Math.max(0, this.weapons.reloadTimer) / spec.reloadTime
      : 0;

    this.hud.setWeaponHUD({
      name: spec.name,
      mode: state.mode,
      canToggleMode: spec.modes.length > 1,
      mag: spec.infiniteAmmo ? '∞' : state.mag,
      magSize: spec.magSize,
      reserve: spec.infiniteAmmo ? '∞' : this.inventory.getItemCount(spec.ammoId),
      ammoLabel: spec.ammoLabel,
      reloading,
      reloadProgress,
    });
  }

  _updateCamera(dt, adsActive = false, hasWeapon = false) {
    const { targetHeight, followSmoothness, minPitch, maxPitch } = GAME_SETTINGS.camera;
    const followTarget =
      this.drivingMode === 'tank'
        ? this.tank.mesh.position
        : this.drivingMode === 'vehicle'
          ? this.vehicle.mesh.position
          : this.player.mesh.position;
    const viewYaw = this.moveYaw + this.freeYawOffset;
    const viewPitch = THREE.MathUtils.clamp(
      this.cameraPitch + this.freePitchOffset,
      minPitch,
      maxPitch
    );

    const targetFov = adsActive ? 42 : 60;
    const fovAlpha = this.reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, fovAlpha);
    if (Math.abs(this.engine.camera.fov - this.currentFov) > 0.05) {
      this.engine.camera.fov = this.currentFov;
      this.engine.camera.updateProjectionMatrix();
    }

    if (this.reducedMotion) {
      this.cameraPivot.copy(followTarget);
    } else {
      const alpha = 1 - Math.exp(-followSmoothness * dt);
      this.cameraPivot.lerp(followTarget, alpha);
    }

    const activeDist =
      this.drivingMode === 'tank'
        ? Math.max(this.cameraDistance, 10.5)
        : this.drivingMode === 'vehicle'
          ? Math.max(this.cameraDistance, 8.5)
          : adsActive
            ? Math.min(this.cameraDistance, 3.2)
            : this.cameraDistance;
    const shoulderOffset = !this.drivingMode && hasWeapon ? (adsActive ? 0.62 : 0.45) : 0;
    const rightX = Math.cos(viewYaw) * shoulderOffset;
    const rightZ = -Math.sin(viewYaw) * shoulderOffset;

    const focusPoint = new THREE.Vector3(
      this.cameraPivot.x + rightX,
      this.cameraPivot.y + (this.drivingMode ? 2.1 : adsActive ? 1.52 : targetHeight),
      this.cameraPivot.z + rightZ
    );

    const horizontalDist = Math.cos(viewPitch) * activeDist;
    const verticalOffset = Math.sin(viewPitch) * activeDist;

    const camOffset = new THREE.Vector3(
      Math.sin(viewYaw) * horizontalDist,
      verticalOffset,
      Math.cos(viewYaw) * horizontalDist
    );

    const camPos = focusPoint.clone().add(camOffset);

    const terrainFloor = this.world ? this.world.getFloorY(camPos.x, camPos.z) : 0;
    const minGroundY = terrainFloor + 0.35;
    if (camPos.y < minGroundY && camOffset.y < -0.001) {
      const scale = Math.max(0.2, (focusPoint.y - minGroundY) / -camOffset.y);
      camPos.copy(focusPoint).addScaledVector(camOffset, scale);
    }

    this.engine.camera.position.copy(camPos);
    this.engine.camera.lookAt(focusPoint);
    this.engine.camera.updateMatrixWorld();

    const camUnderwater = camPos.y < GAME_SETTINGS.world.oceanLevel || Boolean(this.player?.underwater);
    this.hud.setUnderwater(camUnderwater);
  }

  dispose() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.sound.updateEngineSound(false);
    window.removeEventListener('resize', this._onResize);
    this.input.dispose();
    this.engine.dispose();
  }
}
