# Arena themes

Each arena has three symmetric starting layouts, fixed for the full match.
Final hazards activate at 100 seconds and consume every playable cell by 160 seconds.
A round can end earlier through elimination; the final-death confirmation remains one second.

| Arena | Setting | Final hazard |
| --- | --- | --- |
| Volcano | Rocky volcanic crater and underground lava | Random fractures favor exposed edges; ground falls into lava. |
| Wildgrove | Temple maze and jungle canopy | At 100 seconds poison water fills the temple, then creeps outward every 2.5 seconds through open floor; each tile at the front floods with an even chance per step, so the last dry tiles go one at a time. Closed gates and crates hold it back. From 125 seconds everything left floods from the center outward, so nothing is dry at 160 seconds. |
| Frostfall | Polar water, icebergs and coastal ice | Wind chooses a random cardinal direction each round and grows stronger after 100 seconds, pushing players along open lanes without damaging terrain. An avalanche approaches from outside and advances with staggered lanes from the upwind edge at 100 seconds and buries the entire arena by 160 seconds. Its direction is announced five seconds before arrival. Walls shelter players from wind but cannot stop the snow. Longer movement coasting applies throughout the round. The first three separate fire exposures progressively crack the ice; the fourth collapses it into water. Continuous fire and overlapping chain explosions count as one exposure. Solid blocks are immune; ice beneath destroyed crates can crack. |
| Lab | Research building with a glass-covered core | At 100 seconds containment fails: the full 3×3 core is swallowed instantly, then a black hole consumes tiles nearest-first, sweeping round from a random direction so tiles at equal distance fall seconds apart. Debris orbits into it. |

Warnings and labels follow the selected theme. Only Volcano uses the crater background and earthquake. Scenery and hazard graphics are vector shapes; no bitmap theme assets or per-shape color filters are required.

Host & play opens an empty four-slot lobby: add bots or wait for LAN players. Play vs bots opens the same lobby with three bots added, and Sandbox enters an arena alone. Outside Sandbox a match always requires at least two participants.

Block materials follow each setting: Classic uses stone pillars and brick blocks; Dunes uses sandstone and clay jars; Volcano uses volcanic ore and timber crates; Wildgrove uses mossy boulders and tied bamboo crates; Frostfall uses darker frozen solid blocks, soft breakable snow blocks and blue ice flooring; Lab uses vented metal blocks and chemical canisters. Block height and perspective stay consistent across arenas. Breakable-block fragments match their materials. Blasts leave a trail that appears 0.6 seconds before the flames die out and fades within 1.6 seconds (a cooling line, fused glass on Dunes, sparks on Lab); Classic and Frostfall have none. Everything is drawn as a 3D scene seen from the south and above: objects have a lit top and a shaded south face, cast a shadow, and cover whatever stands north of them.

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
Characters wear parkas and ride skis with player-coloured stripes: seen from the front they sit in a slight V with upturned tips, from behind only the tails show, and from the side the pair runs along the direction of travel. Poles are bundled on the back; buried players leave ski tips visible. The avalanche is a deep, raised layer of snow with a visible south face, drawn in the same depth order as blocks and players.
The first three separate explosions crack ice flooring; a fourth collapses it into water.

## Wildgrove temple and gem trial

Each layout is a symmetric stone maze: corridors between pillars, rooms with
random crates, and a five-by-three stepped temple in the middle: four tiers,
a central stair and a shrine on top. Its interior fully conceals players and
effects (bots cannot see inside either).

The only doors are eight one-way gates in the outer corridors, at least four
tiles from the temple; the temple itself has four open entrances. A gate opens
while someone stands next to it on its trigger side, so it can only be passed
from that side; it never closes on a player, bomb or flame. Each round every
gate's trigger side is chosen at random (mirrored with the map), shown by its
gold arrow. Every spawn keeps a route that needs no gate, and the maze has fewer
walls and crate rooms than the other arenas.

Spike traps cycle every five seconds: a one-second rumble with an orange outline,
then deadly spikes for 0.8 seconds. The final hazard is the poison flood in the
table above; it defuses bombs and puts out fire on the tiles it covers.
Poison water spreads over the floor as one connected sheet with rounded edges,
a wet rim and a little thickness at its lower edge; each newly flooded tile
fills from the side the water came from, and a green sheen creeps over the
tiles that flood next.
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

Nothing but cut-stone pillars and brick blocks on grass turf in a small park, with the same
mirrored layouts as Volcano. At 100 seconds walls start dropping one at a time,
about every 0.4 seconds on the Big layout, in a spiral from a random corner toward the centre. A growing
shadow marks the next walls; a wall landing on a player's tile crushes them. By
160 seconds the whole arena is wall. Characters wear round helmets in their
player colour with a white face plate.

## Dunes

Sandstone pillars and painted clay jars on flat, rippled sand. Bombs are
high-tech plasma charges: their blast is blue and leaves a short trail of fused
glass. Half of all explosions wake a sandworm. It tunnels in from the arena edge
on a random side (north, east, south or west), shown as a hump of churned sand,
and takes 0.7 to 1.5 seconds to arrive. It then leaps out across three tiles
through the blast centre, 0.2 seconds per tile, dives back in and tunnels away
off the far side. It bursts jars on its way and swallows anyone standing on the
tile its head is crossing; the elimination goes to the bomb's owner. Pillars
and pits are passed underground.

At 100 seconds the giant worm starts eating the arena in random chunks of about
seven tiles, one bite every few seconds until 160 seconds. Rippling sand warns
two seconds before each bite; eaten tiles become sand pits. Characters are
desert nomads: a hood in their player colour, goggles and a sand scarf, with a
curved knife on the back.
