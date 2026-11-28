import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { AssetLoader } from './AssetLoader.js';
import { Engine } from './Engine.js';
import { InputManager } from './InputManager.js';
import { SoundManager } from './SoundManager.js';
import { WeaponSystem } from './WeaponSystem.js';
import { Inventory } from '../entities/Inventory.js';
import { Player } from '../entities/Player.js';
import { SandCollector } from '../entities/SandCollector.js';
import { SELL_VALUES } from '../entities/ShopCatalog.js';
import { Tank } from '../entities/Tank.js';
import { FarmEquipment, Tractor } from '../entities/Tractor.js';
import { Vehicle } from '../entities/Vehicle.js';
import { ZombieManager } from '../entities/Zombie.js';
import { FarmSystem } from '../world/FarmSystem.js';
import { PARKING_SPOT, TANK_PARKING_SPOT, WATER_POOL_SPOT, World } from '../world/World.js';
import { HUD } from '../ui/HUD.js';

/**
 * Coordinates game loop, zombie horde waves, resource gathering, guns, defensive fences,
 * tractor farming with N-key tool toggle, deployable Sand Collectors, store UI, and Admin panel.
 */
export class Game {
  constructor(canvas) {
    this.engine = new Engine(canvas);
    this.paused = false;
    this.inventoryOpen = false;
    this.shopOpen = false;
    this.adminOpen = false;
    this.drivingMode = null; // null | 'vehicle' | 'tank' | 'tractor'
    this.input = new InputManager(canvas, {
      canLockPointer: () =>
        !this.paused && !this.inventoryOpen && !this.shopOpen && !this.adminOpen && !this.player?.dead,
    });
    this.assets = new AssetLoader();
    this.sound = new SoundManager();
    this.inventory = new Inventory();
    this.weapons = new WeaponSystem(this.engine.scene, this.sound);
    this.farm = new FarmSystem(this.engine.scene);
    this.zombies = null;
    this.world = null;
    this.player = null;
    this.vehicle = null;
    this.tank = null;
    this.tractor = null;
    this.equipments = [];
    this.sandCollectors = [];

    this.tuning = { ...GAME_SETTINGS.tuning };
    this.reducedMotion = GAME_SETTINGS.accessibility.reducedMotion;
    this.coins = 150;
    this.toolCooldown = 0;
    this.placeCooldown = 0;
    this.toolWarnTimer = 0;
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

    this.placePreview = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 1.3, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: true, transparent: true, opacity: 0.75 })
    );
    this.placePreview.visible = false;
    this.engine.scene.add(this.placePreview);

    this.hud = new HUD({
      onTogglePause: () => this.togglePause(),
      onToggleInventory: () => this.toggleInventory(),
      onToggleShop: () => this.toggleShop(),
      onToggleAdmin: () => this.toggleAdmin(),
      onPurchaseItem: (item) => this.purchaseShopItem(item),
      onSellResource: (id) => this.sellResource(id),
      onSellAll: () => this.sellAllResources(),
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
      onAdminChange: (next) => this._applyTuning(next),
      onTriggerWave: () => {
        if (!this.zombies) return;
        this.zombies.triggerWaveNow();
        this.hud.setWaveStatus(this.zombies.getSessionStatus());
        this.hud.showBanner('🧟 Zombie Horde Wave Started (2:00)!', 3000);
      },
      onEndWave: () => {
        if (!this.zombies) return;
        this.zombies.endWaveNow();
        this.hud.setWaveStatus(this.zombies.getSessionStatus());
        this.hud.showBanner('☀️ Zombie Wave ended — calm period resumed.', 2200);
      },
      onGiveCoins: () => {
        this.coins += 500;
        this.hud.setCoins(this.coins);
        if (this.shopOpen) {
          this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
        }
        this.hud.showBanner('+🪙 500 Coins added via Admin Panel!', 1600);
      },
      onResetTuning: () => {
        this._applyTuning({ ...GAME_SETTINGS.tuning });
        this.hud.syncAdminLabels(this.tuning);
        this.hud.showBanner('Tuning values reset to defaults.', 1500);
      },
    });

    this._onResize = () => this.engine.resize();
    this._loop = this._loop.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  async start() {
    await this.assets.loadAll();
    this.hud.setStoreAssets(this.assets);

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

    this.tractor = new Tractor(this.assets.clone('tractor'));
    this.tractor.mesh.position.y = this.world.getFloorY(
      this.tractor.mesh.position.x,
      this.tractor.mesh.position.z
    );
    this.tractor.setOwned(false); // Player must buy Tractor separately from Store
    this.engine.scene.add(this.tractor.mesh);

    this.equipments = [
      new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, Math.PI * 0.5, this.assets.clone('tractorPlow')),
      new FarmEquipment('seeder', 'Seed Drill', -3.5, 10.2, Math.PI * 0.5, this.assets.clone('tractorSeeder')),
      new FarmEquipment('pump', 'Water Sprayer', -3.5, 12.9, Math.PI * 0.5, this.assets.clone('tractorPump')),
    ];
    for (const eq of this.equipments) {
      eq.mesh.position.y = this.world.getFloorY(eq.x, eq.z);
      eq.setOwned(false); // Player must buy each farming implement separately from Store
      this.engine.scene.add(eq.mesh);
    }

    this._applyTuning(this.tuning);
    this.hud.syncAdminLabels(this.tuning);
    this.hud.setKills(0);
    this.hud.setWaveStatus(this.zombies.getSessionStatus());
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);
    this.hud.showBanner(
      'Start with 🪙 150! Visit Store (W) for Tools, Tractor, Fences & Sand Collector! Calm island before Zombie waves.',
      5000
    );

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _applyTuning(next) {
    this.tuning = { ...this.tuning, ...next };
    this.farm?.setGrowthDuration(this.tuning.wheatGrowthSeconds);
    this.tractor?.setMaxSpeed(this.tuning.tractorSpeed);
    this.vehicle?.setMaxSpeed(this.tuning.buggySpeed);
    this.tank?.setMaxSpeed(this.tuning.tankSpeed);
    this.zombies?.setWaveSettings({
      minDelayMin: this.tuning.zombieMinDelayMin,
      maxDelayMin: this.tuning.zombieMaxDelayMin,
      waveSeconds: this.tuning.zombieWaveSeconds,
    });
  }

  togglePause() {
    if (this.adminOpen) {
      this.toggleAdmin();
      return;
    }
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

  toggleAdmin() {
    if (this.paused || this.inventoryOpen || this.shopOpen) return;
    this.adminOpen = !this.adminOpen;
    if (this.adminOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setAdminOpen(this.adminOpen, this.tuning);
  }

  toggleInventory() {
    if (this.paused || this.shopOpen || this.adminOpen) return;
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
    if (this.paused || this.inventoryOpen || this.adminOpen) return;
    if (!this.shopOpen && (!this.world || !this.world.isNearStore(this.player.mesh.position))) {
      this.hud.showBanner('Walk up to the Supply Store counter (West) to shop!', 1800);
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

  _findNearSandCollector(pos) {
    for (const sc of this.sandCollectors) {
      if (sc.isNear(pos)) return sc;
    }
    return null;
  }

  _handleInteractG() {
    const collector = this._findNearSandCollector(this.player.mesh.position);
    if (collector) {
      if (collector.completed) {
        const leftover = this.inventory.addItem('sandcollector', 1);
        if (leftover > 0) {
          this.hud.showBanner('Inventory full! Free a slot to pick up Sand Collector.', 2000);
          return;
        }
        this.engine.scene.remove(collector.mesh);
        this.sandCollectors = this.sandCollectors.filter((c) => c !== collector);
        this.sound.playPickup(false);
        this.hud.renderInventory(this.inventory);
        this.hud.showBanner(
          '🏗️ Picked up Sand Collector! Place it at a new ocean shore & feed Wood to expand again.',
          2600
        );
        return;
      }

      if (collector.fuel >= collector.maxFuel) {
        this.hud.showBanner(
          `🔥 Fuel Full (${Math.round(collector.fuel)}%) — Dredging sand: ${Math.round(collector.sandProgress)}%`,
          1600
        );
        return;
      }

      const woodCount = this.inventory.getItemCount('wood');
      if (woodCount <= 0) {
        this.hud.showBanner(
          '🪵 Sand Collector needs Wood fuel! Chop trees with Axe and bring 🪵 Wood.',
          2200
        );
        return;
      }

      const used = collector.addFuel(1);
      if (used > 0) {
        this.inventory.consumeItem('wood', used);
        this.sound.playChopWood();
        this.hud.renderInventory(this.inventory);
        this.hud.setResources(this.inventory);
        this.hud.showBanner(
          `🪵 Added Wood fuel! Fuel: ${Math.round(collector.fuel)}% · Sand: ${Math.round(collector.sandProgress)}%`,
          1800
        );
      }
      return;
    }
    this.toggleShop();
  }

  _getOwnership() {
    const equipmentsOwned = {};
    for (const eq of this.equipments) {
      equipmentsOwned[eq.type] = Boolean(eq.owned);
    }
    return {
      tractorOwned: Boolean(this.tractor?.owned),
      vehicleOwned: Boolean(this.vehicle?.owned),
      tankOwned: Boolean(this.tank?.owned),
      equipmentsOwned,
    };
  }

  purchaseShopItem(item) {
    if (this.coins < item.price) return;

    if (item.type === 'tractor') {
      if (this.tractor.owned) return;
      this.coins -= item.price;
      this.tractor.spawnAt(-7.5, 8.5, Math.PI * 0.5);
      this.tractor.mesh.position.y = this.world.getFloorY(-7.5, 8.5);
      this.tractor.setOwned(true);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this.hud.showBanner('🚜 Vintage Tractor delivered to the Farm Bay! Press V near it to drive.', 3000);
      return;
    }

    if (item.type === 'equipment') {
      const eq = this.equipments.find((e) => e.type === item.equipmentType);
      if (!eq || eq.owned) return;
      this.coins -= item.price;
      eq.reset(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      eq.setOwned(true);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this.hud.showBanner(`${item.icon} ${item.name} placed in Farm Bay! Hitch with T, toggle work with N.`, 3000);
      return;
    }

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

  sellAllResources() {
    let totalEarned = 0;
    for (const [id, unitPrice] of Object.entries(SELL_VALUES)) {
      const count = this.inventory.getItemCount(id);
      if (count > 0) {
        this.inventory.consumeItem(id, count);
        totalEarned += count * unitPrice;
      }
    }
    if (totalEarned <= 0) return;
    this.coins += totalEarned;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this.hud.showBanner(`Sold all resources for +🪙 ${totalEarned}!`, 2000);
  }

  _toggleVehicleDrive() {
    const getMaxR = (x, z, m) => this.world.getWalkBoundaryAt(x, z, m);
    if (this.drivingMode === 'vehicle') {
      this.drivingMode = null;
      const exitPos = this.vehicle.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.vehicle.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Off-Road Buggy', 1300);
      return;
    }
    if (this.drivingMode === 'tank') {
      this.drivingMode = null;
      const exitPos = this.tank.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.tank.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Armored Tank', 1300);
      return;
    }
    if (this.drivingMode === 'tractor') {
      this.drivingMode = null;
      this.tractor.toolActive = false;
      const exitPos = this.tractor.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.tractor.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.setFarmHUD(null);
      this.hud.showBanner('Exited Vintage Tractor', 1300);
      return;
    }

    const pos = this.player.mesh.position;
    if (this.tractor?.isNear(pos)) {
      this.drivingMode = 'tractor';
      this.player.mesh.visible = false;
      this.moveYaw = this.tractor.yaw;
      this.hud.showBanner('Driving Tractor — T to Attach Tool · N to Start/Stop Tool · Shift Creep', 2800);
    } else if (this.tank?.isNear(pos)) {
      this.drivingMode = 'tank';
      this.player.mesh.visible = false;
      this.moveYaw = this.tank.yaw;
      this.hud.showBanner('Commanding Armored Tank — W/S Drive · A/D Turn · LMB Fire 120mm · V Exit', 2800);
    } else if (this.vehicle?.isNear(pos)) {
      this.drivingMode = 'vehicle';
      this.player.mesh.visible = false;
      this.moveYaw = this.vehicle.yaw;
      this.hud.showBanner('Driving Buggy — W/S Drive · A/D Steer · Space Brake · V Exit', 2400);
    }
  }

  _toggleTractorAttachment() {
    if (this.drivingMode !== 'tractor') return;

    if (this.tractor.attachedEquipment) {
      const detached = this.tractor.detach(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      this.sound.playClick(480, 0.06);
      this.hud.showBanner(`Detached ${detached.name}`, 1400);
      return;
    }

    const nearEq = this._findNearEquipment();
    if (nearEq) {
      this.tractor.attach(nearEq);
      this.sound.playClick(740, 0.06);
      this.hud.showBanner(`Attached ${nearEq.name}! Press N when ready to START working.`, 2400);
    }
  }

  _toggleTractorTool() {
    if (this.drivingMode !== 'tractor') return;
    if (!this.tractor.attachedEquipment) {
      this.hud.showBanner('Attach a Tractor Plow, Seed Drill, or Water Sprayer first (T)!', 1800);
      return;
    }
    const active = this.tractor.toggleToolActive();
    this.sound.playClick(active ? 840 : 420, 0.06);
    this.hud.showBanner(
      active
        ? `▶️ ${this.tractor.attachedEquipment.name} STARTED! Drive over land/plots.`
        : `⏸️ ${this.tractor.attachedEquipment.name} STOPPED (Press N to resume).`,
      1600
    );
  }

  _refillTractorTool() {
    if (this.drivingMode !== 'tractor' || !this.tractor.attachedEquipment) return;
    const eq = this.tractor.attachedEquipment;
    if (eq.maxSupply <= 0) {
      this.hud.showBanner(`${eq.name} does not need refilling.`, 1400);
      return;
    }
    if (eq.supply >= eq.maxSupply) {
      this.hud.showBanner(`${eq.name} is already full (${eq.supply}/${eq.maxSupply})!`, 1400);
      return;
    }

    if (eq.type === 'seeder') {
      if (this.inventory.getItemCount('wheatseed') > 0) {
        this.inventory.consumeItem('wheatseed', 1);
      } else if (this.inventory.getItemCount('crop') > 0) {
        this.inventory.consumeItem('crop', 1);
      } else {
        this.hud.showBanner('Need 🌰 Wheat Seed Bag (buy at Store) or 🌾 Wheat to refill Seed Drill!', 2400);
        return;
      }
      eq.refillSupply();
      this.sound.playPickup(false);
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.showBanner(`🌰 Seed Drill refilled (${eq.supply}/${eq.maxSupply} Seeds)!`, 1800);
      return;
    }

    if (eq.type === 'pump') {
      const tPos = this.tractor.mesh.position;
      const poolDist = Math.hypot(tPos.x - WATER_POOL_SPOT.x, tPos.z - WATER_POOL_SPOT.z);
      const coastR = this.world.getCoastRadiusAt(Math.atan2(tPos.z, tPos.x));
      const nearOcean = Math.hypot(tPos.x, tPos.z) >= coastR - 3.6;
      if (poolDist > 7.5 && !nearOcean) {
        this.hud.showBanner('Drive near the East Oasis Pool or Ocean beach & press R to refill Water!', 2400);
        return;
      }
      eq.refillSupply();
      this.sound.playPickup(false);
      this.hud.showBanner(`💧 Water Sprayer refilled (${eq.supply}/${eq.maxSupply} Water)!`, 1800);
    }
  }

  _findNearEquipment() {
    const tPos = this.tractor.mesh.position;
    for (const eq of this.equipments) {
      if (eq.isNear(tPos, 4.0)) return eq;
    }
    return null;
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
      this.hud.setResources(this.inventory);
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
    this.hud.setFarmHUD(null);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.showBanner('Respawned on the island!', 2000);
  }

  reset() {
    if (!this.world || !this.player) return;
    this.coins = 150;
    this.drivingMode = null;
    this.toolCooldown = 0;
    this.placeCooldown = 0;
    this.placePreview.visible = false;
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
    this.tractor?.detach(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
    this.tractor?.spawnAt(-7.5, 8.5, Math.PI * 0.5);
    this.tractor?.setOwned(false);
    this.farm.reset();
    this.inventory.reset();
    this.weapons.reset();
    this.zombies?.reset();
    this.world.reset();
    for (const eq of this.equipments) {
      eq.reset(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      eq.setOwned(false);
    }
    for (const sc of this.sandCollectors) {
      this.engine.scene.remove(sc.mesh);
    }
    this.sandCollectors = [];
    this.hud.setKills(0);
    this.hud.setWaveStatus(this.zombies.getSessionStatus());
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this.hud.setInteractPrompt('');
    this.hud.setFarmHUD(null);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);
    this.hud.setFreeLook(false);
    this.hud.setDead(false);
    this.hud.setUnderwater(false);
    this.hud.hideBanner();
    if (this.adminOpen) this.toggleAdmin();
    if (this.shopOpen) this.toggleShop();
    if (this.inventoryOpen) this.toggleInventory();
    if (this.paused) this.togglePause();
  }

  _loop(now) {
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.input.isPausePressed()) {
      this.togglePause();
    } else if (this.input.isAdminPressed()) {
      this.toggleAdmin();
    } else if (this.input.isShopPressed() && !this.drivingMode && !this.player?.dead) {
      this._handleInteractG();
    } else if (this.input.isInventoryPressed()) {
      this.toggleInventory();
    }

    const digit = this.input.getHotbarDigitPressed();
    if (digit !== null && !this.drivingMode) {
      this.inventory.selectSlot(digit);
      this.hud.renderInventory(this.inventory);
      this._syncEquippedItem();
    }

    if (this.input.isUseItemPressed() && !this.paused && !this.shopOpen && !this.adminOpen && !this.drivingMode) {
      this.useSelectedItem();
    }

    if (!this.paused && !this.inventoryOpen && !this.shopOpen && !this.adminOpen && !this.player?.dead) {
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
    this.hud.setCompass(this.moveYaw + this.freeYawOffset);

    if (this.input.isVehicleInteractPressed()) {
      this._toggleVehicleDrive();
    }
    if (this.input.isAttachPressed()) {
      this._toggleTractorAttachment();
    }
    if (this.input.isToolTogglePressed()) {
      this._toggleTractorTool();
    }
    if (this.drivingMode === 'tractor' && this.input.isReloadPressed()) {
      this._refillTractorTool();
    }

    const weaponId = this._getEquippedWeaponId();
    const toolId = this._getEquippedToolId();
    const placeableId = this._getEquippedPlaceableId();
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
      this.sound.updateEngineSound(true, this.vehicle.speed / this.vehicle.maxForwardSpeed, 'vehicle');
      this._checkVehicleZombieImpact(this.vehicle.mesh.position, this.vehicle.speed, 45);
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
      this.sound.updateEngineSound(true, this.tank.speed / this.tank.maxForwardSpeed, 'tank');
      this._checkVehicleZombieImpact(this.tank.mesh.position, this.tank.speed, 100);
    } else if (this.drivingMode === 'tractor') {
      this.tractor.update(
        dt,
        this.input,
        this.world.obstacles,
        (x, z) => this.world.getFloorY(x, z),
        (x, z, m) => this.world.getWalkBoundaryAt(x, z, m)
      );
      this.player.mesh.position.copy(this.tractor.mesh.position);
      this.player.setEquippedWeapon(null);
      this.sound.updateEngineSound(true, this.tractor.speed / this.tractor.maxRoadSpeed, 'tractor');
      this._checkVehicleZombieImpact(this.tractor.mesh.position, this.tractor.speed, 35, 2.2);

      // Only farm when tool is explicitly started with N key and has Seeds/Water!
      if (this.toolWarnTimer > 0) this.toolWarnTimer = Math.max(0, this.toolWarnTimer - dt);
      const eq = this.tractor.attachedEquipment;
      if (eq && this.tractor.toolActive && Math.abs(this.tractor.speed) > 0.25) {
        if (!eq.hasSupply()) {
          if (this.toolWarnTimer <= 0) {
            this.toolWarnTimer = 3.2;
            this.hud.showBanner(
              eq.type === 'seeder'
                ? '⚠️ Seed Drill EMPTY! Press R with Wheat Seeds to refill.'
                : '⚠️ Water Sprayer EMPTY! Drive near Oasis Pool/Ocean & press R.',
              2400
            );
          }
        } else {
          const workPos = this.tractor.getWorkWorldPosition();
          const stageChanged = this.farm.applyEquipment(
            eq.type,
            workPos.x,
            workPos.z,
            this.world,
            this.tractor.yaw
          );
          if (stageChanged) {
            eq.consumeSupply(1);
            if (stageChanged === 'tilled') this.sound.playChopWood();
            else if (stageChanged === 'seeded') this.sound.playClick(680, 0.04);
            else if (stageChanged === 'watered') this.sound.playPickup(false);

            if (eq.maxSupply > 0 && eq.supply === 0) {
              this.hud.showBanner(
                `⚠️ ${eq.name} is now EMPTY! Press R to refill.`,
                2400
              );
            }
          }
        }
      }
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
      this.drivingMode = null;
      this.sound.updateEngineSound(false);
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

    // Building / Machine placement (Wooden Fence & Sand Collector)
    if (this.placeCooldown > 0) this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    this._updatePlaceables(placeableId, freeLook);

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

    // Zombie Horde Session update & attack (attacks player both on foot and inside vehicles!)
    const zombieReach =
      this.drivingMode === 'tank'
        ? 2.65
        : this.drivingMode === 'tractor'
          ? 2.15
          : this.drivingMode === 'vehicle'
            ? 2.05
            : 1.65;
    const zResult = this.zombies.update(
      dt,
      this.player.mesh.position,
      this.engine.camera.position,
      this.world,
      this.reducedMotion,
      zombieReach
    );
    if (zResult.waveStarted) {
      this.hud.showBanner('🧟 ZOMBIE HORDE WAVE STARTED (2:00)! Guard your land & fences!', 3600);
    } else if (zResult.waveEnded) {
      this.hud.showBanner('☀️ Zombie Wave ended! Calm time until the next wave.', 2800);
    }
    if (zResult.fuseStarted) this.sound.playFuseHiss();
    if (zResult.arrowFired) this.sound.playArrowShoot();
    if (zResult.arrowHit) this.sound.playArrowHit();
    if (zResult.fenceHit) this.sound.playChopWood();
    if (zResult.fenceDestroyed) {
      this.hud.showBanner('⚠️ Zombies broke down one of your Wooden Fences!', 2200);
    }
    if (zResult.blastTriggered) {
      this.sound.playExplosion();
      if (!zResult.playerDamage) {
        this.hud.showBanner('💥 Blast Zombie exploded nearby!', 1400);
      }
    }
    this.hud.setWaveStatus(this.zombies.getSessionStatus());

    if (zResult.playerDamage > 0 && this.player.takeDamage(zResult.playerDamage)) {
      this.sound.playPlayerHurt();
      if (this.player.dead) {
        this.drivingMode = null;
        this.tractor.toolActive = false;
        this.sound.updateEngineSound(false);
        this.input.exitPointerLock();
        this.hud.setCrosshair({ visible: false });
        this._syncVitals();
        this.hud.setDead(true, 'You were eliminated by Zombies.');
        return;
      }
      const hitSrc = zResult.blastTriggered
        ? 'Blast Zombie Explosion!'
        : zResult.arrowHit
          ? 'Zombie Arrow Hit!'
          : this.drivingMode
            ? 'Zombie attacked your vehicle!'
            : 'Zombie Attack!';
      this.hud.showBanner(`-${zResult.playerDamage} HP (${hitSrc})`, 1300);
    }

    // Farm crop growth & harvest
    const farmResult = this.farm.update(
      dt,
      this.drivingMode ? null : this.player.mesh.position,
      this.reducedMotion
    );
    if (farmResult.newlyRipe > 0) {
      this.hud.showBanner('🌾 Farm crops are ripe! Walk over them to harvest.', 2200);
    }
    if (farmResult.harvested > 0) {
      this.inventory.addItem('crop', farmResult.harvested);
      this.sound.playHarvestCrop();
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.showBanner(`Harvested 🌾 Wheat x${farmResult.harvested} (Sell at Store for 🪙 35 each!)`, 2000);
    }

    // Update all placed Sand Collectors; auto-expand 1 tile & alert player upon completion
    for (const sc of this.sandCollectors) {
      const scRes = sc.update(dt, this.reducedMotion);
      if (scRes?.justFinished) {
        const expansion = sc.triggerExpand();
        if (expansion) {
          this.world.expandIsland(expansion);
          for (const other of this.sandCollectors) {
            other.placeOnShore(this.world);
          }
          this.sound.playShopBuy();
          this.hud.showBanner(
            '🔔 ALERT: Sand Collector completed 1-tile island expansion! Pick it up (G) & relocate to expand another shore!',
            6000
          );
        }
      }
    }

    this.hud.setCrosshair({
      visible: Boolean(weaponId) && !freeLook,
      spreadRatio: weaponResult.spreadRatio,
      adsActive,
    });
    this._syncEquippedItem();

    // Dynamic Farm / Sand Machine HUD card
    const nearCollector = this._findNearSandCollector(this.player.mesh.position);
    if (this.drivingMode === 'tractor') {
      const fStats = this.farm.getStats();
      const gearLabel = this.tractor.getGearLabel(this.input);
      const eq = this.tractor.attachedEquipment;
      let toolState = 'No Hitch (T)';
      if (eq) {
        const supplyStr = eq.maxSupply > 0 ? ` · ${eq.supply}/${eq.maxSupply}` : '';
        toolState = this.tractor.toolActive
          ? `${eq.name}: ON (N)${supplyStr}`
          : `${eq.name}: OFF (N)${supplyStr}`;
      }
      this.hud.setFarmHUD({
        title: `🚜 Vintage Tractor (${gearLabel})`,
        badge: toolState,
        sub: `Plots: ${fStats.total} · Growing: ${fStats.growing} · Ripe: ${fStats.ripe}`,
      });
    } else if (nearCollector) {
      const pct = Math.round(nearCollector.sandProgress);
      const fuelPct = Math.round(nearCollector.fuel);
      this.hud.setFarmHUD({
        title: '🏗️ Sand Collector',
        badge: nearCollector.completed ? '1-Tile Done ✅' : `Fuel: ${fuelPct}% 🔥`,
        sub: nearCollector.completed
          ? 'Completed! Press G to Pick Up & Reposition elsewhere.'
          : fuelPct <= 0
            ? `Needs Wood Fuel (${pct}% Sand) — Press G to feed 🪵 Wood!`
            : `Dredging Ocean Sand: ${pct}% · Press G to add Wood`,
      });
    } else {
      this.hud.setFarmHUD(null);
    }

    // Context prompts
    if (this.drivingMode === 'tractor') {
      const nearEq = !this.tractor.attachedEquipment ? this._findNearEquipment() : null;
      if (nearEq) {
        this.hud.setInteractPrompt(`🚜 Press T to Attach ${nearEq.name}`);
      } else {
        const kmh = Math.round(Math.abs(this.tractor.speed) * 3.6);
        const gear = this.tractor.getGearLabel(this.input);
        const eq = this.tractor.attachedEquipment;
        const supplyHint =
          eq && eq.maxSupply > 0
            ? eq.supply <= 0
              ? ' [EMPTY · R Refill]'
              : ` [${eq.supply}/${eq.maxSupply} · R Refill]`
            : '';
        const hitchLabel = eq
          ? `${eq.name}${supplyHint} [${this.tractor.toolActive ? 'ON' : 'OFF'}] · N Start/Stop · T Detach`
          : 'Drive near Plow/Seeder/Pump · T Attach';
        this.hud.setInteractPrompt(`🚜 ${kmh} km/h (${gear}) · ${hitchLabel} · V Exit`);
      }
    } else if (this.drivingMode === 'tank') {
      const kmh = Math.round(Math.abs(this.tank.speed) * 3.6);
      this.hud.setInteractPrompt(
        `🛡️ Tank (${kmh} km/h) · W/S Drive · A/D Turn · LMB 120mm Cannon · V Exit`
      );
    } else if (this.drivingMode === 'vehicle') {
      const kmh = Math.round(Math.abs(this.vehicle.speed) * 3.6);
      this.hud.setInteractPrompt(`🚙 Buggy (${kmh} km/h) · W/S Drive · A/D Steer · Space Brake · V Exit`);
    } else if (placeableId === 'fence') {
      this.hud.setInteractPrompt('🪵 Wooden Fence · Left Click Place Barrier · Right Click Reclaim');
    } else if (placeableId === 'sapling') {
      this.hud.setInteractPrompt('🌲 Pine Sapling · Left Click Plant on Grass to Regrow Tree');
    } else if (placeableId === 'decostone') {
      this.hud.setInteractPrompt('🪨 Decorative Stone · Left Click Place Boulder · Right Click Reclaim');
    } else if (placeableId === 'sandcollector') {
      this.hud.setInteractPrompt('🏗️ Sand Collector · Walk near Ocean Beach & Left Click to Deploy');
    } else if (nearCollector) {
      this.hud.setInteractPrompt(
        nearCollector.completed
          ? '✅ Work Complete! Press G to Pick Up & Move Sand Collector to New Shore'
          : nearCollector.fuel <= 0
            ? `🪵 Fuel Empty (${Math.round(nearCollector.sandProgress)}% Sand) — Press G to Feed Wood!`
            : `🏗️ Sand ${Math.round(nearCollector.sandProgress)}% · Fuel ${Math.round(nearCollector.fuel)}% — Press G to Add Wood`
      );
    } else if (this.world.isNearStore(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🏪 Press G to Open Supply Store');
    } else if (this.tractor?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🚜 Press V to Drive Vintage Tractor');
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
      this.reducedMotion,
      this.engine.camera.position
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

  _updatePlaceables(placeableId, freeLook) {
    if (!placeableId || this.drivingMode) {
      this.placePreview.visible = false;
      return;
    }

    const pos = this.player.mesh.position;
    const tx = pos.x - Math.sin(this.moveYaw) * 2.6;
    const tz = pos.z - Math.cos(this.moveYaw) * 2.6;

    if (placeableId === 'fence') {
      const valid = this.world.canPlaceFenceAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(1, 1, 1);
      this.placePreview.position.set(tx, floorY + 0.65, tz);
      this.placePreview.rotation.set(0, this.moveYaw, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.placeCooldown <= 0) {
        if (this.input.isFiring()) {
          this.placeCooldown = 0.28;
          if (valid && this.world.placeFence(tx, tz, this.moveYaw)) {
            this.inventory.consumeItem('fence', 1);
            this.sound.playChopWood();
            this.hud.renderInventory(this.inventory);
            this._syncEquippedItem();
            this.hud.showBanner('🪵 Wooden Fence placed to block Zombies!', 1400);
          } else {
            this.hud.showBanner('Cannot place Fence here (stay on island land).', 1300);
          }
        } else if (this.input.isAiming()) {
          this.placeCooldown = 0.28;
          if (this.world.removeNearestFence(pos, 4.5)) {
            this.inventory.addItem('fence', 1);
            this.sound.playClick(520, 0.05);
            this.hud.renderInventory(this.inventory);
            this.hud.showBanner('Reclaimed 🪵 Wooden Fence into inventory.', 1400);
          }
        }
      }
      return;
    }

    if (placeableId === 'sandcollector') {
      const angle = Math.atan2(tz, tx);
      const coastR = this.world.getCoastRadiusAt(angle);
      const radDist = Math.hypot(tx, tz);
      const valid = Math.abs(radDist - coastR) <= 4.8;
      const sx = Math.cos(angle) * (coastR + 0.35);
      const sz = Math.sin(angle) * (coastR + 0.35);
      const shoreY = Math.max(-0.15, this.world.getFloorY(sx, sz));

      this.placePreview.visible = true;
      this.placePreview.scale.set(0.85, 1.15, 7.2);
      this.placePreview.position.set(sx, shoreY + 0.75, sz);
      this.placePreview.rotation.set(0, Math.atan2(-Math.cos(angle), -Math.sin(angle)), 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.input.isFiring() && this.placeCooldown <= 0) {
        this.placeCooldown = 0.35;
        if (!valid) {
          this.hud.showBanner('Walk near the Ocean shore/beach to deploy the Sand Collector!', 1800);
          return;
        }
        const collector = new SandCollector(angle, this.assets.clone('sandCollector'));
        collector.placeOnShore(this.world);
        this.engine.scene.add(collector.mesh);
        this.sandCollectors.push(collector);
        this.inventory.consumeItem('sandcollector', 1);
        this.sound.playShopBuy();
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
        this.hud.showBanner('🏗️ Sand Collector deployed at ocean! Press G with 🪵 Wood to fuel it.', 3000);
      }
      return;
    }

    if (placeableId === 'sapling') {
      const valid = this.world.canPlacePropAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(0.45, 0.75, 2.8);
      this.placePreview.position.set(tx, floorY + 0.5, tz);
      this.placePreview.rotation.set(0, 0, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.input.isFiring() && this.placeCooldown <= 0) {
        this.placeCooldown = 0.28;
        if (valid && this.world.plantSapling(tx, tz)) {
          this.inventory.consumeItem('sapling', 1);
          this.sound.playPickup(false);
          this.hud.renderInventory(this.inventory);
          this._syncEquippedItem();
          this.hud.showBanner('🌲 Pine Sapling planted! It will grow into a full tree.', 1800);
        } else {
          this.hud.showBanner('Cannot plant Sapling here (stay on island grass).', 1400);
        }
      }
      return;
    }

    if (placeableId === 'decostone') {
      const valid = this.world.canPlacePropAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(0.65, 0.85, 4.2);
      this.placePreview.position.set(tx, floorY + 0.55, tz);
      this.placePreview.rotation.set(0, this.moveYaw, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.placeCooldown <= 0) {
        if (this.input.isFiring()) {
          this.placeCooldown = 0.28;
          if (valid && this.world.placeDecoStone(tx, tz)) {
            this.inventory.consumeItem('decostone', 1);
            this.sound.playMineStone(false);
            this.hud.renderInventory(this.inventory);
            this._syncEquippedItem();
            this.hud.showBanner('🪨 Decorative Stone placed!', 1400);
          } else {
            this.hud.showBanner('Cannot place Decorative Stone here.', 1300);
          }
        } else if (this.input.isAiming()) {
          this.placeCooldown = 0.28;
          if (this.world.removeNearestDecoStone(pos, 4.5)) {
            this.inventory.addItem('decostone', 1);
            this.sound.playClick(520, 0.05);
            this.hud.renderInventory(this.inventory);
            this.hud.showBanner('Reclaimed 🪨 Decorative Stone into inventory.', 1400);
          }
        }
      }
    }
  }

  _checkVehicleZombieImpact(vehPos, speed, dmg, minSpeed = 3.8) {
    if (Math.abs(speed) < minSpeed) return;
    for (const z of this.zombies.zombies) {
      if (z.dead) continue;
      const dx = z.mesh.position.x - vehPos.x;
      const dz = z.mesh.position.z - vehPos.z;
      if (dx * dx + dz * dz <= 2.3 * 2.3) {
        const res = z.takeDamage(dmg, false, vehPos);
        if (res?.killed) {
          this.sound.playZombieDeath();
          this._onZombieKilled(z.mesh.position.x, z.mesh.position.z, false);
        } else if (res) {
          this.sound.playZombieHit();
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
        if (res.saplingCount > 0) {
          this.world.spawnDrop('sapling', res.saplingCount, res.x + 0.45, res.z - 0.35);
          this.hud.showBanner(`Harvested ${res.dropId} + ${res.saplingCount} Sapling(s)!`, 1800);
        } else {
          this.hud.showBanner(`Harvested ${res.dropId}! Pick up the drop.`, 1400);
        }
      }
      return;
    }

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
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.weaponId || null;
  }

  _getEquippedToolId() {
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.toolId || null;
  }

  _getEquippedPlaceableId() {
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.placeable || null;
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
        : this.drivingMode === 'tractor'
          ? this.tractor.mesh.position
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
        : this.drivingMode === 'tractor' || this.drivingMode === 'vehicle'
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
    window.removeEventListener('resize', this._onResize);
    this.input.dispose();
    this.engine.dispose();
  }
}
