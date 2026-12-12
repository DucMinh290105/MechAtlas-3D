# MechAtlas 3D

An English-language 3D learning viewer for mechanical engineering. The MVP is a centrifugal pump with 12 stable vocabulary IDs, an explanatory motion and water animation, and a guided five-step exploded view. The animation illustrates geometry and operating principles; it does not calculate flow rate or pressure.

- `View → Exploded view` exposes functional groups one at a time. `Next` / `Back` control progress; `Reassemble` returns to the normal interactive viewport. The guided layout fits all 12 parts in separate selectable positions at the last step.
- `View → Show inside` remains independent of `Run`. The assembled view retains orbit controls.
- The bundled catalog works without a network. Optional published Google Sheets CSV URLs go in environment variables named `VITE_SHEET_MACHINES_CSV_URL` and `VITE_SHEET_PARTS_CSV_URL`. Vite variables are client-visible; do not put keys or credentials there.

## Run and verify

Node 22.12+ (the deployed build uses 24.x):

```sh
npm ci
npm run dev
npm run test
npm run build
CHROMIUM_PATH=/path/to/chromium npm run test:e2e
CHROMIUM_PATH=/path/to/chromium ./tools/review_pump.sh
```

The full pump gate also needs Blender and Python 3. It checks trajectory continuity against the shipped mesh, stable part IDs, and Run/Pause/Show inside. The exploded-view browser test checks disjoint, selectable projected bounds on desktop and a simulated touch viewport. See [hydraulic review](docs/HYDRAULIC_REVIEW.md).
