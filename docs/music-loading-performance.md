# Music loading and asset measurements

Measured with Node 22.23.5, production builds of master f43b058 and this branch. All figures are bytes. Reproduce with `node scripts/measure-assets.mjs [dist-directory]` and `node scripts/measure-routes.mjs [dist-directory]` after building.

## Build assets

| Asset | Before | After |
| --- | ---: | ---: |
| Entire dist payload | 4758923 | 2007068 |
| Eight carousel covers at 768px | 2744708 | 405768 |
| All cover variants | 2744708 | 694824 |
| Font files | 643780 | 48368 |
| Shared CSS raw | 61109 | 23829 |
| Shared CSS gzip | 12215 | 5697 |
| Altus CSS raw (now separate) | shared | 45401 |
| Altus CSS gzip | shared | 9244 |
| CdFlow JS raw | 564045 | 567239 |
| CdFlow JS gzip | 141682 | 142700 |
| CdFlow JS brotli | 116084 | 117168 |
| Nonmusic route JS raw | 70667 | 23990 |
| Nonmusic route JS gzip | 24629 | 8342 |
| Nonmusic route JS brotli | 22183 | 7443 |

Fonts: previously 42 WOFF/WOFF2 files; now one 48,368-byte Latin weight-variable WOFF2. Fontsource 5.3.2 has no Latin-only CSS entrypoint, so a local font-face references its Latin WOFF2 directly. CSS contains no unused subset rules.

24 generated cover files (320, 512, 768 for each album), with no public masters in dist:

| Cover | 768px WebP q80 |
| --- | ---: |
| mephistophilus | 135258 |
| ephemeral | 16382 |
| frescade | 65310 |
| sem21 | 12914 |
| ode-to-messier | 14640 |
| moodbender | 11078 |
| music-for-sewers | 103908 |
| as-the-day-goes-on | 46278 |

## Conservative cold route payload inventories

These are reproducible, uncompressed asset inventories, **not measured network transfer or TTFF**: HTML, favicon, unique linked CSS, all lazy islands/JS imports, noise, Latin WOFF2, and each img's default src (768px for music). Responsive browsers usually choose smaller files and delay lazy images. Album suggestions are randomized at build time, so the Frescade row varies with their selection. The earlier browser cold-transfer baseline used a different viewport/loading/compression method and is not directly comparable.

| Route | Before | After |
| --- | ---: | ---: |
| index.html | 1131315 | 271819 |
| music/index.html | 3555243 | 1138617 |
| music/frescade/index.html | 1518798 | 280009 |
| software/index.html | 235689 | 123332 |
| altus/index.html | 239834 | 228528 |
| 404.html | 199626 | 87066 |

## Loading and implementation decisions

- The centered cover is preloaded and decoded before neighbors; neighbors start in circular distance order, and the opposite cover waits for idle or entering 3.5 slots. ImageBitmapLoader decodes flipped pixels off-thread; TextureLoader retains its normal flipY behavior on fallback.
- Closed cases share materials. One shared fading set replaces 56 per-case clones. Disc meshes, iridescent material, and grooves texture are created only on first open. Spine canvases wait for idle; the shadow canvas is 128px.
- The SSR poster uses the same projection as computeClosedCoverRect and fades after a focused-cover frame. Return proxy state lives outside the island so hydration cannot re-show the poster.
- preserveDrawingBuffer is disabled. Outgoing snapshots use a DOM cover; warm returns synchronously render the cached scene before the snapshot. Hashed return URLs come from the detail DOM, never from guessing a filename.
- Keep cd-scene-cache statically imported: every carousel hydration immediately needs it, and a dynamic split would discover the required renderer after hydration starts. Named Three imports preserve the rendering APIs; the CdFlow chunk grew by 3,194 bytes (1,018 gzip) for bitmap loading, fallbacks, lazy resources, and priority scheduling. Overall carousel JS decreased because the gradient island was removed. No timing improvement is claimed from named imports or import splitting.
- The ambient background is CSS only, with transform animation and reduced-motion support. Nonmusic routes contain no Solid islands, Three, Gradient bundle, second WebGL context, or background rAF loop. The 404 route has no external JS.

## Validation

- Seven Node unit tests pass, including circular texture priority ordering.
- Production build passes (13 pages); strict TypeScript checks pass for the carousel, mesh/cache, and transition modules.
- Built output contains no /assets/music/ URLs. All eight optimized covers exist with the expected dimensions, plus responsive variants.
- Browser checked the closed carousel, upright cover text, disc reveal, warm round trip, cold detail-to-list return with forced bitmap failure, and Altus layout/font/CSS separation. Background-tab rendering is throttled, so it does not provide a representative TTFF benchmark.
- package.json has no Corepack packageManager addition; no package-lock.json was introduced.
