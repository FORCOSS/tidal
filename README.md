# Tidal

**[Try Tidal in your browser](https://forcoss.github.io/tidal/)**

Drag two stars together until they share a ring. Then open a second browser window and pull the same stream across your desktop.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/solo.png">
  <img src="docs/two-windows.webp" width="800" alt="Two browser windows move together, sharing a continuous stream of blue and orange particles.">
</picture>

[Download the 15-second demo](https://github.com/FORCOSS/tidal/raw/refs/heads/main/docs/two-windows.mp4) · MP4 · 1280 × 800 · 30 fps · 3.1 MiB

The demo combines synchronized captures of two Chrome windows on a virtual desktop. The window frames and pointer were added during editing.

## Run it locally

With Node.js 22 or newer, run `npm start` and open [127.0.0.1:4173](http://127.0.0.1:4173/). No install step is needed to play. Use HTTP or HTTPS so the browser can load native modules and share an origin.

- **Solo** · Drag either bright center, glide your pointer through the dust to wake nearby specks, or click/tap empty space to send a pulse. Switch between Orbit, Braid and Bloom or cycle Dusk, Lagoon and Solar palettes in the lower left.
- **Multi-window** · Click **Open window**. Keep all windows visible, slide them side by side, move them vertically, then overlap them. Each window owns one core; three or more windows connect through a deterministic spanning tree plus nearby pairs across four palette colors. Closing any window smoothly rebalances the field.
- **Sound & snapshots** · Toggle the optional generative Web Audio drone and pulse chimes with the speaker button (off by default). Save the current canvas view as `tidal-<pattern>-<palette>.png` with the camera button.
- **One display** · Resize the first window to about half the screen before opening the second. If a browser creates a tab, detach it. If it blocks the popup, duplicate the tab manually and detach it. Use the same browser profile and URL.
- **Keyboard** · Focus the field with Tab to move a core with the arrow keys, nudge vertical window alignment in 4px steps with `Shift+ArrowUp/Down`, switch solo cores with `X`, and pulse with `Space`. Global shortcuts (when help is closed): `P` pause/play, `1`–`3` patterns, `C` cycle palette, `M` toggle sound, `R` reset (including vertical offset), `F` full screen, and `?` help (`Escape` closes). Reduced motion starts the field paused.

## Screenshots

![Orbit in a single window](docs/solo.png)

<p><img width="49%" src="docs/bloom.png" alt="Bloom draws petals around each core"> <img width="49%" src="docs/ring.png" alt="Two nearby cores share a ring"></p>

<details>
<summary>Explore both sides of the same stream</summary>

<p><img width="49%" src="docs/left.png" alt="Left window with the blue core"><img width="49%" src="docs/right.png" alt="Right window continuing the same stream to the orange core"></p>

</details>

## Inside the field

[world.js](site/world.js) places each viewport in desktop CSS pixels (with optional per-window vertical calibration offset). A normalized drag position follows its window through a resize. Views sort peers deterministically and compute `links()` using Kruskal's Minimum Spanning Tree plus close neighbor pairs, so every window agrees on endpoints, color direction and stream shape.

[main.js](site/main.js) exchanges positions, controls, a shared time reference and short-lived pulses over a path-scoped BroadcastChannel with a 250 ms heartbeat and immediate sync on `focus`, `resize` and `visibilitychange`. There is no backend, telemetry or persistent storage. Window coordinates are transient and visible to listeners on the same origin and channel. A departing page says goodbye. A missing heartbeat expires after five seconds, and a returning page can rejoin.

[field.js](site/field.js) draws cached 360 × 360 sky tiles, pre-rendered glow sprites, parametric curves, alpha-bucketed dust grains, subtle live cursor wakes and traveling sparks in each view. Moving the windows changes the curves and their intensity. Close pairs gain a common ring. Device pixel ratio only affects the canvas backing resolution, capped at 2.5. The motion is procedural art, not a gravity simulation.

[audio.js](site/audio.js) synthesizes an optional pure Web Audio API harmonic drone (two soft detuned voices, a lowpass filter and a swelling fifth harmonic modulated by link strength and ring proximity) plus pentatonic chimes on pulses, smoothly suspending whenever muted, paused or hidden.

## Verify locally

```sh
npm ci
npm test
npm run build
npm run test:browser
```

The unit tests verify desktop geometry, calibration offsets, 4-color assignment, MST + close-pair link topology, peer expiry and shared clock rules. The browser checks use installed stable Google Chrome through Playwright Core: they serve the built site under a subpath, open popups (including 3-window links), resize and move windows, compare overlapping canvas samples on paused frames, and verify controls, keyboard shortcuts, calibration reset, sound toggle, PNG snapshot download, blocked popups, touch, reduced motion, a 2× viewport and mobile breakpoints. Captures go to `test-results/`.

## GitHub Actions & Pages

The [CI workflow](.github/workflows/ci.yml) runs `npm ci`, `npm test` and `npm run build` on pushes and pull requests to `main`. The [Pages workflow](.github/workflows/pages.yml) runs the unit tests, builds the site on every push to `main` and publishes only `dist/` to [forcoss.github.io/tidal](https://forcoss.github.io/tidal/).

## Limits

- Browser toolbars and borders are estimated from outer and inner sizes. Use one monitor, equal zoom and similar browser chrome; use `Shift+ArrowUp/Down` with the field focused to calibrate vertical chrome offsets if toolbars differ. Mixed display scaling, sidebars, privacy settings and live window dragging can still introduce offsets or delayed frames.
- Browsers may suspend hidden pages. Tabs sharing one position can appear merged. Mobile browsers may only offer tabs. Solo works without window messaging.
- Two visible desktop windows are the primary use case. Three or more windows connect via a spanning tree plus close pairs, with each additional window adding rendering cost.
- Chrome automation does not verify physical monitor transitions, the macOS window manager, Safari or Firefox. Check these manually before broad compatibility claims.

## License and origins

[MIT](LICENSE) © 2026 FORCOSS. The implementation, vector mark, controls, procedural visuals and Web Audio synthesis were made for Tidal. The screenshots are local captures of this site. No external images, fonts, audio files, game assets or runtime libraries are bundled. The sole development dependency is Playwright Core (Apache-2.0), excluded from the static build.
