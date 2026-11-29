import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const OUT_DIR = path.resolve('promo/frames');
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
];

const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  throw new Error('Could not find Chrome, Edge, or Brave executable.');
}

const TRAILER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>WildLand Trailer Capture</title>
  <style>
    html, body { margin: 0; padding: 0; width: 1280px; height: 720px; overflow: hidden; background: #000; }
    canvas { display: block; width: 1280px; height: 720px; }
  </style>
</head>
<body>
  <canvas id="c" width="1280" height="720"></canvas>
  <script>
    window.__report = (msg) => fetch('/__log', { method: 'POST', body: String(msg) }).catch(() => {});
    window.addEventListener('error', (e) => window.__report('ERR: ' + (e.error?.stack || e.message || e.error)));
    window.addEventListener('unhandledrejection', (e) => window.__report('REJ: ' + (e.reason?.stack || e.reason)));
    window.__report('HTML loaded cleanly');
  </script>
  <script type="module">
    window.__report('Booting trailer ES module...');
    import * as THREE from 'three';
    import { AssetLoader } from '/src/core/AssetLoader.js';
    import { Engine } from '/src/core/Engine.js';
    import { WeaponSystem } from '/src/core/WeaponSystem.js';
    import { Player } from '/src/entities/Player.js';
    import { SandCollector } from '/src/entities/SandCollector.js';
    import { Tank } from '/src/entities/Tank.js';
    import { FarmEquipment, Tractor } from '/src/entities/Tractor.js';
    import { Vehicle } from '/src/entities/Vehicle.js';
    import { Zombie, ZombieManager } from '/src/entities/Zombie.js';
    import { RemotePlayer } from '/src/multiplayer/RemotePlayer.js';
    import { FarmSystem } from '/src/world/FarmSystem.js';
    import { World } from '/src/world/World.js';

    const FPS = 30;
    const DT = 1 / FPS;
    const TOTAL_FRAMES = 900; // exact 30.0s trailer

    const canvas = document.getElementById('c');
    const engine = new Engine(canvas);
    engine.renderer.setSize(1280, 720, false);
    engine.renderer.setPixelRatio(1);
    engine.camera.aspect = 1280 / 720;
    engine.camera.fov = 56;
    engine.camera.updateProjectionMatrix();

    const assets = new AssetLoader();
    await assets.loadAll();
    window.__report('All 3D assets loaded! Rendering 900 frames...');

    const world = new World(engine.scene, assets);
    const farm = new FarmSystem(engine.scene);
    const weapons = new WeaponSystem(engine.scene, null);
    const zombies = new ZombieManager(engine.scene, assets);

    const { model: pMod, animations: pAnim } = assets.createInstance('player');
    const player = new Player(pMod, pAnim);
    player.attachWeaponModels({
      rifle: assets.clone('rifle'),
      pistol: assets.clone('pistol'),
      axe: assets.clone('axe'),
      pickaxe: assets.clone('pickaxe'),
    });
    engine.scene.add(player.mesh);

    const tractor = new Tractor(assets.clone('tractor'));
    tractor.setOwned(true);
    engine.scene.add(tractor.mesh);

    const plow = new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, Math.PI * 0.5, assets.clone('tractorPlow'));
    plow.setOwned(true);
    engine.scene.add(plow.mesh);

    const tank = new Tank(assets.clone('tank'));
    tank.spawnInParking(-12, 6, -0.4);
    engine.scene.add(tank.mesh);

    const buggy = new Vehicle(assets.clone('vehicle'));
    buggy.spawnInParking(2, -11, 1.3);
    engine.scene.add(buggy.mesh);

    const collector = new SandCollector(0.45, assets.clone('sandCollector'));
    collector.fuel = 85;
    collector.sandProgress = 65;
    collector.placeOnShore(world);
    engine.scene.add(collector.mesh);

    // Pre-plant a lush golden farm grid in open east field
    const presetPlots = [];
    for (let gx = 4.5; gx <= 12.0; gx += 1.5) {
      for (let gz = -2.5; gz <= 4.5; gz += 1.5) {
        presetPlots.push({ gx, gz, stage: 'ripe', growth: 1.0, alignEW: false });
      }
    }
    farm.importPlots(presetPlots, world);

    // Perimeter defensive Wooden Fences for Horde Scene (clear open north lane)
    const fenceCoords = [
      [-4.8, -10.0, 0.25], [-2.4, -10.5, 0.1], [0, -10.7, 0], [2.4, -10.5, -0.1], [4.8, -10.0, -0.25],
    ];
    for (const [fx, fz, fyaw] of fenceCoords) {
      world.placeFence(fx, fz, fyaw);
    }

    // Remote Multiplayer Squad (shown in Scene 5 & 6)
    const squad = [];
    const squadSpecs = [
      { peerId: 'p2', name: 'Alex', color: '#f472b6', isHost: false, x: -2.6, z: 3.4, eq: 'rifle' },
      { peerId: 'p3', name: 'Maya', color: '#4ade80', isHost: false, x: 2.8, z: 3.8, eq: 'rifle' },
      { peerId: 'p4', name: 'Vikram', color: '#fbbf24', isHost: false, x: 0.4, z: 5.5, eq: 'axe' },
    ];
    for (const sp of squadSpecs) {
      const { model, animations } = assets.createInstance('player');
      const rp = new RemotePlayer(engine.scene, sp, model, animations, {
        rifle: assets.clone('rifle'),
        pistol: assets.clone('pistol'),
        axe: assets.clone('axe'),
        pickaxe: assets.clone('pickaxe'),
      });
      rp.applyNetworkState({ x: sp.x, y: world.getFloorY(sp.x, sp.z), z: sp.z, yaw: 0.2, equippedId: sp.eq });
      rp.mesh.visible = false;
      squad.push({ ...sp, rp });
    }

    // Spawn Horde Zombies helper
    const dummyInput = {
      getMoveAxes: () => ({ forward: 0, right: 0 }),
      isSprinting: () => false,
      isJumpPressed: () => false,
      isCelebratePressed: () => false,
      isDown: () => false,
    };

    function clearHorde() {
      for (const z of zombies.zombies) engine.scene.remove(z.mesh);
      zombies.zombies = [];
    }

    function spawnShowcaseHorde(targets) {
      clearHorde();
      const types = ['normal', 'blast', 'arrow', 'normal', 'blast', 'normal'];
      for (let i = 0; i < targets.length; i++) {
        const [zx, zz] = targets[i];
        const { model, animations } = assets.createInstance('zombie');
        const fy = world.getFloorY(zx, zz);
        const z = new Zombie(zx, zz, model, animations, fy, types[i % types.length], i + 1);
        zombies.scene.add(z.mesh);
        zombies.zombies.push(z);
      }
    }

    let elapsed = 0;
    let sceneExpanded = false;
    let hordeSpawnedScene3 = false;
    let tankZombiesSpawned = false;
    let squadZombiesSpawned = false;
    let lastTankShot = -1;

    function lookCam(cx, cy, cz, tx, ty, tz) {
      engine.camera.position.set(cx, cy, cz);
      engine.camera.lookAt(tx, ty, tz);
      engine.camera.updateMatrixWorld();
    }

    for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
      const t = frame * DT;
      elapsed += DT;

      let clockMin = 480;
      let storm = 0;

      // SCENE 1 (0.0s - 4.2s): Golden-hour Island Drone Flyover & Player Cheer
      if (t < 4.2) {
        const p = t / 4.2;
        clockMin = 425 + p * 25;
        player.mesh.visible = true;
        player.mesh.position.set(0, world.getFloorY(0, 2), 2);
        player.mesh.rotation.y = Math.PI * 0.08;
        player.setEquippedWeapon('axe');
        if (Math.floor(t * 2) % 2 === 0) player.playCelebrate();
        player._updateAnimation(DT, false, false, 1, false);

        const ang = -0.6 + p * 1.45;
        const rad = 28 - p * 14;
        const h = 11.5 - p * 6.8;
        lookCam(Math.sin(ang) * rad, h, Math.cos(ang) * rad + 2, 0, 1.4, 1.5);
      }
      // SCENE 2 (4.2s - 9.8s): Tractor Plowing + Sand Collector Island Expansion
      else if (t < 9.8) {
        const localT = t - 4.2;
        clockMin = 560;
        player.mesh.visible = false;

        if (localT < 3.4) {
          const tp = localT / 3.4;
          if (!tractor.attachedEquipment) tractor.attach(plow);
          tractor.toolActive = true;
          const tx = -2.0 + tp * 10.5;
          const tz = 1.6 + Math.sin(tp * 2.0) * 0.9;
          tractor.yaw = -Math.PI * 0.5 - Math.cos(tp * 2.0) * 0.12;
          tractor.speed = 4.2;
          tractor.mesh.position.set(tx, world.getFloorY(tx, tz), tz);
          tractor.mesh.rotation.set(0, tractor.yaw, 0);
          tractor._syncEquipmentTransform?.();
          farm.applyEquipment('plow', tx - 1.5, tz, world, tractor.yaw);
          if (frame % 3 === 0) {
            const ex = tractor.getExhaustWorldPosition();
            farm.spawnExhaustSmoke(ex.x, ex.y, ex.z);
          }
          // Clear open-road tracking angle with zero trees obstructing
          lookCam(tx - 5.2, 3.3 + tp * 0.4, tz + 4.8, tx + 1.2, 1.1, tz);
        } else {
          // Cut to Sand Collector visibly expanding shoreline into ocean!
          if (!sceneExpanded) {
            sceneExpanded = true;
            world.expandIsland({ angle: collector.angle, boost: 6.5, width: 0.55, level: 1 });
            collector.completed = true;
            collector.sandProgress = 100;
            collector.placeOnShore(world);
          }
          const sp = (localT - 3.4) / 2.2;
          collector.update(DT, false);
          const cp = collector.mesh.position;
          lookCam(cp.x - 6.5 + sp * 2.2, 5.2, cp.z + 6.8, cp.x + 1.0, cp.y + 0.6, cp.z);
        }
      }
      // SCENE 3 (9.8s - 15.8s): Horde Twilight Firefight + M416 Rifle
      else if (t < 15.8) {
        const localT = t - 9.8;
        const p = localT / 6.0;
        clockMin = 1005;
        storm = 0.45;
        player.mesh.visible = true;
        player.setEquippedWeapon('rifle');

        if (!hordeSpawnedScene3) {
          hordeSpawnedScene3 = true;
          spawnShowcaseHorde([
            [-3.5, -13.2], [-0.8, -14.0], [2.2, -12.8], [4.5, -13.8], [-5.2, -14.5], [1.0, -15.5],
          ]);
        }

        const px = -0.8 + Math.sin(p * Math.PI) * 2.4;
        const pz = -5.6;
        player.mesh.position.set(px, world.getFloorY(px, pz), pz);
        player.mesh.rotation.y = Math.sin(p * 3.0) * 0.22;
        player.setAimPitch(0.02);
        player._updateAnimation(DT, true, false, 1, false);

        // Elevated 3/4 side action view showing Hero, Wooden Fences, tracers & Zombies cleanly
        lookCam(px + 5.8 - p * 1.4, 3.8, pz + 2.8, px - 0.5, 1.3, pz - 6.2);

        const shouldFire = frame % 4 === 0 && localT > 0.4;
        player.setMuzzleFlash(shouldFire);
        const res = weapons.update(DT, {
          weaponId: 'rifle',
          triggerDown: shouldFire,
          adsActive: true,
          moving: true,
          camera: engine.camera,
          muzzleWorldPos: player.getMuzzleWorldPosition(),
          inventory: { getItemCount: () => 999, consumeItem: () => 30 },
          zombieMeshes: zombies.getHitMeshes(),
          worldMeshes: [],
        });
        if (res.hitResult?.killed) {
          world.spawnDrop('coin', 30, res.hitResult.x, res.hitResult.z);
        }
        zombies.update(DT, player.mesh.position, engine.camera.position, world, false, 1.65);
      }
      // SCENE 4 (15.8s - 21.0s): Heavy Armored 120mm Tank + Off-Road Buggy
      else if (t < 21.0) {
        const localT = t - 15.8;
        clockMin = 840;
        storm = 0.08;
        player.mesh.visible = false;

        if (localT < 2.7) {
          const tp = localT / 2.7;
          if (!tankZombiesSpawned) {
            tankZombiesSpawned = true;
            spawnShowcaseHorde([[-2.0, -9.0], [1.5, -10.5], [4.2, -9.2]]);
          }
          const tkx = -9.5 + tp * 4.2;
          const tkz = 0.8 - tp * 2.2;
          tank.yaw = -0.95;
          tank.turretWorldYaw = -0.35 + Math.sin(tp * 4) * 0.2;
          tank.mesh.position.set(tkx, world.getFloorY(tkx, tkz), tkz);
          tank.mesh.rotation.y = tank.yaw;
          if (tank.turret) tank.turret.rotation.y = tank.turretWorldYaw - tank.yaw;

          if (localT > 0.7 && Math.floor(localT * 0.9) !== lastTankShot) {
            lastTankShot = Math.floor(localT * 0.9);
            const muz = tank.getMuzzleWorldPosition();
            weapons.spawnRemoteBullet({
              startX: muz.x, startY: muz.y, startZ: muz.z,
              dirX: 0.48, dirY: -0.04, dirZ: -0.87, weaponId: 'tank',
            });
            weapons.spawnSparks(new THREE.Vector3(muz.x + 3.5, muz.y - 0.3, muz.z - 6.5), 0xf97316);
          }
          weapons.update(DT, {
            weaponId: null, triggerDown: false, adsActive: false, moving: false,
            camera: engine.camera, muzzleWorldPos: null, inventory: { getItemCount: () => 99 },
            zombieMeshes: zombies.getHitMeshes(), worldMeshes: [],
          });
          zombies.update(DT, tank.mesh.position, engine.camera.position, world, false, 2.5);
          lookCam(tkx + 6.4, 3.2, tkz + 5.8, tkx + 1.0, 1.3, tkz - 1.8);
        } else {
          // Off-road Buggy fast sprint across farm road!
          const bp = (localT - 2.7) / 2.5;
          const bx = -12.0 + bp * 18.0;
          const bz = 0.6 + Math.sin(bp * 2.0) * 1.4;
          buggy.yaw = -Math.PI * 0.5 - Math.cos(bp * 2.0) * 0.16;
          buggy.mesh.position.set(bx, world.getFloorY(bx, bz), bz);
          buggy.mesh.rotation.set(0, buggy.yaw, 0);
          farm.spawnTireDust(bx - 0.8, buggy.mesh.position.y + 0.1, bz);
          lookCam(bx + 6.2, 2.5, bz + 4.4, bx - 0.6, 1.0, bz);
        }
      }
      // SCENE 5 (21.0s - 26.2s): Multiplayer Co-op & PvP Squad
      else if (t < 26.2) {
        const localT = t - 21.0;
        const p = localT / 5.2;
        clockMin = 620;
        storm = 0.0;

        if (!squadZombiesSpawned) {
          squadZombiesSpawned = true;
          spawnShowcaseHorde([[-3.2, -8.5], [0.5, -9.2], [3.6, -8.2]]);
        }

        player.mesh.visible = true;
        player.setEquippedWeapon('rifle');
        player.mesh.position.set(0, world.getFloorY(0, 1.2 - p * 1.6), 1.2 - p * 1.6);
        player.mesh.rotation.y = 0.12;
        player._updateAnimation(DT, true, true, 1.05, false);

        const togglePvp = localT > 2.5;
        const squadAnchors = [
          [-2.6, 2.0],
          [2.4, 2.2],
          [0.9, 3.2],
        ];
        for (let i = 0; i < squad.length; i++) {
          const sm = squad[i];
          sm.rp.mesh.visible = true;
          sm.rp.setFriendlyFire(togglePvp);
          const rx = squadAnchors[i][0] + Math.sin(p * 2.2 + i) * 0.4;
          const rz = squadAnchors[i][1] - p * 1.6;
          sm.rp.applyNetworkState({
            x: rx,
            y: world.getFloorY(rx, rz),
            z: rz,
            yaw: 0.15 - i * 0.12,
            animState: i === 2 && localT > 3.0 ? 'Celebrate' : 'Run',
            equippedId: sm.eq,
            firing: frame % 5 === i,
            health: 92 - i * 8,
            maxHealth: 100,
          });
          sm.rp.update(DT, false);
        }

        if (frame % 4 === 0) {
          const muz = player.getMuzzleWorldPosition();
          weapons.spawnRemoteBullet({
            startX: muz.x, startY: muz.y, startZ: muz.z,
            dirX: (Math.random() - 0.5) * 0.14, dirY: 0, dirZ: -1, weaponId: 'rifle',
          });
        }
        weapons.update(DT, {
          weaponId: null, triggerDown: false, adsActive: false, moving: false,
          camera: engine.camera, muzzleWorldPos: null, inventory: { getItemCount: () => 99 },
          zombieMeshes: zombies.getHitMeshes(), worldMeshes: [],
        });
        zombies.update(DT, player.mesh.position, engine.camera.position, world, false, 1.65);

        lookCam(-2.6 + p * 5.2, 2.9, 7.6 - p * 1.4, 0.2, 1.35, -0.4);
      }
      // SCENE 6 (26.2s - 30.0s): Sunset Hero Wide Orbit
      else {
        const localT = t - 26.2;
        const p = localT / 3.8;
        clockMin = 1045 + p * 30;
        storm = 0.0;
        clearHorde();
        player.mesh.visible = true;
        player.playCelebrate();
        player._updateAnimation(DT, false, false, 1, false);
        for (const sm of squad) {
          sm.rp.mesh.visible = true;
          sm.rp.applyNetworkState({ animState: 'Celebrate', equippedId: sm.eq });
          sm.rp.update(DT, false);
        }
        const orbitAng = 0.25 + p * 1.15;
        const orbitR = 20 + p * 14;
        lookCam(Math.sin(orbitAng) * orbitR, 7.5 + p * 6.5, Math.cos(orbitAng) * orbitR, 0, 1.6, 0);
      }

      farm.update(DT, null, false);
      world.update(DT, elapsed, new THREE.Vector3(999, 0, 999), false, engine.camera.position);
      const sunDir = engine.setAtmosphere(elapsed, clockMin, storm);
      world.setSunAtmosphere(sunDir, storm);
      engine.render();

      const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      await fetch('/__frame?i=' + String(frame).padStart(4, '0'), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: dataUrl,
      });
    }

    await fetch('/__done', { method: 'POST' });
  </script>
