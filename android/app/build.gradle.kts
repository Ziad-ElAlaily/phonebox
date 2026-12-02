plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release signing: values come from ~/.gradle/gradle.properties or environment variables
// (PHONEBOX_STORE_FILE, PHONEBOX_STORE_PASSWORD, PHONEBOX_KEY_ALIAS, PHONEBOX_KEY_PASSWORD).
// Without them, release builds fall back to the debug key so the project still builds anywhere.
fun signingValue(name: String): String? =
    (project.findProperty(name) as String?) ?: System.getenv(name)

android {
    namespace = "net.oxog.phonebox.deskpanel"
    compileSdk = 35

    defaultConfig {
        applicationId = "net.oxog.phonebox.deskpanel"
        minSdk = 21 // Android 5.0; see CONTRIBUTING.md before changing it
        targetSdk = 35
        versionCode = 54
        versionName = "0.10.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // Two editions of the same app. "modern" is the app as it always was; "legacy" runs on Android 4.4 (API 19) with
    // its system WebView (Chromium 30), installs beside the modern one and ships its own panel build
    // (docs/legacy/audit/android.md).
    flavorDimensions += "edition"
    productFlavors {
        create("modern") {
            dimension = "edition"
            isDefault = true
            buildConfigField("boolean", "PHONE_BRIDGE", "true")
        }
        create("legacy") {
            dimension = "edition"
            minSdk = 19 // Android 4.4 KitKat; see docs/legacy/audit/android.md before changing it
            applicationIdSuffix = ".legacy"
            versionNameSuffix = "-legacy"
            // the phone bridge needs media sessions, tiles and foreground-service types that API 19 does not have
            buildConfigField("boolean", "PHONE_BRIDGE", "false")
        }
    }

    signingConfigs {
        // Android 4.4 verifies only v1 (JAR) signatures; v2 is kept for every newer system.
        getByName("debug") {
            enableV1Signing = true
            enableV2Signing = true
        }
        val storeFile = signingValue("PHONEBOX_STORE_FILE")
        if (storeFile != null && file(storeFile).exists()) {
            create("release") {
                this.storeFile = file(storeFile)
                storePassword = signingValue("PHONEBOX_STORE_PASSWORD")
                keyAlias = signingValue("PHONEBOX_KEY_ALIAS")
                keyPassword = signingValue("PHONEBOX_KEY_PASSWORD")
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    lint {
        // Unsupported framework calls can crash old phones before the panel opens.
        fatal += "NewApi"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

// The legacy APK is named for the system it is made for: phonebox-legacy-api19-<build type>.apk
androidComponents {
    beforeVariants(selector().withFlavor("edition" to "legacy")) { variant ->
        // The shared instrumentation suite uses an AndroidX runner that requires API 21.
        variant.enableAndroidTest = false
    }
    onVariants(selector().withFlavor("edition" to "legacy")) { variant ->
        variant.outputs.forEach { output ->
            (output as? com.android.build.api.variant.impl.VariantOutputImpl)?.outputFileName
                ?.set("phonebox-legacy-api19-${variant.buildType}.apk")
        }
    }
}

// The legacy panel is generated from src/main/assets/www by tools/legacy-build into src/legacy/assets/www, whose files
// overlay the modern ones of the same name. Without it the APK would carry the modern panel, which Chromium 30 cannot
// run, so packaging a legacy build stops here and says what to do.
val legacyPanel = layout.projectDirectory.dir("src/legacy/assets/www")
val legacyPanelFiles = listOf("index.html", "panel.legacy.js", "panel.legacy.css")
tasks.configureEach {
    if (name.startsWith("mergeLegacy") && name.endsWith("Assets")) {
        doFirst {
            val missing = legacyPanelFiles.filterNot { legacyPanel.file(it).asFile.isFile }
            if (missing.isNotEmpty()) {
                throw GradleException("Missing Legacy panel assets: ${missing.joinToString()}. See tools/legacy-build/README.md")
            }
        }
    }
}

dependencies {
    // WebViewAssetLoader and document-start scripts: the library needs API 21, so only the modern edition has it; the
    // legacy edition serves its panel itself (src/legacy/java/.../PanelWeb.kt).
    "modernImplementation"("androidx.webkit:webkit:1.12.1")
    // @RequiresApi; the modern edition already had this very version through androidx.webkit
    implementation("androidx.annotation:annotation:1.8.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    testImplementation("junit:junit:4.13.2")
    // android.jar's org.json is a stub on the JVM; the real one lets the unit tests build and read JSON
    testImplementation("org.json:json:20240303")
}
