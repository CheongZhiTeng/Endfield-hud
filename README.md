# Endfield HUD

### Phase 9 · Release candidate

The default stays CSS/SVG with all automatic effects. GPU experiments remain opt-in. See [the release checklist](RELEASE.md) for the hardware gates and rollback procedure. Open [the comparison page](./?benchmark=1) in a running build. Use `npm run bench:pack` for a standalone desktop test folder.

### Phase 8.5 · Public, local-first HUD

Open `/` without an account. The default profile is **Operator** with a generic avatar. The clock follows the device time zone and the initial language follows the browser (English fallback). Edit both in Settings. Select **GitHub Repos** to enter a public GitHub username once. This opens that user’s repository list. Clear the repository URL in Settings to choose another username. MicroHub opens https://fysamcs.github.io/. YouTube, Spotify and Gmail open their public home pages. External tabs receive no opener or referrer.

**Privacy.** The browser stores settings, wallpaper and records locally. Anyone sharing the same browser profile and origin can see them. Clearing site data erases them. Export settings and records separately in **Settings → Data**. A change of browser, domain or HTTP/HTTPS origin requires manual transfer. No HUD login, remote database, cloud backup or tracking service is required. D1 Console and Account Review are links. The Passkey directory stores a manual inventory only.

**Upgrading.** Close older tabs. IndexedDB v3 imports v1 snapshots and v2 lists atomically, preserving order and service destinations. Invalid records abort the upgrade. Versions through Phase 8 cannot open the upgraded database. Before reverting, export the v1 JSON backups and keep a separate copy of custom destinations and local files. Verify imports in a separate browser profile. Single-record edits read the latest row and update its byte count in the same transaction. Reads use batches of up to 256 rows. Lists with 100 or more records use a local search worker with a synchronous fallback.

### Phase 8 · HUD refinement and local data safety

The dial now combines a contour layer, segmented metallic rim and independent reflections. The right-hand menu still moves rectangular controls along the arc. Portrait screens rotate the desktop layout 90° clockwise. A phone can use tilt after granting permission. Three seconds without a valid reading switches back to touch, including after a working sensor stalls.

**Notes and records.** Titled notes save after a 350 ms pause. Leaving the editor through the HUD flushes pending edits. Switching tabs or hiding the page also requests a save. Wait for **Saved** before closing the browser, since the OS can stop an in-flight write. Untitled notes stay unsaved. When another tab changes or deletes the original record, use **Reload** to discard your draft or **Save copy** to preserve it under a new ID. Service link conflicts offer **Reload** or **Keep draft** before saving. Long lists display 30 records per page and search the full list.



### Phase 7 · Working modules

Open a tool from the two-column menu. **Planner** opens Tasks and **Reports** opens Usage ledger. Select the expand icon to use a larger panel. Escape collapses the panel, then returns to music. Select a record title to edit it. The music player and running focus timer survive a change of tool.

| Module IDs | What runs in the HUD |
| --- | --- |
| 002, 003, 005, 008 | Manage tasks with priorities and deadlines, pin and search plain-text notes, filter bookmarks by group and mark daily habits. Notes auto-save once titled. The monthly rate counts days through today. |
| 042, 046, 049, 050 | Enter renewal dates, route descriptions, release checks and usage figures by hand. Domain reminders use 30, 14, 7 and 1 day thresholds. Usage highlights 80% and 100%. There is no DNS polling or billing API. |
| 072, 073, 074 | Sort release dates, track game status and compare device presets side by side in the expanded view. The release indicator covers the next seven days. |
| 096 | Keep a manual list of service names, public URLs and enrollment flags. Never enter credentials. The HUD cannot inspect authenticators. |
| 004, 092, 093 | Set a 1–180 minute focus timer, evaluate arithmetic with postfix percent or generate a QR PNG from a public HTTPS URL. These tools run in memory. Timer sounds follow Settings → Motion and may be delayed by browser suspension. QR validation checks URL syntax locally without requesting the site. |

**External services** open HTTPS destinations in isolated tabs. Sign in on the provider site as needed. No OAuth grants, API tokens or provider data are stored. Change targets in **Settings → Data → External services** or in the tool itself. **Save link** persists separately from Apply.

- 031 opens assigned issues. For 037 and 038 enter a GitHub owner/repository and, for history, a branch. Save the generated link.
- 041 and 044 require a DNS or D1 dashboard URL from dash.cloudflare.com. There are no bundled account IDs.
- 051, 056, 059, 060 and 058 open Drive, Classroom, Maps, Photos and Translate. 071 opens Endfield news. 095 opens Google Security Checkup.

