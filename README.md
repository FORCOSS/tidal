# Tidal

**[Try Tidal in your browser](https://forcoss.github.io/tidal/)**

Drag two stars together until they share a ring. Then open a second browser window and pull the same stream across your desktop.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/solo.png">
  <img src="docs/two-windows.webp" width="800" alt="Two browser windows move together, sharing a continuous stream of blue and orange particles.">
</picture>

[Download the 15-second demo](https://github.com/FORCOSS/tidal/raw/refs/heads/main/docs/two-windows.mp4) · MP4 · 1600 × 1000 · 30 fps · 30 MiB

The demo combines synchronized captures of two Chrome windows on a virtual desktop. The window frames and pointer were added during editing.

## Run it locally

With Node.js 22 or newer, run `npm start` and open [127.0.0.1:4173](http://127.0.0.1:4173/). No install step is needed to play. Use HTTP or HTTPS so the browser can load native modules and share an origin.

- **Solo** · Drag either bright center. Click or tap empty space to send a pulse. Try Orbit, Braid or Bloom and switch palettes in the lower left.
- **Two windows** · Click **Open window**. Keep both windows visible. Slide them side by side, move one vertically, then overlap them. Each window owns one core. The stream bends with the line between them. Closing either window restores the pair in the remaining view.
- **One display** · Resize the first window to about half the screen before opening the second. If a browser creates a tab, detach it. If it blocks the popup, duplicate the tab manually and detach it. Use the same browser profile and URL.
- **Keyboard** · Focus the field with Tab. Move with the arrow keys, switch cores in solo with X, and pulse with Space. Escape closes help. Reduced motion starts the field paused. Positions and patterns remain editable.

## Screenshots

![Orbit in a single window](docs/solo.png)

<p><img width="49%" src="docs/bloom.png" alt="Bloom draws petals around each core"> <img width="49%" src="docs/ring.png" alt="Two nearby cores share a ring"></p>

<details>
<summary>Explore both sides of the same stream</summary>

<p><img width="49%" src="docs/left.png" alt="Left window with the blue core"><img width="49%" src="docs/right.png" alt="Right window continuing the same stream to the orange core"></p>

</details>

## Inside the field

[world.js](site/world.js) places each viewport in desktop CSS pixels. A normalized drag position follows its window through a resize. The views sort their peers in the same order, so they agree on the endpoints, color direction and shape of each link.

[main.js](site/main.js) exchanges positions, controls, a shared time reference and short-lived pulses over a path-scoped BroadcastChannel. There is no backend, telemetry or persistent storage. Window coordinates are transient and visible to listeners on the same origin and channel. A departing page says goodbye. A missing heartbeat expires after five seconds, and a returning page can rejoin.

[field.js](site/field.js) draws the same seeded dust, parametric curves and traveling sparks in each view. Moving the windows changes the curves and their intensity. Close pairs gain a common ring. Device pixel ratio only affects the canvas backing resolution, capped at 2.5. The motion is procedural art, not a gravity simulation.

## Check the release candidate

```sh
npm ci
npm test
npm run build
npm run test:browser
```

The browser checks use the installed stable Google Chrome through Playwright Core. They serve the built site under a subpath, open a real popup on a headless desktop, resize and move it, and compare overlapping canvas samples on paused frames. They also exercise close and reopen, shared controls, pulse, solo dragging, blocked popups, touch, reduced motion and a 2× viewport. Captures go to `test-results/`.

## GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) runs the unit tests and builds the site on every push to `main`. It publishes only `dist/` to [forcoss.github.io/tidal](https://forcoss.github.io/tidal/). You can also start a deployment manually from the Actions tab.

## Limits

- Browser toolbars and borders are estimated from outer and inner sizes. Use one monitor, equal zoom and similar browser chrome. Mixed display scaling, sidebars, privacy settings and live window dragging can introduce offsets or delayed frames.
- Browsers may suspend hidden pages. Tabs sharing one position can appear merged. Mobile browsers may only offer tabs. Solo works without window messaging.
- Two visible desktop windows are the main use case. Additional peers form a chain in creation order and add rendering cost.
- Chrome automation does not verify physical monitor transitions, the macOS window manager, Safari or Firefox. Check these manually before broad compatibility claims.

## License and origins

[MIT](LICENSE) © 2026 FORCOSS. The implementation, vector mark, controls and procedural visuals were made for Tidal. The screenshots are local captures of this site. No external images, fonts, game assets or runtime libraries are bundled. The sole development dependency is Playwright Core (Apache-2.0), excluded from the static build.
