# Compatibility audit

Baseline: `12dcea7e6e15160fcad708587c20f32b68eda42e`.

| Location | Existing implementation and requirement | Legacy treatment | Complexity and risk | Verification |
| --- | --- | --- | --- | --- |
| `android/app/build.gradle.kts` | minSdk 21, compile/target SDK 35, JDK 17, AndroidX WebKit | API 19 flavor with isolated dependencies and v1 signing | Medium. Dependency manifests and bytecode may impose higher API requirements. | Both builds, NewApi lint, APK metadata and signature |
| Android `MainActivity` | AndroidX asset loader, document-start injection, API 21 request interception | Bundled local panel with a restricted native transport bridge | High. API 19 interception has no reliable frame or request metadata. | API 19 boot, attempted external navigation, authenticated requests |
| Android manifest and resources | Modern services, themes and launcher assets | Flavor-specific declarations and compatible resources | Medium. Framework may load component classes before panel startup. | Merged manifest, API 19 install and cold launch |
| `android/app/src/main/assets/www` | ES modules, modern JavaScript and browser APIs | ES5 bundle, targeted shims and native agent requests | High. Parsing success alone gives no DOM or runtime coverage. | ES5 parser and KitKat runtime check |
| Panel styles and widgets | CSS Grid, custom properties, container units and dynamic styling | Legacy layout and text-safe placeholders | High. Unsupported layout or APIs can make otherwise valid scripts unusable. | Visual and touch checks at 1280 × 800 |
| Desktop Wi-Fi listener | Pinned TLS, shared bearer and native pairing | Reuse protocol. Verify TLS 1.2 cipher overlap on each supported host OS. | High. A compromised tablet can expose the shared credential. | Pairing, wrong pin/token and recovery checks |
| Desktop USB | `adb reverse` | Wi-Fi for legacy data, ADB for installation and debugging | Medium. Reverse forwarding requires API 21. | Modern installer checks and API 19 Wi-Fi smoke |
| CI and local release scripts | Unflavored task and APK names | Explicit modern variant and its output path | Low. Wrong paths can break release staging or updates. | Modern build and installer regression tests |

See the component breakdowns under [audit](audit).
