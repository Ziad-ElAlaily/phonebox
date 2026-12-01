package net.oxog.phonebox.deskpanel

import android.content.Context
import android.content.pm.PackageInfo
import androidx.webkit.WebViewCompat

/** The package that provides the system WebView, or null when it cannot be told. */
internal fun webViewPackage(context: Context): PackageInfo? = WebViewCompat.getCurrentWebViewPackage(context)
