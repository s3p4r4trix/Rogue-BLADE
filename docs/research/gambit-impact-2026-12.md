# Gambit Impact Measurement (December 2026)

Evidence for `docs/roadmap.md` M2.9. Combat code: PR 15 branch `claude/project-thread-em8wam` at commit `46df442`. Harness: a throwaway vitest `TestBed` spec driving `CombatEngineService.updateTick(1/30)`, kept outside the repo until M2.9 step 1.

Fight counts: 3,840 Gambit-loadout fights plus 576 target-priority prototype fights (4,416 total).

Known limits:
- The exploration grids use 6 runs per cell (12 at Tier III). A single cell's 95% interval is wide (5/6 is 44% to 97%).
- The 30-run Tier II confirmation reuses the exploration seeds (`1000 + run * 7919`), so it is not independent.
- Solo drones only. No squads and no Tier IV.
- Hardware choices are hand-picked, not the M2.9 reference builds, which do not exist yet.

Solo drone, 30 Hz, successfulRuns=1, default wave plans, seeded arena layouts and RNG (same seeds for every loadout).
Hardware: `mid` = starter + Energy Blade, Cortex CPU, Voltiac Cell, Fusion Reactor. `high` = mid + Durasteel hull, Antimatter Reactor.
Abbreviations: TA = Target Acquired, HC = Hull Critical, IF = Incoming Fire, EV = Enemy Vulnerable, EC = Enemy Charging, ES = Enemy Shielded, FE = Flank Exposed, H&R = Hit & Run.

## Starter kit (Abacus, 2 slots), Tier I-III x 4 primaries (6 runs per cell, win %)

| loadout | I EMP | I GUA | I PHA | I SCY | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| none | 100 | 83 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 87 |
| default | 100 | 100 | 50 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 29 | 85 |
| 1:target_acquired->hit_and_run | 100 | 83 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 24 | 88 |
| 1:target_acquired->kinetic_ram | 100 | 83 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 26 | 85 |
| 1:target_acquired->flank_maneuver | 100 | 83 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 87 |
| 1:target_acquired->take_cover | 0 | 50 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 12 | 93 |
| 1:target_acquired->evasive_orbit | 0 | 50 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 12 | 93 |
| 1:target_acquired->intercept_target | 100 | 83 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 26 | 87 |
| 1:target_acquired->shield_flare | 100 | 100 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 26 | 84 |
| 1:self_hull_critical->hit_and_run | 100 | 67 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 87 |
| 1:self_hull_critical->kinetic_ram | 100 | 83 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 26 | 86 |
| 1:self_hull_critical->flank_maneuver | 100 | 83 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 87 |
| 1:self_hull_critical->take_cover | 100 | 100 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 88 |
| 1:self_hull_critical->evasive_orbit | 83 | 83 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 24 | 88 |
| 1:self_hull_critical->intercept_target | 100 | 67 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 88 |
| 1:self_hull_critical->shield_flare | 100 | 83 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 24 | 87 |
| reorder:hull->evasive,TA->H&R | 100 | 83 | 33 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 26 | 86 |
| hull->cover,TA->H&R | 100 | 83 | 0 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 24 | 88 |
| TA->ram,TA->H&R | 100 | 67 | 17 | 100 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 24 | 87 |

## mid + Thermal sensor (3 slots) (6 runs per cell, win %)

| loadout | I EMP | I GUA | I PHA | I SCY | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| none | 100 | 100 | 100 | 100 | 83 | 50 | 0 | 100 | 0 | 0 | 0 | 0 | 53 | 64 |
| default | 100 | 100 | 100 | 100 | 83 | 50 | 0 | 83 | 0 | 0 | 0 | 0 | 51 | 62 |
| TA->ram,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 83 | 33 | 0 | 100 | 0 | 0 | 0 | 0 | 51 | 61 |
| IF->evasive,EV->ram,TA->H&R | 100 | 100 | 100 | 100 | 83 | 67 | 17 | 100 | 0 | 0 | 0 | 0 | 56 | 63 |
| IF->cover,hull->cover,TA->H&R | 100 | 100 | 100 | 100 | 33 | 17 | 0 | 100 | 0 | 0 | 0 | 0 | 46 | 67 |
| IF->flare,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 100 | 67 | 17 | 100 | 0 | 0 | 0 | 0 | 57 | 54 |
| EV->H&R,IF->evasive,hull->cover | 100 | 100 | 100 | 100 | 83 | 50 | 33 | 100 | 0 | 0 | 0 | 0 | 56 | 60 |

## mid + EM Scanner (3 slots) (6 runs per cell, win %)

