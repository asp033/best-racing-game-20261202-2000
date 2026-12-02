# Aurora Ridge GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/asp033/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/asp033/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A top-down 2D racing game: 3 laps around Aurora Ridge, a mountain circuit
with a long straight, a hairpin and an S-bend, against three AI rivals.
No libraries, no network requests, no assets — everything is drawn on a
canvas and synthesised with WebAudio.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). Arrow keys or WASD drive, `P` pauses, `R` restarts,
`Enter` starts. Mouse can click the Start and Race Again buttons.

- **Race:** 3 laps, 4 cars. You start last (P4/4) — fight to the front.
- **Corners reward braking early:** brake (↓/S) while steering hard at
  speed to drift — you keep more speed through the hairpin, at the cost
  of grip, and leave skid marks and smoke behind.
- **Boost pads:** cyan strips on the straights give a burst of speed.
- **Off track:** grass and gravel slow you down hard — stay on the asphalt.
- **HUD:** lap counter, big speed readout, position, race time, best lap,
  and a live minimap with every car's dot.
- **Finish:** the results panel shows the final order, total time, every
  lap time and your best lap. Press `R` to race again.

## Scoring

First across the line after 3 laps wins. The field stays close: rivals
have different skill levels and a gentle rubber band, so the race is
decided in the last lap, not the first corner.

## Layout

```
main.ts            entry program: copies game/ + screenshots/ to /output,
                   writes dossier.json with vendor/makefun-game.ts
game/index.html    the page (canvas + module script, nothing else)
game/src/config.js constants, track control points, car roster, tuning
game/src/track.js  Catmull-Rom spline, sampling, lap math, decoration
game/src/random.js seeded RNG (mulberry32) — deterministic decoration
game/src/input.js  keyboard + mouse
game/src/physics.js arcade car physics: engine, grip, drift, boost, collisions
game/src/ai.js     rival drivers: centreline following, corner speeds, rubber band
game/src/render.js canvas drawing: track, cars, HUD, minimap, screens
game/src/audio.js  synthesised engine + drift sounds (WebAudio, no files)
game/src/main.js   state machine, race logic, camera, window.AURORA staging hook
screenshots/      four real browser renders (cover first)
vendor/           make.fun dossier library, unchanged from the kit
```

`window.AURORA.setScene('grid' | 'race' | 'corner' | 'finish')` poses the
game for screenshots; it only sets state, it never fakes a frame.
