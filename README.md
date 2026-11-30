<div align="center">

# Two-Tone

**An ink-and-paper endless runner where you pass a wall by changing yourself.**

[![Play](https://img.shields.io/badge/play-two--tone--jet.vercel.app-000000?style=flat-square)](https://two-tone-jet.vercel.app)
[![CI](https://github.com/ShayanHussainSB/two-tone/actions/workflows/ci.yml/badge.svg)](https://github.com/ShayanHussainSB/two-tone/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-000000?style=flat-square)](LICENSE)
[![Built with Orison](https://img.shields.io/badge/built%20with-Orison-000000?style=flat-square)](docs/built-with-orison.md)

[**Play it now**](https://two-tone-jet.vercel.app) · [How to play](#how-to-play) · [Run it locally](#run-it-locally) · [How it was built](docs/built-with-orison.md)

![The Two-Tone title screen: a record sleeve with the record sliding out, and Side A and Side B to pick from](docs/screenshots/title.png)

</div>

You are a blot of ink running across a sheet of paper. Rocks want a jump, like any runner. But the
tall gates are black or white, and only your own shade passes through. So you swap: black to white,
white to black, at speed, in the right order. It is pure black and white, no grey, dressed as a
record sleeve: Side A is Normal, Side B is Ink Rush.

## Features

- **One new idea.** Swap your shade to pass gates; jump the rocks. Half gates, flicker gates that
  settle late, and an ink splash that punishes mashing.
- **Two sides.** *Side A, Normal* speeds up from 360 to 780 px/s. *Side B, Ink Rush* runs at top speed from the
  first frame. Each keeps its own best.
- **Close calls and combos.** Swap within 0.25 s of a gate for a bonus that grows with each one in a
  row, up to ×4.
- **The Back cover.** A top-ten table per side (A1 to A10, B1 to B10), plus your runs, best combo and
  gates passed. Beat your best and you sign the sleeve with three initials, remembered for next time.
  Kept on your device.
- **Fair by test.** A test player clears every pattern at top speed with human limits (0.25 s to
  react, 0.15 s between presses). If a change makes a pattern unfair, the build fails.
- **Plays anywhere.** Keyboard or touch, laptop or phone in portrait, written for Safari 15 and
  up, offline from a file. No accounts, no tracking, no network calls.
- **Accessible.** Keyboard throughout, visible focus, screen-reader labels, and a Motion setting
  that follows your device's reduce-motion preference or overrides it.

<table>
  <tr>
    <td><img src="docs/screenshots/run.png" alt="A run in Ink Rush: the blot approaches a hatched rock, a black gate behind it"></td>
    <td><img src="docs/screenshots/the-cast.png" alt="The Back cover: a top-ten table for each side, with initials, score and date"></td>
  </tr>
</table>

## How to play

| | Keyboard | Touch |
|---|---|---|
| Jump | Space or Up | tap the left half |
| Swap shade | Down | tap the right half |
| Mute | M | the Sound button |
| Back to the title | Esc | the Back button |

- **Rocks** need a jump, whatever your shade.
- **Gates** are too tall to jump. Be their shade when you reach them.
- **Half gates** are two shades: run through in the bottom one, or jump through in the top one.
- **Flicker gates** blink, then settle on their final shade half a second out.
- **The ink splash:** for 0.1 s after a swap, every gate is a wall. Swap with purpose.

## Run it locally

No install, no build. Clone it and open the page:

```sh
git clone https://github.com/ShayanHussainSB/two-tone.git
open two-tone/apps/web/index.html      # or double-click it
```

To try it on a phone on your network, serve it with `npm run dev`. To run the tests (Node 20 or
newer, nothing to install):

```sh
npm test
```

## Repository

```
apps/web/          the game and its page: index.html, src/, fonts/, test/
docs/              architecture, how it was built, product notes, concept sketches, screenshots
.github/           CI, issue and pull request templates
vercel.json        static deploy of apps/web with a strict security policy
```

See [docs/architecture.md](docs/architecture.md) for how the code fits together and why.

## Built with Orison

Two-Tone was designed, built and tested by [Orison](https://orisonlabs.ai), during its alpha: a
team of coding agents that shape, plan, build, check, play-test, review and ship work in small
slices, each judged by agents that didn't write it. Shayan Hussain made the product calls. The page's final record-sleeve look was
applied by Claude Code, from one of the three design mocks Orison made. The story,
with what the judges caught along the way, is in [docs/built-with-orison.md](docs/built-with-orison.md).

## Contributing

Ideas, bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first:
the game keeps a few hard rules (no build step, pure black and white, no network, fair at speed).
Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Shayan Hussain. The fonts, Bungee and Archivo, are under the
[SIL Open Font License 1.1](apps/web/fonts/OFL.txt).
