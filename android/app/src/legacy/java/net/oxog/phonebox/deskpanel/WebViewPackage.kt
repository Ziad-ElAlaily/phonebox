package net.oxog.phonebox.deskpanel

import android.content.Context
import android.content.pm.PackageInfo
import android.os.Build
import android.webkit.WebView

/**
 * The package that provides the system WebView, or null when it cannot be told. Android 8+ names it; before that the
 * known providers are looked up (Android 4.4's built-in Chromium 30 is com.android.webview).
 */
internal fun webViewPackage(context: Context): PackageInfo? {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return WebView.getCurrentWebViewPackage()
    return KNOWN_PROVIDERS.firstNotNullOfOrNull { name ->
        runCatching { context.packageManager.getPackageInfo(name, 0) }.getOrNull()
    }
}

private val KNOWN_PROVIDERS = listOf("com.google.android.webview", "com.android.webview")
