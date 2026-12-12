# Review gate for the centrifugal pump v2

This is a geometric and kinematic lesson, not CFD or a manufacturable pump qualification.

1. Run `CHROMIUM_PATH=/path/to/headless_shell ./tools/review_pump.sh`: catalog and revision pairing, trajectory continuity, model ID/mesh budget, clearance against the exported GLB for all 12 components, TypeScript/Vite build, and Run/Show inside/Pause/Explode on desktop and touch-sized reduced-motion Chromium.
2. Review the evidence screenshots in `evidence/`. Rotate to check the eye, rim/volute handoff, tongue and outlet. Confirm the tracer is visible but does not obscure the parts. Cross-check via a second reviewer that runs segment intersections at a different angular/time sampling resolution.
3. Log a failing stage or an intersecting part with a reproducer. Change only the geometry/trajectory causing it; rerun all gates from the final asset. Any path, geometry, catalog or animation change invalidates the previous signoff.
4. Ship only when the open findings are closed. Verify public HTML serves the new build and live asset bytes match the tested GLB. Keep the previous deployment available for rollback.

Iteration history:
- Audit: eye wear ring overlap, broken rim-to-scroll handoff, and bolt bosses intruding into the volute.
- Review 1: corrected those three, then independent full-scene checks exposed two lower mounting supports intruding into the volute. Moved the supports behind the backplate. Corrected tracer tail history and made stock v1/v2 catalog and model contract resolution atomic.
- Review 2: tested corrected GLB, then improved inner tracer contrast/size for mobile and reran the geometric and browser gates.