</body>
</html>`;

let savedCount = 0;
let resolveDone;
const donePromise = new Promise((res) => {
  resolveDone = res;
});

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { port: 5299, strictPort: true },
  plugins: [
    {
      name: 'wildland-trailer-capture',
      configureServer(srv) {
        srv.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url || '/', 'http://127.0.0.1:5299');
          if (url.pathname === '/trailer.html') {
            console.log('[REQ] Serving transformed /trailer.html to browser');
            const transformed = await srv.transformIndexHtml(url.pathname, TRAILER_HTML);
            res.setHeader('Content-Type', 'text/html');
            res.end(transformed);
            return;
          }
          if (url.pathname === '/__frame' && req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => { body += chunk; });
            req.on('end', () => {
              const idx = url.searchParams.get('i') || '0000';
              const b64 = body.replace(/^data:image\/jpeg;base64,/, '');
              fs.writeFileSync(path.join(OUT_DIR, `f_${idx}.jpg`), Buffer.from(b64, 'base64'));
              savedCount += 1;
              if (savedCount % 150 === 0 || savedCount === 900) {
                console.log(`Captured ${savedCount}/900 WebGL frames...`);
              }
              res.end('ok');
            });
            return;
          }
          if (url.pathname === '/__log' && req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => { body += chunk; });
            req.on('end', () => {
              console.log('[TRAILER]', body);
              res.end('ok');
            });
            return;
          }
          if (url.pathname === '/__done' && req.method === 'POST') {
            res.end('ok');
            resolveDone();
            return;
          }
          next();
        });
      },
    },
  ],
});

await server.listen();
console.log('Trailer capture server listening on http://127.0.0.1:5299/trailer.html');

const userDataDir = path.resolve('promo/.chrome-profile');
fs.rmSync(userDataDir, { recursive: true, force: true });

const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1280,720',
    'http://127.0.0.1:5299/trailer.html',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);
chrome.stdout.on('data', (d) => console.log('[CHROME-OUT]', d.toString().trim()));
chrome.stderr.on('data', (d) => {
  const s = d.toString().trim();
  if (s && !s.includes('DEPRECATED_ENDPOINT')) console.log('[CHROME-ERR]', s);
});

const timeout = setTimeout(() => {
  console.error('Capture timed out after 240s; saved frames:', savedCount);
  chrome.kill();
  server.close();
  process.exit(1);
}, 240000);

await donePromise;
clearTimeout(timeout);
chrome.kill();
await server.close();
try {
  fs.rmSync(userDataDir, { recursive: true, force: true });
} catch {
  // Ignore Windows Crashpad lock while Chrome exits
}
console.log(`Capture complete: ${savedCount} frames in ${OUT_DIR}`);
