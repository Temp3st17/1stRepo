# Neon Rain Racer

A 3D street racer in the browser: three laps against five rivals through a rainy neon city.

## Play

Open `dist/index.html` in a browser. It is one self-contained file and works offline.

| | Keyboard | Phone |
|---|---|---|
| Steer | Arrows or A / D | Left thumb buttons |
| Accelerate | Up or W | Automatic |
| Brake | Down or S | Brake |
| Boost | Shift or N | Boost |
| Drift | Space | – |
| Before / after graphics | G | Button |
| Pause, restart, sound | P, R, M | Buttons |

Near misses and drifts refill the boost bar.

## Change it

```
npm install
npm run dev     # http://localhost:5173, rebuilds when you reload
npm run build   # writes dist/index.html
```

| File | What it holds |
|---|---|
| `src/track.js` | Circuit shape and landmarks |
| `src/city.js` | Road shader, buildings, signs, lamps, tunnel |
| `src/cars.js` | Car models |
| `src/view.js` | Reflections, bloom, colour grading, rain, spray |
| `src/main.js` | Driving, rivals, rules, HUD (speeds and laps are at the top) |
| `src/audio.js` | Engine, rain and music, all synthesised |

## Using a real car model

1. Download a car as a **GLB** file from a site such as Sketchfab (tick "Downloadable") or Poly Pizza. Check that its licence allows your use, and credit the author if it asks. Aim for under 10 MB, without Draco, Meshopt or KTX2 compression.
2. Save it as `assets/player.glb`.
3. Run `npm run build`.

If it drives backwards, set `MODEL_TURN` in `src/main.js` to `Math.PI`. A custom model's wheels will not spin.

## Credits

[Three.js](https://threejs.org) (MIT). Fonts: Dela Gothic One, Noto Sans JP and Nunito Sans (SIL Open Font License 1.1).
