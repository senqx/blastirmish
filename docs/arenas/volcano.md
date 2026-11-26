# Volcano

The first Blastirmish arena: a volcanic mine with a rocky crater, lava below
the floor, destructible wooden crates, solid basalt, and collectible miner
characters. This is the baseline for future arena work.

## Layouts

| Layout | Playable footprint | Character |
| --- | --- | --- |
| Big | 13 columns × 11 rows | Classic obstacle grid and plentiful crates |
| Small | 9 columns × 7 rows | Compact centered island, closer starting positions |
| Open | 13 columns × 11 rows | Fewer solid obstacles and fewer crates |

Choose the arena and layout before starting a match. The layout remains the
same throughout the match; randomized crates refresh between rounds. Starting
terrain and spawn clearances mirror across both axes. Each layout has four
corner spawns and the same starting abilities.

## Shared rules and hazard

Rounds use the existing bomb combat, power-ups, and grid-lane movement. After
100 seconds, an earthquake announces the collapse and the clock switches to
a 60-second countdown. Ground fractures with a two-second warning, favoring
exposed edges. Collapses are randomized during play and do not need to remain
symmetric. The last ground disappears by 160 seconds. Collapse removes ground
beneath either crates or solid blocks; holes do not stop explosion propagation.

All three layouts share this hazard and volcanic presentation. The match rules
remain first to three round victories, at most seven rounds, with the existing
one-second draw window and victory celebration.

Other arenas should have their own identity, theme, rules, and hazard. Volcano
layouts are variations of this arena, rather than separate themed arenas.

## Bot strength targets

Training targets are measured as one neural bot against three ordinary
rule-based bots with Normal reactions, across all three layouts and rotated
starting seats. Medium uses Normal reactions; Hard uses Hard reactions, with
identical starting movement speed, blast range, and bomb capacity. Medium must
win at least 50% of held-out rounds. Hard aims to win every tested round; this
is an empirical target, not a guarantee for all future games. These targets have
not been met; bot training is paused. See [bot training](../../tools/bot-training/README.md).
