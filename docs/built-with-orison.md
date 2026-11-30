# How Two-Tone was built with Orison

Two-Tone was built by [Orison](https://orisonlabs.ai), during its alpha, from a one-line ask:

> "a simple fun 2d vector art chrome's dino game, but not the exact copy: it has to be harder than
> Chrome's and a bit unique."

Orison runs a team of coding agents through workflows from a "pack". Every commit before the
`chore:`, `docs:`, `ci:` and `build:` commits that publish this repository was written by Orison's
agents and landed by Orison. The owner, Shayan Hussain, made the product calls, and an operator
agent (Claude Code) answered Orison's questions as the owner's chief.

## The team

Each slice of work went through fresh agents, none of which judged its own work:

| Step | What it does |
|---|---|
| Shape | turns an ask into a brief with a "done when" |
| Direction | designs three working looks and asks the owner to pick |
| Plan | cuts the brief into small slices that each ship on their own |
| Build | writes the change and its tests |
| Check | runs the project's checks |
| Try it | uses the change in real browsers, as a player would |
| Review | holds it to its "done when" |
| Fair | the game's own judge: every pattern clearable at top speed by a human |
| Land | commits it to `main` |
| Tend | every few hours, sweeps the whole game for problems and files them |
| Triage | looks into each filed problem and routes it |
| Ship | checks a whole ask against its brief and releases it |

Workers ran on Claude Opus 5.5 with Claude Fable 5.2 as advisor. Two of those steps were added for
this project in a custom pack: Direction and Fair.

## What happened, in order (UTC)

| When | What |
|---|---|
| 28 Nov 19:38 | the project starts |
| 28 Nov 21:03 | a skeleton page with one test |
| 29 Nov 00:20 | three concepts drawn (Upside, Two-Tone, Skip); the owner picks Two-Tone and adds six mechanics: mid-air swaps, the ink splash, phone controls, half gates, close calls, and a test that every gate is reactable at top speed |
| 29 Nov 00:41–01:25 | the core run, the swap mechanic, then the ink-and-paper look with Web Audio tones |
| 29 Nov 13:11–13:25 | touch and phone controls; the first version ships |
| 29 Nov 13:46 | the owner's chief picks the "Silent Reel" page direction from three working mocks |
| 29 Nov 14:42–18:49 | round two: the fairness test player, Ink Rush, close-call combos, flicker gates, a production pass across three browsers |
| 29 Nov 19:57 onward | the page: the theatre, The Cast high scores, phone portrait, How to play |
| 29 Nov 20:03–30 Nov 08:00 | paused by the weekly usage limit; every agent resumed on its own |
| 30 Nov 18:33–18:50 | the owner prefers "Side A / Side B", another of Orison's three mocks, to Silent Reel; the operator restyles the page from that mock outside Orison, asks for initials only on a new best, and sharpens the play screen |

## What the judges caught

Each of these was found by an agent that had not written the code, before it reached `main`:

- **A test weaker than it claimed.** The fairness player passed 5 of 5 runs even with its 0.15 s
  press gap set to zero. Review sent it back until a test pinned the gap.
- **A mechanic you could read at a glance.** Flicker gates blinked a sequence keyed to their final
  shade, so 420 of 420 in Ink Rush showed the answer as they came into view. Review sent it back.
- **A farmable bonus.** A close call could be earned by swapping away and back before a gate that
  needed no swap. Try-it found the last edge of it by playing in headless Chromium.
- **A lost score.** A late Space press skipped the game-over card, because browsers click a
  focused button on key release and the guard was checked on press. Review found it, and why the
  tests had missed it: their fake page clicked on press.
- **Lost focus.** One mouse click on the initials screen moved focus off the letters, so the
  keyboard stopped working there. Try-it found it after the keyboard-only and touch-only checks
  passed.

And Tend's sweeps, on their own schedule, found and filed: a freeze on Safari and iOS before 16
(no canvas `roundRect`), a sound error that froze the game for good, dropped frames at laptop
width, clicks lost during the 0.45 s opening animation, and a score label hidden under the Sound
button. Each was fixed and landed.

## What it cost

Measured on Orison's own record for one stretch of the work (152 agent steps): about 1.7 million
output tokens, 192 million cached input tokens read, and 2.8 million tokens of advisor input.
Building the change was about a third of it; trying it in browsers about a sixth; Tend's
health sweep about a tenth.

## Credits

- Built by [Orison](https://orisonlabs.ai) (alpha), with Claude Opus 5.5 and Claude Fable 5.2.
- Directed by Shayan Hussain.
- Fonts: [Bungee](https://fonts.google.com/specimen/Bungee) and
  [Archivo](https://fonts.google.com/specimen/Archivo), SIL Open Font License 1.1.