**Records and privacy.** The 12 record tools store data only in this browser profile in IndexedDB (endfield-tools v3, JSON snapshot v1). A shared browser profile exposes the records to other users. The public site does not authenticate visitors. Keep sensitive information out of notes and links. Moves, hiding a module and resetting appearance preferences do not erase its records. Calendar days use the HUD time zone.

Use **Settings → Data → Export records** before clearing site data. The unencrypted file includes all record lists, including bookmarked URLs, notes and manual service entries. It excludes external service settings, timer state, calculator input and QR content. **Import records** validates JSON, previews record counts and asks for confirmation before replacing all lists in one transaction. The snapshot limit is 32 MiB with up to 5,000 entries per list. Storage quotas can be lower. Check for a save error before leaving the page. Settings backups and record backups are separate.

The QR module loads qrcode.react 4.2.0 on demand. See [QR-LICENSE.txt](public/QR-LICENSE.txt) for the ISC and MIT notices distributed with both builds.

### Phase 6 · Personalization on this device

Settings opens inside the dial. **Apply** saves the whole draft in a single IndexedDB transaction for this browser and site. **Cancel** discards the settings draft and live previews. Separate record and service actions persist immediately. Escape returns to Profile from another tab and exits from Profile. Editing keeps audio playing. Anyone with access to the same browser profile can see these settings. Use public HTTPS destinations and keep secrets out of the HUD.

- **Profile** lets you change your display name, signature, card colors and the five shortcut names and destinations. Choose a JPEG, PNG or WebP up to 128 KiB and 512 × 512 pixels. Adjust zoom and drag the avatar before applying. Only the 160 × 160 crop is saved.
- **Modules** searches the 27 approved entries by ID, English or localized title. Drag the grip, use the keyboard-accessible up/down buttons or toggle visibility. The menu previews changes immediately. Restore order retains hidden entries. The two-column menu virtualizes offscreen rows. The entire HUD turns clockwise 90° in portrait mode.
- **Display** includes the theme color, panel opacity, scale, wallpaper and motion controls. Scaling from 80 to 120 percent respects the available screen space. Once the frame reaches its safe fit, the remaining magnification goes to tile labels.
- **Motion** gives direct access to animation, camera, quality, optional synthesized UI sounds and tilt controls.
- **Time** sets the UI language (English, Simplified Chinese, Traditional Chinese or Japanese), time zone, 12/24-hour clock, seconds and date format.
- **Data** shows the browser's estimate of site storage. Export JSON includes the draft name, signature, labels, module layout, language, time and display preferences. Treat this file as personal. Links, avatar, wallpaper, sensor choice and music stay on the device. Import a version 1 JSON file up to 64 KiB, review changes, select **Use preview**, then **Apply**. Reset all requires confirmation and Apply. It clears custom URLs and images too.

The existing endfield-appearance database retains legacy display values. Version 2 stores profile and display records together on Apply. Invalid records fall back independently. A failed save leaves the draft open. Clearing site data removes saved preferences. No sync or account service runs in this phase.

**Music player** is the centre panel. Choose one or more local audio files, then press Play. The playlist lasts until reload. Audio continues while viewing other modules. Escape or the Music player button returns to the controls. The cover is an original SVG. No audio is bundled or uploaded.

**Settings → Display** previews wallpaper brightness and blur, motion, parallax and perspective. Choose a JPEG, PNG or WebP up to 12 MB. The browser scales the longest edge to at most 3840 px. Apply saves these appearance choices in local IndexedDB. Restore display defaults and apply to delete the wallpaper. The browser’s reduced-motion preference overrides animation settings.

### Phase 4.9 motion and display

The 850 ms entrance accepts immediate keyboard, wheel or pointer input. The default scene uses an original industrial valley illustration. The wallpaper, instrument, player, menus, floating clock and operator card move at different depths. The camera settles where the pointer stops. The Display settings control smoothing, reflections, sensor sensitivity and quality. Automatic keeps the full lighting, depth and animated dial, sharing a drawing surface on compact screens. High keeps the dial layers separate. Only an explicit Low selection reduces the effects. The first pointer event starts a move immediately. Subsequent frames use elapsed time and settle at the requested position. Camera animation stops scheduling callbacks when it comes to rest.

### Phase 8.99.1 · Mobile rendering checks

The HUD, wallpaper, camera input and dialogs share the visible viewport. The layout orientation stays fixed while the keyboard changes the visible area. Phones and desktops use the same stage geometry, camera strength and compositor layers. Portrait screens rotate and scale the stage to fit. Settings and module editors still adapt to narrow viewports.

