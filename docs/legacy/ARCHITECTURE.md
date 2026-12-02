# PhoneBox Legacy architecture

Baseline: upstream PhoneBox `12dcea7e6e15160fcad708587c20f32b68eda42e` (0.10.0).

| Approach | Trade-off |
| --- | --- |
| Product flavors | Shares resources and build tooling, with separate manifests, dependencies and entry points where necessary. |
| Separate Android module | Offers stronger build isolation but requires moving shared code into another module or duplicating it. |
| Shared core and platform adapters | Useful within flavors for networking and configuration. Generalizing the entire modern Activity would increase upstream merge conflicts. |
| Independent lightweight client | Can reuse the desktop protocol but would need to maintain a second dashboard and widget implementation. |

Use product flavors with targeted platform adapters. Legacy has its own application ID and uses the existing device registration and configuration protocol. Modern distribution continues through the explicit modern Gradle variants.

The legacy build produces local HTML, CSS and a classic ES5 bundle from the panel sources. Legacy layout and capability adaptations live in the legacy build tooling. Widget configuration and telemetry contracts remain shared. Unknown and unsupported widget kinds should retain their configuration and render a placeholder.

The legacy Activity owns the WebView and its lifecycle. Its bridge accesses a restricted set of agent operations through native HTTPS. Keep credentials in native code and disable remote frames and embedded pages in the legacy WebView. See [SECURITY.md](SECURITY.md) for the trust boundary.

## Upstream synchronization

Merge upstream in small increments. Review Android manifest, Gradle version, WebView bridge, agent route and widget changes before rebuilding both editions. Check legacy transforms and widget capability decisions whenever upstream edits their source anchors or registry. Preserve the existing license and attribution.
