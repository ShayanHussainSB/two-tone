# Three concepts

Three ideas for the game. The owner picks one, and slices 3 to 6 build it.

All three play with the same controls, so the core loop is the same whichever wins:

- **Jump:** Space, Up, or tap.
- **Second move:** Down, swipe down, or hold.

The pick decides the second move, the unique mechanic, the name, the world, the look and the
sounds. None of them uses a T-rex, cacti, pterodactyls, pixel art or Chrome's sounds: each is drawn
in flat vector shapes and its sounds are short tones made in the browser.

Each concept has a sketch beside this file: the character, an obstacle, and the world.

## 1. Upside

![Upside sketch](upside.svg)

- **Name:** Upside
- **Character:** a small comet-sprite: a round glowing head with a short streaming tail.
- **World:** a long tunnel through deep space, with a floor and a ceiling. Navy walls, cyan sprite,
  amber crystal spikes.
- **Second move:** Down flips gravity. The sprite falls up and runs on the ceiling, upside down,
  until Down flips it back.
- **Unique mechanic:** gravity flip with obstacles on both surfaces. Chrome's game has one ground
  and no way to leave it except a jump.
- **Look:** navy and indigo tunnel walls, a cyan sprite with a soft glow, amber crystal spikes,
  faint stars streaming past.
- **Sounds:** a short rising sine "whoosh" to jump, a bending tone that sweeps down then up on a
  flip, a low thud of noise on a hit, a bright two-note chime every 100 points.

**How it plays.** The sprite runs along the floor. Crystal spikes grow from the floor and from the
ceiling. A spike ahead on your surface: jump it, or flip away from it. Some stretches stack spikes
on both surfaces, staggered, so you jump one, flip, then jump the next one upside down. A flip
takes a moment to cross the tunnel, so flipping late into a spike on the other side still hits.

## 2. Two-Tone

![Two-Tone sketch](two-tone.svg)

- **Name:** Two-Tone
- **Character:** an ink-blot: a round splash of ink with two small white eyes, that wobbles as it
  runs.
- **World:** a sheet of paper. Everything is pure black or pure white, drawn like a brush-and-ink
  print: a black horizon line, hatched rocks, tall gates that are either solid black or white with a
  black outline.
- **Second move:** Down swaps the blot's shade, black to white or white to black.
- **Unique mechanic:** shade gates. A gate of the blot's own shade lets it pass straight through;
  a gate of the other shade is a wall. Chrome's game has nothing you pass through by changing
  yourself.
- **Look:** black and white only, no grey: ink strokes, hatching, a paper-white sky.
- **Sounds:** a dry click to jump, a two-note toggle (low for black, high for white) on a swap, a
  short scratchy burst on a hit, a soft brush-swish every 100 points.

**How it plays.** The blot runs along the line. Rocks still need a jump, whatever your shade. Gates
are too tall to jump: you must be their shade when you reach them. Later runs mix them: a black
gate, then a rock, then a white gate, so you swap, jump, swap again in quick order. Swapping too
early is as bad as too late if a gate of your old shade comes first.

## 3. Skip

![Skip sketch](skip.svg)

- **Name:** Skip
- **Character:** a paper crane, folded from flat triangles, that hops along with its wings tucked.
- **World:** a pond's edge at dusk: a low orange sun, a purple sky, dark water, reeds standing up
  from the bank and willow branches hanging down from above.
- **Second move:** Down ducks: the crane folds flat and slides along the bank.
- **Unique mechanic:** a second flap in mid-air. Press jump again while airborne and the crane
  beats its wings once for a second, higher lift (a double jump). Chrome's game has one jump and no
  second one in the air.
- **Look:** cream paper crane with folded-edge lines, dusk purples and oranges, dark teal water,
  black reed and branch silhouettes.
- **Sounds:** a soft triangle-wave "pip" to jump, a short paper-flutter of filtered noise on the
  flap, a falling tone on a duck, a crumple of noise on a hit, a three-note rising chime every 100
  points.

**How it plays.** Short reeds take a jump. Tall reeds take a jump then a flap at the top. Low
branches hang just above the crane's head: duck under them. Later runs chain them: a tall reed, a
branch right behind it so you land and duck at once, then a reed again. A flap used too early
leaves you coming down onto the next reed.

## Chosen

**Two-Tone.**

The owner's answer, in their words: "Choice 2, Two-Tone."

The owner also decided these mechanics, for the core run and the unique-mechanic slices to carry,
in their words:

1. Swapping shade in mid-air is allowed, so a rock jump and a swap can chain.
2. Each swap has a short ink splash of about 0.1 s. During it a gate of either shade counts as a
   wall, so mashing Down is punished.
3. On phones, a tap on the left half of the screen jumps and a tap on the right half swaps. The
   keyboard stays Space or Up to jump, Down to swap.
4. Add a half gate: black on top and white below, or the reverse. In the bottom shade you run
   through it; in the top shade you must jump through the top part.
5. A close-call bonus for a swap made just before a gate, shown as an ink flick.
6. At top speed every gate appears early enough to react to, with a test that checks it.

Leave out stretches where the paper turns black.

Point 3 replaces the plan's touch controls for this game: a tap on the right half swaps, instead
of a swipe down or a hold.
