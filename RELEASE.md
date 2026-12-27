# Phase 9 release checklist

## Candidate changes

- Added quick, complete and custom in-browser comparisons, live callback history and local JSON export. Test scenes use synthetic records and isolated settings.
- Shared benchmark input and statistics with the desktop runner. Added a hardware preflight and a reproducible Windows test package.
- Cached camera translations and removed repeated style reads. Retained the full visual effects, public local profile, mobile layout, CSS default, data formats and GPU opt-ins.
- Added push and pull request checks, production file checks and an HTTPS entry check after manual deployment.

## Evidence required for v1.0

1. Record the candidate revision, production entry filename, browser, OS, GPU, screen, refresh and scaling. Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e -- --workers=2` and `HUD_GPU_STRESS=1 npm run test:e2e -- tests/render.spec.ts -g 'mobile css' --workers=1`. Verify both licenses exist in dist and review any build privacy check failures.
2. Review the HUD and motion recording against the reference and the previous release at 1920×1080, 2560×1440 and 390×844. On Android Chrome and Brave, test portrait and landscape, browser bar resize, motion granted and denied, motion silence, rapid swipes, and settings. Confirm all right-side tiles remain painted, tappable and rectangular. Check keyboard navigation, reduced motion, all modules, local edits, export and restore.
3. Follow [GPU-README.md](GPU-README.md) on both target PCs. Keep the full four-path JSON and actual presentation captures. Require every desktop scenario on the proposed default to meet the README budgets across five rounds, corroborated by displayed frames. Review 4K stress logs for lost surfaces, persistent memory growth or missing controls. Repeat stress with the candidate GPU path before any default switch. A software run or a callback pass alone leaves this gate open.
4. Present the comparison, recordings, hardware results and rollback revision to the owner. Obtain separate decisions on publishing and changing the renderer. If a default changes, rebuild and repeat acceptance for the new entry. Keep CSS if evidence is inconclusive. No automatic renderer selection or telemetry.

## Publish and recover

After approval, merge the reviewed revision to main. Save the last known good revision and its entry filename (pre-Phase 9 baseline `097adec`). Manually run **Publish Endfield HUD** on main and check the HTTPS verification step. In a fresh profile verify the default HUD, settings, module scrolling, `/?benchmark=1`, and a WebGL2 fallback. Verify an existing profile can still read its data. Tag the verified release revision `v1.0.0` only after acceptance and explicit release approval.

If smoke checks fail, stop the release. Revert the release change through a reviewed PR on main, rerun checks and manually dispatch the workflow on the reverted revision. Verify the previous entry and repeat smoke checks. Keep local data intact. The baseline uses the same v3 store. Do not downgrade below Phase 8.5 or ask users to clear site data.
