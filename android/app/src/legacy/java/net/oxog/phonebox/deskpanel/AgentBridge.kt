package net.oxog.phonebox.deskpanel

import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * The legacy panel's way to the agent (window.AndroidAgent). Android 4.4's WebView tells an intercepted request
 * neither its method, nor its headers, nor its body, so the panel cannot call the agent with fetch() as the modern
 * panel does. It calls [agentRequest] instead and gets the answer through window.__pbAgentReply. The contract is in
 * docs/legacy/audit/android.md ("Agent bridge").
 *
 * The same rules as the modern intercept: only the panel (the bridge key), only read-only monitoring routes, through [AgentLink] (pinned
 * TLS and the token, unchanged).
 */
internal class AgentBridge(private val web: WebView, private val host: PanelHost) {

    private val workers = ThreadPoolExecutor(
        WORKERS, WORKERS, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(MAX_PENDING_REQUESTS),
    )

    @JavascriptInterface
    fun agentRequest(key: String, id: String, method: String, path: String, body: String?, timeoutMs: Int) {
        // a call without the key gets no answer at all: nothing tells a stranger whether the key was close
        if (key != host.bridgeKey || !REQUEST_ID.matches(id)) return
        if (!allowsRequest(method, path) || body != null) return reply(id, Answer.FAILED)
        try {
            workers.execute { reply(id, call(method, path, timeoutMs)) }
        } catch (_: RejectedExecutionException) {
            if (!workers.isShutdown) reply(id, Answer.FAILED)
        }
    }

    fun close() {
        workers.shutdownNow()
    }

    private class Answer(val status: Int, val contentType: String, val body: String, val base64: Boolean) {
        companion object {
            /** status 0: the panel treats it as a network error */
            val FAILED = Answer(0, "", "", false)
        }
    }

    private fun call(method: String, path: String, timeoutMs: Int): Answer = try {
        val readTimeout = AgentLink.panelReadTimeout(if (timeoutMs > 0) timeoutMs.toString() else null)
        val r = host.agent.request(method, path, readTimeoutMs = readTimeout)
        if (r.code < 400) host.onAgentAnswer()
        val data = r.body.use { readCapped(it) }
        val contentType = r.contentType.orEmpty()
        when {
            data == null -> Answer.FAILED
            isText(contentType) -> Answer(r.code, contentType, String(data, charsetOf(contentType)), false)
            else -> Answer(r.code, contentType, Base64.encodeToString(data, Base64.NO_WRAP), true)
        }
    } catch (_: Exception) {
        Answer.FAILED
    }

    private fun reply(id: String, answer: Answer) {
        val js = "window.__pbAgentReply&&window.__pbAgentReply(${JSONObject.quote(id)},${answer.status}," +
            "${quoteForScript(answer.contentType)},${quoteForScript(answer.body)},${answer.base64})"
        web.post { if (!host.isGone) web.evaluateJavascript(js, null) }
    }

    // Chromium 30 treats these JSON characters as line breaks in JavaScript string literals.
    private fun quoteForScript(value: String): String =
        JSONObject.quote(value).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

    companion object {
        /** Independent monitoring requests can complete while a slow endpoint times out. */
        private const val WORKERS = 3
        private const val MAX_PENDING_REQUESTS = 16
        /** A larger answer is refused rather than held twice (bytes and text) on a 1 GB tablet. */
        const val MAX_BODY_BYTES = 4 * 1024 * 1024
        private val MONITORING_PATHS = setOf(
            "/api/state", "/api/config", "/api/work", "/api/quotas", "/api/media",
            "/api/procs", "/api/procs/detail", "/api/procs/icon", "/api/network/adapters",
            "/api/art", "/api/wallpaper",
        )
        private val REQUEST_ID = Regex("[A-Za-z0-9_-]{1,64}")

        /** Legacy monitoring only. Pairing runs through the native connection settings. */
        fun allowsRequest(method: String, path: String): Boolean =
            method == "GET" && path.substringBefore('?') in MONITORING_PATHS &&
                path.none { it == '\\' || it == '#' || it.isWhitespace() || it.isISOControl() }

        /** Text answers go as they are; anything else (an icon, a photo) as base64. */
        fun isText(contentType: String): Boolean {
            val mime = contentType.substringBefore(';').trim().lowercase()
            return mime.isEmpty() || mime.startsWith("text/") || mime.endsWith("/json") || mime.endsWith("+json") ||
                mime.endsWith("/javascript") || mime.endsWith("/xml") || mime.endsWith("+xml")
        }

        private fun charsetOf(contentType: String) =
            runCatching { charset(contentType.substringAfter("charset=", "utf-8").substringBefore(';').trim().trim('"')) }
                .getOrDefault(Charsets.UTF_8)

        /** The whole body, or null when it is larger than [MAX_BODY_BYTES]. */
        fun readCapped(input: InputStream): ByteArray? {
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(16 * 1024)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) return out.toByteArray()
                if (out.size() + n > MAX_BODY_BYTES) return null
                out.write(buffer, 0, n)
            }
        }
    }
}
