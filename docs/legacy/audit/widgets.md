# Legacy panel rendering and widgets

The generated panel reads the same page and widget coordinates as the modern panel. A Rollup plugin replaces the CSS Grid placement and scroll-snap navigation at the existing panel call sites. It reuses the upstream tablet, upright, and automatic portrait packing functions. Pixel boxes account for each page's padding and gap, including the space taken by a docked page bar. Touch drags snap horizontally and keep the same page selection path as dots, volume keys, and agent navigation.

The build extracts theme values and size-dependent declarations from the upstream stylesheets. The panel writes plain CSS using the current theme, accent, and each widget's dimensions and appearance. Standard themes and overrides for radius, padding, font, font scale, and borders are retained. Legacy glass uses a translucent surface. Container query rules, blur, and some complex selectors and effects are omitted. The shared controls and widget sheets receive targeted flex fallbacks for high-priority lists. Dense secondary widget layouts can differ substantially from modern.

## Widget policy

The [compatibility registry](../../../tools/legacy-build/src/widgets-compat/registry.js) records platform, browser, native and agent capabilities, resource class, status, fallback, and reason by widget ID. An unknown type, unavailable type, or synchronous mount failure shows a widget-sized placeholder. The same policy applies to children of Smart Stack. The renderer does not rewrite the saved layout.

| Area | Legacy behavior |
| --- | --- |
| CPU, RAM, GPU, network and disk | Reuses the stat, gauge, chart, meters, and GPU renderers with measured boxes. |
| AI sessions and quotas | Reuses the standard widgets with flex list fallbacks. Data depends on the corresponding desktop integration. |
| Time, date, battery and connection | Reuses the panel clock, phone battery bridge, and connection status in the overview. |
| Media | Read-only metadata and lyrics depend on the legacy agent routes, and artwork depends on binary bridging. Desktop media control paths are unavailable. |
| Desktop actions | Widget controls including shortcuts, trackpad, command, power, volume and Control Deck show placeholders pending end-to-end validation of the legacy bridge. |
| Embedded web and camera | Custom HTML, Home Assistant dashboards, web/browser types, and camera streams show placeholders. No iframe widget is mounted. |
| Capture and streaming | Dictation, live spectrum, and PC audio playback show placeholders. |
| Secondary displays | External services, images, and optional integrations depend on the legacy bridge and provider availability. A degraded status does not guarantee that an integration is enabled. |

## Performance preferences

The page overview includes an Eco, Balanced, or Performance selector. Balanced is the default. The selected value lives in local storage under `phonebox.legacy.performance`. Mode changes take effect when explicit polling timers next schedule. Countdown and input timers keep their original timing.

| Mode | Poll interval multiplier | Fast redraw minimum | Motion |
| --- | ---: | ---: | --- |
| Eco | 2 | 1000 ms | Off |
| Balanced | 1 | 500 ms | Reduced |
| Performance | 0.75 | 250 ms | Reduced |

The API is `window.PhoneBoxLegacy.performance.getMode()`, `setMode(mode)`, and `pollDelay(ms)`. Mode IDs are `eco`, `balanced`, and `performance`.

## Validation

The Node tests cover pixel geometry at 1280 × 800, tablet clipping and portrait packing, theme value conversion, performance persistence, widget registration coverage, placeholder isolation, and the Rollup anchors. Hardware rendering, touch interaction, text fit, and end-to-end agent telemetry need verification on the Android 4.4 target. The legacy security policy is enforced by the Android bridge and navigation layer as well as by the widget registry.