Use `?debug=render` to show viewport size, pixel ratio, rotation, active renderer, camera angles and tile hit counts. In DevTools, `window.hudRender.read()` samples bounds and `window.hudRender.history` retains up to 60 local samples at 500 ms intervals. Add one of `&isolate=camera`, `&isolate=mask` or `&isolate=layers` to neutralize the stage transform, remove masks or clear layer hints for comparison. Reload without the query to restore normal rendering. Compare screenshots with the reported bounds because hit testing can succeed even when raster tiles are missing.

Run `npm run test:e2e -- tests/render.spec.ts` for pixel checks and simulated keyboard changes. For a resource-constrained Chromium run, use `HUD_GPU_STRESS=1 npm run test:e2e -- tests/render.spec.ts -g "mobile css" --workers=1`. This requests SwiftShader, a 64 MB GPU budget and DPR 3. Confirm on physical Android hardware separately by opening and dismissing the address bar, swiping the menu and changing settings in both Brave and Chrome.

### Phase 8.6–8.99 rendering and frame timing

The standard URL keeps the CSS and SVG artwork. Automatic quality preserves all effects. The shared animation clock updates camera pose and menu bearing before the optional GPU draw, suspends work in hidden tabs and leaves idle ambient motion on its CSS timeline. The HUD keeps the module rows mounted and updates positions, hit targets, keyboard focus order and edge fades together during scrolling. The timer updates its own display independently. Local wallpaper previews share object URLs and the stationary blur is separate from the moving light.

| Local query | Artwork path |
| --- | --- |
| `?renderer=webgl2` | One WebGL2 pass for contours, reflection and dots |
| `?renderer=webgl2-full` | Adds the bezel mesh and a batch of 65 instances for 60 ticks, scanner, pointer and three markers. The original housing and shadow keep their parallax depth. |
| `?renderer=webgl2-transfer` | Same full pass on a transferred OffscreenCanvas on the main thread. This isolates surface presentation costs. |
| `?perf=120` | Local two-second meter. Choose 60, 120, 144, 165 or 240. Combine with a renderer via `&perf=120`. |

The regular URL does not load the experiments or meter. The dial switches over after the first successful draw. Missing APIs, unsupported buffer sizes, context loss, Low, disabled ambient motion or reduced motion keep or restore the CSS path. Context restoration rebuilds textures. All experiments keep HTML controls and keyboard navigation. The meter shows callback FPS, P95 interval, counts above 1.5 frame budgets, peak scheduler execution time and long tasks when supported. It never caps the browser's native refresh rate.

#### In-browser comparison

Open `/?benchmark=1`. Leave the tab visible, keep the viewport fixed and close any screen recorder. Select a preset and click **开始测试**.

- **快速** compares CSS and basic WebGL2 across idle (10 s), pointer motion (20 s), wheel scrolling (15 s) and simultaneous motion and scrolling (20 s). Allow 138 seconds plus page loads.
- **完整** measures all four paths across eight scenarios in alternating order over five rounds. Allow at least 3 h 6 min 40 s plus page loads. Use the desktop runner for unattended testing.
- **自定义** selects individual renderers, scenes, target, duration and rounds. Module navigation runs for at least 20 seconds. Short runs are diagnostic only.

Each scene gets a fresh embedded HUD, temporary High effects, a fixed module order, English controls, a sample note and touch fallback. This page skips local settings, records and cross-tab updates. A live chart shows recent callback FPS. Local JSON includes the build, viewport, screen size in CSS pixels, DPR, estimated callback cadence, WebGL2 availability, goal, per-round samples and medians. Cancelling, backgrounding, resizing or changing reduced motion stops the run. A failed renderer is marked incomplete and the next one is attempted. Incomplete rounds never count toward a passing result.

#### Reproducible checks

Use Node 24 and Chromium as for the browser tests. Keep the headed browser visible on the target display, at native resolution, 100% zoom, with the pointer still and recording disabled. The runner builds production assets and creates disposable profiles with High effects, device scale factor 1 and external requests blocked.

```sh
npm run bench -- --pair --layers --trace --json=compare.json
npm run bench -- --hardware --suite=full --compare --raw --layers --trace --width=1920 --json=desktop.json
npm run bench -- --hardware --suite=full --compare --raw --layers --trace --width=2560 --json=high-refresh.json
npm run bench -- --suite=stress --width=3840 --renderer=webgl2-full --json=stress.json
```

