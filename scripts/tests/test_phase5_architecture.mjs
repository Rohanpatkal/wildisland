import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { AssetLoader, AssetManager } from '../../src/core/AssetLoader.js';
import { Engine, SceneManager } from '../../src/core/Engine.js';
import { SaveManager, SaveSystem } from '../../src/core/SaveSystem.js';
import { AudioManager, SoundManager } from '../../src/core/SoundManager.js';
import { defaultDataRegistry } from '../../src/core/DataRegistry.js';
import { SpatialGrid } from '../../src/lib/SpatialGrid.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

// 1. Recursively collect all ESM files under src/ and check imports & cycles
function collectJsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(path.normalize(full));
    }
  }
  return out;
}

const files = collectJsFiles(SRC_DIR);
assert.ok(files.length >= 40, `Expected migrated src tree (>=40 .js files), got ${files.length}`);

const graph = new Map();
const importRe = /(?:import|export)\s+[^'"]*?\sfrom\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const deps = [];
  let match;
  importRe.lastIndex = 0;
  while ((match = importRe.exec(src)) !== null) {
    const spec = match[1] || match[2];
    if (!spec || !spec.startsWith('.')) continue;
    const resolved = path.normalize(path.resolve(path.dirname(file), spec));
    assert.ok(fs.existsSync(resolved), `Missing import target "${spec}" from ${path.relative(ROOT_DIR, file)}`);
    if (resolved.startsWith(SRC_DIR) && resolved.endsWith('.js')) {
      deps.push(resolved);
    }
  }
  graph.set(file, deps);
}

// Strict DAG DFS cycle check (0 circular imports allowed)
const state = new Map(); // 0 = unvisited, 1 = visiting, 2 = visited
const stack = [];
function dfs(node) {
  const st = state.get(node) || 0;
  if (st === 1) {
    const cycle = [...stack.slice(stack.indexOf(node)), node]
      .map((p) => path.relative(ROOT_DIR, p))
      .join(' -> ');
    assert.fail(`Circular ESM dependency detected: ${cycle}`);
  }
  if (st === 2) return;
  state.set(node, 1);
  stack.push(node);
  for (const dep of graph.get(node) || []) {
    dfs(dep);
  }
  stack.pop();
  state.set(node, 2);
}
for (const file of files) {
  dfs(file);
}

// 2. Verify no duplicate managers & legacy starter removal
assert.equal(AssetManager, AssetLoader);
assert.equal(AudioManager, SoundManager);
assert.equal(SceneManager, Engine);
assert.equal(SaveManager, SaveSystem);
assert.equal(fs.existsSync(path.join(SRC_DIR, 'entities', 'Target.js')), false);
assert.equal(fs.existsSync(path.join(SRC_DIR, 'entities', 'Collectible.js')), false);

// 3. Verify DataRegistry covers all core static catalogs immutably
for (const cat of ['items', 'shop', 'weapons', 'resources', 'zombies', 'pirateRoles', 'pirateFactions', 'crops']) {
  assert.ok(Object.keys(defaultDataRegistry.getAll(cat)).length > 0, `Missing DataRegistry category: ${cat}`);
  assert.equal(Object.isFrozen(defaultDataRegistry.getAll(cat)), true, `Category ${cat} must be frozen`);
}

// 4. SpatialGrid vs Linear Obstacle Query Benchmark (250 obstacles x 500 queries)
const grid = new SpatialGrid(8);
const obstacles = [];
for (let i = 0; i < 250; i += 1) {
  obstacles.push({
    id: i,
    x: ((i * 37) % 100) - 50,
    z: ((i * 53) % 100) - 50,
    radius: 0.6 + (i % 3) * 0.3,
  });
}
grid.rebuild(obstacles);

const scratch = [];
const tLinearStart = performance.now();
let linearHits = 0;
for (let q = 0; q < 500; q += 1) {
  const qx = ((q * 19) % 80) - 40;
  const qz = ((q * 29) % 80) - 40;
  for (let i = 0; i < obstacles.length; i += 1) {
    const o = obstacles[i];
    if ((o.x - qx) ** 2 + (o.z - qz) ** 2 <= (3.6 + o.radius) ** 2) {
      linearHits += 1;
    }
  }
}
const linearMs = performance.now() - tLinearStart;

const tGridStart = performance.now();
let gridHits = 0;
for (let q = 0; q < 500; q += 1) {
  const qx = ((q * 19) % 80) - 40;
  const qz = ((q * 29) % 80) - 40;
  const candidates = grid.queryRadius(qx, qz, 3.6, scratch);
  for (let i = 0; i < candidates.length; i += 1) {
    const o = candidates[i];
    if ((o.x - qx) ** 2 + (o.z - qz) ** 2 <= (3.6 + o.radius) ** 2) {
      gridHits += 1;
    }
  }
}
const gridMs = performance.now() - tGridStart;

assert.equal(gridHits, linearHits, 'SpatialGrid query must never miss any colliding obstacle');

console.log('ALL PHASE 5 ARCHITECTURE & OPTIMIZATION CHECKS PASSED:', {
  srcJsFiles: files.length,
  circularImports: 0,
  linearScanMs: Number(linearMs.toFixed(2)),
  spatialGridMs: Number(gridMs.toFixed(2)),
  verifiedHits: gridHits,
});
