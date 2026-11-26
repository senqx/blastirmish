# Arena themes

Each arena has three symmetric starting layouts, fixed for the full match.
Final hazards activate at 100 seconds and consume every playable cell by 160 seconds.
A round can end earlier through elimination; the final-death confirmation remains one second.

| Arena | Setting | Final hazard |
| --- | --- | --- |
| Volcano | Rocky volcanic crater and underground lava | Random fractures favor exposed edges; ground falls into lava. |
| Wildgrove | Temple maze and jungle canopy | At 100 seconds poison water fills the temple, then spreads one tile every 1.6 seconds through open floor. Closed doors and crates hold it back. From 125 seconds everything left floods from the center outward, so nothing is dry at 160 seconds. |
| Frostfall | Polar water, icebergs and coastal ice | Wind chooses a random cardinal direction each round and grows stronger after 100 seconds, pushing players along open lanes without damaging terrain. An avalanche approaches from outside and advances with staggered lanes from the upwind edge at 100 seconds and buries the entire arena by 160 seconds. Its direction is announced five seconds before arrival. Walls shelter players from wind but cannot stop the snow. Longer movement coasting applies throughout the round. The first three separate fire exposures progressively crack the ice; the fourth collapses it into water. Continuous fire and overlapping chain explosions count as one exposure. Solid blocks are immune; ice beneath destroyed crates can crack. |
| Lab | Research building with a glass-covered core | At 100 seconds containment fails: the full 3×3 core is swallowed instantly, then a black hole consumes tiles nearest-first. Debris orbits into it. |

Warnings and labels follow the selected theme. Only Volcano uses the crater background and earthquake. Scenery and hazard graphics are vector shapes; no bitmap theme assets or per-shape color filters are required.

Create lobby enters an empty guest lobby. Add bots or wait for LAN participants there; there is no separate bot-play shortcut. A match always requires at least two participants.

Block materials follow each setting: Classic uses stone pillars and brick blocks; Dunes uses sandstone and clay jars; Volcano uses volcanic ore and timber crates; Wildgrove uses mossy boulders and tied bamboo crates; Frostfall uses darker frozen solid blocks, soft breakable snow blocks and blue ice flooring; Lab uses vented metal blocks and chemical canisters. Block height and perspective stay consistent across arenas. Breakable-block fragments match their materials.

Only Volcano starts with an open edge. Other maps have a solid perimeter included in the final hazard. Frostfall sits on a thick floating iceberg surrounded by polar water; its perimeter also shelters players from the wind until the avalanche reaches it.

## Frostfall ice shells

After five simulated seconds without displacement, a player freezes inside an ice shell.
During the last two seconds, a growing icy ring and frost sparkles warn of freezing.
Frozen players cannot place bombs; movement input only works toward breaking the shell.
Hold a movement direction for 1.2 seconds to break free; stopping heals cracks at 1.5 times the breaking rate; the shell prevents movement
until it breaks. An explosion breaks the shell immediately without killing its occupant,
and protects the floor beneath them from that blast. Protection lasts through the
remaining flame, so release does not cause an immediate fire death. Avalanche snow
still eliminates frozen players. Wind-driven displacement counts as movement.
Characters wear parkas and carry skis and poles; buried players leave ski tips visible.
The first three separate explosions crack ice flooring; a fourth collapses it into water.

## Wildgrove temple and gem trial

Each layout is a symmetric stone maze: corridors between pillars, rooms with
random crates, and a five-by-three temple in the middle whose interior fully
conceals players and effects (bots cannot see inside either).

The only doors are one-way doors, drawn with a gold arrow. A door opens while
someone stands next to it on the arrow's tail side, so it can only be passed in
the arrow's direction; it never closes on a player, bomb or flame. The eight
doors form a loop: corners → top and bottom corridors → centre column → temple
(entered from north or south) → side exits → back to the corners.

Spike traps cycle every five seconds: a one-second rumble with an orange outline,
then deadly spikes for 0.8 seconds. The final hazard is the poison flood in the
table above; it defuses bombs and puts out fire on the tiles it covers.
Characters have swept rugged hair, colored headbands and large machetes.

An optional **Experimental gem race** checkbox appears only for Wildgrove. At the
start of the flood, a gem appears at one of four clear outer sites. Collecting it on safe
floor wins the round; simultaneous collection by opposing sides produces a draw.
The spreading water can cut off the route to it. This rule is mechanically tested but needs human
playtesting for balance; it is disabled by default.

Map cards use original vector volcano, temple, iceberg and laboratory illustrations.

## Lab conveyors, portals and core

Two full-width conveyor rows run in opposite directions; their border blocks are
portals. Belts sit at floor level and pass behind each portal's front wall.
Flasks and players move at the same belt speed, and a whole row of flasks
advances together, so a fully loaded loop keeps circulating. A flask arriving
behind a player pushes that player along the lane; players cannot push or pass
through flasks. A player who stops on a belt from above or below is aligned to
the lane and carried. Entering a portal sends a player or flask out of the
opposite one with the fuse and owner preserved.

Flasks fill with their owner's color and release charged smoke instead of fire.
Scientists wear sealed suits with dark visors and player-colored hood, cuffs and
belt. The stable core shows a single orbit passing behind and in front of it.
During the last ten seconds it pulses faster and the container lights flash.

## Classic

Nothing but stone pillars and brick blocks on a grass field, with the same
mirrored layouts as Volcano. At 100 seconds walls start dropping one at a time,
about every 0.4 seconds on the Big layout, in a spiral from a random corner toward the centre. A growing
shadow marks the next walls; a wall landing on a player's tile crushes them. By
160 seconds the whole arena is wall. Characters wear round helmets in their
player colour with a white face plate.

## Dunes

Sandstone pillars and clay jars on a sand island. At 100 seconds the sandworm
wakes and swallows a whole outer row or column about every 2.5 seconds (Big layout), alternating
top, bottom, left and right, so the safe area shrinks evenly toward the centre.
Rippling sand warns two seconds before each strike; swallowed tiles become sand
pits. Characters are desert nomads: a hood in their player colour, goggles and a
sand scarf, with a curved knife on the back.