- Quick mode uses the browser preset timings. CLI defaults to CSS. Add `--pair` for CSS and basic WebGL2 or `--compare` for all four. Full adds 27-module navigation, display settings, local note search and rotated mobile touch. Each full scenario defaults to five 60-second measurements with 10 seconds of warm-up. Use `--scenario=combined`, `--runs=1`, `--warmup=1`, `--seconds=5` or `--headless` for focused regression checks. The module traversal checks all 27 IDs in runs of at least 20 seconds.
- Choose a single path via `--renderer=css`, `--renderer=webgl2` (also `--webgl2`), `--renderer=webgl2-full` or `--renderer=webgl2-transfer`. `--compare` alternates the order each round. Timed samples reject backgrounding or renderer fallback. Add `--raw` to include frame intervals in the JSON file.
- `--layers` counts drawing layers and sums their overlapping bounds in megapixels. `--trace` runs separately after the timed scenarios and reports response to synthetic input, Chromium events, WebGL draws, estimated uncompressed texture bytes and asynchronous GPU timer samples where available. Missing GPU times are null. These figures cannot establish total VRAM use or hardware input-to-photon latency.
- Stress mode alternates orientation, scale and blur over 50 wallpaper changes using generated 1080p, 1440p and 4K images. It restores the requested viewport and drives camera and wheel for 30 minutes, reporting the JS heap, DOM nodes, canvas count and layout count. Use 4K for stress only. No personal files are used.
- The callback budget for 1080p at 60 Hz is at least 59 FPS, P95 at most 17.50 ms, slowest 1% at least 50 FPS and fewer than 1% of frames over 25 ms. At 1440p and 120 Hz these thresholds are 118 FPS, 8.75 ms, 100 FPS and fewer than 1% over 12.5 ms. Each scenario uses medians across rounds. Override the comparison rate with `--target=144`, `--target=165` or `--target=240`. Check actual frame presentation separately on accelerated hardware before changing defaults. Software rendering and browser callbacks alone cannot certify the display targets.

On supported touch devices **Enable motion** requests orientation access. The first valid reading establishes the neutral angle. **Use touch** or denied access selects touch parallax. Missing readings for three seconds also select touch. Move a finger on the dial outside the controls to change the view. Menu swipes have their own inertial scroll. Use **Display → Calibrate**, close settings and hold the device still to reset the neutral angle. Turning the device resets calibration. The sensor choice is local and raw samples stay in memory. System reduced motion stops the sensor and all camera animations.

Run `npm run bench:pack` to build a fresh test kit under `artifacts/`. Keep its directory structure when zipping it. See [GPU-README.md](GPU-README.md) for Windows and CLI instructions. The `--hardware` flag requires an accelerated, visible, full-screen browser on the target display. Match the UTC sample windows with an independent presentation trace.

Pushes and pull requests run checks. Only manual dispatch on `main` may publish. Review the local build and [release checklist](RELEASE.md) first.

## Local development

Use Node 24 (tested with 24.22.3) and npm from this directory.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite on port 5173. Open `/?lab` for the Phase 1 navigation lab. Change the fixture count, select a tile and reverse the list to check stable identity. Use wheel, drag, touch or the two scroll buttons. Tab into the list and try arrows, Home, End, Enter and Space. Reduced motion follows the OS or the checkbox.

Stop the dev server before the browser suite, which starts its own instance on the same port. Playwright uses CHROMIUM_PATH, then /usr/bin/chromium where present. On a machine without either, run `npx playwright install chromium` once.

```sh
npm run lint
npm test
npm run test:e2e
npm run build

```

The production build checks types, emits the static site under `dist/` and scans built code for owner defaults and test fixtures. Both license notices are included. Run `npx vite preview` to serve this directory locally. Only the development server exposes the navigation lab.

## Source review and migration

