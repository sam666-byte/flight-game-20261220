# flight-game-20261220

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/sam666-byte/flight-game-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/sam666-byte/flight-game-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

## Skybound Rings

An original, offline desktop flight game drawn entirely on a plain HTML
canvas — no libraries, no network requests, no build step.

Pilot a twin-prop aeroplane over a sunlit valley of patchwork fields, a
winding river, a lakeside town and snow-capped mountains. Thread all
**8 glowing rings in order** (gold is next, cyan are upcoming), watch your
fuel, then bring her home to the runway for a scored touchdown. The chase
view keeps the aircraft in frame over layered pseudo-3D terrain, with a
live HUD (altitude / speed / heading), a lit instrument panel (altimeter,
airspeed, compass, attitude ball, throttle and fuel bars, mission pips),
a direction arrow to the next ring, menu / pause / game-over screens, an
optional cockpit view, and simple WebAudio engine and ring sounds.

![Skybound Rings cover](screenshots/1-chase-cover.jpg)

## How to run

Serve this folder with any static file server, then open the game page:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/game/index.html
```

Opening `game/index.html` directly from disk also works.

Screenshot poses (no input needed): append `?shot=chase`, `?shot=menu`,
`?shot=rings` or `?shot=cockpit` to the URL.

## Controls

| Input | Action |
| --- | --- |
| Enter / click | Start or retry |
| W A S D / Arrow keys | Pitch and roll |
| Mouse | Steer |
| Shift / Ctrl (or + / −) | Throttle up / down |
| C | Toggle cockpit view |
| P / Esc | Pause |
| M | Mute |

## Layout

- `game/` — the game (`index.html`, `style.css`, `game.js`)
- `screenshots/` — real headless-browser renders of the game
- `main.ts` — copies `game/` and `screenshots/` to the output folder
  (`MAKEFUN_OUTPUT_DIR` or `/output`) and writes `dossier.json`
- `vendor/makefun-game.ts` — vendored make.fun helper, unchanged

MIT — see [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
