package net.oxog.phonebox.deskpanel

import android.annotation.SuppressLint
import android.net.Uri
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream

/**
 * The legacy edition's panel wiring, for Android 4.4's WebView (Chromium 30), made with API 19 calls only.
 *
 * That WebView has no document-start scripts and tells an intercepted request nothing but its address, so the rules
 * are stricter than the modern edition's: the WebView shows the panel's own files and nothing else. Every other address
 * (any other host, file:, content:) gets an empty answer and no navigation leaves the panel. With no foreign page ever
 * loaded, no frame but the panel's own can reach window.Android or window.AndroidAgent. Widgets that show web pages are
 * therefore not offered on legacy (see docs/legacy/audit/android.md).
 *
 * Agent calls, including image requests, go through [AgentBridge].
 */
internal class PanelWeb(private val web: WebView, private val host: PanelHost) {

    private val files = PanelAssets(web.context.assets)
    private val agentBridge = AgentBridge(web, host)

    /** Called once, before the bridge is added and anything loads. */
    @SuppressLint("JavascriptInterface", "AddJavascriptInterface")
    fun install() {
        with(web.settings) {
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
        }
        web.webViewClient = object : WebViewClient() {
            @Deprecated("Deprecated in Java")
            override fun shouldInterceptRequest(view: WebView, url: String): WebResourceResponse? = answer(Uri.parse(url))

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean = !isPanelPage(url)

            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) = giveKey(view, url)
            override fun onPageFinished(view: WebView, url: String?) = giveKey(view, url)
        }
        web.addJavascriptInterface(agentBridge, AGENT_INTERFACE)
    }

    fun load() = web.loadUrl(PanelOrigin.PANEL_URL)

    fun close() = agentBridge.close()

    /** null lets the WebView load it itself, which only the addresses that never touch the network may do. */
    private fun answer(url: Uri): WebResourceResponse? {
        val scheme = url.scheme?.lowercase()
        if (scheme in LOCAL_SCHEMES) return null
        if (scheme != "http" || url.encodedAuthority != PanelOrigin.HOST) return blocked()
        val path = url.path ?: return blocked()
        val file = files.open(path) ?: return blocked()
        return WebResourceResponse(file.mimeType, file.encoding, file.data)
    }

    private fun isPanelPage(url: String): Boolean = url.startsWith(PanelOrigin.ORIGIN + PanelAssets.ROOT)

    /** The key reaches the top frame only (evaluateJavascript), and only while it shows the panel. */
    private fun giveKey(view: WebView, url: String?) {
        if (host.isGone || url == null || !isPanelPage(url)) return
        view.evaluateJavascript(host.panelBootstrap() + BRIDGE_READY, null)
    }

    private companion object {
        /** The JavaScript name of [AgentBridge]. */
        const val AGENT_INTERFACE = "AndroidAgent"
        /** Tells the panel that the key is there, so calls it queued meanwhile can go. */
        const val BRIDGE_READY = "window.__pbBridgeReady&&window.__pbBridgeReady();"
        /** Made inside the WebView, never fetched. */
        val LOCAL_SCHEMES = setOf("data", "blob", "about", "javascript")

        /** API 19 cannot answer with a status code: an empty answer is the refusal. */
        fun blocked() = WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
    }
}