Reviewed 2026-12-13. The engineering report and the inspected [EndfieldHUD main snapshot](https://github.com/DDDuoDuo/EndfieldHUD/tree/97cab1497e3993d2f5018717448073e977ce1e69) agree on commit `97cab1497e3993d2f5018717448073e977ce1e69`. README advertises v1.3.1 for Windows and macOS. This is an unofficial personal project. See the [upstream MIT notice](public/EndfieldHUD-LICENSE.txt), also copied into client builds.

| Upstream paths and symbols | Web treatment |
| --- | --- |
| windows/core/source_watch_layout.cpp, DesktopNavigationLayout::sample and apply | src/navigation/layout.ts translates normalized top = 1, pool bounds, modulo assignment and depth. The lab exercises the recycled pool. The HUD keeps stable rows for its bounded list, with two columns, no content padding and one overscan row on either side. An odd final row has one button. React keys follow entry IDs. |
| windows/core/motion.hpp and motion.cpp, DesktopScrollMotion, ModuleTransitionStyle, DesignEasing | motion.ts adapts the analytic spring, velocity, time cap, wheel and gesture limits, direct drag, reduced motion and easing. Regression values come from windows/tests/motion_tests.cpp. Browser wheel momentum arrives as wheel events. |
| windows/app/source_watch_session.cpp, scroll, scrollDirection, scrollIndicatorAt | useScroll.ts and input.ts adapt hit testing to clipped DOM controls, pointer capture, wheel units and keyboard focus. The five-pixel drag threshold and 16-pixel line unit are web defaults. |
| windows/core/source_camera.cpp, GyroMotion and SourceCamera::eulerQuaternion | camera.ts composes yaw and pitch with zero roll. The live HUD interpolates directly on the hit-tested surface in useCamera.ts with elapsed time and adjustable smoothing. The lab retains the original ease-out. |
| windows/core/source_button_motion.cpp, AnimatorBinding::fromTransitions and VisibilityClock::clipTime | CSS hover and selected states are independent. The report's 120 ms hover estimate is provisional. No animation clips imported. |
| windows/native/source_graphics.cpp, layer_text_layout.cpp and module_registration.cpp, SourceGraphics, PaintedTextLayout::viewport and moduleRegistrationMesh | Replace native blend, stencil, text and bounds with DOM clipping and transforms. The instrument uses a segmented SVG rim, projected CSS surfaces and a separate caption layer. |
| windows/core/watch_runtime_input.cpp, WatchRuntimeInput::releaseSetupJSON | Native resource loading omitted. The lab uses typed, locally generated entries. The personal HUD reads the ordered, validated registry in src/hud/registry.ts. |
| windows/modules/profile_canvas.cpp, ProfileCanvas::maskFrame and windows/modules/settings.cpp, SettingsController::normalize | Adapted to a square centre crop and validated in-memory settings in src/hud/Settings.tsx. |
| windows/CMakeLists.txt, hud_native, compile_source_shaders | CMake 3.25, native shaders, SQLite and ICU integration stay on desktop. |
| Sources/main.swift, AppDelegate.swift, OverlayController.swift, HUDSettingsController.swift, PersonalProfileCanvas.swift and HUDSourceDesktopNavigationLayout.swift | AppKit window, hotkey, settings and QuartzCore rendering are platform-specific. Browser lifecycle and DOM input replace them. |

## Visual and asset evidence

Report p. 4 supplies the frame calibration. fitStage removes the top 96 pixels of the 1536 × 1152 reference and fits a 1536 × 960 active strip. pairAt uses the five estimated midpoint anchors and 120-pixel pair spacing. Cubic Hermite interpolation and the lab's compact view are web adaptations. The standalone 10030.webp and personal concept were unavailable. The [motion reference at 00:17](https://youtu.be/57s2QyOL4Mk?t=17) returned HTTP 403 in the build environment. The later 41-second user video informed the entrance sequence, perspective and central panel changes. The motion durations are web adaptations.

### Phase 2 measurements

The first shortcut projects to the four corners in report section 04. The other three use estimated outlines from the embedded image. The right-hand tile centres follow the interpolated curve. The projected button itself receives input. Caption offsets follow the slope without distorting the glyphs.

Run `HUD_CAPTURE=1 npm run test:e2e` to capture the eight layouts and settings views under `test-results/`. Chromium checks the first shortcut bounds, four shortcut centres and five pair midpoints against the 1536-wide reference. The maximum centre deviation measured on 2026-12-13 was 6.85 reference pixels across seven landscape sizes. This measurement covers the sampled centres only. The custom portrait layout is checked separately at 390 × 844. Touch checks use Chromium emulation. The PDF image is used for comparison only.

Upstream CREDITS.md excludes game art, translated shaders, icons, cursor and stickers. Resources/Watch/SOURCES.json identifies WatchPanel_PC, and Resources/AppIconSources/EndfieldWiki/SOURCES.json attributes game graphics to their owners. Resources/WatchSource/NOTICE.txt identifies Unity uGUI Image geometry. None of those assets or uGUI geometry were imported. The lab uses CSS and system fonts.

The 27 approved IDs for Phase 7, in row-major order, are
`002,003,004,005,008,031,037,038,041,042,044,046,049,050,051,056,059,060,058,072,071,073,074,095,092,093,096`.