| loadout | I EMP | I GUA | I PHA | I SCY | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| none | 100 | 100 | 100 | 100 | 67 | 67 | 33 | 100 | 0 | 0 | 0 | 0 | 56 | 63 |
| default | 100 | 100 | 100 | 100 | 67 | 33 | 0 | 100 | 0 | 0 | 0 | 0 | 50 | 61 |
| TA->ram,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 50 | 50 | 0 | 100 | 0 | 0 | 0 | 0 | 50 | 62 |
| EC->evasive,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 67 | 67 | 17 | 100 | 0 | 0 | 0 | 0 | 54 | 60 |
| EC->cover,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 33 | 17 | 17 | 83 | 0 | 0 | 0 | 0 | 46 | 64 |
| EC->flare,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 100 | 100 | 0 | 100 | 0 | 0 | 0 | 0 | 58 | 54 |
| ES->ram,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 83 | 67 | 0 | 100 | 0 | 0 | 0 | 0 | 54 | 59 |

## mid + Dagger + Terahertz (3 slots) (6 runs per cell, win %)

| loadout | I EMP | I GUA | I PHA | I SCY | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| none | 100 | 100 | 100 | 100 | 83 | 67 | 0 | 100 | 0 | 0 | 0 | 0 | 54 | 62 |
| default | 100 | 100 | 100 | 100 | 33 | 17 | 0 | 100 | 0 | 0 | 0 | 0 | 46 | 66 |
| TA->ram,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 50 | 17 | 0 | 83 | 0 | 0 | 0 | 0 | 46 | 67 |
| FE->dash,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 67 | 33 | 0 | 100 | 0 | 0 | 0 | 0 | 50 | 63 |
| FE->dash,TA->flank,hull->evasive | 100 | 100 | 100 | 100 | 33 | 100 | 0 | 100 | 0 | 0 | 0 | 0 | 53 | 65 |
| TA->dash,TA->H&R,hull->evasive | 100 | 100 | 100 | 100 | 50 | 67 | 0 | 100 | 0 | 0 | 0 | 0 | 51 | 63 |

## Confirmation: mid + EM, Tier II (30 runs per cell, win %)

| loadout | II EMP | II GUA | II PHA | II SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|
| none | 77 | 57 | 10 | 100 | 61 | 76 |
| default | 80 | 60 | 20 | 100 | 65 | 75 |
| EC->flare,TA->H&R,hull->evasive | 93 | 90 | 3 | 100 | 72 | 63 |
| EC->flare only | 100 | 97 | 23 | 100 | 80 | 58 |

## Confirmation: mid + Dagger + Terahertz, Tier II (30 runs per cell, win %)

| loadout | II EMP | II GUA | II PHA | II SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|
| none | 73 | 50 | 3 | 100 | 57 | 84 |
| default | 40 | 33 | 13 | 90 | 44 | 85 |
| FE->dash,TA->flank,hull->evasive | 63 | 27 | 0 | 97 | 47 | 83 |

## high + EM, Tier III (12 runs per cell, win %)

| loadout | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|
| none | 50 | 8 | 0 | 92 | 38 | 91 |
| default | 50 | 0 | 0 | 100 | 38 | 90 |
| EC->flare,TA->H&R,hull->evasive | 92 | 92 | 17 | 100 | 75 | 76 |
| EC->evasive,TA->H&R,hull->flare | 25 | 25 | 8 | 92 | 38 | 94 |

## Prototype (not in game): player target priority, default Gambits

Throwaway patch to `SensorService.getEnemiesInRadar` ordering for player drones. `@lowestHp` = lowest hp+shields first, `@warden` = Warden > Scythe > Guardian > Phalanx.

## Target priority, build mid-em (12 runs per cell, win %)

| loadout | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|
| default | 83 | 67 | 0 | 100 | 0 | 0 | 0 | 0 | 31 | 86 |
| default @lowestHp | 92 | 58 | 8 | 100 | 0 | 0 | 0 | 0 | 32 | 87 |
| default @warden | 83 | 75 | 8 | 100 | 0 | 0 | 0 | 0 | 33 | 84 |

## Target priority, build high-em (12 runs per cell, win %)

| loadout | II EMP | II GUA | II PHA | II SCY | III EMP | III GUA | III PHA | III SCY | avg win | avg hull lost |
|---|---|---|---|---|---|---|---|---|---|---|
| default | 100 | 100 | 100 | 100 | 58 | 0 | 0 | 92 | 69 | 52 |
| default @lowestHp | 100 | 100 | 100 | 100 | 42 | 0 | 0 | 92 | 67 | 52 |
| default @warden | 100 | 100 | 100 | 100 | 75 | 33 | 0 | 100 | 76 | 50 |

