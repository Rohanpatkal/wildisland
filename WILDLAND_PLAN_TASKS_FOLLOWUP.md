# WildLand — Unified Plan Tasks Follow-up (`plan tasks/`)

> **Source**: Audit of `plan tasks/` (`futuretasks.txt`, `task_bin.txt`, `next_tasks.txt`, `pirates_plan.txt`, `plan list.txt`, and reference screenshots `image.png`, `Pirates Attack_ Defend the Island.png`, `new sand collector.png`, `Tropical Survival Islands and Volcano.png`, `0cde96e3-87d8-43af-ba1e-26c3fa15abf0.png`).

---

## Completed Work Queue

| ID | Task | Source Reference | Status |
|---|---|---|---|
| **PT-1** | Fix grass/foliage blades poking through plowed farm tiles (`clearFoliageInBounds` expanded to `plotSize * 0.78`, `restoreGrassAt` safely re-clears surviving neighbors) | `plan tasks/image.png`, `next_tasks.txt` L69 | Done |
| **PT-2** | Add Zombie Boss Brute variant (`data/enemies/zombies.json`, crimson armored crest & horns, Charge Rush telegraph/sprint + Ground-Slam AoE shockwave + flanking approach, Wave 2+ spawn, bonus rewards & Boss tests) | `next_tasks.txt` L52 | Done |
| **PT-3** | Two-handed tactical sprint rifle cradle (`CharacterWeaponPose.js`), `RemotePlayer` `hammer` mount (`RemotePlayer.js`, `Game.js`), N/E/S/W compass badges on both radars (`CombatOverlays.jsx`, `VehicleDashboard.jsx`), and crimson `Pirates Attack` raid banner (`main.css`) | `Pirates Attack_ Defend the Island.png`, `pirates_plan.txt`, `next_tasks.txt` L44 | Done |
| **PT-4** | Persist & restore per-player `(name -> inventory, coins, health, energy, pos, weapons)` across multiplayer rejoins (`SaveSystem.js`, `Game.js`) + smooth velocity dead-reckoning (`RemotePlayer.js`) | `next_tasks.txt` L78–79 | Done |
| **PT-5** | Full verification: `npm run build`, all 14 Node verification suites, and Chrome UI/runtime audit (`0` console errors) | Verification rule | Verified |
